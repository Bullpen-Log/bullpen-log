/**
 * 첫 운동 가이드 '왜 하나요?' 구간 클립의 재생 순서(FIRST-EXERCISE-GUIDE r1) — 정상 속도 세 번, 절반 속도 한 번(CLIP_RATES)을 끝없이 되풀이한다.
 * 순수 상태 기계: 화면 · react-native · expo 를 모른다. 사건 하나를 받아 새 상태와 재생기에 보낼 명령 목록을 돌려준다.
 *
 * 규칙
 *  - 반복마다 [소리 끔 → 배속 → 멈춤 → 시작으로 옮기기]를 보내고, 실제 위치(시작 ± epsilon)와 배속을 확인(seekConfirmed)한 뒤에만 play 를 낸다.
 *    배속 다음의 멈춤은 iOS expo-video 가 멈춘 영상에 배속을 쓰면 바로 움직이는 것을 막는다.
 *  - 한 반복의 끝(t ≥ end − epsilon 또는 playToEnd)은 세대마다 한 번만 센다. 옛 세대 · 확인 전 · 경계 떨림 · 겹친 끝 알림은 무시한다.
 *  - 끝을 세려면 그 반복에서 끝 근처(end − 3·epsilon 위)가 아닌 새 시간 알림을 하나 받아야 한다(armed) — 옮기기 전에 쌓여
 *    늦게 온 끝 근처 알림(경계에서 앞뒤로 떨려도)을 새 반복의 끝으로 세지 않는다. 알림은 차례대로 오므로 옛 알림이 새 알림보다 먼저 온다.
 *    그래서 구간은 4·epsilon 보다 길어야 한다(짧으면 오류).
 *  - 멈춤 · 뒤로 감 · 단계 떠남은 재생을 멈추고 세대를 올린다. 다시 틀면 지금 반복을 처음부터 — 건너뛰거나 두 번 세지 않는다.
 *  - 동작 줄이기가 켜져 있으면 멈춘 채 시작하고 명시적 재생을 기다린다. 아직 모르면(null) 알 때까지 시작하지 않는다. 늘 소리 없음.
 *  - 단계 떠남(stopped) · 오류(error)는 끝 상태다 — 그 뒤 사건은 아무것도 틀지 않는다(다시 보이면 새 기계를 만든다).
 */
import { CLIP_RATES } from '@/lib/workout/guide/contract';

export const CLIP_EPSILON = 0.06;
/** 배속 확인 허용 차 */
export const CLIP_RATE_TOLERANCE = 0.01;
/** 끝 근처 띠(× epsilon) — 이 띠 안의 알림으로는 끝 셀 준비(armed)를 하지 않는다 */
export const CLIP_ARM_BAND = 3;
/** 옮기기가 닿지 않을 때 다시 옮기는 횟수 — 넘으면 오류 */
export const CLIP_SEEK_RETRIES = 2;

export type ClipPhase = 'idle' | 'seeking' | 'playing' | 'paused' | 'stopped' | 'error';

export type ClipCommand =
  | { type: 'seek'; to: number; generation: number }
  | { type: 'setRate'; rate: number }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'mute' };

/** 재생을 막는 까닭 — user: 사용자 멈춤(또는 다른 영상 · 화면 밖), motion: 동작 줄이기, background: 앱이 뒤 · 화면 이탈 */
export type ClipHolds = Readonly<{ user: boolean; motion: boolean; background: boolean }>;

export type ClipLoopState = Readonly<{
  start: number;
  end: number;
  rates: readonly number[];
  epsilon: number;
  resumeOnForeground: boolean;
  phase: ClipPhase;
  /** rates 안의 차례(0 부터) */
  rep: number;
  /** 네 번 묶음을 다 돈 횟수 */
  cycle: number;
  generation: number;
  pendingSeek: Readonly<{ to: number; generation: number }> | null;
  /** 재생기가 한 번이라도 준비됐나 */
  loaded: boolean;
  /** 동작 줄이기 — 아직 모르면 null */
  reduceMotion: boolean | null;
  holds: ClipHolds;
  /** 이번 반복에서 끝 근처가 아닌 새 시간 알림을 받았나 — 받기 전에는 끝을 세지 않는다 */
  armed: boolean;
  seekRetries: number;
}>;

