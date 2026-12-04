import { useState } from 'react';
import { Gesture, type GestureTouchEvent } from 'react-native-gesture-handler';
import type { Px } from '~/compare/geometry';

type TouchFrame = { ids: string; center: Px; distance: number };
type Motion = { from: Px; to: Px; scale: number };
type Session<T> = { frame: TouchFrame | null; value: T; active: boolean; layoutKey: string };

function touchSession<T>() {
  let current: Session<T> | null = null;
  return {
    get: () => current,
    start: (value: T, layoutKey: string) => (current ??= { frame: null, value, active: false, layoutKey }),
    clear: () => { current = null; },
  };
}

function touchFrame(touches: GestureTouchEvent['allTouches']): TouchFrame | null {
  const [first, second] = [...touches].sort((a, b) => a.id - b.id);
  if (!first) return null;
  // The detector fills a fixed video pane. Only its contents move.
  if (!second) return { ids: String(first.id), center: { x: first.x, y: first.y }, distance: 0 };
  return {
    ids: `${first.id}:${second.id}`,
    center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
    distance: Math.hypot(first.x - second.x, first.y - second.y),
  };
}

/** One recognizer owns both translation and scaling, including finger changes. */
export function useTransformGesture<T>({
  value, allowDrag, onChange, transform, onStart, layoutKey,
}: {
  value: T;
  allowDrag: boolean;
  onChange: (value: T) => void;
  transform: (value: T, motion: Motion) => T;
  onStart?: () => void;
  layoutKey: string;
}) {
  const [session] = useState(touchSession<T>);
  return Gesture.Manual()
    .runOnJS(true)
    .shouldCancelWhenOutside(false)
    .onTouchesDown((event, manager) => {
      const current = session.start(value, layoutKey);
      if (!current.active && event.allTouches.length >= 2) {
        current.active = true;
        onStart?.();
        manager.activate();
      }
      current.frame = touchFrame(event.allTouches);
    })
    .onTouchesMove((event, manager) => {
      const current = session.get();
      const next = touchFrame(event.allTouches);
      if (!current || !next) return;
      const prev = current.frame;
      if (!prev || next.ids !== prev.ids || current.layoutKey !== layoutKey) {
        current.frame = next;
        current.layoutKey = layoutKey;
        return;
      }
      if (!current.active) {
        if (!allowDrag || Math.hypot(next.center.x - prev.center.x, next.center.y - prev.center.y) < 6) return;
        current.active = true;
        onStart?.();
        manager.activate();
      }
      current.frame = next;
      current.value = transform(current.value, {
        from: prev.center,
        to: next.center,
        scale: next.distance > 1 && prev.distance > 1 ? next.distance / prev.distance : 1,
      });
      onChange(current.value);
    })
    .onTouchesUp((event, manager) => {
      const released = new Set(event.changedTouches.map(t => t.id));
      const left = touchFrame(event.allTouches.filter(t => !released.has(t.id)));
      const current = session.get();
      if (current && left) {
        current.frame = left;
      } else {
        session.clear();
        if (current?.active) manager.end();
        else manager.fail();
      }
    })
    .onTouchesCancelled((_event, manager) => {
      session.clear();
      manager.fail();
    })
    .onFinalize(session.clear);
}
