import type { RecordItem } from '@/lib/records/day-records';
import { sleepQualityWord } from '@/lib/checkin';
import { shiftDateKey, weekStartKey } from '@/lib/pitch-stats';
import { formatSpeed, type SpeedUnit } from '@/lib/units';

/**
 * 기록 탭의 순수 규칙(자체 시험 native-home:test) — 거르기 · 찾기 · 시간순 · 달 칸.
 * - 거르기 넷: 전체 · 투구 · 트레이닝(운동 · 암케어 · 메커니즘 드릴) · 컨디션(체크인).
 * - 그날 기록은 최근 시각이 위(투구를 크게 보이려고 더 최근의 암케어 순서를 뒤집지 않는다), 시각을 모르는 것(암케어 · 드릴)은 맨 뒤.
 * - 찾기는 거르기와 같이 돈다 — 종류 이름 · 제목 · 메모 · 날짜('10월 27일' · '2026-10-27')에서.
 */
export type RecordFilter = 'all' | 'pitch' | 'training' | 'condition';
export const FILTERS: { value: RecordFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'pitch', label: '투구' },
  { value: 'training', label: '트레이닝' },
  { value: 'condition', label: '컨디션' },
];

export const filterOf = (r: RecordItem): Exclude<RecordFilter, 'all'> =>
  r.kind === 'pitch' ? 'pitch' : r.kind === 'checkin' ? 'condition' : 'training';

export const KIND_LABEL: Record<RecordItem['kind'], string> = { pitch: '투구', training: '트레이닝', armcare: '암케어', drill: '메커니즘', checkin: '컨디션' };

/** 카드 제목 */
export function titleOf(r: RecordItem): string {
  if (r.kind === 'pitch') return r.rested ? '휴식' : r.title;
  if (r.kind === 'training') return r.title;
  if (r.kind === 'armcare') return '암케어 루틴';
  if (r.kind === 'drill') return '투구 드릴';
  return '체크인';
}

/** 간단 카드의 오른쪽 값(트레이닝 분 · 체크인 컨디션) — 모르면 null(0 으로 채우지 않는다) */
export function valueOf(r: RecordItem): { n: string; unit: string } | null {
  if (r.kind === 'training') {
    if (r.minutes != null) return { n: String(r.minutes), unit: '분' };
    return r.active ? { n: '진행 중', unit: '' } : null;
  }
  if (r.kind === 'checkin') return { n: String(r.condition), unit: '/ 10' };
  return null;
}

/**
 * 기록 탭 한 줄(PITCH-RECORDS-MINIMAL01 R2) — 작은 묶음 이름 · 제목 · 실제 값 하나. '불펜 · 35구' · '근력 · 42분' · '암케어 · 5동작' · '체크인 · 7/10'.
 * 값을 모르면 비운다(0 으로 채우지 않는다). 쉰 날은 제목 '휴식'(기록 없는 날과 다르다).
 */
export type RecordRow = { label: string; title: string; metric: string | null };
export const CATEGORY_LABEL: Record<Exclude<RecordFilter, 'all'>, string> = { pitch: '투구', training: '트레이닝', condition: '컨디션' };
export function rowOf(r: RecordItem): RecordRow {
  const label = CATEGORY_LABEL[filterOf(r)];
  if (r.kind === 'pitch') return r.rested ? { label, title: '휴식', metric: null } : { label, title: r.title, metric: `${r.pitches}구` };
  if (r.kind === 'training') {
    const metric = r.minutes != null ? `${r.minutes}분` : r.active ? '진행 중' : r.count > 0 ? `${r.count}종목` : null;
    return { label, title: r.title, metric };
  }
  if (r.kind === 'armcare') return { label, title: '암케어', metric: r.count > 0 ? `${r.count}동작` : null };
  if (r.kind === 'drill') return { label, title: '메커니즘', metric: r.count > 0 ? `드릴 ${r.count}개` : null };
  return { label, title: '체크인', metric: `${r.condition}/10` };
}

type RecordDetail = { facts: { label: string; value: string }[]; note: string | null; empty: string | null };

/** The record row stays visible above these additional fields. */
export function detailOf(r: RecordItem, speed: SpeedUnit | null = null): RecordDetail {
  const facts: RecordDetail['facts'] = [];
  let note: string | null = null;
  if (r.kind === 'pitch') {
    const maxSpeed = speed && !r.rested ? formatSpeed(r.maxKmh, speed) : null;
    if (r.effortPct != null && !r.rested) facts.push({ label: '체감 강도', value: `${r.effortPct}%` });
    if (maxSpeed) facts.push({ label: '최고 구속', value: maxSpeed });
    if (r.videos > 0) facts.push({ label: '영상', value: `${r.videos}개` });
    note = r.memo;
  } else if (r.kind === 'checkin') {
    const sleep = sleepQualityWord(r.sleepQuality);
    if (sleep) facts.push({ label: '수면', value: sleep });
    note = r.note;
  } else if (r.kind === 'training') {
    if (r.intensity != null) facts.push({ label: '강도', value: `${r.intensity}/10` });
    if (r.status === 'partial') facts.push({ label: '상태', value: '자동 종료' });
    if (r.count > 0 && (r.minutes != null || r.active)) facts.push({ label: '완료 종목', value: `${r.count}개` });
    note = r.note ?? null;
  }
  return { facts, note, empty: facts.length || note ? null : '추가 기록 없음' };
}

