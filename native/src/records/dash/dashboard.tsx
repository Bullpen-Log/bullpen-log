/**
 * 기록 › 통계(시안 22, 2026-12-19 김민 확정) — 기간 하나를 고르고, 묶음마다 다른 카드를 본다.
 * 투구: 최고 구속 · 투구 부하 · 감각 / 운동: 요약 · 최고 기록 · 균형 · 프로그램 / 암케어: 던진 날 암케어 · 루틴 단계 · 부위.
 * 받기: 기록은 창(400일) · 옛 부분을 같은 길로(store.useRecordsStatsItems), 운동 세트는 운동을 볼 때만(exercise-stats.useExerciseRange),
 * 최고 기록의 앞 최고는 그 기간 운동만(loadAppPriorBests). 화면 숫자는 모두 ./model 에서 온다. 기록이 모자란 카드는 그리지 않는다.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import type { ExerciseRange } from '@/lib/workout/exercise-range';
import type { PriorBest } from '@/lib/workout/bests';
import { rpc, sessionEpoch } from '~/lib/rpc';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { GlassPress } from '~/shell/glass-press';
import { useCoachAttach } from '~/coach/attach-store';
import { statsAttachOf } from '~/coach/attach-model';
import { RECORDS_PATH } from '~/records/intent';
import { DEFAULT_CHOICE, type StatsChoice, type Units } from '../pitcher-stats';
import { useExerciseRange } from '../exercise-stats';
import { useRecordsStatsItems } from '../store';
import { savedRecords } from '../model';
import { openExerciseDetail } from '../exercise-sheet';
import { StatsPicker } from '../stats-picker';
import { RecordsRangeSheet } from '../range-sheet';
import {
  analysisSpan, areaStats, compositionOf, gridOf, hasAny, loadSpan, notesOf, periodBests, personalRecords, pitchDayCare, pitchLoad, PRESETS, priorSpan,
  programsOf, satisfactionOf, tierSplit, velocityStats, workoutSummary, type DashPeriod, type DashPreset, type Grid, type Segment, type Span,
} from './model';
import { AreasCard, BalanceCard, EmptySegment, LoadCard, PitchDayCard, ProgramsCard, RecordsCard, SenseCard, SummaryCard, TierCard, VelocityCard } from './cards';
import { TONE } from './parts';

/** 코치에 물을 때 붙일 통계 — 고른 묶음과 기간만(숫자는 보내지 않는다) */
const ATTACH: Record<Segment, StatsChoice> = {
  pitch: { ...DEFAULT_CHOICE, metric: 'volume' },
  workout: { ...DEFAULT_CHOICE, metric: 'workload', workload: 'days' },
  armcare: { ...DEFAULT_CHOICE, metric: 'recovery', recovery: 'armcare' },
};

