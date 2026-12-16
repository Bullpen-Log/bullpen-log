import type { DailyPlan } from '@/lib/report/daily-plan';
import type { ReportFacts } from '@/lib/report/facts';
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
export { heavyPitch, PITCH_CUT, THREE_DAY_NEAR_MAX_PITCHES } from '@/lib/report/pitch-workload';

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
    plan.loadChange = { group, removedId: pick.exerciseId, replacementId: replacement.id };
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
    plan.loadChange = { group, removedId: support.exerciseId };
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
  removePins(plan);
  plan.estimatedMinutes = measuredMinutes(plan, byId);
  return projectCustomPitch(plan, input.highPitch, byId);
}

export const PITCH_NOTE = '최근 투구량을 고려해 머리 위로 미는 운동만 뺐어요.';
const OLD_REASON = '최근 투구 부하가 높아 머리 위로 미는 운동은 제외했어요.';

// 다시 뽑거나 시간을 채우지 않는다. 저장된 일정과 이미 시작한 세션은 건드리지 않는다.
export function projectCustomPitch(
  source: DailyPlan, high: boolean, byId: ReadonlyMap<string, ThemedExercise>,
  done: ReadonlySet<string> = new Set()
): DailyPlan {
  if (source.program || source.programFallback || source.customLoadVersion !== 1 ||
      (source.sourceKind && source.sourceKind !== 'custom')) return source;
  if (!high && !source.omitOverhead && !source.pitchBackup) return source;

  const plan = { ...source, notes: (source.notes ?? []).filter((n) => n !== PITCH_NOTE) };
  delete plan.omitOverhead;
  const backup = source.pitchBackup;
  delete plan.pitchBackup;
  if (backup && Array.isArray(backup.picks)) {
    const visible = backup.picks.filter((p) => !overheadPress(p.exerciseId) || p.manual);
    // 자동 제외 이후 다른 운동을 교체·추가·삭제했다면 그 선택을 되돌리지 않는다.
    if (visible.length === plan.picks.length && visible.every((p, i) =>
      p.exerciseId === plan.picks[i].exerciseId && p.slot === plan.picks[i].slot && !!p.manual === !!plan.picks[i].manual
    ) && backup.picks.every((p) => byId.has(p.exerciseId))) {
      plan.picks = backup.picks;
      if (backup.volume && !plan.volume) plan.volume = backup.volume;
      if (backup.pinned) plan.pinned = backup.pinned;
    }
  }
  if (plan.auto?.reason) {
    const reason = plan.auto.reason.replace(OLD_REASON, '').replace(PITCH_NOTE, '').trim();
    plan.auto = { ...plan.auto, reason: reason || plan.theme.reason };
  }
  if (high) {
    plan.omitOverhead = true;
    const keep = plan.picks.filter((p) => p.manual || done.has(p.exerciseId) || !overheadPress(p.exerciseId));
    if (keep.length !== plan.picks.length) {
      plan.pitchBackup = { picks: plan.picks, ...(plan.pinned && { pinned: plan.pinned }) };
      plan.picks = keep;
      if (plan.volume?.exerciseId && overheadPress(plan.volume.exerciseId) &&
          !keep.some(p => p.exerciseId === plan.volume?.exerciseId)) {
        plan.pitchBackup.volume = plan.volume;
        delete plan.volume;
      }
      removePins(plan);
      if (!keep.some((p) => p.slot === 'main')) {
        plan.unavailable = '머리 위로 미는 운동을 제외하니 가능한 본운동이 없어요. 장비나 부위를 바꿔 주세요.';
        plan.picks = keep.filter(p => p.manual || done.has(p.exerciseId));
      }
    }
    if (plan.pitchBackup || (!backup && source.omitOverhead && source.notes?.includes(PITCH_NOTE))) {
      plan.notes.unshift(PITCH_NOTE);
      if (plan.auto) plan.auto = { ...plan.auto, reason: [PITCH_NOTE, plan.auto.reason].filter(Boolean).join(' ') };
    }
  }
  if (source.picks !== plan.picks) plan.estimatedMinutes = measuredMinutes(plan, byId);
  return plan;
}
