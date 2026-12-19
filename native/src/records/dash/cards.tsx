/**
 * 기록 › 통계 카드(시안 22) — 숫자 계산은 ./model.
 * 묶음마다 그림 말씨가 다르다: 투구는 시간 흐름 그래프, 운동은 기록 표, 암케어는 체크 칸 · 부위 막대.
 * 글자는 네 단계(20 기간 · 18 값 · 15 본문 · 13 이름표), 숫자는 본문과 같은 글꼴(둥근 숫자 글꼴을 쓰지 않는다). 카드 안 여백 20, 카드 사이 12(dashboard 의 gap).
 */
import { useId, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type DimensionValue, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { round1, toSpeed, toWeight } from '@/lib/units';
import { RADIUS, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import type { Units } from '../pitcher-stats';
import {
  dayDiff, EFFORT_BANDS, md, TIER_TEXT,
  type AreaStats, type Composition, type Grid, type PersonalRecord, type PitchDayCare, type PitchLoad, type ProgramRow, type Satisfaction, type Span,
  type TierRow, type VelocityStats,
} from './model';
import { SEGMENT_COLOR, Well } from './parts';

const SKY = SEGMENT_COLOR.pitch;
const CARE = SEGMENT_COLOR.armcare;
const AMBER = '#f5c16c';
/** 강도 구간 색 — 밝을수록 세게 던진 공 */
const BAND_COLOR = { high: '#e0f2fe', mid: SKY, low: '#3f6f8f' } as const;
const TIER_ALPHA = { strength: 1, light: 0.58, recovery: 0.28 } as const;
const tierColor = (t: keyof typeof TIER_ALPHA) => withAlpha(CARE, TIER_ALPHA[t]);
const num = (n: number) => n.toLocaleString('ko-KR');

/* ---------- 공용 ---------- */
export function Label({ children, c, style }: { children: ReactNode; c: Palette; style?: StyleProp<TextStyle> }) {
  return <Text maxFontSizeMultiplier={1.4} style={[styles.label, { color: c.muted }, style]}>{children}</Text>;
}
function Body({ children, c, strong = false, muted = false }: { children: ReactNode; c: Palette; strong?: boolean; muted?: boolean }) {
  return <Text maxFontSizeMultiplier={1.4} style={[styles.body, strong && styles.strong, { color: muted ? c.muted : c.ink }]}>{children}</Text>;
}

export function Block({ title, right, children, c }: { title: string; right?: ReactNode; children: ReactNode; c: Palette }) {
  return (
    <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[styles.title, { color: c.muted }]}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export type StatCell = { k: string; v: string; sub?: string };
/** 이름표 위 · 값 아래 — 두세 칸, 칸 사이 가는 선 */
export function Stats({ cells, c }: { cells: readonly StatCell[]; c: Palette }) {
  return (
    <View style={styles.stats}>
      {cells.map((s, i) => (
        <View key={s.k} accessible accessibilityLabel={`${s.k} ${s.v}${s.sub ? `, ${s.sub}` : ''}`}
          style={[styles.stat, i > 0 && { paddingLeft: 16, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
          <Label c={c}>{s.k}</Label>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: c.ink }]}>{s.v}</Text>
          {s.sub ? <Label c={c} style={styles.statSub}>{s.sub}</Label> : null}
        </View>
      ))}
    </View>
  );
}

export const Rule = ({ c, style }: { c: Palette; style?: StyleProp<ViewStyle> }) => <View style={[styles.rule, { backgroundColor: c.line }, style]} />;
const Dot = ({ color }: { color: string }) => <View style={[styles.dot, { backgroundColor: color }]} />;

/** 줄 — 왼쪽 이름표(회색) · 오른쪽 값 */
function KV({ k, v, c }: { k: string; v: string; c: Palette }) {
  return (
    <View accessible accessibilityLabel={`${k} ${v}`} style={[styles.kv, { borderTopColor: c.line }]}>
      <Body c={c} muted>{k}</Body>
      <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.body, styles.strong, styles.kvValue, { color: c.ink }]}>{v}</Text>
    </View>
  );
}

/** 나란한 띠 — 값 비율대로 */
function StackBar({ parts, style }: { parts: readonly { value: number; color: string }[]; style?: StyleProp<ViewStyle> }) {
  return (
    <View accessible={false} style={[styles.stack, style]}>
      {parts.filter((p) => p.value > 0).map((p, i) => <View key={i} style={{ flex: p.value, backgroundColor: p.color, borderRadius: 4 }} />)}
    </View>
  );
}

/** 범례 세 칸 — 색 점 · 이름표, 그 밑 값 */
function Legend({ items, c }: { items: readonly { color: string; label: string; value: string }[]; c: Palette }) {
  return (
    <View style={[styles.legend, { borderTopColor: c.line }]}>
      {items.map((it) => (
        <View key={it.label} accessible accessibilityLabel={`${it.label} ${it.value}`} style={styles.legendCell}>
          <View style={styles.legendHead}><Dot color={it.color} /><Label c={c}>{it.label}</Label></View>
          <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.strong, styles.legendValue, { color: c.ink }]}>{it.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** 달 글자 — 자리(0~1)에 놓는다. 서로 붙으면 뒤 것을 뺀다 */
export function Months({ ticks, c }: { ticks: readonly { at: number; text: string }[]; c: Palette }) {
  const shown: { at: number; text: string }[] = [];
  for (const t of ticks) if (!shown.length || t.at - shown[shown.length - 1].at > 0.14) shown.push(t);
  return (
    <View style={styles.months}>
      {shown.map((t) => <Text key={t.text + t.at} maxFontSizeMultiplier={1.2} style={[styles.label, styles.month, { left: `${Math.min(t.at, 0.9) * 100}%` as DimensionValue, color: c.muted }]}>{t.text}</Text>)}
    </View>
  );
}
export const monthOf = (date: string) => `${+date.slice(5, 7)}월`;

/* ---------- 투구 ---------- */

/** 최고 구속 — 날마다 가장 빠른 공을 이은 선. 최고 점은 크게, 평균은 점선 */
export function VelocityCard({ v, span, compare, units, c }: { v: VelocityStats; span: Span; compare: string; units: Units; c: Palette }) {
  const unit = units.speed === 'mph' ? 'mph' : 'km/h';
  const show = (kmh: number) => Math.round(toSpeed(kmh, units.speed));
  const delta = v.prior == null ? null : show(v.average) - show(v.prior);
  const cells: StatCell[] = [
    { k: '최고', v: `${show(v.best.kmh)}${unit}`, sub: `${md(v.best.date)} ${v.best.type}` },
    { k: '평균', v: `${show(v.average)}${unit}` },
  ];
  if (delta != null) cells.push({ k: compare, v: `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}${unit}` });
  return (
    <Block title="최고 구속" c={c}>
      <Stats cells={cells} c={c} />
      {v.series.length >= 2 ? <><Rule c={c} style={styles.ruleGap} /><VelocityChart v={v} span={span} show={show} c={c} /></> : null}
    </Block>
  );
}

const CHART_H = 120;
function VelocityChart({ v, span, show, c }: { v: VelocityStats; span: Span; show: (kmh: number) => number; c: Palette }) {
  const [w, setW] = useState(0);
  const id = `v${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const days = Math.max(1, dayDiff(span.from, span.to));
  const lo = Math.min(...v.series.map((d) => d.kmh)), hi = v.best.kmh;
  const pad = Math.max(2, (hi - lo) * 0.35);
  const x = (date: string) => 6 + (dayDiff(span.from, date) / days) * (w - 12);
  const y = (kmh: number) => 22 + (1 - (kmh - (lo - pad)) / (hi - lo + pad * 2)) * (CHART_H - 26);
  const pts = v.series.map((d) => [x(d.date), y(d.kmh)] as const);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const bi = v.series.findIndex((d) => d.date === v.best.date);
  const avgY = y(v.average);
  const ticks: { at: number; text: string }[] = [];
  for (let m = span.from.slice(0, 8) + '01'; m <= span.to; m = nextMonth(m)) {
    if (m >= span.from) ticks.push({ at: dayDiff(span.from, m) / days, text: monthOf(m) });
  }
  /* 첫 달 글자 — 기간이 달 가운데서 시작하면 왼쪽 끝에(다음 달과 붙으면 뺀다) */
  if (!ticks.length || ticks[0].at > 0.2) ticks.unshift({ at: 0, text: monthOf(span.from) });
  return (
    <View accessible accessibilityLabel={`날마다 최고 구속 ${v.series.length}일, 최고 ${show(v.best.kmh)}, 평균 ${show(v.average)}`}
      onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      {w > 0 ? (
        <View style={{ height: CHART_H }}>
          <Svg width={w} height={CHART_H}>
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={SKY} stopOpacity={0.2} /><Stop offset="1" stopColor={SKY} stopOpacity={0} /></LinearGradient>
            </Defs>
            <Path d={`${line} L${pts[pts.length - 1][0].toFixed(1)} ${CHART_H} L${pts[0][0].toFixed(1)} ${CHART_H} Z`} fill={`url(#${id})`} />
            <Line x1={0} x2={w} y1={avgY} y2={avgY} stroke={withAlpha(c.ink, 0.3)} strokeDasharray="3 4" />
            <Path d={line} fill="none" stroke={SKY} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {v.series.length <= 30 ? pts.map(([px, py], i) => (i === bi ? null : <Circle key={i} cx={px} cy={py} r={3.5} fill={SKY} />)) : null}
            <Circle cx={pts[bi][0]} cy={pts[bi][1]} r={9} fill={SKY} opacity={0.35} />
            <Circle cx={pts[bi][0]} cy={pts[bi][1]} r={5.5} fill="#ffffff" />
          </Svg>
          <Text maxFontSizeMultiplier={1.2} style={[styles.label, styles.bestTag, { left: Math.max(0, Math.min(w - 44, pts[bi][0] - 22)), top: pts[bi][1] - 30, color: SKY }]}>{show(v.best.kmh)}</Text>
          {/* 평균 글자 — 최고 점이 왼쪽이면 오른쪽 끝에(겹치지 않게) */}
          <Text maxFontSizeMultiplier={1.2} style={[styles.label, styles.avgTag, pts[bi][0] < w * 0.35 ? { right: 0 } : { left: 0 }, { top: avgY - 20, color: c.muted }]}>{`평균 ${show(v.average)}`}</Text>
        </View>
      ) : <View style={{ height: CHART_H }} />}
      <Months ticks={ticks} c={c} />
    </View>
  );
}
export function nextMonth(k: string): string {
  const y = +k.slice(0, 4), m = +k.slice(5, 7);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

/** 투구 부하 — 칸마다 투구수 × 체감 강도. 막대 색이 강도 구간 */
export function LoadCard({ load, grid, c }: { load: PitchLoad; grid: Grid; c: Palette }) {
  const totals = load.weeks.map((w) => w.high + w.mid + w.low);
  const max = Math.max(1, ...totals);
  const ticks: { at: number; text: string }[] = [];
  let last = '';
  grid.buckets.forEach((b, i) => {
    const m = b.from.slice(0, 7);
    if (m !== last) { last = m; ticks.push({ at: i / grid.buckets.length, text: monthOf(b.from) }); }
  });
  /* 첫 칸이 달 끝에 걸리면(한두 칸뿐) 그 달 글자는 뺀다 — 다음 달과 붙는다 */
  if (ticks.length > 1 && ticks[1].at < 0.2) ticks.shift();
  const bands = EFFORT_BANDS.map((b) => ({ color: BAND_COLOR[b.key], label: b.label, value: `${num(load.pitches[b.key])}구` }));
  return (
    <Block title="투구 부하" c={c}>
      <Stats c={c} cells={[
        { k: '평균 강도', v: load.effort == null ? '–' : `${load.effort}%` },
        { k: '세게 던진 날', v: `${load.hardDays}일` },
        { k: '평균 휴식', v: load.rest == null ? '–' : `${round1(load.rest)}일` },
      ]} />
      {load.effort != null ? (
        <>
          <Rule c={c} style={styles.ruleGap} />
          <View style={styles.caption}>
            <Label c={c}>{grid.unit === 'week' ? '주별 부하' : '월별 부하'}</Label>
            <Label c={c}>투구수 × 체감 강도</Label>
          </View>
          <View accessible accessibilityLabel={`${grid.unit === 'week' ? '주' : '달'}마다 투구 부하 막대 ${grid.buckets.length}칸`} style={[styles.bars, { gap: grid.buckets.length > 20 ? 3 : 6 }]}>
            {load.weeks.map((wk, i) => (totals[i] > 0 ? (
              <View key={i} style={[styles.bar, { height: `${Math.max(4, (totals[i] / max) * 100)}%` as DimensionValue, opacity: wk.partial ? 0.45 : 1 }]}>
                {(['high', 'mid', 'low'] as const).map((k) => (wk[k] > 0 ? <View key={k} style={{ flex: wk[k], backgroundColor: BAND_COLOR[k], borderRadius: 3 }} /> : null))}
              </View>
            ) : <View key={i} style={[styles.barNone, { backgroundColor: withAlpha(c.ink, 0.12) }]} />))}
          </View>
          <Months ticks={ticks} c={c} />
          <Legend items={bands} c={c} />
          {load.pitches.unknown > 0 ? <View style={styles.rowsTail}><KV k="강도를 안 적은 공" v={`${num(load.pitches.unknown)}구`} c={c} /></View> : null}
        </>
      ) : null}
    </Block>
  );
}

/** 감각 — 만족도 평균과 자주 고른 감각 */
export function SenseCard({ sat, c }: { sat: Satisfaction; c: Palette }) {
  const filled = Math.round(sat.average);
  const row = (label: string, list: readonly [string, number][], good: boolean) => (list.length ? (
    <View style={styles.cueRow}>
      <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.cueLabel, { color: c.muted }]}>{label}</Text>
      <View style={styles.chips}>
        {list.map(([name, n]) => (
          <View key={name} accessible accessibilityLabel={`${label} 감각 ${name} ${n}회`} style={[styles.chip, { backgroundColor: good ? withAlpha(SKY, 0.16) : c.chip }]}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.body, styles.mid, { color: c.ink }]}>{name}</Text>
            <Text maxFontSizeMultiplier={1.3} style={[styles.label, styles.tnum, { color: good ? SKY : c.muted }]}>{n}</Text>
          </View>
        ))}
      </View>
    </View>
  ) : null);
  return (
    <Block title="감각" c={c} right={(
      <View accessible accessibilityLabel={`만족도 5점 중 ${sat.average.toFixed(1)}점`} style={styles.rating}>
        <Body c={c} muted>만족도</Body>
        <View style={styles.pips}>{[1, 2, 3, 4, 5].map((i) => <View key={i} style={[styles.pip, { backgroundColor: i <= filled ? SKY : withAlpha(c.ink, 0.12) }]} />)}</View>
        <Body c={c} strong>{sat.average.toFixed(1)}</Body>
      </View>
    )}>
      <View style={styles.cues}>
        {row('좋았던', sat.good, true)}
        {row('아쉬운', sat.bad, false)}
      </View>
    </Block>
  );
}

