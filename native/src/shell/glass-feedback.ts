import { ReduceMotion, withSequence, withSpring, withTiming } from 'react-native-reanimated';

// These animations are gated by the live motion preference at the call site.
// Don't let Reanimated's cached launch preference suppress them after motion is re-enabled.
export const enabledMotion = { reduceMotion: ReduceMotion.Never } as const;

/** Start at the current presentation scale, including when a second tap interrupts the first. */
export function glassTapPulse() {
  'worklet';
  return withSequence(
    ReduceMotion.Never,
    withTiming(0.94, { ...enabledMotion, duration: 82 }),
    withSpring(1, { ...enabledMotion, stiffness: 265, damping: 17, mass: 0.86 })
  );
}
