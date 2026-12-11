import { type ReactNode, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import type { RecordItem } from '@/lib/records/day-records';
import type { ExerciseRange } from '@/lib/workout/exercise-range';
import { RADIUS, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { CoachGlassPair, SMALL_TAB_BAR_CELL } from '~/coach/coach-glass';
import { GlassPress } from '~/shell/glass-press';
import { RecordsRangeSheet } from './range-sheet';
import { StatsPicker } from './stats-picker';
import { StatsPlot } from './stats-chart';
import {
  korDay, periodLabel, recordsRange, spokenRange, statsOverview, tablePage, tableRowsPerPage, unbreakable,
  type LatestWorkout, type RecordsPeriod, type StatsOverview,
} from './model';
import {
  BAND_OPTIONS, buildStatsChart, compareOptions, EXERCISE_MODE_LABEL, exerciseModes, exerciseRanking, FREQUENCY_OPTIONS, groupOf, METRIC_GROUPS,
  metricLabel, presentScopes, RECOVERY_OPTIONS, SCOPE_LABEL, secondaryControl, setDetail, spanText, validCompare, WORKLOAD_OPTIONS,
  type Companion, type ExerciseRank, type SessionScope, type StatsChart, type StatsChoice, type StatsKey, type Units,
} from './pitcher-stats';

const PERIOD_OPTIONS = [
  { value: '7', label: '7일' },
  { value: '30', label: '30일' },
  { value: '90', label: '90일' },
  { value: 'custom', label: '직접 선택' },
] as const;

/* in-place crossfade for data, axis and chart/table changes (spec: 180–240 ms) */
const swapIn = FadeIn.duration(210).easing(Easing.out(Easing.quad));
const swapOut = FadeOut.duration(180).easing(Easing.in(Easing.quad));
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
  items, error, today, period, choice, onChoice, compare, onCompare, priorItems, priorError, onPriorRetry, onRetry, onOpenWorkout, onOpenDay,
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
  if (error) {
    return (
      <GlassPress c={c} accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} radius={14} style={styles.state}>
        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{error}</Text>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
      </GlassPress>
    );
  }
  if (!overview || !items) return <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />;
  return (
    <>
      <OverviewCard overview={overview} onOpenWorkout={onOpenWorkout} c={c}
        exerciseSlot={choice.metric === 'exercise' && choice.exercise && rank.length
          ? <ExercisePicker rank={rank} data={exercise.data} choice={choice} onChoice={onChoice} c={c} /> : null} />
      <ChartCard rank={rank} items={items} priorItems={priorItems} priorError={priorError} onPriorRetry={onPriorRetry} today={today} period={period}
        choice={choice} onChoice={onChoice} compare={compare} onCompare={onCompare} onOpenDay={onOpenDay}
        exercise={exercise} priorExercise={priorExercise} onExerciseRetry={onExerciseRetry} exercisesAvailable={exercisesAvailable}
        onOpenWorkout={onOpenWorkout} units={units} c={c} />
    </>
  );
}

/* ---------------- A. overview ---------------- */

