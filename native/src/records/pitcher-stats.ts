/**
 * SINKER-STATS-02 — one pure model for Records › 통계. The overview, the chart, the in-place table, the selected readout, comparison and the
 * VoiceOver text all read the same StatsChart built here, so a number never differs between them.
 *
 * Observation rules (inherited from RECORDS-STATS-COMPACT01, model.ts):
 * - Saved records only (isSavedRecord); one record id counts once; both range ends inclusive; player-local date keys.
 * - A recorded rest (휴식) and a standalone speed measurement throw no pitches and are no throwing session. Missing stays missing (null),
 *   a genuine saved 0 stays 0, a recorded rest is shown as 휴식 기록 — never inferred from silence.
 * - Workout days / minutes / sets follow performedWorkout and statsOverview: seconds summed then converted once, sets once per date.
 * Canonical units (km/h, kg, seconds) are aggregated first and converted only when formatted.
 */
import type { RecordItem } from '@/lib/records/day-records';
import { shiftDateKey } from '@/lib/pitch-stats';
import { round1, toSpeed, toWeight, type SpeedUnit, type WeightUnit } from '@/lib/units';
import type { ExerciseRange, ExerciseRangeExercise, ExerciseRangeSet } from '@/lib/workout/exercise-range';
import { weekdayKo } from '~/home/plan-model';
import {
  bucketSizeOf, isSavedRecord, korDay, niceMax, performedWorkout, priorBuckets, priorRange, rangeDays, recordsRange, statsBuckets,
  type BucketSize, type RecordsPeriod, type RecordsRange,
} from '~/records/model';

/* ---------------- choices ---------------- */

export type PitchMetric = 'volume' | 'speed' | 'effort' | 'frequency';
export type WorkoutMetric = 'workload' | 'exercise' | 'bodyParts' | 'recovery';
export type StatsKey = PitchMetric | WorkoutMetric;
export type StatsGroup = 'pitch' | 'workout';
export type SessionScope = 'all' | 'game' | 'bullpen' | 'other';
export type EffortBand = 'all' | 'lt70' | 'mid' | 'gte90';
export type FrequencyMode = 'sessions' | 'days';
export type WorkloadMode = 'days' | 'minutes' | 'sets';
export type RecoveryMode = 'armcare' | 'drill';
export type ExerciseMode = 'weight' | 'sets' | 'reps' | 'hold';
/** Where a recorded speed came from — derived from the saved session type, or the standalone measurement record. */
export type SpeedSource = 'all' | 'game' | 'bullpen' | 'measure' | 'other';
/** What the second series is — the prior period, or one meaningful companion measure. At most two series ever. */
export type Companion = 'prior' | 'effort' | 'volume';

export type StatsChoice = {
  metric: StatsKey;
  scope: SessionScope;
  band: EffortBand;
  frequency: FrequencyMode;
  workload: WorkloadMode;
  recovery: RecoveryMode;
  /** Selected exercise id (운동별 기록) — null shows the ranking. Session-only, never persisted (it depends on the range). */
  exercise: string | null;
  exerciseMode: ExerciseMode;
  /** 구속 source filter (전체 · 경기 · 불펜 · 측정 · 기타). */
  source: SpeedSource;
};

export const DEFAULT_CHOICE: StatsChoice = {
  metric: 'volume', scope: 'all', band: 'all', frequency: 'sessions', workload: 'days', recovery: 'armcare', exercise: null, exerciseMode: 'weight', source: 'all',
};

export const METRIC_GROUPS: readonly { group: StatsGroup; label: string; items: readonly { value: StatsKey; label: string }[] }[] = [
  { group: 'pitch', label: '투구', items: [
    { value: 'volume', label: '투구량' }, { value: 'speed', label: '구속' }, { value: 'effort', label: '투구 강도' }, { value: 'frequency', label: '투구 빈도' },
  ] },
  { group: 'workout', label: '운동', items: [
    { value: 'workload', label: '운동량' }, { value: 'exercise', label: '운동별 기록' }, { value: 'bodyParts', label: '부위별 세트' }, { value: 'recovery', label: '암케어·드릴' },
  ] },
];
export const groupOf = (metric: StatsKey): StatsGroup => (metric === 'workload' || metric === 'exercise' || metric === 'bodyParts' || metric === 'recovery' ? 'workout' : 'pitch');
export const metricLabel = (metric: StatsKey) => METRIC_GROUPS.flatMap((g) => g.items).find((i) => i.value === metric)?.label ?? '투구량';

export const SCOPE_LABEL: Record<SessionScope, string> = { all: '전체', game: '경기', bullpen: '불펜', other: '기타' };
export const SOURCE_LABEL: Record<SpeedSource, string> = { all: '전체', game: '경기', bullpen: '불펜', measure: '측정', other: '기타' };
/** The short visible bucket policy label (7/30일 day, 90일 week, long custom month). */
export const bucketWord = (size: BucketSize) => (size === 'day' ? '일별' : size === 'week' ? '주별' : '월별');
/** The chart is narrower than the overview totals — the overview then says 전체 so the two never read as the same scope. */
const usesScope = (metric: StatsKey) => metric === 'volume' || metric === 'effort' || metric === 'frequency';
export const chartFiltered = (c: StatsChoice) =>
  (usesScope(c.metric) && c.scope !== 'all') || (c.metric === 'speed' && (c.band !== 'all' || c.source !== 'all'));
/** One tap on an overview total opens its chart: 투구 → 투구량, 운동 → 운동량 (period, submetric choices and scroll untouched). */
export const choiceForGroup = (group: StatsGroup, c: StatsChoice): StatsChoice => ({ ...c, metric: group === 'pitch' ? 'volume' : 'workload', exercise: null });
export const BAND_OPTIONS: readonly { value: EffortBand; label: string }[] = [
  { value: 'all', label: '전체' }, { value: 'lt70', label: '70% 미만' }, { value: 'mid', label: '70–89%' }, { value: 'gte90', label: '90% 이상' },
];
export const FREQUENCY_OPTIONS: readonly { value: FrequencyMode; label: string }[] = [{ value: 'sessions', label: '횟수' }, { value: 'days', label: '일수' }];
export const WORKLOAD_OPTIONS: readonly { value: WorkloadMode; label: string }[] = [{ value: 'days', label: '일수' }, { value: 'minutes', label: '시간' }, { value: 'sets', label: '세트' }];
export const RECOVERY_OPTIONS: readonly { value: RecoveryMode; label: string }[] = [{ value: 'armcare', label: '암케어' }, { value: 'drill', label: '드릴' }];
export const EXERCISE_MODE_LABEL: Record<ExerciseMode, string> = { weight: '최고 중량', sets: '세트', reps: '반복', hold: '시간' };

/** Companions that mean something for this metric. Prior period is always first. Ranking (운동별 기록 without an exercise) has none. */
export function compareOptions(choice: StatsChoice): { value: Companion; label: string }[] {
  if (choice.metric === 'exercise' && !choice.exercise) return [];
  const out: { value: Companion; label: string }[] = [{ value: 'prior', label: '이전 기간' }];
  if (choice.metric === 'volume') out.push({ value: 'effort', label: '투구 강도' });
  else if (choice.metric === 'speed') out.push({ value: 'effort', label: '최고 구속 시 강도' });
  else if (choice.metric === 'workload') out.push({ value: 'volume', label: '투구량' });
  return out;
}
/** Changing the primary metric clears an incompatible comparison. */
export const validCompare = (choice: StatsChoice, compare: Companion | null): Companion | null =>
  compare && compareOptions(choice).some((o) => o.value === compare) ? compare : null;

/* ---------------- session typing ---------------- */

type Pitch = Extract<RecordItem, { kind: 'pitch' }>;
type Training = Extract<RecordItem, { kind: 'training' }>;
/** Canonical lib/session-type names: 경기 → 경기, 불펜 → 불펜, everything else (라이브 · 캐치볼 · unknown historical) → 기타. */
export function scopeOfSession(title: string): Exclude<SessionScope, 'all'> {
  return title === '경기' ? 'game' : title === '불펜' ? 'bullpen' : 'other';
}
/** A thrown session: saved pitch log that is neither a recorded rest nor a standalone measurement. */
export const isThrowingSession = (r: RecordItem): r is Pitch => r.kind === 'pitch' && isSavedRecord(r) && !r.rested && !r.measurement;
const inScope = (r: Pitch, scope: SessionScope) => scope === 'all' || scopeOfSession(r.title) === scope;
/** A speed's source: a standalone measurement record, else the saved session type (경기 · 불펜 · everything else 기타). */
export const sourceOf = (r: Pitch): Exclude<SpeedSource, 'all'> => (r.measurement ? 'measure' : scopeOfSession(r.title));
const effortOf = (r: Pitch): number | null => (r.effortPct != null && Number.isFinite(r.effortPct) ? Math.max(0, Math.min(100, r.effortPct)) : null);
export function effortInBand(effort: number | null, band: EffortBand): boolean {
  if (band === 'all') return true;
  if (effort == null) return false;
  return band === 'lt70' ? effort < 70 : band === 'mid' ? effort >= 70 && effort < 90 : effort >= 90;
}

