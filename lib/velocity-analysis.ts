import type { AnalyzeResult, Approach } from '@/lib/velocity-engine/analyze-frames';
import type { AbsAnalysis } from '@/lib/abs/analysis';
import type { DistanceReport } from '@/lib/velocity-engine/analyze-distance';
import { INPUT_SIZE_MISMATCH } from '@/lib/velocity-engine/validate';
import type { FrameTiming, LiveReport } from '@/lib/velocity-engine/live-meter';
import type { ZoneRect } from '@/lib/velocity-setup';
import type { TrailPoint } from '@/lib/velocity-tracer';

/**
 * 엔진이 본 자료를 DB(VelocityPitch.analysis)에 남길 모양으로 — 영상 없이도 다시 맞춰 볼 수 있게.
 *
 * 궤적은 [t, x, y, 지름] 배열(분석 해상도 픽셀, 지름은 다시 잰 값)로 줄여 담는다. 원본 해상도로
 * 되돌리려면 sourceSize.width / analyzeSize.width 를 곱한다. focalPx 는 원본 긴 변 기준.
 * 서버는 lib/velocity-sync.ts 의 sanitizeAnalysis 로 숫자만 걸러 저장한다.
 *
 * v2(모델 1.6.0): 궤적의 지름이 윤곽 자(빛 받은 쪽 테두리의 원)로 바뀌었다 — 1.5.0 까지의 면적 지름과 배율이 달라
 * 섞어 다시 맞추면 안 된다. 그래서 어느 자로 쟀나(ruler) · 가장자리 폭 · 흐림 보정 · 잭나이프 SE 를 같이 싣는다.
 */
export type AnalysisJson = {
  fieldSpeed?: import('./velocity-engine/field-speed').FieldSpeed;
  /** 2 = 모델 1.6~1.8(공 지름 자), 3 = 모델 2.0(거리 자 — distance 가 있다) */
  v: 2 | 3;
  /** 거리 자 — 'limb'(윤곽, 1.6.0) · 'area'(면적, 1.5.0 까지와 시험용) */
  ruler: 'limb' | 'area' | null;
  /**
   * 밝은 배경(하늘 · 해 받은 벽) 앞에서 공이 배경보다 어두워 두 번째 길(극성)로 잰 공만 — 'dark' · 'mixed'(지평선에 걸침) ·
   * 'bright'(넓힌 감지로 궤적만 이어짐). 다시 담은 덮임 자로 재 예전 윤곽 자와 다를 수 있어(확인 못 함) 보정 짝에 섞지 않는다.
   * 예전 길이면 null.
   */
  polarity?: 'bright' | 'dark' | 'mixed' | null;
  /**
   * 대비 길(모델 1.9.0)로 잰 공만 — 'close' 그물코 잇기 없이 · 'center' 거기에 가운데 조건까지 없이(밖 · 표적 그물 앞).
   * 감지가 달라 같은 영상도 값이 달라질 수 있어 보정 짝에 섞지 않는다. 예전 길 · 극성 길이면 null.
   */
  fallback?: 'close' | 'center' | null;
  /** 궤적의 가장자리 폭(분석 px) · 흐림 보정으로 지름에서 뺀 값(분석 px) — 흐린 영상 되짚기 */
  edgeWidthPx: number | null;
  blurCorrectionPx: number | null;
  /** 첫 관측 시점 속도의 잭나이프 SE(km/h) */
  startSeKmh: number | null;
  track: number[][];
  /**
   * 결과 화면이 영상 위에 따라 그린 공 길 — [클립 시각(초), x, y, 지름](장면 비율). 저장한 공을 '잰 직후처럼' 다시 볼 때 쓴다
   * (replayOf). trailAligned 면 영상 속 공으로 시각을 맞춘 것이다. 2026-10-07 부터 — 옛 공은 track 으로 그린다.
   */
  trail?: number[][] | null;
  trailAligned?: boolean;
  analyzeSize: { width: number; height: number };
  sourceSize: { width: number; height: number };
  fps: number | null;
  shakePx: number;
  focalPx: number;
  fitQuality: number | null;
  startKmh: number | null;
  endKmh: number | null;
  frameCount: number;
  approach: Approach;
  /**
   * 카메라 실시간의 촬영 조건(모델 1.7.0) — 알림 코드(LOW_FPS · TIMING · APPROACH · CROPPED · FOV_GUESS · ZOOM · HDR · LOW_RES · BLUR · DARK_BALL ·
   * FALLBACK(모델 1.9.0, 대비 길) · 2.0 의 END_GUESS · SHAKE — lib/velocity-sync.ts LIVE_NOTE_CODES 와 같이 늘린다) · ± 에 더한 σ ·
   * 초점거리를 렌즈 보정으로 쟀나 · 장면 시각의 질 · 장면을 받은 길(워커 직접 · 캔버스 · 화면 스레드)과 워커가 본 장면(형식 · 돌림 ·
   * 크기) · 걸린 줌(2.0 은 2배를 청한다). 영상 파일로 잰 공은 null. 실제 폰(아이폰 웹뷰)에서 어떻게 도는지 되짚으려고.
   */
  live: {
    notes: string[];
    sigmaRel: number;
    focalFromLens: boolean;
    timing: FrameTiming | null;
    pipeline: string | null;
    frame: LiveReport['frame'] | null;
    zoom?: number | null;
  } | null;
  /**
   * 잰 순간의 스트라이크 존 — 카메라 장면 비율(0~1, lib/velocity-setup.ts ZoneRect). 영상 클립도 같은 장면이라 볼 때 그대로
   * 겹쳐 그린다(설정 '영상에 스트라이크 존 표시'). 카메라로 잰 공만 — 영상 파일 · 옛 공은 없음.
   */
  zoneRect?: ZoneRect | null;
  /** 기준 조건(1080p · 60fps · 2배가 진짜 줌 · 손떨림 보정) 밖에서 잰 까닭 — 비었으면 기준대로(2026-10-08) */
  offStandard?: string[];
  /**
   * 모델 2.0(거리 자, lib/velocity-engine/analyze-distance.ts) — 넣은 거리 · 숙임 · 비행 끝을 무엇으로 정했나 · 3차원/수평 속력 ·
   * 위로 던진 각. 관리자가 다시 잴 때 거리를 여기서 꺼낸다. 1.x 로 잰 공은 없음.
   */
  distance?: Omit<DistanceReport, 'seeds' | 'seedFrame' | 'timingMs' | 'shaky' | 'path' | 'preSize'> | null;
  /** ABS(볼 · 스트라이크 자동 판정) — 보정 · 깊이 · 통과점 · 판정(lib/abs/analysis.ts). ABS 세션의 공만, 2026-10-18 */
  abs?: AbsAnalysis | null;
};

