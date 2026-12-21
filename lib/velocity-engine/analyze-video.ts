'use client';

import { prepareDetachedVideo, waitForFirstFrame } from './video-open.ts';
import { reject } from './validate.ts';
import { toLuma } from './detect.ts';
import {
  BALL_NET_THRESHOLD,
  DENSE_MAX_SEEDS,
  DENSE_SPAN_SEC,
  DENSE_STEP_SEC,
  NET_FRAME_GAP_SEC,
  NET_STEP_SEC,
  findThrowRun,
  loadBallNet,
  netInputSize,
  type BallNet,
  type NetHit,
} from './ball-net.ts';
import { boxLumaOfSample, cropsOfSample, lumaOfSample } from './luma-plane.ts';
import { lumaInWorker, lumaPoolSize, warmLumaPool } from './luma-pool.ts';
import {
  analyzeScale,
  analyzeFrames,
  cornerShift,
  DEFAULT_FOV_DEG,
  type AnalyzeFramesInput,
  type AnalyzeResult,
  type Approach,
  type CapturedFrame,
} from './analyze-frames.ts';
import { focalPxFromFov } from './geometry.ts';
import { BALL_RADIUS_M, LIMB_MAX_RMS, LIMB_MIN_AMP, LIMB_SIZE_K, fitBallRadius } from './ball-radius.ts';
import { trajectoryState } from './trajectory-fit.ts';
import {
  isHdr,
  planFrameSeeks,
  readVideoColor,
  readVideoFps,
  readVideoFrameTable,
  sampleIndexAt,
  seekTimeOf,
  transferName,
  type FrameTable,
  type VideoColor,
  type VideoTransfer,
} from './video-fps.ts';
import { isCalibratedCamera, readVideoLens, videoFovInfo } from './video-lens.ts';
import {
  analyzeByDistance,
  type DistanceReport,
} from './analyze-distance.ts';
import {
  anchoredBackgroundTimes,
  coarseGrid,
  denseBandTimes,
  planThrowWindows,
  WINDOW_SEC,
  type AnalysisWindow,
  type ThrowPlan,
  type ThrowSample,
} from './find-throw.ts';

export { DEFAULT_FOV_DEG, type AnalyzeResult } from './analyze-frames.ts';

/**
 * 브라우저에서 영상 파일을 읽어 구속을 잰다.
 *
 * 서버로 영상을 보내지 않는다. 브라우저가 이미 그 파일을 열 수 있고, 영상은
 * 용량이 커서 올리고 내리는 데 시간이 오래 걸리기 때문이다. 폰에서 열어도
 * 같은 코드가 그대로 돈다.
 *
 * 프레임을 한 장씩 꺼내 앞 장과 비교하는 방식이라, 영상 길이에 비례해 시간이
 * 걸린다. 그래서 투구 구간만 잘라 보도록 시작·끝 시각을 받는다.
 *
 * 여기는 프레임을 꺼내는 일만 한다. 계산은 analyze-frames.ts — 카메라로 바로 잴 때와
 * 같은 코드다. 구간을 정하는 계산은 find-throw.ts, 장면 시각 · 색은 video-fps.ts(모두 브라우저 없이 시험한다).
 *
 * 분석 크기(짧은 변 ANALYZE_SHORT_SIDE = 720)를 그렇게 둔 까닭: 원본 그대로 훑으면 브라우저가
 * 버벅인다. 너무 줄이면 멀어진 공이 몇 픽셀로 뭉개져 감지 한계에 걸리므로, 둘 사이에서
 * 720 을 쓴다. 지름을 원본 기준으로 되돌릴 때 이 배율을 함께 곱하므로 결과가 달라지지는
 * 않는다.
 */

/**
 * 한 번에 훑는 최대 프레임 수.
 *
 * 처음에 400장으로 뒀더니 1.2초짜리 영상 하나에 34초가 걸렸다. 프레임을 한 장
 * 꺼낼 때마다 영상을 그 시각으로 되감아야 해서, 장수가 곧 시간이다.
 *
 * 구속을 내는 데는 그만큼 필요하지 않다. 공이 쓸 만한 크기로 찍히는 구간은
 * 릴리스 직후 0.2~0.3초뿐이고, 그 안에서 스무 장 남짓만 있으면 충분하다.
 * 240fps로 찍어도 이 상한 안에서 고르게 뽑아 쓴다.
 */
const MAX_FRAMES = 120;

/**
 * 거친 장면의 가로 크기(픽셀). 160 이던 것을 320 으로 — 던진 때를 공 자체로 찾으려면(find-throw.ts) 막 던진 공
 * (원본 40~50px)이 몇 장 더 보여야 한다. 160 에서는 공이 3~7px 라, 크롬이 실제로 그린 가로 160 장면에서 공을 잴 수
 * 있는 16개 중 2개(89288ada · eb05ae07)를 놓쳤다. 크게 줄이므로 브라우저에 좋은 품질로 줄이게 한다
 * (imageSmoothingQuality 'high' — 작은 공이 깨지지 않게).
 */
const COARSE_WIDTH = 320;

/**
 * 배경을 공 시각에 묶나(find-throw.ts anchoredBackgroundTimes). analyze-frames 가 inWindowBackground 입력을 알아야 효과가
 * 있다 — 모르는 엔진이면 이 장면들이 예전 배경 장면 자리에 더해질 뿐이다.
 */
const ANCHOR_BACKGROUND = true;

/** 구간 밖에서 더 가져오는 배경 장면의 시각 — 영상 처음 · 가운데 · 끝(구간 안이면 뺀다) */
export function backgroundTimes(window: { from: number; to: number }, duration: number): number[] {
  return [0, duration * 0.5, Math.max(0, duration - 0.05)].filter((t) => !(t >= window.from && t <= window.to));
}

