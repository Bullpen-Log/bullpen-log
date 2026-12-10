/**
 * 첫 운동 가이드 구간 클립 재생 순서(lib/workout/guide/clip-loop.ts) 시험 — 가짜 재생기로 1×, 1×, 1×, 0.5× 되풀이를 본다.
 *   node --import ./scripts/alias-register.mjs scripts/guide-clip-selftest.mts
 * 실제 기기 재생 확인이 아니다(재생기는 이 파일 안의 흉내다).
 */
import assert from 'node:assert/strict';
import { CLIP_RATES } from '@/lib/workout/guide/contract';
import {
  CLIP_SEEK_RETRIES,
  clipLoopView,
  createClipLoop,
  reduceClipLoop,
  type ClipCommand,
  type ClipLoopEvent,
  type ClipLoopState,
} from '@/lib/workout/guide/clip-loop';

let n = 0;
const ok = (cond: unknown, msg: string) => {
  assert.ok(cond, msg);
  n++;
};
const eq = (a: unknown, b: unknown, msg: string) => {
  assert.deepEqual(a, b, msg);
  n++;
};

const START = 1.2;
const END = 3.0;
const PATTERN = [1, 1, 1, 0.5, 1, 1, 1, 0.5];

/* ------------------------------ 사건 하나씩 ------------------------------ */

function run(s: ClipLoopState, ...events: ClipLoopEvent[]) {
  const all: ClipCommand[] = [];
  for (const e of events) {
    const t = reduceClipLoop(s, e);
    s = t.state;
    all.push(...t.commands);
  }
  return { s, cmds: all };
}
const types = (c: ClipCommand[]) => c.map((x) => x.type);
const hasPlay = (c: ClipCommand[]) => c.some((x) => x.type === 'play');

{
  // 기본: 준비 → 소리 끔 · 배속 · 멈춤 · 옮기기. 확인 전 시간 알림은 무시, 위치 · 배속이 맞아야 play
  let s = createClipLoop({ start: START, end: END });
  eq(s.phase, 'idle', '처음은 idle');
  eq(s.rates, CLIP_RATES, '기본 배속 = CLIP_RATES');
  let r = run(s, { type: 'ready' });
  s = r.s;
  eq(types(r.cmds), ['mute', 'setRate', 'pause', 'seek'], '준비 → 반복 준비 명령 차례');
  eq(r.cmds[1], { type: 'setRate', rate: 1 }, '첫 반복 1×');
  eq(r.cmds[3], { type: 'seek', to: START, generation: s.generation }, '시작으로 옮기기(세대 포함)');
  eq(s.phase, 'seeking', '옮기는 중');
  const g = s.generation;
  r = run(s, { type: 'tick', time: START + 0.3, generation: g }, { type: 'playToEnd', generation: g });
  ok(r.s === s && r.cmds.length === 0, '옮기기 확인 전 시간 · 끝 알림은 무시');
  r = run(s, { type: 'seekConfirmed', position: 0, rate: 1, generation: g });
  ok(!hasPlay(r.cmds) && r.s.phase === 'seeking', '위치가 시작에서 멀면 play 없음');
  r = run(s, { type: 'seekConfirmed', position: START, rate: 1, generation: g - 1 });
  ok(!hasPlay(r.cmds) && r.s.phase === 'seeking', '옛 세대 확인은 무시');
  r = run(s, { type: 'seekConfirmed', position: START + 0.02, rate: 0.5, generation: g });
  eq(types(r.cmds), ['setRate', 'pause'], '배속이 다르면 다시 배속 + 멈춤, play 없음');
  eq(r.s.phase, 'seeking', '배속 다르면 계속 옮기는 중');
  r = run(s, { type: 'seekConfirmed', position: START + 0.05, rate: 1, generation: g });
  eq(types(r.cmds), ['play'], '위치 · 배속 확인 뒤 play');
  s = r.s;
  eq(s.phase, 'playing', '재생 중');
  eq(clipLoopView(s), { status: 'playing', wantsPlay: true, rate: 1, repetition: 1, cycle: 0 }, '화면 값');

  // 옮기기 전에 쌓여 늦게 온 끝 근처 알림(같은 세대로 붙어 와도) — 이번 반복의 새 알림을 받기 전이라 세지 않는다
  r = run(s, { type: 'tick', time: END + 0.01, generation: s.generation }, { type: 'playToEnd', generation: s.generation });
  ok(r.s.rep === 0 && r.s.phase === 'playing' && r.cmds.length === 0, '확인 직후 늦은 끝 알림은 세지 않음');
  s = r.s;
  r = run(s, { type: 'tick', time: END - 0.1, generation: s.generation }, { type: 'tick', time: END - 0.04, generation: s.generation });
  ok(!r.s.armed && r.s.rep === 0, '끝 근처 띠(경계 떨림)의 늦은 알림으로는 끝 셀 준비를 하지 않음');
  s = r.s;
  r = run(s, { type: 'tick', time: START + 0.05, generation: s.generation });
  ok(r.s.armed, '새 시간 알림으로 끝 셀 준비');
  s = r.s;
  r = run(s, { type: 'tick', time: END - 0.07, generation: s.generation });
  ok(r.s.rep === 0, '끝 − epsilon 바로 앞은 아직 끝이 아님');
  s = r.s;
  r = run(s, { type: 'tick', time: END - 0.05, generation: s.generation });
  eq(r.s.rep, 1, '끝 − epsilon 넘으면 다음 반복');
  eq(types(r.cmds), ['mute', 'setRate', 'pause', 'seek'], '다음 반복 준비');
  const oldGen = s.generation;
  s = r.s;
  // 경계 떨림 · 겹친 끝 · 옛 세대
  r = run(
    s,
    { type: 'tick', time: END - 0.059, generation: s.generation },
    { type: 'tick', time: END - 0.061, generation: s.generation },
    { type: 'playToEnd', generation: s.generation },
    { type: 'playToEnd', generation: oldGen },
    { type: 'tick', time: END + 0.2, generation: oldGen }
  );
  ok(r.s.rep === 1 && r.cmds.length === 0, '경계 떨림 · 겹친 playToEnd · 옛 세대는 한 번 더 세지 않음');
}