/** De-duplicated saved records in range (same id once — optimistic + saved copies collapse). */
function unique(items: readonly RecordItem[], range: RecordsRange): RecordItem[] {
  const seen = new Set<string>();
  const out: RecordItem[] = [];
  for (const r of items) {
    if (r.date < range.from || r.date > range.to || seen.has(r.id) || !isSavedRecord(r)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

/* ---------------- peaks (speed) ---------------- */

export type Peak = { kmh: number; effort: number | null; date: string; id: string; source: Exclude<SpeedSource, 'all'> };
/**
 * Highest session peak. Ties are deterministic and never merged: the later saved time wins, then the larger id — the winner's own effort
 * is paired (or missing), never borrowed from the other tied session.
 */
function betterPeak(a: Peak & { at: string }, b: Peak & { at: string }) {
  if (a.kmh !== b.kmh) return a.kmh > b.kmh ? a : b;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  return a.id > b.id ? a : b;
}
/** Speed-eligible: a saved, non-rest pitch row with a peak. Standalone measurements count here only when the list carries them (permission). */
const speedEligible = (r: RecordItem): r is Pitch => r.kind === 'pitch' && isSavedRecord(r) && !r.rested && r.maxKmh != null && r.maxKmh > 0;

/* ---------------- labels ---------------- */

const yearOf = (key: string) => key.slice(0, 4);
const lastDayOf = (key: string) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).getUTCDate();
export const shortDay = (key: string) => `${Number(key.slice(5, 7))}.${Number(key.slice(8, 10))}`;
/** Bucket name — year added when not this year; whole months as 'YYYY년 M월', clipped weeks/months as a date span. */
export function bucketLabel(b: { from: string; to: string }, size: BucketSize, today: string): string {
  const year = yearOf(b.from) !== yearOf(today) || yearOf(b.to) !== yearOf(today) ? `${yearOf(b.from)}년 ` : '';
  if (b.from === b.to) return `${year}${korDay(b.from)} ${weekdayKo(b.from)}`;
  const sameMonth = b.from.slice(0, 7) === b.to.slice(0, 7);
  if (size === 'month' && sameMonth && b.from.endsWith('-01') && Number(b.to.slice(8)) === lastDayOf(b.to)) {
    return `${yearOf(b.from)}년 ${Number(b.from.slice(5, 7))}월`;
  }
  return `${year}${korDay(b.from)} – ${sameMonth ? `${Number(b.to.slice(8))}일` : korDay(b.to)}`;
}
/** A week or month bucket clipped by the range edge covers fewer days than its name suggests. */
export function partialBucket(b: { from: string; to: string }, size: BucketSize): boolean {
  if (size === 'day') return false;
  const days = rangeDays(b);
  if (size === 'week') return days < 7;
  return !(b.from.endsWith('-01') && Number(b.to.slice(8)) === lastDayOf(b.to));
}
/** Axis tick under the plot. */
export const axisLabel = (b: { from: string }, size: BucketSize) =>
  size === 'month' ? `${yearOf(b.from).slice(2)}.${Number(b.from.slice(5, 7))}` : shortDay(b.from);
/** 'M.D – M.D' with the year when it differs from today. */
export function spanText({ from, to }: RecordsRange, today: string) {
  const show = (d: string) => `${yearOf(d) !== yearOf(today) ? `${yearOf(d).slice(2)}. ` : ''}${shortDay(d)}`;
  return from === to ? show(from) : `${show(from)} – ${show(to)}`;
}

const num = (v: number) => Math.round(v).toLocaleString('ko-KR');
const sign = (v: number, text: string) => (v > 0 ? `+${text}` : v < 0 ? `−${text.replace(/^-/, '')}` : text);

/* ---------------- chart model ---------------- */

export type Units = { speed: SpeedUnit; weight: WeightUnit };
export type Mark = 'bar' | 'stack' | 'dot' | 'strip';
export type ChartSeries = {
  key: 'primary' | Companion | RecoveryMode;
  label: string;
  /** Unit beside the series (the canonical value is converted only by format). */
  unit: string;
  mark: Mark;
  values: (number | null)[];
  /** 경기 · 불펜 · 기타 per slot (투구량, all scope only). */
  stacks: [number, number, number][] | null;
  samples: number[];
  /** Slot had only a recorded rest (no thrown pitches) — shown as 휴식 기록, not 0, not missing. */
  rest: boolean[];
  /** Plot range in canonical units. */
  top: number;
  bottom: number;
  format: (value: number) => string;
  /** Period value from eligible observations (sum, max or mean of sessions — never a mean of bucket means). */
  total: number | null;
  /** How total is described ('합계', '기간 최고', '평균'). */
  totalWord: string;
  /** Range comes from the data (speed, weight) or is fixed (effort 0–100%) rather than zero-based counts. */
  bounded: boolean;
};

export type ReadoutLine = { text: string; muted?: boolean };
export type Readout = { title: string; lines: ReadoutLine[]; spoken: string; partial: boolean };
export type TableRow = {
  index: number; label: string; primary: string; secondary: string | null; spoken: string;
  /** The matching prior period date(s) for a compact value (comparison only). */
  secondaryDate?: string;
  /** Current minus prior in this slot, never a difference between unlike units. */
  delta?: string | null;
  /** A selected missing slot kept identifiable in the table (no list of missing days). */
  missing?: boolean;
};

export type StatsChart = {
  key: StatsKey;
  size: BucketSize;
  /** Only the preset 30-day comparison starts with six pairs of five-day aggregates. */
  grouped: boolean;
  slots: RecordsRange[];
  /** Prior-period slots (aligned i-th to i-th), when comparing with the prior period. */
  priorSlots: RecordsRange[] | null;
  /** Their actual dates as shown ('12.2', '11.3 – 9일'), aligned with slots. */
  priorDates: string[] | null;
  priorRange: RecordsRange | null;
  primary: ChartSeries;
  /** The primary's own range before a comparison shared one scale — equal means the second series can draw in without moving the axis. */
  ownTop: number;
  ownBottom: number;
  secondary: ChartSeries | null;
  secondaryKind: Companion | null;
  /** prior: two periods on the same scale. pair: two aligned mini plots with one time axis. */
  layout: 'single' | 'overlay' | 'pair';
  /** Line under the header when nothing is selected. */
  context: string;
  contextSpoken: string;
  /** Current minus prior (%p for effort), null unless both periods have a numeric observation. */
  delta: string | null;
  /** No observation at all in the current range for this metric (and no comparison data). */
  empty: string | null;
  /** One extra summary line for the table (e.g. longest throwing streak). */
  summary: string | null;
  readout: (i: number) => Readout;
  rows: TableRow[];
  /** Day buckets only: saved record ids that make up each slot (an original-record link only when exactly one). Null for aggregates. */
  recordIds: string[][] | null;
  /** Spoken description of the whole plot. */
  spoken: string;
};

export type StatsInput = {
  items: readonly RecordItem[];
  priorItems: readonly RecordItem[] | null;
  period: RecordsPeriod;
  today: string;
  choice: StatsChoice;
  compare: Companion | null;
  /** Reveal the underlying days of a 30-day comparison, without changing the period totals. */
  daily?: boolean;
  units: Units;
  exercise?: ExerciseRange | null;
  priorExercise?: ExerciseRange | null;
};

type SlotAcc = { value: number | null; samples: number; rest: boolean; stack?: [number, number, number]; peak?: Peak | null; sets?: ExerciseRangeSet[]; ids: string[]; restIds: string[] };
type Built = Omit<ChartSeries, 'key' | 'label' | 'unit' | 'mark' | 'format' | 'top' | 'bottom' | 'totalWord' | 'bounded'> & { slotsAcc: SlotAcc[] };

function slotIndex(slots: readonly RecordsRange[]) {
  return (date: string) => {
    let lo = 0;
    let hi = slots.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (date < slots[mid].from) hi = mid - 1;
      else if (date > slots[mid].to) lo = mid + 1;
      else return mid;
    }
    return -1;
  };
}
const fresh = (n: number): SlotAcc[] => Array.from({ length: n }, () => ({ value: null, samples: 0, rest: false, ids: [], restIds: [] }));
const finish = (acc: SlotAcc[], total: number | null): Built => ({
  values: acc.map((a) => a.value),
  stacks: acc.some((a) => a.stack) ? acc.map((a) => a.stack ?? [0, 0, 0]) : null,
  samples: acc.map((a) => a.samples),
  rest: acc.map((a) => a.rest && a.value == null),
  total,
  slotsAcc: acc,
});

/** 투구량 — completed thrown pitches per slot (scope filtered), stacked by session type when unfiltered. */
function volumeOf(items: readonly RecordItem[], range: RecordsRange, slots: RecordsRange[], scope: SessionScope): Built {
  const at = slotIndex(slots);
  const acc = fresh(slots.length);
  let total: number | null = null;
  for (const r of unique(items, range)) {
    const i = at(r.date);
    if (i < 0) continue;
    if (r.kind === 'pitch' && r.rested) { acc[i].rest = true; acc[i].restIds.push(r.id); continue; }
    if (!isThrowingSession(r) || !inScope(r, scope)) continue;
    const a = acc[i];
    a.value = (a.value ?? 0) + r.pitches;
    a.samples++;
    a.ids.push(r.id);
    if (scope === 'all') {
      a.stack ??= [0, 0, 0];
      a.stack[['game', 'bullpen', 'other'].indexOf(scopeOfSession(r.title))] += r.pitches;
    }
    total = (total ?? 0) + r.pitches;
  }
  return finish(acc, total);
}

/** 투구 강도 — unweighted mean of session effort per slot; period mean from the same sessions (not from slot means). */
function effortSeries(items: readonly RecordItem[], range: RecordsRange, slots: RecordsRange[], scope: SessionScope): Built {
  const at = slotIndex(slots);
  const acc = fresh(slots.length);
  const sums = slots.map(() => 0);
  let sum = 0;
  let n = 0;
  for (const r of unique(items, range)) {
    if (!isThrowingSession(r) || !inScope(r, scope)) continue;
    const e = effortOf(r);
    const i = at(r.date);
    if (e == null || i < 0) continue;
    sums[i] += e;
    acc[i].samples++;
    acc[i].ids.push(r.id);
    sum += e;
    n++;
  }
  acc.forEach((a, i) => { if (a.samples) a.value = sums[i] / a.samples; });
  return finish(acc, n ? sum / n : null);
}

/** 구속 — each slot's highest eligible session peak, with that same session's effort (band filter on recorded effort only). */
function speedSeries(items: readonly RecordItem[], range: RecordsRange, slots: RecordsRange[], band: EffortBand, source: SpeedSource): Built {
  const at = slotIndex(slots);
  const acc = fresh(slots.length);
  let best: (Peak & { at: string }) | null = null;
  for (const r of unique(items, range)) {
    if (!speedEligible(r) || (source !== 'all' && sourceOf(r) !== source)) continue;
    const e = effortOf(r);
    if (!effortInBand(e, band)) continue;
    const i = at(r.date);
    if (i < 0) continue;
    const p = { kmh: r.maxKmh as number, effort: e, date: r.date, id: r.id, at: r.at ?? '', source: sourceOf(r) };
    const cur = acc[i].peak as (Peak & { at: string }) | undefined | null;
    acc[i].peak = cur ? betterPeak(cur, p) : p;
    acc[i].samples++;
    best = best ? betterPeak(best, p) : p;
  }
  acc.forEach((a) => { a.value = a.peak ? a.peak.kmh : null; if (a.peak) a.ids = [a.peak.id]; });
  const out = finish(acc, best?.kmh ?? null);
  return out;
}

/** 투구 빈도 — distinct throwing sessions, or distinct throwing dates. */
function frequencySeries(items: readonly RecordItem[], range: RecordsRange, slots: RecordsRange[], mode: FrequencyMode, scope: SessionScope): Built {
  const at = slotIndex(slots);
  const acc = fresh(slots.length);
  const dates = new Set<string>();
  let sessions = 0;
  for (const r of unique(items, range)) {
    const i = at(r.date);
    if (i < 0) continue;
    if (r.kind === 'pitch' && r.rested) { acc[i].rest = true; acc[i].restIds.push(r.id); continue; }
    if (!isThrowingSession(r) || !inScope(r, scope)) continue;
    sessions++;
    acc[i].ids.push(r.id);
    if (mode === 'sessions') {
      acc[i].value = (acc[i].value ?? 0) + 1;
      acc[i].samples++;
    } else if (!dates.has(r.date)) {
      acc[i].value = (acc[i].value ?? 0) + 1;
      acc[i].samples++;
    }
    dates.add(r.date);
  }
  return finish(acc, mode === 'sessions' ? (sessions || null) : (dates.size || null));
}

/** 운동량 — workout days, minutes (seconds summed, converted once) or saved sets (once per date). */
function workloadSeries(items: readonly RecordItem[], range: RecordsRange, slots: RecordsRange[], mode: WorkloadMode): Built {
  const at = slotIndex(slots);
  const acc = fresh(slots.length);
  const days = new Set<string>();
  const setsByDate = new Map<string, number>();
  const seconds = slots.map(() => 0);
  const timed = slots.map(() => false);
  let totalSeconds = 0;
  let anyTime = false;
  for (const r of unique(items, range)) {
    if (r.kind !== 'training' || !performedWorkout(r as Training)) continue;
    const t = r as Training;
    const i = at(t.date);
    if (i < 0) continue;
    acc[i].ids.push(t.id);
    if (mode === 'days' && !days.has(t.date)) {
      acc[i].value = (acc[i].value ?? 0) + 1;
      acc[i].samples++;
    }
    days.add(t.date);
    if (mode === 'sets' && (t.setCount ?? 0) > 0) setsByDate.set(t.date, Math.max(setsByDate.get(t.date) ?? 0, t.setCount ?? 0));
    if (mode === 'minutes' && !t.active) {
      const s = t.seconds ?? (t.minutes != null ? t.minutes * 60 : null);
      if (s != null && s > 0) {
        seconds[i] += s;
        timed[i] = true;
        acc[i].samples++;
        totalSeconds += s;
        anyTime = true;
      }
    }
  }
  if (mode === 'minutes') acc.forEach((a, i) => { if (timed[i]) a.value = seconds[i] / 60; });
  let totalSets: number | null = null;
  if (mode === 'sets') {
    for (const [date, n] of setsByDate) {
      const i = at(date);
      acc[i].value = (acc[i].value ?? 0) + n;
      acc[i].samples++;
      totalSets = (totalSets ?? 0) + n;
    }
  }
  const total = mode === 'days' ? (days.size || null) : mode === 'minutes' ? (anyTime ? totalSeconds / 60 : null) : totalSets;
  return finish(acc, total);
}

/** 암케어 · 드릴 — saved days, each category once per date. */
function recoverySeries(items: readonly RecordItem[], range: RecordsRange, slots: RecordsRange[], kind: RecoveryMode): Built {
  const at = slotIndex(slots);
  const acc = fresh(slots.length);
  const days = new Set<string>();
  for (const r of unique(items, range)) {
    if (r.kind !== kind || days.has(r.date)) continue;
    const i = at(r.date);
    if (i < 0) continue;
    days.add(r.date);
    acc[i].value = (acc[i].value ?? 0) + 1;
    acc[i].samples++;
    acc[i].ids.push(r.id);
  }
  return finish(acc, days.size || null);
}

/* ---------------- exercises (slice C) ---------------- */

export type ExerciseRank = { id: string; title: string; sets: number; days: number; checkDays: number };
/** Every exercise with saved work in the range, by actual saved sets (check-only work ranks after, by days, and never as sets). */
export function exerciseRanking(data: ExerciseRange | null | undefined): ExerciseRank[] {
  if (!data) return [];
  const out = new Map<string, ExerciseRank & { dates: Set<string>; checks: Set<string> }>();
  const row = (e: ExerciseRangeExercise) => {
    let r = out.get(e.id);
    if (!r) out.set(e.id, (r = { id: e.id, title: e.title, sets: 0, days: 0, checkDays: 0, dates: new Set(), checks: new Set() }));
    return r;
  };
  const byId = new Map(data.exercises.map((e) => [e.id, e]));
  for (const s of data.sets) {
    const e = byId.get(s.exerciseId);
    if (!e) continue;
    const r = row(e);
    r.sets++;
    r.dates.add(s.date);
  }
  for (const c of data.checks) {
    const e = byId.get(c.exerciseId);
    if (e) row(e).checks.add(c.date);
  }
  return [...out.values()]
    .map(({ dates, checks, ...r }) => ({ ...r, days: dates.size, checkDays: checks.size }))
    .sort((a, b) => b.sets - a.sets || b.days + b.checkDays - (a.days + a.checkDays) || a.title.localeCompare(b.title, 'ko') || a.id.localeCompare(b.id));
}

/**
 * The comparison key the weight trend uses for one exercise: the key carrying the most comparable sets in the range (ties → the most
 * recent). Sets with another key (different equipment or setting) are excluded from 최고 중량 and named in the context line — loads from
 * different equipment are never combined.
 */
export function exerciseWeightKey(sets: readonly ExerciseRangeSet[]): string | null {
  const count = new Map<string, { n: number; last: string }>();
  for (const s of sets) {
    if (s.metricKg == null || !s.key) continue;
    const c = count.get(s.key) ?? { n: 0, last: '' };
    c.n++;
    if (s.date >= c.last) c.last = s.date;
    count.set(s.key, c);
  }
  let best: [string, { n: number; last: string }] | null = null;
  for (const e of count) if (!best || e[1].n > best[1].n || (e[1].n === best[1].n && e[1].last > best[1].last)) best = e;
  return best?.[0] ?? null;
}
/** Modes that have real data for this exercise, in a stable order. */
export function exerciseModes(ex: ExerciseRangeExercise | undefined, sets: readonly ExerciseRangeSet[]): ExerciseMode[] {
  if (!ex || !sets.length) return [];
  const out: ExerciseMode[] = [];
  if (!ex.inMinutes && sets.some((s) => s.metricKg != null)) out.push('weight');
  out.push('sets');
  if (sets.some((s) => s.reps != null && s.reps > 0)) out.push('reps');
  if (sets.some((s) => s.holdSeconds != null && s.holdSeconds > 0)) out.push('hold');
  return out;
}

function exerciseSeries(data: ExerciseRange | null | undefined, exerciseId: string, mode: ExerciseMode, range: RecordsRange, slots: RecordsRange[], key: string | null): Built {
  const at = slotIndex(slots);
  const acc = fresh(slots.length);
  if (!data) return finish(acc, null);
  let total: number | null = null;
  for (const s of data.sets) {
    if (s.exerciseId !== exerciseId || s.date < range.from || s.date > range.to) continue;
    const i = at(s.date);
    if (i < 0) continue;
    const a = acc[i];
    (a.sets ??= []).push(s);
    if (mode === 'weight') {
      if (!key || s.metricKg == null || s.key !== key) continue;
      a.value = Math.max(a.value ?? 0, s.metricKg);
      a.samples++;
      total = Math.max(total ?? 0, s.metricKg);
    } else if (mode === 'sets') {
      a.value = (a.value ?? 0) + 1;
      a.samples++;
      total = (total ?? 0) + 1;
    } else if (mode === 'reps') {
      if (s.reps == null) continue;
      a.value = (a.value ?? 0) + s.reps;
      a.samples++;
      total = (total ?? 0) + s.reps;
    } else {
      if (s.holdSeconds == null) continue;
      a.value = (a.value ?? 0) + s.holdSeconds;
      a.samples++;
      total = (total ?? 0) + s.holdSeconds;
    }
  }
  return finish(acc, total);
}

/**
 * Compact actual-set detail. 'N kg × R · S세트' only when every set of that day has the same shown load and reps; otherwise a summary
 * ('S세트 · 최고 N kg') — the caller offers the exact original sets through the existing Records detail.
 */
export function setDetail(sets: readonly ExerciseRangeSet[], ex: ExerciseRangeExercise | undefined, units: Units): { text: string; exact: boolean } {
  if (!sets.length) return { text: '세트 기록 없음', exact: false };
  const hand = ex?.perHand ? ' (한 손)' : ex?.perSide ? ' (한쪽)' : '';
  const kg = (v: number) => `${round1(toWeight(v, units.weight))} ${units.weight}`;
  const first = sets[0];
  const same = sets.every((s) => s.displayKg === first.displayKg && s.reps === first.reps && s.holdSeconds === first.holdSeconds && s.setup === first.setup);
  if (same) {
    const load = first.displayKg != null ? `${kg(first.displayKg)}${hand}` : null;
    const work = first.reps != null ? `${first.reps}회` : first.holdSeconds != null ? (ex?.inMinutes ? `${num(first.holdSeconds / 60)}분` : `${num(first.holdSeconds)}초`) : null;
    const head = load && work ? `${load} × ${work.replace('회', '')}` : load ?? work;
    return { text: head ? `${head} · ${sets.length}세트` : `${sets.length}세트`, exact: true };
  }
  const top = sets.reduce<number | null>((m, s) => (s.metricKg != null ? Math.max(m ?? 0, s.metricKg) : m), null);
  return { text: top != null ? `${sets.length}세트 · 최고 ${kg(top)}${hand}` : `${sets.length}세트`, exact: false };
}

/* ---------------- assembling ---------------- */

function durationText(seconds: number) {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  if (!rest) return `${num(minutes)}분`;
  return minutes ? `${num(minutes)}분 ${rest}초` : `${rest}초`;
}

type Spec = { label: string; unit: string; mark: Mark; format: (v: number) => string; totalWord: string; bounds?: (values: (number | null)[]) => [number, number] };

function specOf(key: StatsKey | 'effortCompanion' | 'volumeCompanion', choice: StatsChoice, units: Units, strip: boolean, ex?: ExerciseRangeExercise): Spec {
  const speedUnit = units.speed === 'mph' ? 'mph' : 'km/h';
  switch (key) {
    case 'volume':
    case 'volumeCompanion':
      return { label: '투구량', unit: '구', mark: key === 'volume' && choice.scope === 'all' ? 'stack' : 'bar', format: (v) => `${num(v)}구`, totalWord: '합계' };
    case 'speed':
      return {
        label: '최고 구속', unit: speedUnit, mark: 'dot', totalWord: '기간 최고',
        format: (v) => `${round1(toSpeed(v, units.speed))}${speedUnit}`,
        bounds: (vals) => {
          const xs = vals.filter((v): v is number => v != null);
          if (!xs.length) return [0, 1];
          const lo = Math.min(...xs);
          const hi = Math.max(...xs);
          const pad = Math.max(3, (hi - lo) * 0.2);
          return [Math.max(0, Math.floor((lo - pad) / 5) * 5), Math.ceil((hi + pad) / 5) * 5];
        },
      };
    case 'effort':
    case 'effortCompanion':
      return {
        label: key === 'effortCompanion' && choice.metric === 'speed' ? '최고 구속 시 강도' : '투구 강도',
        unit: '%', mark: 'dot', totalWord: key === 'effortCompanion' && choice.metric === 'speed' ? '' : '평균',
        format: (v) => `${round1(v)}%`, bounds: () => [0, 100],
      };
    case 'frequency':
      return choice.frequency === 'sessions'
        ? { label: '투구 횟수', unit: '회', mark: 'bar', format: (v) => `${num(v)}회`, totalWord: '합계' }
        : { label: '투구한 날', unit: '일', mark: strip ? 'strip' : 'bar', format: (v) => `${num(v)}일`, totalWord: '합계' };
    case 'workload':
      return choice.workload === 'days'
        ? { label: '운동 일수', unit: '일', mark: 'bar', format: (v) => `${num(v)}일`, totalWord: '합계' }
        : choice.workload === 'minutes'
          ? { label: '운동 시간', unit: '분', mark: 'bar', format: (v) => durationText(v * 60), totalWord: '합계' }
          : { label: '운동 세트', unit: '세트', mark: 'bar', format: (v) => `${num(v)}세트`, totalWord: '합계' };
    /* 부위별 세트는 그래프 대신 body-parts.tsx 의 목록으로 그린다 — 여기는 혹시 불릴 때 운동 세트와 같은 꼴만 낸다 */
    case 'bodyParts':
      return { label: '운동 세트', unit: '세트', mark: 'bar', format: (v) => `${num(v)}세트`, totalWord: '합계' };
    case 'recovery':
      return { label: choice.recovery === 'armcare' ? '암케어 실시일' : '드릴 실시일', unit: '일', mark: strip ? 'strip' : 'bar', format: (v) => `${num(v)}일`, totalWord: '합계' };
    case 'exercise': {
      const m = choice.exerciseMode;
      if (m === 'weight') {
        const hand = ex?.perHand ? ' (한 손)' : '';
        return {
          label: `최고 중량${hand}`, unit: units.weight, mark: 'dot', totalWord: '기간 최고',
          format: (v) => `${round1(toWeight(v, units.weight))} ${units.weight}`,
          bounds: (vals) => {
            const xs = vals.filter((v): v is number => v != null);
            if (!xs.length) return [0, 1];
            const hi = Math.max(...xs);
            const lo = Math.min(...xs);
            const pad = Math.max(2.5, (hi - lo) * 0.2);
            return [Math.max(0, Math.floor((lo - pad) / 5) * 5), Math.ceil((hi + pad) / 5) * 5];
          },
        };
      }
      if (m === 'sets') return { label: '세트', unit: '세트', mark: 'bar', format: (v) => `${num(v)}세트`, totalWord: '합계' };
      if (m === 'reps') return { label: '반복', unit: '회', mark: 'bar', format: (v) => `${num(v)}회`, totalWord: '합계' };
      return ex?.inMinutes
        ? { label: '시간', unit: '분', mark: 'bar', format: durationText, totalWord: '합계' }
        : { label: '시간', unit: '초', mark: 'bar', format: (v) => `${num(v)}초`, totalWord: '합계' };
    }
  }
}

/* Keep the usual count ticks unless they leave more than 40% of the plot empty. */
function countCeiling(peak: number) {
  const top = niceMax(peak);
  if (top <= 1 || peak >= top * 0.6) return top;
  const step = Math.max(1, top / 5);
  return Math.ceil(peak / step) * step;
}

function seriesOf(b: Built, spec: Spec, key: ChartSeries['key']): ChartSeries {
  const peakVal = Math.max(0, ...b.values.map((v) => v ?? 0), ...(b.stacks ?? []).map((s) => s[0] + s[1] + s[2]));
  const [bottom, top] = spec.bounds ? spec.bounds(b.values) : [0, countCeiling(peakVal)];
  return {
    key, label: spec.label, unit: spec.unit, mark: spec.mark, values: b.values, stacks: spec.mark === 'stack' ? b.stacks : null,
    samples: b.samples, rest: b.rest, top, bottom, format: spec.format, total: b.total, totalWord: spec.totalWord, bounded: !!spec.bounds,
  };
}

/** Longest run of consecutive throwing dates inside the range. An unrecorded day breaks the run. */
export function longestStreak(items: readonly RecordItem[], range: RecordsRange, scope: SessionScope = 'all'): { days: number; from: string | null; to: string | null } {
  const dates = [...new Set(unique(items, range).filter(isThrowingSession).filter((r) => inScope(r, scope)).map((r) => r.date))].sort();
  let best = { days: 0, from: null as string | null, to: null as string | null };
  let start = 0;
  for (let i = 0; i < dates.length; i++) {
    if (i > 0 && shiftDateKey(dates[i - 1], 1) !== dates[i]) start = i;
    const len = i - start + 1;
    if (len > best.days) best = { days: len, from: dates[start], to: dates[i] };
  }
  return best;
}

/** Most recent throwing date in range and its thrown pitches (scope filtered) — the default 투구량 context. */
export function latestThrowing(items: readonly RecordItem[], range: RecordsRange, scope: SessionScope): { date: string; pitches: number } | null {
  let date: string | null = null;
  const byDate = new Map<string, number>();
  for (const r of unique(items, range)) {
    if (!isThrowingSession(r) || !inScope(r, scope)) continue;
    byDate.set(r.date, (byDate.get(r.date) ?? 0) + r.pitches);
    if (!date || r.date > date) date = r.date;
  }
  return date ? { date, pitches: byDate.get(date) ?? 0 } : null;
}

/**
 * The default 투구량 readout. A period ending today: the trailing three days (today and the two date keys before it, clipped to the range)
 * — '기록 없음' when nothing was saved, '휴식 기록' when only a rest was saved, a saved 0 stays 0구 — plus the last date that actually threw
 * pitches (a rest or a saved 0 is never a last throw). A past period: its own latest throwing date and that day's pitches.
 * Null when the period has no throwing session and no rest at all. Scope filtered like the chart.
 */
export function recentPitching(items: readonly RecordItem[], range: RecordsRange, today: string, scope: SessionScope): { text: string; spoken: string } | null {
  const inRange = unique(items, range);
  const throws = inRange.filter((r): r is Pitch => isThrowingSession(r) && inScope(r, scope));
  const rests = inRange.filter((r) => r.kind === 'pitch' && r.rested);
  if (!throws.length && !rests.length) return null;
  const pitched = throws.filter((r) => r.pitches > 0);
  const lastDate = pitched.reduce<string | null>((d, r) => (!d || r.date > d ? r.date : d), null);
  const lastPitches = lastDate ? pitched.filter((r) => r.date === lastDate).reduce((n, r) => n + r.pitches, 0) : 0;
  if (range.to !== today) {
    return lastDate
      ? { text: `마지막 투구 ${shortDay(lastDate)} · ${num(lastPitches)}구`, spoken: `마지막 투구 ${korDay(lastDate)}, ${lastPitches}구` }
      : { text: emptyText.volume, spoken: emptyText.volume };
  }
  const from = shiftDateKey(today, -2) > range.from ? shiftDateKey(today, -2) : range.from;
  const days = rangeDays({ from, to: today });
  const recentThrows = throws.filter((r) => r.date >= from);
  const recentRest = rests.some((r) => r.date >= from);
  const sum = recentThrows.reduce((n, r) => n + r.pitches, 0);
  const three = recentThrows.length ? `${num(sum)}구` : recentRest ? '휴식 기록' : '기록 없음';
  const last = lastDate ? `마지막 투구 ${shortDay(lastDate)}` : '투구 기록 없음';
  return {
    text: `최근 ${days}일 ${three} · ${last}`,
    spoken: `최근 ${days}일 ${three}, ${lastDate ? `마지막 투구 ${korDay(lastDate)}` : '투구 기록 없음'}`,
  };
}

/** Thrown pitches per session group in the range — the 경기 · 불펜 · 기타 chips show their totals. */
export function scopeTotals(items: readonly RecordItem[], range: RecordsRange): Record<Exclude<SessionScope, 'all'>, number> {
  const out = { game: 0, bullpen: 0, other: 0 };
  for (const r of unique(items, range)) if (isThrowingSession(r)) out[scopeOfSession(r.title)] += r.pitches;
  return out;
}

/** Speed sources present in the range (전체 first). Standalone measurements appear only when the list carries them (permission). */
export function presentSources(items: readonly RecordItem[], range: RecordsRange): SpeedSource[] {
  const have = new Set(unique(items, range).filter(speedEligible).map(sourceOf));
  const out = (['game', 'bullpen', 'measure', 'other'] as const).filter((s) => have.has(s));
  return out.length ? ['all', ...out] : [];
}

const emptyText: Record<StatsKey, string> = {
  volume: '투구 기록 없음', speed: '구속 기록 없음', effort: '강도 기록 없음', frequency: '투구 기록 없음',
  workload: '운동 기록 없음', exercise: '세트 기록 없음', bodyParts: '운동 기록 없음', recovery: '기록 없음',
};

function fiveDayGroups(days: RecordsRange[]): RecordsRange[] {
  const groups: RecordsRange[] = [];
  for (let i = 0; i < days.length; i += 5) groups.push({ from: days[i].from, to: days[i + 4].to });
  return groups;
}

/** The same signed change for chart totals, selected buckets, table and VoiceOver. */
function difference(current: number | null, prior: number | null, spec: Spec): string | null {
  if (current == null || prior == null) return null;
  const d = current - prior;
  if (d === 0) return '같음';
  const value = spec.format(Math.abs(d));
  if (value === spec.format(0)) return sign(d, `0.1${spec.unit === '%' ? '%p' : spec.unit} 미만`);
  return sign(d, spec.unit === '%' ? `${value}p` : value);
}

export function buildStatsChart(input: StatsInput): StatsChart {
  return assembleStatsChart(input, false);
}

/** The selected routine keeps its own links. Show the other routine on the same dates, never as a prior period. */
export function routinePair(input: StatsInput): StatsChart {
  return assembleStatsChart(input, true);
}

function assembleStatsChart(input: StatsInput, pairRoutines: boolean): StatsChart {
  const { items, priorItems, period, today, units } = input;
  const choice = input.choice;
  const compare = validCompare(choice, input.compare);
  const range = recordsRange(period, today);
  const size = bucketSizeOf(period, range);
  const grouped = period === '30' && compare === 'prior' && !input.daily;
  const daily = size === 'day' && !grouped;
  const currentBuckets = statsBuckets(range, size);
  const previousBuckets = priorBuckets(range, size);
  const slots = grouped ? fiveDayGroups(currentBuckets) : currentBuckets;
  const pslots = grouped ? fiveDayGroups(previousBuckets) : previousBuckets;
  const pr = priorRange(range);
  const exerciseId = choice.metric === 'exercise' ? choice.exercise : null;
  const priorExercise = exerciseId && compare === 'prior' ? input.priorExercise : null;
  const exInfo = exerciseId ? input.exercise?.exercises.find((e) => e.id === exerciseId)
    ?? priorExercise?.exercises.find((e) => e.id === exerciseId) : undefined;
  const exSets = exerciseId && input.exercise ? input.exercise.sets.filter((s) => s.exerciseId === exerciseId && s.date >= range.from && s.date <= range.to) : [];
  /* The selected period decides the equipment. A prior-only exercise can still supply its own verified load. */
  const weightKey = exerciseWeightKey(exSets) ?? (priorExercise
    ? exerciseWeightKey(priorExercise.sets.filter((s) => s.exerciseId === exerciseId && s.date >= pr.from && s.date <= pr.to))
    : null);

  const build = (list: readonly RecordItem[], r: RecordsRange, s: RecordsRange[], what: StatsKey, ex?: ExerciseRange | null): Built => {
    switch (what) {
      case 'volume': return volumeOf(list, r, s, choice.scope);
      case 'effort': return effortSeries(list, r, s, choice.scope);
      case 'speed': return speedSeries(list, r, s, choice.band, choice.source);
      case 'frequency': return frequencySeries(list, r, s, choice.frequency, choice.scope);
      case 'workload': return workloadSeries(list, r, s, choice.workload);
      case 'recovery': return recoverySeries(list, r, s, choice.recovery);
      case 'bodyParts': return workloadSeries(list, r, s, 'sets');
      case 'exercise': return exerciseSeries(ex, choice.exercise ?? '', choice.exerciseMode, r, s, weightKey);
    }
  };

  const mainB = build(items, range, slots, choice.metric, input.exercise);
  /* Only daily presence is binary. Multiple sessions or multiple days in one bucket need bars. */
  const strip = daily && slots.length <= 7;
  const spec = specOf(choice.metric, choice, units, strip, exInfo);
  if (compare === 'prior' && spec.mark === 'stack') spec.mark = 'bar';
  const primary = seriesOf(mainB, spec, 'primary');
  const ownTop = primary.top;
  const ownBottom = primary.bottom;

  const otherKind = choice.recovery === 'armcare' ? 'drill' : 'armcare';
  const otherRoutine = choice.metric === 'recovery' ? recoverySeries(items, range, slots, otherKind) : null;
  const showRoutines = pairRoutines && strip && !compare && !!otherRoutine;
  let secondary: ChartSeries | null = null;
  let secB: Built | null = null;
  if (compare === 'prior' && (choice.metric !== 'exercise' || input.priorExercise)) {
    const list = choice.metric === 'exercise' ? [] : priorItems;
    if (list) {
      secB = build(list, pr, pslots, choice.metric, input.priorExercise);
      secondary = { ...seriesOf(secB, spec, 'prior'), label: '직전 기간' };
      /* A missing period's fallback bounds must never compress the observed period. */
      const values = [...mainB.values, ...secB.values];
      const [bottom, top] = spec.bounds ? spec.bounds(values) : [0, Math.max(primary.top, secondary.top)];
      primary.top = secondary.top = top;
      primary.bottom = secondary.bottom = bottom;
    }
  } else if (showRoutines && otherRoutine) {
    secondary = seriesOf(otherRoutine, specOf('recovery', { ...choice, recovery: otherKind }, units, true), otherKind);
  } else if (compare === 'effort') {
    secB = choice.metric === 'speed' ? peakEffortOf(mainB) : effortSeries(items, range, slots, choice.scope);
    secondary = seriesOf(secB, specOf('effortCompanion', choice, units, false), 'effort');
  } else if (compare === 'volume') {
    secB = volumeOf(items, range, slots, 'all');
    secondary = { ...seriesOf(secB, specOf('volumeCompanion', choice, units, false), 'volume'), mark: 'bar', stacks: null };
  }
  const layout: StatsChart['layout'] = !secondary ? 'single' : compare === 'prior' || showRoutines ? 'overlay' : 'pair';

  /* ---- context line ---- */
  const scopePrefix = usesScope(choice.metric) && choice.scope !== 'all' ? `${SCOPE_LABEL[choice.scope]} · ` : '';
  const bandPrefix = choice.metric === 'speed' && choice.band !== 'all' ? `강도 ${BAND_OPTIONS.find((b) => b.value === choice.band)?.label} · ` : '';
  const sourcePrefix = choice.metric === 'speed' && choice.source !== 'all' ? `${SOURCE_LABEL[choice.source]} · ` : '';
  const spokenFilter = scopePrefix + sourcePrefix + bandPrefix;
  let context = '';
  let contextSpoken = '';
  if (choice.metric === 'volume') {
    const recent = recentPitching(items, range, today, choice.scope);
    context = recent ? `${scopePrefix}${recent.text}` : `${scopePrefix}${emptyText.volume}`;
    contextSpoken = recent ? `${scopePrefix}${recent.spoken}` : context;
  } else if (choice.metric === 'speed') {
    const best = bestPeakOf(mainB);
    context = best ? `${bandPrefix}기간 최고 ${spec.format(best.kmh)} · ${shortDay(best.date)} · ${SOURCE_LABEL[best.source]}` : `${bandPrefix}${emptyText.speed}`;
    contextSpoken = best ? `${bandPrefix}기간 최고 ${spec.format(best.kmh)}, ${korDay(best.date)}, ${SOURCE_LABEL[best.source]}${best.effort != null ? `, 강도 ${Math.round(best.effort)}%` : ''}` : context;
  } else if (choice.metric === 'effort') {
    const n = mainB.samples.reduce((a, b) => a + b, 0);
    context = primary.total != null ? `${scopePrefix}평균 ${spec.format(primary.total)} · ${n}회` : `${scopePrefix}${emptyText.effort}`;
    contextSpoken = context;
  } else if (choice.metric === 'frequency') {
    if (period === '7') {
      const recent = recentPitching(items, range, today, choice.scope);
      context = scopePrefix + (recent?.text ?? emptyText.frequency);
      contextSpoken = scopePrefix + (recent?.spoken ?? emptyText.frequency);
    } else {
      const dates = frequencySeries(items, range, slots, 'days', choice.scope).total;
      const sessions = frequencySeries(items, range, slots, 'sessions', choice.scope).total;
      context = scopePrefix + (sessions ? `${num(sessions)}회 · 투구한 날 ${num(dates ?? 0)}일` : emptyText.frequency);
      contextSpoken = context;
    }
  } else if (choice.metric === 'workload') {
    context = primary.total != null ? `${spec.label} ${spec.format(primary.total)}` : emptyText.workload;
    contextSpoken = context;
  } else if (otherRoutine) {
    const arm = choice.recovery === 'armcare' ? primary.total : otherRoutine.total;
    const drill = choice.recovery === 'drill' ? primary.total : otherRoutine.total;
    const daysText = (name: string, days: number | null) =>
      days ? `${name} ${days}일` : showRoutines ? `${name} 기록 없음` : null;
    context = [daysText('암케어', arm), daysText('드릴', drill)].filter(Boolean).join(' · ') || '암케어·드릴 기록 없음';
    contextSpoken = context;
  } else if (exInfo) {
    const excluded = choice.exerciseMode === 'weight' ? exSets.filter((s) => s.metricKg != null && s.key !== weightKey).length : 0;
    const noWeight = choice.exerciseMode === 'weight' && primary.total == null;
    context = noWeight
      ? '중량 기록 없음'
      : primary.total != null
        ? `${spec.totalWord} ${spec.format(primary.total)}${excluded ? ` · 다른 기구 ${excluded}세트 제외` : ''}`
        : emptyText.exercise;
    contextSpoken = context;
  }

  const previous = secondary?.key === 'prior' ? secondary : null;
  const partialExercise = choice.metric === 'exercise' && (input.exercise?.truncated || priorExercise?.truncated);
  const delta = previous && !partialExercise ? difference(primary.total, previous.total, spec) : null;
  const slotDelta = (i: number) => previous && !partialExercise ? difference(primary.values[i], previous.values[i], spec) : null;

  const observed = primary.values.some((v) => v != null) || primary.rest.some(Boolean);
  const secondaryObserved = !!secondary && (secondary.values.some((v) => v != null) || secondary.rest.some(Boolean));
  const empty = observed || secondaryObserved ? null : emptyText[choice.metric];

  /* ---- readout & table ---- */
  const valueText = (s: ChartSeries, i: number) =>
    s.values[i] != null ? s.format(s.values[i] as number) : s.rest[i] ? '휴식 기록' : '기록 없음';
  const readout = (i: number): Readout => {
    const slot = slots[i];
    const title = bucketLabel(slot, size, today);
    const partial = partialBucket(slot, size);
    const lines: ReadoutLine[] = [];
    const v = primary.values[i];
    if (choice.metric === 'speed' && mainB.slotsAcc[i]?.peak) {
      const p = mainB.slotsAcc[i].peak as Peak;
      lines.push({ text: `최고 ${spec.format(p.kmh)} · ${SOURCE_LABEL[p.source]}` });
      lines.push({ text: `강도 ${p.effort != null ? `${Math.round(p.effort)}%` : '—'}${!daily ? ` · ${shortDay(p.date)}` : ''}`, muted: true });
    } else if (choice.metric === 'effort' && v != null) {
      lines.push({ text: `평균 ${spec.format(v)}` });
      lines.push({ text: `${primary.samples[i]}회`, muted: true });
    } else {
      lines.push({ text: showRoutines ? `${primary.label} ${valueText(primary, i)}` : valueText(primary, i) });
      if (choice.metric === 'volume' && primary.stacks && v != null) {
        const parts = primary.stacks[i].map((n, k) => (n ? `${['경기', '불펜', '기타'][k]} ${num(n)}` : null)).filter(Boolean);
        if (parts.length > 1) lines.push({ text: parts.join(' · '), muted: true });
      }
      if (choice.metric === 'exercise' && exInfo && daily && mainB.slotsAcc[i]?.sets?.length) {
        lines.push({ text: setDetail(mainB.slotsAcc[i].sets as ExerciseRangeSet[], exInfo, units).text, muted: true });
      }
    }
    let previousText = '';
    if (previous) {
      const count = choice.metric === 'effort' && previous.samples[i] ? ` · ${previous.samples[i]}회` : '';
      previousText = `직전 ${spanText(pslots[i], today)} · ${valueText(previous, i)}${count}`;
      lines.push({ text: previousText, muted: true });
    } else if (secondary && showRoutines) {
      lines.push({ text: `${secondary.label} ${valueText(secondary, i)}`, muted: true });
    } else if (secondary && !(choice.metric === 'speed' && secondary.key === 'effort')) {
      lines.push({ text: `${secondary.label} ${secondary.values[i] != null ? secondary.format(secondary.values[i] as number) : '—'}`, muted: true });
    }
    if (partial) lines.push({ text: '기간 일부', muted: true });
    const change = slotDelta(i);
    const selectedText = lines.map((l) => l.text).filter((text) => text !== previousText).join(', ');
    const spoken = spokenFilter + (previousText ? `${previousText}, 선택 ` : '') + `${title}. ${selectedText}`
      + (change ? `, 차이 ${change}` : '');
    return { title, lines, spoken, partial };
  };

  const rows: TableRow[] = [];
  for (let i = slots.length - 1; i >= 0; i--) {
    const pv = primary.values[i];
    const sv = secondary?.values[i] ?? null;
    if (pv == null && !primary.rest[i] && sv == null && !secondary?.rest[i]) continue;
    const r = readout(i);
    rows.push({
      index: i,
      label: r.title + (r.partial ? ' *' : ''),
      primary: valueText(primary, i),
      secondary: secondary ? (sv != null || secondary.rest[i] ? valueText(secondary, i) : '—') : null,
      ...(previous ? { secondaryDate: spanText(pslots[i], today), delta: slotDelta(i) } : {}),
      spoken: r.spoken,
    });
  }

  let summary: string | null = null;
  if (choice.metric === 'frequency') {
    const st = longestStreak(items, range, choice.scope);
    summary = st.days ? `최장 연속 투구 ${st.days}일${st.days > 1 && st.from && st.to ? ` (${spanText({ from: st.from, to: st.to }, today)})` : ''}` : null;
  }
  if (rows.some((r) => r.label.endsWith(' *'))) summary = [summary, '* 기간 일부'].filter(Boolean).join(' · ');

  const describeTotal = (s: ChartSeries) => {
    if (s.total == null) return s.rest.some(Boolean) ? '휴식 기록' : '기록 없음';
    const count = s.totalWord === '평균' ? `, ${s.samples.reduce((a, b) => a + b, 0)}회` : '';
    return `${s.totalWord ? `${s.totalWord} ` : ''}${s.format(s.total)}${count}`;
  };
  const spoken = `${spokenFilter}${spec.label} 그래프, ${grouped ? '5일씩 ' : ''}${slots.length}칸, `
    + (previous ? `직전 ${spanText(pr, today)}, ${describeTotal(previous)}, 선택 ` : '')
    + `${spanText(range, today)}, ${describeTotal(primary)}`
    + (secondary && !previous ? `, ${secondary.label} ${describeTotal(secondary)}` : '')
    + (delta ? `, 차이 ${delta}` : '')
    + '. 옆으로 쓸어 칸을 고르세요';

  return {
    key: choice.metric, size, grouped, slots, priorSlots: compare === 'prior' ? pslots : null, priorRange: compare === 'prior' ? pr : null,
    priorDates: compare === 'prior' && secondary ? pslots.map((b) => spanText(b, today)) : null,
    primary, ownTop, ownBottom, secondary, secondaryKind: secondary ? compare : null, layout, context, contextSpoken, delta, empty, summary, readout, rows, spoken,
    recordIds: daily ? mainB.slotsAcc.map((a) => (a.ids.length ? a.ids : a.value == null ? a.restIds : [])) : null,
  };
}

function bestPeakOf(b: Built): Peak | null {
  let best: (Peak & { at: string }) | null = null;
  for (const a of b.slotsAcc) if (a.peak) best = best ? betterPeak(best, a.peak as Peak & { at: string }) : (a.peak as Peak & { at: string });
  return best;
}
/** 최고 구속 시 강도 — per slot, the effort of the very session that set the peak (— when that session has none). */
function peakEffortOf(b: Built): Built {
  const acc = b.slotsAcc.map((a) => ({ value: a.peak?.effort ?? null, samples: a.peak?.effort != null ? 1 : 0, rest: false, ids: a.ids, restIds: [] }));
  const best = bestPeakOf(b);
  return finish(acc, best?.effort ?? null);
}

/* ---------------- scrubbing ---------------- */

/** Nearest slot for a touch at x inside a plot of the given width (slots are equal width). */
export function nearestSlot(x: number, width: number, count: number): number {
  if (count <= 0 || width <= 0) return -1;
  return Math.max(0, Math.min(count - 1, Math.floor((x / width) * count)));
}

/* ---------------- preferences ---------------- */

export type StatsPrefs = { period: RecordsPeriod; choice: Omit<StatsChoice, 'exercise'> };
const PERIODS = ['7', '30', '90'] as const;
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const validKey = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Restore validated preferences; custom dates must be real, ordered and not after today. Anything else falls back to the defaults. */
export function restoreStatsPrefs(raw: unknown, today: string): StatsPrefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const c = (o.choice && typeof o.choice === 'object' ? o.choice : {}) as Record<string, unknown>;
  let period: RecordsPeriod = '30';
  if (typeof o.period === 'string') period = pick(o.period, PERIODS, '30');
  else if (o.period && typeof o.period === 'object') {
    const p = o.period as Record<string, unknown>;
    if (validKey(p.from) && validKey(p.to) && (p.from as string) <= (p.to as string) && (p.to as string) <= today) period = { from: p.from as string, to: p.to as string };
  }
  const keys = METRIC_GROUPS.flatMap((g) => g.items.map((i) => i.value));
  return {
    period,
    choice: {
      metric: pick(c.metric, keys, 'volume'),
      scope: pick(c.scope, ['all', 'game', 'bullpen', 'other'] as const, 'all'),
      band: pick(c.band, BAND_OPTIONS.map((b) => b.value), 'all'),
      frequency: pick(c.frequency, ['sessions', 'days'] as const, 'sessions'),
      workload: pick(c.workload, ['days', 'minutes', 'sets'] as const, 'days'),
      recovery: pick(c.recovery, ['armcare', 'drill'] as const, 'armcare'),
      exerciseMode: pick(c.exerciseMode, ['weight', 'sets', 'reps', 'hold'] as const, 'weight'),
      source: pick(c.source, ['all', 'game', 'bullpen', 'measure', 'other'] as const, 'all'),
    },
  };
}
export const statsPrefsOf = (period: RecordsPeriod, choice: StatsChoice): StatsPrefs => {
  const { exercise: _exercise, ...rest } = choice;
  return { period, choice: rest };
};

