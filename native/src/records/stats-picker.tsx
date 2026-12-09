import { type ComponentRef, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drawerReveal } from '~/coach/drawer-model';
import { DrawerBlur } from '~/coach/drawer-focus';
import { CoachGlassFace } from '~/coach/coach-glass';
import { useQuietSurface } from '~/coach/chat-empty';
import { TYPE, useTheme, withAlpha, type Palette } from '~/lib/ui';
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
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState({ x: 0, y: 0, h: 0 });
  const { width, height, fontScale } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const menuWidth = Math.min(144 * Math.max(1, Math.min(fontScale, 1.5)), width - inset.left - inset.right - 16);
  const left = Math.max(inset.left + 8, Math.min(anchor.x, width - inset.right - menuWidth - 8));
  const below = anchor.y + anchor.h + 4;
  const spaceBelow = height - inset.bottom - below - 8;
  const spaceAbove = anchor.y - 4 - inset.top - 8;
  const flip = spaceBelow < options.length * Math.max(44, 24 * fontScale + 12) + 8 && spaceAbove > spaceBelow;
  const position = flip ? { bottom: height - anchor.y + 4 } : { top: below };
  const [visible, setVisible] = useState(false);
  const closing = useRef(false);
  const pending = useRef<T | null>(null);
  const progress = useSharedValue(0);
  const reduced = useReducedMotion();
  const quiet = useQuietSurface(c);
  const theme = useTheme();
  const panel = useAnimatedStyle(() => {
    const { ink, x } = drawerReveal(progress.value, reduced);
    return { opacity: ink, transform: [{ translateY: (flip ? -1 : 1) * x * 0.35 }] };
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
    progress.set(withTiming(0, { duration: reduced ? 90 : 125, easing: Easing.inOut(Easing.quad) }, done => {
      if (done) runOnJS(hide)();
    }));
  };
  const open = () => {
    if (closing.current) return;
    trigger.current?.measureInWindow((x, y, w, h) => {
      if (w <= 0 || h <= 0) return;
      setAnchor({ x, y, h });
      progress.set(0);
      setVisible(true);
    });
  };
  const reveal = () => {
    if (!closing.current) progress.set(withTiming(1, { duration: reduced ? 90 : 175, easing: Easing.out(Easing.cubic) }));
  };

  return (
    <>
      <View ref={trigger} collapsable={false} style={s.trigger}>
        <Press accessibilityRole="button" accessibilityLabel={`${title} ${spokenLabel}`} accessibilityState={{ expanded: visible }} onPress={open} style={s.button}>
          <CoachGlassFace c={c} />
          <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, s.label, { color: c.ink }]}>{label}</Text>
          <Icon name={visible ? 'chevron-up' : 'chevron-down'} color={c.muted} size={14} />
        </Press>
      </View>
      <Modal visible={visible} transparent presentationStyle="overFullScreen" animationType="none"
        onShow={reveal} onDismiss={finish} onRequestClose={() => close()}>
        <View style={s.stage} accessibilityViewIsModal onAccessibilityEscape={() => close()}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${title} 닫기`} style={StyleSheet.absoluteFill} onPress={() => close()} />
          <Animated.View style={[s.panel, panel, position, { left, width: menuWidth, maxHeight: Math.max(44, flip ? spaceAbove : spaceBelow),
            backgroundColor: quiet || !DrawerBlur ? c.card : withAlpha(c.card, 0.78), borderColor: quiet ? c.line : withAlpha(c.link, 0.30),
            borderTopColor: quiet ? c.line : withAlpha(c.ink, 0.32) }]}>
            {!quiet && DrawerBlur && <DrawerBlur pointerEvents="none" tint={theme === 'light' ? 'light' : 'dark'} intensity={24} style={StyleSheet.absoluteFill} />}
            {!quiet && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%" accessible={false}>
                <Defs><LinearGradient id="statsGlass" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={c.link} stopOpacity={0.14} />
                  <Stop offset="72%" stopColor={c.card} stopOpacity={0.02} />
                </LinearGradient></Defs>
                <Rect width="100%" height="100%" fill="url(#statsGlass)" />
              </Svg>
            </View>}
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
  trigger: { maxWidth: '100%', flexShrink: 1 },
  button: { minHeight: 44, maxWidth: '100%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  label: { flexShrink: 1 },
  stage: { flex: 1 },
  panel: { position: 'absolute', padding: 3, borderRadius: 15, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  list: { flexGrow: 0 },
  row: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
