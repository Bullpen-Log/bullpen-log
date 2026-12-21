import { type ComponentRef, type ReactNode, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drawerReveal } from '~/coach/drawer-model';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { ClearGlassFace } from '~/shell/clear-glass';
import { GlassPress } from '~/shell/glass-press';

export type PickerOption<T extends string> = { value: T; label: string; icon?: IconName };
export type PickerAction<T extends string> = PickerOption<T> & { icon: IconName; disabled?: boolean };
export type PickerGroup<T extends string> = { key: string; label: string; options: readonly PickerOption<T>[] };

/**
 * One short anchored popup (Records › 통계): plain rows, one checkmark, dismiss on selection or outside tap. With `groups` the popup opens on
 * the active group and shows its two compact group choices on top — the only nested choice, never a second menu at the same time.
 * `trigger` replaces the default glass button (e.g. the joined 비교 control) while the popup still anchors to it.
 */
export function StatsPicker<T extends string>({ title, label, spokenLabel = label, selected, options, groups, initialGroup, onSelect, trigger, actions, closeLabel, minWidth = 144, c }: {
  title: string;
  label?: string;
  spokenLabel?: string;
  selected: T | null;
  options?: readonly PickerOption<T>[];
  groups?: readonly PickerGroup<T>[];
  initialGroup?: string;
  onSelect: (value: T) => void;
  trigger?: (open: () => void, expanded: boolean) => ReactNode;
  actions?: readonly PickerAction<T>[];
  closeLabel?: string;
  minWidth?: number;
  c: Palette;
}) {
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [group, setGroup] = useState(initialGroup ?? groups?.[0]?.key ?? '');
  const rows = groups ? (groups.find((g) => g.key === group)?.options ?? groups[0].options) : (options ?? []);
  const { width, height, fontScale } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const menuWidth = Math.min(Math.max(minWidth * Math.max(1, Math.min(fontScale, 1.5)), groups ? 196 : 0), width - inset.left - inset.right - 16);
  /* right-anchored triggers (비교) open toward the left edge of the trigger */
  const rightAligned = anchor.x + anchor.w / 2 > width / 2;
  const left = Math.max(inset.left + 8, Math.min(rightAligned ? anchor.x + anchor.w - menuWidth : anchor.x, width - inset.right - menuWidth - 8));
  const below = anchor.y + anchor.h + 4;
  const spaceBelow = height - inset.bottom - below - 8;
  const spaceAbove = anchor.y - 4 - inset.top - 8;
  const rowsHeight = (rows.length + (groups ? 1 : 0)) * Math.max(44, 24 * fontScale + 12) + (actions?.length ? 50 : 0) + 8;
  const flip = spaceBelow < rowsHeight && spaceAbove > spaceBelow;
  const position = flip ? { bottom: height - anchor.y + 4 } : { top: below };
  const [visible, setVisible] = useState(false);
  const closing = useRef(false);
  const pending = useRef<T | null>(null);
  const progress = useSharedValue(0);
  const reduced = useReducedMotion();
  const panel = useAnimatedStyle(() => {
    const { ink, x } = drawerReveal(progress.value, reduced);
    return { opacity: ink, transform: [{ translateY: (flip ? -1 : 1) * x * 0.35 }] };
  });

  // A custom period opens a second native sheet. UIKit must dismiss this modal first.
  const finish = () => {
    const value = pending.current;
    pending.current = null;
    closing.current = false;
    /* VoiceOver returns to the control that opened the menu (the menu is already gone before any change or navigation) */
    /* 초점 돌려주기가 실패해도(웹 · 이미 떨어진 단추) 고른 값은 늘 넘긴다 — 코덱스 검토 11 */
    if (Platform.OS !== 'web') {
      try {
        const node = findNodeHandle(anchorRef.current);
        if (node != null) AccessibilityInfo.setAccessibilityFocus(node);
      } catch {
        /* 초점만 못 돌려준다 */
      }
    }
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
    anchorRef.current?.measureInWindow((x, y, w, h) => {
      if (w <= 0 || h <= 0) return;
      setAnchor({ x, y, w, h });
      if (initialGroup) setGroup(initialGroup);
      progress.set(0);
      setVisible(true);
    });
  };
  const reveal = () => {
    if (!closing.current) progress.set(withTiming(1, { duration: reduced ? 90 : 175, easing: Easing.out(Easing.cubic) }));
  };

  const hasActions = Boolean(actions?.length);
  const optionRows = rows.map(option => {
    const active = selected === option.value;
    return (
      <Press key={option.value} select selected={active} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: active }}
        onPress={() => close(option.value)} style={[s.row, active && { backgroundColor: c.skyTint }]}>
        {option.icon && <Icon name={option.icon} color={active ? c.link : c.muted} size={19} strokeWidth={2} />}
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, s.label, option.icon && s.optionText, { color: active ? c.link : c.ink }]}>{option.label}</Text>
        {active && <Icon name="check" color={c.link} size={18} />}
      </Press>
    );
  });

  return (
    <>
      <View ref={anchorRef} collapsable={false} style={s.trigger}>
        {trigger ? <TriggerSlot render={trigger} open={open} expanded={visible} /> : (
          <GlassPress compact c={c} accessibilityRole="button" accessibilityLabel={`${title} ${spokenLabel ?? ''}`} accessibilityState={{ expanded: visible }} onPress={open} style={s.button}>
            <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, s.label, { color: c.ink }]}>{label}</Text>
            <Icon name={visible ? 'chevron-up' : 'chevron-down'} color={c.muted} size={14} />
          </GlassPress>
        )}
      </View>
      <Modal visible={visible} transparent presentationStyle="overFullScreen" animationType="none"
        onShow={reveal} onDismiss={finish} onRequestClose={() => close()}>
        <View style={s.stage} accessibilityViewIsModal onAccessibilityEscape={() => close()}>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel ?? `${title} 닫기`} style={StyleSheet.absoluteFill} onPress={() => close()} />
          <Animated.View style={[s.panel, panel, position, { left, width: menuWidth, maxHeight: Math.max(44, flip ? spaceAbove : spaceBelow) }]}>
            <ClearGlassFace c={c} radius={15} menu />
            {groups ? (
              <View accessibilityRole="tablist" style={s.groups}>
                {groups.map((g) => {
                  const on = g.key === group;
                  return (
                    <Press key={g.key} select selected={on} accessibilityRole="tab" accessibilityLabel={g.label} accessibilityState={{ selected: on }}
                      onPress={() => setGroup(g.key)} style={[s.group, on && { backgroundColor: c.skyTint }]}>
                      <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: on ? c.link : c.muted }]}>{g.label}</Text>
                    </Press>
                  );
                })}
              </View>
            ) : null}
            <ScrollView bounces={false} style={s.list}
              accessibilityRole={hasActions ? undefined : 'radiogroup'}
              accessibilityLabel={hasActions ? undefined : title}>
              {hasActions ? (
                <View accessibilityRole="radiogroup" accessibilityLabel={title}>{optionRows}</View>
              ) : optionRows}
              {actions?.length ? (
                <View style={[s.actions, { borderTopColor: c.line }]}>
                  {actions.map(({ value, label, icon, disabled }) => (
                    <Press key={value} accessibilityRole="button" accessibilityLabel={label}
                      accessibilityState={{ disabled }} disabled={disabled}
                      onPress={() => close(value)} style={[s.action, { opacity: disabled ? 0.4 : 1 }]}>
                      <Icon name={icon} size={20} color={c.ink} strokeWidth={2} />
                    </Press>
                  ))}
                </View>
              ) : null}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

function TriggerSlot({ render, open, expanded }: { render: (open: () => void, expanded: boolean) => ReactNode; open: () => void; expanded: boolean }) {
  return <>{render(open, expanded)}</>;
}

const s = StyleSheet.create({
  trigger: { maxWidth: '100%', flexShrink: 1 },
  button: { minHeight: 44, maxWidth: '100%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  label: { flexShrink: 1 },
  stage: { flex: 1 },
  panel: { position: 'absolute', padding: 3, borderRadius: 15, borderCurve: 'continuous' },
  groups: { flexDirection: 'row', gap: 4, paddingBottom: 3 },
  group: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  list: { flexGrow: 0 },
  optionText: { flexGrow: 1 },
  actions: { flexDirection: 'row', justifyContent: 'space-around', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 4, paddingTop: 2 },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
