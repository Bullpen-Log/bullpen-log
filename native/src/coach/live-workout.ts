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