export type ClipTransition = { state: ClipLoopState; commands: ClipCommand[] };

export type ClipLoopOptions = {
  start: number;
  end: number;
  rates?: readonly number[];
  epsilon?: number;
  /** 기본 false(안다). 앱은 접근성 설정을 읽기 전 null 을 넘긴다 */
  reduceMotion?: boolean | null;
  /** 앱이 앞으로 돌아오면 지금 반복을 처음부터 다시 튼다(사용자 멈춤 · 동작 줄이기면 틀지 않는다). 기본 true */
  resumeOnForeground?: boolean;
  /** 처음 세대 — 같은 재생기에 기계를 새로 만들 때 옛 세대 번호와 겹치지 않게 */
  generation?: number;
};

export type ClipLoopEvent =
  | { type: 'ready' }
  | { type: 'seekConfirmed'; position: number; rate: number; generation: number }
  | { type: 'seekStalled'; generation: number }
  | { type: 'tick'; time: number; generation: number }
  | { type: 'playToEnd'; generation: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'background' }
  | { type: 'foreground' }
  | { type: 'stepLeave' }
  | { type: 'reduceMotion'; on: boolean }
  | { type: 'error' };

const NO_HOLDS: ClipHolds = { user: false, motion: false, background: false };

function validConfig(start: number, end: number, rates: readonly number[], epsilon: number): boolean {
  return (
    Number.isFinite(start) &&
    start >= 0 &&
    Number.isFinite(end) &&
    Number.isFinite(epsilon) &&
    epsilon > 0 &&
    end - start > (CLIP_ARM_BAND + 1) * epsilon &&
    rates.length > 0 &&
    rates.every((r) => Number.isFinite(r) && r > 0)
  );
}

export function createClipLoop(opts: ClipLoopOptions): ClipLoopState {
  const rates = opts.rates ?? CLIP_RATES;
  const epsilon = opts.epsilon ?? CLIP_EPSILON;
  const generation = opts.generation != null && Number.isInteger(opts.generation) && opts.generation >= 0 ? opts.generation : 0;
  const reduceMotion = opts.reduceMotion === undefined ? false : opts.reduceMotion;
  return {
    start: opts.start,
    end: opts.end,
    rates,
    epsilon,
    resumeOnForeground: opts.resumeOnForeground ?? true,
    phase: validConfig(opts.start, opts.end, rates, epsilon) ? 'idle' : 'error',
    rep: 0,
    cycle: 0,
    generation,
    pendingSeek: null,
    loaded: false,
    reduceMotion,
    holds: reduceMotion === true ? { ...NO_HOLDS, motion: true } : NO_HOLDS,
    armed: false,
    seekRetries: 0,
  };
}

/* ------------------------------------ 도우미 ------------------------------------ */

const same = (state: ClipLoopState): ClipTransition => ({ state, commands: [] });
const live = (s: ClipLoopState) => s.phase !== 'stopped' && s.phase !== 'error';
const running = (s: ClipLoopState) => s.phase === 'seeking' || s.phase === 'playing';
const canPlay = (s: ClipLoopState) => s.reduceMotion !== null && !s.holds.user && !s.holds.motion && !s.holds.background;

/** 반복 하나를 준비 — 새 세대로 배속을 맞추고 멈춘 채 시작으로 옮긴다. play 는 확인 뒤에 */
function prepare(s: ClipLoopState, rep: number, cycle: number, seekRetries = 0): ClipTransition {
  const generation = s.generation + 1;
  return {
    state: { ...s, phase: 'seeking', rep, cycle, generation, pendingSeek: { to: s.start, generation }, armed: false, seekRetries },
    commands: [{ type: 'mute' }, { type: 'setRate', rate: s.rates[rep] }, { type: 'pause' }, { type: 'seek', to: s.start, generation }],
  };
}

/** 재생을 멈추고 세대를 올린다(늦게 온 확인 · 시간 · 끝 알림이 더는 아무것도 못 바꾼다) */
function halt(s: ClipLoopState, phase: ClipPhase): ClipTransition {
  return { state: { ...s, phase, generation: s.generation + 1, pendingSeek: null, armed: false }, commands: [{ type: 'pause' }] };
}

