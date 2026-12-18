/**
 * 기록 › 통계(시안 18) 그리기 부품 — 트레이닝 탭과 같은 재료: 그라데이션 아이콘 링(training/part-rows.tsx 의 그림 말씨),
 * 부드러운 곡선 + 옅은 면 + 마지막 점 빛, 도넛, 칸 링. 숫자는 세 자리(카드 큰 숫자 · 주인공 칸 · 줄 오른쪽)에만 둔다.
 */
import { useId, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, SvgXml, Text as SvgText } from 'react-native-svg';
import { roundIconMarkup, type RoundIconName } from '@/lib/round-icons';
import { RADIUS, TYPE, withAlpha, type Palette } from '~/lib/ui';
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

/** 카드 머리 — 아이콘 우물 · 제목 · 오른쪽 조작 */
export function CardHead({ icon, tone, title, right, c }: { icon: GlyphName; tone: Tone; title: string; right?: ReactNode; c: Palette }) {
  return (
    <View style={styles.head}>
      <Well name={icon} tone={tone} c={c} />
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[styles.headTitle, { color: c.ink }]}>{title}</Text>
      {right}
    </View>
  );
}

export function Card({ children, c, pad = true, style }: { children: ReactNode; c: Palette; pad?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, pad && styles.pad, { backgroundColor: c.card, boxShadow: c.float }, style]}>{children}</View>;
}

/** 큰 숫자 + 회색 단위 — 카드 첫 숫자(36) */
export function BigNumber({ value, unit, c, size = 36 }: { value: string; unit?: string; c: Palette; size?: number }) {
  return (
    <Text maxFontSizeMultiplier={1.4} style={{ color: c.ink }}>
      <Text style={[TYPE.num, { fontSize: size, letterSpacing: -0.8 }]}>{value}</Text>
      {unit ? <Text style={[TYPE.unitLg, { color: c.muted, fontSize: Math.round(size * 0.45) }]}>{` ${unit}`}</Text> : null}
    </Text>
  );
}

/** 줄 오른쪽 숫자(20) + 회색 단위, 그 밑에 늘어난 양(있을 때만) */
export function RowValue({ value, unit, sub, c, size = 20 }: { value: string; unit: string; sub?: string | null; c: Palette; size?: number }) {
  return (
    <View style={styles.rowValue}>
      <Text maxFontSizeMultiplier={1.5} style={{ color: c.ink }}>
        <Text style={[TYPE.num, { fontSize: size }]}>{value}</Text>
        {unit ? <Text style={[TYPE.unit, { color: c.muted, fontSize: 14 }]}>{` ${unit}`}</Text> : null}
      </Text>
      {sub ? <Text maxFontSizeMultiplier={1.5} style={[TYPE.num, styles.rowSub, { color: c.muted }]}>{sub}</Text> : null}
    </View>
  );
}

/** 만족도 공 다섯 — 0.5 단위로 반만 채운다 */
export function Rating({ value, c, size = 14 }: { value: number; c: Palette; size?: number }) {
  return (
    <View accessible accessibilityLabel={`만족도 5점 중 ${value}점`} style={styles.rating}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i + 1));
        return (
          <View key={i} style={[styles.ball, { width: size, height: size, borderRadius: size / 2, boxShadow: `inset 0 0 0 1.5px ${withAlpha(c.link, 0.5)}` }]}>
            {fill > 0 ? <View style={[styles.ballFill, { width: `${fill * 100}%`, backgroundColor: '#38bdf8' }]} /> : null}
          </View>
        );
      })}
    </View>
  );
}

/** 가는 비율 막대 — 0~1 */
export function Meter({ ratio, color, c, height = 8 }: { ratio: number; color: string; c: Palette; height?: number }) {
  return (
    <View style={[styles.meter, { height, borderRadius: height / 2, backgroundColor: c.chip }]}>
      <View style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}

/* ---------- 곡선 ---------- */
type Pt = readonly [number, number];
export function smoothPath(p: readonly Pt[]): string {
  if (!p.length) return '';
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], q = p[i + 1], e = p[i + 2] ?? q;
    d += ` C${(b[0] + (q[0] - a[0]) / 6).toFixed(1)},${(b[1] + (q[1] - a[1]) / 6).toFixed(1)} ${(q[0] - (e[0] - b[0]) / 6).toFixed(1)},${(q[1] - (e[1] - b[1]) / 6).toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`;
  }
  return d;
}