export type AnalyzeOptions = {
  file: File;
  /** 분석 시작 시각(초). 비우면 처음부터 */
  startSec?: number;
  /** 분석 끝 시각(초). 비우면 끝까지 */
  endSec?: number;
  /**
   * 영상의 fps(video-fps.ts 의 readVideoFps). 알면 그 장면 간격 그대로 꺼내고, 구간을 안 줬으면 던진 때 앞뒤
   * 1초(WINDOW_SEC)만 본다. null 이면 모르는 것으로 보고 예전처럼 촘촘히 훑어 같은 장면을 걸러 낸다.
   * 아예 주지 않으면(undefined) 여기서 파일 머리를 읽는다 — 앱의 '파일로 재기'가 fps 를 넘기지 않아 올린 mp4 · mov 도
   * 촘촘히 훑던 것을 바로잡는다.
   */
  fps?: number | null;
  /** 카메라 화각(도). 보정을 하지 않았으면 기본값을 쓴다 */
  fovDeg?: number;
  /** 진행 상황 알림 (0~1) */
  onProgress?: (ratio: number) => void;
  /** 공이 멀어지나(투수 뒤, 기본) 다가오나(포수 뒤) */
  approach?: Approach;
  /** 공으로 보정한 초점거리(긴 변 픽셀당) — 있으면 화각 대신 쓴다 */
  focalPerLongSide?: number | null;
  /** 포수 뒤: 카메라에서 릴리스 지점까지(m) — 릴리스 구속을 되돌릴 때 */
  releaseDistanceM?: number | null;
  /** 진단용 — 결과에 장면마다 찾은 덩어리 전부를 싣는다(analyze-frames.ts) */
  debug?: boolean;
  /**
   * 엔진 2.0 의 거리 자(m) — 투수 뒤는 카메라 → 그물 · 미트, 포수 뒤는 카메라 → 릴리스. 주면 거리로 잰다(analyze-distance.ts):
   * 구간을 공 앞 0.1초부터 1.55초로 늘려 그물에 닿고 튄 장면까지 꺼낸다. 안 주면 1.x(공 지름으로 거리).
   */
  distanceM?: number | null;
  /** 카메라가 아래로 숙인 각(라디안) — 찍을 때 폰 기울기 센서로 안 값. 모르면 0 */
  tiltRad?: number | null;
  /** 공이 처음 보인 때(초, 영상 시각)를 이미 알면 — 앱 카메라의 공 알림. 구간을 줬을 때 공 찾기를 그 둘레부터 한다 */
  seedT?: number | null;
  /** 거친 훑기에서 날아가는 공을 믿었을 때 한 번(구간 장면을 꺼내기 전) — 조용히 재던 클립이 '인식했어요'로 바뀐다 */
  onBall?: () => void;
  /** 거리를 공 크기로 어림한다(analyze-distance autoDistance) — distanceM 은 첫 어림 */
  distanceAuto?: boolean;
  /** 고른 거리로 값을 내고 공 크기는 15% 문으로만(analyze-distance chosenDistance, 2.9.0 — 새 앱) */
  distanceChosen?: boolean;
  /**
   * 장면마다 공 감지 모델 봉우리(영상 시각 · 세운 화면 비율 0~1, 지름은 화면 폭 비율) — 있으면 거리 엔진이 공 길 안내로 쓴다(analyze-distance netHits).
   * 앱은 폰 안 모델(CoreML)이, 시험대는 같은 모델을 미리 돌려 넘긴다.
   */
  netHits?: { t: number; x: number; y: number; d: number; score: number; dPx51?: number }[] | null;
  fieldTrial?: boolean;
  research23?: boolean;
  boxFlight?: boolean;
  luma30?: unknown[];
  /** 끝 장면 정밀 공 크기로 받는 면 깊이를 잰다(distance.limbDistM, 시험대 실험 — 1~2초 더 든다. 앱은 아직 안 켠다) */
  limbDistance?: boolean;
  /** fovDeg 가 잰 값인가(앱 동시 촬영의 videoFieldOfView) — 안 주면 파일의 렌즈 정보 · 렌즈 보정이 있을 때만 잰 값으로 본다 */
  fovKnown?: boolean;
  /**
   * 장면 꺼내기 — 'decode'(기본): 하드웨어 디코더(WebCodecs)로 차례로 풀어 필요한 장면만 그린다, 못 하면 'seek' 로.
   * 'seek': <video> 를 장면마다 되감아 그린다(예전 길 — 견주기 · 시험용)
   */
  frames?: 'decode' | 'seek';
};

/** 엔진 2.0 의 분석 구간(초) — 공 앞 0.1초 + 1.3초 담기 + 여유. 76km/h 공도 20m 그물에 닿고 튀는 장면까지 */
const DISTANCE_WINDOW_SEC = 1.55;

/** 영상 파일로 잰 결과에 덧붙이는 것 — 어느 구간을 어떻게 꺼내 쟀나 */
export type VideoAnalysisInfo = {
  /** 결과를 낸 구간 */
  window: AnalysisWindow;
  /** 재 본 구간들(차례대로)과 그 결과 — 공 구간이 거부돼 예전 구간으로 다시 쟀으면 둘 */
  tried: { kind: AnalysisWindow['kind']; from: number; to: number; ok: boolean; code: string | null }[];
  /** 거친 장면에서 공이 처음 보인 때(초) · 이음 수 · 믿었나. 공을 찾지 않았거나 못 찾았으면 null */
  ballT: number | null;
  ballLinks: number | null;
  ballAccepted: boolean | null;
  /** 가장 크게 움직인 때(초) */
  peak: number | null;
  /** 장면을 어떻게 짚었나 — 'table' 파일의 장면 시각 표 · 'grid' (i+0.5)/fps · 'scan' fps 를 몰라 촘촘히 */
  frameTimes: 'table' | 'grid' | 'scan';
  /** 앞 장면과 한 픽셀도 다르지 않아 버린 장면 수(표와 브라우저 시각이 어긋났다는 뜻 — 보통 0) */
  duplicatesDropped: number;
  /**
   * 파일의 색 정보와 그 전달 함수 이름(진단용). 엔진에는 넘기지 않는다 — 캔버스에 그린 값은 늘 엔진 기본값으로 잰다
   * (video-fps.ts '엔진에 넘기지 않는 까닭'). HDR 이면 신뢰도를 낮추고 알림을 단다.
   */
  color: VideoColor | null;
  transfer: VideoTransfer;
  hdr: boolean;
  /**
   * 보정한 조건 안인가 — 아이폰 15 Pro · Pro Max 메인(24mm) · SDR · 50~70fps(analyze-frames calibrated). 아니면 ± 가
   * 넓고 믿음이 '보통'까지다.
   */
  calibrated: boolean;
  /** 사용자에게 보일 만한 알림(한국어) */
  notes: string[];
  /**
   * 걸린 시간(ms) — 폰에서 어디가 느린지 보려고. coarse: 거친 훑기 되감기 · 그리기, find: 공 찾기 계산,
   * frames: 구간 장면 · 배경 되감기 · 그리기(구간 모두), analyze: analyzeFrames(구간 모두), seeks: 되감은 횟수
   */
  timing: {
    coarseMs: number;
    findMs: number;
    framesMs: number;
    analyzeMs: number;
    totalMs: number;
    seeks: number;
    /** 되감기를 기다린 시간 · 그려 밝기로 읽은 시간(ms, 거친 훑기 · 구간 모두) — 어느 쪽이 느린지 */
    seekWaitMs: number;
    drawMs: number;
    /** 하드웨어 디코더로 푼 장면 수(0 이면 되감기로만 꺼냄) */
    decoded: number;
    /** 디코더를 연 시간(ms, 모듈 · 파일 머리 · 길이) */
    openMs: number;
  };
};

export type VideoAnalyzeResult = AnalyzeResult & { video: VideoAnalysisInfo; nonBall?: boolean; distance?: DistanceReport; fieldSpeed?: import('./field-speed.ts').FieldSpeed | null };

/**
 * HDR(HLG · PQ) 영상은 브라우저가 캔버스에 그릴 때 알 수 없는 곡선으로 SDR 로 바꾼다 — 공 가장자리 밝기와 덮은
 * 비율의 관계가 SDR 과 달라 지름이 몇 % 어긋날 수 있다(확인할 HDR 짝 자료가 없다). 그래서 재기는 하되(아이폰 기본
 * 설정이라 막으면 대부분 못 잰다) 신뢰도를 '중간' 밑으로 두고 SDR 로 찍기를 권한다.
 */
const HDR_NOTE =
  'HDR 영상이라 값이 조금 어긋날 수 있어요. 설정 › 카메라 › 비디오 녹화에서 HDR 비디오를 끄고 찍으면 더 정확해요.';

/** 보정한 조건의 초당 장면 수 — 60fps 영상(59.94 · 가변 60 포함). 240fps 는 노출 번짐이 달라 합성 시험에서 +3% */
/* 2.4.2 ~ 2.5.1 의 앱 카메라는 되면 120fps 로 찍었다(2.5.2 부터 60) — 그 영상 · 파일로 재는 120 도 60 과 같은 노출 셈이라 보정 안으로. 240 은 그대로 밖 */
const CALIBRATED_FPS: [number, number] = [50, 125];

/**
 * HDR 의 ± 에 더할 σ(비율). HLG → SDR 로 그릴 때의 밝은 쪽 곡선을 실제 영상에 입혀 보면 값이 −4.4% ± 1.5%(최대 −6.9%)
 * 움직였다(2차 검증 — 견고성). HDR 짝 자료가 생길 때까지 믿음은 '낮음(참고용)', ± 는 이만큼 넓게.
 */
const HDR_SIGMA_REL = 0.055;

/** 보정한 조건 밖(HDR 은 위 알림으로 대신) — 값은 그대로 보이되 ± 가 넓다는 것을 알린다 */
const OUT_OF_DOMAIN_NOTE =
  '스피드건으로 맞춘 촬영(아이폰 15 Pro · 1배 · 60fps)과 달라 ±를 넓게 잡았어요. 스피드건 값을 같이 적어 두면 이 조건도 맞출 수 있어요.';