export function RecordsDashboard({ segment, period, onPeriod, base, revision, measurementsAllowed, today, units, trainingOpen, onAdd, onOpenPrograms, onRetry, c }: {
  segment: Segment;
  period: DashPeriod;
  onPeriod: (p: DashPeriod) => void;
  /** 기록 창(store.useRecords) — 기간이 창 밖이면 옛 부분을 같은 길로 더 받는다 */
  base: Parameters<typeof useRecordsStatsItems>[1];
  revision: number;
  /** 구속 측정 권한 — 없으면 측정만 한 줄을 뺀다(기록 탭 목록과 같은 규칙) */
  measurementsAllowed: boolean;
  today: string;
  units: Units;
  /** 지난 운동 상세를 열 수 있는가(트레이닝 출시 · 첫 설정) — 아니면 운동 세트 분석을 받지 않는다 */
  trainingOpen: boolean;
  onAdd: (segment: Segment) => void;
  onOpenPrograms: () => void;
  onRetry: () => void;
  c: Palette;
}) {
  const grid = useMemo(() => gridOf(period, today), [period, today]);
  const span = useMemo(() => analysisSpan(grid), [grid]);
  const loaded = useRecordsStatsItems(loadSpan(grid, today), base, true, revision);
  const items = useMemo(() => loaded.items
    ? savedRecords(measurementsAllowed ? loaded.items : loaded.items.filter((r) => r.kind !== 'pitch' || !r.measurement))
    : null, [loaded.items, measurementsAllowed]);
  const error = loaded.error;
  useCoachAttach(statsAttachOf(ATTACH[segment], span), RECORDS_PATH);

  const exercise = useExerciseRange(span, segment === 'workout' && trainingOpen, revision);
  const bests = useMemo(() => periodBests(exercise.data), [exercise.data]);
  const prior = usePriorBests(bests, span.from, segment === 'workout' && trainingOpen && !!exercise.data);

  const header = <PeriodHeader grid={grid} period={period} onPeriod={onPeriod} today={today} c={c} />;
  if (error && !items) {
    return (
      <GlassPress c={c} accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} radius={14} style={styles.state}>
        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{error}</Text>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
      </GlassPress>
    );
  }
  if (!items) return <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />;
  if (!hasAny(segment, items, span)) {
    const word = segment === 'pitch' ? '투구' : segment === 'workout' ? '운동' : '암케어';
    return (
      <View>
        {header}
        <EmptySegment icon={segment === 'pitch' ? 'baseball' : segment === 'workout' ? 'training' : 'arm'}
          tone={segment === 'pitch' ? TONE.sky : segment === 'workout' ? TONE.white : TONE.care}
          title={`${word} 기록이 없어요`} action={`＋ ${word} 기록하기`} onAction={() => onAdd(segment)} c={c} />
      </View>
    );
  }
  return (
    <View>
      {header}
      <View style={styles.cards}>
        {segment === 'pitch' ? <PitchCards items={items} grid={grid} span={span} today={today} units={units} c={c} />
          : segment === 'workout' ? (
            <WorkoutCards items={items} span={span} units={units} exercise={exercise} records={personalRecords(bests, prior)}
              trainingOpen={trainingOpen} onOpenPrograms={onOpenPrograms} c={c} />
          ) : <ArmcareCards items={items} span={span} today={today} c={c} />}
      </View>
    </View>
  );
}

/** 기간 — 화면에 한 번만. 누르면 기간 목록, '직접 고르기'는 날짜 시트 */
function PeriodHeader({ grid, period, onPeriod, today, c }: { grid: Grid; period: DashPeriod; onPeriod: (p: DashPeriod) => void; today: string; c: Palette }) {
  const [picking, setPicking] = useState(false);
  const custom = typeof period !== 'string';
  return (
    <View style={styles.periodRow}>
      <StatsPicker<DashPreset | 'custom'> title="기간" selected={custom ? 'custom' : period} minWidth={190} c={c}
        options={[...PRESETS.map((p) => ({ value: p.value, label: p.title })), { value: 'custom' as const, label: '직접 고르기' }]}
        onSelect={(v) => (v === 'custom' ? setPicking(true) : onPeriod(v))}
        trigger={(open, expanded) => (
          <Press accessibilityRole="button" accessibilityLabel={`기간 ${grid.title}`} accessibilityHint="기간 바꾸기" accessibilityState={{ expanded }} onPress={open} style={styles.period}>
            <Text maxFontSizeMultiplier={1.4} style={[styles.periodText, { color: c.ink }]}>{grid.title}</Text>
            <Icon name="chevron-down" size={16} color={c.muted} />
          </Press>
        )} />
      {picking ? (
        <RecordsRangeSheet initial={custom ? period : { from: grid.buckets[0].from, to: today }} today={today} c={c} onClose={() => setPicking(false)}
          onApply={(range) => { setPicking(false); onPeriod(range); }} />
      ) : null}
    </View>
  );
}

function PitchCards({ items, grid, span, today, units, c }: { items: readonly RecordItem[]; grid: Grid; span: Span; today: string; units: Units; c: Palette }) {
  const velo = velocityStats(items, span, priorSpan(span, today));
  const load = pitchLoad(items, grid);
  const sat = satisfactionOf(notesOf(items, span));
  return (
    <>
      {velo ? <VelocityCard v={velo} span={span} compare={grid.label === '직접' ? '앞 기간보다' : `앞 ${grid.label}보다`} units={units} c={c} /> : null}
      {load ? <LoadCard load={load} grid={grid} c={c} /> : null}
      {sat ? <SenseCard sat={sat} c={c} /> : null}
    </>
  );
}

