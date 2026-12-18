/**
 * 기록 탭 그림 부품 — 트레이닝 탭과 같은 재료: 그라데이션 아이콘(training/part-rows.tsx 의 그림 말씨)과 둥근 우물.
 * 달력 타일 · 기록 상세 · 통계 빈 화면이 같이 쓴다. 묶음 색(SEGMENT_COLOR)도 여기 한 곳.
 */
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, SvgXml } from 'react-native-svg';
import { roundIconMarkup, type RoundIconName } from '@/lib/round-icons';
import { withAlpha, type Palette } from '~/lib/ui';
import { ArmGlyph } from '~/training/part-rows';

export type Tone = readonly [string, string];
export const TONE = {
  sky: ['#e0f2fe', '#38bdf8'],
  white: ['#f8fafc', '#8ea2bb'],
  care: ['#ddd6fe', '#8b5cf6'],
  amber: ['#fde68a', '#f59e0b'],
  green: ['#c9e8c0', '#5ba354'],
} as const satisfies Record<string, Tone>;
/** 막대 · 선 색 — 투구 하늘 · 운동 흰색 · 암케어 보라 */
export const SEGMENT_COLOR = { pitch: '#7dd3fc', workout: '#e8eef7', armcare: '#b9a4f7' } as const;

/* 둥근 아이콘에 없는 그림 — lucide 선(24 칸) */
const LINE: Record<string, string[]> = {
  calendar: ['M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M3 10h18', 'M8 3v4', 'M16 3v4'],
  up: ['M12 19V5', 'M6 11l6-6 6 6'],
  down: ['M12 5v14', 'M6 13l6 6 6-6'],
  rhythm: ['M3 12h4l3-7 4 14 3-7h4'],
  layers: ['M12 3l9 5-9 5-9-5z', 'M3 13l9 5 9-5'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3.5 6h.01', 'M3.5 12h.01', 'M3.5 18h.01'],
  swap: ['M4 8h14l-4-4', 'M20 16H6l4 4'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  moon: ['M20 14.2A8 8 0 1 1 9.8 4a6.4 6.4 0 0 0 10.2 10.2z'],
};
export type GlyphName = RoundIconName | keyof typeof LINE | 'arm';

/** 그라데이션 선 그림 — 위 왼쪽이 밝고 아래 오른쪽이 진하다. 면은 옅게(0.2) */
export function Glyph({ name, size, tone }: { name: GlyphName; size: number; tone: Tone }) {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (name === 'arm') return <ArmGlyph size={size} />;
  const [a, b] = tone;
  if (name in LINE) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={a} /><Stop offset="1" stopColor={b} /></LinearGradient>
        </Defs>
        {LINE[name].map((d) => <Path key={d} d={d} fill="none" stroke={`url(#${id})`} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />)}
      </Svg>
    );
  }
  const body = roundIconMarkup(name as RoundIconName, false, id, 4.4).split('currentColor').join(`url(#${id}g)`).replace('fill="none"', `fill="url(#${id}g)" fill-opacity="0.2"`);
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>${body}</svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}

/** 둥근 우물 안의 그림 — 카드 머리 · 줄 앞 */
export function Well({ name, tone, size = 40, c }: { name: GlyphName; tone: Tone; size?: number; c: Palette }) {
  return (
    <View accessible={false} style={[styles.well, { width: size, height: size, borderRadius: size / 2, backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1.5px ${withAlpha(c.ink, 0.09)}` }]}>
      <Glyph name={name} size={Math.round(size * 0.55)} tone={tone} />
    </View>
  );
}

const styles = StyleSheet.create({
  well: { alignItems: 'center', justifyContent: 'center' },
});
