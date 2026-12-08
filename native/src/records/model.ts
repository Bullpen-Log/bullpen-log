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

/**
 * 저장된 기록 규칙(RECORDS-CHRISTMAS R1) — 하루 목록 · 달력 점 · 그날 묶음 · 찾기 · 통계 목록 · 합계가 모두 이것 하나로 거른다.
 * 운동은 실제로 남긴 것(완료 체크 · 세트 · 저장된 운동 시간 · 메모 · 강도)이 있을 때만. 시작만 하고 비어 있는 판(오늘이든 옛날이든,
 * 진행 중이든 끝났든)은 기록이 아니다 — 이어 하기는 트레이닝 탭에서. 계획만 있는 날은 읽기(lib/records/day-records.ts)가 줄을 안 만든다.
 * 투구(일부러 쉰 날 · 구속 측정 포함) · 체크인 · 암케어 · 드릴은 남긴 것만 읽어 오므로 늘 기록이다.
 */
export function isSavedRecord(r: RecordItem): boolean {
  if (r.kind !== 'training') return true;
  return performedWorkout(r) || r.intensity != null || !!r.note;
}
export const savedRecords = <T extends RecordItem>(items: readonly T[]): T[] => items.filter(isSavedRecord);
/** 달력 점 — 저장된 기록이 있는 날 */
export const recordedDays = (items: readonly RecordItem[]) => new Set(savedRecords(items).map((r) => r.date));
/** 한 것 없이 메모 · 강도만 남은 운동 — '운동 메모'로 보이고 시간 · 횟수에 안 든다 */
const noteOnly = (r: RecordItem) => r.kind === 'training' && !performedWorkout(r) && (r.intensity != null || !!r.note);

/** 카드 제목 */
export function titleOf(r: RecordItem): string {
  if (r.kind === 'pitch') return r.rested ? '휴식' : r.title;
  if (r.kind === 'training') return noteOnly(r) ? '운동 메모' : r.title;
  if (r.kind === 'armcare') return '암케어 루틴';
  if (r.kind === 'drill') return '투구 드릴';
  return '체크인';
}

