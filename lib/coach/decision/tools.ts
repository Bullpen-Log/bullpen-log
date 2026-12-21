import { OPEN_TOOLS, READ_NAMES, WRITE_NAMES } from '@/lib/coach/tool-defs';
import type { DecisionPlan } from './policy';

const briefReads = new Set([
  'read_workouts',
  'read_today_workout',
  'read_pitch_logs',
  'read_knowledge',
  'read_exercise_info',
  'read_calendar',
  'read_armcare',
  'read_checkins',
  'explain_app_rule',
]);
export function permits(plan: DecisionPlan | undefined, tool: string) {
  if (!plan?.enabled || plan.access === 'existing') return true;
  if (plan.access === 'navigate') return OPEN_TOOLS.has(tool) || READ_NAMES.has(tool);
  if (plan.checkin && tool === 'open_screen') return true;
  if (plan.access === 'none') return false;
  if (plan.access === 'lookup') return READ_NAMES.has(tool) && briefReads.has(tool);
  return READ_NAMES.has(tool) || (plan.access === 'today' && tool === 'change_today');
}

export function permitsInput(
  plan: DecisionPlan | undefined,
  tool: string,
  input: unknown
) {
  if (!permits(plan, tool)) return false;
  if (
    !plan?.enabled ||
    plan.access === 'existing' ||
    plan.access === 'navigate' ||
    tool !== 'open_screen'
  )
    return true;
  return (
    !!input &&
    typeof input === 'object' &&
    'screen' in input &&
    input.screen === 'checkin'
  );
}

// A model batch is speculative. A failed lookup must not be accompanied by
// a card created in parallel. Keep result order and request IDs unchanged.
export function batchPermission(plan: DecisionPlan | undefined, names: string[]) {
  if (!plan?.enabled) return names.map(() => true);
  const mixed =
    names.some((n) => WRITE_NAMES.has(n)) && names.some((n) => !WRITE_NAMES.has(n));
  const writes = names.filter((n) => WRITE_NAMES.has(n)).length;
  return names.map(
    (name) =>
      permits(plan, name) &&
      (!WRITE_NAMES.has(name) ||
        (!mixed && (plan.access === 'existing' || writes === 1)))
  );
}