/** 아직 시작 전(idle) — 재생기 준비 · 동작 줄이기를 다 알면 틀거나 멈춘 채 둔다 */
function settle(s: ClipLoopState): ClipTransition {
  if (s.phase !== 'idle' || !s.loaded || s.reduceMotion === null) return same(s);
  if (canPlay(s)) return prepare(s, s.rep, s.cycle);
  return { state: { ...s, phase: 'paused' }, commands: [{ type: 'mute' }, { type: 'pause' }] };
}

/** 반복 하나가 끝났다 — 다음 차례(네 번째 뒤에는 처음으로, 묶음 수 +1) */
function advance(s: ClipLoopState): ClipTransition {
  const next = (s.rep + 1) % s.rates.length;
  return prepare(s, next, s.cycle + (next === 0 ? 1 : 0));
}

/* ------------------------------------ 사건 ------------------------------------ */

/** 재생기 준비됨(첫 준비 · 버퍼링 끝 모두) — 시작 전일 때만 뜻이 있다 */
export function clipReady(s: ClipLoopState): ClipTransition {
  if (s.phase !== 'idle') return same(s);
  return settle({ ...s, loaded: true });
}

/** 옮기기를 확인한 위치 · 배속 — 지금 세대의 시작 ± epsilon 이고 배속이 맞을 때만 play */
export function clipSeekConfirmed(s: ClipLoopState, position: number, generation: number, rate: number): ClipTransition {
  const p = s.pendingSeek;
  if (s.phase !== 'seeking' || !p || p.generation !== generation || generation !== s.generation) return same(s);
  if (!Number.isFinite(position) || Math.abs(position - p.to) > s.epsilon) return same(s);
  const want = s.rates[s.rep];
  if (!Number.isFinite(rate) || Math.abs(rate - want) > CLIP_RATE_TOLERANCE) {
    return { state: s, commands: [{ type: 'setRate', rate: want }, { type: 'pause' }] };
  }
  return { state: { ...s, phase: 'playing', pendingSeek: null, armed: false }, commands: [{ type: 'play' }] };
}

/** 옮기기가 제한 시간 안에 닿지 않았다 — 다시 옮기고, 여러 번이면 오류 */
export function clipSeekStalled(s: ClipLoopState, generation: number): ClipTransition {
  if (s.phase !== 'seeking' || s.pendingSeek?.generation !== generation) return same(s);
  if (s.seekRetries < CLIP_SEEK_RETRIES) return prepare(s, s.rep, s.cycle, s.seekRetries + 1);
  return halt(s, 'error');
}

/** 재생 시간 알림 */
export function clipTick(s: ClipLoopState, time: number, generation: number): ClipTransition {
  if (s.phase !== 'playing' || generation !== s.generation || !Number.isFinite(time)) return same(s);
  if (time >= s.end - s.epsilon) return s.armed ? advance(s) : same(s);
  if (!s.armed && time >= s.start - s.epsilon && time < s.end - CLIP_ARM_BAND * s.epsilon) return same({ ...s, armed: true });
  return same(s);
}

/** 영상 파일 끝에 닿음(끝 = 파일 끝인 구간) */
export function clipPlayToEnd(s: ClipLoopState, generation: number): ClipTransition {
  if (s.phase !== 'playing' || generation !== s.generation || !s.armed) return same(s);
  return advance(s);
}

/** 사용자 멈춤(다른 영상이 틀리거나 화면 밖으로 나갈 때도) */
export function clipPause(s: ClipLoopState): ClipTransition {
  if (!live(s)) return same(s);
  const next = { ...s, holds: { ...s.holds, user: true } };
  return running(s) ? halt(next, 'paused') : same(next);
}

/** 사용자의 명시적 재생 — 지금 반복을 처음부터. 이미 재생 중이면 아무것도 안 한다 */
export function clipResume(s: ClipLoopState): ClipTransition {
  if (!live(s) || running(s)) return same(s);
  const next = { ...s, holds: { ...s.holds, user: false, motion: false } };
  if (next.phase === 'idle') return settle(next);
  return canPlay(next) ? prepare(next, next.rep, next.cycle) : same(next);
}

