import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FS_MAX, fsOf, packPages, textBlockH } from '~/compare/fit';
import { TYPE, usePalette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

type Choice = { label: string; run: () => void; destructive?: boolean; selected?: boolean };
type Menu = { title: string; choices: readonly Choice[] };
type OpenMenu = (title: string, choices: readonly Choice[]) => void;
const MenuContext = createContext<OpenMenu | null>(null);

export function useChoiceMenu(): OpenMenu {
  const open = useContext(MenuContext);
  if (!open) throw new Error('Missing compare menu host');
  return open;
}

export function ChoiceMenuHost({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [visible, setVisible] = useState(false);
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
    <MenuContext.Provider value={(title, choices) => {
      if (choices.length) {
        setMenu({ title, choices });
        setVisible(true);
      }
    }}>
      {children}
      {menu && (
        <Modal visible={visible} transparent animationType="fade" supportedOrientations={['portrait', 'landscape-left', 'landscape-right']} onRequestClose={() => close()} onDismiss={finish}>
          <ChoiceList menu={menu} close={close} />
        </Modal>
      )}
    </MenuContext.Provider>
  );
}

function ChoiceList({ menu, close }: { menu: Menu; close: (action?: () => void) => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const fs = fsOf(fontScale);
  const cardW = Math.min(520, width - inset.left - inset.right - 16);
  const safeH = height - inset.top - inset.bottom - 16;
  const bodyH = Math.max(44, Math.min(safeH, Math.max(232, safeH * 0.65)) - 112);
  const heights = menu.choices.map(({ label }) => Math.max(44, textBlockH(label, cardW - 64, 15, 21, fs) + 12));
  const pages = packPages(heights.map(h => ({ h })), bodyH, 0).pages;
  const current = Math.min(page, pages.length - 1);
  return (
    <View style={[styles.backdrop, { paddingTop: inset.top + 8, paddingBottom: inset.bottom + 8, paddingLeft: inset.left + 8, paddingRight: inset.right + 8 }]}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => close()} />
      <View accessibilityViewIsModal onAccessibilityEscape={() => close()} style={[styles.card, { width: cardW, backgroundColor: c.card, borderColor: c.line }]}>
        <View style={styles.row}>
          <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={FS_MAX} style={[TYPE.card, styles.flex, { color: c.ink }]}>{menu.title}</Text>
          <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={() => close()} style={styles.icon}><Icon name="x" size={20} color={c.muted} /></Press>
        </View>
        {pages[current].map(i => {
          const choice = menu.choices[i];
          return (
            <Press key={choice.label} accessibilityRole="button" accessibilityState={{ selected: choice.selected }} onPress={() => close(choice.run)} style={[styles.choice, { minHeight: heights[i], borderTopColor: c.line }]}>
              <Text maxFontSizeMultiplier={FS_MAX} style={[TYPE.buttonCompact, styles.flex, { color: choice.destructive ? c.danger : c.ink }]}>{choice.label}</Text>
              {choice.selected && <Icon name="check" size={18} color={c.link} />}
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.4)' },
  card: { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 5, borderTopWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1 },
});