{
  // 옮기기 멈춤(닿지 않음) → 다시 옮기기, 여러 번이면 오류
  let s = run(createClipLoop({ start: START, end: END }), { type: 'ready' }).s;
  for (let i = 0; i < CLIP_SEEK_RETRIES; i++) {
    const g = s.generation;
    const r = run(s, { type: 'seekStalled', generation: g });
    eq(types(r.cmds), ['mute', 'setRate', 'pause', 'seek'], `닿지 않으면 다시 옮기기 ${i + 1}`);
    ok(r.s.generation === g + 1, '다시 옮기면 새 세대');
    ok(run(r.s, { type: 'seekStalled', generation: g }).cmds.length === 0, '옛 세대 멈춤 알림은 무시');
    s = r.s;
  }
  const r = run(s, { type: 'seekStalled', generation: s.generation });
  eq(r.s.phase, 'error', '여러 번 닿지 않으면 오류');
  eq(types(r.cmds), ['pause'], '오류면 멈춤');
  const after = run(r.s, { type: 'ready' }, { type: 'resume' }, { type: 'foreground' }, { type: 'seekConfirmed', position: START, rate: 1, generation: r.s.generation });
  ok(!hasPlay(after.cmds) && after.s.phase === 'error', '오류 뒤에는 틀지 않음');
}

/** 재생 중으로 만들기 — 반복 rep 의 확인까지 */
function playingAt(rep: number, opts: Parameters<typeof createClipLoop>[0] = { start: START, end: END }) {
  let s = run(createClipLoop(opts), { type: 'ready' }).s;
  for (;;) {
    s = run(s, { type: 'seekConfirmed', position: START, rate: s.rates[s.rep], generation: s.generation }).s;
    if (s.rep === rep) break;
    s = run(s, { type: 'tick', time: START + 0.1, generation: s.generation }, { type: 'tick', time: END, generation: s.generation }).s;
  }
  return run(s, { type: 'tick', time: START + 0.4, generation: s.generation }).s;
}

