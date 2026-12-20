import 'server-only';
import { exercisesByIds } from '@/lib/library-cache';
import type { loadTodayCore } from '@/lib/report/today-data';
import { holdsWeight } from '@/lib/report/volume';
import { freezePlan, volumeToFreeze, type FrozenPlan } from '@/lib/workout/session-plan';
import { withFreeWeights } from '@/lib/workout/free-weight-load';
import { loadHoldProgress } from '@/lib/nutrition/fuel-load';
import { liftCautious } from '@/lib/workout/free-weight';

// Start and read-only previews use one prescription path. This never opens a session.
export async function dailyStartPlan(
  userId: string,
  core: Awaited<ReturnType<typeof loadTodayCore>>,
  kept: FrozenPlan | null
) {
  const theme = core.savedPlan?.theme;
  if (!theme || core.savedPlan?.program || core.picked.halted || !core.shownPicks.length) return null;
  const details = await exercisesByIds(core.shownPicks.map((p) => p.exerciseId));
  const plan = freezePlan(
    theme.key,
    theme.label,
    core.shownPicks.map((p) => {
      if (!('coachTarget' in p)) return p;
      const recommendation = { ...p };
      delete recommendation.coachTarget;
      return recommendation;
    }),
    new Map(details.map((ex) => [ex.id, ex])),
    /* 세트 · 횟수는 오늘 목표 · 양 조절에 맞춰 찍는다 — 트레이닝 화면 목록과 같은 값(처방 한 길, lib/report/volume.ts) */
    core.savedPlan?.goal ?? null,
    /* 다시 여는 판은 그 판의 양 조절로 — 붙는 운동이 그 판과 같은 세트로 찍힌다(openSession 의 mergeReopened) */
    volumeToFreeze(kept, core.savedPlan?.volume)
  );

  if (plan.exercises.length === 0) return null;

  /*
   * 프로그램이 아닌 무게 운동의 추천 — 지난번 세트로(lib/workout/free-weight.ts). 다시 여는 판은 제 목록을 지킨다.
   * 양 조절이 실린 판(세트 −1, 또는 2판 P5 검토부터 몸 신호로 강도만 −1)이면 무게는 올리지 않는다(holdsWeight, 2판 P5-d). 성장기 · 입문은 올려도 한 단위 · 처방 줄에
   * '· 3개 남기고'(liftCautious, 2판 P5-g). 영양 추세 깃발이 선 주는 올림만 멈춘다(loadHoldProgress, 2판 P6-7 — 프로그램 날 무게와 같은 읽기).
   */
  const weighed = await withFreeWeights(userId, plan.exercises, core.midnight, {
    hold: holdsWeight(plan),
    holdOnly: plan.volume?.exerciseId,
    cautious: liftCautious(core.facts.profile),
    holdProgress: await loadHoldProgress(userId, core.todayKey),
  });
  // Both the existing session editor and v2 revisions read userTarget. Keep
  // the original prescription and recommendation as the comparison baseline.
  const targets = new Map(core.savedPlan?.picks.map((p) => [p.exerciseId, p.coachTarget]));
  return {
    ...plan,
    exercises: weighed.map((ex) => {
      const userTarget = targets.get(ex.id);
      return userTarget ? { ...ex, userTarget } : ex;
    }),
  };
}
