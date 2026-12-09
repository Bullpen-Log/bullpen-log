import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme, withAlpha, type Palette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { useQuietSurface } from './chat-empty';

export function CoachGlassFace({ c }: { c: Palette }) {
  const theme = useTheme();
  const quiet = useQuietSurface(c);
  const light = theme === 'light';
  return (
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      {!quiet && isLiquidGlassAvailable() ? (
        <GlassView
          glassEffectStyle="regular"
          tintColor={withAlpha(c.card, light ? 0.18 : 0.36)}
          colorScheme={light ? 'light' : 'dark'}
          style={st.face}
        />
      ) : <View style={[st.face, { backgroundColor: quiet ? c.card : withAlpha(c.card, 0.88) }]} />}
      <View style={[st.face, {
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: quiet ? c.line : withAlpha(c.ink, 0.17),
        borderTopColor: quiet ? c.line : withAlpha(c.ink, 0.31),
      }]} />
    </View>
  );
}

export function CoachGlassButton({ c, icon, label, hint, onPress, pressRef, disabled = false }: {
  c: Palette;
  icon: IconName;
  label: string;
  hint?: string;
  onPress?: () => void;
  disabled?: boolean;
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
      style={({ pressed }) => [st.button, { opacity: disabled ? 0.5 : pressed ? 0.68 : 1 }]}
    >
      <CoachGlassFace c={c} />
      <Icon name={icon} size={20} color={c.ink} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  face: { ...StyleSheet.absoluteFill, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden' },
});
