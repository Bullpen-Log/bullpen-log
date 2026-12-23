import { Stack, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, type ReactElement } from 'react';
import { BackHandler, useWindowDimensions } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

/** One route can contain several steps. Only the first may pop the native stack. */
export function StepBack({
  step, onBack, disabled = false, children,
}: {
  step: number;
  onBack: () => void;
  disabled?: boolean;
  children: ReactElement;
}) {
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const local = step > 0;
  const currentBack = useRef(onBack);
  useLayoutEffect(() => { currentBack.current = onBack; }, [onBack]);
  const started = useSharedValue<number | null>(null);

  // A button, an async step change or a sheet can invalidate a drag before release.
  useLayoutEffect(() => {
    started.set(null);
  }, [step, disabled, started]);

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (disabled) return true;
      if (!local) return false;
      currentBack.current();
      return true;
    });
    return () => {
      started.set(null);
      sub.remove();
    };
  }, [disabled, local, started]));

  const edge = Gesture.Pan()
    .runOnJS(true)
    .enabled(local && !disabled)
    .hitSlop({ left: 0, width: 24 })
    .maxPointers(1)
    .activeOffsetX(10)
    .failOffsetY([-12, 12])
    .onBegin(() => { started.set(step); })
    .onFinalize((e, success) => {
      const origin = started.get();
      started.set(null);
      if (!success || origin !== step || !local || disabled || !navigation.isFocused()) return;
      if (e.translationX > width / 3 || (e.translationX > 24 && e.velocityX > 750)) onBack();
    });

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !local && !disabled }} />
      <GestureDetector gesture={edge}>{children}</GestureDetector>
    </>
  );
}