/**
 * 선 그래프 — 빈 값(null)은 선을 끊는다. 아래 옅은 면, 마지막 점에 빛. 가로 눈금(grid)과 구간(bands)은 고를 때만.
 * 폭은 잰 값으로 그린다(카드 안 폭 — SE 에서도 점이 찌그러지지 않게).
 */
export function LineChart({ values, lo, hi, color, height = 112, grid = [], gridLabels = false, bands = [], start, end, label, c }: {
  values: readonly (number | null)[]; lo: number; hi: number; color: string; height?: number;
  grid?: readonly number[]; gridLabels?: boolean; bands?: readonly (readonly [number, number, string])[];
  start?: string; end?: string; label: string; c: Palette;
}) {
  const [w, setW] = useState(0);
  const id = `l${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  /* 구간 글자는 선 오른쪽 따로 된 칸에 — 끝 점 빛과 겹치지 않게 */
  const padL = gridLabels ? 20 : 4, padR = bands.length ? 54 : 10, top = 10, bot = height - 8;
  const x = (i: number) => padL + (values.length === 1 ? 0.5 : i / (values.length - 1)) * (w - padL - padR);
  const y = (v: number) => bot - ((v - lo) / (hi - lo || 1)) * (bot - top);
  const segs: Pt[][] = [];
  let cur: Pt[] = [];
  values.forEach((v, i) => {
    if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([x(i), y(v)]);
  });
  if (cur.length) segs.push(cur);
  const last = segs.length ? segs[segs.length - 1][segs[segs.length - 1].length - 1] : null;
  return (
    <View accessible accessibilityLabel={label} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ marginTop: 12 }}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.28} /><Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {bands.map(([a, b, t]) => (
            <G key={t}>
              <Rect x={padL} width={w - padL} y={y(b)} height={y(a) - y(b)} fill={withAlpha(c.ink, 0.025)} />
              <SvgText x={w - 4} y={(y(a) + y(b)) / 2 + 4} textAnchor="end" fontSize={11} fill={c.muted} opacity={0.75}>{t}</SvgText>
            </G>
          ))}
          {grid.map((g, k) => (
            <G key={g}>
              <Line x1={padL} x2={w - padR} y1={y(g)} y2={y(g)} stroke={c.line} strokeDasharray={k === 0 ? undefined : '2 4'} />
              {gridLabels ? <SvgText x={0} y={y(g) + 4} fontSize={11} fontWeight="600" fill={c.muted} opacity={0.75}>{String(g)}</SvgText> : null}
            </G>
          ))}
          {segs.filter((s) => s.length > 1).map((s, k) => (
            <Path key={`a${k}`} d={`${smoothPath(s)} L${s[s.length - 1][0]},${bot} L${s[0][0]},${bot} Z`} fill={`url(#${id})`} />
          ))}
          {segs.map((s, k) => s.length > 1
            ? <Path key={`l${k}`} d={smoothPath(s)} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
            : <Circle key={`l${k}`} cx={s[0][0]} cy={s[0][1]} r={2.6} fill={color} />)}
          {last ? <>
            <Circle cx={last[0]} cy={last[1]} r={9} fill={color} opacity={0.18} />
            <Circle cx={last[0]} cy={last[1]} r={4.5} fill={color} stroke={c.card} strokeWidth={2} />
          </> : null}
        </Svg>
      ) : <View style={{ height }} />}
      {start || end ? (
        <View style={styles.axis}>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{start ?? ''}</Text>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{end ?? ''}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** 작은 성장 곡선 — 개인 기록 줄 */
export function Spark({ values, on, c }: { values: readonly number[]; on: boolean; c: Palette }) {
  if (values.length < 2) return <View style={{ width: 52 }} />;
  const W = 52, H = 24, mn = Math.min(...values), mx = Math.max(...values);
  const p = values.map((v, i): Pt => [2 + (i / (values.length - 1)) * (W - 4), H - 3 - ((v - mn) / (mx - mn || 1)) * (H - 6)]);
  const color = on ? c.ink : withAlpha(c.muted, 0.7);
  const tail = p[p.length - 1];
  return (
    <Svg width={W} height={H} accessible={false}>
      <Path d={smoothPath(p)} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={tail[0]} cy={tail[1]} r={2.6} fill={color} />
    </Svg>
  );
}

/** 도넛 — 칸 사이 틈, 둥근 끝 */
export function Donut({ parts, size = 128, center }: { parts: readonly { value: number; color: string }[]; size?: number; center: ReactNode }) {
  const R = size / 2 - 9, C = size / 2, total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const rad = (d: number) => (d * Math.PI) / 180;
  const pt = (d: number) => `${(C + R * Math.cos(rad(d))).toFixed(2)} ${(C + R * Math.sin(rad(d))).toFixed(2)}`;
  const shown = parts.filter((p) => p.value > 0);
  const starts = shown.map((_, i) => -90 + (shown.slice(0, i).reduce((a, p) => a + p.value, 0) / total) * 360);
  const arcs = shown.map((p, i) => {
    const sweep = (p.value / total) * 360;
    const s = starts[i] + 2, e = starts[i] + Math.max(sweep - 2, 2.5);
    return { d: `M${pt(s)} A${R} ${R} 0 ${e - s > 180 ? 1 : 0} 1 ${pt(e)}`, color: p.color };
  });
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} accessible={false}>
        {arcs.map((a) => <Path key={a.d} d={a.d} fill="none" stroke={a.color} strokeWidth={14} strokeLinecap="round" />)}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{center}</View>
    </View>
  );
}

