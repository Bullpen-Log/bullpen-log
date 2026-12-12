import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { homeCardLightStrength, PALETTES, RADIUS, type Palette } from '~/lib/design-tokens';

/** The upper-left light and fine inset edge of Home's action blocks. Place behind content. */
export function HomeCardLight({
  c,
  radius = RADIUS.card,
  bottomEdge = true,
  leftEdge = true,
}: {
  c: Palette;
  radius?: number;
  /** 밑 테두리의 어두운 1pt — 끄면 위 · 왼쪽 빛만 */
  bottomEdge?: boolean;
  /** 어두운 테마 왼쪽 테두리의 밝은 1pt — 끄면 위 빛만(트레이닝 · 암케어 카드, 2026-12-12 김민: 왼쪽에 선이 보였다) */
  leftEdge?: boolean;
}) {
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
        ? `inset 0 1px 0 rgba(255,255,255,0.7)${bottomEdge ? ', inset 0 -1px 0 rgba(20,46,77,0.10)' : ''}`
        : `inset 0 1px 0 rgba(180,206,231,0.15)${leftEdge ? ', inset 1px 0 0 rgba(180,206,231,0.08)' : ''}${bottomEdge ? ', inset 0 -1px 0 rgba(0,0,0,0.3)' : ''}` }]} />
    </View>
  );
}
