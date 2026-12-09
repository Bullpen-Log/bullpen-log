import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import { RADIUS, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { weekdayKo } from '~/home/plan-model';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { Sheet } from '~/workout/sheets';
import { RecordsRangeSheet } from './range-sheet';
import { StatsChart } from './stats-chart';
import {
  bucketSizeOf, compareSeries, korDay, periodLabel, recordsRange, spokenRange, statsLayout, statsOverview, statsPreview, statsRows, STATS_METRICS, tablePage, tableRowsPerPage,
  unbreakable,
  type BucketSize, type LatestWorkout, type RecordsPeriod, type RecordsPreset, type RecordsRange, type StatsBucket, type StatsMetric, type StatsOverview, type StatsRow, type StatsSeries,
} from './model';

const PRESETS: readonly RecordsPreset[] = ['7', '30', '90'];

const specOf = (metric: StatsMetric) => STATS_METRICS.find((m) => m.value === metric) ?? STATS_METRICS[0];

/** 지표 값 — 요약 · 표 · 그래프 · 읽어 주기가 같은 글을 쓴다(운동 시간은 다 더한 뒤 여기서만 반올림) */
export function formatMetric(metric: StatsMetric, value: number): string {
  const n = Math.round(value).toLocaleString('ko-KR');
  return metric === 'pitches' ? `${n}구` : metric === 'pitchSessions' ? `${n}회` : metric === 'workoutDays' ? `${n}일` : `${n}분`;
}
/** 관측 없는 칸은 '—'(0 이 아니다) */
export const metricCell = (metric: StatsMetric, value: number | null) => (value == null ? '—' : formatMetric(metric, value));

const yearOf = (key: string) => key.slice(0, 4);
const lastDayOf = (key: string) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).getUTCDate();
/** 칸 이름 — 해가 올해와 다르면 해를 붙인다. 온전한 달은 'YYYY년 M월', 잘린 칸 · 주는 'M월 D일 – D일' */
export function bucketLabel(b: Pick<StatsBucket, 'from' | 'to'>, size: BucketSize, today: string): string {
  const year = yearOf(b.from) !== yearOf(today) || yearOf(b.to) !== yearOf(today) ? `${yearOf(b.from)}년 ` : '';
  if (size === 'day' || b.from === b.to) return `${year}${korDay(b.from)} ${weekdayKo(b.from)}`;
  const sameMonth = b.from.slice(0, 7) === b.to.slice(0, 7);
  if (size === 'month' && sameMonth && b.from.endsWith('-01') && Number(b.to.slice(8)) === lastDayOf(b.to)) {
    return `${yearOf(b.from)}년 ${Number(b.from.slice(5, 7))}월`;
  }
  return `${year}${korDay(b.from)} – ${sameMonth ? `${Number(b.to.slice(8))}일` : korDay(b.to)}`;
}

/** 그래프 밑 짧은 이름(첫 · 끝 칸) */
const shortLabel = (b: Pick<StatsBucket, 'from'>, size: BucketSize) =>
  size === 'month' ? `${yearOf(b.from).slice(2)}.${Number(b.from.slice(5, 7))}` : `${Number(b.from.slice(5, 7))}.${Number(b.from.slice(8))}`;
/** 범례의 기간 — 'M.D – M.D'(해가 올해와 다르면 'YY. ') */
const spanText = ({ from, to }: RecordsRange, today: string) => {
  const show = (d: string) => `${yearOf(d) !== yearOf(today) ? `${yearOf(d).slice(2)}. ` : ''}${Number(d.slice(5, 7))}.${Number(d.slice(8))}`;
  return from === to ? show(from) : `${show(from)} – ${show(to)}`;
};

/**
 * 통계 위 고정 줄(RECORDS-STATS-COMPACT01) — 기간 하나. 고른 값이 글로 보이고, 누르면 그 자리에서 고르기가 펴진다(창을 겹쳐 띄우지 않는다).
 * 7일 · 30일 · 90일 · 직접 선택(시작 · 종료일 시트). 지표는 추세 카드 안에서 고른다.
 */
