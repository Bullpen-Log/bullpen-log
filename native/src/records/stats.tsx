import { type ReactNode, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, useReducedMotion } from 'react-native-reanimated';
import type { RecordItem } from '@/lib/records/day-records';
import type { ExerciseRange, ExerciseRangeSet } from '@/lib/workout/exercise-range';
import { RADIUS, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { CoachGlassPair, SMALL_TAB_BAR_CELL } from '~/coach/coach-glass';
import { GlassPress } from '~/shell/glass-press';
import { RecordsRangeSheet } from './range-sheet';
import { useCoachAttach } from '~/coach/attach-store';
import { statsAttachOf } from '~/coach/attach-model';
import { RECORDS_PATH } from '~/records/intent';
import { StatsPicker } from './stats-picker';
import { openExerciseDetail } from './exercise-sheet';
import { BodyPartsCard } from './body-parts';
import { StatsPlot } from './stats-chart';
import { changeMetric, deltaText, metricId, metricMenu, metricTitle, scopeList, spanLabel, type MetricId } from './compare-view';
import {
  korDay, periodLabel, priorRange, rangeDays, recordsRange, spokenRange, statsOverview, tablePage, tableRowsPerPage, unbreakable,
  type LatestWorkout, type RecordsPeriod, type RecordsRange, type StatsOverview,
} from './model';
import { round1, toWeight } from '@/lib/units';
import {
  BAND_OPTIONS, bucketWord, buildStatsChart, chartFiltered, compareOptions, DEFAULT_CHOICE, EXERCISE_MODE_LABEL, exerciseModes, exerciseRanking,
  groupOf, heldIndex, liftComparison, plotIdentity, presentScopes, presentSources, routinePair, SCOPE_LABEL, scopeTotals, secondaryControl,
  selectionKey, setDetail, shortDay, SOURCE_LABEL, tablePageFor, tableRowsFor, validCompare, type ChartSeries, type Companion,
  type ExerciseRank, type LiftEntry, type SpeedSource, type StatsChart, type StatsChoice, type TableRow, type Units,
} from './pitcher-stats';

const PERIOD_OPTIONS = [
  { value: '7', label: '7일' },
  { value: '30', label: '30일' },
  { value: '90', label: '90일' },
  { value: 'custom', label: '직접 선택' },
] as const;

/*
 * A plot, axis and readout that change identity (another unit, grid, layout, or graph ↔ table) swap together: the old layer leaves at
 * once — never an old axis under a new title, never two interactive layers — and the new one dissolves in. Same-identity updates move
 * their marks in place instead (stats-chart useTween). Reduce Motion: the result, immediately.
 */
const swapIn = FadeIn.duration(200).easing(Easing.out(Easing.quad));
/** The comparison legend draws in with its series (150–180 ms). */
const legendIn = FadeIn.duration(165).easing(Easing.out(Easing.quad));
/** The display region keeps one footprint — plot, table, ranking, empty and loading states all fit it. */
const DISPLAY_HEIGHT = 168;

/** The period control on the fixed Stats row. 7 · 30 · 90 days or a custom inclusive range. */
export function StatsControls({ today, period, onPeriod, c }: {
  today: string;
  period: RecordsPeriod;
  onPeriod: (value: RecordsPeriod) => void;
  c: Palette;
}) {
  const [picking, setPicking] = useState(false);
  const range = recordsRange(period, today);
  const custom = typeof period !== 'string';
  const periodText = periodLabel(period, today);
  return (
    <View style={styles.controls}>
      <StatsPicker title="기간" label={unbreakable(periodText)} spokenLabel={periodText} selected={custom ? 'custom' : period} options={PERIOD_OPTIONS} c={c}
        onSelect={value => value === 'custom' ? setPicking(true) : onPeriod(value)} />
      {picking ? (
        <RecordsRangeSheet initial={range} today={today} c={c} onClose={() => setPicking(false)}
          onApply={(value) => { setPicking(false); onPeriod(value); }} />
      ) : null}
    </View>
  );
}

export type ExerciseState = { data: ExerciseRange | null; error: string | null; loading: boolean; closed: boolean };

/**
 * SINKER-STATS-02 — exactly two surfaces: (A) the compact overview and (B) one fixed chart region. Neither grows with the record count.
 * Every number on screen — overview, chart, readout, table and VoiceOver — comes from model.statsOverview / pitcher-stats.buildStatsChart.
 */
export function RecordsStats({
  items, error, today, period, choice, onChoice, compare, onCompare, onFocusComparison, priorItems, priorError, onPriorRetry, onRetry, onOpenWorkout, onOpenDay,
  exercise, priorExercise, onExerciseRetry, exercisesAvailable, units, c,
}: {
  items: readonly RecordItem[] | null;
  error: string | null;
  today: string;
  period: RecordsPeriod;
  choice: StatsChoice;
  onChoice: (next: StatsChoice) => void;
  compare: Companion | null;
  onCompare: (next: Companion | null) => void;
  onFocusComparison: (y: number) => void;
  priorItems: readonly RecordItem[] | null;
  priorError: string | null;
  onPriorRetry: () => void;
  onRetry: () => void;
  /** 최근 운동 — opens that exact saved workout through the Records flow; null when the detail is not accessible (no dead link). */
  onOpenWorkout: ((latest: LatestWorkout) => void) | null;
  /** The small detail affordance for a selected day — opens that Calendar day. */
  onOpenDay: (date: string, category: 'pitch' | 'training', recordId?: string) => void;
  exercise: ExerciseState;
  priorExercise: ExerciseState;
  onExerciseRetry: () => void;
  /** 운동별 기록 needs the saved-workout detail access (training release + setup) — otherwise the menu row is not shown. */
  exercisesAvailable: boolean;
  units: Units;
  c: Palette;
}) {
  const range = recordsRange(period, today);
  const { from, to } = range;
  const overview = useMemo(() => (items ? statsOverview(items, { from, to }) : null), [items, from, to]);
  /* the eligible exercises stay available for the whole 운동별 기록 metric — ranking and detail alike */
  const rank = useMemo(() => (choice.metric === 'exercise' ? exerciseRanking(exercise.data) : []), [choice.metric, exercise.data]);
  const speed = useMemo(() => {
    if (!items?.length) return null;
    const series = buildStatsChart({ items, priorItems: null, period, today, units, choice: { ...DEFAULT_CHOICE, metric: 'speed' }, compare: null }).primary;
    return series.total == null ? null : series.format(series.total);
  }, [items, period, today, units]);
  if (error) {
    return (
      <GlassPress c={c} accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} radius={14} style={styles.state}>
        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{error}</Text>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
      </GlassPress>
    );
  }
  if (!overview || !items) return <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />;
  const selectedExercise = choice.exercise;
  const previousRank = selectedExercise && compare === 'prior' && !rank.some(r => r.id === selectedExercise)
    ? exerciseRanking(priorExercise.data).find(r => r.id === selectedExercise) : null;
  const comparing = compare === 'prior';
  return (
    <>
      <OverviewCard overview={overview} speed={speed} onOpenWorkout={onOpenWorkout} c={c} active={metricId(choice)}
        comparing={comparing} onPick={(id) => onChoice(changeMetric(choice, id, true))} filtered={chartFiltered(choice)}
        exerciseSlot={choice.metric === 'exercise' && choice.exercise && (rank.length || previousRank)
          ? <ExercisePicker rank={rank} previous={previousRank?.title} data={exercise.data} choice={choice} onChoice={onChoice} c={c} /> : null} />
      {choice.metric === 'bodyParts' ? (
        <BodyPartsCard today={today} period={period} choice={choice} onChoice={onChoice} compare={compare} onCompare={onCompare}
          exercise={exercise} priorExercise={priorExercise} onExerciseRetry={onExerciseRetry} exercisesAvailable={exercisesAvailable} c={c} />
      ) : (
      <ChartCard key={from + to} rank={rank} items={items} priorItems={priorItems} priorError={priorError} onPriorRetry={onPriorRetry} today={today} period={period}
        choice={choice} onChoice={onChoice} compare={compare} onCompare={onCompare} onFocusComparison={onFocusComparison} onOpenDay={onOpenDay}
        exercise={exercise} priorExercise={priorExercise} onExerciseRetry={onExerciseRetry} exercisesAvailable={exercisesAvailable}
        units={units} c={c} />
      )}
    </>
  );
}