{
  // 사용자 멈춤 → 다시 틀면 지금 반복을 처음부터(건너뛰지 않음)
  let s = playingAt(1);
  const g = s.generation;
  let r = run(s, { type: 'pause' });
  eq(types(r.cmds), ['pause'], '멈춤');
  ok(r.s.phase === 'paused' && r.s.generation === g + 1, '멈추면 세대 +1');
  s = r.s;
  r = run(s, { type: 'tick', time: END, generation: g }, { type: 'playToEnd', generation: g }, { type: 'tick', time: END, generation: s.generation });
  ok(r.s.rep === 1 && r.cmds.length === 0, '멈춘 동안 끝 알림은 세지 않음');
  r = run(s, { type: 'ready' }, { type: 'foreground' });
  ok(!hasPlay(r.cmds) && r.s.phase === 'paused', '사용자 멈춤은 준비 · 돌아옴으로 풀리지 않음');
  r = run(s, { type: 'resume' });
  eq(r.cmds[1], { type: 'setRate', rate: 1 }, '다시 틀면 지금 반복의 배속');
  eq(r.cmds[3], { type: 'seek', to: START, generation: r.s.generation }, '다시 틀면 시작부터');
  ok(r.s.rep === 1 && r.s.cycle === 0, '반복을 건너뛰지 않음');
  const again = run(r.s, { type: 'resume' });
  ok(again.cmds.length === 0, '이미 트는 중이면 다시 틀기는 아무것도 안 함');
}

{
  // 옮기는 중 멈춤 → 늦게 온 확인은 무시
  const s0 = run(createClipLoop({ start: START, end: END }), { type: 'ready' }).s;
  const r = run(s0, { type: 'pause' }, { type: 'seekConfirmed', position: START, rate: 1, generation: s0.generation });
  ok(!hasPlay(r.cmds) && r.s.phase === 'paused', '옮기는 중 멈춘 뒤 늦은 확인으로 틀지 않음');
}

{
  // 앱이 뒤로(0.5× 반복 중간) → 앞으로: 지금 반복(0.5×)을 처음부터, 옛 세대 확인은 무시
  let s = playingAt(3);
  eq(s.rates[s.rep], 0.5, '네 번째 반복은 0.5×');
  const g = s.generation;
  let r = run(s, { type: 'background' });
  ok(r.s.phase === 'paused' && types(r.cmds).join() === 'pause', '뒤로 가면 멈춤');
  s = r.s;
  r = run(s, { type: 'seekConfirmed', position: START, rate: 0.5, generation: g }, { type: 'tick', time: END, generation: g }, { type: 'resume' });
  ok(!hasPlay(r.cmds), '뒤에 있는 동안 늦은 알림 · 다시 틀기로 틀지 않음');
  s = r.s;
  r = run(s, { type: 'foreground' });
  eq(r.cmds[1], { type: 'setRate', rate: 0.5 }, '돌아오면 같은 반복(0.5×)');
  ok(r.s.rep === 3 && r.s.cycle === 0, '돌아와도 반복 수 그대로');
  r = run(r.s, { type: 'seekConfirmed', position: START, rate: 0.5, generation: r.s.generation });
  ok(hasPlay(r.cmds), '확인 뒤 다시 재생');
  // 사용자 멈춤 + 뒤로 → 돌아와도 틀지 않음
  const p = run(playingAt(2), { type: 'pause' }, { type: 'background' }, { type: 'foreground' });
  ok(!hasPlay(p.cmds) && !p.cmds.some((c) => c.type === 'seek') && p.s.phase === 'paused', '사용자가 멈췄으면 돌아와도 멈춤');
  // 돌아와도 저절로 틀지 않는 설정
  const q = run(playingAt(2, { start: START, end: END, resumeOnForeground: false }), { type: 'background' }, { type: 'foreground' });
  ok(q.s.phase === 'paused' && !q.cmds.some((c) => c.type === 'seek'), 'resumeOnForeground false 면 멈춘 채');
  ok(run(q.s, { type: 'resume' }).cmds.some((c) => c.type === 'seek'), '그때는 명시적 재생으로');
  // 준비 전에 뒤로 → 준비돼도 멈춤 → 돌아오면 시작
  const b = run(createClipLoop({ start: START, end: END }), { type: 'background' }, { type: 'ready' });
  ok(b.s.phase === 'paused' && !b.cmds.some((c) => c.type === 'seek'), '뒤에서 준비돼도 옮기지 않음');
  ok(run(b.s, { type: 'foreground' }).cmds.some((c) => c.type === 'seek'), '돌아오면 시작');
}

