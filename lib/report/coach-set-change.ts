import type { DailyPlan } from '@/lib/report/daily-plan';
import { planPrescription, readPlanVolume } from '@/lib/report/volume';

type Lift = Parameters<typeof planPrescription>[0] & { id: string; title: string };

// Earlier saved plans only carried the approved reason in the volume field.
export const approvedSetWhy = {
  ko: '코치와 정한 운동 한 종목만 한 세트 줄였어요.',
  en: 'You agreed to do one fewer set on one exercise.',
  ja: '同意した1種目だけ1セット減らしました。',
};

export function approvedSetId(plan: DailyPlan | null) {
  if (!plan || (plan.sourceKind !== 'weight' && plan.sourceKind !== 'power') ||
      plan.program || plan.programFallback || plan.coachVolume) return null;
  const volume = readPlanVolume(plan.volume);
  if (!volume?.exerciseId || volume.setDelta !== -1) return null;
  if (plan.coachSetChange == null && !Object.values(approvedSetWhy).includes(volume.why)) return null;
  if (!plan.picks.some(p => p.exerciseId === volume.exerciseId && p.slot === 'main' && !p.manual)) return null;
  return volume.exerciseId;
}

// Never attach yesterday's approval to a replacement lift or a different prescription.
export function approvedSets(plan: DailyPlan, ex: Lift) {
  if (ex.id !== approvedSetId(plan)) return null;
  const before = planPrescription(ex, { goal: plan.goal }).sets;
  const after = planPrescription(ex, plan).sets;
  if (before == null || after !== before - 1) return null;
  const saved = plan.coachSetChange;
  if (saved != null && (saved.id !== ex.id || saved.before !== before || saved.after !== after)) return null;
  return { title: ex.title, before, after };
}