function OverviewCard({ overview: o, speed, onOpenWorkout, exerciseSlot, active, onPick, filtered, comparing, c }: {
  overview: StatsOverview; speed: string | null; active: MetricId; onPick: (id: MetricId) => void;
  filtered: boolean; comparing: boolean; onOpenWorkout: ((latest: LatestWorkout) => void) | null;
  exerciseSlot: ReactNode; c: Palette;
}) {
  const latest = o.latestWorkout;
  const latestText = latest ? (latest.names.length ? latest.names.join(' · ') : `${korDay(latest.date)} 운동`) : null;
  const tiles: [MetricId, string | null][][] = [
    [['volume', o.pitch.sessions ? `${o.pitch.balls.toLocaleString('ko-KR')}구` : null],
      ['sessions', o.pitch.sessions ? `${o.pitch.sessions}회` : null], ['speed', speed]],
    [['workout', o.workout.days ? `${o.workout.days}일` : null],
      ['armcare', o.armcareDays ? `${o.armcareDays}일` : null], ['drill', o.drillDays ? `${o.drillDays}일` : null]],
  ];
  return (
    <View style={[styles.card, styles.overview, { backgroundColor: c.card, boxShadow: c.float }]}>
      {filtered || o.state === 'empty' ? (
        <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { marginHorizontal: 8, color: c.muted }]}>{o.state === 'empty' ? '기간 기록 없음' : '전체 기록'}</Text>
      ) : null}
      {tiles.map((row) => (
        <View key={row[0][0]} style={styles.tiles}>
          {row.map(([id, value]) => {
            const selected = active === id && !filtered;
            const label = metricTitle(id);
            return (
              <Press key={id} accessibilityRole="button" accessibilityLabel={`${label}, ${value ?? '기록 없음'}`}
                accessibilityState={{ selected }} accessibilityHint={label + ' 전체 기록 보기'} onPress={() => onPick(id)}
                style={[styles.tile, selected && { backgroundColor: c.skyTint }]}>
                <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: selected ? c.link : c.muted }]}>{label}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4} style={[TYPE.numInline, styles.tileValue, { color: c.ink }]}>
                  {value ?? '–'}
                </Text>
              </Press>
            );
          })}
        </View>
      ))}
      {!comparing && (o.workout.sets || o.checkinDays) ? (
        <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: c.muted, marginHorizontal: 8, paddingVertical: 4 }]}>
          {[o.workout.sets ? `운동 ${o.workout.sets}세트` : null, o.checkinDays ? `체크인 ${o.checkinDays}일` : null].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      {exerciseSlot ?? (!comparing && latest && latestText && onOpenWorkout ? (
        /* 카드 안의 한 줄(선으로만 나뉨) — 밝은 유리 상자는 카드색과 어긋났다(2026-12-17 김민) */
        <Press accessibilityRole="button" accessibilityLabel={`최근 운동 ${korDay(latest.date)}, ${latestText}`} accessibilityHint="캘린더에서 그날 운동 열기"
          onPress={() => onOpenWorkout(latest)} style={[styles.latest, styles.latestLine, { borderTopColor: c.line }]}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>최근 운동</Text>
          <Text lineBreakStrategyIOS="hangul-word" numberOfLines={2} maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.latestText, { color: c.ink }]}>{latestText}</Text>
          <Icon name="chevron-right" size={16} color={c.muted} />
        </Press>
      ) : null)}
    </View>
  );
}

/**
 * The selected exercise, named in full and switchable in place. Picking another exercise keeps 운동별 기록 on the same chart, selects a
 * measure that exists for it (firstMode) and — because the choice changes — clears the selected bucket.
 */