/** The secondary control on the reserved line — only the current metric's own one. */
export function secondaryControl(choice: StatsChoice): 'scope' | 'band' | 'frequency' | 'workload' | 'recovery' | 'exerciseMode' | null {
  switch (choice.metric) {
    case 'volume':
    case 'effort':
    case 'frequency': return 'scope';
    case 'speed': return 'band';
    case 'workload': return 'workload';
    case 'recovery': return 'recovery';
    case 'exercise': return choice.exercise ? 'exerciseMode' : null;
    default: return null;
  }
}
/** Session-type groups present in the range (전체 is always first when any group exists). */
export function presentScopes(items: readonly RecordItem[], range: RecordsRange): SessionScope[] {
  const have = new Set(unique(items, range).filter(isThrowingSession).map((r) => scopeOfSession(r.title)));
  const out = (['game', 'bullpen', 'other'] as const).filter((s) => have.has(s));
  return out.length ? ['all', ...out] : [];
}

/* ---------------- axes ---------------- */

/**
 * Light horizontal grid: bottom, middle and top in canonical units, top and bottom labelled. Counts start at a plain 0; data-bounded
 * series (speed, weight) and fixed ones (effort 0–100%) name both bounds with their unit. A day strip has no value axis.
 */
export function yGrid(s: ChartSeries): { top: string; bottom: string; lines: number[] } {
  if (s.mark === 'strip') return { top: '', bottom: '', lines: [] };
  return { top: s.format(s.top), bottom: s.bounded ? s.format(s.bottom) : '0', lines: [s.bottom, (s.bottom + s.top) / 2, s.top] };
}