{
  // 단계 떠남 — 끝 상태, 그 뒤 무엇이 와도 틀지 않음
  const s = playingAt(2);
  let r = run(s, { type: 'stepLeave' });
  ok(r.s.phase === 'stopped' && types(r.cmds).join() === 'pause', '떠나면 멈춤');
  r = run(
    r.s,
    { type: 'ready' },
    { type: 'resume' },
    { type: 'foreground' },
    { type: 'reduceMotion', on: false },
    { type: 'seekConfirmed', position: START, rate: 1, generation: r.s.generation },
    { type: 'tick', time: END, generation: r.s.generation },
    { type: 'playToEnd', generation: r.s.generation },
    { type: 'stepLeave' }
  );
  ok(r.cmds.length === 0 && r.s.phase === 'stopped', '떠난 뒤 사건은 아무 명령도 내지 않음');
}

{
  // 동작 줄이기: 켜져 있으면 멈춘 채 시작, 명시적 재생만
  let r = run(createClipLoop({ start: START, end: END, reduceMotion: true }), { type: 'ready' });
  eq(types(r.cmds), ['mute', 'pause'], '동작 줄이기면 준비돼도 멈춤 + 소리 끔');
  eq(clipLoopView(r.s).status, 'paused', '멈춤으로 보임');
  ok(!clipLoopView(r.s).wantsPlay, '재생 단추');
  r = run(r.s, { type: 'foreground' }, { type: 'reduceMotion', on: true });
  ok(r.cmds.length === 0, '같은 값 알림 · 돌아옴으로 틀지 않음');
  r = run(r.s, { type: 'resume' });
  ok(r.cmds.some((c) => c.type === 'seek'), '명시적 재생은 된다');
  r = run(r.s, { type: 'seekConfirmed', position: START, rate: 1, generation: r.s.generation }, { type: 'reduceMotion', on: true });
  ok(hasPlay(r.cmds) && r.s.phase === 'playing', '이미 켜진 동작 줄이기를 다시 알려도 멈추지 않음');

  // 아직 모름(null) — 준비돼도 기다림, 알고 나서 결정
  let u = run(createClipLoop({ start: START, end: END, reduceMotion: null }), { type: 'ready' });
  ok(u.cmds.length === 0 && u.s.phase === 'idle', '동작 줄이기를 모르면 시작하지 않음');
  eq(clipLoopView(u.s).status, 'loading', '불러오는 중으로 보임');
  u = run(u.s, { type: 'reduceMotion', on: false });
  ok(u.cmds.some((c) => c.type === 'seek'), '꺼져 있으면 저절로 시작');
  const v = run(createClipLoop({ start: START, end: END, reduceMotion: null }), { type: 'ready' }, { type: 'reduceMotion', on: true });
  ok(v.s.phase === 'paused' && !v.cmds.some((c) => c.type === 'seek'), '켜져 있으면 멈춘 채');

  // 재생 중에 켜짐 → 멈춤, 꺼져도 저절로 틀지 않음
  let w = run(playingAt(1), { type: 'reduceMotion', on: true });
  ok(w.s.phase === 'paused' && types(w.cmds).join() === 'pause', '재생 중 켜지면 멈춤');
  w = run(w.s, { type: 'reduceMotion', on: false }, { type: 'background' }, { type: 'foreground' });
  ok(!w.cmds.some((c) => c.type === 'seek') && w.s.phase === 'paused', '꺼져도 멈춘 클립은 명시적 재생을 기다림');
  ok(run(w.s, { type: 'resume' }).s.rep === 1, '다시 틀면 같은 반복');
}

