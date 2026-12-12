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
