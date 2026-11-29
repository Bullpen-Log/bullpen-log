import { Gesture } from 'react-native-gesture-handler';
import { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

const TRIGGER_OFFSET = 48;
const HOLD_OFFSET = 44;

/** Short lists have no native scroll range, so only the refresh pull moves the content. */
export function useRecordsPull(enabled: boolean, onRefresh: () => Promise<void>) {
  const offset = useSharedValue(0);
  const locked = useSharedValue(false);
  const reduce = useReducedMotion();
  const settle = { duration: reduce ? 0 : 190, easing: Easing.out(Easing.cubic) };
  const refresh = async () => {
    try {
      await onRefresh();
    } finally {
      offset.set(withTiming(0, settle));
      locked.set(false);
    }
  };

  const gesture = Gesture.Pan()
    .enabled(enabled)
    .activeOffsetY(12)
    .failOffsetY(-12)
    .failOffsetX([-16, 16])
    .onUpdate(({ translationY }) => {
      if (!locked.get()) offset.set(Math.min(86, Math.max(0, translationY) * 0.55));
    })
    .onEnd((_event, success) => {
      if (!success || locked.get() || offset.get() < TRIGGER_OFFSET) return;
      locked.set(true);
      offset.set(withTiming(HOLD_OFFSET, settle));
      runOnJS(refresh)();
    })
    .onFinalize(() => {
      if (!locked.get()) offset.set(withTiming(0, settle));
    });

  const body = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  const indicator = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, (offset.get() - 18) / 25)),
  }));
  return { gesture, body, indicator };
}