/** 칸 링 — 트레이닝 탭 암케어 링과 같은 모양(칸마다 호, 사이 틈), 가운데 팔 그림 */
export function SegmentRing({ total, done, size = 76, c }: { total: number; done: number; size?: number; c: Palette }) {
  const id = `r${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const C = 27, R = 22, gap = total <= 8 ? 12 : 6;
  const rad = (d: number) => (d * Math.PI) / 180;
  const p = (a: number) => `${(C + R * Math.cos(rad(a))).toFixed(2)} ${(C + R * Math.sin(rad(a))).toFixed(2)}`;
  const arc = (i: number) => {
    const a0 = -90 + (i * 360) / total + gap / 2, a1 = -90 + ((i + 1) * 360) / total - gap / 2;
    return `M${p(a0)} A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
  };
  return (
    <View style={{ width: size, height: size }} accessible={false}>
      <Svg width={size} height={size} viewBox="0 0 54 54">
        <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={TONE.care[0]} /><Stop offset="1" stopColor={TONE.care[1]} /></LinearGradient></Defs>
        {total <= 1
          ? <Circle cx={C} cy={C} r={R} fill="none" stroke={done >= 1 ? `url(#${id})` : withAlpha(c.ink, 0.1)} strokeWidth={4.5} />
          : Array.from({ length: total }, (_, i) => <Path key={i} d={arc(i)} fill="none" stroke={i < done ? `url(#${id})` : withAlpha(c.ink, 0.1)} strokeWidth={4.5} strokeLinecap="round" />)}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}><ArmGlyph size={Math.round(size * 0.4)} /></View>
    </View>
  );
}

/** 작은 색 점(범례) */
export function Swatch({ color, round = false }: { color: string; round?: boolean }) {
  return <View style={[styles.swatch, { backgroundColor: color, borderRadius: round ? 6 : 4 }]} />;
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  pad: { padding: 20 },
  well: { alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, minHeight: 40 },
  headTitle: { flex: 1, fontSize: 18, fontWeight: '700', letterSpacing: -0.4 },
  rowValue: { alignItems: 'flex-end' },
  rowSub: { fontSize: 13, fontWeight: '600', marginTop: 1 },
  rating: { flexDirection: 'row', gap: 5 },
  ball: { overflow: 'hidden' },
  ballFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  meter: { flex: 1, overflow: 'hidden' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingLeft: 20, paddingRight: 4 },
  center: { alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 12, height: 12 },
});
