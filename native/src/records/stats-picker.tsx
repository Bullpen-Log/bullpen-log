import { useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { DRAWER_MOTION, drawerReveal } from '~/coach/drawer-model';
import { DrawerBlur } from '~/coach/drawer-focus';
import { CoachGlassButton, CoachGlassFace } from '~/coach/coach-glass';
import { useQuietSurface } from '~/coach/chat-empty';
import { RADIUS, TYPE, useTheme, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

export function StatsPicker<T extends string>({ title, label, spokenLabel = label, selected, options, onSelect, c }: {
  title: string;
  label: string;
  spokenLabel?: string;
  selected: T;
  options: readonly { value: T; label: string }[];
  onSelect: (value: T) => void;
  c: Palette;
}) {
  const [visible, setVisible] = useState(false);
  const closing = useRef(false);
  const pending = useRef<T | null>(null);
  const progress = useSharedValue(0);
  const reduced = useReducedMotion();
  const quiet = useQuietSurface(c);
  const theme = useTheme();
  const fade = useAnimatedStyle(() => ({ opacity: progress.value }));
  const blur = useAnimatedProps(() => ({ intensity: drawerReveal(progress.value, reduced).backdrop }));
  const panel = useAnimatedStyle(() => {
    const { ink, x } = drawerReveal(progress.value, reduced);
    return { opacity: ink, transform: [{ translateX: x }] };
  });

  // A custom period opens a second native sheet. UIKit must dismiss this modal first.
  const finish = () => {
    const value = pending.current;
    pending.current = null;
    closing.current = false;
    if (value !== null) onSelect(value);
  };
  const hide = () => {
    setVisible(false);
    if (Platform.OS !== 'ios') finish();
  };
  const close = (value: T | null = null) => {
    if (closing.current) return;
    closing.current = true;
    pending.current = value;
    progress.set(withTiming(0, { duration: reduced ? DRAWER_MOTION.fadeMs : DRAWER_MOTION.listOutMs, easing: Easing.inOut(Easing.quad) }, done => {
      if (done) runOnJS(hide)();
    }));
  };
  const open = () => {
    if (closing.current) return;
    progress.set(0);
    setVisible(true);
  };
  const reveal = () => {
    if (!closing.current) progress.set(withTiming(1, { duration: reduced ? DRAWER_MOTION.fadeMs : DRAWER_MOTION.listInMs, easing: Easing.out(Easing.cubic) }));
  };

  return (
    <>
      <Press accessibilityRole="button" accessibilityLabel={`${title} ${spokenLabel}`} accessibilityState={{ expanded: visible }} onPress={open} style={s.button}>
        <CoachGlassFace c={c} />
        <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, s.label, { color: c.ink }]}>{label}</Text>
        <Icon name={visible ? 'chevron-up' : 'chevron-down'} color={c.muted} size={14} />
      </Press>
      <Modal visible={visible} transparent presentationStyle="overFullScreen" animationType="none"
        onShow={reveal} onDismiss={finish} onRequestClose={() => close()}>
        <View style={s.stage} accessibilityViewIsModal onAccessibilityEscape={() => close()}>
          <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={() => close()}>
            {!quiet && DrawerBlur && <DrawerBlur pointerEvents="none" tint={theme === 'light' ? 'light' : 'dark'} intensity={0} animatedProps={blur} style={StyleSheet.absoluteFill} />}
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade, { backgroundColor: withAlpha(c.page, quiet || !DrawerBlur ? 0.76 : 0.30) }]} />
          </Pressable>
          <Animated.View style={[s.panel, panel, { backgroundColor: quiet ? c.card : withAlpha(c.card, 0.87), borderColor: quiet ? c.line : withAlpha(c.link, 0.36), borderTopColor: quiet ? c.line : withAlpha(c.ink, 0.38) }]}>
            {!quiet && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%" accessible={false}>
                <Defs><LinearGradient id="statsGlass" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={c.link} stopOpacity={0.14} />
                  <Stop offset="72%" stopColor={c.card} stopOpacity={0.02} />
                </LinearGradient></Defs>
                <Rect width="100%" height="100%" fill="url(#statsGlass)" />
              </Svg>
            </View>}
            <View style={s.header}>
              <Text accessibilityRole="header" style={[TYPE.card, s.label, { color: c.ink }]}>{title}</Text>
              <CoachGlassButton c={c} icon="x" label={`${title} 닫기`} onPress={() => close()} />
            </View>
            <ScrollView bounces={false} accessibilityRole="radiogroup" accessibilityLabel={title} style={s.list}>
              {options.map(option => {
                const active = selected === option.value;
                return (
                  <Press key={option.value} select selected={active} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: active }}
                    onPress={() => close(option.value)} style={[s.row, active && { backgroundColor: c.skyTint }]}>
                    <Text style={[TYPE.body, s.label, { color: active ? c.link : c.ink }]}>{option.label}</Text>
                    {active && <Icon name="check" color={c.link} size={18} />}
                  </Press>
                );
              })}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  button: { minHeight: 44, maxWidth: '100%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  label: { flexShrink: 1 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  panel: { width: '100%', maxWidth: 320, maxHeight: '88%', padding: 12, borderRadius: RADIUS.card, borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 10, marginBottom: 6 },
  list: { flexGrow: 0 },
  row: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