/* ---------- 운동 ---------- */

export function SummaryCard({ sum, c }: { sum: { days: number; sets: number; effort: number | null }; c: Palette }) {
  return (
    <View style={[styles.card, styles.summary, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Stats c={c} cells={[
        { k: '운동한 날', v: `${sum.days}일` },
        { k: '세트', v: `${num(sum.sets)}세트` },
        { k: '평균 강도', v: sum.effort == null ? '–' : `${sum.effort.toFixed(1)}/10` },
      ]} />
    </View>
  );
}

const UNIT_OF = { reps: '회', hold: '초' } as const;
/** 최고 기록 — 종목 | 기간 첫 기록 → 최고 | 오른 양 */
export function RecordsCard({ records, units, onOpen, c }: { records: readonly PersonalRecord[]; units: Units; onOpen: (r: PersonalRecord) => void; c: Palette }) {
  const show = (r: PersonalRecord, v: number) => (r.kind === 'weight' ? String(round1(toWeight(v, units.weight))) : String(v));
  const unitOf = (r: PersonalRecord) => (r.kind === 'weight' ? units.weight : UNIT_OF[r.kind]);
  return (
    <Block title="최고 기록" c={c}>
      <View style={styles.tableHead}>
        <Label c={c} style={styles.flex}>종목</Label>
        <Label c={c}>처음 → 최고</Label>
        <Label c={c} style={styles.riseCol}>오름</Label>
      </View>
      {records.map((r) => (
        <Press key={r.id} accessibilityRole="button" accessibilityHint="이 종목 기록 열기" onPress={() => onOpen(r)}
          accessibilityLabel={`${r.title}, 최고 ${show(r, r.best)}${unitOf(r)}${r.growth ? `, 기간 첫 기록보다 ${show(r, r.growth)}${unitOf(r)} 오름` : ''}`}
          style={[styles.tableRow, { borderTopColor: c.line }]}>
          <View style={styles.flex}><Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.body, styles.mid, { color: c.ink }]}>{r.title}</Text></View>
          <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.tnum, { color: c.muted }]}>
            {r.growth ? `${show(r, r.best - r.growth)}  →  ` : ''}
            <Text style={[styles.strong, { color: c.ink }]}>{`${show(r, r.best)}${unitOf(r)}`}</Text>
          </Text>
          <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.strong, styles.riseCol, { color: r.growth ? c.link : c.muted }]}>{r.growth ? `+${show(r, r.growth)}` : '–'}</Text>
        </Press>
      ))}
    </Block>
  );
}

