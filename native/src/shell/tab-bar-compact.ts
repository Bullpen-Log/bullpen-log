import { makeMutable } from 'react-native-reanimated';

/**
 * Compact progress of Sinker's main icon-only rail (0 = expanded, 1 = compact after scrolling down).
 * The main TabBar drives it and the Coach disc (coach/dock.tsx) reads the same value on the UI thread,
 * so both controls shrink in the same frame around one centerline (SINKER-TAB-GLASS r1).
 * Other tab bars never write it.
 */
export const sinkerBarCompact = makeMutable(0);
