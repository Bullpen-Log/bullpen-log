import type { DailyPlan } from '@/lib/report/daily-plan';
import { primaryLift, primaryPower } from '@/lib/report/daily-selection';
import { dailyExercise } from '@/lib/report/daily-roles';
import { orderSession } from '@/lib/report/exercise-order';
import { estimateMinutes, SLOT_ORDER, type ThemedExercise } from '@/lib/report/theme';
import { coachVolumeDecision, planPrescription, volumeForDay, VOLUME_MIN_SETS } from '@/lib/report/volume';

type PickRow = DailyPlan['picks'][number];
export type TimedExercise = ThemedExercise & { title: string };
export type Timing = {
  before: number;
  plan: DailyPlan;
  main: string;
  changes: { title: string; from: number; to: number }[];
  removed: string[];
};
type Result =
  Timing | { problem: 'invalid' | 'blocked' | 'unchanged' | 'limit' | 'minimum'; minutes?: number };

export function orderedWorkout(original: DailyPlan, library: ReadonlyMap<string, TimedExercise>) {
  const seen = new Set<string>();
  const rows = [];
  for (const pick of original.picks) {
    const ex = library.get(pick.exerciseId);
    if (!ex || seen.has(ex.id)) return null;
    seen.add(ex.id);
    rows.push({ slot: pick.slot, ex, pick });
  }
  const ordered = orderSession(rows, SLOT_ORDER, original.picks);
  const mains = ordered.filter((x) => x.slot === 'main');
  // A landing or activation drill may precede the actual power movement.
  const power = original.sourceKind === 'power' || original.goal === '파워 향상';
  const main =
    mains.find((x) => (power ? primaryPower(dailyExercise(x.ex)) : primaryLift(x.ex))) ??
    mains[0] ??
    (original.theme.key === 'recovery' ? ordered[0] : undefined);
  if (!main) return null;
  return { ordered, main };
}