{
  // 오류 · 잘못된 구간
  const e = run(playingAt(0), { type: 'error' });
  ok(e.s.phase === 'error' && types(e.cmds).join() === 'pause', '재생기 오류 → 오류 + 멈춤');
  eq(clipLoopView(e.s).status, 'error', '오류로 보임');
  for (const bad of [
    { start: 2, end: 2.05 },
    { start: 2, end: 2.2 },
    { start: -1, end: 2 },
    { start: 1, end: Number.NaN },
    { start: 0, end: 2, rates: [] },
    { start: 0, end: 2, rates: [1, 0] },
    { start: 0, end: 2, epsilon: 0 },
  ]) {
    const s = createClipLoop(bad);
    ok(s.phase === 'error' && run(s, { type: 'ready' }, { type: 'resume' }).cmds.length === 0, `잘못된 구간은 오류 ${JSON.stringify(bad)}`);
  }
  const g = createClipLoop({ start: START, end: END, generation: 41 });
  eq(run(g, { type: 'ready' }).s.generation, 42, '처음 세대를 이어받음');
}

/* ------------------------------ 가짜 재생기 흉내 ------------------------------ */

/** 결정적 무작위(mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Sim = {
  completed: number[];
  plays: number;
  maxOverEnd: number;
  violations: string[];
  playsAfterStop: number;
  movedAfterStop: boolean;
  /** 확인 뒤 늦게 와서 무시된 끝 근처 알림 수 — 흉내가 실제로 그 경우를 만들었나 */
  lateEndIgnored: number;
};

/**
 * 재생기: 장면마다 dt 씩 시간이 흐르고 시간 알림은 한 장면 늦게(차례대로) 온다. 옮기기는 몇 장면 뒤에 닿는다(느린 확인).
 * iOS 처럼 멈춘 영상에 배속을 쓰면 움직이기 시작한다. 끝(end = duration)이면 파일 끝 알림을 두 번 보내기도 한다.
 */
