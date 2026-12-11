import { makeMutable } from 'react-native-reanimated';

/**
 * Compact progress of Sinker's main icon-only rail (0 = expanded, 1 = compact after scrolling down).
 * The main TabBar drives it and the Coach disc (coach/dock.tsx) reads the same value on the UI thread,
 * so the moving rail and fixed-size disc share one centerline.
 * Other tab bars never write it.
 */
export const sinkerBarCompact = makeMutable(0);
// Keep the last visible layout during the handoff to the standalone Coach circle.
export const sinkerSystemTabs = makeMutable(false);