/** 균형 — 부위(하체 · 상체 · 코어), 밀기 · 당기기 */
export function BalanceCard({ comp, c }: { comp: Composition; c: Palette }) {
  const w = [withAlpha(c.ink, 0.9), withAlpha(c.ink, 0.55), withAlpha(c.ink, 0.28)];
  const parts = [{ label: '하체', value: comp.lower, color: w[0] }, { label: '상체', value: comp.upper, color: w[1] }, { label: '코어', value: comp.core, color: w[2] }];
  return (
    <Block title="균형" c={c}>
      <Label c={c}>부위</Label>
      <StackBar parts={parts} style={styles.stackGap} />
      <View style={styles.inline}>
        {parts.map((p) => (
          <View key={p.label} accessible accessibilityLabel={`${p.label} ${p.value}세트`} style={styles.inlineCell}>
            <Dot color={p.color} /><Body c={c}>{p.label}</Body><Body c={c} strong>{num(p.value)}</Body>
          </View>
        ))}
      </View>
      {comp.push + comp.pull > 0 ? (
        <>
          <Label c={c} style={styles.subLabel}>밀기 · 당기기</Label>
          <StackBar parts={[{ value: comp.push, color: w[0] }, { value: comp.pull, color: w[2] }]} style={styles.stackGap} />
          <View accessible accessibilityLabel={`밀기 ${comp.push}세트, 당기기 ${comp.pull}세트`} style={styles.ends}>
            <View style={styles.pair}><Body c={c}>밀기</Body><Body c={c} strong>{num(comp.push)}</Body></View>
            <View style={styles.pair}><Body c={c}>당기기</Body><Body c={c} strong>{num(comp.pull)}</Body></View>
          </View>
        </>
      ) : null}
    </Block>
  );
}

