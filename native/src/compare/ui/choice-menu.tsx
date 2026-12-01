import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeInUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FS_MAX, fsOf, packPages, textBlockH } from '~/compare/fit';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';

type ChoiceDetails = { label: string; description?: string; destructive?: boolean; selected?: boolean; icon?: IconName };
export type Choice = ChoiceDetails & ({ run: () => void; children?: never } | { children: readonly Choice[]; run?: never });
type Placement = 'top' | 'bottom';
type Menu = { title: string; choices: readonly Choice[]; placement: Placement };
type OpenMenu = (title: string, choices: readonly Choice[], placement?: Placement) => void;
const MenuContext = createContext<OpenMenu | null>(null);
const enterFromTop = FadeInUp.duration(180)
  .easing(Easing.out(Easing.cubic))
  .withInitialValues({ opacity: 0, transform: [{ translateY: -12 }] });

export function useChoiceMenu(): OpenMenu {
  const open = useContext(MenuContext);
  if (!open) throw new Error('Missing compare menu host');
  return open;
}

export function ChoiceMenuHost({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [visible, setVisible] = useState(false);
  const reduceMotion = useReducedMotion();
  const pending = useRef<(() => void) | undefined>(undefined);
  const finish = () => {
    const action = pending.current;
    pending.current = undefined;
    setMenu(null);
    action?.();
  };
  const close = (action?: () => void) => {
    pending.current = action;
    setVisible(false);
    // iOS must dismiss this sheet before an action presents another native picker or editor.
    if (Platform.OS !== 'ios') finish();
  };
  return (
    <MenuContext.Provider value={(title, choices, placement = 'bottom') => {
      if (choices.length) {
        setMenu({ title, choices, placement });
        setVisible(true);
      }
    }}>
      {children}
      {menu && (
        <Modal visible={visible} transparent animationType={menu.placement === 'top' && reduceMotion ? 'none' : 'fade'} supportedOrientations={['portrait', 'landscape-left', 'landscape-right']} onRequestClose={() => close()} onDismiss={finish}>
          <ChoiceList menu={menu} close={close} reduceMotion={reduceMotion} />
        </Modal>
      )}
    </MenuContext.Provider>
  );
}

function ChoiceList({ menu, close, reduceMotion }: { menu: Menu; close: (action?: () => void) => void; reduceMotion: boolean }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const [group, setGroup] = useState<Choice | null>(null);
  const [page, setPage] = useState(0);
  const choices = group?.children ?? menu.choices;
  const title = group?.label ?? menu.title;
  const previous = () => { setGroup(null); setPage(0); };
  const fs = fsOf(fontScale);
  const top = menu.placement === 'top';
  const hasIcons = choices.some(choice => choice.icon);
  const edge = hasIcons ? SPACE.side : 8;
  // In short landscape windows, use the space beside the trigger for readable settings.
  const paddingTop = inset.top + (top && height >= 400 ? CONTROL.icon + 8 : edge);
  const paddingBottom = inset.bottom + edge;
  const cardW = Math.min(520, width - inset.left - inset.right - edge * 2);
  const safeH = height - paddingTop - paddingBottom;
  const gap = hasIcons ? 12 : 0;
  const headerH = hasIcons ? Math.max(44, Math.ceil(24 * fs)) : 44;
  const heights = choices.map(({ label, description }) => hasIcons
    ? Math.max(64, textBlockH(label, cardW - 144, TYPE.button.fontSize, TYPE.button.lineHeight, fs) + (description ? 4 + textBlockH(description, cardW - 144, TYPE.sub.fontSize, TYPE.sub.lineHeight, fs) : 0) + 20)
    : Math.max(44, textBlockH(label, cardW - 64, 15, 21, fs) + 12));
  const blocks = heights.map(h => ({ h }));
  const available = safeH - headerH - 24 - gap;
  const fitsOnOnePage = heights.reduce((sum, h) => sum + h, 0) + gap * (heights.length - 1) <= available;
  const bodyH = hasIcons
    ? Math.max(44, available - (fitsOnOnePage ? 0 : 44 + gap))
    : Math.max(44, Math.min(safeH, Math.max(232, safeH * 0.65)) - 112);
  const pages = packPages(blocks, bodyH, gap).pages;
  const current = Math.min(page, pages.length - 1);
  return (
    <View style={[styles.backdrop, top && styles.topBackdrop, { paddingTop, paddingBottom, paddingLeft: inset.left + edge, paddingRight: inset.right + edge }]}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => close()} />
      <Animated.View entering={top && !reduceMotion ? enterFromTop : undefined} accessibilityViewIsModal onAccessibilityEscape={group ? previous : () => close()} style={[styles.card, hasIcons && styles.sourceSheet, { width: cardW, backgroundColor: c.card, borderColor: c.line }]}>
        <View style={[styles.row, { minHeight: headerH }]}>
          {group && <Press accessibilityRole="button" accessibilityLabel="설정 목록으로" onPress={previous} style={styles.icon}><Icon name="chevron-left" size={20} color={c.link} /></Press>}
          <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={FS_MAX} style={[hasIcons ? TYPE.section : TYPE.card, styles.flex, { color: c.ink }]}>{title}</Text>
          <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={() => close()} style={styles.icon}><Icon name="x" size={20} color={c.muted} /></Press>
        </View>
        {pages[current].map(i => {
          const choice = choices[i];
          return (
            <Press key={choice.label} accessibilityRole="button" accessibilityLabel={choice.label} accessibilityHint={choice.description} accessibilityState={{ selected: choice.selected }} onPress={() => { if (choice.children) { setGroup(choice); setPage(0); } else close(choice.run); }} style={[
              styles.choice,
              hasIcons ? [styles.sourceChoice, { backgroundColor: c.chip, borderColor: c.line }] : { borderTopColor: c.line },
              { minHeight: heights[i] },
            ]}>
              {choice.icon && (
                <View style={[styles.badge, { backgroundColor: c.skyTint }]}>
                  <Icon name={choice.icon} size={22} color={c.link} />
                </View>
              )}
              <View style={styles.flex}>
                <Text maxFontSizeMultiplier={FS_MAX} style={[hasIcons ? TYPE.button : TYPE.buttonCompact, { color: choice.destructive ? c.danger : c.ink }]}>{choice.label}</Text>
                {choice.description && <Text maxFontSizeMultiplier={FS_MAX} style={[TYPE.sub, { marginTop: 3, color: c.muted }]}>{choice.description}</Text>}
              </View>
              {choice.selected ? <Icon name="check" size={18} color={c.link} /> : hasIcons ? <Icon name="chevron-right" size={18} color={c.muted} /> : null}
            </Press>
          );
        })}
        {pages.length > 1 && (
          <View style={styles.row}>
            <Press accessibilityRole="button" accessibilityLabel="이전 쪽" disabled={current === 0} onPress={() => setPage(current - 1)} style={styles.icon}><Icon name="chevron-left" size={20} color={current === 0 ? c.lineStrong : c.link} /></Press>
            <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={FS_MAX} style={[TYPE.sub, { color: c.muted }]}>{current + 1} / {pages.length}</Text>
            <Press accessibilityRole="button" accessibilityLabel="다음 쪽" disabled={current === pages.length - 1} onPress={() => setPage(current + 1)} style={styles.icon}><Icon name="chevron-right" size={20} color={current === pages.length - 1 ? c.lineStrong : c.link} /></Press>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.4)' },
  topBackdrop: { justifyContent: 'flex-start', alignItems: 'flex-end' },
  card: { borderRadius: RADIUS.card, paddingHorizontal: 12, paddingVertical: 4, borderWidth: StyleSheet.hairlineWidth },
  sourceSheet: { borderRadius: RADIUS.sheet, paddingHorizontal: SPACE.side, paddingVertical: 12, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 5, borderTopWidth: StyleSheet.hairlineWidth },
  sourceChoice: { gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth },
  badge: { width: 40, height: 40, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