function OverviewCard({ overview: o, onOpenWorkout, exerciseSlot, c }: {
  overview: StatsOverview;
  onOpenWorkout: ((latest: LatestWorkout) => void) | null;
  /** 운동별 기록 detail: the named exercise picker takes the 최근 운동 slot (spec: reuse this space, no duplicate links) */
  exerciseSlot: ReactNode;
  c: Palette;
}) {
  const { width, fontScale } = useWindowDimensions();
  /* larger text: two aligned rows before any number is clipped or broken from its unit */
  const rows = fontScale >= 1.3 || width < 340;
  const surface = [styles.card, { backgroundColor: c.card, boxShadow: c.float }];
  if (o.state === 'empty') {
    return (
      <View style={surface}>
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>기간 기록 없음</Text>
        {exerciseSlot}
      </View>
    );
  }
  const extra = [o.armcareDays ? `암케어 ${o.armcareDays}일` : null, o.drillDays ? `드릴 ${o.drillDays}일` : null, o.checkinDays ? `체크인 ${o.checkinDays}일` : null]
    .filter(Boolean).join(' · ');
  const latest = o.latestWorkout;
  const latestText = latest ? (latest.names.length ? latest.names.join(' · ') : `${korDay(latest.date)} 운동`) : null;
  const pitch = o.pitch.sessions ? [`${o.pitch.balls.toLocaleString('ko-KR')}구`, `${o.pitch.sessions}회`] : null;
  const work = o.workout.days ? [`${o.workout.days}일`, o.workout.sets ? `${o.workout.sets.toLocaleString('ko-KR')}세트` : null] : null;
  return (
    <View style={surface}>
      <View style={rows ? styles.totalsRows : styles.totals}>
        <Total label="투구" values={pitch} spoken={pitch ? `투구 ${o.pitch.balls}구, ${o.pitch.sessions}회` : '투구 기록 없음'} rows={rows} c={c} />
        <Total label="운동" values={work} spoken={work ? `운동 ${o.workout.days}일${o.workout.sets ? `, ${o.workout.sets}세트` : ''}` : '운동 기록 없음'} rows={rows} c={c} />
      </View>
      {extra ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{extra}</Text> : null}
      {exerciseSlot ?? (latest && latestText && onOpenWorkout ? (
        <GlassPress c={c} accessibilityRole="button" accessibilityLabel={`최근 운동 ${korDay(latest.date)}, ${latestText}`} accessibilityHint="캘린더에서 그날 운동 열기"
          onPress={() => onOpenWorkout(latest)} radius={14} style={styles.latest}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>최근 운동</Text>
          <Text lineBreakStrategyIOS="hangul-word" numberOfLines={2} maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.latestText, { color: c.ink }]}>{latestText}</Text>
          <Icon name="chevron-right" size={15} color={c.muted} />
        </GlassPress>
      ) : null)}
    </View>
  );
}

/**
 * The selected exercise, named in full and switchable in place. Picking another exercise keeps 운동별 기록 on the same chart, selects a
 * measure that exists for it (firstMode) and — because the choice changes — clears the selected bucket.
 */
function ExercisePicker({ rank, data, choice, onChoice, c }: { rank: ExerciseRank[]; data: ExerciseRange | null; choice: StatsChoice; onChoice: (next: StatsChoice) => void; c: Palette }) {
  const name = rank.find((r) => r.id === choice.exercise)?.title ?? '운동 선택';
  return (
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
  );
}

/** Two equal columns: label, then the main number and its count, each with a smaller unit. Rows layout keeps label and values aligned. */
function Total({ label, values, spoken, rows, c }: { label: string; values: (string | null)[] | null; spoken: string; rows: boolean; c: Palette }) {
  const shown = values?.filter((v): v is string => !!v) ?? [];
  return (
    <View accessible accessibilityLabel={spoken} style={rows ? styles.totalRow : styles.totalCol}>
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink }, rows && styles.totalRowLabel]}>{label}</Text>
      <View style={rows ? styles.totalRowValues : undefined}>
        {shown.length ? shown.map((v, i) => <NumberUnit key={i} text={v} big={i === 0} c={c} />)
          : <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.muted }]}>기록 없음</Text>}
      </View>
    </View>
  );
}
/** '712구' → big tabular number + smaller unit, kept on one line. */
function NumberUnit({ text, big, c }: { text: string; big: boolean; c: Palette }) {
  const m = /^([\d,.]+)(.*)$/.exec(text);
  return (
    <Text numberOfLines={1} maxFontSizeMultiplier={1.5} style={{ color: c.ink }}>
      <Text style={[TYPE.num, { fontSize: big ? 24 : 17, letterSpacing: -0.4 }]}>{m ? m[1] : text}</Text>
      {m ? <Text style={[big ? TYPE.unit : TYPE.sub, { color: c.muted }]}>{m[2]}</Text> : null}
    </Text>
  );
}

/* ---------------- B. chart region ---------------- */

