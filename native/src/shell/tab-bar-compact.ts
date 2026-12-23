import { useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';

/**
 * Compact progress of Sinker's main icon-only rail (0 = expanded, 1 = compact after scrolling down).
 * The main TabBar drives it and the Coach disc (coach/dock.tsx) reads the same value on the UI thread,
 * so the moving rail and fixed-size disc share one centerline.
 * Other tab bars never write it.
 */
export const sinkerBarCompact = makeMutable(0);

// The single root Coach dock drives folding. UIKit keeps its own glass and glyphs throughout.
export const sinkerDockProgress = makeMutable(0);
export const sinkerTabLift = makeMutable(0);
/** 0 = the Coach S rests beside the rail, 1 = it sits in the Lesson question field (coach/dock-lesson.ts). Time-linear. */
export const sinkerLessonDock = makeMutable(0);
/** Points the keyboard pushes the Lesson field up. The field and the S read the same value in the same frame. */
export const sinkerLessonLift = makeMutable(0);
/**
 * The height the travelling S stands on, or null while it sits with the field and reads sinkerLessonLift.
 * The field captures it before it dismisses the keyboard, then the Coach dock owns it (coach/dock-lesson.ts lessonHeldLift).
 */
export const sinkerLessonHeld = makeMutable<number | null>(null);

// Keep the last visible layout while the shell is covered by a detail screen.
let systemTabs = false;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setSystemTabs(next: boolean) {
  if (systemTabs === next) return;
  systemTabs = next;
  listeners.forEach(listener => listener());
}
export function useSystemTabs() {
  return useSyncExternalStore(subscribe, () => systemTabs, () => false);
}
