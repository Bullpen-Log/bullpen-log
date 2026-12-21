import type { TargetView } from '@/lib/workout/target-override';
import type { LiveView } from '@/lib/coach/dialogue/live-request';

// The workout stays mounted under the chat sheet. Never persist a draft or
// pass the athlete's set contents through the chat or navigation history.
type Bridge = { read: () => LiveView | undefined; begin: () => () => void };
let current: Bridge | undefined;
let applying = false;
export function bindLiveWorkout(bridge: Bridge) {
  current = bridge;
  return () => {
    if (current === bridge) current = undefined;
  };
}
export function workoutView() {
  const view = current?.read();
  return applying && view ? { ...view, ready: false } : view;
}
export function beginWorkoutEdit(id: string) {
  const view = workoutView();
  if (!current || !view?.ready || view.sessionId !== id) return;
  applying = true;
  const update = current.begin();
  let finished = false;
  return {
    view,
    finish: () => {
      if (finished) return;
      finished = true;
      applying = false;
      update();
    },
  };
}
export function positionAfterEdit(ids: readonly string[], currentId: string, index: number) {
  const found = ids.indexOf(currentId);
  return found < 0 ? Math.min(index, ids.length - 1) : found;
}

// Leave overridden fields empty so the same validated hint drives display
// and save. Never copy a previous set over a goal suspended for pain.
export function goalFields(ex: {
  targetKg?: number | null;
  target?: Pick<TargetView, 'override' | 'painPaused'>;
  isHold: boolean;
}) {
  const goal = ex.target?.override;
  const paused = ex.target?.painPaused;
  const amount = ex.isHold ? 'holdSeconds' : 'reps';
  return {
    weight: ex.targetKg != null || goal?.kg != null || paused?.kg != null,
    count: goal?.[amount] != null || paused?.[amount] != null,
  };
}
