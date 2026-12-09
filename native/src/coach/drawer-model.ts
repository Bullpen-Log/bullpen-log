/**
 * 코치 대화 목록 서랍(2026-12-09, sinker-coach-reference-review) — 순수 규칙. RN 없이 node 시험(scripts/native-coach-chat-selftest.mts)이 읽는다.
 *
 * 목록은 따로 된 화면이 아니라 같은 코치 창 안에서 왼쪽에서 들어온다. 작은 창에서 누르면 창이 먼저 커지고(한 번의 약 260ms 움직임),
 * 커지는 게 약 65% 진행됐을 때 목록이 겹쳐 들어온다. 이미 큰 창이면 목록만 약 320ms. 목록이 열린 동안 닫기 · 뒤로 · 바깥 누름은
 * 목록부터 닫는다. 목록을 닫은 뒤에도 창은 펼쳐진 높이를 유지한다.
 * 겹친 누름(열리는 중 다시 누름 · 닫히는 중 다시 닫기)은 무시한다.
 */

export type DrawerPhase = 'closed' | 'opening' | 'open' | 'closing';
export type DrawerState = { phase: DrawerPhase };
export type DrawerExit = 'cancel' | 'pick' | 'new';

export const drawerClosed: DrawerState = { phase: 'closed' };

export const DRAWER_MOTION = {
  /** 작은 창 → 큰 창 */
  growMs: 260,
  /** 창이 실제로 움직인 거리(시간이 아니라)가 이만큼일 때 목록이 들어오기 시작 — 앞이 빠른 곡선이라 시간으로는 약 1/4 지점(R3) */
  listAt: 0.65,
  /** 작은 창에서 목록이 선명해지는 시간(커짐과 겹친다) */
  listInMs: 320,
  /** 이미 큰 창에서 목록만 */
  listOnlyMs: 320,
  /** 목록만 나가는 시간 */
  listOutMs: 220,
  /** 움직임 줄이기 — 자리 움직임 없이 짧게 옅어지기만 */
  fadeMs: 160,
} as const;

export type OverlayEdge = 'left' | 'right';

/** Driven by one reversible progress value so an interrupted open can close from the same frame. */
export function drawerReveal(progress: number, reduceMotion: boolean, edge: OverlayEdge = 'left') {
  'worklet';
  const p = Math.min(1, Math.max(0, progress));
  const ink = Math.min(1, Math.max(0, (p - 0.10) / 0.82));
  return {
    ink: reduceMotion ? p : ink * ink * (3 - 2 * ink),
    x: reduceMotion ? 0 : (edge === 'left' ? -16 : 16) * (1 - p),
    backdrop: 50 * Math.min(1, p / 0.84),
    focus: reduceMotion ? 0 : 26 * (4 * p * (1 - p)) ** 2,
  };
}

/** Blur radius input for loaded rows, independent of the network response time. */
export function drawerRowFocus(progress: number) {
  'worklet';
  return 22 * (1 - Math.min(1, Math.max(0, progress)));
}

/** 창이 커지는 곡선(cubic-bezier) — coach/surface.tsx 가 같은 값을 쓴다. 앞이 빠르고 뒤가 부드럽게 선다 */
export const GROW_CURVE = [0.25, 0.9, 0.3, 1] as const;

/** 시간 비율 t(0~1)에서 곡선이 실제로 간 비율 — cubic-bezier 를 x(t)=시간으로 풀어 y 를 돌려준다 */
export function growProgressAt(time: number, curve: readonly [number, number, number, number] = GROW_CURVE): number {
  const [x1, y1, x2, y2] = curve;
  const bez = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  if (time <= 0) return 0;
  if (time >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (bez(x1, x2, mid) < time) lo = mid;
    else hi = mid;
  }
  return bez(y1, y2, (lo + hi) / 2);
}

/** 곡선이 실제로 p 만큼 간 시간 비율 */
export function timeAtProgress(p: number, curve: readonly [number, number, number, number] = GROW_CURVE): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (growProgressAt(mid, curve) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 목록을 닫은 뒤 화면 읽기 초점 — 그냥 닫으면 목록 단추로, 고르거나 새로 시작하면 보이는 대화 제목으로 */
export const drawerFocusTarget = (why: DrawerExit): 'list-button' | 'heading' => (why === 'cancel' ? 'list-button' : 'heading');

export type DrawerOpenPlan = { grow: boolean; growMs: number; listDelay: number; listMs: number };
export type DrawerClosePlan = { listMs: number };

export function openDrawer(s: DrawerState, detent: 0 | 1, reduceMotion: boolean): { state: DrawerState; plan: DrawerOpenPlan | null } {
  if (s.phase !== 'closed') return { state: s, plan: null };
  const state: DrawerState = { phase: 'opening' };
  const grow = detent === 0;
  if (reduceMotion) return { state, plan: { grow, growMs: 0, listDelay: 0, listMs: DRAWER_MOTION.fadeMs } };
  if (!grow) return { state, plan: { grow, growMs: 0, listDelay: 0, listMs: DRAWER_MOTION.listOnlyMs } };
  return {
    state,
    plan: { grow, growMs: DRAWER_MOTION.growMs, listDelay: Math.round(DRAWER_MOTION.growMs * timeAtProgress(DRAWER_MOTION.listAt)), listMs: DRAWER_MOTION.listInMs },
  };
}

export const drawerOpened = (s: DrawerState): DrawerState => (s.phase === 'opening' ? { ...s, phase: 'open' } : s);

export function closeDrawer(s: DrawerState, reduceMotion: boolean): { state: DrawerState; plan: DrawerClosePlan | null } {
  if (s.phase !== 'opening' && s.phase !== 'open') return { state: s, plan: null };
  return { state: { phase: 'closing' }, plan: { listMs: reduceMotion ? DRAWER_MOTION.fadeMs : DRAWER_MOTION.listOutMs } };
}

export const drawerDone = (s: DrawerState): DrawerState => (s.phase === 'closing' ? drawerClosed : s);

/** 목록이 있으면(열리는 중 포함) 창 닫기 대신 목록부터 */
export const interceptsClose = (s: DrawerState): boolean => s.phase !== 'closed';