export function ProgramsCard({ rows, onOpen, c }: { rows: readonly ProgramRow[]; onOpen: () => void; c: Palette }) {
  return (
    <Block title="프로그램" c={c}>
      {rows.map((p, i) => {
        const sub = p.status === 'active' ? '진행 중' : p.status === 'stopped' ? '그만둠' : `${md(p.startedAt.slice(0, 10))} – ${md((p.endedAt ?? p.startedAt).slice(0, 10))}`;
        const done = p.status === 'done' ? p.totalDays : p.doneDays;
        return (
          <Press key={p.rowId} accessibilityRole="button" accessibilityLabel={`${p.name}, ${sub}${p.totalDays ? `, ${p.totalDays}일 중 ${done}일` : ''}`} onPress={onOpen}
            style={[styles.program, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingTop: 14 }, i === rows.length - 1 && styles.programLast]}>
            <View style={styles.programHead}>
              <View style={styles.flex}><Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.body, styles.mid, { color: c.ink }]}>{p.name}</Text></View>
              <Label c={c}>{sub}</Label>
              {p.totalDays > 0 ? <Body c={c} strong>{`${done}/${p.totalDays}`}</Body> : null}
            </View>
            {p.totalDays > 0 ? (
              <View style={[styles.track, { backgroundColor: withAlpha(c.ink, 0.1) }]}>
                <View style={{ width: `${Math.min(1, done / p.totalDays) * 100}%` as DimensionValue, height: 5, borderRadius: 3, backgroundColor: withAlpha(c.ink, 0.9) }} />
              </View>
            ) : null}
          </Press>
        );
      })}
    </Block>
  );
}