function ChartCard({ rank, items, priorItems, priorError, onPriorRetry, today, period, choice, onChoice, compare, onCompare, onOpenDay, exercise, priorExercise, onExerciseRetry, exercisesAvailable, onOpenWorkout, units, c }: {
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
  onOpenDay: (date: string, category: 'pitch' | 'training', recordId?: string) => void;
  exercise: ExerciseState;
  priorExercise: ExerciseState;
  onExerciseRetry: () => void;
  exercisesAvailable: boolean;
  onOpenWorkout: ((latest: LatestWorkout) => void) | null;
  units: Units;
  c: Palette;
}) {
  const reduceMotion = useReducedMotion();
  const [table, setTable] = useState(false);
  const active = validCompare(choice, compare);
  const range = recordsRange(period, today);
  const chart = useMemo(() => buildStatsChart({
    items, priorItems, period, today, choice, compare: active, units, exercise: exercise.data, priorExercise: priorExercise.data,
  }), [items, priorItems, period, today, choice, active, units, exercise.data, priorExercise.data]);
  /* selection is transient and shared by plot and table — it resets when the chart identity changes */
  const signature = `${range.from}|${range.to}|${JSON.stringify(choice)}|${active}`;
  const [sel, setSel] = useState<{ sig: string; i: number } | null>(null);
  const selected = sel && sel.sig === signature && sel.i < chart.slots.length ? sel.i : null;
  const select = (i: number | null) => setSel(i == null ? null : { sig: signature, i });

  const ranking = choice.metric === 'exercise' && !choice.exercise;
  const options = compareOptions(choice);
  const metricGroups = METRIC_GROUPS.map((g) => ({
    key: g.group, label: g.label,
    options: g.items.filter((i) => i.value !== 'exercise' || exercisesAvailable).map((i) => ({ value: i.value, label: i.label })),
  }));
  const setMetric = (metric: StatsKey) => {
    const next = { ...choice, metric, exercise: metric === 'exercise' ? choice.exercise : null };
    onChoice(next);
    if (compare && !validCompare(next, compare)) onCompare(null);
  };

  const exerciseNeeded = choice.metric === 'exercise';
  const exerciseLoading = exerciseNeeded && (exercise.loading || (!exercise.data && !exercise.error && !exercise.closed));
  const priorLoading = active === 'prior' && (choice.metric === 'exercise' ? priorExercise.loading : priorItems == null && !priorError);
  const priorFailed = active === 'prior' && (choice.metric === 'exercise' ? !!priorExercise.error : !!priorError && !priorItems);
  const readout = selected != null ? chart.readout(selected) : null;
  const daySlot = selected != null && chart.size === 'day' ? chart.slots[selected].from : null;
  /*
   * The small day link opens only a resolvable record: 암케어 · 드릴 open that day's saved record itself (the day projection's
   * `armcare:<date>` / `drill:<date>` id, present exactly when the slot counted a day); pitch metrics open that Calendar day under 투구;
   * workout metrics under 트레이닝. A slot without a value (or rest for pitch metrics) shows no link.
   */
  const slotHasRecord = selected != null && (chart.primary.values[selected] != null || (groupOf(choice.metric) === 'pitch' && chart.primary.rest[selected]));
  const dayTarget: { category: 'pitch' | 'training'; recordId?: string } | null = !daySlot || !slotHasRecord ? null
    : choice.metric === 'recovery' ? { category: 'training', recordId: `${choice.recovery}:${daySlot}` }
    : { category: groupOf(choice.metric) === 'pitch' ? 'pitch' : 'training' };
  const exInfo = choice.exercise ? exercise.data?.exercises.find((e) => e.id === choice.exercise) : undefined;
  const exSetsOfDay = exInfo && daySlot ? (exercise.data?.sets.filter((s) => s.exerciseId === exInfo.id && s.date === daySlot) ?? []) : [];
  const inexactSets = exSetsOfDay.length > 0 && !setDetail(exSetsOfDay, exInfo, units).exact;

  const tableToggle = !ranking && !chart.empty && !exerciseLoading;
  const displayKey = `${table ? 'table' : 'chart'}|${ranking ? 'rank' : ''}|${chart.key}|${choice.scope}|${choice.band}|${choice.frequency}|${choice.workload}|${choice.recovery}|${choice.exercise}|${choice.exerciseMode}|${active}|${range.from}|${range.to}`;

  return (
    <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={styles.cardHead}>
        <StatsPicker<StatsKey> title="지표" label={metricLabel(choice.metric)} selected={choice.metric} groups={metricGroups} initialGroup={groupOf(choice.metric)}
          onSelect={setMetric} c={c} />
        {options.length || tableToggle ? (
          <CoachGlassPair clear c={c} size={options.length && tableToggle ? 'small-tab-bar' : 'compact'}>
            {options.length ? (
              <StatsPicker<Companion | 'off'> title="비교" selected={active ?? null} minWidth={168}
                options={[...options, ...(active ? [{ value: 'off' as const, label: '비교 해제' }] : [])]}
                onSelect={(v) => onCompare(v === 'off' ? null : v)} c={c}
                trigger={(open, expanded) => (
                  <Press accessibilityRole="button" accessibilityLabel={active ? `비교 중, ${options.find((o) => o.value === active)?.label}` : '비교'}
                    accessibilityHint="비교할 기간이나 지표 고르기" accessibilityState={{ expanded, selected: !!active }} onPress={open}
                    style={[styles.compare, tableToggle && styles.joined]}>
                    {active ? <Icon name="check" size={14} color={c.link} /> : null}
                    <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: active ? c.link : c.ink }]}>비교</Text>
                  </Press>
                )} />
            ) : null}
            {tableToggle ? (
              <Press accessibilityRole="button" accessibilityLabel={table ? `${chart.primary.label} 그래프 보기` : `${chart.primary.label} 표 보기`}
                onPress={() => setTable((v) => !v)} style={[styles.iconBtn, options.length ? styles.joined : null]}>
                <Icon name={table ? 'chart-no-axes-column' : 'list'} size={17} color={c.link} />
              </Press>
            ) : null}
          </CoachGlassPair>
        ) : null}
      </View>

      {/* reserved context line — replaced by the selected readout while scrubbing */}
      <View style={styles.context}>
        {readout ? (
          <Text accessibilityLiveRegion="polite" lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.contextText, { color: c.muted }]}>
            <Text style={[TYPE.numInline, { color: c.ink }]}>{unbreakable(readout.title)}</Text>
            {readout.lines.map((l, k) => (
              <Text key={k} style={!l.muted ? [TYPE.numInline, { color: c.ink }] : undefined}>{`  ${unbreakable(l.text)}`}</Text>
            ))}
          </Text>
        ) : (
          <Text accessibilityLabel={chart.contextSpoken} lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.contextText, { color: c.muted }]}>
            {ranking ? (exercise.data ? '세트 많은 운동' : '') : unbreakable(chart.context)}
            {choice.metric === 'exercise' && choice.exercise && exercise.data?.truncated ? '  · 기록이 많아 일부만' : ''}
            {active === 'prior' && chart.delta ? <Text style={[TYPE.numInline, { color: c.ink }]}>{`  이전 대비 ${chart.delta}`}</Text> : null}
          </Text>
        )}
        {readout && dayTarget && daySlot ? (
          <Press accessibilityRole="link" accessibilityLabel={`${korDay(daySlot)} 기록 열기`} onPress={() => onOpenDay(daySlot, dayTarget.category, dayTarget.recordId)} style={styles.detailLink}>
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>{inexactSets ? '원래 세트' : '그날'}</Text>
            <Icon name="chevron-right" size={13} color={c.link} />
          </Press>
        ) : null}
      </View>

      <View collapsable={false} style={[styles.display, { minHeight: DISPLAY_HEIGHT }]}>
        <Animated.View key={displayKey} entering={reduceMotion ? undefined : swapIn} exiting={reduceMotion ? undefined : swapOut}>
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
            <StatsTable chart={chart} selected={selected} onSelect={select} c={c} />
          ) : (
            <StatsPlot chart={chart} selected={selected} onSelect={select} c={c} />
          )}
        </Animated.View>
      </View>

      <BelowPlot chart={chart} choice={choice} onChoice={onChoice} items={items} today={today} period={period} active={active}
        priorLoading={priorLoading} priorFailed={priorFailed} onPriorRetry={choice.metric === 'exercise' ? onExerciseRetry : onPriorRetry}
        exercise={exercise.data} rank={rank} hasWorkoutLink={!!onOpenWorkout} c={c} />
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