function ExercisePicker({ rank, data, previous, choice, onChoice, c }: { rank: ExerciseRank[]; previous?: string; data: ExerciseRange | null; choice: StatsChoice; onChoice: (next: StatsChoice) => void; c: Palette }) {
  if (previous && !rank.length) return <Text style={[TYPE.body, { color: c.ink }]}>{previous}</Text>;
  const name = previous ?? rank.find((r) => r.id === choice.exercise)?.title ?? data?.exercises.find(ex => ex.id === choice.exercise)?.title ?? '운동 선택';
  const id = choice.exercise;
  return (
    <View style={styles.pickRow}>
    <View style={styles.pickMain}>
    <StatsPicker title="운동 선택" selected={choice.exercise} minWidth={240}
      options={rank.map((r) => ({ value: r.id, label: r.sets ? `${r.title} · ${r.sets}세트` : `${r.title} · 체크 ${r.checkDays}일` }))}
      onSelect={(id) => { if (id !== choice.exercise) onChoice({ ...choice, exercise: id, exerciseMode: firstMode(data, id) }); }} c={c}
      trigger={(open, expanded) => (
        <GlassPress c={c} accessibilityRole="button" accessibilityLabel={`선택한 운동 ${name}`} accessibilityHint="다른 운동 고르기" accessibilityState={{ expanded }}
          onPress={open} radius={14} style={styles.latest}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>운동</Text>
          <Text lineBreakStrategyIOS="hangul-word" numberOfLines={2} maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.latestText, { color: c.ink, fontWeight: '600' }]}>{name}</Text>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={15} color={c.muted} />
        </GlassPress>
      )} />
    </View>
    {/* 고른 운동의 상세(기록 탭 날짜 기록의 운동 이름과 같은 시트) */}
    {id ? (
      <GlassPress c={c} accessibilityRole="button" accessibilityLabel={`${name} 기록 보기`} onPress={() => openExerciseDetail({ id, title: name })} radius={14} style={styles.detailOpen}>
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.buttonCompact, { color: c.link }]}>기록</Text>
        <Icon name="chevron-right" size={14} color={c.link} />
      </GlassPress>
    ) : null}
    </View>
  );
}

function SummaryPair({ chart, today, c }: { chart: StatsChart; today: string; c: Palette }) {
  const { width, height, fontScale } = useWindowDimensions();
  if (!chart.secondary || !chart.priorRange) return null;
  const range = { from: chart.slots[0].from, to: chart.slots[chart.slots.length - 1].to };
  const before = chart.secondary;
  const after = chart.primary;
  const show = (s: ChartSeries) => s.total == null ? (s.rest.some(Boolean) ? '휴식 기록' : '기록 없음') : s.format(s.total);
  const long = Math.max(show(before).length, show(after).length, chart.delta?.length ?? 0) > 7;
  const rows = fontScale >= 1.25 || width < 355 || long || spanLabel(chart.priorRange, today).length > 11;
  const compactRows = rows && height <= 720 && width >= 355 && !long && spanLabel(chart.priorRange, today).length <= 11;
  const item = (s: ChartSeries, dates: RecordsRange, label: string, color: string) => {
    const n = s.totalWord === '평균' && s.total != null ? ` · ${s.samples.reduce((a, b) => a + b, 0)}회` : '';
    return (
      <View accessible accessibilityLabel={`${label} ${spokenRange(dates)}, ${show(s)}${n}`} style={rows ? styles.summaryRow : styles.summaryCol}>
        <View style={styles.labelLine}>
          {s.mark === 'dot' ? <View style={[styles.legendLine, { borderColor: color, borderStyle: s === before ? 'dashed' : 'solid' }]} />
            : <View style={[styles.swatch, { backgroundColor: color }]} />}
          <Text maxFontSizeMultiplier={compactRows ? 1.2 : 1.4} style={[TYPE.sub, { color }]}>{label + n}</Text>
        </View>
        {rows ? <Text maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit style={[TYPE.sub, TYPE.numInline, styles.summaryDate, { color: c.muted }]}>{spanLabel(dates, today)}</Text> : null}
        <Text maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit style={[TYPE.numInline, styles.summaryValue, { color: c.ink }, rows && styles.summaryEnd]}>{show(s)}</Text>
        {!rows ? <Text maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{spanLabel(dates, today)}</Text> : null}
      </View>
    );
  };
  const totals = <>{item(before, chart.priorRange, '직전', c.muted)}{item(after, range, '선택', c.link)}</>;
  return (
    <View style={rows && !compactRows ? styles.summaryStack : styles.summaryPair}>
      {compactRows ? <View style={styles.summaryCol}>{totals}</View> : totals}
      {chart.delta ? (
        <View style={[styles.difference, { backgroundColor: c.skyTint }, rows && !compactRows && { alignSelf: 'flex-end' }]}>
          <Text accessibilityLabel={'차이 ' + chart.delta} maxFontSizeMultiplier={compactRows ? 1.2 : 1.4} style={[TYPE.buttonCompact, TYPE.numInline, { color: c.link }]}>{chart.delta}</Text>
        </View>
      ) : null}
    </View>
  );
}

function PitchFilters({ items, prior, range, choice, onChoice, c }: {
  items: readonly RecordItem[]; prior: readonly RecordItem[] | null; range: RecordsRange;
  choice: StatsChoice; onChoice: (choice: StatsChoice) => void; c: Palette;
}) {
  const control = secondaryControl(choice);
  const prev = priorRange(range);
  if (control === 'band') {
    const sources = [...new Set<SpeedSource>(['all', ...presentSources(items, range), ...presentSources(prior ?? [], prev), choice.source])];
    return (
      <View style={styles.exerciseRow}>
        {sources.length > 1 ? (
          <StatsPicker<SpeedSource> title="기록 종류" label={choice.source === 'all' ? '종류 전체' : SOURCE_LABEL[choice.source]}
            selected={choice.source} options={sources.map(value => ({ value, label: SOURCE_LABEL[value] }))}
            onSelect={source => onChoice({ ...choice, source })} c={c} />
        ) : null}
        <StatsPicker title="강도" label={`강도 ${BAND_OPTIONS.find(b => b.value === choice.band)?.label}`} selected={choice.band}
          options={BAND_OPTIONS} onSelect={band => onChoice({ ...choice, band })} c={c} />
      </View>
    );
  }
  if (control !== 'scope') return null;
  const scopes = scopeList(presentScopes(items, range), presentScopes(prior ?? [], prev), choice.scope);
  if (scopes.length < 2) return null;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="투구 종류" style={[styles.chips, { backgroundColor: c.skyTint }]}>
      {scopes.map(scope => {
        const selected = choice.scope === scope;
        return (
          <Press key={scope} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={SCOPE_LABEL[scope]}
            style={[styles.chip, selected && { backgroundColor: c.card }]}
            onPress={() => onChoice({ ...choice, scope: selected ? 'all' : scope })}>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.buttonCompact, { color: selected ? c.link : c.ink }]}>{SCOPE_LABEL[scope]}</Text>
          </Press>
        );
      })}
    </View>
  );
}

