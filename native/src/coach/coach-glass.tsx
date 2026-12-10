import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { type ComponentRef, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTheme, withAlpha, type Palette } from '~/lib/ui';
import { ClearGlassFace } from '~/shell/clear-glass';
import { Icon, type IconName } from '~/shell/icon';
import { TAB_MOTION } from '~/shell/tab-bar-motion';
import { useQuietSurface } from './chat-empty';

export const GLASS_PAIR_CELL = 48;
export const SMALL_TAB_BAR_CELL = 46;
const SMALL_TAB_BAR_SCALE = SMALL_TAB_BAR_CELL / TAB_MOTION.height;
export const SMALL_TAB_BAR_PADDING = TAB_MOTION.pillPadding * SMALL_TAB_BAR_SCALE;

export function CoachGlassFace({ c, joined = false, radius = 999, tint, soft = false, insetY = 0 }: { c: Palette; joined?: boolean; radius?: number; tint?: string; soft?: boolean; insetY?: number }) {
  const theme = useTheme();
  const quiet = useQuietSurface(c);
  const light = theme === 'light';
  const shape = [st.face, { borderRadius: radius }];
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { top: insetY, bottom: insetY }]}>
      {!soft && !quiet && isLiquidGlassAvailable() ? (
        <GlassView
          glassEffectStyle="regular"
          tintColor={tint ?? withAlpha(joined ? c.page : c.card, light ? 0.18 : 0.36)}
          colorScheme={light ? 'light' : 'dark'}
          style={shape}
        />
      ) : <View style={[shape, { backgroundColor: tint ?? (quiet ? c.card : soft ? withAlpha(c.ink, 0.035) : withAlpha(c.card, 0.88)) }]} />}
      <View style={[shape, {
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: quiet ? c.line : soft ? withAlpha(c.ink, 0.12) : joined ? withAlpha(c.link, 0.25) : withAlpha(c.ink, 0.17),
        borderTopColor: quiet ? c.line : withAlpha(c.ink, soft ? 0.20 : 0.31),
      }]} />
    </View>
  );
}

// Leave room for scaled labels inside a 44 pt touch target.
function compactPairInset(fontScale: number) {
  return Math.max(0, Math.min(8, Math.floor((44 - 21 * fontScale - 6) / 2)));
}

export function CoachGlassPair({ c, children, clear = false, size = 'default' }: { c: Palette; children: ReactNode; clear?: boolean; size?: 'default' | 'compact' | 'small-tab-bar' }) {
  const { fontScale } = useWindowDimensions();
  const matchesTabBar = size === 'small-tab-bar';
  const inset = matchesTabBar ? TAB_MOTION.iconGlassInsetY * SMALL_TAB_BAR_SCALE : size === 'compact' ? compactPairInset(fontScale) : 0;
  return (
    <View style={[st.pair, matchesTabBar && st.tabBarPair]}>
      {clear ? <ClearGlassFace c={c} insetY={inset} /> : <CoachGlassFace c={c} joined insetY={inset} />}
      {children}
    </View>
  );
}

export function CoachGlassButton({ c, icon, label, hint, onPress, pressRef, clear = false, disabled = false, joined = false }: {
  c: Palette;
  icon: IconName;
  label: string;
  hint?: string;
  onPress?: () => void;
  disabled?: boolean;
  joined?: boolean;
  clear?: boolean;
  pressRef?: Ref<ComponentRef<typeof Pressable>>;
}) {
  return (
    <Pressable
      ref={pressRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [st.button, joined && st.cell, { opacity: disabled ? 0.5 : pressed ? 0.68 : 1 }]}
    >
      {!joined && (clear ? <ClearGlassFace c={c} /> : <CoachGlassFace c={c} />)}
      <Icon name={icon} size={20} color={c.ink} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', flexShrink: 0 },
  tabBarPair: { padding: SMALL_TAB_BAR_PADDING },
  cell: { width: GLASS_PAIR_CELL, height: GLASS_PAIR_CELL },
  face: { ...StyleSheet.absoluteFill, borderRadius: 999, borderCurve: 'continuous', overflow: 'hidden' },
});
