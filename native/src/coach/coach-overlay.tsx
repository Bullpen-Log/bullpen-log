import { type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme, type Palette } from '~/lib/ui';
import { useQuietSurface } from './chat-empty';
import { DrawerBlur } from './drawer-focus';
import { drawerReveal, type OverlayEdge } from './drawer-model';
import { drawerVeilFor } from './surface-model';

/** The drawer and chat actions share one wash, reflected across the same sheet. */
export function CoachOverlay({ c, edge, progress, closing, reduced, onClose, children }: {
  c: Palette;
  edge: OverlayEdge;
  progress: SharedValue<number>;
  closing: boolean;
  reduced: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const quiet = useQuietSurface(c) || !DrawerBlur;
  const veil = drawerVeilFor(quiet);
  const reveal = useDerivedValue(() => drawerReveal(progress.value, reduced, edge));
  const backdrop = useAnimatedProps(() => ({ intensity: reveal.value.backdrop }));
  const foreground = useAnimatedProps(() => ({ intensity: reveal.value.focus }));
  const wash = useAnimatedStyle(() => ({ opacity: progress.value }));
  const ink = useAnimatedStyle(() => ({ opacity: reveal.value.ink, transform: [{ translateX: reveal.value.x }] }));
  const tint = theme === 'light' ? 'light' : 'dark';
  const left = edge === 'left';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={onClose}>
        {veil.blur && DrawerBlur ? (
          <DrawerBlur pointerEvents="none" tint={tint} intensity={0} animatedProps={backdrop} style={StyleSheet.absoluteFill} />
        ) : null}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, wash, quiet && { backgroundColor: c.page }]}>
          {quiet ? null : (
            // Paint through the largest detent, including the handle area. The sheet clips the wash.
            <Svg width="100%" height={height} viewBox="0 0 100 1" preserveAspectRatio="none" accessible={false}>
              <Defs>
                <LinearGradient id="coachWash" x1={left ? '0%' : '100%'} x2={left ? '100%' : '0%'} y1="0%" y2="0%">
                  <Stop offset="0%" stopColor={left ? c.page : c.card} stopOpacity={0.98} />
                  <Stop offset="38%" stopColor={c.page} stopOpacity={left ? 0.82 : 0.94} />
                  <Stop offset="72%" stopColor={c.page} stopOpacity={left ? 0.38 : 0.78} />
                  <Stop offset="100%" stopColor={c.page} stopOpacity={left ? 0.08 : veil.alpha} />
                </LinearGradient>
              </Defs>
              <Rect width={100} height={1} fill="url(#coachWash)" />
            </Svg>
          )}
        </Animated.View>
      </Pressable>
      <Animated.View
        pointerEvents="box-none"
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        style={[StyleSheet.absoluteFill, ink]}
      >
        {children}
      </Animated.View>
      {closing && !reduced && !quiet && DrawerBlur ? (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
          <DrawerBlur tint={tint} intensity={0} animatedProps={foreground} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
    </View>
  );
}
