/**
 * 강의를 실제로 본 구간 셈(PITCH-LESSON-01 R1) — 재생기 알림을 받아 '이어서 재생된' 구간만 합친다. 순수 파일(시험 scripts/native-pitch-course-selftest.mts).
 *
 * - 마침 = 자연스러운 끝(끝 직전 구간을 이어 보고 끝에 닿음) + 서로 겹치지 않는 본 구간이 길이의 90% 이상. 한 번 마치면 다시 보아도 거두지 않는다.
 * - 센다: 두 알림 사이에 영상 시간이 벽시계(× 배속)만큼만 나아갔을 때. 알림 간격의 흔들림은 JITTER 만큼 봐준다.
 * - 세지 않는다: 끌어 옮기기(앞 · 뒤로 뛴 거리), 멈춘 동안, 받는 중, 앱이 뒤로 간 동안(break), 다른 영상(source)의 늦은 알림, 같은 곳 두 번.
 * - 끝으로 끌어 넘긴 것은 자연스러운 끝이 아니다(끝 TAIL 초를 이어 보아야 한다). 끝까지 갔지만 가운데를 놓쳤으면 watchGap 이 놓친 곳을 알려 준다.
 */
export const WATCH = {
  /** 알림 간격 흔들림을 봐주는 초 */
  jitter: 0.35,
  /** 한 번에 이어 본 것으로 치는 가장 긴 영상 시간(초) — 그보다 길면 확인할 수 없어 세지 않는다 */
  maxStep: 2,
  /** 이만큼 떨어진 구간은 하나로 잇는다 */
  mergeGap: 0.05,
  /** 마침에 필요한 본 구간 비율 */
  need: 0.9,
  /** 끝 직전 몇 초를 이어 보아야 자연스러운 끝인가(길이의 10% 와 1초 중 짧은 것) */
  tail: 1,
  /** 끝 구간 가운데 실제로 본 몫 */
  tailShare: 0.8,
  /** 장면 알림이 끝에서 이만큼 안이면 끝에 닿은 것 */
  endEpsilon: 0.05,
} as const;

export type Span = readonly [number, number];
export type WatchState = {
  /** 이 재생의 이름(강의 · 판 · 붙인 차례) — 다른 이름의 알림은 버린다 */
  source: string;
  duration: number | null;
  spans: Span[];
  /** 마지막으로 이어 보던 자리 — 멈춤 · 끊김이면 없다 */
  anchor: { t: number; at: number; rate: number } | null;
  position: number;
  /** 자연스러운 끝에 한 번이라도 닿았나 */
  ended: boolean;
  complete: boolean;
};
export type WatchSaved = Pick<WatchState, 'spans' | 'ended' | 'complete' | 'duration' | 'position'>;
export type WatchEvent =
  /** 재생기의 시간 알림 · 재생 바뀜 — playing 이 아니면 거기서 끊는다. at 은 벽시계(ms) */
  | { type: 'tick'; source: string; t: number; at: number; playing: boolean; rate?: number }
  /** 끌어 옮기기 · 받는 중 · 화면 이탈 · 앱이 뒤로 · 닫기 · 배속 바꿈 — 이어 보던 것을 끊는다 */
  | { type: 'break'; source: string; reason?: 'seek' | 'buffer' | 'background' | 'blur' | 'close' | 'rate' | 'error' }
  | { type: 'duration'; source: string; duration: number }
  /** 재생기가 끝에 닿았다 */
  | { type: 'end'; source: string; at: number };

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const clampTo = (t: number, d: number | null) => Math.max(0, d == null ? t : Math.min(d, t));

