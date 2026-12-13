import type { DailyPlan } from '@/lib/report/daily-plan';
import { isHardOuting, type HardOuting, type ReportFacts } from '@/lib/report/facts';
import { dailyRole, overheadPress } from '@/lib/report/daily-roles';
import { dailyAlternatives, type ArmUse } from '@/lib/report/daily-selection';
import { fatigueGroups } from '@/lib/report/fatigue-groups';
import type { RecoveryEvidence } from '@/lib/report/workout-recovery';
import { estimateMinutes, type ThemedExercise } from '@/lib/report/theme';
import { orderWithinSlot } from '@/lib/report/exercise-order';
import { planPrescription, type PlanVolume } from '@/lib/report/volume';
import { recheckLoad } from '@/lib/report/workout-load-check';
import { intensityLevel } from '@/lib/exercise-meta';

// 내부 정책의 초기 비교점. 의학적 임계치가 아니다.
export const LOCAL_CUT = 30;
export const PITCH_CUT = 5400;
// 기존 일일 부하와 강한 날 조건을 유지하고, 서로 다른 날의 짧은 고강도 세션을 합친다.
export const THREE_DAY_NEAR_MAX_PITCHES = 60;
export function heavyPitch(days: readonly HardOuting[] = [], cut = PITCH_CUT) {
  const strong = new Set<number>();
  // 날짜 합계만 받는다. 같은 날 요약이 겹쳐도 강한 공을 두 번 세지 않는다.
  const nearByDay = new Map<number, number>();
  for (const day of days) {
    if (
      !Number.isInteger(day.daysAgo) ||
      day.daysAgo < 0 ||
      day.daysAgo > 2 ||
      !Number.isInteger(day.pitches) ||
      day.pitches <= 0
    )
      continue;
    // 강도 없는 과거 요약은 높은 강도로 추측하지 않는다.
    if (day.load == null || !Number.isFinite(day.load) || day.load <= 0) continue;
    if (day.daysAgo <= 1 && day.load >= cut) return true;
    if (isHardOuting(day)) strong.add(day.daysAgo);
    const near = day.nearMaxPitches ?? 0;
    if (
      Number.isInteger(near) &&
      near > 0 &&
      near <= day.pitches &&
      near * 85 <= day.load
    )
      nearByDay.set(day.daysAgo, Math.max(nearByDay.get(day.daysAgo) ?? 0, near));
  }
  return (
    strong.size >= 2 ||
    (nearByDay.size >= 2 &&
      [...nearByDay.values()].reduce((sum, n) => sum + n, 0) >=
        THREE_DAY_NEAR_MAX_PITCHES)
  );
}

export type WorkoutSignals = { evidence: RecoveryEvidence; highPitch: boolean };
export function measuredMinutes(
  plan: DailyPlan,
  byId: ReadonlyMap<string, ThemedExercise>
) {
  return Math.round(
    plan.picks.reduce((sum, p) => {
      const ex = byId.get(p.exerciseId);
      return sum + (ex ? estimateMinutes(planPrescription(ex, plan)) : 0);
    }, 0)
  );
}

// 같은 점수에서는 마지막 주동 세트에 남은 반복 여유가 적은 부위를 우선한다.
// 미입력은 실패로 간주하지 않으며 최근 응답으로 다른 세트·부위를 채우지 않는다.
export function tiredLifts(plan: DailyPlan, evidence: RecoveryEvidence) {
  return plan.picks
    .flatMap((p) => {
      if (
        p.slot !== 'main' ||
        p.manual ||
        dailyRole(p.exerciseId)?.role !== '근력 본운동'
      )
        return [];
      const group = fatigueGroups(p.exerciseId)[0];
      const score = evidence.scores.get(group);
      const meta = evidence.primary.get(group);
      if (score == null || score >= LOCAL_CUT || !meta || meta.daysAgo >= 5) return [];
      return [{ pick: p, group, score, rir: meta.rir }];
    })
    .sort((a, b) => a.score - b.score || (a.rir ?? 2) - (b.rir ?? 2));
}

export function lowerOne(
  plan: DailyPlan,
  ex: ThemedExercise,
  why: string
): PlanVolume | null {
  if (
    plan.volume ||
    plan.coachVolume ||
    !plan.picks.some((p) => p.exerciseId === ex.id && p.slot === 'main' && !p.manual)
  )
    return null;
  const volume: PlanVolume = { setDelta: -1, intensityStep: 0, exerciseId: ex.id, why };
  const count = planPrescription(ex, plan).sets;
  return count != null && planPrescription(ex, { ...plan, volume }).sets === count - 1
    ? volume
    : null;
}

function removePins(plan: DailyPlan) {
  if (!plan.pinned) return;
  const ids = plan.pinned.ids.filter((id) =>
    plan.picks.some((p) => p.exerciseId === id)
  );
  if (ids.length) plan.pinned = { ...plan.pinned, ids };
  else delete plan.pinned;
}