function Breakdown({ items, prior, range, c }: {
  items: readonly RecordItem[]; prior: readonly RecordItem[] | null; range: RecordsRange; c: Palette;
}) {
  const prev = priorRange(range);
  const now = presentScopes(items, range);
  const then = presentScopes(prior ?? [], prev);
  const totals = scopeTotals(items, range);
  const last = scopeTotals(prior ?? [], prev);
  const parts = scopeList(now, then, 'all').flatMap(scope => {
    if (scope === 'all') return [];
    const delta = deltaText(then.includes(scope) ? last[scope] : null, now.includes(scope) ? totals[scope] : null);
    const value = prior ? delta : totals[scope].toLocaleString('ko-KR') + '구';
    return value ? [{ scope, value }] : [];
  });
  if (!parts.length) return null;
  return (
    <View style={[styles.exerciseRow, { columnGap: 12 }]}>
      {parts.map(({ scope, value }) => (
        <View key={scope} style={styles.labelLine}>
          {!prior ? <View style={[styles.swatch, { backgroundColor: withAlpha(c.link, scope === 'game' ? 1 : scope === 'bullpen' ? 0.58 : 0.3) }]} /> : null}
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{SCOPE_LABEL[scope] + ' ' + value}</Text>
        </View>
      ))}
    </View>
  );
}

function PairRow({ chart, row, today, c }: { chart: StatsChart; row: TableRow; today: string; c: Palette }) {
  const cell = (date: RecordsRange, value: string, color: string) => (
    <View style={styles.pairCell}>
      <Text maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{spanLabel(date, today)}</Text>
      <Text maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit style={[TYPE.body, TYPE.numInline, { color }]}>{value}</Text>
    </View>
  );
  if (!chart.priorSlots) return null;
  const days = rangeDays(chart.slots[row.index]);
  return (
    <View style={styles.pairRow} accessible accessibilityLabel={row.spoken}>
      {cell(chart.priorSlots[row.index], row.secondary === '—' || !row.secondary ? '기록 없음' : row.secondary, c.muted)}
      {cell(chart.slots[row.index], row.primary, c.link)}
      <View style={styles.changeCell}>
        {chart.size !== 'day' ? <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: c.muted }]}>{days}일</Text> : null}
        <Text maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit style={[TYPE.buttonCompact, TYPE.numInline, { color: c.ink }]}>{row.delta ?? '–'}</Text>
      </View>
    </View>
  );
}

/* ---------------- B. chart region ---------------- */

