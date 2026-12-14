import type { DailyPlan } from '@/lib/report/daily-plan';
import { holdConflict, overheadPress } from '@/lib/report/daily-roles';
import { fatigueGroups, intervalRounds } from '@/lib/report/fatigue-groups';
import { SECONDARY_SHARE, setFatigue, TIRED_BELOW } from '@/lib/report/recovery';
import { estimateMinutes, type ThemedExercise } from '@/lib/report/theme';
import { planPrescription } from '@/lib/report/volume';
import { coreAllowed } from '@/lib/report/core-roles';
import { balancePattern, type WeeklyBalance } from '@/lib/report/weekly-balance';

type Library = ReadonlyMap<string, ThemedExercise>;
type PlanPick = DailyPlan['picks'][number];

// 포화·날짜 감쇠 전의 가중합. 주동뿐 아니라 다른 운동이 그 부위에 주는 보조 부담도 포함한다.
// 투구부하에 따라 앞의 선택이 달라지지 않도록 수직 밀기 포함/제외 양쪽을 늘 함께 비교한다.
export function plannedLoads(
  plan: DailyPlan,
  byId: Library,
  patterns?: ReadonlySet<string>
) {
  const all = new Map<string, number>();
  const retained = new Map<string, number>();
  let coreSets = 0,
    coreCount = 0,
    coreWeight = 0,
    minutes = 0;
  for (const pick of plan.picks) {
    const ex = byId.get(pick.exerciseId);
    if (!ex) return null;
    const prescribed = planPrescription(ex, plan);
    const sets = prescribed.sets ?? 0;
    const rounds = intervalRounds(ex.id);
    const load = setFatigue(ex.intensity) * (rounds ? Math.min(1, sets / rounds) : sets);
    minutes += estimateMinutes(prescribed);
    if (pick.slot === 'core') {
      coreSets += sets;
      coreCount++;
      coreWeight += load;
    }
    const omit = overheadPress(ex.id);
    const pattern = patterns?.size && balancePattern(ex.id);
    if (pattern && patterns?.has(pattern)) {
      const key = '동작/' + pattern;
      all.set(key, (all.get(key) ?? 0) + load);
      if (!omit) retained.set(key, (retained.get(key) ?? 0) + load);
    }
    fatigueGroups(ex.id).forEach((group, index) => {
      const share = index === 0 ? load : load * SECONDARY_SHARE;
      all.set(group, (all.get(group) ?? 0) + share);
      if (!omit) retained.set(group, (retained.get(group) ?? 0) + share);
    });
  }
  return { all, retained, coreSets, coreCount, coreWeight, minutes };
}
type Loads = NonNullable<ReturnType<typeof plannedLoads>>;
function exceeds(a: Loads, b: Loads, groups: string[]) {
  return groups.some(
    (g) =>
      (a.all.get(g) ?? 0) > (b.all.get(g) ?? 0) ||
      (a.retained.get(g) ?? 0) > (b.retained.get(g) ?? 0)
  );
}
function moreCore(a: Loads, b: Loads) {
  return (
    a.coreCount > b.coreCount ||
    a.coreSets > b.coreSets ||
    a.coreWeight > b.coreWeight ||
    exceeds(a, b, ['코어'])
  );
}

// 본운동을 되돌려도 보호된 코어의 세트·종목·부하가 다시 늘면 안 된다.
// 기존 순서와 목표를 유지하고 빈 시간을 채우기 위해 새 운동을 고르지 않는다.
export function recheckLoad(
  proposed: DailyPlan,
  baseline: () => DailyPlan | null,
  byId: Library,
  scores: ReadonlyMap<string, number>,
  lower: (base: DailyPlan) => DailyPlan,
  week?: WeeklyBalance
): DailyPlan {
  const watched = [...scores].filter(([, v]) => v < TIRED_BELOW).map(([g]) => g);
  if (week) {
    watched.push(...week.protectedGroups);
    for (const pattern of week.busyPatterns) watched.push('동작/' + pattern);
  }
  if (
    !watched.length ||
    proposed.goal !== '근력 향상' ||
    proposed.coachVolume ||
    proposed.picks.some((p) => p.manual)
  )
    return proposed;
  const after = plannedLoads(proposed, byId, week?.busyPatterns);
  if (!after || !watched.some((g) => (after.all.get(g) ?? 0) > 0)) return proposed;
  const base = baseline();
  if (
    !base ||
    base.unavailable ||
    base.program ||
    base.programFallback ||
    base.theme.key !== proposed.theme.key ||
    base.goal !== proposed.goal ||
    base.minutes !== proposed.minutes ||
    base.picks.some((p) => p.manual)
  )
    return proposed;
  const before = plannedLoads(base, byId, week?.busyPatterns);
  if (!before || !exceeds(after, before, watched)) return proposed;

  const restored = lower(base);
  const nonCore = restored.picks.filter((p) => p.slot !== 'core');
  const main = nonCore
    .filter((p) => p.slot === 'main')
    .map((p) => byId.get(p.exerciseId)!);
  const result: DailyPlan = {
    ...restored,
    customLoadVersion: 1,
    picks: nonCore,
    notes: [
      '최근 훈련한 부위의 부담을 줄이도록 전체 운동량을 다시 확인했어요.',
      ...restored.notes,
    ],
  };
  const allowed = (p: DailyPlan) => {
    const load = plannedLoads(p, byId, week?.busyPatterns);
    return (
      !!load &&
      !exceeds(load, before, watched) &&
      !moreCore(load, after) &&
      !moreCore(load, before) &&
      load.minutes <= Math.max(before.minutes, after.minutes) + 0.001
    );
  };
  const index = nonCore.findIndex((p) => p.slot === 'prehab');
  const cut = index < 0 ? nonCore.length : index;
  const kept: PlanPick[] = [];
  // 보호된 목록의 코어만 같은 순서로 유지한다. 원안의 긴 버티기·추가 코어를 끌어오지 않는다.
  const candidates = proposed.picks.filter((p) => p.slot === 'core');
  const used = new Set(nonCore.map((p) => p.exerciseId));
  for (const p of candidates) {
    if (used.has(p.exerciseId) || holdConflict(p.exerciseId, used)) continue;
    const ex = byId.get(p.exerciseId)!;
    if (
      !coreAllowed(
        ex,
        kept.map((x) => byId.get(x.exerciseId)!),
        main,
        base.focus
      )
    )
      continue;
    const picks = [...nonCore.slice(0, cut), ...kept, p, ...nonCore.slice(cut)];
    if (!allowed({ ...result, picks })) continue;
    result.picks = picks;
    kept.push(p);
    used.add(p.exerciseId);
  }
  if (allowed(result)) return result;
  // 본운동 자체가 코어에 주는 부담만으로도 한도를 넘으면 보호된 구성을 우선한다.
  return proposed;
}