export function StatsControls({ today, period, onPeriod, c }: {
  today: string;
  period: RecordsPeriod;
  onPeriod: (value: RecordsPeriod) => void;
  c: Palette;
}) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const range = recordsRange(period, today);
  const custom = typeof period !== 'string';
  const periodText = periodLabel(period, today);
  return (
    <View style={[styles.controls, { backgroundColor: c.page, borderBottomColor: c.line }]}>
      <View style={styles.controlRow}>
        <DropButton label={unbreakable(periodText)} spoken={`기간 ${periodText}`} open={open} onPress={() => setOpen((v) => !v)} c={c} />
      </View>
      {open ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="기간" style={styles.choices}>
          {PRESETS.map((value) => (
            <Choice key={value} label={`${value}일`} on={period === value} c={c} onPress={() => { onPeriod(value); setOpen(false); }} />
          ))}
          <Choice label="직접 선택" on={custom} c={c} onPress={() => setPicking(true)} />
        </View>
      ) : null}
      {picking ? (
        <RecordsRangeSheet initial={range} today={today} c={c} onClose={() => setPicking(false)}
          onApply={(value) => { setPicking(false); setOpen(false); onPeriod(value); }} />
      ) : null}
    </View>
  );
}

function DropButton({ label, spoken, open, onPress, c }: { label: string; spoken: string; open: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint="눌러서 바꾸기" accessibilityState={{ expanded: open }} onPress={onPress}
      style={[styles.drop, { backgroundColor: c.card, borderColor: open ? withAlpha(c.link, 0.55) : c.line }]}>
      <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, styles.dropText, { color: c.ink }]}>{label}</Text>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
    </Press>
  );
}

/** 고르기 한 칸 — 고른 칸은 체크 · 굵은 글 · 옅은 바탕(색만으로 가르지 않는다) */
export function Choice({ label, on, onPress, c }: { label: string; on: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press select selected={on} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={[styles.choice, { backgroundColor: on ? c.skyTint : 'transparent', borderColor: on ? withAlpha(c.link, 0.45) : c.line }]}>
      {on ? <Icon name="check" size={14} color={c.link} /> : null}
      <Text maxFontSizeMultiplier={1.6} style={{ color: on ? c.link : c.ink, fontSize: 15, fontWeight: on ? '700' : '500' }}>{label}</Text>
    </Press>
  );
}

/** 비교의 이전 기간 상태 — 끔 · 받는 중 · 실패 · 관측 없음 · 있음 */
type PriorState = 'off' | 'loading' | 'failed' | 'empty' | 'ready';
const emptyText = (metric: StatsMetric) => (metric === 'workoutMinutes' ? '운동 시간 없음' : metric === 'workoutDays' ? '운동 기록 없음' : '투구 기록 없음');

/**
 * 통계 본문(RECORDS-STATS-COMPACT01) — 기간 요약 한 장 → 추세 카드 하나. 기록을 하나씩 늘어놓지 않아 기록이 많아도 길이가 그대로다.
 * 요약과 그래프 · 표는 같은 관측 규칙(statsOverview · compareSeries)에서 나온다. 원래 기록은 캘린더가 보여 준다(최근 운동 줄이 그날로 연다).
 */
export function RecordsStats({
  items, error, today, period, metric, onMetric, compare, onCompare, priorItems, priorError, onPriorRetry, onRetry, onOpenWorkout, c,
}: {
  items: readonly RecordItem[] | null;
  error: string | null;
  today: string;
  period: RecordsPeriod;
  metric: StatsMetric;
  onMetric: (value: StatsMetric) => void;
  compare: boolean;
  onCompare: (on: boolean) => void;
  /** 이전 기간 기록(비교를 켰을 때만 받는다) — 받는 중이면 null */
  priorItems: readonly RecordItem[] | null;
  priorError: string | null;
  onPriorRetry: () => void;
  onRetry: () => void;
  /** 최근 운동 줄 — 캘린더의 그날 · 그 기록으로. 그 상세를 못 여는 계정(트레이닝 첫 설정 · 출시 잠금 · 아직 모름)이면 null — 줄을 감춘다 */
  onOpenWorkout: ((latest: LatestWorkout) => void) | null;
  c: Palette;
}) {
  const range = recordsRange(period, today);
  const { from, to } = range;
  const size = bucketSizeOf(period, range);
  const overview = useMemo(() => (items ? statsOverview(items, { from, to }) : null), [items, from, to]);
  const cmp = useMemo(() => (items ? compareSeries(items, compare ? priorItems : null, { from, to }, size, metric) : null), [items, compare, priorItems, from, to, size, metric]);

  if (error) {
    return (
      <Press accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} style={styles.state}>
        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{error}</Text>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
      </Press>
    );
  }
  if (!overview || !cmp) return <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />;
  const layout = statsLayout(overview.state, compare);
  return (
    <>
      <OverviewCard overview={overview} onOpenWorkout={onOpenWorkout} onCompare={layout.compareEntry ? () => onCompare(true) : null} c={c} />
      {layout.trend ? (
        <TrendCard cmp={cmp} range={{ from, to }} size={size} today={today} metric={metric} onMetric={onMetric}
          compare={compare} onCompare={onCompare} priorItems={priorItems} priorError={priorError} onPriorRetry={onPriorRetry} c={c} />
      ) : null}
    </>
  );
}