function ChartCard({ rank, items, priorItems, priorError, onPriorRetry, today, period, choice, onChoice, compare, onCompare, onFocusComparison, onOpenDay, exercise, priorExercise, onExerciseRetry, exercisesAvailable, units, c }: {
  rank: ExerciseRank[];
  items: readonly RecordItem[];
  priorItems: readonly RecordItem[] | null;
  priorError: string | null;
  onPriorRetry: () => void;
  today: string;
  period: RecordsPeriod;
  choice: StatsChoice;
  onChoice: (next: StatsChoice) => void;
  compare: Companion | null;
  onCompare: (next: Companion | null) => void;
  onFocusComparison: (y: number) => void;
  onOpenDay: (date: string, category: 'pitch' | 'training', recordId?: string) => void;
  exercise: ExerciseState;
  priorExercise: ExerciseState;
  onExerciseRetry: () => void;
  exercisesAvailable: boolean;
  units: Units;
  c: Palette;
}) {
  const reduceMotion = useReducedMotion();
  const { fontScale, height } = useWindowDimensions();
  const [table, setTable] = useState(false);
  const active = validCompare(choice, compare);
  /* 코치에 물을 때 붙일 통계(COACH-UX-135 4) — 고른 측정 · 거른 것 · 기간 · 날 수/세션 수만. 수치 · 화면 자료는 보내지 않는다 */
  useCoachAttach(statsAttachOf(choice, recordsRange(period, today)), RECORDS_PATH);
  // Only a user's explicit comparison tap brings the analysis card into view, never a scrub or data refresh.
  const focusPending = useRef(false);
  const [daily, setDaily] = useState(false);
  const startComparison = () => {
    focusPending.current = true;
    setDaily(false);
    onCompare('prior');
  };
  const comparing = active === 'prior';
  const compact = comparing && height <= 720;
  const range = recordsRange(period, today);
  const days = rangeDays(range);
  const showRoutines = !active && choice.metric === 'recovery' && days <= 7;
  const chart = useMemo(() => (showRoutines ? routinePair : buildStatsChart)({
    items, priorItems, period, today, choice, compare: active, daily, units, exercise: exercise.data, priorExercise: priorExercise.data,
  }), [items, priorItems, period, today, choice, active, daily, units, exercise.data, priorExercise.data, showRoutines]);
  /*
   * Selection is transient and shared by plot and table. It is remembered by its bucket dates, so graph ↔ table and metric or filter
   * switches on the same grid keep the selected date; a grid without that bucket simply has no selection.
   */
  const [selKey, setSelKey] = useState<string | null>(null);
  const selected = heldIndex(selKey, chart.slots);
  const select = (i: number | null) => setSelKey(selectionKey(chart.slots, i));
  const identity = plotIdentity(chart, table);
  const readIdentity = plotIdentity(chart, false);

  const ranking = choice.metric === 'exercise' && !choice.exercise;
  const companion = compareOptions(choice).find(o => o.value !== 'prior');
  const selectedRow = comparing && selected != null ? tableRowsFor(chart, selected).find(row => row.index === selected) : undefined;
  const exerciseNeeded = choice.metric === 'exercise';
  const exerciseLoading = exerciseNeeded && (exercise.loading || (!exercise.data && !exercise.error && !exercise.closed));
  const priorLoading = active === 'prior' && (choice.metric === 'exercise' ? priorExercise.loading : priorItems == null && !priorError);
  const priorFailed = active === 'prior' && (choice.metric === 'exercise' ? !!priorExercise.error : !!priorError && !priorItems);
  const readout = selected != null ? chart.readout(selected) : null;
  const daySlot = selected != null && !chart.grouped && chart.size === 'day' ? chart.slots[selected].from : null;
  /*
   * The small link opens only a resolvable record. A day bucket made of exactly one saved record offers that original record (pitch
   * session, rest, measurement, workout, 암케어 · 드릴); several records open that Calendar day under 투구 or 트레이닝. A weekly or monthly
   * aggregate stays an in-place range with no guessed original. 운동별 기록 opens the day's training (the exact sets when they vary).
   */
  const category: 'pitch' | 'training' = groupOf(choice.metric) === 'pitch' ? 'pitch' : 'training';
  const ids = selected != null && chart.recordIds ? chart.recordIds[selected] : [];
  const exInfo = choice.exercise ? exercise.data?.exercises.find((e) => e.id === choice.exercise) : undefined;
  const exSetsOfDay = exInfo && daySlot ? (exercise.data?.sets.filter((s) => s.exerciseId === exInfo.id && s.date === daySlot) ?? []) : [];
  const inexactSets = exSetsOfDay.length > 0 && !setDetail(exSetsOfDay, exInfo, units).exact;
  const dayTarget: { recordId?: string; label: string } | null = !daySlot ? null
    : choice.metric === 'exercise' ? (exSetsOfDay.length ? { label: inexactSets ? '원래 세트' : '그날' } : null)
    : ids.length === 1 ? { recordId: ids[0], label: '원래 기록' }
    : ids.length > 1 ? { label: '그날' } : null;

  const truncated = comparing && exerciseNeeded
    ? [priorExercise.data?.truncated && '직전', exercise.data?.truncated && '선택'].filter(Boolean).join('·') : '';
  const changeGrid = () => {
    const date = selected == null ? null : chart.slots[selected].to;
    setSelKey(!daily && date ? date + '|' + date : null);
    setDaily(!daily);
  };
  const tableToggle = !ranking && !chart.empty && !exerciseLoading;
  const displayKey = `${ranking ? 'rank' : ''}|${identity}|${exerciseNeeded ? `${exercise.closed}|${!!exercise.error}|${exerciseLoading}` : ''}|${chart.empty ?? ''}`;

  return (
    <View style={[styles.card, comparing && styles.comparing, compact && { gap: 4, paddingTop: 6 }, { backgroundColor: c.card, boxShadow: c.float }]}
      onLayout={event => {
        if (!focusPending.current || !comparing || priorLoading) return;
        focusPending.current = false;
        onFocusComparison(event.nativeEvent.layout.y);
      }}>
      <View style={styles.cardHead}>
        <StatsPicker<MetricId> title="지표" label={metricTitle(metricId(choice))} selected={metricId(choice)} groups={metricMenu(exercisesAvailable)}
          initialGroup={groupOf(choice.metric)} onSelect={id => onChoice(changeMetric(choice, id))} c={c} />
        {!ranking ? (
          <CoachGlassPair clear c={c} size={tableToggle ? 'small-tab-bar' : 'compact'}>
            <Press accessibilityRole="button" accessibilityLabel={comparing ? `직전 ${days}일 비교 해제` : '비교'}
              accessibilityHint={comparing ? '선택한 기간만 보기' : `직전 ${days}일 같은 지표와 비교`}
              accessibilityState={{ selected: comparing }} onPress={() => comparing ? onCompare(null) : startComparison()}
              style={[styles.compare, tableToggle && styles.joined]}>
              <Text maxFontSizeMultiplier={1.35} style={[TYPE.buttonCompact, { color: comparing ? c.link : c.ink }]}>{comparing ? `직전 ${days}일 ×` : '비교'}</Text>
            </Press>
            {tableToggle ? (
              <Press accessibilityRole="button" accessibilityLabel={table ? `${chart.primary.label} 그래프 보기` : `${chart.primary.label} 표 보기`}
                onPress={() => setTable((v) => !v)} style={[styles.iconBtn, styles.joined]}>
                <Icon name={table ? 'chart-no-axes-column' : 'list'} size={17} color={c.link} />
              </Press>
            ) : null}
          </CoachGlassPair>
        ) : null}
      </View>
      <PitchFilters items={items} prior={comparing ? priorItems : null} range={range} choice={choice} onChoice={onChoice} c={c} />
      {comparing && !exerciseLoading ? (
        priorLoading ? (
          <ActivityIndicator accessibilityLabel="직전 기간 불러오는 중" color={c.link} />
        ) : priorFailed ? (
          <GlassPress compact c={c} accessibilityRole="button" accessibilityLabel="직전 기간 다시 불러오기"
            onPress={exerciseNeeded ? onExerciseRetry : onPriorRetry} style={styles.legendRow}>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.ink }]}>직전 기간 불러오기 실패</Text>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.buttonCompact, { color: c.link }]}>다시 시도</Text>
          </GlassPress>
        ) : (
          <Animated.View key={readIdentity} entering={reduceMotion ? undefined : legendIn} style={styles.summaryStack}>
            <SummaryPair chart={chart} today={today} c={c} />
            {truncated ? (
              <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: c.muted }]}>{truncated} 기간 일부만 표시 · 차이 제외</Text>
            ) : null}
          </Animated.View>
        )
      ) : null}
      {comparing && !table && chart.secondary && !chart.empty ? (
        <View style={[styles.comparisonReadout, { minHeight: Math.ceil(48 * Math.min(Math.max(fontScale, 1), 1.5)) }]}>
          {selectedRow ? (
            chart.grouped ? (
              <Press accessibilityRole="button" accessibilityLabel={selectedRow.spoken + ', 일별 보기'} onPress={changeGrid} style={styles.openDay}>
                <View style={styles.contextText}><PairRow chart={chart} row={selectedRow} today={today} c={c} /></View>
                <Icon name="chevron-right" size={14} color={c.link} />
              </Press>
            ) : dayTarget && daySlot ? (
              <Press accessibilityRole="link" accessibilityLabel={selectedRow.spoken + ', ' + dayTarget.label + ' 열기'}
                onPress={() => onOpenDay(daySlot, category, dayTarget.recordId)} style={styles.openDay}>
                <View style={styles.contextText}><PairRow chart={chart} row={selectedRow} today={today} c={c} /></View>
                <Icon name="chevron-right" size={14} color={c.link} />
              </Press>
            ) : <PairRow chart={chart} row={selectedRow} today={today} c={c} />
          ) : choice.metric === 'volume' && choice.scope === 'all' && priorItems && chart.delta ? (
            <Breakdown items={items} prior={priorItems} range={range} c={c} />
          ) : (
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: c.muted }]}>{chart.grouped ? '5일씩' : bucketWord(chart.size)} · {chart.primary.label}</Text>
          )}
        </View>
      ) : null}
      {!comparing || !chart.secondary || (table && dayTarget) ? (
        <Animated.View key={`read-${readIdentity}`} entering={reduceMotion ? undefined : swapIn} style={styles.context}>
          {readout && (!comparing || !chart.secondary) ? (
            <Text accessibilityLiveRegion="polite" lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.contextText, { color: c.muted }]}>
              <Text style={[TYPE.numInline, { color: c.ink }]}>{unbreakable(readout.title)}</Text>
              {readout.lines.map((l, k) => (
                <Text key={k} style={!l.muted ? [TYPE.numInline, { color: c.ink }] : undefined}>{`  ${unbreakable(l.text)}`}</Text>
              ))}
            </Text>
          ) : comparing && chart.secondary ? <View style={styles.contextText} /> : (
            <Text accessibilityLabel={chart.contextSpoken} lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.contextText, { color: c.muted }]}>
              {ranking ? (exercise.data ? '세트 많은 운동' : '') : unbreakable(chart.context)}
              {choice.metric === 'exercise' && choice.exercise && exercise.data?.truncated ? '  · 기록이 많아 일부만' : ''}
            </Text>
          )}
          {readout && dayTarget && daySlot ? (
            <Press accessibilityRole="link" accessibilityLabel={`${korDay(daySlot)} ${dayTarget.label} 열기`} onPress={() => onOpenDay(daySlot, category, dayTarget.recordId)} style={styles.detailLink}>
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>{dayTarget.label}</Text>
              <Icon name="chevron-right" size={13} color={c.link} />
            </Press>
          ) : null}
        </Animated.View>
      ) : null}
      <View collapsable={false} style={[styles.display, { minHeight: compact && !table && !chart.empty ? 0 : DISPLAY_HEIGHT }]}>
        <Animated.View key={displayKey} entering={reduceMotion ? undefined : swapIn}>
          {exerciseNeeded && exercise.closed ? (
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>트레이닝 첫 설정 뒤 볼 수 있어요</Text>
          ) : exerciseNeeded && exercise.error && !exercise.data ? (
            <GlassPress c={c} accessibilityRole="button" accessibilityLabel="운동 기록 다시 불러오기" onPress={onExerciseRetry} radius={14} style={styles.state}>
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{exercise.error}</Text>
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
            </GlassPress>
          ) : exerciseLoading ? (
            <ActivityIndicator accessibilityLabel="운동 기록 불러오는 중" color={c.link} style={styles.state} />
          ) : ranking ? (
            <Ranking rank={rank} truncated={!!exercise.data?.truncated} onPick={(id) => onChoice({ ...choice, exercise: id, exerciseMode: firstMode(exercise.data, id) })} c={c} />
          ) : chart.empty ? (
            <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>{chart.empty}</Text>
          ) : table ? (
            <StatsTable today={today} chart={chart} selected={selected} onSelect={select} c={c} />
          ) : (
            <StatsPlot chart={chart} identity={identity} selected={selected} onSelect={select} c={c}
              routineLabels={showRoutines ? (choice.recovery === 'armcare' ? ['드릴', '암케어'] : ['암케어', '드릴']) : undefined}
              onRoutineSelect={series => {
                if (series === 'secondary') onChoice({ ...choice, recovery: choice.recovery === 'armcare' ? 'drill' : 'armcare' });
                startComparison();
              }} />
          )}
        </Animated.View>
      </View>

      {!ranking && !chart.empty && (!comparing || period === '30') ? (
        <View style={styles.cardHead}>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: c.muted }]}>
            {chart.grouped ? `5일 ${chart.primary.totalWord.replace('기간 ', '')} · 마지막 날짜` : bucketWord(chart.size)}
          </Text>
          {comparing && period === '30' ? (
            <GlassPress compact c={c} accessibilityRole="button" accessibilityLabel={daily ? '5일씩 보기' : '일별 보기'}
              onPress={changeGrid} style={styles.back}>
              <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: c.link }]}>{daily ? '5일씩 보기' : '일별 보기'}</Text>
            </GlassPress>
          ) : companion && !comparing ? (
            <GlassPress compact c={c} accessibilityRole="button" accessibilityState={{ selected: active === companion.value }}
              accessibilityLabel={companion.label + ' 함께 보기'} onPress={() => onCompare(active ? null : companion.value)} style={styles.back}>
              <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: c.link }]}>{companion.label} 함께 보기{active ? ' ×' : ''}</Text>
            </GlassPress>
          ) : null}
        </View>
      ) : null}
      {!comparing && choice.metric === 'volume' && choice.scope === 'all' && !table ? <Breakdown items={items} prior={null} range={range} c={c} /> : null}
      {exerciseNeeded ? <ExerciseControls choice={choice} onChoice={onChoice} exercise={exercise.data} rank={rank} comparing={comparing} units={units} c={c} /> : null}
    </View>
  );
}