function waitForEvent(
  el: HTMLVideoElement,
  event: string,
  ms: number
): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      el.removeEventListener(event, ok_);
      el.removeEventListener('error', fail);
      clearTimeout(timer);
      resolve(ok);
    };
    const ok_ = () => finish(true);
    const fail = () => finish(false);
    const timer = setTimeout(() => finish(false), ms);
    el.addEventListener(event, ok_);
    el.addEventListener('error', fail);
  });
}

/** 두 장면이 한 픽셀도 다르지 않은가 — 대개 첫 몇백 픽셀에서 다름이 나와 바로 끝난다 */
function sameExact(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** 지금 시각(ms) — 걸린 시간 재기용 */
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * 거친 훑기만 — 영상에서 날아가는 공이 있었나, 있었으면 언제(초). 조용할 때 훑기(dual-capture.ts, 2.7)가 앱이 쥔 지난 몇 초를 자른 조각에
 * 쓴다: 공을 믿었으면(accepted) 그 시각으로 보통 공 알림처럼 다시 잰다. 하드웨어 디코더 길만 — 못 열면 null(훑기는 조용히 건너뛴다).
 */
export type ThrowLocation = {
  ballT: number;
  accepted: boolean;
  peak: number | null;
  duration: number;
  /** 무엇이 찾았나 — 학습 모델(ball-net.ts, 2.7.1) 또는 밝기 차 거친 훑기 */
  via: 'net' | 'coarse';
  /** 모델 길에서 본 표본 수 · 문턱을 넘은 표본 수 */
  hits?: number;
  strong?: number;
  ms: number;
};

export async function locateThrow(options: {
  file: File;
  fovDeg?: number;
  focalPerLongSide?: number | null;
  approach?: Approach;
  /** 'auto'(기본) = 모델을 받았으면 모델, 아니면 거친 훑기 · 'coarse' = 늘 거친 훑기 · 'net' = 모델만(없으면 null) */
  detector?: 'auto' | 'net' | 'coarse';
  /** 모델 입력 세 장면 사이 간격(초) — 영상 fps 를 알면 1/fps. 기본 1/60 */
  frameGapSec?: number;
  /**
   * 끊기 — 앱 계산기(app/velocity-engine/engine-client.tsx)는 하나뿐이라, 돌던 훑기를 못 끊으면 그사이 던진 공이 3~15초 기다렸다(2026-10-20 검토).
   * 끊으면 null(못 찾음과 같다). 값 계산은 그대로다.
   */
  signal?: AbortSignal;
}): Promise<ThrowLocation | null> {
  const dec = await openDecoder(options.file).catch(() => null);
  if (!dec) return null;
  const t0 = now();
  try {
    const { width: sourceW, height: sourceH, duration } = dec;
    if (!sourceW || !sourceH || !(duration > 0)) return null;
    const approach = options.approach ?? 'receding';
    const detector = options.detector ?? 'auto';
    if (detector !== 'coarse') {
      const net = await loadBallNet();
      if (net) {
        const r = await locateByNet(dec, net, duration, options.frameGapSec ?? NET_FRAME_GAP_SEC, options.signal);
        if (options.signal?.aborted) return null;
        return { ...r, duration, via: 'net', ms: now() - t0 };
      }
      if (detector === 'net') return null;
    }
    const focalLong = options.focalPerLongSide
      ? options.focalPerLongSide * Math.max(sourceW, sourceH)
      : focalPxFromFov(Math.max(sourceW, sourceH), options.fovDeg ?? DEFAULT_FOV_DEG);
    const timing = { findMs: 0, seeks: 0, seekWaitMs: 0, drawMs: 0 };
    if (options.signal?.aborted) return null;
    const plan = await planFromCoarse(
      { width: sourceW, height: sourceH, draws: (seeks, w, h) => untilAborted(dec.coarse(seeks, w, h), options.signal) },
      duration,
      null,
      approach,
      focalLong / sourceW,
      timing
    );
    if (options.signal?.aborted) return null;
    return plan.ball
      ? { ballT: plan.ball.t, accepted: plan.ball.accepted, peak: plan.peak, duration, via: 'coarse', ms: now() - t0 }
      : { ballT: NaN, accepted: false, peak: plan.peak, duration, via: 'coarse', ms: now() - t0 };
  } finally {
    dec.dispose();
  }
}

/**
 * 학습 모델로 날아간 공 찾기 — NET_STEP_SEC(0.2초)마다 연속 세 장면을 디코더에서 긴 변 736 밝기로 꺼내(칸 평균) 모델에 넣고, 장면마다 가장 센
 * 봉우리를 모아 findThrowRun 으로 '이어 날아간' 묶음을 찾는다. 6초 조각이면 표본 30 · 장면 90 — 데스크톱 크롬 2~3초(거친 훑기와 비슷).
 */
/** 끊기면(signal) 장면 받기를 멈춘다 — 거친 훑기도 돌던 중에 끊기게(2.7.3) */
async function* untilAborted<T>(frames: AsyncGenerator<T>, signal?: AbortSignal): AsyncGenerator<T> {
  for await (const f of frames) {
    if (signal?.aborted) return;
    yield f;
  }
}

async function locateByNet(
  dec: { width: number; height: number; coarse(seeks: number[], w: number, h: number): AsyncGenerator<Float32Array | null> },
  net: BallNet,
  duration: number,
  gap: number,
  signal?: AbortSignal
): Promise<{ ballT: number; accepted: boolean; peak: number | null; hits: number; strong: number }> {
  const { w, h } = netInputSize(dec.width, dec.height);
  const hits: NetHit[] = [];
  /* 표본 시각들(세 장면의 첫 장면 시각)마다 모델 한 번 — 봉우리는 셋째(현재) 장면의 것 */
  const pass = async (centers: number[]) => {
    const seeks = centers.flatMap((t) => [t, t + gap, t + 2 * gap]);
    let tri: Float32Array[] = [];
    let k = 0;
    for await (const luma of dec.coarse(seeks, w, h)) {
      if (!luma || signal?.aborted) break;
      tri.push(luma);
      if (tri.length === 3) {
        const c = centers[k++];
        const r = await net.detect(tri as [Float32Array, Float32Array, Float32Array], w, h);
        hits.push({ t: c + 2 * gap, ...r });
        tri = [];
      }
    }
  };
  const coarseCenters: number[] = [];
  for (let t = 0.02; t + 2 * gap < duration; t += NET_STEP_SEC) coarseCenters.push(t);
  await pass(coarseCenters);
  let run = findThrowRun(hits);
  if (!run && !signal?.aborted) {
    /* 센 표본은 있는데 묶음이 안 됨 — 가장 센 몇 개 둘레를 촘촘히(짧은 조각 · 빠른 공은 0.2초 표본이 비행 중 2~3개뿐) */
    const seeds = hits
      .filter((x) => x.score >= BALL_NET_THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, DENSE_MAX_SEEDS);
    const dense = new Set<number>();
    for (const s of seeds)
      for (let t = s.t - 2 * gap - DENSE_SPAN_SEC; t <= s.t - 2 * gap + DENSE_SPAN_SEC + 1e-9; t += DENSE_STEP_SEC) {
        const c = Math.round(t * 1000) / 1000;
        if (c >= 0 && c + 2 * gap < duration && !coarseCenters.some((x) => Math.abs(x - c) < 0.02)) dense.add(c);
      }
    if (dense.size) {
      await pass([...dense].sort((a, b) => a - b));
      run = findThrowRun(hits);
    }
  }
  const best = hits.reduce<NetHit | null>((a, b) => (a == null || b.score > a.score ? b : a), null);
  return {
    ballT: run ? run.t : NaN,
    accepted: run != null,
    peak: best ? best.t : null,
    hits: hits.length,
    strong: hits.filter((x) => x.score >= BALL_NET_THRESHOLD).length,
  };
}

export async function analyzeVideo(options: AnalyzeOptions): Promise<VideoAnalyzeResult> {
  const startedAt = now();
  const timing = {
    coarseMs: 0,
    findMs: 0,
    framesMs: 0,
    analyzeMs: 0,
    totalMs: 0,
    seeks: 0,
    seekWaitMs: 0,
    drawMs: 0,
    decoded: 0,
    openMs: 0,
  };
  const {
    file,
    startSec,
    endSec,
    fovDeg = DEFAULT_FOV_DEG,
    onProgress,
    approach = 'receding',
    focalPerLongSide = null,
    releaseDistanceM = null,
    debug = false,
  } = options;
  const distanceM = options.distanceM && options.distanceM > 0 ? options.distanceM : null;
  const nativeFps = options.fps === undefined ? await readVideoFps(file) : options.fps;
  const fps = nativeFps != null && nativeFps > 0 ? nativeFps : null;
  /* 장면 시각 표 · 색 — moov 만 읽는다(수십 KB) */
  const table: FrameTable | null = fps ? await readVideoFrameTable(file) : null;
  const color = await readVideoColor(file);
  const transfer = transferName(color);
  const hdr = isHdr(color);
  /* 보정한 조건 안인가(analyze-frames calibrated) — 렌즈 · fps · HDR 모두 파일 머리(moov)에서 */
  const lensInfo = await readVideoLens(file);
  const calibrated =
    isCalibratedCamera(lensInfo) &&
    fps != null &&
    fps >= CALIBRATED_FPS[0] &&
    fps <= CALIBRATED_FPS[1] &&
    !hdr &&
    approach === 'receding';

  /*
   * 하드웨어 디코더(WebCodecs) — 열리면 크기 · 길이도 여기서 읽고 장면도 여기서 푼다. <video> 는 되감기 길(거친 훑기 · 디코더가
   * 못 푼 장면)이 필요할 때만 깨운다 — 깨우기(첫 장면 기다림)만 해도 시간이 들고, 시뮬레이터 웹킷은 앱 클립(fMP4)의 첫 장면을 30초
   * 안에 못 받았다(2026-10-09).
   */
  const o0 = now();
  const dec = options.frames !== 'seek' ? await openDecoder(file).catch(() => null) : null;
  timing.openMs = now() - o0;
  let decodeOk = dec != null;
  const url = URL.createObjectURL(file);
  let video: HTMLVideoElement | null = null;
  const getVideo = async () => {
    if (video) return video;
    const v = document.createElement('video');
    /*
     * 아이폰 웹킷은 preload='auto' 여도 길이 · 크기(loadedmetadata)에서 멈춰 첫 장면(loadeddata)이 안 온다 — 소리 없이 한 번 틀었다
     * 멈춰 깨운다(video-open.ts). 그냥 기다리면 측정 화면 '파일로 재기'가 30초 뒤 '영상을 열지 못했습니다'로 끝났다(2026-10-07,
     * iOS 시뮬레이터 사파리로 재현).
     */
    prepareDetachedVideo(v);
    v.src = url;
    video = v;
    if ((await waitForFirstFrame(v, 30_000)) !== 'ok') throw new Error('영상을 열지 못했어요.');
    return v;
  };

  try {
    const sourceW = dec?.width ?? (await getVideo()).videoWidth;
    const sourceH = dec?.height ?? (await getVideo()).videoHeight;
    if (!sourceW || !sourceH) throw new Error('영상 크기를 읽지 못했어요.');

    const scale = analyzeScale(sourceW, sourceH);
    const width = Math.round(sourceW * scale);
    const height = Math.round(sourceH * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('화면을 준비하지 못했어요.');

    /* 되감아 그린다. 표가 있으면 늘 그 장면의 한가운데를 짚는다(경계에 걸려 앞 · 뒤 장면을 오가지 않게) */
    const seekTo = async (t: number) => {
      const v = await getVideo();
      timing.seeks++;
      const s0 = now();
      v.currentTime = t;
      const ok = await waitForEvent(v, 'seeked', 10_000);
      timing.seekWaitMs += now() - s0;
      return ok;
    };
    const snap = (t: number) => (table ? seekTimeOf(table, sampleIndexAt(table, t)) : t);
    const grab = () => {
      const d0 = now();
      ctx.drawImage(video as HTMLVideoElement, 0, 0, width, height);
      const luma = toLuma(ctx.getImageData(0, 0, width, height).data, width, height);
      timing.drawMs += now() - d0;
      return luma;
    };

    /*
     * 1) 훑을 구간. 구간을 받았으면 그대로. fps 를 아는 긴 영상은 거친 장면에서 날아가는 공 자체를 찾아 그 직전부터
     *    1초(find-throw.ts) — 예전처럼 화면이 가장 크게 바뀐 때로 잡으면 카메라 앞 몸의 움직임(던지기 전 글러브 팔 ·
     *    던진 뒤 따라 나오는 몸 · 영상 첫머리 준비 동작)에 끌려, 구간이 던지기 전에 끝나거나(89288ada) 릴리스 첫 장면을
     *    잘랐다(af31e8d0 · f43a7958). 공으로 잡은 구간에서 재지 못하면 예전 구간으로 한 번 더 잰다.
     */
    const duration = dec?.duration ?? (await getVideo()).duration;
    /* 거친 훑기가 장면을 받는 길 — 디코더가 열렸으면 차례로 풀어(되감기 기다림 없음), 아니면 <video> 되감기 */
    const videoSource = async (): Promise<CoarseSource> => {
      const v = await getVideo();
      return {
        width: v.videoWidth,
        height: v.videoHeight,
        async *draws(seeks: number[]) {
          for (const seek of seeks) {
            if (!(await seekTo(seek))) {
              yield null;
              return;
            }
            yield (c: CanvasRenderingContext2D, w: number, h: number) => c.drawImage(v, 0, 0, w, h);
          }
        },
      };
    };
    const coarseSource: CoarseSource | null = dec
      ? { width: sourceW, height: sourceH, draws: (seeks: number[], w: number, h: number) => dec.coarse(seeks, w, h) }
      : null;
    let plan: ThrowPlan | null = null;
    let windows: AnalysisWindow[];
    let progressFrom = 0;
    if (startSec != null || endSec != null) {
      const from = Math.max(0, startSec ?? 0);
      windows = [{ kind: 'range', from, to: Math.min(endSec ?? duration, duration) }];
    } else if (fps && duration > WINDOW_SEC) {
      const focalLong = focalPerLongSide
        ? focalPerLongSide * Math.max(sourceW, sourceH)
        : focalPxFromFov(Math.max(sourceW, sourceH), fovDeg);
      const c0 = now();
      const coarse = async (src: CoarseSource) =>
        planFromCoarse(src, duration, table, approach, focalLong / sourceW, timing, (r) => onProgress?.(r * 0.15));
      try {
        plan = await coarse(coarseSource ?? (await videoSource()));
      } catch (e) {
        /* 디코더가 도중에 넘어지면 되감기로 한 번 더 */
        if (!coarseSource) throw e;
        decodeOk = false;
        plan = await coarse(await videoSource());
      }
      if (plan.ball?.accepted) options.onBall?.();
      timing.coarseMs = now() - c0 - timing.findMs;
      progressFrom = 0.15;
      windows = plan.windows;
    } else {
      windows = [{ kind: 'whole', from: 0, to: duration }];
    }
    /* 엔진 2.0 은 그물에 닿고 튄 장면까지 — 구간을 늘린다(시작은 그대로 공 앞 0.1초) */
    if (distanceM && startSec == null && endSec == null)
      windows = windows.map((w) => (w.kind === 'whole' ? w : { ...w, to: Math.min(duration, w.from + DISTANCE_WINDOW_SEC) }));

    /*
     * 2) 구간마다 장면을 꺼내 잰다. 꺼낸 장면은 장면 번호로 기억해 두 구간이 겹치는 만큼 다시 되감지 않는다 —
     *    다음 구간으로 넘어갈 때 그 구간에 없는 장면은 버려 메모리는 한 구간(최대 120장)만큼만 쓴다.
     */
    const cache = new Map<string, Float32Array>();
    /*
     * 배경: 공을 믿었으면 공 시각에 묶은 장면들(find-throw.ts anchoredBackgroundTimes)만 쓰고 구간 안에서 따로 뽑지 않게
     * 한다(inWindowBackground 0) — 어느 구간으로 재든 배경이 같아 값이 구간 자리에 흔들리지 않는다. 공을 못 찾았으면 예전처럼
     * 구간 밖 처음 · 가운데 · 끝 + 엔진이 구간 안에서 뽑는 7장.
     */
    const anchorT = ANCHOR_BACKGROUND && plan?.ball?.accepted ? plan.ball.prevT : null;
    const sampleKey = (t: number) => (table ? `s${sampleIndexAt(table, t)}` : `b${t}`);
    const tried: VideoAnalysisInfo['tried'] = [];
    let duplicatesDropped = 0;
    let first: { result: AnalyzeResult; window: AnalysisWindow; planned?: { seek: number; t: number }[] } | null = null;
    let firstError: unknown = null;
    const span = 0.8 - progressFrom;
    for (const [w, win] of windows.entries()) {
      if (!(win.to - win.from > 0)) continue;
      const p0 = progressFrom + (w === 0 ? 0 : span * 0.8);
      const p1 = w === 0 ? progressFrom + span : 0.95;
      /*
       * 꺼낼 시각들. fps 를 알면 예전 격자((i+0.5)/fps)의 장면을 그대로 꺼내되 표로 그 장면의 한가운데를 짚고
       * 고르게 편 시계로 이름표를 단다(video-fps.ts planFrameSeeks). fps 를 모르면 흔한 촬영 프레임(240fps)까지
       * 담을 수 있게 촘촘히 훑고, 같은 장면이 두 번 나오면 걸러낸다(analyzeFrames).
       */
      let planned: { key: string; seek: number; t: number }[];
      let sampleFps: number | null = null;
      if (fps) {
        const p = planFrameSeeks({ from: win.from, to: win.to, fps, table, maxFrames: MAX_FRAMES });
        planned = p.frames.map((f) => ({ key: f.sample != null ? `s${f.sample}` : `t${f.seek}`, seek: f.seek, t: f.t }));
        sampleFps = p.sampleFps;
      } else {
        const step = Math.max((win.to - win.from) / MAX_FRAMES, 1 / 240);
        planned = [];
        for (let t = win.from; t <= win.to; t += step) planned.push({ key: `t${t}`, seek: t, t });
      }
      const bgPlan = (anchorT != null ? anchoredBackgroundTimes(anchorT, duration) : backgroundTimes(win, duration)).map(
        (t) => ({ key: sampleKey(t), seek: snap(t) })
      );
      const keep = new Set([...planned.map((q) => q.key), ...bgPlan.map((b) => b.key)]);
      for (const k of [...cache.keys()]) if (!keep.has(k)) cache.delete(k);

      /*
       * 프레임을 한 장씩 꺼내 밝기만 남겨 둔다. 흔들림은 여기서 잰다 — 같은 장면을 걸러내기 전의 모든 장면이 기준이다.
       * fps 를 알면 같은 장면 거르기(analyzeFrames 의 isSameFrame)를 끈다 — 장면마다 한 번씩 꺼냈으면 거를 것이 없고,
       * 거르면 멀어져 작아진 공이 든 장면까지 '같은 장면'(드문드문 짚어 본 밝기 차이가 작다)으로 버려졌다. 대신 앞 장과
       * 한 픽셀도 다르지 않은 장면만 버린다 — 표와 브라우저의 시각이 어긋나 같은 장면을 두 번 받았을 때의 안전장치.
       */
      const frames: CapturedFrame[] = [];
      let shakePx = 0;
      const f0 = now();
      /* 하드웨어 디코더로 이 구간 · 배경 장면을 한 번에 — 되감기(장면마다 'seeked' 기다림)를 건너뛴다. 못 풀면 아래 되감기가 마저 */
      if (dec && decodeOk) {
        decodeOk = await dec
          .fill(
            [...planned, ...bgPlan],
            cache,
            { width, height },
            (draw) => {
              draw(ctx, width, height);
              return toLuma(ctx.getImageData(0, 0, width, height).data, width, height);
            },
            (ms) => {
              timing.drawMs += ms;
              timing.decoded++;
            }
          )
          .then(() => true)
          .catch(() => false);
      }
      for (const [k, q] of planned.entries()) {
        let luma = cache.get(q.key);
        if (!luma) {
          if (!(await seekTo(q.seek))) break;
          luma = grab();
          cache.set(q.key, luma);
        }
        const prev = frames[frames.length - 1];
        if (prev) {
          shakePx = Math.max(shakePx, cornerShift(prev.luma, luma, width, height));
          if (fps && sameExact(prev.luma, luma)) {
            duplicatesDropped++;
            continue;
          }
        }
        frames.push({ t: q.t, luma });
        // 프레임 꺼내기가 전체 작업의 대부분이라 여기까지를 8할로 본다.
        onProgress?.(p0 + ((k + 1) / planned.length) * (p1 - p0));
      }

      /* 배경 장면 — 구간 장면과 겹치면(장면 번호가 같으면) 다시 되감지 않는다 */
      const backgroundSamples: Float32Array[] = [];
      for (const b of bgPlan) {
        let luma = cache.get(b.key);
        if (!luma) {
          if (!(await seekTo(b.seek))) continue;
          luma = grab();
          cache.set(b.key, luma);
        }
        backgroundSamples.push(luma);
      }
      timing.framesMs += now() - f0;

      const input: AnalyzeFramesInput = {
        frames,
        backgroundSamples,
        width,
        height,
        sourceWidth: sourceW,
        sourceHeight: sourceH,
        fovDeg,
        focalPx: focalPerLongSide ? focalPerLongSide * Math.max(sourceW, sourceH) : undefined,
        shakePx,
        approach,
        releaseDistanceM,
        /*
         * 초당 장면 수는 센 값 대신 꺼낸 간격으로 준다. 가만히 있는 장면은 앞 장과 똑같아 걸러지므로 남은 장수로
         * 세면 60fps 영상도 50 밑으로 나와 '장면 수 부족'으로 거부됐다.
         */
        fps: sampleFps,
        debug,
        /* 구간이 던지기 한참 전부터라 공이 처음 보이는 장면이 뒤쪽에 있을 수 있다 — 전부에서 찾는다 */
        seedFrames: Number.POSITIVE_INFINITY,
        /*
         * transfer 는 넘기지 않는다 — 캔버스 값은 카메라로 바로 잴 때와 같은 엔진 기본값으로 잰다. 파일의 색 상자대로
         * 'bt709' 를 넘기면 구속이 평균 −0.38% 달라져 카메라와 배율이 어긋난다(video-fps.ts '엔진에 넘기지 않는 까닭').
         */
        /* 공 시각에 묶은 배경을 줬으면 구간 안에서 더 뽑지 않는다(analyze-frames 의 새 입력 — 없으면 7) */
        ...(anchorT != null ? { inWindowBackground: 0 } : {}),
        calibrated,
        ...(hdr ? { domainSigmaRel: HDR_SIGMA_REL } : {}),
      };
      let result: AnalyzeResult & { distance?: DistanceReport };
      const a0 = now();
      try {
        result = distanceM
          ? analyzeByDistance({
              frames,
              backgroundSamples,
              width,
              height,
              sourceWidth: sourceW,
              sourceHeight: sourceH,
              focalPx: focalPerLongSide
                ? focalPerLongSide * Math.max(sourceW, sourceH)
                : focalPxFromFov(Math.max(sourceW, sourceH), fovDeg),
              distanceM,
              approach,
              tiltRad: options.tiltRad ?? 0,
              fps: sampleFps,
              seedHint: plan?.ball?.accepted
                ? { t: plan.ball.t }
                : options.seedT != null
                  ? { t: options.seedT }
                  : null,
              shakePx,
              netHits: options.netHits?.map((p) => ({ t: p.t, u: p.x * width, v: p.y * height, d: p.d * width, score: p.score })) ?? null,
              /* 화각을 알 때만 공 크기로 거리를 어림한다 — 모르면 기준 거리 + 세션 보정(2.8.0, 공 크기 거리는 초점거리에 비례) */
              autoDistance:
                (options.distanceAuto ?? false) &&
                (options.fovKnown ?? (videoFovInfo(lensInfo) != null || !!focalPerLongSide)),
              chosenDistance: options.distanceChosen ?? false,
            })
          : analyzeFrames(input);
        timing.analyzeMs += now() - a0;
      } catch (e) {
        timing.analyzeMs += now() - a0;
        /* 장면이 3장도 안 되는 등 — 다음 구간이 있으면 그것으로 */
        tried.push({ kind: win.kind, from: win.from, to: win.to, ok: false, code: 'ERROR' });
        firstError ??= e;
        continue;
      }
      tried.push({
        kind: win.kind,
        from: win.from,
        to: win.to,
        ok: result.measure.ok,
        code: result.measure.ok ? null : result.measure.code,
      });
      first ??= { result, window: win, planned };
      if (result.measure.ok) {
        first = { result, window: win, planned };
        break;
      }
    }
    onProgress?.(1);
    if (!first) throw firstError instanceof Error ? firstError : new Error('영상을 재지 못했어요.');

    const { result, window } = first;
    // Keep the established measurement and its calibration independent of this comparison.
    let fieldSpeed = null;
    let nonBall = false;
    if (options.fieldTrial === true && options.research23 === true) {
      if (approach === 'receding' && dec && sourceW === 1080 && sourceH === 1920 &&
          fps && fps >= 50 && fps <= 65 && (options.fovKnown || focalPerLongSide) &&
          (result.measure.ok || result.measure.code !== 'CAMERA_SHAKE')) {
        const seed = options.seedT ?? plan?.ball?.t ?? result.track[0]?.t;
        if (seed != null) {
          try {
            const { researchSpeed } = await import('./research.ts');
            const focal = focalPerLongSide ? focalPerLongSide * sourceH : focalPxFromFov(sourceH, fovDeg);
            fieldSpeed = await researchSpeed(dec.source, options.netHits ?? [], focal, seed, options.luma30, () => { nonBall = true; }, options.boxFlight);
          } catch {
            // Preserve the established result when research is unavailable.
          }
        }
      }
    } else if (options.fieldTrial === true && approach === 'receding' && (result.measure.ok || (sourceW === 1080 && result.measure.code !== 'CAMERA_SHAKE')) &&
        dec && first.planned && ((sourceW === 1080 && sourceH === 1920) || (sourceW === 2160 && sourceH === 3840)) &&
        fps && fps >= 50 && fps <= 65 && (options.fovKnown || focalPerLongSide) &&
        options.netHits && options.netHits.length >= 3) {
      try {
        const { earlySpeed } = await import('./field-speed.ts');
        const focal = focalPerLongSide ? focalPerLongSide * sourceH : focalPxFromFov(sourceH, fovDeg);
        const seed = options.seedT ?? plan?.ball?.t ?? result.track[0]?.t;
        if (seed != null) fieldSpeed = await earlySpeed(dec, first.planned, options.netHits, focal * 2 / 3, seed, sourceW);
      } catch {
        // Optional crops or the trial chunk may be unavailable on an older WebView.
      }
    }
    /* 엔진 2.9 — 끝 장면 정밀 공 크기로 받는 면 깊이(limbDistM). 디코더 길이고 거리 엔진이 잰 공만. 값은 아직 안 바꾸고 싣기만(세션 거리가 쓴다) */
    const dist = (result as { distance?: DistanceReport }).distance;
    if (options.limbDistance && distanceM && dec && first.planned && result.measure.ok && dist?.fit) {
      const l0 = now();
      const limb = await limbDistance(dec, first.planned, result.track, dist.fit, focalPerLongSide
        ? focalPerLongSide * Math.max(sourceW, sourceH)
        : focalPxFromFov(Math.max(sourceW, sourceH), fovDeg), sourceW / width, Math.max(1, Math.min(sourceW, sourceH) / 1080)).catch((e) => ({ why: `throw ${e instanceof Error ? e.message : e}` }));
      if (limb && 'distM' in limb) Object.assign(dist, { limbDistM: limb.distM, limbFrames: limb.n, limbSigma: limb.sigma });
      else dist.limbWhy = limb?.why ?? 'error';
      timing.analyzeMs += now() - l0;
    }
    const notes: string[] = [];
    if (distanceM) {
      /* 엔진 2.0 은 공 지름을 쓰지 않아 HDR · 다른 카메라의 알림이 맞지 않는다 — 끝을 이어 찾았을 때만 */
      const d = (result as { distance?: DistanceReport }).distance;
      if (result.measure.ok && d && d.extended > 0)
        notes.push('공이 그물 · 미트 앞에서 흐려져 끝을 이어 찾아 쟀어요. 값이 조금 어긋날 수 있어요.');
    } else if (hdr) {
      notes.push(HDR_NOTE);
      /* 믿음은 '낮음(참고용)' — 값은 그대로 보인다(± 는 analyzeFrames 가 HDR_SIGMA_REL 로 넓혔다) */
      if (result.measure.ok) result.measure.confidence = 'low';
    } else if (!calibrated && result.measure.ok) {
      notes.push(OUT_OF_DOMAIN_NOTE);
    }
    return {
      ...result,
      ...(options.fieldTrial ? { fieldSpeed } : {}),
      // Suppress both speeds, including for clients without the new notification policy.
      ...(nonBall ? { nonBall: true, measure: { ok: false as const, ...reject('LOW_CONFIDENCE') }, fieldSpeed: null, track: [] } : {}),
      video: {
        window,
        tried,
        ballT: plan?.ball ? plan.ball.t : null,
        ballLinks: plan?.ball ? plan.ball.links : null,
        ballAccepted: plan?.ball ? plan.ball.accepted : null,
        peak: plan?.peak ?? null,
        frameTimes: fps ? (table ? 'table' : 'grid') : 'scan',
        duplicatesDropped,
        color,
        transfer,
        hdr,
        calibrated,
        notes,
        timing: { ...timing, totalMs: now() - startedAt },
      },
    };
  } finally {
    if (video) (video as HTMLVideoElement).src = '';
    URL.revokeObjectURL(url);
    dec?.dispose();
  }
}

/**
 * 끝 장면 정밀 공 크기로 받는 면 깊이(m) — 공 길 장면마다 원본 해상도로 공 둘레와 그 자리의 6 · 8 · 10장 앞(배경)을 잘라 '장면 − 배경 가운데'에
 * 모형을 맞추고(ball-radius.ts), 깊이 ∝ f·R/r 를 궤적의 정규 깊이로 나눠 가운데 값 ÷ LIMB_SIZE_K. 흐림 σ 는 공이 아직 큰 앞쪽 몇 장에서 같이 풀어
 * 가운데 값으로 고정한다. 앞 1/4(손 · 큰 번짐)은 뺀다. 쓸 장면이 6장 밑이면 null.
 */
async function limbDistance(
  dec: { crops(wants: { seek: number; crops: { cx: number; cy: number; half: number }[] }[]): Promise<Map<number, Float32Array[]>> },
  planned: { seek: number; t: number }[],
  track: { t: number; x: number; y: number; diameterPx: number }[],
  fit: NonNullable<DistanceReport['fit']>,
  focalSrc: number,
  k: number,
  px: number
): Promise<{ distM: number; n: number; sigma: number } | { why: string }> {
  const pl = [...planned].sort((a, b) => a.t - b.t);
  const n = track.length;
  if (n < 12) return { why: 'short-track' };
  type Row = { i: number; t: number; cx: number; cy: number; half: number; d0: number; dir: [number, number]; seeks: number[] };
  const rows: Row[] = [];
  for (let i = 0; i < n; i++) {
    const o = track[i];
    let j = -1;
    for (let q = 0; q < pl.length; q++) if (Math.abs(pl[q].t - o.t) < 1e-3) { j = q; break; }
    if (j < 0) continue;
    const bg = [j - 6, j - 8, j - 10].filter((q) => q >= 0).map((q) => pl[q].seek);
    if (bg.length < 2) continue;
    const a = track[Math.max(0, i - 1)], b = track[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const d0 = o.diameterPx * k;
    rows.push({ i, t: o.t, cx: o.x * k, cy: o.y * k, half: Math.ceil(Math.max(9 * px, 1.2 * d0)), d0, dir: [(b.x - a.x) / len, (b.y - a.y) / len], seeks: [pl[j].seek, ...bg] });
  }
  /* 흐림 σ — 공이 큰 앞 30% 에서 넷(맥 원형과 같은 자리). 조각은 32칸 반지름까지로 잘라 셈을 줄인다 */
  const sigRows = rows.slice(0, Math.max(4, Math.floor(rows.length * 0.3))).map((r) => ({ ...r, half: Math.min(r.half, Math.round(32 * px)) }));
  const pickSig = sigRows.filter((_, q) => q % Math.max(1, Math.floor(sigRows.length / 4)) === 0).slice(0, 4);
  const useRows = rows.filter((r) => r.i >= n * 0.25);
  const all = [...new Set([...pickSig, ...useRows])];
  const wants = new Map<number, { cx: number; cy: number; half: number }[]>();
  for (const r of all) for (const sk of r.seeks) (wants.get(sk) ?? wants.set(sk, []).get(sk)!).push({ cx: r.cx, cy: r.cy, half: r.half });
  const got = await dec.crops([...wants].map(([seek, crops]) => ({ seek, crops })));
  const cropOf = (r: Row, sk: number) => {
    const list = wants.get(sk), imgs = got.get(sk);
    if (!list || !imgs) return null;
    const q = list.findIndex((c) => c.cx === r.cx && c.cy === r.cy && c.half === r.half);
    return q >= 0 ? imgs[q] : null;
  };
  const diffOf = (r: Row) => {
    const cur = cropOf(r, r.seeks[0]);
    const bgs = r.seeks.slice(1).map((sk) => cropOf(r, sk)).filter((c): c is Float32Array => c != null);
    if (!cur || bgs.length < 2) return null;
    const out = new Float64Array(cur.length);
    for (let p = 0; p < cur.length; p++) {
      const v = bgs.map((c) => c[p]).sort((x, y) => x - y);
      out[p] = cur[p] - (v.length === 3 ? v[1] : (v[0] + v[1]) / 2);
    }
    return out;
  };
  const sigs: number[] = [];
  for (const r of pickSig) {
    const img = diffOf(r);
    const f = img && fitBallRadius(img, 2 * r.half + 1, r.d0, r.dir, null, px);
    if (f && f.amp > LIMB_MIN_AMP && f.rms < LIMB_MAX_RMS * f.amp) sigs.push(f.sigma);
  }
  if (!sigs.length) return { why: `no-sigma rows ${rows.length} sig ${pickSig.length} use ${useRows.length} crops ${got.size}/${wants.size}` };
  const sigma = sigs.sort((a, b) => a - b)[sigs.length >> 1];
  const opts = { dragScaleM: fit.dragScaleM, tilt: fit.tiltRad };
  const ds: number[] = [];
  for (const r of useRows) {
    const img = diffOf(r);
    const f = img && fitBallRadius(img, 2 * r.half + 1, r.d0, r.dir, sigma, px);
    if (!f || !(f.amp > LIMB_MIN_AMP) || !(f.rms < LIMB_MAX_RMS * f.amp)) continue;
    const z = trajectoryState(fit.p, fit.te, r.t, opts)[2];
    if (z > 0) ds.push((focalSrc * BALL_RADIUS_M) / f.r / z);
  }
  if (ds.length < 6) return { why: `few ${ds.length}/${useRows.length}` };
  ds.sort((a, b) => a - b);
  return { distM: Math.round((ds[ds.length >> 1] / LIMB_SIZE_K) * 100) / 100, n: ds.length, sigma: Math.round(sigma * 100) / 100 };
}

/**
 * 디코더 미리 데우기 — 측정을 시작할 때(DualCapture.arm) 한 번. 디코더 모듈을 받아 두고, 밝기 만들기 일꾼들을 깨워 빈 장면으로 한 번씩
 * 돌려 JIT 를 데우고 Y 버퍼를 잡아 둔다 — 첫 공 계산에서 이것들이 0.4초쯤 먹었다(2026-10-09 폰, 가짜 공).
 */
export async function warmDecoder(): Promise<void> {
  if (typeof VideoDecoder === 'undefined') return;
  await Promise.all([import('mediabunny'), warmLumaPool()]);
}

/**
 * 하드웨어 디코더(WebCodecs, mediabunny) — 크기(돌림 반영) · 길이와, 장면을 차례로 풀어 아직 없는 장면만 grab 으로 그려 cache 에
 * 넣는 fill. <video> 되감기는 장면마다 'seeked' 를 기다려 앱 클립 100장에 1초 넘게 들었다(2026-10-09 폰). 그리기 · 밝기 셈
 * (drawImage → getImageData → toLuma)은 되감기 길과 같고, 짚는 시각(seek)도 같다 — 그 시각에 보이는 장면(시작이 그 시각 이하인
 * 마지막 장면). 웹코덱이 없거나 코덱을 못 풀면 null — 되감기로 꺼낸다. fill 이 던지면 부르는 쪽이 되감기로 마저 꺼낸다.
 */
async function openDecoder(file: File) {
  if (typeof VideoDecoder === 'undefined') return null;
  const { ALL_FORMATS, BlobSource, Input, VideoSampleSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) {
      input.dispose();
      return null;
    }
    const [width, height, duration] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      track.computeDuration(),
    ]);
    const sink = new VideoSampleSink(track);
    return {
      width,
      height,
      duration,
      source: sink,
      async fill(
        wants: { key: string; seek: number }[],
        cache: Map<string, Float32Array>,
        size: { width: number; height: number },
        grab: (draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) => Float32Array,
        /* 한 장을 밝기로 만드는 데 든 시간(ms) — 풀기 기다림은 빼고 */
        onFrame: (ms: number) => void
      ) {
        const seen = new Set<string>();
        const todo = wants
          .filter((w) => !cache.has(w.key) && !seen.has(w.key) && seen.add(w.key))
          .sort((a, b) => a.seek - b.seek);
        let i = 0;
        /* 일꾼에게 넘긴 장면 — 너무 많이 쌓이면 디코더가 내줄 장면 버퍼가 모자라 멈출 수 있어 일꾼 수의 두 배까지만 */
        const inflight: Promise<void>[] = [];
        for await (const sample of sink.samplesAtTimestamps(todo.map((w) => w.seek))) {
          const w = todo[i++];
          if (!sample) continue;
          if (sample.format === 'NV12' || sample.format === 'I420') {
            let frame: VideoFrame | null = null;
            try {
              frame = sample.toVideoFrame();
            } catch {
              frame = null;
            }
            const job = frame ? lumaInWorker(frame, sample.rotation, size.width, size.height) : null;
            if (frame && !job) frame.close();
            if (job) {
              sample.close();
              inflight.push(
                job.then(({ luma, ms }) => {
                  /* 일꾼이 못 만들면 그 장면은 비워 둔다 — 부르는 쪽이 되감기로 마저 꺼낸다 */
                  if (!luma) return;
                  cache.set(w.key, luma);
                  onFrame(ms);
                })
              );
              if (inflight.length >= 2 * Math.max(1, lumaPoolSize())) await inflight.shift();
              continue;
            }
          }
          try {
            /* 밝기 면(Y)을 바로 — 캔버스 그리기 · RGB 읽기를 건너뛰고 맥 실험실 도구와 같은 장면을 만든다. 못 읽는 형식이면 그려서 */
            const t0 = now();
            const luma = await lumaOfSample(sample, size.width, size.height).catch(() => null);
            cache.set(w.key, luma ?? grab((ctx, dw, dh) => sample.draw(ctx, 0, 0, dw, dh)));
            onFrame(now() - t0);
          } finally {
            sample.close();
          }
        }
        await Promise.all(inflight);
      },
      /**
       * 거친 훑기용 — 짚을 시각들(차례대로)의 장면을 w × h 칸 평균 밝기로(일꾼이 나눠). 예전 캔버스 'high' 줄이기와 같은 뜻이지만 같은
       * 값은 아니다 — 디코더 장면을 캔버스에 그리면 크롬은 'high' 를 안 먹여(VideoFrame) 작은 공이 깨졌다(같은 장면 평균 4.7 · 최대 76 차).
       */
      async *coarse(seeks: number[], cw: number, ch: number) {
        const jobs: Promise<Float32Array | null>[] = [];
        for await (const sample of sink.samplesAtTimestamps(seeks)) {
          if (!sample) {
            jobs.push(Promise.resolve(null));
            break;
          }
          let frame: VideoFrame | null = null;
          try {
            frame = sample.toVideoFrame();
          } catch {
            frame = null;
          }
          const job = frame ? lumaInWorker(frame, sample.rotation, cw, ch, true) : null;
          if (job) {
            sample.close();
            jobs.push(job.then((r) => r.luma));
            /* 넘긴 장면이 쌓여 디코더가 멈추지 않게 */
            if (jobs.length >= 8) await jobs[jobs.length - 8];
          } else {
            frame?.close();
            /* 일꾼이 없으면 여기서 — 장면을 닫기 전에 다 읽는다 */
            try {
              jobs.push(Promise.resolve(await boxLumaOfSample(sample, cw, ch)));
            } finally {
              sample.close();
            }
          }
        }
        for (const j of jobs) yield await j;
      },
      /** 원본 해상도 밝기 조각 — 짚을 시각마다 둘레 조각 여럿(정밀 반지름용). 못 꺼낸 시각은 빠진다 */
      async crops(wants: { seek: number; crops: { cx: number; cy: number; half: number }[] }[]) {
        const out = new Map<number, Float32Array[]>();
        const todo = [...wants].sort((a, b) => a.seek - b.seek);
        let i = 0;
        for await (const sample of sink.samplesAtTimestamps(todo.map((w) => w.seek))) {
          const w = todo[i++];
          if (!sample) continue;
          try {
            const got = await cropsOfSample(sample, w.crops).catch(() => null);
            if (got) out.set(w.seek, got);
          } finally {
            sample.close();
          }
        }
        return out;
      },
      dispose: () => input.dispose(),
    };
  } catch (e) {
    input.dispose();
    throw e;
  }
}