/** 기간 요약 — 투구 · 운동이 먼저, 있을 때만 암케어 · 드릴 한 줄 · 체크인 날 수 · 최근 운동. 기록 수와 상관없이 줄 수가 정해져 있다 */
function OverviewCard({ overview: o, onOpenWorkout, onCompare, c }: {
  overview: StatsOverview;
  onOpenWorkout: ((latest: LatestWorkout) => void) | null;
  /** 비교를 끈 빈 상태 — 추세 카드가 없으니 비교를 여기서 켠다(켜면 추세 카드가 그 자리를 맡는다) */
  onCompare: (() => void) | null;
  c: Palette;
}) {
  const surface = [styles.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }];
  const compareEntry = onCompare ? (
    <Press accessibilityRole="switch" accessibilityLabel="이전 기간과 비교" accessibilityState={{ checked: false }} onPress={onCompare}
      style={[styles.latest, { borderTopColor: c.line }]}>
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.latestText, { color: c.ink }]}>이전 기간과 비교</Text>
      <View style={[styles.compare, { borderColor: c.line }]}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.ink }]}>비교</Text>
      </View>
    </Press>
  ) : null;
  if (o.state === 'empty') {
    return (
      <View style={surface}>
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>기간 기록 없음</Text>
        {compareEntry}
      </View>
    );
  }
  const checkin = o.checkinDays ? (
    <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{`체크인 ${o.checkinDays}일`}</Text>
  ) : null;
  if (o.state === 'checkinOnly' || o.state === 'noActivity') {
    return (
      <View style={surface}>
        {checkin}
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.muted }]}>투구·운동 기록 없음</Text>
        {compareEntry}
      </View>
    );
  }
  const pitchText = o.pitch.sessions ? `${o.pitch.balls.toLocaleString('ko-KR')}구 · ${o.pitch.sessions}회` : null;
  const workoutText = o.workout.days ? `${o.workout.days}일${o.workout.sets ? ` · ${o.workout.sets.toLocaleString('ko-KR')}세트` : ''}` : null;
  const extra = [o.armcareDays ? `암케어 ${o.armcareDays}일` : null, o.drillDays ? `드릴 ${o.drillDays}일` : null].filter(Boolean).join(' · ');
  const latest = o.latestWorkout;
  const latestText = latest ? (latest.names.length ? latest.names.join(' · ') : `${korDay(latest.date)} 운동`) : null;
  return (
    <View style={surface}>
      <Total label="투구" value={pitchText} spoken={pitchText ? `투구 ${o.pitch.balls}구, ${o.pitch.sessions}회` : '투구 기록 없음'} c={c} />
      <Total label="운동" value={workoutText} spoken={workoutText ? `운동 ${o.workout.days}일${o.workout.sets ? `, ${o.workout.sets}세트` : ''}` : '운동 기록 없음'} c={c} />
      {extra || checkin ? (
        <View style={styles.secondary}>
          {extra ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{extra}</Text> : null}
          {checkin}
        </View>
      ) : null}
      {latest && latestText && onOpenWorkout ? (
        <Press accessibilityRole="button" accessibilityLabel={`최근 운동 ${korDay(latest.date)}, ${latestText}`} accessibilityHint="캘린더에서 그날 운동 열기"
          onPress={() => onOpenWorkout(latest)} style={[styles.latest, { borderTopColor: c.line }]}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>최근 운동</Text>
          <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.latestText, { color: c.ink }]}>{latestText}</Text>
          <Icon name="chevron-right" size={15} color={c.muted} />
        </Press>
      ) : null}
    </View>
  );
}