/** Slot indexes for x labels: both endpoints always, then evenly spaced up to `max` (2–4 chosen by width and text size). */
export function xTickIndices(n: number, max: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [0];
  const m = Math.max(2, Math.min(Math.floor(max), n));
  return [...new Set(Array.from({ length: m }, (_, k) => Math.round((k * (n - 1)) / (m - 1))))];
}

/* ---------------- selection ---------------- */

/** A selection is remembered by its bucket dates, so it survives graph ↔ table and metric switches that keep the same grid. */
export const selectionKey = (slots: readonly RecordsRange[], i: number | null) => (i == null || !slots[i] ? null : `${slots[i].from}|${slots[i].to}`);
export function heldIndex(key: string | null, slots: readonly RecordsRange[]): number | null {
  if (!key) return null;
  const i = slots.findIndex((s) => `${s.from}|${s.to}` === key);
  return i < 0 ? null : i;
}

/**
 * Table rows for the in-place table. A selected slot without any observation (picked on the graph) stays identifiable as one row in its
 * date order — never a list of all missing days.
 */
export function tableRowsFor(chart: StatsChart, selected: number | null): TableRow[] {
  if (selected == null || selected >= chart.slots.length || chart.rows.some((r) => r.index === selected)) return chart.rows;
  const r = chart.readout(selected);
  const row: TableRow = {
    index: selected, label: r.title + (r.partial ? ' *' : ''), primary: '기록 없음', missing: true, spoken: r.spoken,
    secondary: chart.secondary ? (chart.secondary.values[selected] != null ? chart.secondary.format(chart.secondary.values[selected] as number) : '—') : null,
    ...(chart.priorDates ? { secondaryDate: chart.priorDates[selected], delta: null } : {}),
  };
  const out = [...chart.rows];
  const at = out.findIndex((x) => x.index < selected);
  out.splice(at < 0 ? out.length : at, 0, row);
  return out;
}
/** The table page that shows the selected slot (rows newest first). */
export function tablePageFor(rows: readonly TableRow[], selected: number | null, perPage: number): number {
  const i = selected == null ? -1 : rows.findIndex((r) => r.index === selected);
  return i < 0 ? 0 : Math.floor(i / Math.max(1, Math.floor(perPage)));
}