// 이미 안전·장비·경력·선호 조건을 통과한 후보만 사용한다. 한 세션에서 교체와 감량은 서로 배타적이다.
function adjustLocal(
  plan: DailyPlan,
  pool: ThemedExercise[],
  input: WorkoutSignals,
  facts: ReportFacts,
  use: ArmUse | undefined,
  byId: Map<string, ThemedExercise>
) {
  if (
    plan.goal !== '근력 향상' ||
    plan.volume ||
    plan.coachVolume ||
    facts.condition.painToday ||
    facts.condition.rehab
  )
    return;
  const target = tiredLifts(plan, input.evidence)[0];
  if (!target) return;
  const { pick, group } = target;
  const ex = byId.get(pick.exerciseId);
  if (!ex) return;
  const choices = dailyAlternatives(
    pool,
    pool,
    plan.picks.map((p) => p.exerciseId),
    ex.id,
    plan,
    facts,
    use ?? { planned: [], completed: [] },
    new Map()
  );
  const replacement = choices.find((x) => {
    const [next, ...rest] = fatigueGroups(x.id);
    return (
      dailyRole(x.id)?.role === '근력 본운동' &&
      next &&
      next !== group &&
      !rest.includes(group) &&
      (input.evidence.scores.get(next) ?? 100) >= 50 &&
      intensityLevel(x.intensity) <= intensityLevel(ex.intensity) &&
      estimateMinutes(planPrescription(x, plan)) <=
        estimateMinutes(planPrescription(ex, plan))
    );
  });
  if (replacement) {
    const moved = plan.picks.map((p) =>
      p === pick ? { exerciseId: replacement.id, slot: p.slot } : p
    );
    const main = orderWithinSlot(
      'main',
      moved.filter((p) => p.slot === 'main'),
      (p) => byId.get(p.exerciseId)!
    );
    let i = 0;
    plan.picks = moved.map((p) => (p.slot === 'main' ? main[i++] : p));
    plan.notes.unshift(
      group + ' 부담을 고려해 같은 목표 안에서 운동 하나를 교체했어요.'
    );
    return;
  }
  const volume = lowerOne(
    plan,
    ex,
    group + '의 최근 운동량을 고려해 해당 운동만 한 세트 줄였어요.'
  );
  if (volume) {
    plan.volume = volume;
    return;
  }
  const support = plan.picks.find(
    (p) =>
      p.slot === 'main' &&
      !p.manual &&
      dailyRole(p.exerciseId)?.role?.endsWith('보조') &&
      fatigueGroups(p.exerciseId)[0] === group
  );
  if (support) {
    plan.picks = plan.picks.filter((p) => p !== support);
    plan.notes.unshift(group + '의 최근 운동량을 고려해 보조 운동 한 종목을 뺐어요.');
  }
}

export function finishCustom(
  original: DailyPlan,
  pool: ThemedExercise[],
  input: WorkoutSignals,
  facts: ReportFacts,
  use?: ArmUse,
  baseline?: () => DailyPlan | null
): DailyPlan {
  if (original.program || original.programFallback || original.unavailable)
    return original;
  let plan: DailyPlan = {
    ...original,
    picks: [...original.picks],
    notes: [...original.notes],
    customLoadVersion: 1,
  };
  const byId = new Map(pool.map((x) => [x.id, x]));
  if (!plan.picks.every((p) => byId.has(p.exerciseId))) return original;
  adjustLocal(plan, pool, input, facts, use, byId);
  if (baseline && !facts.condition.painToday && !facts.condition.rehab) {
    plan = recheckLoad(
      plan,
      baseline,
      byId,
      input.evidence.scores,
      (base) => {
        for (const { pick, group } of tiredLifts(base, input.evidence)) {
          const volume = lowerOne(
            base,
            byId.get(pick.exerciseId)!,
            group + '의 최근 운동량을 고려해 해당 운동만 한 세트 줄였어요.'
          );
          if (volume) return { ...base, volume };
        }
        return base;
      },
      input.evidence.week
    );
  }
  // 투구 이력은 이 마지막 단계에만 들어온다. 시간 채우기·대체·재추첨은 금지한다.
  if (input.highPitch) {
    plan.omitOverhead = true;
    const removed = plan.picks.filter((p) => overheadPress(p.exerciseId));
    if (removed.length) {
      plan.picks = plan.picks.filter((p) => !overheadPress(p.exerciseId));
      if (plan.volume?.exerciseId && overheadPress(plan.volume.exerciseId))
        delete plan.volume;
      plan.notes.unshift('최근 투구량을 고려해 머리 위로 미는 운동만 뺐어요.');
      if (
        removed.some((p) => p.slot === 'main') &&
        !plan.picks.some((p) => p.slot === 'main')
      ) {
        plan.unavailable =
          '머리 위로 미는 운동을 제외하니 가능한 본운동이 없어요. 장비나 부위를 바꿔 주세요.';
        return plan;
      }
    }
  }
  removePins(plan);
  if (
    plan.volume !== original.volume ||
    plan.picks.length !== original.picks.length ||
    plan.picks.some((p, i) => p !== original.picks[i])
  ) {
    plan.estimatedMinutes = measuredMinutes(plan, byId);
  }
  return plan;
}
