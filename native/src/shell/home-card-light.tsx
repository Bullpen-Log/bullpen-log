import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { homeCardLightStrength, PALETTES, RADIUS, type Palette } from '~/lib/design-tokens';

/** The upper-left light and fine inset edge of Home's action blocks. Place behind content. */
export function HomeCardLight({ c, radius = RADIUS.card }: { c: Palette; radius?: number }) {
  const id = useId().replace(/:/g, '');
  const light = c.page === PALETTES.light.page;
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2="78%" y2="100%">
            <Stop offset="0" stopColor={c.link} stopOpacity={homeCardLightStrength(c)} />
            <Stop offset="0.5" stopColor={c.link} stopOpacity={0.04} />
            <Stop offset="1" stopColor={c.link} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: light
        ? 'inset 0 1px 0 rgba(255,255,255,0.7), inset 0 -1px 0 rgba(20,46,77,0.10)'
        : 'inset 0 1px 0 rgba(180,206,231,0.15), inset 1px 0 0 rgba(180,206,231,0.08), inset 0 -1px 0 rgba(0,0,0,0.3)' }]} />
    </View>
  );
}