/**
 * 거친 훑기 — 영상 전체에서 고른 격자(예전과 같은 48장, find-throw.ts coarseGrid)를 가로 COARSE_WIDTH 로 꺼내 가장
 * 크게 움직인 때를 재고, 긴 영상이면 그 앞뒤 띠를 더 촘촘히 꺼낸 뒤(denseBandTimes) 공을 찾아 구간을 정한다.
 *
 * 비용(2026-09-29, 데스크톱 크롬 · 1080×1920 H.264): 되감기 중앙값 약 19ms, 가로 320 'high' 로 그리기 · 읽기 약 50ms —
 * 48장이면 3초 남짓. 폰은 몇 배 느릴 수 있다. 공 찾기 계산은 노드에서 0.1~0.3초.
 *
 * @param focalPerSourceWidth 초점거리 ÷ 원본 가로(거친 장면 가로를 곱하면 그 장면의 초점거리)
 */
/**
 * 거친 훑기가 장면을 받는 길 — 짚을 시각들(차례대로)마다 그 장면을 캔버스에 그리는 함수, 또는 이미 만든 거친 밝기(디코더 길 — 칸
 * 평균), 못 꺼내면 null
 */
type CoarseSource = {
  width: number;
  height: number;
  draws: (
    seeks: number[],
    w: number,
    h: number
  ) => AsyncGenerator<((ctx: CanvasRenderingContext2D, w: number, h: number) => void) | Float32Array | null>;
};