/**
 * 넣은 거리로 쟀는데 공 크기로 본 끝 거리가 15% 넘게 다른가(INPUT_SIZE_MISMATCH) — 공을 미트까지 따라가지 못해 값이 크게 틀릴 수 있다.
 * 세션 최고 · 평균에서 빼고 알린다. 다르면 두 거리, 아니면 null(거리 자동 · 1.x 공도 null). 세션 거리로 다시 판정한 공(sizeRefM, 2.5.3)은
 * 그 거리와 견준다.
 */
export function distanceMismatch(
  analysis: unknown
): { input: number; size: number } | null {
  const d = (
    analysis as {
      distance?: { distanceSource?: unknown; inputDistM?: unknown; sizeDistM?: unknown; sizeRefM?: unknown };
    } | null
  )?.distance;
  if (!d || d.distanceSource !== 'input') return null;
  const input = Number(d.sizeRefM ?? d.inputDistM);
  const size = Number(d.sizeDistM);
  if (!(input > 0) || !(size > 0) || d.sizeDistM == null) return null;
  return Math.abs(size / input - 1) > INPUT_SIZE_MISMATCH ? { input, size } : null;
}

export function analysisOf(
  result: AnalyzeResult & { live?: LiveReport; distance?: DistanceReport },
  approach: Approach
): AnalysisJson {
  const m = result.measure;
  const d = result.diameter;
  const dist = result.distance;
  return {
    v: dist ? 3 : 2,
    distance: dist
      ? {
          method: dist.method,
          why: dist.why,
          calibEligible: dist.calibEligible,
          distanceM: dist.distanceM,
          inputDistM: dist.inputDistM,
          sizeDistM: dist.sizeDistM,
          sizeRefM: dist.sizeRefM,
          kmhAtInput: dist.kmhAtInput,
          kmhAtSize: dist.kmhAtSize,
          distanceSource: dist.distanceSource,
          tiltRad: Math.round(dist.tiltRad * 10000) / 10000,
          impact: dist.impact,
          te: dist.te != null ? Math.round(dist.te * 10000) / 10000 : null,
          flightFrames: dist.flightFrames,
          extended: dist.extended,
          rmsPx: dist.rmsPx,
          kmh3d: dist.kmh3d,
          kmhHorizontal: dist.kmhHorizontal,
          firstDepthM: dist.firstDepthM,
          launchDeg: dist.launchDeg,
          /* 원인 찾기용 — 되돌린 릴리스 자리 · 끝 크기 비 · 지름–깊이 기울기 · 흔들림 */
          releasePx: dist.releasePx,
          endSizeRatio: dist.endSizeRatio,
          sizeSlope: dist.sizeSlope,
          shakePx: dist.shakePx,
          stabilized: dist.stabilized,
          stabResidPx: dist.stabResidPx,
          /* ABS 재판정용 궤적 스냅샷(lib/abs/analysis.ts) — 잰 공에만 */
          fit: dist.fit ?? null,
        }
      : null,
    ruler: d ? d.ruler : null,
    polarity: d?.polarity ?? null,
    fallback: result.fallback ?? null,
    edgeWidthPx: d ? d.edgeWidthPx : null,
    blurCorrectionPx: d ? d.blurCorrectionPx : null,
    startSeKmh: m.ok && Number.isFinite(m.detail.startSeKmh) ? m.detail.startSeKmh : null,
    track: result.track.map((o) => [
      Math.round(o.t * 10000) / 10000,
      Math.round(o.x * 100) / 100,
      Math.round(o.y * 100) / 100,
      Math.round(o.diameterPx * 1000) / 1000,
    ]),
    analyzeSize: result.analyzeSize,
    sourceSize: result.sourceSize,
    fps: result.fps,
    shakePx: result.shakePx,
    focalPx: result.focalPx,
    fitQuality: m.ok ? m.detail.fitQuality : null,
    startKmh: m.ok ? m.detail.startKmh : null,
    endKmh: m.ok ? m.detail.endKmh : null,
    frameCount: result.frameCount,
    approach,
    live: result.live
      ? {
          notes: result.live.notes.map((n) => n.code),
          sigmaRel: result.live.sigmaRel,
          focalFromLens: result.live.focalFrom === 'lens',
          timing: result.live.timing,
          pipeline: result.live.pipeline ?? null,
          frame: result.live.frame ?? null,
          zoom: result.live.zoom ?? null,
        }
      : null,
  };
}