/* ---------------- motion ---------------- */

/**
 * What must stay the same for marks to animate in place: metric meaning, unit, mark family, bucket grid, layout, graph/table mode AND the
 * numeric domain of every plot (primary and paired). A filter on the same grid and the same scale keeps the identity (marks move old → new
 * on an unchanged axis); a changed scale swaps plot, axis labels, grid and readout together, so labels, grid and marks never disagree for
 * a frame. An overlaid prior period that did not change the scale keeps the identity too, so only the second series draws in.
 */
export function plotIdentity(chart: StatsChart, table: boolean): string {
  const p = chart.primary;
  const first = chart.slots[0];
  const last = chart.slots[chart.slots.length - 1];
  const sameScale = chart.secondaryKind === 'prior' && p.top === chart.ownTop && p.bottom === chart.ownBottom;
  const layout = sameScale ? 'single' : chart.layout;
  const second = chart.secondary && chart.secondaryKind !== 'prior' ? `${chart.secondary.label}/${chart.secondary.unit}/${chart.secondary.bottom}/${chart.secondary.top}` : '';
  return [table ? 'table' : 'plot', chart.key, p.label, p.unit, p.mark === 'stack' ? 'bar' : p.mark, chart.size, first?.from, last?.to, chart.slots.length,
    layout, `${p.bottom}/${p.top}`, second].join('|');
}

