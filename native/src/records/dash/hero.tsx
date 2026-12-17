/**
 * 기록 › 통계 주인공 카드(시안 18) — 고른 주(1년이면 달) 하나의 숫자만. 막대를 누르면 그 칸으로 바뀌고, 주 단위면 일~토 한 줄이 펴진다.
 * 평균 점선은 비교에 쓴 앞 칸 위에만 그린다(무엇의 평균인지 그림이 말한다). 차이는 단위와 함께, 색으로 좋고 나쁨을 말하지 않는다.
 */
import { useId, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { RecordItem } from '@/lib/records/day-records';
import { TYPE, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { HomeCardLight } from '~/shell/home-card-light';
import { StatsPicker } from '../stats-picker';
import { RecordsRangeSheet } from '../range-sheet';
import { bucketSpoken, bucketTitle, heroOf, PRESETS, UNIT, weekDays, type DashPeriod, type DashPreset, type Grid, type Segment } from './model';
import { Card, SEGMENT_COLOR } from './parts';

const CHART_H = 118;

export function HeroCard({ segment, items, grid, period, onPeriod, selected, onSelect, today, onOpenDay, c }: {
  segment: Segment;
  items: readonly RecordItem[];
  grid: Grid;
  period: DashPeriod;
  onPeriod: (p: DashPeriod) => void;
  selected: number | null;
  onSelect: (i: number | null) => void;
  today: string;
  onOpenDay: (date: string) => void;
  c: Palette;
}) {
  const hero = heroOf(segment, items, grid, selected);
  const unit = UNIT[segment];
  const color = SEGMENT_COLOR[segment];
  const title = bucketTitle(grid, hero.index, today);
  const [picking, setPicking] = useState(false);
  const custom = typeof period !== 'string';
  const days = selected != null && grid.unit === 'week' ? weekDays(segment, items, hero.bucket, today) : null;
  return (
    <Card c={c} pad={false} style={styles.hero}>
      <HomeCardLight c={c} />
      <View style={styles.headRow}>
        <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[TYPE.body, styles.when, { color: c.muted }]}>
          {title.lead ? <Text style={{ color: c.ink, fontWeight: '600' }}>{`${title.lead}  `}</Text> : null}
          <Text style={TYPE.numInline}>{title.dates}</Text>
        </Text>
        <StatsPicker<DashPreset | 'custom'> title="기간" selected={custom ? 'custom' : period} minWidth={190} c={c}
          options={[...PRESETS.map((p) => ({ value: p.value, label: p.title })), { value: 'custom' as const, label: '직접 고르기' }]}
          onSelect={(v) => (v === 'custom' ? setPicking(true) : onPeriod(v))}
          trigger={(open, expanded) => (
            <Press accessibilityRole="button" accessibilityLabel={`기간 ${grid.title}`} accessibilityHint="기간 바꾸기" accessibilityState={{ expanded }}
              onPress={open} style={[styles.period, { backgroundColor: withAlpha(c.ink, 0.07), boxShadow: `inset 0 0 0 0.5px ${withAlpha(c.ink, 0.14)}` }]}>
              <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: c.ink, fontSize: 14 }]}>{grid.label}</Text>
              <Icon name="chevron-down" size={13} color={c.muted} />
            </Press>
          )} />
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.big, { color: c.ink }]}>
        <Text style={[TYPE.num, styles.bigNum]}>{hero.value.toLocaleString('ko-KR')}</Text>
        <Text style={[TYPE.unitLg, { color: c.muted, fontSize: 22 }]}>{` ${unit}`}</Text>
      </Text>
      <Bars grid={grid} values={hero.values.map((v) => v.v)} index={hero.index} average={hero.average} color={color} unit={unit}
        onSelect={(i) => onSelect(i === selected ? null : i)} c={c} />
      {days ? (
        <View style={[styles.week, { borderTopColor: c.line }]}>
          {days.map((d) => (
            <Press key={d.date} disabled={!d.text} accessibilityRole="button"
              accessibilityLabel={`${+d.date.slice(5, 7)}월 ${+d.date.slice(8, 10)}일 ${d.weekday}요일, ${d.text ? (segment === 'pitch' ? `${d.text}구` : segment === 'workout' ? (d.text === '✓' ? '운동함' : `${d.text}세트`) : `${d.text}`) : '기록 없음'}`}
              accessibilityHint={d.text ? '그날 기록 열기' : undefined}
              onPress={() => onOpenDay(d.date)} style={styles.dayCol}>
              <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, { color: c.muted }]}>{d.weekday}</Text>
              <View style={styles.dayDot}>
                {d.text ? (
                  <View style={[styles.ball, { backgroundColor: withAlpha(color, 0.14), boxShadow: `inset 0 0 0 1.5px ${color}` }]}>
                    <Text maxFontSizeMultiplier={1.2} style={[TYPE.num, { color: c.ink, fontSize: d.text.length > 2 ? 12 : 14 }]}>{d.text}</Text>
                  </View>
                ) : <View style={[styles.none, { backgroundColor: c.muted, opacity: d.future ? 0.25 : 0.5 }]} />}
              </View>
            </Press>
          ))}
        </View>
      ) : null}
      <View style={[styles.cells, { borderTopColor: c.line }]}>
        {hero.cells.map((cell, k) => (
          <View key={cell.label} accessible accessibilityLabel={`${cell.label} ${cell.value}${cell.of ? ` ${cell.of}` : ''}${cell.unit}`}
            style={[styles.cell, k > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line, paddingLeft: 14 }]}>
            <Text maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit style={{ color: c.ink }}>
              <Text style={[TYPE.num, { fontSize: 26 }]}>{cell.value}</Text>
              {cell.of ? <Text style={[TYPE.unit, { color: c.muted }]}>{` ${cell.of}`}</Text> : null}
              {cell.unit ? <Text style={[TYPE.unit, { color: c.muted }]}>{` ${cell.unit}`}</Text> : null}
            </Text>
            <Text maxFontSizeMultiplier={1.5} numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted, fontSize: 14, marginTop: 2 }]}>{cell.label}</Text>
          </View>
        ))}
      </View>
      {picking ? (
        <RecordsRangeSheet initial={custom ? period : { from: grid.buckets[0].from, to: today }} today={today} c={c} onClose={() => setPicking(false)}
          onApply={(range) => { setPicking(false); onPeriod(range); }} />
      ) : null}
    </Card>
  );
}