function simulate(opts: { seed: number; end: number; duration: number; frames: number; script?: Record<number, ClipLoopEvent['type'] | 'stepLeave'>; rejectRate?: boolean }): Sim & { s: ClipLoopState } {
  const rand = rng(opts.seed);
  const dt = 0.05;
  const out: Sim = { completed: [], plays: 0, maxOverEnd: 0, violations: [], playsAfterStop: 0, movedAfterStop: false, lateEndIgnored: 0 };
  const p = { time: 0, rate: 1, playing: false, muted: false, ready: false, seekTo: null as number | null, seekLandFrame: 0, seekGen: -1 };
  /** 알림 줄 — 차례대로(FIFO), 가끔 JS 가 바빠 몇 장면 늦게 한꺼번에 온다 */
  const queue: { e: ClipLoopEvent; at: number }[] = [];
  const emit = (e: ClipLoopEvent) => {
    const last = queue.length ? queue[queue.length - 1].at : 0;
    const busy = rand() < 0.25 ? 1 + Math.floor(rand() * 3) : 0;
    queue.push({ e, at: Math.max(last, frame + 1 + busy) });
  };
  let s = createClipLoop({ start: START, end: opts.end });
  let frame = 0;

  const apply = (cmds: ClipCommand[]) => {
    for (const c of cmds) {
      if (c.type === 'mute') p.muted = true;
      else if (c.type === 'setRate') {
        if (!(opts.rejectRate && c.rate !== 1)) p.rate = c.rate;
        p.playing = true; // iOS: 멈춘 영상에 배속을 쓰면 움직인다
      } else if (c.type === 'pause') p.playing = false;
      else if (c.type === 'seek') {
        p.seekTo = c.to;
        p.seekGen = c.generation;
        p.seekLandFrame = frame + 1 + Math.floor(rand() * 5); // 1~5 장면 뒤
      } else {
        out.plays++;
        if (s.phase === 'stopped') out.playsAfterStop++;
        if (!p.muted) out.violations.push('소리 켠 채 재생');
        if (p.seekTo !== null) out.violations.push('옮기기가 닿기 전 재생');
        if (Math.abs(p.time - START) > s.epsilon) out.violations.push(`시작이 아닌 곳에서 재생 ${p.time.toFixed(3)}`);
        if (Math.abs(p.rate - s.rates[s.rep]) > 0.001) out.violations.push(`배속 확인 없이 재생 ${p.rate}`);
        p.playing = true;
      }
    }
  };
  const dispatch = (e: ClipLoopEvent) => {
    const prev = s;
    const t = reduceClipLoop(s, e);
    s = t.state;
    if (prev.phase === 'playing' && !prev.armed && ((e.type === 'tick' && e.time >= prev.end - prev.epsilon) || e.type === 'playToEnd') && t.state === prev) out.lateEndIgnored++;
    if (prev.phase === 'playing' && (s.rep !== prev.rep || s.cycle !== prev.cycle)) out.completed.push(prev.rates[prev.rep]);
    apply(t.commands);
  };

  for (frame = 0; frame < opts.frames; frame++) {
    // 1) 지난 장면에 쌓인 알림을 차례대로(앱처럼 지금 세대를 붙여서)
    while (queue.length && queue[0].at <= frame) {
      const e = queue.shift()!.e;
      if (e.type === 'tick' || e.type === 'playToEnd') dispatch({ ...e, generation: s.generation });
      else dispatch(e);
    }
    // 2) 대본(사용자 · 앱 상태)
    const act = opts.script?.[frame];
    if (act) dispatch({ type: act } as ClipLoopEvent);
    if (frame === 2) {
      p.ready = true;
      dispatch({ type: 'ready' });
    }
    // 3) 옮기기 닿음 · 확인(앱의 장면마다 읽기)
    if (p.seekTo !== null && frame >= p.seekLandFrame) {
      p.time = p.seekTo + (rand() - 0.5) * 0.04;
      p.seekTo = null;
    }
    if (s.phase === 'seeking' && s.pendingSeek) {
      const g = s.pendingSeek.generation;
      if (p.seekTo === null && p.ready) dispatch({ type: 'seekConfirmed', position: p.time, rate: p.rate, generation: g });
      // 2.5초 넘게 못 맞추면 멈춤 알림
      if (s.phase === 'seeking' && s.pendingSeek?.generation === g && frame - p.seekLandFrame > 50) dispatch({ type: 'seekStalled', generation: g });
    }
    // 4) 재생기 진행 + 알림(한 장면 늦게)
    if (p.playing) {
      if (s.phase !== 'playing') out.violations.push(`기계가 ${s.phase} 인데 재생기가 움직임`);
      if (s.phase === 'stopped') out.movedAfterStop = true;
      p.time += p.rate * dt;
      if (p.time >= opts.duration) {
        p.time = opts.duration;
        p.playing = false;
        emit({ type: 'playToEnd', generation: -1 });
        if (rand() < 0.5) emit({ type: 'playToEnd', generation: -1 }); // 겹친 끝
      }
      if (s.phase === 'playing') out.maxOverEnd = Math.max(out.maxOverEnd, p.time - opts.end);
      const jitter = (rand() - 0.5) * 0.02;
      emit({ type: 'tick', time: p.time + jitter, generation: -1 });
      if (rand() < 0.2) emit({ type: 'tick', time: p.time - 0.012, generation: -1 }); // 겹치고 살짝 뒤로 간 알림
    }
  }
  return { ...out, s };
}

const prefixOf = (a: number[], b: number[]) => a.every((x, i) => x === b[i % b.length]);