/** The one line below the plot: the current metric's own control, plus the legend while comparing. Never all sub-filters at once. */
function BelowPlot({ chart, choice, onChoice, items, today, period, active, priorLoading, priorFailed, onPriorRetry, exercise, rank, c }: {
  chart: StatsChart; choice: StatsChoice; onChoice: (next: StatsChoice) => void; items: readonly RecordItem[]; today: string; period: RecordsPeriod;
  active: Companion | null; priorLoading: boolean; priorFailed: boolean; onPriorRetry: () => void; exercise: ExerciseRange | null; rank: ExerciseRank[];
  hasWorkoutLink: boolean; c: Palette;
}) {
  const range = recordsRange(period, today);
  const control = secondaryControl(choice);
  const set = (patch: Partial<StatsChoice>) => onChoice({ ...choice, ...patch });
  const scopes = control === 'scope' ? presentScopes(items, range) : [];
  let node: ReactNode = null;
  if (control === 'scope' && scopes.length > 2) {
    node = (
      <View accessibilityRole="radiogroup" accessibilityLabel="투구 종류" style={styles.chips}>
        {scopes.map((sc) => {
          const on = choice.scope === sc;
          return (
            <GlassPress key={sc} compact c={c} select selected={on} accessibilityRole="radio" accessibilityLabel={sc === 'all' ? '전체 투구' : `${SCOPE_LABEL[sc]}만`}
              accessibilityState={{ checked: on }} onPress={() => set({ scope: on && sc !== 'all' ? 'all' : (sc as SessionScope) })} style={styles.chip}>
              {sc !== 'all' ? <View style={[styles.swatch, { backgroundColor: withAlpha(c.link, sc === 'game' ? 1 : sc === 'bullpen' ? 0.58 : 0.3) }]} /> : null}
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: on ? c.link : c.ink }]}>{SCOPE_LABEL[sc]}</Text>
            </GlassPress>
          );
        })}
      </View>
    );
  } else if (control === 'band') {
    node = <StatsPicker title="강도" label={`강도 ${BAND_OPTIONS.find((b) => b.value === choice.band)?.label}`} selected={choice.band} options={BAND_OPTIONS} onSelect={(band) => set({ band })} c={c} />;
  } else if (control === 'frequency') {
    node = <StatsPicker title="빈도" label={FREQUENCY_OPTIONS.find((o) => o.value === choice.frequency)?.label} selected={choice.frequency} options={FREQUENCY_OPTIONS} onSelect={(frequency) => set({ frequency })} c={c} />;
  } else if (control === 'workload') {
    node = <StatsPicker title="운동량" label={WORKLOAD_OPTIONS.find((o) => o.value === choice.workload)?.label} selected={choice.workload} options={WORKLOAD_OPTIONS} onSelect={(workload) => set({ workload })} c={c} />;
  } else if (control === 'recovery') {
    node = <StatsPicker title="종류" label={RECOVERY_OPTIONS.find((o) => o.value === choice.recovery)?.label} selected={choice.recovery} options={RECOVERY_OPTIONS} onSelect={(recovery) => set({ recovery })} c={c} />;
  } else if (choice.metric === 'exercise') {
    const ex = choice.exercise ? exercise?.exercises.find((e) => e.id === choice.exercise) : undefined;
    const modes = ex ? exerciseModes(ex, exercise?.sets.filter((s) => s.exerciseId === ex.id) ?? []) : [];
    node = (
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
      </View>
    );
  }
  const legend = active === 'prior' ? (
    priorLoading ? (
      <View accessible accessibilityLabel="이전 기간 불러오는 중" style={styles.legendRow}><ActivityIndicator size="small" color={c.muted} /></View>
    ) : priorFailed ? (
      <GlassPress compact c={c} accessibilityRole="button" accessibilityLabel="이전 기간 다시 불러오기" onPress={onPriorRetry} style={styles.legendRow}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>이전 기간을 불러오지 못했어요</Text>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>다시 시도</Text>
      </GlassPress>
    ) : chart.secondary && chart.priorRange ? (
      <View style={styles.legend}>
        <LegendItem kind="current" line={chart.primary.mark === 'dot'} span={spanText(range, today)} spoken={spokenRange(range)}
          value={chart.primary.total == null ? '기록 없음' : chart.primary.format(chart.primary.total)} c={c} />
        <LegendItem kind="prior" line={chart.primary.mark === 'dot'} span={spanText(chart.priorRange, today)} spoken={spokenRange(chart.priorRange)}
          value={chart.secondary.total == null ? '기록 없음' : chart.secondary.format(chart.secondary.total)} c={c} />
      </View>
    ) : null
  ) : null;
  if (!node && !legend && !chart.summary) return null;
  return (
    <View style={styles.below}>
      {node}
      {legend}
    </View>
  );
}

