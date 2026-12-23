/**
 * 레슨으로 들어간 코치 S(PITCH-FOUR-02-R1 5절) — 하단바 옆의 S 하나가 레슨 질문 칸 왼쪽으로 옮겨 간다. 순수 계산(RN 없음, scripts/native-pitch-four-selftest.mts).
 *
 * 진행 값 t 하나(0 = 하단바 옆 제자리, 1 = 질문 칸)를 장면마다 고르게 움직이고(lessonClockStep), 자리 · 크기 · 질문 칸 폭 · 하단바 폭을 모두 여기서 읽는다. 그래서 중간에
 * 되돌려도(탭 연타) 지금 자리에서 이어지고, S 와 하단바 · 질문 칸이 서로 다른 장면에 있지 않는다. t 는 shell/tab-bar-compact.ts sinkerLessonDock.
 * 레슨 안의 S 는 그림이다 — 누르는 자리도, 화면 읽기 대상도 아니다(일반 코치 대화를 열지 않는다).
 */
export const LESSON_DOCK = {
  /** 질문 칸 안 S 의 지름 */
  size: 38,
  /** 질문 칸 왼쪽 끝에서 S 까지 */
  inset: 9,
  /** 질문 칸 높이 */
  field: 56,
  /** 질문 칸과 하단바 사이 */
  gap: 12,
  inMs: 420,
  outMs: 380,
  /** 가는 길이 위로 휘는 정도(pt) */
  arc: 44,
  /** 자판과 질문 칸 사이 */
  keyboardGap: 8,
} as const;

/** 질문 칸 안 S 의 가운데(창 좌표) — 자판이 없을 때의 자리 */
export type LessonAnchor = { x: number; y: number };
export const sameAnchor = (a: LessonAnchor | null, b: LessonAnchor | null) =>
  a === b || (a != null && b != null && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5);

/**
 * S 가 갈 곳 — 레슨이 보이고, 하단바 화면이고, 질문 칸 자리를 쟀을 때만 1. 레슨 위에 버튼을 숨기는 화면(코치 설정 등)이 덮은 동안은 null —
 * 그대로 두었다가 돌아오면 그 자리에 있다(덮이는 장면에 하단바가 좁아졌다 넓어지지 않게).
 */
export const lessonGoal = (s: { lesson: boolean; shown: 'bar' | 'circle' | 'hidden'; anchored: boolean }): 0 | 1 | null =>
  !s.lesson ? 0 : s.shown === 'hidden' ? null : s.shown === 'bar' && s.anchored ? 1 : 0;

/** 한 장면에 나아갈 수 있는 가장 긴 시간(ms) — 약 두 장면 */
const FRAME_MAX = 1000 / 45;
/**
 * 화면이 실제로 그려진 장면마다 한 걸음 — 흐른 시계가 아니라 보인 장면으로 나아간다. 레슨 · 드릴 화면을 처음 붙이며 장면이 밀리면 시간만 흘러
 * S 가 화면 절반을 건너뛰었다(시뮬레이터 검수 R1). 밀린 만큼은 버리고 이어 간다. delta 는 앞 장면부터의 시간(첫 장면은 null — 움직이지 않는다).
 * lift — 자판 위에 떠 있던 높이. 돌아갈 길이 그만큼 길어 시간을 늘린다(평소와 비슷한 빠르기로, 239pt 면 약 95ms).
 */
export function lessonClockStep(t: number, to: 0 | 1, delta: number | null, lift = 0): number {
  'worklet';
  if (t === to || delta === null || delta <= 0) return t;
  const step = Math.min(delta, FRAME_MAX) / (to === 1 ? LESSON_DOCK.inMs : LESSON_DOCK.outMs + lift * 0.4);
  return to === 1 ? Math.min(1, t + step) : Math.max(0, t - step);
}

const clamp = (n: number) => {
  'worklet';
  return n < 0 ? 0 : n > 1 ? 1 : n;
};
const smooth = (n: number) => {
  'worklet';
  const x = clamp(n);
  return x * x * (3 - 2 * x);
};

/** 질문 칸이 펴진 정도 — 180ms 뒤부터 */
export function lessonField(t: number): number {
  'worklet';
  const from = 180 / 420;
  return smooth((t - from) / (1 - from));
}
/** 하단바가 S 자리로 넓어진 정도 — S 가 먼저 떠오른 뒤 따라간다 */
export function lessonRail(t: number): number {
  'worklet';
  return smooth((t - 0.22) / 0.78);
}

/**
 * 진행 t 에서 S 의 자리 — disc 는 지금 하단바 화면이 정한 S 자리(접히는 중이면 그 순간의 자리), lift 는 자판이 밀어 올린 높이.
 * 두 끝을 잇는 이차 곡선: 먼저 위로 떠서 질문 칸 높이에 닿고, 그 줄을 따라 왼쪽으로 들어간다.
 */
export function lessonDockFrame(t: number, disc: { left: number; bottom: number; size: number }, anchor: LessonAnchor | null, winH: number, lift: number) {
  'worklet';
  if (!anchor || t <= 0) return disc;
  const u = smooth(t);
  const x0 = disc.left + disc.size / 2;
  const y0 = winH - disc.bottom - disc.size / 2;
  const x1 = anchor.x;
  const y1 = anchor.y - lift;
  const cx = x0 + (x1 - x0) * 0.35;
  const cy = Math.min(y0, y1) - LESSON_DOCK.arc * 0.4;
  const a = (1 - u) * (1 - u);
  const b = 2 * u * (1 - u);
  const d = u * u;
  const x = a * x0 + b * cx + d * x1;
  const y = a * y0 + b * cy + d * y1;
  const size = disc.size + (LESSON_DOCK.size - disc.size) * smooth((t - 0.3) / 0.7);
  return { left: x - size / 2, bottom: winH - y - size / 2, size };
}