/** 간단 카드의 오른쪽 값(트레이닝 분 · 체크인 컨디션) — 모르면 null(0 으로 채우지 않는다) */
export function valueOf(r: RecordItem): { n: string; unit: string } | null {
  if (r.kind === 'training') {
    if (noteOnly(r)) return null;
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
    if (noteOnly(r)) return { label, title: '운동 메모', metric: null };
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
  if (r.kind === 'training') return r.count > 0 ? `${r.count}종목 완료` : r.active && !noteOnly(r) ? '이어서 할 수 있어요' : null;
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
    .filter((r) => passes(r, filter) && isSavedRecord(r))
    .filter((r) => {
      const memo = r.kind === 'pitch' ? r.memo : 'note' in r ? r.note : null;
      const names = 'exerciseNames' in r ? r.exerciseNames?.join(' ') : null;
      const program = r.kind === 'training' ? r.programLabel : null;
      return [KIND_LABEL[r.kind], titleOf(r), memo, names, program, r.date, korDay(r.date)]
        .join(' ').toLowerCase().includes(q);
    })
    .sort(byTimeDesc);
}

/**
 * 그날 저장된 기록의 묶음(투구 · 트레이닝 · 컨디션 차례). 그날 묶음 줄과 '고른 묶음이 그날 없다'는 판단이 쓴다.
 */
export function dailyCategories(items: readonly RecordItem[], date: string): Exclude<RecordFilter, 'all'>[] {
  const present = new Set(savedRecords(items).filter((r) => r.date === date).map(filterOf));
  return FILTERS.map((f) => f.value).filter((v): v is Exclude<RecordFilter, 'all'> => v !== 'all' && present.has(v));
}

/**
 * 캘린더 그날 묶음 줄 — 저장된 묶음이 0~1개면 숨김(null), 섞인 날은 '전체' + 있는 묶음만.
 * 고른 묶음이 그날 없는데 아직 확인 전(옛 달 받는 중 · 실패)이면 그 칩도 보여 '전체'로 빠져나갈 수 있게 한다.
 */
export function dailyStrip(present: readonly Exclude<RecordFilter, 'all'>[], filter: RecordFilter): RecordFilter[] | null {
  const stuck = filter !== 'all' && !present.includes(filter);
  if (present.length < 2 && !stuck) return null;
  const shown = new Set<RecordFilter>([...present, ...(stuck ? [filter] : [])]);
  return FILTERS.map((f) => f.value).filter((v) => v === 'all' || shown.has(v));
}

/** 그날 목록 · '+ 투구 기록' · 입력 주소가 쓰는 묶음 — 줄이 숨은 날(묶음 0~1개)은 전체. 고른 묶음은 상태에 남겨 다음 섞인 날에 다시 쓴다 */
export const dailyFilterOf = (present: readonly Exclude<RecordFilter, 'all'>[], filter: RecordFilter): RecordFilter =>
  dailyStrip(present, filter) ? filter : 'all';

/** 기록 탭이 보는 기록 — 옛 달 · 최근 창 · 막 저장한 줄을 번호로 한 번씩, 구속 측정은 허락됐을 때만, 저장된 기록만 */
export function recordsItemsOf(s: { older: Record<string, readonly RecordItem[]>; items: readonly RecordItem[] | null; pending: readonly RecordItem[] }, measurementsAllowed: boolean): RecordItem[] {
  const byId = new Map<string, RecordItem>();
  for (const r of [...Object.values(s.older).flat(), ...(s.items ?? []), ...s.pending]) byId.set(r.id, r);
  return savedRecords([...byId.values()].filter((r) => measurementsAllowed || r.kind !== 'pitch' || !r.measurement));
}

/** 그날을 아직 받는 중인가(그날 목록을 그리지 않고 기다린다) — 받은 것도 없음 · 날짜를 기다리는 부탁 · 처음 받는 옛 달 */
export function calendarLoading(s: { items: readonly RecordItem[] | null; from: string | null; older: Record<string, readonly RecordItem[]>; error: string | null },
  day: string, searching: boolean, waitingUnresolved: boolean): boolean {
  const archive = !searching && !!s.from && day < s.from && !s.older[day.slice(0, 7)] && !s.error;
  return s.items == null || waitingUnresolved || archive;
}

/** 캘린더 그날 화면 한 장 — 묶음 줄 · 목록 · '+ 투구 기록'이 쓰는 묶음 · 목록(찾는 중이 아닐 때) */
export function calendarDayView(items: readonly RecordItem[], day: string, filter: RecordFilter) {
  const present = dailyCategories(items, day);
  const dayFilter = dailyFilterOf(present, filter);
  return { present, strip: dailyStrip(present, filter), dayFilter, list: dayRecords(items, day, dayFilter) };
}

/**
 * 기록 탭 부탁이 바꾸는 캘린더 묶음(RECORDS-CHRISTMAS R2) — 날짜 링크와 저장 뒤 돌아오기 모두 그 부탁의 묶음(= 입력을 연 묶음)을 따른다.
 * 그래야 트레이닝만 있던 날(줄이 숨어 전체로 보던 날)에 투구를 남기고 돌아와 줄이 다시 나타나도, 방금 남긴 줄이 트레이닝 묶음에 가려지지 않는다.
 * 통계 링크는 캘린더 묶음을 건드리지 않는다.
 */
export function calendarFilterAfterIntent(current: RecordFilter, intent: { category: RecordFilter; view?: 'stats' }): RecordFilter {
  return intent.view === 'stats' ? current : intent.category;
}

/** 그날 기록을 받은 상태 — 다 받음(settled) · 받는 중(pending) · 실패(failed). 'settled' 일 때만 '그날 없다'를 단정한다 */
export type DayRead = 'settled' | 'pending' | 'failed';

/** 날짜 · 링크마다 한 번, 그날을 다 받았을 때만 고른 묶음을 확인한다(없으면 전체). 받는 중 · 실패면 다음에 다시 */
export function settleDayFilter(s: { filter: RecordFilter; present: readonly Exclude<RecordFilter, 'all'>[]; read: DayRead; key: string; settledFor: string | null }):
  { filter: RecordFilter; settledFor: string | null } {
  if (s.read !== 'settled' || s.settledFor === s.key) return { filter: s.filter, settledFor: s.settledFor };
  return { filter: settledFilter(s.filter, s.present, true), settledFor: s.key };
}

/** 날짜를 옮긴 뒤의 묶음 — 그날 있으면 그대로, 다 받고(loaded) 없다는 게 확인되면 '전체', 받는 중 · 실패면 그대로 */
export function settledFilter(filter: RecordFilter, present: readonly Exclude<RecordFilter, 'all'>[], loaded: boolean): RecordFilter {
  return filter !== 'all' && loaded && !present.includes(filter) ? 'all' : filter;
}

/** 그날 남긴 기록 종류 수(투구 · 트레이닝 · 컨디션 — 거르기 묶음) — 날짜 칸의 점 */
export function kindsOn(items: readonly RecordItem[], date: string): number {
  return new Set(savedRecords(items).filter((r) => r.date === date).map(filterOf)).size;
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
    && isSavedRecord(r)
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
    if (!isSavedRecord(item)) continue;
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

/* ---------------- 통계(RECORDS-CHRISTMAS R1) ---------------- */

/**
 * 지표 넷 — 그래프와 표가 같은 묶기(statsSeries) 하나에서 나온다.
 * - 투구 수: 일부러 쉰 날 · 구속 측정만 한 기록을 뺀 투구 기록의 공 수 합(0구도 관측). 투구 세션: 그 기록마다 하나.
 * - 운동 시간: 저장된 실제 운동 시간(초)을 다 더한 뒤 분으로(반올림은 보일 때만). 진행 중 · 체크만 · 메모만 · 계획은 시간을 지어내지 않는다.
 * - 컨디션: 칸 안 체크인의 산술 평균(칸 평균의 평균이 아니다).
 * 관측이 없는 칸은 null(빈칸) — 0 을 만들지 않는다. 지표는 기간의 모든 저장된 기록으로 센다(목록 묶음 · 트레이닝 종류 · 찾기와 무관).
 */
export type StatsMetric = 'pitches' | 'pitchSessions' | 'workoutMinutes' | 'condition';
export const STATS_METRICS: readonly { value: StatsMetric; label: string; unit: string; chart: 'bar' | 'line' }[] = [
  { value: 'pitches', label: '투구 수', unit: '구', chart: 'bar' },
  { value: 'pitchSessions', label: '투구 세션', unit: '회', chart: 'bar' },
  { value: 'workoutMinutes', label: '운동 시간', unit: '분', chart: 'bar' },
  { value: 'condition', label: '컨디션', unit: '/10', chart: 'line' },
];
export type BucketSize = 'day' | 'week' | 'month';
export type StatsBucket = { from: string; to: string; value: number | null; samples: number };
export type StatsSeries = { metric: StatsMetric; size: BucketSize; buckets: StatsBucket[]; total: number | null; samples: number };

const DAY_MS = 86_400_000;
/** 양 끝을 넣은 날 수 */
export const rangeDays = ({ from, to }: RecordsRange) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;

/** 7 · 30일은 날, 90일은 주. 직접 고른 기간은 30일까지 날, 31~90일 주, 91일부터 달 */
export function bucketSizeOf(period: RecordsPeriod, range: RecordsRange): BucketSize {
  if (period === '7' || period === '30') return 'day';
  if (period === '90') return 'week';
  const days = rangeDays(range);
  return days <= 30 ? 'day' : days <= 90 ? 'week' : 'month';
}

const monthEnd = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${key.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** 막대 높이의 위 끝 — 정수 단위(구 · 회 · 분)라 1 · 2 · 5 · 10 의 자릿수 배, 1 밑으로는 안 내려간다 */
export function niceMax(v: number): number {
  if (!(v > 1)) return 1;
  const step = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 5, 10]) if (m * step >= v) return m * step;
  return 10 * step;
}

/** 칸 경계 — 주는 일~토, 달은 1일~말일. 첫 · 끝 칸은 고른 기간(양 끝 포함)에 맞춰 자른다 */
export function statsBuckets({ from, to }: RecordsRange, size: BucketSize): RecordsRange[] {
  const out: RecordsRange[] = [];
  for (let first = from; first <= to;) {
    const end = size === 'day' ? first : size === 'week' ? shiftDateKey(weekStartKey(first, 0), 6) : monthEnd(first);
    const last = end < to ? end : to;
    out.push({ from: first, to: last });
    first = shiftDateKey(last, 1);
  }
  return out;
}

/** 지표 한 관측 — 셀 수 없는 기록이면 null */
function observe(r: RecordItem, metric: StatsMetric): number | null {
  if (!isSavedRecord(r)) return null;
  if (metric === 'pitches' || metric === 'pitchSessions') {
    if (r.kind !== 'pitch' || r.rested || r.measurement) return null;
    return metric === 'pitches' ? r.pitches : 1;
  }
  if (metric === 'workoutMinutes') {
    if (r.kind !== 'training' || r.active) return null;
    const seconds = r.seconds ?? (r.minutes != null ? r.minutes * 60 : null);
    return seconds != null && seconds > 0 ? seconds : null; // 초로 더하고 끝에 한 번 분으로
  }
  return r.kind === 'checkin' ? r.condition : null;
}

/** 그래프 · 표의 묶기 하나 — 같은 기록(번호)은 한 번만 센다 */
export function statsSeries(items: readonly RecordItem[], range: RecordsRange, size: BucketSize, metric: StatsMetric): StatsSeries {
  return seriesOver(items, range, statsBuckets(range, size), size, metric);
}

/** 정해 준 칸(ranges)으로 묶는다 — 고른 기간은 제 칸, 비교의 이전 기간은 고른 칸을 민 칸(priorBuckets). 합계 · 평균은 기간 전체 관측으로 */
function seriesOver(items: readonly RecordItem[], range: RecordsRange, ranges: readonly RecordsRange[], size: BucketSize, metric: StatsMetric): StatsSeries {
  const acc = ranges.map(() => ({ sum: 0, samples: 0 }));
  const seen = new Set<string>();
  let sum = 0;
  let samples = 0;
  for (const r of items) {
    if (r.date < range.from || r.date > range.to || seen.has(r.id)) continue;
    seen.add(r.id);
    const value = observe(r, metric);
    if (value == null) continue;
    const i = ranges.findIndex((b) => r.date >= b.from && r.date <= b.to);
    if (i < 0) continue;
    acc[i].sum += value;
    acc[i].samples++;
    sum += value;
    samples++;
  }
  const mean = metric === 'condition';
  const scale = metric === 'workoutMinutes' ? 60 : 1;
  const out = (total: number, n: number) => (n ? (mean ? total / n : total / scale) : null);
  return {
    metric, size, samples,
    total: out(sum, samples),
    buckets: ranges.map((b, i) => ({ ...b, samples: acc[i].samples, value: out(acc[i].sum, acc[i].samples) })),
  };
}

/* ---------------- 비교(RECORDS-HOME-QUICK-ENTRY-STATS) ---------------- */

/** 바로 앞, 겹치지 않는 같은 날 수(양 끝 포함)의 기간 — 달력 달이 아니라 지난 날 수로 맞춘다 */
export function priorRange(range: RecordsRange): RecordsRange {
  const days = rangeDays(range);
  return { from: shiftDateKey(range.from, -days), to: shiftDateKey(range.from, -1) };
}

/** 이전 기간의 칸 — 고른 기간의 칸 하나하나를 기간 날 수만큼 앞으로 민다(이전 기간을 제 주 · 달로 다시 묶지 않는다) */
export function priorBuckets(range: RecordsRange, size: BucketSize): RecordsRange[] {
  const days = rangeDays(range);
  return statsBuckets(range, size).map((b) => ({ from: shiftDateKey(b.from, -days), to: shiftDateKey(b.to, -days) }));
}

/**
 * 고른 기간과 이전 기간 — 같은 지표 · 같은 관측 규칙 · 같은 칸 차례(i 번째 칸끼리 짝). 이전 기간 기록을 아직 못 받았으면 prior 는 null.
 * 이전 기간에 관측이 없으면 prior 는 있되 칸이 모두 null(0 줄을 지어내지 않는다).
 */
export function compareSeries(items: readonly RecordItem[], priorItems: readonly RecordItem[] | null, range: RecordsRange, size: BucketSize, metric: StatsMetric) {
  const prior = priorRange(range);
  return {
    series: statsSeries(items, range, size, metric),
    priorRange: prior,
    prior: priorItems ? seriesOver(priorItems, prior, priorBuckets(range, size), size, metric) : null,
  };
}

/** 표 한 줄 — 같은 칸 번호(index)의 고른 칸 · 이전 칸 */
export type StatsRow = { index: number; current: StatsBucket; prior: StatsBucket | null };

/** 표 줄 — 최근 칸이 위, 어느 쪽에도 관측이 없는 칸은 뺀다(비교 중엔 한쪽만 있어도 남겨 빈 쪽을 '—'로 보인다) */
export function statsRows(series: StatsSeries, prior: StatsSeries | null): StatsRow[] {
  const rows: StatsRow[] = [];
  for (let i = series.buckets.length - 1; i >= 0; i--) {
    const current = series.buckets[i];
    const p = prior?.buckets[i] ?? null;
    if (current.value == null && p?.value == null) continue;
    rows.push({ index: i, current, prior: p });
  }
  return rows;
}

/**
 * 그래프 밑에 바로 보이는 숫자 — 관측된 최근 칸 둘까지. 비교 중에도 선택 기간에 관측이 있는 칸을 먼저 고르고(이전 기간만 있는 칸이
 * 선택 기간 숫자를 가리지 않게), 모자라면 이전 기간만 있는 칸으로 채운다. 차례는 최근 칸이 위.
 */
export function statsPreview(rows: readonly StatsRow[], count = 2): StatsRow[] {
  const current = rows.filter((r) => r.current.value != null).slice(0, count);
  const fill = rows.filter((r) => r.current.value == null).slice(0, count - current.length);
  return [...current, ...fill].sort((a, b) => b.index - a.index);
}

const yearOfKey = (key: string) => key.slice(0, 4);
/** 기간 고르개 글 — 프리셋은 '최근 N일', 직접 고른 기간은 날짜(해가 올해와 다르면 해를 붙임) */
export function periodLabel(period: RecordsPeriod, today: string): string {
  if (typeof period === 'string') return `최근 ${period}일`;
  const { from, to } = period;
  const withYear = yearOfKey(from) !== yearOfKey(today) || yearOfKey(to) !== yearOfKey(today);
  const show = (d: string) => (withYear ? `${yearOfKey(d)}년 ${korDay(d)}` : korDay(d));
  return from === to ? show(from) : `${show(from)} – ${show(to)}`;
}

/**
 * 통계 화면 한 장의 자료 — 그래프 · 표(series)는 기간과 지표만, 목록(list)은 기간 + 묶음 · 트레이닝 종류 · 찾기로 거른다.
 * 목록 거르기를 바꿔도 series 는 그대로다(시험이 이 함수를 그대로 부른다).
 */
export function statsView(items: readonly RecordItem[], range: RecordsRange, size: BucketSize, metric: StatsMetric,
  list: { filter: RecordFilter; training: TrainingFilter; query: string }) {
  const filtered = statsRecords(items, range, list.filter, list.training);
  return {
    series: statsSeries(items, range, size, metric),
    list: list.query.trim() ? searchRecords(filtered, list.query, list.filter) : filtered,
  };
}
