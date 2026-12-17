/**
 * 기록 › 통계(시안 18, 2026-12-17 김민 확정) — 위는 고른 주의 주인공 카드, 아래는 고른 기간 분석.
 * 받기: 기록은 창(400일) · 옛 부분을 같은 길로(store.useRecordsStatsItems), 운동 세트는 운동을 볼 때만(exercise-stats.useExerciseRange),
 * 개인 기록의 앞 최고는 그 기간 운동만(loadAppPriorBests). 화면 숫자는 모두 ./model 에서 온다.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import type { ExerciseRange } from '@/lib/workout/exercise-range';
import type { PriorBest } from '@/lib/workout/bests';
import { rpc, sessionEpoch } from '~/lib/rpc';
import { TYPE, type Palette } from '~/lib/ui';
import { GlassPress } from '~/shell/glass-press';
import { useCoachAttach } from '~/coach/attach-store';
import { statsAttachOf } from '~/coach/attach-model';
import { RECORDS_PATH } from '~/records/intent';
import { DEFAULT_CHOICE, type StatsChoice, type Units } from '../pitcher-stats';
import { useExerciseRange } from '../exercise-stats';
import { useRecordsStatsItems } from '../store';
import { savedRecords } from '../model';
import { openExerciseDetail } from '../exercise-sheet';
import {
  analysisSpan, areaDays, careCalendar, careRanking, compositionOf, drillOf, effortTrend, gridOf, hasAny, loadSpan, mixOf, notesOf, periodBests,
  personalRecords, pitchDayCare, programsOf, rhythmOf, satisfactionOf, velocityOf, type DashPeriod, type Segment, type Span,
} from './model';
import { HeroCard } from './hero';
import {
  AreasCard, CalendarCard, CompositionCard, DrillRow, EffortCard, EmptySegment, MixCard, NotesCarousel, PitchDayCard, ProgramsCard, RankCard,
  RecordsCard, RhythmCard, SatisfactionCard, VelocityCard,
} from './cards';
import { TONE } from './parts';

/** 코치에 물을 때 붙일 통계 — 고른 묶음과 기간만(숫자는 보내지 않는다) */
const ATTACH: Record<Segment, StatsChoice> = {
  pitch: { ...DEFAULT_CHOICE, metric: 'volume' },
  workout: { ...DEFAULT_CHOICE, metric: 'workload', workload: 'days' },
  armcare: { ...DEFAULT_CHOICE, metric: 'recovery', recovery: 'armcare' },
};

export function RecordsDashboard({ segment, period, onPeriod, base, revision, measurementsAllowed, today, units, trainingOpen, onOpenDay, onAdd, onOpenPrograms, onRetry, c }: {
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
  onOpenDay: (date: string, category: 'pitch' | 'training', recordId?: string) => void;
  onAdd: (segment: Segment) => void;
  onOpenPrograms: () => void;
  onRetry: () => void;
  c: Palette;
}) {
  const grid = useMemo(() => gridOf(period, today), [period, today]);
  const span = useMemo(() => analysisSpan(grid), [grid]);
  const loaded = useRecordsStatsItems(loadSpan(grid), base, true, revision);
  const items = useMemo(() => loaded.items
    ? savedRecords(measurementsAllowed ? loaded.items : loaded.items.filter((r) => r.kind !== 'pitch' || !r.measurement))
    : null, [loaded.items, measurementsAllowed]);
  const error = loaded.error;
  const [selected, setSelected] = useState<number | null>(null);
  const [mixBy, setMixBy] = useState<'type' | 'effort'>('type');
  /* 기간 · 묶음이 바뀌면 고른 막대를 놓는다(다른 그리드의 같은 번호는 다른 주) */
  const gridKey = `${segment}|${grid.buckets[0].from}|${grid.buckets.length}`;
  const [seenKey, setSeenKey] = useState(gridKey);
  if (seenKey !== gridKey) { setSeenKey(gridKey); setSelected(null); }
  useCoachAttach(statsAttachOf(ATTACH[segment], span), RECORDS_PATH);

  const exercise = useExerciseRange(span, segment === 'workout' && trainingOpen, revision);
  const bests = useMemo(() => periodBests(exercise.data), [exercise.data]);
  const prior = usePriorBests(bests, span.from, segment === 'workout' && trainingOpen && !!exercise.data);

  if (error && !items) {
    return (
      <GlassPress c={c} accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} radius={14} style={styles.state}>
        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{error}</Text>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
      </GlassPress>
    );
  }
  if (!items) return <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />;
  if (!hasAny(segment, items, { from: loadSpan(grid).from, to: span.to })) {
    const word = segment === 'pitch' ? '투구' : segment === 'workout' ? '운동' : '암케어';
    return (
      <EmptySegment icon={segment === 'pitch' ? 'baseball' : segment === 'workout' ? 'training' : 'arm'}
        tone={segment === 'pitch' ? TONE.sky : segment === 'workout' ? TONE.white : TONE.care}
        title={`${word} 기록이 없어요`} action={`＋ ${word} 기록하기`} onAction={() => onAdd(segment)} c={c} />
    );
  }
  return (
    <View>
      <HeroCard segment={segment} items={items} grid={grid} period={period} onPeriod={onPeriod} selected={selected} onSelect={setSelected}
        today={today} onOpenDay={(date) => onOpenDay(date, segment === 'pitch' ? 'pitch' : 'training')} c={c} />
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.period, { color: c.ink }]}>{grid.title}</Text>
      {segment === 'pitch' ? <PitchAnalysis items={items} span={span} today={today} units={units} mixBy={mixBy} onMixBy={setMixBy} onOpenDay={onOpenDay} c={c} />
        : segment === 'workout' ? (
          <WorkoutAnalysis items={items} grid={grid} span={span} units={units} exercise={exercise} records={personalRecords(bests, prior)}
            trainingOpen={trainingOpen} onOpenPrograms={onOpenPrograms} c={c} />
        ) : <ArmcareAnalysis items={items} span={span} today={today} onOpenDay={onOpenDay} c={c} />}
    </View>
  );
}

