import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { StyleSheet, View } from 'react-native';
import { useQuietSurface } from '~/coach/chat-empty';
import { DrawerBlur } from '~/coach/drawer-focus';
import { useTheme, type Palette } from '~/lib/ui';

/** UIKit samples the live backdrop and supplies its own rim. Menus need stronger diffusion under text. */
export function ClearGlassFace({ c, radius = 999, insetY = 0, menu = false }: {
  c: Palette;
  radius?: number;
  insetY?: number;
  menu?: boolean;
}) {
  const quiet = useQuietSurface(c);
  const scheme = useTheme() === 'light' ? 'light' : 'dark';
  const shape = [StyleSheet.absoluteFill, { top: insetY, bottom: insetY, borderRadius: radius }];
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {!quiet && isGlassEffectAPIAvailable() && isLiquidGlassAvailable() ? (
        <GlassView glassEffectStyle={menu ? 'regular' : 'clear'} colorScheme={scheme} style={shape} />
      ) : !quiet && DrawerBlur ? (
        <DrawerBlur tint={scheme === 'light' ? 'systemThinMaterialLight' : 'systemThinMaterialDark'} intensity={menu ? 85 : 55} style={[shape, styles.clip]} />
      ) : (
        <View style={[shape, styles.solid, { backgroundColor: c.card, borderColor: c.line }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  solid: { borderWidth: StyleSheet.hairlineWidth },
});