export type Tweenable = { values: (number | null)[]; top: number; bottom: number };
/** Interpolated marks for an in-place update. A slot that appears or disappears snaps (no invented path); t ≥ 1 is exactly the target. */
export function mixSeries(from: Tweenable, to: Tweenable, t: number): Tweenable {
  if (t >= 1 || from.values.length !== to.values.length) return { values: [...to.values], top: to.top, bottom: to.bottom };
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    values: to.values.map((v, i) => (v != null && from.values[i] != null ? lerp(from.values[i] as number, v) : v)),
    top: lerp(from.top, to.top),
    bottom: lerp(from.bottom, to.bottom),
  };
}

/* ---------------- exercise comparison ---------------- */

export type LiftEntry = { date: string; kg: number; displayKg: number | null; reps: number | null; key: string; setup: string | null; sets: number };
export type LiftComparison = { latest: LiftEntry | null; prior: LiftEntry | null; reason: 'pair' | 'single' | 'noReps' | 'none' };

/**
 * The latest two comparable sessions of one exercise, from actual saved sets only. Latest = the heaviest comparable set (vetted metricKg
 * with its comparison key) on the most recent performed date; ties → more reps, then the lower set number. Prior = the most recent earlier
 * date with a set of the same key AND the same actual reps (heaviest there). Different machines, settings or rep counts are never compared;
 * missing reps are never assumed — then only the latest record is shown.
 */