/* ---------- 암케어 ---------- */

/** 던진 날 암케어 — 던진 날마다 칸 하나(빠뜨린 날은 빈 칸) */
export function PitchDayCard({ pdc, c }: { pdc: PitchDayCare; c: Palette }) {
  const recent = pdc.missed.slice(-3).map(md).join(' · ');
  const pct = Math.round((pdc.both / pdc.pitched) * 100);
  return (
    <Block title="던진 날 암케어" c={c}>
      <View accessible accessibilityLabel={`던진 날 ${pdc.pitched}일 가운데 ${pdc.both}일 암케어, ${pct}%`} style={styles.adherence}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.value, styles.flex, { color: c.ink, marginTop: 0 }]}>{`${pdc.both}/${pdc.pitched}일`}</Text>
        <Text maxFontSizeMultiplier={1.3} style={[styles.body, styles.strong, { color: CARE }]}>{`${pct}%`}</Text>
      </View>
      <View accessible={false} style={styles.strip}>
        {pdc.days.map((d) => <View key={d.date} style={[styles.stripCell, d.done ? { backgroundColor: CARE } : { boxShadow: `inset 0 0 0 1.5px ${withAlpha(CARE, 0.4)}` }]} />)}
      </View>
      {pdc.hard || pdc.missed.length ? (
        <View style={styles.rows}>
          {pdc.hard ? <KV k="세게 던진 날" v={`${pdc.hard.done}/${pdc.hard.days}일`} c={c} /> : null}
          {pdc.missed.length ? <KV k="빠뜨린 날" v={pdc.missed.length > 3 ? `${recent} 외 ${pdc.missed.length - 3}일` : recent} c={c} /> : null}
        </View>
      ) : null}
    </Block>
  );
}

