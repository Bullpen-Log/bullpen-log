import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * 색 단추 채움 — 위아래 색 · 윗부분 유리 반사 · 위가 밝은 1px 빛 테두리.
 * 같은 색 그림자(빛 번짐)는 쓰지 않고 GLASS_SHADOW(검은 그림자)와 함께 쓴다(2026-12-11 김민 'B 글래스 테두리').
 */
/*
 * 트레이닝 쪽 단추 색 — 운동 · 암케어 · 메커니즘 단추와 고른 칸이 같이 쓴다(2026-12-12 김민: 트레이닝만 채도가 높아 보였다).
 * 예전 옅은 하늘(#63aff0 → #3f8cd8, 12-07 '파랑이 너무 진하다')보다 채도를 25% · 밝기를 10% 낮춘 차분한 하늘. 다른 탭 단추(#0070c9)보다는 밝다.
 */
export const SKY = { top: '#5b93c9', bottom: '#3f7ab3', mid: '#4a84bd' };
export const GLASS_SHADOW = '0 0 0 0.5px rgba(0,0,0,0.6), 0 1px 1px rgba(0,0,0,0.5), 0 16px 26px -16px rgba(0,0,0,1)';
export const GLASS_TEXT = { textShadowColor: 'rgba(0,0,0,0.2)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0 } as const;

export function GlassFill({ top, bottom, radius }: { top: string; bottom: string; radius: number }) {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={top} />
            <Stop offset="1" stopColor={bottom} />
          </LinearGradient>
          <LinearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.2} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0.04} />
          </LinearGradient>
          <LinearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.55} />
            <Stop offset="0.45" stopColor="#ffffff" stopOpacity={0.12} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0.04} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id}f)`} />
        {/* 윗부분 반사 — 아래 모서리도 둥글어 렌즈처럼 끝난다 */}
        <Rect width="100%" height="50%" rx={radius} fill={`url(#${id}b)`} />
        {/* 테두리 — 2px 선을 가장자리에 그려 안쪽 1px 만 보인다(바깥은 overflow 가 자름) */}
        <Rect width="100%" height="100%" rx={radius} fill="none" stroke={`url(#${id}r)`} strokeWidth={2} />
      </Svg>
    </View>
  );
}