async function planFromCoarse(
  source: CoarseSource,
  duration: number,
  table: FrameTable | null,
  approach: Approach,
  focalPerSourceWidth: number,
  timing: { findMs: number; seeks: number; seekWaitMs: number; drawMs: number },
  onProgress?: (ratio: number) => void
): Promise<ThrowPlan> {
  const w = COARSE_WIDTH;
  const h = Math.max(1, Math.round((w * source.height) / source.width));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { times, step } = coarseGrid(duration);
  if (!ctx) return { windows: [{ kind: 'whole', from: 0, to: duration }], ball: null, peak: null };
  /* 크게 줄이므로(원본 1080 → 320) 미리 흐려 줄이게 한다 — 작은 공이 깨지지 않게 */
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  /* 표가 있으면 격자 시각에 보이는 장면의 한가운데를 짚고, 공 찾기에는 그 장면의 시계 시각을 쓴다 */
  const at = (t: number) => {
    if (!table) return { seek: t, label: t };
    const k = sampleIndexAt(table, t);
    return { seek: seekTimeOf(table, k), label: table.clock(k) };
  };
  const samples: (ThrowSample & { grid: number })[] = [];
  /* 시각들을 차례로 그려 밝기로 — 못 꺼낸 장면에서 멈춘다(예전처럼) */
  async function* grabs(ts: number[]) {
    const marks = ts.map(at);
    let k = 0;
    for await (const draw of source.draws(
      marks.map((m) => m.seek),
      w,
      h
    )) {
      const { label } = marks[k++];
      if (!draw) return;
      if (draw instanceof Float32Array) {
        yield { label, luma: draw };
        continue;
      }
      const d0 = now();
      draw(ctx as CanvasRenderingContext2D, w, h);
      const luma = toLuma((ctx as CanvasRenderingContext2D).getImageData(0, 0, w, h).data, w, h);
      timing.drawMs += now() - d0;
      yield { label, luma };
    }
  }

  /* 고른 격자 — 가장 크게 움직인 때는 예전과 똑같이(앞 장과 차이 합이 가장 큰 사이의 한가운데) */
  let prev: Float32Array | null = null;
  let best = -1;
  let peak: number | null = null;
  let j = -1;
  for await (const got of grabs(times)) {
    const t = times[++j];
    if (prev) {
      let diff = 0;
      for (let i = 0; i < got.luma.length; i++) diff += Math.abs(got.luma[i] - prev[i]);
      if (diff > best) {
        best = diff;
        peak = t - step / 2;
      }
    }
    prev = got.luma;
    /* 공 찾기용으로 한 바이트씩(가로 320 · 48장이면 9MB 남짓) */
    if (approach === 'receding') samples.push({ grid: t, t: got.label, luma: Uint8Array.from(got.luma, (v) => Math.round(v)) });
    onProgress?.(((j + 1) / times.length) * 0.8);
  }
  if (approach === 'receding') {
    const band = denseBandTimes(duration, step, peak);
    let b = -1;
    for await (const got of grabs(band)) {
      const t = band[++b];
      samples.push({ grid: t, t: got.label, luma: Uint8Array.from(got.luma, (v) => Math.round(v)) });
      onProgress?.(0.8 + ((b + 1) / band.length) * 0.2);
    }
    samples.sort((a, b) => a.t - b.t);
  }
  onProgress?.(1);
  const p0 = now();
  const plan = planThrowWindows({
    duration,
    approach: approach === 'approaching' ? 'approaching' : 'receding',
    samples,
    width: w,
    height: h,
    focalPx: focalPerSourceWidth * w,
    peak,
  });
  timing.findMs = now() - p0;
  return plan;
}
