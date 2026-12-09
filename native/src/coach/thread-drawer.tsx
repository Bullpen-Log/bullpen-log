import { type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme, type Palette } from '~/lib/ui';
import { useQuietSurface } from './chat-empty';
import { drawerReveal } from './drawer-model';
import { DrawerBlur } from './drawer-focus';
import { drawerVeilFor } from './surface-model';
import { CoachThreadList, type ThreadListDone } from './thread-list';

/** One continuous wash across the coach sheet. Only the controls occupy the list's hit area. */
export function ThreadDrawer({
  c,
  owner,
  progress,
  closing,
  width,
  reduceMotion,
  onCancel,
  onDone,
  onSettings,
  bottomInset,
  onRename,
  titleRef,
}: {
  c: Palette;
  owner: string;
  progress: SharedValue<number>;
  closing: boolean;
  width: number;
  reduceMotion: boolean;
  onCancel: () => void;
  onDone: (why: ThreadListDone) => void;
  onSettings: () => void;
  bottomInset: number;
  onRename: (id: string, title: string) => void;
  titleRef: Ref<ComponentRef<typeof View>>;
}) {
  const theme = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const quiet = useQuietSurface(c) || !DrawerBlur;
  const veil = drawerVeilFor(quiet);
  const reveal = useDerivedValue(() => drawerReveal(progress.value, reduceMotion));
  const backgroundBlur = useAnimatedProps(() => ({ intensity: reveal.value.backdrop }));
  const foregroundBlur = useAnimatedProps(() => ({ intensity: reveal.value.focus }));
  const wash = useAnimatedStyle(() => ({ opacity: progress.value }));
  const ink = useAnimatedStyle(() => ({
    opacity: reveal.value.ink,
    transform: [{ translateX: reveal.value.x }],
  }));
  const tint = theme === 'light' ? 'light' : 'dark';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={onCancel}>
        {!veil.blur || !DrawerBlur ? <View style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]} /> : <>
          <DrawerBlur tint={tint} intensity={0} animatedProps={backgroundBlur} style={StyleSheet.absoluteFill} />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, wash]}>
            {/* The sheet animates its height on the UI thread. Paint the horizontal wash
                to the window height so the first compact opening cannot leave a seam. */}
            <Svg width="100%" height={windowHeight} viewBox="0 0 100 1" preserveAspectRatio="none" accessible={false}>
              <Defs>
                <LinearGradient id="listWash" x1="0%" x2="100%" y1="0%" y2="0%">
                  <Stop offset="0%" stopColor={c.card} stopOpacity={0.98} />
                  <Stop offset="38%" stopColor={c.page} stopOpacity={0.94} />
                  <Stop offset="72%" stopColor={c.page} stopOpacity={0.78} />
                  <Stop offset="100%" stopColor={c.page} stopOpacity={veil.alpha} />
                </LinearGradient>
              </Defs>
              <Rect width={100} height={1} fill="url(#listWash)" />
            </Svg>
          </Animated.View>
        </>}
      </Pressable>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={onCancel}
        accessibilityActions={[{ name: 'escape', label: '목록 닫기' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'escape') onCancel();
        }}
        style={[st.content, { width }, ink]}
      >
        <CoachThreadList c={c} owner={owner} variant="drawer" onDone={onDone} onClose={onCancel} onSettings={onSettings} bottomInset={bottomInset} onRename={onRename} titleRef={titleRef} />
      </Animated.View>
      {closing && !reduceMotion && !quiet && DrawerBlur && (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
          <DrawerBlur tint={tint} intensity={0} animatedProps={foregroundBlur} style={StyleSheet.absoluteFill} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  content: { position: 'absolute', left: 0, top: 0, bottom: 0 },
});