/** 루틴 단계 — 강화 · 보통 · 회복을 던진 날 · 쉰 날로 */
export function TierCard({ rows, c }: { rows: readonly TierRow[]; c: Palette }) {
  return (
    <Block title="루틴 단계" c={c}>
      <StackBar parts={rows.map((r) => ({ value: r.pitched + r.rest, color: tierColor(r.tier) }))} />
      <View style={[styles.tableHead, styles.tierHead]}>
        <Label c={c} style={styles.flex}>단계</Label>
        <Label c={c} style={styles.tierCol}>던진 날</Label>
        <Label c={c} style={styles.tierCol}>쉰 날</Label>
        <Label c={c} style={styles.totalCol}>합계</Label>
      </View>
      {rows.map((r) => (
        <View key={r.tier} accessible accessibilityLabel={`${TIER_TEXT[r.tier]} 루틴, 던진 날 ${r.pitched}일, 쉰 날 ${r.rest}일, 합계 ${r.pitched + r.rest}일`}
          style={[styles.tableRow, styles.tierRow, { borderTopColor: c.line }]}>
          <View style={styles.tierName}><Dot color={tierColor(r.tier)} /><Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.mid, { color: c.ink }]}>{TIER_TEXT[r.tier]}</Text></View>
          <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.tierCol, { color: c.ink }]}>{`${r.pitched}일`}</Text>
          <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.tierCol, { color: c.ink }]}>{`${r.rest}일`}</Text>
          <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.strong, styles.totalCol, { color: c.ink }]}>{`${r.pitched + r.rest}일`}</Text>
        </View>
      ))}
    </Block>
  );
}

/** 부위 — 어깨 · 팔꿈치 두 열, 많이 한 차례. 가장 적은 부위만 '부족' */
export function AreasCard({ stats, c }: { stats: AreaStats; c: Palette }) {
  const { stale } = stats;
  return (
    <Block title="부위" c={c} right={<Body c={c} strong>{`${stats.covered}/8곳`}</Body>}>
      <View style={styles.two}>
        {stats.columns.map((col) => (
          <View key={col.label} style={styles.flex}>
            <Label c={c}>{col.label}</Label>
            {col.rows.map((a) => (
              <View key={a.key} accessible accessibilityLabel={`${col.label} ${a.label} ${a.days}일${a.low ? ', 부족' : ''}`} style={styles.area}>
                <View style={styles.areaHead}>
                  <Body c={c}>{a.label}</Body>
                  {a.low ? <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color: AMBER }]}>부족</Text> : null}
                  <Text maxFontSizeMultiplier={1.4} style={[styles.body, styles.strong, styles.areaValue, { color: c.ink }]}>{`${a.days}일`}</Text>
                </View>
                <View style={[styles.track, { backgroundColor: withAlpha(c.ink, 0.08) }]}>
                  <View style={{ width: `${stats.max ? (a.days / stats.max) * 100 : 0}%` as DimensionValue, height: 5, borderRadius: 3, backgroundColor: a.low ? AMBER : CARE }} />
                </View>
              </View>
            ))}
          </View>
        ))}
      </View>
      <View style={styles.rows}>
        <KV k="가장 오래 안 한 부위" c={c}
          v={stale.daysAgo == null ? `${stale.label} · 기록 없음` : stale.daysAgo === 0 ? `${stale.label} · 오늘` : `${stale.label} · ${stale.daysAgo}일 전`} />
      </View>
    </Block>
  );
}