/** 저장한 공을 '잰 직후처럼' 다시 보는 자료 — 공 길(장면 비율), 클립 시각 = t + offset, 영상 속 공으로 맞출 폭(초) */
export type ReplayView = {
  points: TrailPoint[];
  offset: number;
  alignRange: number;
  frame: { width: number; height: number };
};

/**
 * 저장한 분석(VelocityPitch.analysis)에서 다시 볼 공 길. 결과 화면이 남긴 길(trail)이 있으면 그것, 없으면(2026-10-07 전 공) 잡힌 공
 * 자리(track). 카메라로 잰 공의 클립 시각은 녹화기의 '시작' 알림 시각으로 정해 0.2~0.85초씩 어긋나 있어(아이폰 2026-10-07 4개),
 * 화면이 영상 속 공으로 넓게(±0.9초) 다시 맞춘다. 영상 파일로 잰 공은 그 영상의 시각 그대로다.
 */
export function replayOf(
  raw: unknown,
  clipEventSec: number | null,
  source: string
): ReplayView | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Partial<AnalysisJson>;
  const size = a.analyzeSize;
  if (!size || !(size.width > 0) || !(size.height > 0)) return null;
  const ok = (q: unknown): q is number[] =>
    Array.isArray(q) &&
    q.length >= 4 &&
    q.slice(0, 4).every((v) => typeof v === 'number' && Number.isFinite(v));
  if (Array.isArray(a.trail) && a.trail.length >= 2 && a.trail.every(ok)) {
    return {
      points: a.trail.map(([t, x, y, d]) => ({ t, x, y, d })),
      offset: 0,
      alignRange: a.trailAligned ? 0.15 : 0.9,
      frame: size,
    };
  }
  if (!Array.isArray(a.track) || a.track.length < 2 || !a.track.every(ok)) return null;
  const points = a.track.map(([t, x, y, d]) => ({
    t,
    x: x / size.width,
    y: y / size.height,
    d: d / size.width,
  }));
  const file = source === 'file';
  return {
    points,
    /* 카메라: 공이 처음 보인 때가 클립 사건 시각 둘레(평균 0.3초 뒤)라고 보고 넓게 맞춘다 */
    offset: file ? 0 : (clipEventSec ?? 0) + 0.3 - points[0].t,
    alignRange: file ? 0.15 : 0.9,
    frame: size,
  };
}