function Total({ label, value, spoken, c }: { label: string; value: string | null; spoken: string; c: Palette }) {
  return (
    <View accessible accessibilityLabel={spoken} style={styles.total}>
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink }]}>{label}</Text>
      {value
        ? <Text maxFontSizeMultiplier={1.5} style={[styles.totalValue, { color: c.ink }]}>{value}</Text>
        : <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.muted }]}>기록 없음</Text>}
    </View>
  );
}

type Compared = ReturnType<typeof compareSeries>;

/** 추세 카드 — 지표 하나 · 비교 하나 · 그래프 · 숫자 한 줄 · 표 보기. 지표를 바꿔도 기간은 그대로 */
function TrendCard({ cmp, range, size, today, metric, onMetric, compare, onCompare, priorItems, priorError, onPriorRetry, c }: {
  cmp: Compared; range: RecordsRange; size: BucketSize; today: string; metric: StatsMetric; onMetric: (value: StatsMetric) => void;
  compare: boolean; onCompare: (on: boolean) => void; priorItems: readonly RecordItem[] | null; priorError: string | null; onPriorRetry: () => void; c: Palette;
}) {
  const [choosing, setChoosing] = useState(false);
  const [table, setTable] = useState(false);
  const spec = specOf(metric);
  const priorState: PriorState = !compare ? 'off'
    : priorError && !priorItems ? 'failed'
    : !cmp.prior ? 'loading'
    : cmp.prior.total == null ? 'empty' : 'ready';
  const shownPrior = priorState === 'ready' ? cmp.prior : null;
  /* 표 줄은 그래프와 같은 칸 · 같은 값 — 이전 칸은 관측이 있을 때만 붙인다(없으면 짝 없이 '이전 기간 기록 없음') */
  const rows = statsRows(cmp.series, shownPrior);
  const recent = statsPreview(rows, 1)[0] ?? null;
  const format = (value: number) => formatMetric(metric, value);
  const hasChart = cmp.series.total != null || shownPrior != null;
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
      <View style={styles.cardHead}>
        <DropButton label={spec.label} spoken={`지표 ${spec.label}`} open={choosing} onPress={() => setChoosing((v) => !v)} c={c} />
        <Press accessibilityRole="switch" accessibilityLabel="이전 기간과 비교" accessibilityState={{ checked: compare }} onPress={() => onCompare(!compare)}
          style={[styles.compare, { backgroundColor: compare ? c.skyTint : 'transparent', borderColor: compare ? withAlpha(c.link, 0.45) : c.line }]}>
          {compare ? <Icon name="check" size={14} color={c.link} /> : null}
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: compare ? c.link : c.ink }]}>비교</Text>
        </Press>
      </View>
      {choosing ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="지표" style={styles.choices}>
          {STATS_METRICS.map((m) => (
            <Choice key={m.value} label={m.label} on={metric === m.value} c={c} onPress={() => { onMetric(m.value); setChoosing(false); }} />
          ))}
        </View>
      ) : null}

      {compare ? (
        <View style={styles.legend}>
          <LegendItem swatch="current" label="선택 기간" span={spanText(range, today)} spokenSpan={spokenRange(range)} value={cmp.series.total == null ? emptyText(metric) : format(cmp.series.total)} line={spec.chart === 'line'} c={c} />
          <LegendItem swatch="prior" label="이전 기간" span={spanText(cmp.priorRange, today)} spokenSpan={spokenRange(cmp.priorRange)} value={shownPrior?.total == null ? null : format(shownPrior.total)} line={spec.chart === 'line'} c={c} />
          {priorState === 'loading' ? (
            <View accessible accessibilityLabel="이전 기간 불러오는 중" style={styles.priorState}>
              <ActivityIndicator size="small" color={c.muted} />
            </View>
          ) : priorState === 'failed' ? (
            <Press accessibilityRole="button" accessibilityLabel="이전 기간 다시 불러오기" onPress={onPriorRetry} style={styles.priorState}>
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>이전 기간을 불러오지 못했어요</Text>
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>다시 시도</Text>
            </Press>
          ) : priorState === 'empty' ? (
            <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.priorState, { color: c.muted }]}>이전 기간 기록 없음</Text>
          ) : null}
        </View>
      ) : cmp.series.total != null ? (
        /* 기간 값 — 요약에 이미 큰 숫자로 있으니 작게, 그래프 바로 위 */
        <Text accessible accessibilityLabel={`${spec.label} 합계 ${format(cmp.series.total)}${recent ? `, 최근 ${bucketLabel(recent.current, size, today)} ${metricCell(metric, recent.current.value)}` : ''}`}
          maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>
          {`합계 `}<Text style={[TYPE.numInline, { color: c.ink }]}>{unbreakable(format(cmp.series.total))}</Text>
          {recent ? `  ·  최근 ${bucketLabel(recent.current, size, today)} ` : ''}
          {recent ? <Text style={[TYPE.numInline, { color: c.ink }]}>{unbreakable(metricCell(metric, recent.current.value))}</Text> : null}
        </Text>
      ) : null}

      {hasChart ? (
        <StatsChart
          series={cmp.series} prior={shownPrior} spec={spec} format={format} c={c}
          firstLabel={shortLabel(cmp.series.buckets[0], size)} lastLabel={shortLabel(cmp.series.buckets[cmp.series.buckets.length - 1], size)}
        />
      ) : (
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>{emptyText(metric)}</Text>
      )}
      {rows.length ? (
        <Press accessibilityRole="button" accessibilityLabel={`${spec.label} 표 보기, ${rows.length}줄`} onPress={() => setTable(true)} style={styles.tableBtn}>
          <Icon name="list" size={15} color={c.link} />
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>표 보기</Text>
        </Press>
      ) : null}
      {table ? (
        <StatsTableSheet onClose={() => setTable(false)} rows={rows} series={cmp.series} prior={shownPrior} size={size} today={today} metric={metric} c={c} />
      ) : null}
    </View>
  );
}