const firstMode = (data: ExerciseRange | null, id: string) => {
  const ex = data?.exercises.find((e) => e.id === id);
  return exerciseModes(ex, data?.sets.filter((s) => s.exerciseId === id) ?? [])[0] ?? 'sets';
};

/** Up to three horizontal bars by actual saved sets; check-only exercises say so instead of pretending to be sets. */
function Ranking({ rank, truncated, onPick, c }: { rank: ExerciseRank[]; truncated: boolean; onPick: (id: string) => void; c: Palette }) {
  const top = rank.slice(0, 3);
  if (!top.length) return <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>운동 기록 없음</Text>;
  const max = Math.max(1, ...top.map((r) => r.sets));
  return (
    <View style={styles.rank}>
      {top.map((r) => (
        <Press key={r.id} accessibilityRole="button" accessibilityLabel={`${r.title}, ${r.sets ? `${r.sets}세트, ${r.days}일` : `세트 기록 없음, ${r.checkDays}일 체크`}`}
          accessibilityHint="이 운동의 기록 흐름 보기" onPress={() => onPick(r.id)} style={styles.rankRow}>
          <View style={styles.rankHead}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.rankTitle, { color: c.ink }]}>{r.title}</Text>
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: r.sets ? c.ink : c.muted }]}>{r.sets ? `${r.sets}세트` : `체크 ${r.checkDays}일`}</Text>
            <Icon name="chevron-right" size={13} color={c.muted} />
          </View>
          <View style={[styles.rankTrack, { backgroundColor: withAlpha(c.link, 0.12) }]}>
            <View style={[styles.rankBar, { width: `${Math.max(2, (r.sets / max) * 100)}%`, backgroundColor: r.sets ? c.link : 'transparent' }]} />
          </View>
        </Press>
      ))}
      {truncated ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>기록이 많아 일부만 보여요</Text> : null}
    </View>
  );
}