function PitchAnalysis({ items, span, today, units, mixBy, onMixBy, onOpenDay, c }: {
  items: readonly RecordItem[]; span: Span; today: string; units: Units; mixBy: 'type' | 'effort'; onMixBy: (b: 'type' | 'effort') => void;
  onOpenDay: (date: string, category: 'pitch' | 'training', recordId?: string) => void; c: Palette;
}) {
  const notes = notesOf(items, span);
  const sat = satisfactionOf(notes);
  const mix = mixOf(items, span, mixBy);
  const velo = velocityOf(items, span);
  const rhythm = rhythmOf(items, span, today);
  const drill = drillOf(items, span);
  return (
    <>
      {notes.length ? (
        <>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.sub, { color: c.ink }]}>불펜 노트</Text>
          <NotesCarousel notes={notes} onOpen={(n) => onOpenDay(n.date, 'pitch', n.id)} c={c} />
        </>
      ) : null}
      {sat ? <SatisfactionCard sat={sat} c={c} /> : null}
      {mix ? <MixCard mix={mix} by={mixBy} onBy={onMixBy} c={c} /> : null}
      {velo ? <VelocityCard series={velo} units={units} c={c} /> : null}
      {rhythm ? <RhythmCard rhythm={rhythm} c={c} /> : null}
      {drill ? <DrillRow drill={drill} onOpen={() => onOpenDay(drill.lastDate, 'training')} c={c} /> : null}
    </>
  );
}

function WorkoutAnalysis({ items, grid, span, units, exercise, records, trainingOpen, onOpenPrograms, c }: {
  items: readonly RecordItem[]; grid: ReturnType<typeof gridOf>; span: Span; units: Units;
  exercise: { data: ExerciseRange | null; loading: boolean; error: string | null; closed: boolean };
  records: ReturnType<typeof personalRecords>; trainingOpen: boolean; onOpenPrograms: () => void; c: Palette;
}) {
  const comp = compositionOf(exercise.data);
  const effort = effortTrend(items, grid);
  const programs = programsOf(exercise.data, items, span);
  return (
    <>
      {trainingOpen && exercise.loading ? <ActivityIndicator accessibilityLabel="운동 기록 불러오는 중" color={c.link} style={styles.state} /> : null}
      {records.length ? <RecordsCard records={records} units={units} onOpen={(r) => openExerciseDetail({ id: r.id, title: r.title })} c={c} /> : null}
      {comp ? <CompositionCard comp={comp} c={c} /> : null}
      {effort ? <EffortCard trend={effort} c={c} /> : null}
      {programs.length ? <ProgramsCard rows={programs} onOpen={onOpenPrograms} c={c} /> : null}
    </>
  );
}

function ArmcareAnalysis({ items, span, today, onOpenDay, c }: {
  items: readonly RecordItem[]; span: Span; today: string; onOpenDay: (date: string, category: 'pitch' | 'training') => void; c: Palette;
}) {
  const pdc = pitchDayCare(items, span);
  const cal = careCalendar(items, today);
  const areas = areaDays(items, span);
  const rank = careRanking(items, span);
  return (
    <>
      {pdc ? <PitchDayCard pdc={pdc} c={c} /> : null}
      {cal ? <CalendarCard weeks={cal} onOpen={(date) => onOpenDay(date, 'training')} c={c} /> : null}
      {areas ? <AreasCard days={areas} c={c} /> : null}
      {rank.length ? <RankCard rank={rank} c={c} /> : null}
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
  period: { fontSize: 22, fontWeight: '700', letterSpacing: -0.6, marginTop: 30, marginHorizontal: 2 },
  sub: { fontSize: 18, fontWeight: '700', letterSpacing: -0.4, marginTop: 22, marginBottom: 12, marginHorizontal: 2 },
});