{
  // 구간 끝 < 파일 끝: 시간 알림만으로
  const r = simulate({ seed: 1, end: END, duration: 6, frames: 600 });
  eq(r.violations, [], '흉내 1: 규칙 위반 없음');
  ok(r.completed.length >= 8, `흉내 1: 두 묶음 이상 끝남(${r.completed.length})`);
  ok(prefixOf(r.completed, PATTERN), `흉내 1: 1,1,1,0.5 차례 ${r.completed.join(',')}`);
  eq(r.completed.slice(0, 8), PATTERN, '흉내 1: 처음 두 묶음');
  ok(r.maxOverEnd <= 0.2, `흉내 1: 끝을 크게 넘지 않음(${r.maxOverEnd.toFixed(3)})`);
  ok(r.s.cycle >= 2, '흉내 1: 묶음 수 2 이상');
}

{
  // 구간 끝 = 파일 끝: 파일 끝 알림(겹침 포함)
  const r = simulate({ seed: 7, end: 3.0, duration: 3.0, frames: 700 });
  eq(r.violations, [], '흉내 2: 규칙 위반 없음');
  ok(r.completed.length >= 8 && prefixOf(r.completed, PATTERN), `흉내 2: 차례 ${r.completed.join(',')}`);
}

{
  // 중간에 사용자 멈춤 → 재생, 뒤로 → 앞으로, 마지막에 단계 떠남
  const script: Record<number, ClipLoopEvent['type']> = { 40: 'pause', 60: 'resume', 150: 'background', 190: 'foreground', 260: 'pause', 262: 'resume', 640: 'stepLeave' };
  const r = simulate({ seed: 3, end: END, duration: 6, frames: 800, script });
  eq(r.violations.filter((v) => !v.startsWith('기계가 stopped')), [], '흉내 3: 규칙 위반 없음');
  ok(r.completed.length >= 8 && prefixOf(r.completed, PATTERN), `흉내 3: 멈춤 · 뒤로 가도 차례 그대로 ${r.completed.join(',')}`);
  eq(r.s.phase, 'stopped', '흉내 3: 떠난 뒤 끝 상태');
  eq(r.playsAfterStop, 0, '흉내 3: 떠난 뒤 재생 명령 없음');
  ok(!r.movedAfterStop, '흉내 3: 떠난 뒤 재생기가 움직이지 않음');
}

{
  // 여러 씨앗 — 위반 없음 · 차례 그대로
  let lateEnds = 0;
  for (let seed = 10; seed < 40; seed++) {
    const end = 2.4 + (seed % 5) * 0.3;
    const r = simulate({ seed, end, duration: seed % 2 ? 6 : end, frames: 900, script: { [100 + seed]: 'background', [130 + seed]: 'foreground' } });
    ok(r.violations.length === 0, `씨앗 ${seed}: 위반 없음 ${r.violations.slice(0, 2).join(' / ')}`);
    ok(r.completed.length >= 8 && prefixOf(r.completed, PATTERN), `씨앗 ${seed}: 차례 ${r.completed.join(',')}`);
    lateEnds += r.lateEndIgnored;
  }
  ok(lateEnds > 0, `흉내가 확인 뒤 늦은 끝 알림을 실제로 만들었고 모두 무시함(${lateEnds})`);
}

{
  // 0.5× 를 받지 않는 재생기 — 잘못된 배속으로 틀지 않고 오류
  const r = simulate({ seed: 5, end: END, duration: 6, frames: 900, rejectRate: true });
  eq(r.violations, [], '배속 거부: 잘못된 배속으로 재생하지 않음');
  eq(r.completed, [1, 1, 1], '배속 거부: 세 번만 끝남');
  eq(r.s.phase, 'error', '배속 거부: 오류로 끝남');
}

{
  // 동작 줄이기 켜짐 — 명시적 재생 전에는 아무것도 틀지 않음
  const rand = rng(9);
  void rand;
  let s = createClipLoop({ start: START, end: END, reduceMotion: true });
  const r = run(s, { type: 'ready' }, { type: 'foreground' }, { type: 'tick', time: START, generation: s.generation });
  s = r.s;
  ok(!r.cmds.some((c) => c.type === 'play' || c.type === 'seek'), '동작 줄이기: 명시적 재생 전 재생 · 옮기기 없음');
}

console.log(`guide-clip selftest: ${n} 통과`);