// Input is the saved prescription, never an AI-generated list. Do not change
// progression, equipment, repetitions or rest to make an estimate look shorter.
export function fitDuration(
  original: DailyPlan,
  library: ReadonlyMap<string, TimedExercise>,
  target: number,
  allowIncrease: boolean,
  locked?: ReadonlySet<string>
): Result {
  if (
    !Number.isSafeInteger(target) ||
    target > 24 * 60 ||
    target < 1 ||
    original.program ||
    original.programFallback ||
    original.unavailable ||
    !original.picks.length ||
    !original.theme ||
    !['weight', 'power', 'custom', 'recovery'].includes(original.sourceKind ?? '')
  ) {
    return { problem: 'invalid' };
  }
  const workout = orderedWorkout(original, library);
  if (!workout) return { problem: 'invalid' };
  const { ordered, main } = workout;
  const minutes = (plan: DailyPlan) =>
    Math.round(
      plan.picks.reduce(
        (sum, p) => sum + estimateMinutes(planPrescription(library.get(p.exerciseId)!, plan)),
        0
      )
    );
  const before = minutes(original);
  if (!Number.isFinite(before) || before <= 0) return { problem: 'invalid' };
  if (target === before || (target > before && target <= (original.timeBudget ?? original.minutes)))
    return { problem: 'unchanged', minutes: before };

  const plan = { ...original, picks: original.picks.map((p) => ({ ...p })) };
  const pins = new Set(original.pinned?.ids);
  const mustKeep = (p: PickRow) =>
    locked?.has(p.exerciseId) ||
    !!p.coachTarget ||
    p.manual ||
    pins.has(p.exerciseId) ||
    p.exerciseId === main.ex.id ||
    (original.theme.key !== 'recovery' && (p.slot === 'cardio' || p.slot === 'mobility'));
  if (target < before) {
    // Preserve prep work, explicit selections and the primary movement. Only
    // shorten the main lift if that minimum block itself exceeds the budget.
    plan.picks = plan.picks.filter(mustKeep);
    const fit = (p: PickRow) => {
      if (minutes(plan) <= target) return true;
      if (
        p.slot !== 'main' ||
        locked?.has(p.exerciseId) ||
        p.coachTarget?.sets != null ||
        p.manual ||
        pins.has(p.exerciseId) ||
        original.coachSetChange?.id === p.exerciseId
      )
        return false;
      const ex = library.get(p.exerciseId)!;
      const count = planPrescription(ex, plan).sets ?? 0;
      for (let sets = count - 1; sets >= VOLUME_MIN_SETS; sets--) {
        p.timeSetCap = sets;
        if (minutes(plan) <= target) return true;
      }
      return false;
    };
    if (!fit(plan.picks.find((p) => p.exerciseId === main.ex.id)!))
      return { problem: 'minimum', minutes: minutes(plan) };
    for (const row of ordered) {
      if (mustKeep(row.pick)) continue;
      const candidate = { ...row.pick };
      plan.picks.push(candidate);
      if (!fit(candidate)) plan.picks.pop();
    }
    // Keep storage order as well as display order for ties.
    const kept = new Map(plan.picks.map((p) => [p.exerciseId, p]));
    plan.picks = original.picks.flatMap((p) => kept.get(p.exerciseId) ?? []);
  } else {
    // Extending time never unlocks a removed exercise. Use at most the existing
    // +1 volume decision on eligible main lifts, with the existing set ceiling.
    if (
      !allowIncrease ||
      original.volume ||
      original.coachVolume ||
      original.coachSetChange ||
      !['weight', 'power'].includes(original.sourceKind ?? '') ||
      original.picks.some((p) => p.manual || p.coachTarget || p.timeSetCap != null) ||
      original.timeBudget != null ||
      !['근력 향상', '파워 향상'].includes(original.goal ?? '')
    )
      return { problem: 'blocked' };
    const volume = volumeForDay({
      decision: coachVolumeDecision(null, 'harder'),
      themeKey: plan.theme.key,
      conditioning: false,
      exercises: ordered.map((x) => x.ex),
    });
    if (!volume) return { problem: 'blocked' };
    plan.volume = { ...volume, why: '오늘 운동 시간에 맞춰 본운동 세트를 늘렸어요.' };
    for (const p of plan.picks) {
      const ex = library.get(p.exerciseId)!;
      const sets = planPrescription(ex, original).sets;
      if (sets != null && (planPrescription(ex, plan).sets ?? 0) > sets) {
        if (sets < VOLUME_MIN_SETS) return { problem: 'blocked' };
        p.timeSetCap = sets;
      }
    }
    for (const row of ordered) {
      const p = plan.picks.find((x) => x.exerciseId === row.ex.id)!;
      if (row.slot !== 'main' || !p.timeSetCap) continue;
      const cap = p.timeSetCap;
      delete p.timeSetCap;
      if (minutes(plan) > target) p.timeSetCap = cap;
    }
    if (minutes(plan) <= before) return { problem: 'limit', minutes: before };
  }
  const changes: Timing['changes'] = [],
    removed: string[] = [];
  for (const { ex } of ordered) {
    if (!plan.picks.some((p) => p.exerciseId === ex.id)) {
      removed.push(ex.title);
      continue;
    }
    const from = planPrescription(ex, original).sets,
      to = planPrescription(ex, plan).sets;
    if (from != null && to != null && from !== to) changes.push({ title: ex.title, from, to });
  }
  plan.estimatedMinutes = minutes(plan);
  if (plan.estimatedMinutes > target || !plan.picks.length) return { problem: 'invalid' };
  plan.timeBudget = target;
  plan.minutes = target;
  plan.originalMinutes = original.originalMinutes ?? original.requestedMinutes;
  plan.requestedMinutes = target;
  delete plan.pitchBackup;
  delete plan.partialReason;
  if (plan.coachSetChange && !plan.picks.some((p) => p.exerciseId === plan.coachSetChange?.id))
    delete plan.coachSetChange;
  return { before, plan, main: main.ex.title, changes, removed };
}
