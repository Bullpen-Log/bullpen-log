/**
 * 코치 탭 부탁 — 주간 알림이 연 그 주 리뷰(2026-12-11 최종 검수). 껍데기(app/index.tsx)가 '/coach?review=월요일' 을 받으면 남기고, 코치 탭(coach/tab.tsx)이 듣는다.
 * React 없이(시험이 그대로 부른다). 탭이 붙기 전에 온 부탁은 붙을 때 한 번 — 마지막 부탁 하나만.
 */
let coachReviewPending: string | null = null;
const coachReviewListeners = new Set<(week: string) => void>();

/** 코치 탭에 '이 주 리뷰를 열어 달라'를 남긴다 — 판이 붙어 있으면 바로, 아니면 붙을 때 한 번(마지막 부탁 하나만) */
export function openCoachReview(week: string) {
  if (coachReviewListeners.size) {
    coachReviewPending = null;
    coachReviewListeners.forEach((l) => l(week));
  } else coachReviewPending = week;
}

/** 코치 탭이 듣는다 — 붙기 전에 남은 부탁은 붙자마자 한 번 꺼낸다. 돌려준 함수로 그만 듣는다 */
export function onCoachReview(cb: (week: string) => void): () => void {
  coachReviewListeners.add(cb);
  const left = coachReviewPending;
  if (left) {
    coachReviewPending = null;
    cb(left);
  }
  return () => {
    coachReviewListeners.delete(cb);
  };
}

/** 로그아웃 · 계정 바뀜 — 남은 부탁을 버린다(shell/tab-intent clearTabIntents) */
export function clearCoachReview() {
  coachReviewPending = null;
}