/** 간단 카드의 밑 한 줄 */
export function noteOf(r: RecordItem): string | null {
  if (r.kind === 'training') return r.count > 0 ? `${r.count}종목 완료` : r.active ? '이어서 할 수 있어요' : null;
  if (r.kind === 'armcare') return `${r.count}동작 완료`;
  if (r.kind === 'drill') return `드릴 ${r.count}개 완료`;
  if (r.kind === 'checkin') {
    const sleep = sleepQualityWord(r.sleepQuality);
    const parts = [sleep ? `수면 ${sleep}` : null, r.note ? '메모' : null].filter((x): x is string => x != null);
    return parts.length ? parts.join(' · ') : null;
  }
  return r.rested ? '던지지 않은 날' : null;
}

const KIND_ORDER: RecordItem['kind'][] = ['pitch', 'training', 'armcare', 'drill', 'checkin'];
/** 최근 시각 먼저, 시각 모름은 맨 뒤(그 안에서는 종류 차례) */
export function byTimeDesc(a: RecordItem, b: RecordItem): number {
  if (a.date !== b.date) return b.date.localeCompare(a.date);
  if (a.at && b.at) return b.at.localeCompare(a.at);
  if (a.at || b.at) return a.at ? -1 : 1;
  return KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
}

const passes = (r: RecordItem, f: RecordFilter) => f === 'all' || filterOf(r) === f;

export function dayRecords(items: readonly RecordItem[], date: string, filter: RecordFilter): RecordItem[] {
  return items.filter((r) => r.date === date && passes(r, filter)).sort(byTimeDesc);
}

/** 이웃한 같은 날 기록을 한 묶음으로 — 받은 차례와 모든 기록을 그대로 둔다(통계 목록의 날짜 머리) */
export function groupByDate<T extends { date: string }>(rows: readonly T[]): { date: string; rows: T[] }[] {
  const groups: { date: string; rows: T[] }[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else groups.push({ date: r.date, rows: [r] });
  }
  return groups;
}

export const korDay = (key: string) => `${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일`;

export function searchRecords(items: readonly RecordItem[], query: string, filter: RecordFilter): RecordItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return items
    .filter((r) => passes(r, filter))
    .filter((r) => {
      const memo = r.kind === 'pitch' ? r.memo : 'note' in r ? r.note : null;
      const names = 'exerciseNames' in r ? r.exerciseNames?.join(' ') : null;
      const program = r.kind === 'training' ? r.programLabel : null;
      return [KIND_LABEL[r.kind], titleOf(r), memo, names, program, r.date, korDay(r.date)]
        .join(' ').toLowerCase().includes(q);
    })
    .sort(byTimeDesc);
}

/** 그날 남긴 기록 종류 수(투구 · 트레이닝 · 컨디션 — 거르기 묶음) — 날짜 칸의 점 */
export function kindsOn(items: readonly RecordItem[], date: string): number {
  return new Set(items.filter((r) => r.date === date).map(filterOf)).size;
}

/** 그 날이 든 주(월요일부터 — 홈 '이번 주'와 같은 규칙) */
export function weekOf(date: string): string[] {
  const start = weekStartKey(date);
  return Array.from({ length: 7 }, (_, i) => shiftDateKey(start, i));
}

/** 'YYYY-MM' 의 달 칸 — 월요일부터, 앞 빈칸은 null */
export function monthCells(month: string, startsOn: 0 | 1 = 1): (string | null)[] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 7 - startsOn) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
}