/** 구간 합치기 — 정렬하고 겹치거나 mergeGap 안이면 잇는다. 길이 밖은 자른다 */
export function mergeSpans(spans: readonly Span[], duration: number | null): Span[] {
  const sorted = spans
    .filter((s) => finite(s[0]) && finite(s[1]))
    .map(([a, b]): [number, number] => [clampTo(a, duration), clampTo(b, duration)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1] + WATCH.mergeGap) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
const addSpan = (spans: readonly Span[], a: number, b: number, d: number | null) => mergeSpans([...spans, [a, b]], d);

/** 본 구간의 합(초) */
export function spanTotal(spans: readonly Span[], from = 0, to = Infinity): number {
  return spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
}
export const watchCoverage = (s: Pick<WatchState, 'spans' | 'duration'>) => spanTotal(s.spans, 0, s.duration ?? Infinity);
/** 본 비율(0~1) — 길이를 모르면 0 */
export const watchShare = (s: Pick<WatchState, 'spans' | 'duration'>) => (s.duration && s.duration > 0 ? Math.min(1, watchCoverage(s) / s.duration) : 0);
/** 처음부터 보아 가장 먼저 놓친 곳(초) — 다 봤거나 길이를 모르면 null */
export function watchGap(s: Pick<WatchState, 'spans' | 'duration'>): number | null {
  const d = s.duration;
  if (!d) return null;
  let at = 0;
  for (const [a, b] of s.spans) {
    if (a > at + WATCH.mergeGap) return at;
    at = Math.max(at, b);
  }
  return at < d - WATCH.endEpsilon ? at : null;
}

const tailOf = (d: number) => Math.min(WATCH.tail, d * 0.1);
const tailSeen = (spans: readonly Span[], d: number) => spanTotal(spans, d - tailOf(d), d) >= tailOf(d) * WATCH.tailShare;
const settle = (s: WatchState): WatchState => {
  const d = s.duration;
  if (s.complete || !s.ended || !d) return s;
  return watchCoverage(s) >= d * WATCH.need ? { ...s, complete: true } : s;
};
/** 앞 자리에서 지금까지 이어 재생된 것인가 */
function continuous(a: NonNullable<WatchState['anchor']>, t: number, at: number): boolean {
  const dm = t - a.t;
  const dw = (Math.max(0, at - a.at) / 1000) * a.rate;
  return dm > 0 && dm <= dw + WATCH.jitter && dm <= WATCH.maxStep;
}

export function startWatch(source: string, saved?: Partial<WatchSaved> | null): WatchState {
  const d = saved?.duration;
  const duration = finite(d) && d > 0 ? d : null;
  const at = saved?.position;
  return {
    source,
    duration,
    spans: mergeSpans(saved?.spans ?? [], duration),
    anchor: null,
    position: finite(at) ? clampTo(at, duration) : 0,
    ended: saved?.ended === true,
    complete: saved?.complete === true,
  };
}

export function watchReduce(s: WatchState, e: WatchEvent): WatchState {
  if (e.source !== s.source) return s;
  switch (e.type) {
    case 'duration': {
      if (!finite(e.duration) || e.duration <= 0 || e.duration === s.duration) return s;
      return settle({ ...s, duration: e.duration, spans: mergeSpans(s.spans, e.duration), position: clampTo(s.position, e.duration) });
    }
    case 'break':
      return s.anchor ? { ...s, anchor: null } : s;
    case 'tick': {
      if (!finite(e.t) || !finite(e.at)) return s;
      const t = clampTo(e.t, s.duration);
      const rate = finite(e.rate) && e.rate > 0 ? e.rate : 1;
      const went = s.anchor !== null && continuous(s.anchor, t, e.at);
      const spans = went ? addSpan(s.spans, s.anchor!.t, t, s.duration) : s.spans;
      const d = s.duration;
      /* 끝 알림 없이 끝에 닿았다 */
      const atEnd = went && d != null && t >= d - WATCH.endEpsilon;
      const ended = s.ended || (atEnd && d != null && tailSeen(spans, d));
      return settle({ ...s, spans, ended, position: t, anchor: e.playing && !atEnd ? { t, at: e.at, rate } : null });
    }
    case 'end': {
      const d = s.duration;
      if (!d) return s.anchor ? { ...s, anchor: null } : s;
      const a = s.anchor;
      const spans = a && continuous(a, d, e.at) ? addSpan(s.spans, a.t, d, d) : s.spans;
      /* 끝 직전을 이어 보았어야 자연스러운 끝 — 끌어 넘긴 끝은 아니다 */
      const natural = a !== null && tailSeen(spans, d);
      return settle({ ...s, spans, anchor: null, position: d, ended: s.ended || natural });
    }
  }
}

/** 남길 값 — 판 · 계정은 진도 쪽이 붙인다. 글 · 몸 상태는 없다 */
export const watchSaved = (s: WatchState): WatchSaved => ({ spans: s.spans, ended: s.ended, complete: s.complete, duration: s.duration, position: s.position });
