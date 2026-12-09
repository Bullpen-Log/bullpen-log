import type { BlurView as NativeBlur } from 'expo-blur';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme, type Palette } from '~/lib/ui';
import { useQuietSurface } from './chat-empty';
import { drawerRowFocus } from './drawer-model';

const BlurView: typeof NativeBlur | null = Platform.OS === 'ios' && requireOptionalNativeModule('ExpoBlur')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('expo-blur') as typeof import('expo-blur')).BlurView
  : null;

export const DrawerBlur = BlurView && Animated.createAnimatedComponent(BlurView);

/** Mount when the actual rows arrive. Searching and renaming update the mounted list without replaying the reveal. */
export function DrawerRows({ children, c }: { children: ReactNode; c: Palette }) {
  const quiet = useQuietSurface(c);
  const reduced = useReducedMotion();
  const theme = useTheme();
  const progress = useSharedValue(0);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    progress.set(withTiming(1, { duration: reduced ? 140 : 255, easing: Easing.out(Easing.quad) }, done => {
      if (done) runOnJS(setSettled)(true);
    }));
    return () => cancelAnimation(progress);
  }, [progress, reduced]);
  const ink = useAnimatedStyle(() => ({ opacity: progress.value }));
  const focus = useAnimatedProps(() => ({ intensity: drawerRowFocus(progress.value) }));
  return (
    <Animated.View style={[styles.rows, ink]}>
      {children}
      {!settled && !quiet && !reduced && DrawerBlur && (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
          <DrawerBlur tint={theme === 'light' ? 'light' : 'dark'} intensity={22} animatedProps={focus} style={StyleSheet.absoluteFill} />
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ rows: { flex: 1 } });