function LegendItem({ kind, line, span, spoken, value, c }: { kind: 'current' | 'prior'; line: boolean; span: string; spoken: string; value: string; c: Palette }) {
  const prior = kind === 'prior';
  return (
    <View accessible accessibilityLabel={`${prior ? '이전 기간' : '선택 기간'} ${spoken}, ${value}`} style={styles.legendItem}>
      {prior ? <View style={[styles.legendLine, { borderColor: line ? c.muted : withAlpha(c.ink, 0.72), borderStyle: 'dashed' }]} />
        : line ? <View style={[styles.legendLine, { borderColor: c.link }]} /> : <View style={[styles.legendBox, { backgroundColor: c.link }]} />}
      <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.legendText, { color: c.ink }]}>
        {unbreakable(span)}<Text style={TYPE.numInline}>{`  ${unbreakable(value)}`}</Text>
      </Text>
    </View>
  );
}

/** In-place numerical table: same slots, values and selection as the plot; paged inside the same footprint. */
function StatsTable({ chart, selected, onSelect, c }: { chart: StatsChart; selected: number | null; onSelect: (i: number | null) => void; c: Palette }) {
  const { height, fontScale } = useWindowDimensions();
  const pair = !!chart.secondary;
  const perPage = Math.min(pair ? 3 : 4, tableRowsPerPage(height, fontScale, pair));
  const startPage = selected != null ? Math.max(0, chart.rows.findIndex((r) => r.index === selected)) : 0;
  const [page, setPage] = useState(Math.floor(startPage / Math.max(1, perPage)));
  const view = tablePage(chart.rows, page, perPage);
  const go = (next: number) => setPage(Math.min(view.pages - 1, Math.max(0, next)));
  return (
    <View>
      <View style={[styles.tableHead, { borderBottomColor: c.line }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.cellLabel, { color: c.muted }]}>날짜</Text>
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.cell, { color: c.muted }]}>{chart.primary.label}</Text>
        {chart.secondary ? <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.cell, { color: c.muted }]}>{chart.secondary.label}</Text> : null}
      </View>
      {view.rows.map((r) => {
        const on = r.index === selected;
        return (
          <Press key={r.index} accessibilityRole="button" accessibilityLabel={r.spoken} accessibilityState={{ selected: on }}
            onPress={() => onSelect(on ? null : r.index)} style={[styles.tableRow, { borderBottomColor: c.line }, on && { backgroundColor: c.skyTint }]}>
            <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.cellLabel, { color: c.ink }]}>{unbreakable(r.label)}</Text>
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, TYPE.numInline, styles.cell, { color: r.primary === '기록 없음' ? c.muted : c.ink }]}>{unbreakable(r.primary)}</Text>
            {r.secondary != null ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, TYPE.numInline, styles.cell, { color: c.muted }]}>{unbreakable(r.secondary)}</Text> : null}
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
  totals: { flexDirection: 'row', gap: 12 },
  totalsRows: { gap: 6 },
  totalCol: { flex: 1, gap: 2 },
  totalRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  totalRowLabel: { minWidth: 44 },
  totalRowValues: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12 },
  latest: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
  latestText: { flex: 1 },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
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
  rankTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  rankBar: { height: 8, borderRadius: 4 },
  below: { gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 44, minWidth: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  exerciseRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10 },
  legend: { gap: 2 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, minHeight: 44, paddingHorizontal: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  legendBox: { width: 12, height: 12, borderRadius: 3 },
  legendLine: { width: 16, height: 0, borderTopWidth: 2 },
  legendText: { flexShrink: 1 },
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