function WorkoutCards({ items, span, units, exercise, records, trainingOpen, onOpenPrograms, c }: {
  items: readonly RecordItem[]; span: Span; units: Units;
  exercise: { data: ExerciseRange | null; loading: boolean; error: string | null; closed: boolean };
  records: ReturnType<typeof personalRecords>; trainingOpen: boolean; onOpenPrograms: () => void; c: Palette;
}) {
  const sum = workoutSummary(items, span);
  const comp = compositionOf(exercise.data);
  const programs = programsOf(exercise.data, items, span);
  return (
    <>
      {sum ? <SummaryCard sum={sum} c={c} /> : null}
      {trainingOpen && exercise.loading ? <ActivityIndicator accessibilityLabel="운동 기록 불러오는 중" color={c.link} style={styles.state} /> : null}
      {records.length ? <RecordsCard records={records} units={units} onOpen={(r) => openExerciseDetail({ id: r.id, title: r.title })} c={c} /> : null}
      {comp ? <BalanceCard comp={comp} c={c} /> : null}
      {programs.length ? <ProgramsCard rows={programs} onOpen={onOpenPrograms} c={c} /> : null}
    </>
  );
}

function ArmcareCards({ items, span, today, c }: { items: readonly RecordItem[]; span: Span; today: string; c: Palette }) {
  const pdc = pitchDayCare(items, span);
  const tiers = tierSplit(items, span);
  const areas = areaStats(items, span, today);
  return (
    <>
      {pdc ? <PitchDayCard pdc={pdc} c={c} /> : null}
      {tiers ? <TierCard rows={tiers} c={c} /> : null}
      {areas ? <AreasCard stats={areas} c={c} /> : null}
    </>
  );
}

/* ---------- 앞 최고 받기 — 계정 · 기간 첫날 · 운동 · 견줌 열쇠마다 한 번 ---------- */
type Answer = { ok: true; bests: Record<string, PriorBest> } | { ok: false; to?: string; error?: string };
const priorCache = new Map<string, Promise<Record<string, PriorBest> | null>>();
function usePriorBests(bests: ReturnType<typeof periodBests>, before: string, enabled: boolean): Record<string, PriorBest> | null {
  const ids = bests.map((b) => b.id);
  const keys = Object.fromEntries(bests.filter((b) => b.kind === 'weight').map((b) => [b.id, b.key]));
  const cacheKey = enabled && ids.length ? `${sessionEpoch()}|${before}|${JSON.stringify(keys)}|${ids.join(',')}` : null;
  const [answer, setAnswer] = useState<{ key: string; bests: Record<string, PriorBest> | null } | null>(null);
  useEffect(() => {
    if (!cacheKey) return;
    let alive = true;
    let p = priorCache.get(cacheKey);
    if (!p) {
      p = rpc<Answer>('app-training-parts.loadAppPriorBests', ids, before, keys).then((a) => (a.ok ? a.bests : null), () => null);
      priorCache.set(cacheKey, p);
      void p.then((v) => { if (!v) priorCache.delete(cacheKey as string); });
      if (priorCache.size > 12) priorCache.delete(priorCache.keys().next().value as string);
    }
    void p.then((v) => { if (alive) setAnswer({ key: cacheKey, bests: v }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 열쇠에 계정 · 기간 · 운동 · 견줌 열쇠가 다 들었다
  }, [cacheKey]);
  return answer && answer.key === cacheKey ? answer.bests : null;
}

const styles = StyleSheet.create({
  state: { padding: 16, alignItems: 'center', gap: 6 },
  periodRow: { flexDirection: 'row', marginBottom: 8, marginHorizontal: 2 },
  period: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  periodText: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4 },
  cards: { gap: 12 },
});
