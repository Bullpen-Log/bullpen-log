import { useEventListener } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoPlayer, type VideoSource } from 'expo-video';
import { useCallback, useEffect, useEffectEvent, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { videoTrackAspect } from '@/lib/exercise-video-state';
import {
  clipLoopView,
  createClipLoop,
  reduceClipLoop,
  sameClipView,
  type ClipCommand,
  type ClipLoopEvent,
  type ClipLoopOptions,
  type ClipLoopState,
  type ClipLoopView,
} from '@/lib/workout/guide/clip-loop';
import { CLIP_RATES, type GuideClip as GuideClipData } from '@/lib/workout/guide/contract';
import { GUIDE_A11Y, GUIDE_LABELS } from '@/lib/workout/guide/copy';
import { call } from '~/pitch/api';
import { Icon } from '~/shell/icon';
import { activeExerciseVideo, nextVideoId } from '~/workout/exercise-video-active';
import { useExerciseVideoLifecycle, useOffscreenPause } from '~/workout/exercise-video-visibility';
import { LocalVideo } from '../../../modules/local-video';

/**
 * 첫 운동 가이드 '왜 하나요?'의 구간 클립 — 승인된 구간을 1×, 1×, 1×, 0.5× 로 끝없이 되풀이한다(FIRST-EXERCISE-GUIDE r1).
 * 순서 · 세대 · 확인은 순수 기계(lib/workout/guide/clip-loop.ts)가 정하고, 이 부품은 expo-video 재생기 하나에 명령을 옮기기만 한다.
 *
 * - 늘 소리 없음 · 반복 끔(반복은 기계가 시작으로 옮겨 한다) · 시간 알림 0.05초 · 옮기기 정밀도 0.
 * - 옮긴 뒤 재생기 위치 · 배속 · 준비를 장면마다 읽어 확인하고(최대 1.5초, 닿지 않으면 기계가 다시 옮기거나 오류) 그 뒤에만 튼다.
 * - 운동영상 하나만 재생(activeExerciseVideo) — 다른 영상이 틀리면 멈춘다. 화면 이탈 · 앱이 뒤로 · 화면 밖 · 단계 변경(active=false) · 해제 때 멈춘다.
 *   화면 · 앱으로 돌아오면 지금 반복을 처음부터(사용자가 멈췄거나 동작 줄이기면 그대로 멈춤).
 * - 동작 줄이기(접근성)가 켜져 있으면 멈춘 채 시작하고 재생 단추를 기다린다. 설정을 읽기 전에는 틀지 않는다.
 * - 불러오기 · 재생 오류면 onState('error') 를 알리고 아무것도 그리지 않는다(부모가 글로 안내 — 운동 시작 단추를 막지 않는다).
 *
 * 영상: 'owned' 는 앱의 운동영상과 같은 길(폰에 받아 둔 720p 판 → 없으면 서버 주소, ~/workout/parts.tsx libraryUri 를 옮김 — 그 함수는 내보내지 않아서),
 * 'fixture' 는 require() 로 넣은 앱 안 시험 영상 번호. 실제 기기 재생은 이 파일로 확인되지 않는다(시험은 순수 기계만).
 */

export type GuideClipStatus = 'loading' | 'playing' | 'paused' | 'error';

/** 옮기기 확인을 기다리는 최대 시간(ms) — 넘으면 기계에 seekStalled */
const SEEK_CONFIRM_MS = 1500;

export function GuideClip({
  clip,
  label,
  onState,
  active = true,
}: {
  clip: GuideClipData;
  /** 화면 읽기에 쓰는 클립 이름(예: 목적 이름표) */
  label: string;
  onState?: (status: GuideClipStatus) => void;
  /** 이 클립이 있는 단계가 지금 보이나 — false 가 되면 멈추고(끝 상태), 다시 true 면 처음 반복부터 */
  active?: boolean;
}) {
  const resolved = useClipSource(clip.source);
  const sourcePhase = !resolved ? 'loading' : resolved.failed || resolved.source == null ? 'error' : 'ready';
  const report = useEffectEvent((status: GuideClipStatus) => onState?.(status));
  useEffect(() => {
    if (sourcePhase !== 'ready') report(sourcePhase);
  }, [sourcePhase]);

  if (!resolved) {
    return (
      <View style={[s.stage, { aspectRatio: 16 / 9 }, s.center]} accessibilityLabel={GUIDE_LABELS.settingsLoading}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }
  if (sourcePhase === 'error' || resolved.source == null) return null;
  return (
    <ClipStage
      key={`${resolved.key}@${clip.start}-${clip.end}`}
      source={resolved.source}
      start={clip.start}
      end={clip.end}
      label={label}
      active={active}
      onStatus={onState}
    />
  );
}

/* ------------------------------------ 영상 주소 ------------------------------------ */

type Resolved = { key: string; source: VideoSource | null; failed: boolean };

function useClipSource(src: GuideClipData['source']): Resolved | null {
  const path = src.kind === 'owned' ? src.path : null;
  const asset = src.kind === 'fixture' ? src.asset : null;
  const [owned, setOwned] = useState<Resolved | null>(null);
  useEffect(() => {
    if (path == null) return;
    let alive = true;
    resolveOwnedUri(path).then(
      (uri) => alive && setOwned({ key: `owned:${path}`, source: uri, failed: !uri }),
      () => alive && setOwned({ key: `owned:${path}`, source: null, failed: true })
    );
    return () => {
      alive = false;
    };
  }, [path]);
  if (asset != null) return { key: `fixture:${asset}`, source: asset, failed: false };
  if (path == null) return { key: 'none', source: null, failed: true };
  return owned?.key === `owned:${path}` ? owned : null;
}

/** 'library/<uuid>.mp4' → '<uuid>' — 폰에 받아 둔 파일 이름(~/workout/parts.tsx 와 같은 규칙) */
const libraryKey = (path: string) => /^library\/([\w-]{1,64})\.\w+$/.exec(path)?.[1] ?? null;

/** 폰에 있으면 그 파일, 없으면 720p HEVC 판 주소를 받아 폰에 두고 튼다(받기 실패면 주소로) — ~/workout/parts.tsx libraryUri 와 같다 */
async function resolveOwnedUri(path: string): Promise<string | null> {
  const key = libraryKey(path);
  if (key) {
    const local = await LocalVideo.libraryLoad({ key }).catch(() => null);
    if (local) return `file://${local.path}`;
  }
  const r = await call<{ urls: Record<string, string> }>('/api/library/video-url', { method: 'POST', body: { paths: [path], small: 'hevc' } });
  const url = r.urls[path];
  if (!url) return null;
  if (!key) return url;
  const got = await LocalVideo.libraryFetch({ key, url }).catch(() => null);
  return got ? `file://${got.path}` : url;
}

/* ------------------------------------ 재생기 몰기 ------------------------------------ */

/**
 * 기계 상태와 재생기를 잇는 작은 운전사 — React 밖의 객체라 렌더와 상관없이 같은 기계 · 같은 재생기를 쥔다.
 * 활성화(start)마다 기계를 새로 만들되 세대 번호는 이어 간다(옛 확인 · 알림이 새 기계를 못 건드린다).
 */
class ClipDriver {
  private readonly cfg: ClipLoopOptions;
  private readonly id: string;
  private readonly publish: (v: ClipLoopView) => void;
  private machine: ClipLoopState;
  private player: VideoPlayer | null = null;
  private token = 0;
  private view: ClipLoopView;
  private hidden = { blur: false, background: false };

  constructor(cfg: ClipLoopOptions, id: string, publish: (v: ClipLoopView) => void) {
    this.cfg = cfg;
    this.id = id;
    this.publish = publish;
    this.machine = createClipLoop({ ...cfg, reduceMotion: null, resumeOnForeground: false });
    this.view = clipLoopView(this.machine);
  }

  start(player: VideoPlayer) {
    this.token += 1;
    this.player = player;
    this.machine = createClipLoop({ ...this.cfg, reduceMotion: null, resumeOnForeground: false, generation: this.machine.generation + 1 });
    if (this.hidden.blur || this.hidden.background) this.machine = reduceClipLoop(this.machine, { type: 'background' }).state;
    this.emitView();
  }

  stop() {
    this.dispatch({ type: 'stepLeave' });
    this.token += 1;
    this.player = null;
    activeExerciseVideo.release(this.id);
  }

  dispatch(event: ClipLoopEvent) {
    const p = this.player;
    if (!p) return;
    const t = reduceClipLoop(this.machine, event);
    this.machine = t.state;
    this.run(p, t.commands);
    this.emitView();
  }

  tick(time: number) {
    this.dispatch({ type: 'tick', time, generation: this.machine.generation });
  }

  ended() {
    this.dispatch({ type: 'playToEnd', generation: this.machine.generation });
  }

  /** 화면 이탈 · 앱이 뒤로 */
  hide(reason: 'blur' | 'background') {
    this.hidden[reason] = true;
    this.dispatch({ type: 'background' });
  }

  /** 화면 · 앱으로 돌아옴 — 둘 다 보일 때만 */
  show(reason: 'blur' | 'background') {
    if (!this.hidden[reason]) return;
    this.hidden[reason] = false;
    if (!this.hidden.blur && !this.hidden.background) this.dispatch({ type: 'foreground' });
  }

  private emitView() {
    const v = clipLoopView(this.machine);
    if (sameClipView(v, this.view)) return;
    this.view = v;
    this.publish(v);
  }

  private run(p: VideoPlayer, commands: readonly ClipCommand[]) {
    for (const c of commands) {
      if (c.type === 'play') activeExerciseVideo.activate(this.id, () => this.dispatch({ type: 'pause' }));
      runCommand(p, c);
      if (c.type === 'seek') this.confirmSeek(p, c.generation);
    }
  }

  /** 옮긴 뒤 장면마다 위치 · 배속 · 준비를 읽어 기계에 알린다 — 시간이 지났다고 성공으로 치지 않는다 */
  private confirmSeek(p: VideoPlayer, generation: number) {
    const token = this.token;
    const t0 = Date.now();
    const pending = () => this.player === p && this.token === token && this.machine.phase === 'seeking' && this.machine.pendingSeek?.generation === generation;
    const frame = () => {
      if (!pending()) return;
      const snap = readPlayer(p);
      if (!snap) return this.dispatch({ type: 'error' });
      if (snap.ready) this.dispatch({ type: 'seekConfirmed', position: snap.time, rate: snap.rate, generation });
      if (!pending()) return;
      if (Date.now() - t0 > SEEK_CONFIRM_MS) return this.dispatch({ type: 'seekStalled', generation });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

/* 재생기 값은 훅 밖 함수에서 바꾼다(컴포넌트 안에서 훅 값을 바꾸면 린트가 막는다 — ~/workout/parts.tsx 와 같다). 해제된 재생기 오류는 삼킨다 */
function runCommand(p: VideoPlayer, c: ClipCommand) {
  try {
    if (c.type === 'mute') p.muted = true;
    else if (c.type === 'setRate') p.playbackRate = c.rate;
    else if (c.type === 'pause') p.pause();
    else if (c.type === 'play') p.play();
    else p.currentTime = c.to;
  } catch {
    /* 이미 해제됨 */
  }
}

function readPlayer(p: VideoPlayer): { ready: boolean; time: number; rate: number } | null {
  try {
    return { ready: p.status === 'readyToPlay', time: p.currentTime, rate: p.playbackRate };
  } catch {
    return null;
  }
}

function setupPlayer(p: VideoPlayer) {
  p.muted = true;
  p.loop = false;
  p.timeUpdateEventInterval = 0.05;
  p.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
}

/* ------------------------------------ 화면 ------------------------------------ */

function ClipStage({
  source,
  start,
  end,
  label,
  active,
  onStatus,
}: {
  source: VideoSource;
  start: number;
  end: number;
  label: string;
  active: boolean;
  onStatus?: (status: GuideClipStatus) => void;
}) {
  const player = useVideoPlayer(source, setupPlayer);
  const [shown, setShown] = useState<ClipLoopView>(() => clipLoopView(createClipLoop({ start, end, rates: CLIP_RATES, reduceMotion: null })));
  const [driver] = useState(() => new ClipDriver({ start, end, rates: CLIP_RATES }, nextVideoId('guide-clip'), setShown));
  const [ratio, setRatio] = useState(16 / 9);
  const stage = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (!active) return;
    driver.start(player);
    let gone = false;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (on) => !gone && driver.dispatch({ type: 'reduceMotion', on }),
      /* 읽지 못하면 멈춘 채 시작(재생 단추로 튼다) */
      () => !gone && driver.dispatch({ type: 'reduceMotion', on: true })
    );
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => driver.dispatch({ type: 'reduceMotion', on }));
    /* 받아 둔 파일은 알림을 달기 전에 준비될 수 있다 */
    void Promise.resolve().then(() => {
      if (!gone && readPlayer(player)?.ready) driver.dispatch({ type: 'ready' });
    });
    return () => {
      gone = true;
      sub.remove();
      driver.stop();
    };
  }, [driver, player, active]);

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') driver.dispatch({ type: 'ready' });
    else if (status === 'error') driver.dispatch({ type: 'error' });
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => driver.tick(currentTime));
  useEventListener(player, 'playToEnd', () => driver.ended());
  useEventListener(player, 'sourceLoad', ({ availableVideoTracks }) => {
    const size = availableVideoTracks[0]?.size;
    setRatio(videoTrackAspect(size?.width, size?.height, 16 / 9));
  });

  useExerciseVideoLifecycle((reason) => driver.hide(reason));
  useFocusEffect(useCallback(() => driver.show('blur'), [driver]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') driver.show('background');
    });
    return () => sub.remove();
  }, [driver]);
  useOffscreenPause(stage, shown.wantsPlay, () => driver.dispatch({ type: 'pause' }));

  const status: GuideClipStatus = shown.status === 'playing' ? 'playing' : shown.status === 'error' ? 'error' : shown.status === 'loading' ? 'loading' : 'paused';
  const report = useEffectEvent((st: GuideClipStatus) => onStatus?.(st));
  useEffect(() => report(status), [status]);

  if (status === 'error') return null;
  const rateText = shown.rate === 0.5 ? GUIDE_LABELS.rateHalf : GUIDE_LABELS.rateNormal;
  const a11y = status === 'paused' ? GUIDE_A11Y.clipPaused(label) : GUIDE_A11Y.clip(label, rateText, shown.repetition);
  const toggle = () => driver.dispatch({ type: shown.wantsPlay ? 'pause' : 'resume' });
  return (
    <View ref={stage} style={[s.stage, { aspectRatio: ratio }]}>
      <View accessible accessibilityRole="image" accessibilityLabel={a11y} style={StyleSheet.absoluteFill}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          nativeControls={false}
          fullscreenOptions={{ enable: false }}
          allowsPictureInPicture={false}
          contentFit="contain"
          pointerEvents="none"
        />
      </View>
      {status === 'loading' ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.center]}>
          <ActivityIndicator color="#fff" />
        </View>
      ) : null}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.rate}>
        <Text style={s.rateText}>{rateText}</Text>
      </View>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={shown.wantsPlay ? GUIDE_LABELS.pause : GUIDE_LABELS.play}
        hitSlop={4}
        style={({ pressed }) => [s.button, pressed && { opacity: 0.7 }]}
      >
        <Icon name={shown.wantsPlay ? 'pause' : 'play'} size={18} color="#fff" />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  stage: { width: '100%', maxHeight: 360, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  rate: { position: 'absolute', left: 8, top: 8, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: 'rgba(0,0,0,0.55)' },
  rateText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  button: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
});