/** Records month grid: seven explicit columns, from Sunday to Saturday. */
export function monthWeeks(month: string): (string | null)[][] {
  const cells = monthCells(month, 0);
  return Array.from({ length: Math.ceil(cells.length / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => cells[week * 7 + day] ?? null)
  );
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 그 달 안의 같은 날짜(없으면 그 달 끝) — 달을 넘길 때 고른 날을 옮긴다 */
export function sameDayIn(month: string, date: string): string {
  const last = monthCells(month).filter(Boolean).length;
  return `${month}-${String(Math.min(Number(date.slice(8, 10)), last)).padStart(2, '0')}`;
}

/** 기기 시각 'HH:MM' — 날짜 넘어감과 같은 기기 기준 */
export function timeText(at: string | null): string | null {
  if (!at) return null;
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? null : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export type RecordsPreset = '7' | '30' | '90';
export type RecordsRange = { from: string; to: string };
export type RecordsPeriod = RecordsPreset | RecordsRange;

export function recordsRange(period: RecordsPeriod, today: string): RecordsRange {
  return typeof period === 'string' ? { from: shiftDateKey(today, 1 - Number(period)), to: today } : period;
}

/** Each server request covers at most 400 inclusive days. No days are shared between requests. */
export function recordsRangeChunks({ from, to }: RecordsRange): RecordsRange[] {
  const chunks: RecordsRange[] = [];
  for (let first = from; first <= to;) {
    const edge = shiftDateKey(first, 399);
    const last = edge < to ? edge : to;
    chunks.push({ from: first, to: last });
    if (last === to) break;
    first = shiftDateKey(last, 1);
  }
  return chunks;
}

export type TrainingFilter = 'all' | 'training' | 'armcare' | 'drill';

export function performedWorkout(item: Extract<RecordItem, { kind: 'training' }>) {
  return item.count > 0 || (item.setCount ?? 0) > 0 || (item.seconds ?? 0) > 0 || (item.minutes ?? 0) > 0;
}

export function statsRecords(items: readonly RecordItem[], range: RecordsRange, filter: RecordFilter, training: TrainingFilter) {
  return items.filter((r) =>
    r.date >= range.from && r.date <= range.to && passes(r, filter)
    && (filter !== 'training' || training === 'all' || r.kind === training)
    && !(r.kind === 'training' && r.active && !performedWorkout(r) && r.intensity == null && !r.note)
  ).sort(byTimeDesc);
}

type RecordedKind = RecordItem['kind'] | 'rest' | 'measurement';

const RECORDED_KINDS: readonly RecordedKind[] = ['pitch', 'measurement', 'rest', 'training', 'armcare', 'drill', 'checkin'];
const RECORDED_LABELS: Record<RecordedKind, string> = { ...KIND_LABEL, rest: '휴식', measurement: '구속 측정', checkin: '체크인' };

/** Statistics use the same saved rows as the calendar, grouped by civil date. */
export function recordsStats(items: readonly RecordItem[], today: string, period: RecordsPeriod, filter: RecordFilter) {
  const { from, to } = recordsRange(period, today);
  const grouped = new Map<string, { kinds: Set<RecordedKind>; count: number }>();
  let pitches = 0;
  let pitchSessions = 0;
  let measurementSessions = 0;
  let workoutSeconds: number | null = null;
  let workoutSessions = 0;
  let checkins = 0;
  let conditionTotal = 0;

  for (const item of items) {
    if (item.date < from || item.date > to || !passes(item, filter)) continue;
    if (item.kind === 'training' && item.active && !performedWorkout(item) && item.intensity == null && !item.note) continue;
    const day = grouped.get(item.date) ?? { kinds: new Set<RecordedKind>(), count: 0 };
    day.kinds.add(item.kind === 'pitch' && item.rested ? 'rest' : item.kind === 'pitch' && item.measurement ? 'measurement' : item.kind);
    day.count++;
    grouped.set(item.date, day);

    if (item.kind === 'pitch' && !item.rested && !item.measurement) {
      pitches += item.pitches;
      pitchSessions++;
    } else if (item.kind === 'pitch' && item.measurement) {
      measurementSessions++;
    } else if (item.kind === 'training' && !item.active && performedWorkout(item)) {
      workoutSessions++;
      const seconds = item.seconds ?? (item.minutes != null ? item.minutes * 60 : null);
      if (seconds != null) workoutSeconds = (workoutSeconds ?? 0) + seconds;
    } else if (item.kind === 'checkin') {
      conditionTotal += item.condition;
      checkins++;
    }
  }

  let trainingDays = 0;
  let restDays = 0;
  let armcareDays = 0;
  let drillDays = 0;
  const days = [...grouped].sort(([a], [b]) => b.localeCompare(a)).map(([date, { kinds, count }]) => {
    if (kinds.has('training') || kinds.has('armcare') || kinds.has('drill')) trainingDays++;
    if (kinds.has('rest') && !kinds.has('pitch')) restDays++;
    if (kinds.has('armcare')) armcareDays++;
    if (kinds.has('drill')) drillDays++;
    const labels = RECORDED_KINDS.filter((kind) => kinds.has(kind)).map((kind) => RECORDED_LABELS[kind]);
    return { date, count, labels };
  });

  const workoutMinutes = workoutSeconds == null ? null : Math.round(workoutSeconds / 60);
  return { from, days, pitches, pitchSessions, measurementSessions, trainingDays, restDays, armcareDays, drillDays, workoutMinutes, workoutSessions, checkins, averageCondition: checkins ? conditionTotal / checkins : null };
}