function ExerciseControls({ choice, onChoice, exercise, rank, comparing, units, c }: {
  choice: StatsChoice; onChoice: (next: StatsChoice) => void; exercise: ExerciseRange | null; rank: ExerciseRank[];
  comparing: boolean; units: Units; c: Palette;
}) {
  const set = (patch: Partial<StatsChoice>) => onChoice({ ...choice, ...patch });
  const ex = choice.exercise ? exercise?.exercises.find((e) => e.id === choice.exercise) : undefined;
  const modes = ex ? exerciseModes(ex, exercise?.sets.filter((s) => s.exerciseId === ex.id) ?? []) : [];
  return (
    <View style={styles.exerciseRow}>
      {choice.exercise ? (
        <GlassPress compact c={c} accessibilityRole="button" accessibilityLabel="운동 순위로 돌아가기" onPress={() => set({ exercise: null })} style={styles.back}>
          <Icon name="chevron-left" size={15} color={c.link} />
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>순위</Text>
        </GlassPress>
      ) : null}
      {!choice.exercise && rank.length ? (
        <StatsPicker title="운동 선택" label="운동 선택" selected={choice.exercise} minWidth={220}
          options={rank.map((r) => ({ value: r.id, label: r.sets ? `${r.title} · ${r.sets}세트` : `${r.title} · 체크 ${r.checkDays}일` }))}
          onSelect={(id) => set({ exercise: id, exerciseMode: firstMode(exercise, id) })} c={c} />
      ) : null}
      {ex && modes.length > 1 ? (
        <StatsPicker title="값" label={EXERCISE_MODE_LABEL[choice.exerciseMode]} selected={modes.includes(choice.exerciseMode) ? choice.exerciseMode : null}
          options={modes.map((m) => ({ value: m, label: EXERCISE_MODE_LABEL[m] }))} onSelect={(exerciseMode) => set({ exerciseMode })} c={c} />
      ) : null}
      {!comparing && ex && !ex.inMinutes ? <LiftCompare sets={exercise?.sets.filter((s) => s.exerciseId === ex.id) ?? []} perHand={ex.perHand} units={units} c={c} /> : null}
    </View>
  );
}

/**
 * 운동별 기록: the latest two comparable sessions — same vetted comparison key and the same actual reps, from saved sets only. One record,
 * missing reps or no comparable load say so instead of guessing. No benchmark, coaching or injury judgement.
 */
function LiftCompare({ sets, perHand, units, c }: { sets: readonly ExerciseRangeSet[]; perHand: boolean; units: Units; c: Palette }) {
  const cmp = liftComparison(sets);
  const kg = (e: LiftEntry) => `${round1(toWeight(e.kg, units.weight))} ${units.weight}${perHand ? ' (한 손)' : ''}`;
  const line = (word: string, e: LiftEntry) => `${word} ${shortDay(e.date)} · ${kg(e)}${e.reps != null ? ` × ${e.reps}회` : ''}${e.sets > 1 ? ` · ${e.sets}세트` : ''}`;
  const note = cmp.reason === 'single' ? '같은 기구·같은 반복의 이전 기록 없음'
    : cmp.reason === 'noReps' ? '반복 기록이 없어 비교하지 않아요'
    : cmp.reason === 'none' ? '비교할 중량 기록 없음' : null;
  const lines = [cmp.latest ? line('최근', cmp.latest) : null, cmp.prior ? line('이전', cmp.prior) : null].filter((v): v is string => !!v);
  return (
    <View accessible accessibilityLabel={[...lines, note].filter(Boolean).join(', ')} style={styles.lift}>
      {lines.map((t, k) => (
        <Text key={k} lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: k === 0 ? c.ink : c.muted }]}>{unbreakable(t)}</Text>
      ))}
      {note ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>{note}</Text> : null}
    </View>
  );
}

