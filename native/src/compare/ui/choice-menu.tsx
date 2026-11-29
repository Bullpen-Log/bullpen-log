import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeInUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FS_MAX, fsOf, packPages, textBlockH } from '~/compare/fit';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';

type Choice = { label: string; run: () => void; destructive?: boolean; selected?: boolean; icon?: IconName };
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
  const [page, setPage] = useState(0);
  const fs = fsOf(fontScale);
  const top = menu.placement === 'top';
  const hasIcons = menu.choices.some(choice => choice.icon);
  const edge = hasIcons ? SPACE.side : 8;
  const paddingTop = inset.top + (top ? CONTROL.icon + 8 : edge);
  const paddingBottom = inset.bottom + edge;
  const cardW = Math.min(520, width - inset.left - inset.right - edge * 2);
  const safeH = height - paddingTop - paddingBottom;
  const gap = hasIcons ? 12 : 0;
  const headerH = hasIcons ? Math.max(44, Math.ceil(24 * fs)) : 44;
  const heights = menu.choices.map(({ label }) => hasIcons
    ? Math.max(64, textBlockH(label, cardW - 144, TYPE.button.fontSize, TYPE.button.lineHeight, fs) + 20)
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
      <Animated.View entering={top && !reduceMotion ? enterFromTop : undefined} accessibilityViewIsModal onAccessibilityEscape={() => close()} style={[styles.card, hasIcons && styles.sourceSheet, { width: cardW, backgroundColor: c.card, borderColor: c.line }]}>
        <View style={[styles.row, { minHeight: headerH }]}>
          <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={FS_MAX} style={[hasIcons ? TYPE.section : TYPE.card, styles.flex, { color: c.ink }]}>{menu.title}</Text>
          <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={() => close()} style={styles.icon}><Icon name="x" size={20} color={c.muted} /></Press>
        </View>
        {pages[current].map(i => {
          const choice = menu.choices[i];
          return (
            <Press key={choice.label} accessibilityRole="button" accessibilityLabel={choice.label} accessibilityState={{ selected: choice.selected }} onPress={() => close(choice.run)} style={[
              styles.choice,
              hasIcons ? [styles.sourceChoice, { backgroundColor: c.chip, borderColor: c.line }] : { borderTopColor: c.line },
              { minHeight: heights[i] },
            ]}>
              {choice.icon && (
                <View style={[styles.badge, { backgroundColor: c.skyTint }]}>
                  <Icon name={choice.icon} size={22} color={c.link} />
                </View>
              )}
              <Text maxFontSizeMultiplier={FS_MAX} style={[hasIcons ? TYPE.button : TYPE.buttonCompact, styles.flex, { color: choice.destructive ? c.danger : c.ink }]}>{choice.label}</Text>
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
  card: { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4, borderWidth: StyleSheet.hairlineWidth },
  sourceSheet: { borderRadius: RADIUS.sheet, paddingHorizontal: SPACE.side, paddingVertical: 12, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 5, borderTopWidth: StyleSheet.hairlineWidth },
  sourceChoice: { gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth },
  badge: { width: 40, height: 40, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