/**
 * 지금 떠 있는 자판이 질문 칸의 것인가 — 질문 칸이 올린 자판은 다 내려갈 때까지 질문 칸의 것이다. 상세가 칸을 덮거나 다른 투구 칸으로 가면 자판보다 S 가 먼저 떠나는데,
 * 그 사이 '자판이 뜨면 코치를 숨긴다'는 규칙이 걸려 S 가 사라졌다가 제자리에 튀어나왔다(시뮬레이터 재검수). 레슨에서 올린 자판이 아니면 예전 규칙 그대로 숨긴다.
 */
export const lessonOwnsKeyboard = (was: boolean, s: { up: boolean; anchored: boolean; onShell: boolean }): boolean => s.up && s.onShell && (was || s.anchored);

/** 자판 높이와 그 움직임이 다 폈을 때의 높이(pt, 창 바닥에서) */
export type LessonKeys = { height: number; full: number };
/**
 * 자판의 한 장면 — target 은 iOS 가 알린 다 오른 높이. 닫혔다가 오르내리는 동안만 full 을 끝 높이로 두고, 떠 있는 채 높이가 바뀌면(글자판 · 추천 줄) 그 높이를 그대로 따른다.
 */
export function lessonKeys(was: LessonKeys, height: number, phase: 'opening' | 'open' | 'closing', target: number): LessonKeys {
  'worklet';
  if (height <= 0) return { height: 0, full: 0 };
  if (phase === 'open') return { height, full: height };
  if (phase === 'closing') return { height, full: Math.max(was.full, height) };
  const rising = was.height <= 0 || was.full > was.height + 0.5;
  return { height, full: rising ? Math.max(target, height) : height };
}
/** 높이 어림(Reanimated)이 실제 자판보다 느린 만큼 — 검수 녹화(iPhone 16)에서 잰 실제 = 1 − (1 − 어림)^1.4~1.5 */
const KEY_LEAD = 1.5;
/** iOS 는 어림이 끝나기 전에 다 내렸다고 알린다 — 그때 남아 있는 만큼(250ms 에 4.6%)은 이미 내린 것으로 쳐 끝에서 툭 떨어지지 않게 */
const KEY_TAIL = 0.05;
/** 돌아가다 되돌린 S 가 질문 칸의 지금 높이로 옮겨 가는 가장 빠른 빠르기(pt/ms) — 자판 한 벌(239pt)에 약 0.2초 */
const LIFT_RATE = 1.1;
/**
 * 오가는 S 가 딛는 높이 — 자판이 아니라 S 의 장면 시계를 따른다. 떠날 때의 높이를 그대로 쥐고(held) 돌아가고, 그러다 되돌리면 질문 칸의 지금 높이(live)로 고르게 옮겨 간다.
 * 자판 높이를 바로 읽으면 화면이 멈춘 사이 자판이 다 내려가, 풀리는 장면에 S 가 143pt 떨어졌다(시뮬레이터 key4). null = 질문 칸과 같은 높이.
 */
export function lessonHeldLift(held: number | null, live: number, to: 0 | 1, delta: number | null): number | null {
  'worklet';
  if (to === 0) return held ?? live;
  if (held === null) return null;
  const step = LIFT_RATE * Math.min(delta ?? 0, FRAME_MAX);
  return Math.abs(live - held) <= step ? null : held + Math.sign(live - held) * step;
}

/**
 * 자판이 질문 칸을 밀어 올릴 높이 — rest 는 창 바닥에서 질문 칸 밑변까지의 평소 높이. 자판이 움직이기 시작할 때 칸도 함께 떠올라, 어림이 늦어도 자판 뒤에 숨지 않고
 * 다 오르면 자판 위 keyboardGap 에 선다.
 */
export function lessonKeyboardLift(height: number, rest: number, full = height): number {
  'worklet';
  if (height <= 0 || full <= rest) return 0;
  const q = clamp((height / full - KEY_TAIL) / (1 - KEY_TAIL));
  return (full - rest + LESSON_DOCK.keyboardGap) * (1 - Math.pow(1 - q, KEY_LEAD));
}

/**
 * 질문 칸이 설 자리 — 하단바와 같은 줄(왼쪽 끝 · 폭), 하단바 위 gap. cover 는 하단바가 창 바닥에서 덮는 높이(본문 끝 여백과 같은 값).
 * S 의 자리도 같은 셈에서 나온다: 화면이 미끄러지거나 자판이 오르내리는 중에 잰 옛 좌표를 쓰지 않는다. 글이 늘어 칸이 높아져도 맨 아랫줄에 선다.
 */
export function lessonSpot(line: { left: number; line: number }, winH: number, cover: number): { left: number; width: number; bottom: number; anchor: LessonAnchor } {
  const bottom = cover + LESSON_DOCK.gap;
  return {
    left: line.left,
    width: line.line,
    bottom,
    anchor: { x: line.left + LESSON_DOCK.inset + LESSON_DOCK.size / 2, y: winH - bottom - LESSON_DOCK.field / 2 },
  };
}