/** 이 묶음 기록이 기간 안에 없을 때 */
export function EmptySegment({ icon, tone, title, action, onAction, c }: { icon: 'baseball' | 'training' | 'arm'; tone: readonly [string, string]; title: string; action: string; onAction: () => void; c: Palette }) {
  return (
    <View style={[styles.card, styles.empty, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Well name={icon} tone={tone} size={56} c={c} />
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink, marginTop: 12 }]}>{title}</Text>
      <Press accessibilityRole="button" onPress={onAction} style={[styles.emptyBtn, { backgroundColor: withAlpha(c.ink, 0.07), boxShadow: `inset 0 0 0 0.5px ${withAlpha(c.ink, 0.16)}` }]}>
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.buttonCompact, { color: c.link }]}>{action}</Text>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { borderRadius: RADIUS.card, padding: 20, overflow: 'hidden' },
  summary: { paddingVertical: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, minHeight: 22 },
  title: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  mid: { fontWeight: '500' },
  strong: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  tnum: { fontVariant: ['tabular-nums'] },
  value: { fontSize: 18, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2, marginTop: 4, fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, minWidth: 0 },
  statSub: { marginTop: 2 },
  rule: { height: StyleSheet.hairlineWidth },
  ruleGap: { marginTop: 18, marginBottom: 16 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  kv: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 42, borderTopWidth: StyleSheet.hairlineWidth },
  kvValue: { flexShrink: 1, textAlign: 'right' },
  rows: { marginTop: 16, marginBottom: -10 },
  rowsTail: { marginTop: 14, marginBottom: -10 },
  stack: { flexDirection: 'row', gap: 3, height: 8 },
  stackGap: { marginTop: 6, marginBottom: 8 },
  legend: { flexDirection: 'row', marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  legendCell: { flex: 1 },
  legendHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendValue: { marginTop: 3, paddingLeft: 16 },
  months: { height: 18, marginTop: 8 },
  month: { position: 'absolute', top: 0 },
  bestTag: { position: 'absolute', width: 44, textAlign: 'center', fontWeight: '600', fontVariant: ['tabular-nums'] },
  avgTag: { position: 'absolute', fontVariant: ['tabular-nums'] },
  caption: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  bars: { height: 112, flexDirection: 'row', alignItems: 'flex-end' },
  bar: { flex: 1, gap: 2, borderRadius: 4, overflow: 'hidden' },
  barNone: { flex: 1, height: 3, borderRadius: 2 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pips: { flexDirection: 'row', gap: 5 },
  pip: { width: 9, height: 9, borderRadius: 5 },
  cues: { gap: 10 },
  cueRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cueLabel: { width: 56, lineHeight: 32 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  tableHead: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 26 },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 46, borderTopWidth: StyleSheet.hairlineWidth },
  riseCol: { width: 44, textAlign: 'right' },
  tierHead: { marginTop: 14, gap: 0 },
  tierRow: { minHeight: 42, gap: 0 },
  tierName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  tierCol: { width: 64, textAlign: 'right', fontVariant: ['tabular-nums'] },
  totalCol: { width: 56, textAlign: 'right' },
  inline: { flexDirection: 'row' },
  inlineCell: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  subLabel: { marginTop: 16 },
  program: { paddingBottom: 14 },
  programLast: { paddingBottom: 0 },
  programHead: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 10 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  adherence: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 12 },
  strip: { flexDirection: 'row', gap: 3 },
  stripCell: { flex: 1, height: 20, borderRadius: 3 },
  two: { flexDirection: 'row', gap: 24 },
  area: { paddingTop: 9, paddingBottom: 10 },
  areaHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7 },
  areaValue: { marginLeft: 'auto' },
  empty: { alignItems: 'center', paddingVertical: 36 },
  emptyBtn: { minHeight: 48, paddingHorizontal: 22, borderRadius: 999, justifyContent: 'center', marginTop: 16 },
});