export function liftComparison(sets: readonly ExerciseRangeSet[]): LiftComparison {
  const usable = sets.filter((s) => s.metricKg != null && !!s.key);
  if (!usable.length) return { latest: null, prior: null, reason: 'none' };
  const heaviest = (xs: readonly ExerciseRangeSet[]) => [...xs].sort((a, b) =>
    (b.metricKg as number) - (a.metricKg as number) || (b.reps ?? -1) - (a.reps ?? -1) || a.setNo - b.setNo || a.id.localeCompare(b.id))[0];
  const entry = (top: ExerciseRangeSet, pool: readonly ExerciseRangeSet[]): LiftEntry => ({
    date: top.date, kg: top.metricKg as number, displayKg: top.displayKg, reps: top.reps, key: top.key as string, setup: top.setup,
    sets: pool.filter((s) => s.date === top.date && s.key === top.key && s.reps === top.reps).length,
  });
  const latestDate = usable.reduce((d, s) => (s.date > d ? s.date : d), '');
  const top = heaviest(usable.filter((s) => s.date === latestDate));
  const latest = entry(top, usable);
  if (top.reps == null || top.reps <= 0) return { latest, prior: null, reason: 'noReps' };
  const same = usable.filter((s) => s.date < latestDate && s.key === top.key && s.reps === top.reps);
  if (!same.length) return { latest, prior: null, reason: 'single' };
  const priorDate = same.reduce((d, s) => (s.date > d ? s.date : d), '');
  return { latest, prior: entry(heaviest(same.filter((s) => s.date === priorDate)), same), reason: 'pair' };
}
