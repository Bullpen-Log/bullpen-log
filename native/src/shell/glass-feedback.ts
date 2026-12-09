import { withSequence, withSpring, withTiming } from 'react-native-reanimated';

/** Start at the current presentation scale, including when a second tap interrupts the first. */
export function glassTapPulse() {
  'worklet';
  return withSequence(
    withTiming(0.94, { duration: 82 }),
    withSpring(1, { stiffness: 265, damping: 17, mass: 0.86 })
  );
}