/** 칸 막대 — 고른 칸만 항목색 · 빛. 채우는 중인 칸은 속 빈 막대. 평균 점선은 앞 칸 위에만 */
function Bars({ grid, values, index, average, color, unit, onSelect, c }: {
  grid: Grid; values: number[]; index: number; average: number | null; color: string; unit: string; onSelect: (i: number) => void; c: Palette;
}) {
  const [w, setW] = useState(0);
  const id = `b${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const n = values.length;
  const gap = n > 20 ? 3 : 6;
  const bw = w > 0 ? (w - gap * (n - 1)) / n : 0;
  const mx = Math.max(1, ...values, average ?? 0) * 1.08;
  const x = (i: number) => i * (bw + gap);
  const h = (v: number) => (v > 0 ? Math.max(4, (v / mx) * CHART_H) : 0);
  const from = Math.max(0, index - grid.compareN);
  const avgY = average != null ? CHART_H - (average / mx) * CHART_H : null;
  /* 달 글자 — 주 칸이면 달이 바뀌는 칸에(많으면 한 달 걸러), 달 칸이면 1 · 4 · 7 · 10월 */
  const labels: { i: number; text: string }[] = [];
  let last = '';
  grid.buckets.forEach((b, i) => {
    const m = b.from.slice(5, 7);
    if (grid.unit === 'month') { if ((+m - 1) % 3 === 0) labels.push({ i, text: `${+m}월` }); return; }
    if (m !== last) { last = m; if (i > 0 || n <= 6) labels.push({ i, text: `${+m}월` }); }
  });
  const shown = grid.unit === 'week' && n > 14 ? labels.filter((_, k) => k % 2 === 0) : labels;
  return (
    <View style={styles.chart} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <Svg width={w} height={CHART_H + 1} accessible={false}>
          <Defs>
            <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} /><Stop offset="1" stopColor={color} stopOpacity={0.5} /></LinearGradient>
            <LinearGradient id={`${id}u`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={c.ink} stopOpacity={0.2} /><Stop offset="1" stopColor={c.ink} stopOpacity={0.12} /></LinearGradient>
          </Defs>
          {[0.33, 0.66].map((f) => <Line key={f} x1={0} x2={w} y1={CHART_H * f} y2={CHART_H * f} stroke={withAlpha(c.ink, 0.05)} strokeDasharray="3 4" />)}
          {values.map((v, i) => {
            const part = grid.buckets[i].partial;
            const sel = i === index;
            const bh = part ? Math.max(h(v), 12) : h(v);
            if (!bh) return <Rect key={i} x={x(i)} y={CHART_H - 2} width={bw} height={2} rx={1} fill={withAlpha(c.ink, 0.12)} />;
            return part
              ? <Rect key={i} x={x(i) + 0.75} y={CHART_H - bh + 0.75} width={bw - 1.5} height={bh - 1.5} rx={Math.min(5, bw / 3)} fill="none" stroke={sel ? color : c.raised} strokeWidth={1.5} />
              : <Rect key={i} x={x(i)} y={CHART_H - bh} width={bw} height={bh} rx={Math.min(6, bw / 3)} fill={sel ? `url(#${id}s)` : `url(#${id}u)`} />;
          })}
          {avgY != null && index > 0 ? (
            <Line x1={x(from)} x2={x(index) - gap} y1={avgY} y2={avgY} stroke={c.muted} strokeWidth={1.5} strokeDasharray="4 4" />
          ) : null}
          <Line x1={0} x2={w} y1={CHART_H + 0.5} y2={CHART_H + 0.5} stroke={c.line} />
        </Svg>
      ) : <View style={{ height: CHART_H + 1 }} />}
      {avgY != null && index > 0 && w > 0 ? (
        <Text maxFontSizeMultiplier={1.2} style={[styles.avg, { left: x(from), top: Math.max(0, avgY - 18), color: c.muted }]}>평균</Text>
      ) : null}
      {/* 누르는 칸 — 막대 하나에 하나(그림과 같은 폭) */}
      <View style={[StyleSheet.absoluteFill, styles.hits]}>
        {values.map((v, i) => (
          <Press key={i} accessibilityRole="button" accessibilityState={{ selected: i === index }}
            accessibilityLabel={`${bucketSpoken(grid, i)} ${v.toLocaleString('ko-KR')}${unit}`}
            onPress={() => onSelect(i)} style={{ flex: 1 }} />
        ))}
      </View>
      <View style={styles.months}>
        {w > 0 ? shown.map((l) => (
          <Text key={l.i} maxFontSizeMultiplier={1.2} style={[TYPE.sub, styles.month, { left: x(l.i) + bw / 2 - 20, color: c.muted }]}>{l.text}</Text>
        )) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingTop: 16 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 36 },
  when: { flex: 1, fontSize: 15 },
  period: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 18 },
  big: { marginTop: 4 },
  bigNum: { fontSize: 58, lineHeight: 64, letterSpacing: -1.6 },
  chart: { marginTop: 14, height: CHART_H + 26 },
  hits: { flexDirection: 'row', bottom: 26 },
  avg: { position: 'absolute', fontSize: 11 },
  months: { height: 22, marginTop: 6 },
  month: { position: 'absolute', width: 40, textAlign: 'center' },
  week: { flexDirection: 'row', marginHorizontal: -8, marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  dayCol: { flex: 1, alignItems: 'center', gap: 6, minHeight: 66, paddingBottom: 4 },
  dayDot: { height: 36, alignItems: 'center', justifyContent: 'center' },
  ball: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  none: { width: 5, height: 5, borderRadius: 3 },
  cells: { flexDirection: 'row', marginHorizontal: -20, marginTop: 12, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 16, borderTopWidth: StyleSheet.hairlineWidth },
  cell: { flex: 1 },
});
