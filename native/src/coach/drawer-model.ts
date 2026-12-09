/**
 * 코치 대화 목록 서랍(2026-12-09, sinker-coach-reference-review) — 순수 규칙. RN 없이 node 시험(scripts/native-coach-chat-selftest.mts)이 읽는다.
 *
 * 목록은 따로 된 화면이 아니라 같은 코치 창 안에서 왼쪽에서 들어온다. 작은 창에서 누르면 창이 먼저 커지고(한 번의 약 260ms 움직임),
 * 커지는 게 약 62% 진행됐을 때 목록이 겹쳐 들어온다. 이미 큰 창이면 목록만 약 210ms. 목록이 열린 동안 닫기 · 뒤로 · 바깥 누름은
 * 목록부터 닫는다. 고르지 않고 닫으면 열기 전 높이로, 대화를 고르거나 새 대화를 시작하면 큰 창에 남는다.
 * 겹친 누름(열리는 중 다시 누름 · 닫히는 중 다시 닫기)은 무시한다.
 */

export type DrawerPhase = 'closed' | 'opening' | 'open' | 'closing';
export type DrawerState = { phase: DrawerPhase; origin: 0 | 1 };
export type DrawerExit = 'cancel' | 'pick' | 'new';

export const drawerClosed: DrawerState = { phase: 'closed', origin: 0 };

export const DRAWER_MOTION = {
  /** 작은 창 → 큰 창 */
  growMs: 260,
  /** 커지는 게 이만큼 진행됐을 때 목록이 들어오기 시작 */
  listAt: 0.62,
  /** 작은 창에서 목록이 들어오는 시간(커짐과 겹쳐 전체 약 320ms) */
  listInMs: 160,
  /** 이미 큰 창에서 목록만 */
  listOnlyMs: 210,
  /** 목록이 나가는 시간 · 그 몇 % 쯤에서 창이 원래 높이로 내려가기 시작 · 내려가는 시간 */
  listOutMs: 180,
  restoreAt: 0.4,
  restoreMs: 240,
  /** 움직임 줄이기 — 자리 움직임 없이 짧게 옅어지기만 */
  fadeMs: 160,
} as const;

export type DrawerOpenPlan = { grow: boolean; growMs: number; listDelay: number; listMs: number };
export type DrawerClosePlan = { restore: 0 | 1; listMs: number; restoreDelay: number; restoreMs: number };

export function openDrawer(s: DrawerState, detent: 0 | 1, reduceMotion: boolean): { state: DrawerState; plan: DrawerOpenPlan | null } {
  if (s.phase !== 'closed') return { state: s, plan: null };
  const state: DrawerState = { phase: 'opening', origin: detent };
  const grow = detent === 0;
  if (reduceMotion) return { state, plan: { grow, growMs: 0, listDelay: 0, listMs: DRAWER_MOTION.fadeMs } };
  if (!grow) return { state, plan: { grow, growMs: 0, listDelay: 0, listMs: DRAWER_MOTION.listOnlyMs } };
  return {
    state,
    plan: { grow, growMs: DRAWER_MOTION.growMs, listDelay: Math.round(DRAWER_MOTION.growMs * DRAWER_MOTION.listAt), listMs: DRAWER_MOTION.listInMs },
  };
}

export const drawerOpened = (s: DrawerState): DrawerState => (s.phase === 'opening' ? { ...s, phase: 'open' } : s);

export function closeDrawer(s: DrawerState, why: DrawerExit, reduceMotion: boolean): { state: DrawerState; plan: DrawerClosePlan | null } {
  if (s.phase !== 'opening' && s.phase !== 'open') return { state: s, plan: null };
  const restore: 0 | 1 = why === 'cancel' ? s.origin : 1;
  const state: DrawerState = { ...s, phase: 'closing' };
  if (reduceMotion) return { state, plan: { restore, listMs: DRAWER_MOTION.fadeMs, restoreDelay: 0, restoreMs: 0 } };
  return {
    state,
    plan: {
      restore,
      listMs: DRAWER_MOTION.listOutMs,
      restoreDelay: Math.round(DRAWER_MOTION.listOutMs * DRAWER_MOTION.restoreAt),
      restoreMs: restore === 1 ? 0 : DRAWER_MOTION.restoreMs,
    },
  };
}

export const drawerDone = (s: DrawerState): DrawerState => (s.phase === 'closing' ? drawerClosed : s);

/** 목록이 있으면(열리는 중 포함) 창 닫기 대신 목록부터 */
export const interceptsClose = (s: DrawerState): boolean => s.phase !== 'closed';