function LegendItem({ swatch, label, span, spokenSpan, value, line, c }: { swatch: 'current' | 'prior'; label: string; span: string; spokenSpan: string; value: string | null; line: boolean; c: Palette }) {
  const prior = swatch === 'prior';
  return (
    <View accessible accessibilityLabel={`${label} ${spokenSpan}${value ? `, ${value}` : ''}`} style={styles.legendItem}>
      {/* 그래프와 같은 모양 — 선택: 채운 막대 · 실선, 이전: 점선 */}
      {prior ? (
        <View style={[styles.legendLine, { borderColor: line ? c.muted : withAlpha(c.ink, 0.72), borderStyle: 'dashed' }]} />
      ) : line ? (
        <View style={[styles.legendLine, { borderColor: c.link, borderStyle: 'solid' }]} />
      ) : (
        <View style={[styles.legendBox, { backgroundColor: c.link }]} />
      )}
      <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.legendText, { color: c.ink }]}>
        {label}<Text style={{ color: c.muted }}>{`  ${unbreakable(span)}`}</Text>{value ? <Text style={TYPE.numInline}>{`  ${unbreakable(value)}`}</Text> : null}
      </Text>
    </View>
  );
}

/** 칸 한 줄 — 비교 중엔 이전 칸(민 날짜)과 값을 아래에. 관측 없는 쪽은 '—' */
function RowLine({ row, size, today, metric, compare, c }: { row: StatsRow; size: BucketSize; today: string; metric: StatsMetric; compare: boolean; c: Palette }) {
  const label = bucketLabel(row.current, size, today);
  const priorLabel = row.prior ? bucketLabel(row.prior, size, today) : null;
  const spoken = `${label}, ${row.current.value == null ? '기록 없음' : formatMetric(metric, row.current.value)}`
    + (compare && row.prior ? `. 이전 기간 ${priorLabel}, ${row.prior.value == null ? '기록 없음' : formatMetric(metric, row.prior.value)}` : '');
  return (
    <View accessible accessibilityLabel={spoken} style={styles.rowLine}>
      <View style={styles.rowMain}>
        <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.rowLabel, { color: c.ink }]}>{unbreakable(label)}</Text>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, TYPE.numInline, { color: row.current.value == null ? c.muted : c.ink }]}>{metricCell(metric, row.current.value)}</Text>
      </View>
      {compare && row.prior ? (
        <View style={styles.rowMain}>
          <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.rowLabel, { color: c.muted }]}>{`이전 ${unbreakable(priorLabel ?? '')}`}</Text>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{metricCell(metric, row.prior.value)}</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * 표 보기 — 관측된 칸 전부(비교 중엔 한쪽만 있어도 남김), 최근 칸이 위. 한 쪽에 많아야 6줄(짧은 화면 · 큰 글씨면 더 적게),
 * 이전 · 다음으로 쪽을 바꿔 끼운다(이어 붙이지 않는다). 그래프와 같은 칸 · 같은 값. 시트를 열 때마다 첫 쪽부터.
 */