/** 앱이 뒤로 감 · 화면 이탈 */
export function clipBackground(s: ClipLoopState): ClipTransition {
  if (!live(s)) return same(s);
  const next = { ...s, holds: { ...s.holds, background: true } };
  return running(s) ? halt(next, 'paused') : same(next);
}

/** 앱 · 화면으로 돌아옴 — 다른 까닭이 없으면 지금 반복을 처음부터 */
export function clipForeground(s: ClipLoopState): ClipTransition {
  if (!live(s) || !s.holds.background) return same(s);
  let holds: ClipHolds = { ...s.holds, background: false };
  if (!s.resumeOnForeground && s.phase === 'paused') holds = { ...holds, user: true };
  const next = { ...s, holds };
  if (next.phase === 'idle') return settle(next);
  if (next.phase === 'paused' && canPlay(next)) return prepare(next, next.rep, next.cycle);
  return same(next);
}

/** 단계를 떠남 · 가이드를 닫음 — 끝 상태 */
export function clipStepLeave(s: ClipLoopState): ClipTransition {
  if (s.phase === 'stopped') return same(s);
  return halt(s, 'stopped');
}

/** 동작 줄이기 켬/끔 — 켜면 멈춘 채 명시적 재생을 기다린다. 꺼도 이미 멈춘 클립은 저절로 틀지 않는다 */
export function clipReduceMotion(s: ClipLoopState, on: boolean): ClipTransition {
  if (!live(s) || s.reduceMotion === on) return same(s);
  if (on) {
    const next = { ...s, reduceMotion: true, holds: { ...s.holds, motion: true } };
    if (running(next)) return halt(next, 'paused');
    return next.phase === 'idle' ? settle(next) : same(next);
  }
  const holds: ClipHolds = s.phase === 'paused' && s.holds.motion ? { ...s.holds, motion: false, user: true } : { ...s.holds, motion: false };
  const next = { ...s, reduceMotion: false, holds };
  return next.phase === 'idle' ? settle(next) : same(next);
}

/** 재생기 오류 — 끝 상태 */
export function clipError(s: ClipLoopState): ClipTransition {
  if (!live(s)) return same(s);
  return halt(s, 'error');
}

export function reduceClipLoop(s: ClipLoopState, e: ClipLoopEvent): ClipTransition {
  switch (e.type) {
    case 'ready':
      return clipReady(s);
    case 'seekConfirmed':
      return clipSeekConfirmed(s, e.position, e.generation, e.rate);
    case 'seekStalled':
      return clipSeekStalled(s, e.generation);
    case 'tick':
      return clipTick(s, e.time, e.generation);
    case 'playToEnd':
      return clipPlayToEnd(s, e.generation);
    case 'pause':
      return clipPause(s);
    case 'resume':
      return clipResume(s);
    case 'background':
      return clipBackground(s);
    case 'foreground':
      return clipForeground(s);
    case 'stepLeave':
      return clipStepLeave(s);
    case 'reduceMotion':
      return clipReduceMotion(s, e.on);
    case 'error':
      return clipError(s);
  }
}

/* ------------------------------------ 화면용 ------------------------------------ */

export type ClipLoopView = {
  status: 'loading' | 'playing' | 'paused' | 'stopped' | 'error';
  /** 재생을 원하나(재생 중 · 옮기는 중 · 저절로 시작할 참) — 재생/멈춤 단추의 모양 */
  wantsPlay: boolean;
  rate: number;
  /** 묶음 안 몇 번째 반복(1 부터) */
  repetition: number;
  cycle: number;
};

export function clipLoopView(s: ClipLoopState): ClipLoopView {
  const idleWants = s.phase === 'idle' && !s.holds.user && !s.holds.motion && !s.holds.background && s.reduceMotion !== true;
  const status: ClipLoopView['status'] =
    s.phase === 'idle' ? 'loading' : s.phase === 'seeking' || s.phase === 'playing' ? 'playing' : s.phase;
  return { status, wantsPlay: running(s) || idleWants, rate: s.rates[s.rep] ?? 1, repetition: s.rep + 1, cycle: s.cycle };
}

export const sameClipView = (a: ClipLoopView, b: ClipLoopView) =>
  a.status === b.status && a.wantsPlay === b.wantsPlay && a.rate === b.rate && a.repetition === b.repetition && a.cycle === b.cycle;