function StatsTable({ today, chart, selected, onSelect, c }: { today: string; chart: StatsChart; selected: number | null; onSelect: (i: number | null) => void; c: Palette }) {
  const { height, fontScale } = useWindowDimensions();
  const prior = chart.secondaryKind === 'prior';
  const pair = !!chart.secondary;
  const perPage = Math.min(pair ? 3 : 4, tableRowsPerPage(height, fontScale, pair));
  /* the graph's selection comes along: its page opens, and a selected missing date stays one identifiable row */
  const rows = tableRowsFor(chart, selected);
  const [page, setPage] = useState(() => tablePageFor(rows, selected, perPage));
  const view = tablePage(rows, page, perPage);
  const go = (next: number) => setPage(Math.min(view.pages - 1, Math.max(0, next)));
  return (
    <View>
      <View style={[styles.tableHead, { borderBottomColor: c.line }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {prior ? (
          <>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.pairCell, { color: c.muted }]}>직전</Text>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.pairCell, { color: c.link }]}>선택</Text>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.changeCell, { color: c.ink, textAlign: 'right' }]}>차이</Text>
          </>
        ) : (
          <>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.cellLabel, { color: c.muted }]}>날짜</Text>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.cell, { color: c.muted }]}>{chart.primary.label}</Text>
            {chart.secondary ? <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.cell, { color: c.muted }]}>{chart.secondary.label}</Text> : null}
          </>
        )}
      </View>
      {view.rows.map((r) => {
        const on = r.index === selected;
        return (
          <Press key={r.index} accessibilityRole="button" accessibilityLabel={r.spoken} accessibilityState={{ selected: on }}
            onPress={() => onSelect(on ? null : r.index)} style={[styles.tableRow, { borderBottomColor: c.line }, on && { backgroundColor: c.skyTint }]}>
            {prior ? <PairRow chart={chart} row={r} today={today} c={c} /> : (
              <>
                <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.cellLabel, { color: c.ink }]}>{unbreakable(r.label)}</Text>
                <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, TYPE.numInline, styles.cell, { color: r.primary === '기록 없음' || r.primary === '휴식 기록' ? c.muted : c.ink }]}>{unbreakable(r.primary)}</Text>
                {r.secondary != null ? (
                  <View style={styles.cell}>
                    <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, TYPE.numInline, styles.cellRight, { color: c.muted }]}>{unbreakable(r.secondary)}</Text>
                    {r.secondaryDate ? <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, TYPE.numInline, styles.cellRight, { color: c.muted }]}>{unbreakable(r.secondaryDate)}</Text> : null}
                  </View>
                ) : null}
              </>
            )}
          </Press>
        );
      })}
      {chart.summary ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.summary, { color: c.muted }]}>{chart.summary}</Text> : null}
      {view.pages > 1 ? (
        <View style={styles.pager}>
          <GlassPress compact c={c} accessibilityRole="button" accessibilityLabel="이전 쪽" accessibilityState={{ disabled: view.page === 0 }} disabled={view.page === 0}
            onPress={() => go(view.page - 1)} style={[styles.pageBtn, view.page === 0 && styles.pageOff]}>
            <Icon name="chevron-left" size={16} color={c.link} />
          </GlassPress>
          <Text accessibilityLiveRegion="polite" accessibilityLabel={`${view.pages}쪽 중 ${view.page + 1}쪽`} maxFontSizeMultiplier={1.6}
            style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{`${view.page + 1} / ${view.pages}`}</Text>
          <GlassPress compact c={c} accessibilityRole="button" accessibilityLabel="다음 쪽" accessibilityState={{ disabled: view.page >= view.pages - 1 }} disabled={view.page >= view.pages - 1}
            onPress={() => go(view.page + 1)} style={[styles.pageBtn, view.page >= view.pages - 1 && styles.pageOff]}>
            <Icon name="chevron-right" size={16} color={c.link} />
          </GlassPress>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { alignItems: 'flex-start' },
  card: { borderRadius: RADIUS.card, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 10 },
  empty: { paddingVertical: 8, textAlign: 'center' },
  overview: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8, gap: 3 },
  tiles: { flexDirection: 'row', gap: 2 },
  tile: { flex: 1, minHeight: 48, paddingVertical: 4, paddingHorizontal: 7, gap: 3, borderRadius: 12 },
  tileValue: { fontSize: 18, fontWeight: '700' },
  labelLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  openDay: { flexDirection: 'row', gap: 8, minHeight: 44, alignItems: 'center' },
  comparing: { paddingTop: 8, gap: 6 },
  comparisonReadout: { justifyContent: 'center' },
  summaryPair: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  summaryStack: { gap: 6 },
  summaryCol: { flex: 1, gap: 4 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryValue: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4 },
  summaryDate: { flex: 1 },
  summaryEnd: { maxWidth: '40%', fontSize: 17 },
  difference: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10 },
  pairRow: { width: '100%', flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 44, paddingVertical: 3 },
  pairCell: { flex: 1.15, gap: 2 },
  changeCell: { flex: 0.9, alignItems: 'flex-end' },
  latest: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
  latestLine: { minHeight: 48, paddingHorizontal: 8, borderTopWidth: StyleSheet.hairlineWidth },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pickMain: { flex: 1, minWidth: 0 },
  detailOpen: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12 },
  latestText: { flex: 1 },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  lift: { flexBasis: '100%', gap: 2, paddingTop: 2 },
  cellRight: { textAlign: 'right' },
  joined: { minHeight: SMALL_TAB_BAR_CELL },
  compare: { minHeight: 44, minWidth: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 12 },
  iconBtn: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  context: { minHeight: 22, flexDirection: 'row', alignItems: 'center', gap: 8 },
  contextText: { flex: 1 },
  detailLink: { minHeight: 44, minWidth: 44, marginVertical: -11, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  display: { overflow: 'hidden', justifyContent: 'center' },
  rank: { gap: 4 },
  rankRow: { minHeight: 48, justifyContent: 'center', gap: 4, paddingVertical: 4 },
  rankHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rankTitle: { flex: 1 },
  rankBar: { height: 8, borderRadius: 4 },
  rankTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  chips: { flexDirection: 'row', borderRadius: 24, padding: 2 },
  chip: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  exerciseRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, minHeight: 44, paddingHorizontal: 8 },
  legendLine: { width: 16, height: 0, borderTopWidth: 2 },
  tableHead: { flexDirection: 'row', gap: 8, paddingBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  tableRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  cellLabel: { flex: 1.4 },
  cell: { flex: 1, textAlign: 'right' },
  summary: { paddingTop: 6 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  pageBtn: { minHeight: 44, minWidth: 56, alignItems: 'center', justifyContent: 'center' },
  pageOff: { opacity: 0.35 },
  state: { padding: 16, textAlign: 'center', alignItems: 'center', gap: 6 },
});