function StatsTableSheet({ onClose, rows, series, prior, size, today, metric, c }: {
  onClose: () => void; rows: StatsRow[]; series: StatsSeries; prior: StatsSeries | null; size: BucketSize; today: string; metric: StatsMetric; c: Palette;
}) {
  const { height, fontScale } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const spec = specOf(metric);
  const view = tablePage(rows, page, tableRowsPerPage(height, fontScale, !!prior));
  const go = (next: number) => setPage(Math.min(view.pages - 1, Math.max(0, next)));
  const footer = view.pages > 1 ? (
    <View style={styles.pager}>
      <Press accessibilityRole="button" accessibilityLabel="이전 쪽" accessibilityState={{ disabled: view.page === 0 }} disabled={view.page === 0}
        onPress={() => go(view.page - 1)} style={[styles.pageBtn, view.page === 0 && styles.pageOff]}>
        <Icon name="chevron-left" size={16} color={c.link} />
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>이전</Text>
      </Press>
      <Text accessibilityLiveRegion="polite" accessibilityLabel={`${view.pages}쪽 중 ${view.page + 1}쪽`} maxFontSizeMultiplier={1.6}
        style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{`${view.page + 1} / ${view.pages}`}</Text>
      <Press accessibilityRole="button" accessibilityLabel="다음 쪽" accessibilityState={{ disabled: view.page >= view.pages - 1 }} disabled={view.page >= view.pages - 1}
        onPress={() => go(view.page + 1)} style={[styles.pageBtn, view.page >= view.pages - 1 && styles.pageOff]}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다음</Text>
        <Icon name="chevron-right" size={16} color={c.link} />
      </Press>
    </View>
  ) : undefined;
  return (
    <Sheet fit open onClose={onClose} title={`${spec.label} 표`} footer={footer} c={c}>
      <View accessible accessibilityLabel={`합계 ${metricCell(metric, series.total)}${prior ? `, 이전 기간 합계 ${metricCell(metric, prior.total)}` : ''}`}
        style={[styles.tableTotal, { borderBottomColor: c.line }]}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink }]}>합계</Text>
        <View style={styles.tableValues}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.tableTotalValue, { color: c.ink }]}>{metricCell(metric, series.total)}</Text>
          {prior ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{`이전 ${metricCell(metric, prior.total)}`}</Text> : null}
        </View>
      </View>
      {view.rows.map((r) => (
        <View key={r.current.from} style={[styles.tableRow, { borderBottomColor: c.line }]}>
          <RowLine row={r} size={size} today={today} metric={metric} compare={!!prior} c={c} />
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  controls: { paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, gap: 6 },
  controlRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  drop: { minHeight: 44, maxWidth: '100%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth },
  dropText: { flexShrink: 1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 13, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth },
  card: { borderRadius: RADIUS.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 10 },
  empty: { paddingVertical: 8, textAlign: 'center' },
  total: { minHeight: 32, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 },
  totalValue: { ...TYPE.num, fontSize: 22, letterSpacing: -0.5 },
  secondary: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2 },
  latest: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  latestText: { flex: 1 },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  compare: { minHeight: 44, minWidth: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 14, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth },
  legend: { gap: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  legendBox: { width: 12, height: 12, borderRadius: 3 },
  legendLine: { width: 16, height: 0, borderTopWidth: 2 },
  legendText: { flexShrink: 1 },
  priorState: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, minHeight: 44 },
  rowLine: { gap: 2, paddingVertical: 6 },
  rowMain: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 },
  rowLabel: { flexShrink: 1 },
  tableBtn: { minHeight: 44, alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 4 },
  tableTotal: { minHeight: 52, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 8 },
  tableValues: { alignItems: 'flex-end' },
  tableTotalValue: { ...TYPE.num, fontSize: 22 },
  tableRow: { borderBottomWidth: StyleSheet.hairlineWidth },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pageBtn: { minHeight: 44, minWidth: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 8 },
  pageOff: { opacity: 0.35 },
  state: { padding: 16, textAlign: 'center', alignItems: 'center', gap: 6 },
});
