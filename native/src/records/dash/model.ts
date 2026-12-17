/**
 * 기록 › 통계(시안 18, 2026-12-17 김민 확정) — 숫자 계산만(그리기 없음). 화면 · 읽어 주는 글 · 시험이 같은 값을 쓴다.
 *
 * 규칙(docs/designs/records-stats-v18-plan.md):
 * - 주인공 카드는 고른 주(1년이면 고른 달) 하나의 숫자만 — 큰 숫자 · 세 칸 · 비교가 같은 칸을 본다.
 * - 비교는 바로 앞 4주(달이면 3달) 평균. 고른 칸이 채우는 중이거나, 앞 칸이 첫 기록보다 앞이면 하지 않는다.
 * - 주는 달력과 같은 일~토. 날짜는 'YYYY-MM-DD' 글자 그대로 센다(기기 시간대에 안 흔들리게).
 * - 기록이 모자란 칸은 통째로 숨긴다(빈 그래프 · 0 을 지어내지 않는다).
 */
import type { RecordItem } from '@/lib/records/day-records';
import type { ExerciseRange, ExerciseRangeProgram } from '@/lib/workout/exercise-range';
import type { PriorBest } from '@/lib/workout/bests';

export type Segment = 'pitch' | 'workout' | 'armcare';
export type DashPreset = '4w' | '12w' | '6m' | '1y';
export type DashPeriod = DashPreset | { from: string; to: string };
export type Span = { from: string; to: string };

export const SEGMENTS: { value: Segment; label: string }[] = [
  { value: 'pitch', label: '투구' },
  { value: 'workout', label: '운동' },
  { value: 'armcare', label: '암케어' },
];
export const PRESETS: { value: DashPreset; label: string; title: string }[] = [
  { value: '4w', label: '4주', title: '최근 4주' },
  { value: '12w', label: '12주', title: '최근 12주' },
  { value: '6m', label: '6개월', title: '최근 6개월' },
  { value: '1y', label: '1년', title: '최근 1년' },
];
export const UNIT: Record<Segment, string> = { pitch: '구', workout: '세트', armcare: '일' };

/* ---------- 날짜 ---------- */
const ms = (k: string) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const key = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (k: string, n: number) => key(ms(k) + n * 86_400_000);
export const dayDiff = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 86_400_000);
/** 0 = 일요일 */
export const weekdayOf = (k: string) => new Date(ms(k)).getUTCDay();
export const sundayOf = (k: string) => addDays(k, -weekdayOf(k));
const monthStart = (k: string) => k.slice(0, 8) + '01';
const addMonths = (k: string, n: number) => {
  const d = new Date(ms(monthStart(k)));
  d.setUTCMonth(d.getUTCMonth() + n);
  return key(d.getTime());
};
const monthEnd = (k: string) => addDays(addMonths(k, 1), -1);
export const md = (k: string) => `${+k.slice(5, 7)}.${+k.slice(8, 10)}`;
export const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/* ---------- 칸(주 · 달) ---------- */
export type Bucket = { from: string; to: string; partial: boolean };
export type Grid = { unit: 'week' | 'month'; buckets: Bucket[]; /** 비교에 쓰는 앞 칸 수 */ compareN: number; title: string; label: string };

export function gridOf(period: DashPeriod, today: string): Grid {
  if (typeof period !== 'string') return customGrid(period, today);
  const preset = PRESETS.find((p) => p.value === period) ?? PRESETS[1];
  if (period === '1y') {
    const buckets: Bucket[] = [];
    for (let i = 12; i >= 0; i--) {
      const from = addMonths(today, -i);
      const end = monthEnd(from);
      buckets.push({ from, to: end > today ? today : end, partial: end >= today });
    }
    return { unit: 'month', buckets, compareN: 3, title: preset.title, label: preset.label };
  }
  const weeks = period === '4w' ? 4 : period === '6m' ? 26 : 12;
  const current = sundayOf(today);
  const buckets: Bucket[] = [];
  for (let i = weeks; i >= 0; i--) {
    const from = addDays(current, -7 * i);
    const end = addDays(from, 6);
    buckets.push({ from, to: end > today ? today : end, partial: end >= today });
  }
  return { unit: 'week', buckets, compareN: 4, title: preset.title, label: preset.label };
}

function customGrid(span: Span, today: string): Grid {
  const to = span.to > today ? today : span.to;
  const from = span.from > to ? to : span.from;
  const label = `${md(from)} – ${md(to)}`;
  const buckets: Bucket[] = [];
  if (dayDiff(from, to) <= 26 * 7) {
    for (let s = sundayOf(from); s <= to; s = addDays(s, 7)) {
      const end = addDays(s, 6);
      buckets.push({ from: s < from ? from : s, to: end > to ? to : end, partial: s < from || end > to || end >= today });
    }
    return { unit: 'week', buckets, compareN: 4, title: label, label: '직접' };
  }
  for (let s = monthStart(from); s <= to; s = addMonths(s, 1)) {
    const end = monthEnd(s);
    buckets.push({ from: s < from ? from : s, to: end > to ? to : end, partial: s < from || end > to || end >= today });
  }
  return { unit: 'month', buckets, compareN: 3, title: label, label: '직접' };
}

/** 받을 기간 — 첫 칸의 비교에 쓸 앞 칸까지 */
export function loadSpan(grid: Grid): Span {
  const first = grid.buckets[0].from;
  const from = grid.unit === 'week' ? addDays(sundayOf(first), -7 * grid.compareN) : addMonths(first, -grid.compareN);
  return { from, to: grid.buckets[grid.buckets.length - 1].to };
}
export const analysisSpan = (grid: Grid): Span => ({ from: grid.buckets[0].from, to: grid.buckets[grid.buckets.length - 1].to });
const inSpan = (date: string, s: Span) => date >= s.from && date <= s.to;
/** 비교 칸 — 고른 칸 앞의 n 칸(그리드 밖이면 같은 길이로 앞으로 이어 붙인다) */
function priorBuckets(grid: Grid, index: number): Bucket[] {
  const out: Bucket[] = [];
  for (let k = 1; k <= grid.compareN; k++) {
    const i = index - k;
    if (i >= 0) out.unshift(grid.buckets[i]);
    else if (grid.unit === 'week') {
      const from = addDays(sundayOf(grid.buckets[0].from), 7 * i);
      out.unshift({ from, to: addDays(from, 6), partial: false });
    } else {
      const from = addMonths(grid.buckets[0].from, i);
      out.unshift({ from, to: monthEnd(from), partial: false });
    }
  }
  return out;
}

/* ---------- 기록 고르기 ---------- */
type Pitch = Extract<RecordItem, { kind: 'pitch' }>;
type Training = Extract<RecordItem, { kind: 'training' }>;
type Armcare = Extract<RecordItem, { kind: 'armcare' }>;
type Drill = Extract<RecordItem, { kind: 'drill' }>;
/** 던진 기록 — 쉰 날 · 측정만 한 공(던진 수가 아님)은 뺀다 */
export const thrown = (items: readonly RecordItem[]) => items.filter((r): r is Pitch => r.kind === 'pitch' && !r.rested && !r.measurement && r.pitches > 0);
/** 운동한 기록 — 메모만 · 하는 중은 빼고, 세트 · 체크가 있는 날만 */
export const workouts = (items: readonly RecordItem[]) =>
  items.filter((r): r is Training => r.kind === 'training' && !r.active && r.status !== 'note' && ((r.setCount ?? 0) > 0 || r.count > 0));
export const armcares = (items: readonly RecordItem[]) => items.filter((r): r is Armcare => r.kind === 'armcare' && r.count > 0);
export const drills = (items: readonly RecordItem[]) => items.filter((r): r is Drill => r.kind === 'drill' && r.count > 0);
const uniqDays = (rows: readonly { date: string }[]) => new Set(rows.map((r) => r.date));
const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/* ---------- 주인공 카드 ---------- */
export type Cell = { value: string; unit: string; label: string; /** 값 뒤 회색 '/ 3' */ of?: string };
export type BucketValue = { v: number; any: boolean };
export type Hero = {
  bucket: Bucket;
  index: number;
  value: number;
  values: BucketValue[];
  average: number | null;
  delta: number | null;
  cells: [Cell, Cell, Cell];
};

export function bucketValue(segment: Segment, items: readonly RecordItem[], b: Bucket): BucketValue {
  const span = { from: b.from, to: b.to };
  if (segment === 'pitch') {
    const rows = thrown(items).filter((r) => inSpan(r.date, span));
    return { v: rows.reduce((a, r) => a + r.pitches, 0), any: rows.length > 0 };
  }
  if (segment === 'workout') {
    const rows = workouts(items).filter((r) => inSpan(r.date, span));
    return { v: rows.reduce((a, r) => a + (r.setCount ?? 0), 0), any: rows.length > 0 };
  }
  const days = uniqDays(armcares(items).filter((r) => inSpan(r.date, span)));
  return { v: days.size, any: days.size > 0 };
}

/** 그 묶음의 첫 기록 날 — 비교할 앞 칸이 이보다 앞이면 비교하지 않는다 */
function firstDate(segment: Segment, items: readonly RecordItem[]): string | null {
  const rows = segment === 'pitch' ? thrown(items) : segment === 'workout' ? workouts(items) : armcares(items);
  return rows.reduce<string | null>((a, r) => (a == null || r.date < a ? r.date : a), null);
}

export function heroOf(segment: Segment, items: readonly RecordItem[], grid: Grid, selected: number | null): Hero {
  const values = grid.buckets.map((b) => bucketValue(segment, items, b));
  const last = grid.buckets.length - 1;
  /* 처음엔 다 채운 마지막 칸(지난주 · 지난달) — 이번 칸은 채우는 중이라 */
  const index = selected ?? (grid.buckets[last].partial && last > 0 ? last - 1 : last);
  const bucket = grid.buckets[index];
  const first = firstDate(segment, items);
  const prior = priorBuckets(grid, index);
  const comparable = !bucket.partial && first != null && first <= prior[0].to;
  const average = comparable ? Math.round(prior.reduce((a, b) => a + bucketValue(segment, items, b).v, 0) / prior.length) : null;
  const value = values[index].v;
  const delta = average == null ? null : value - average;
  const unit = UNIT[segment];
  const cmpCell = (): Cell | null => delta == null ? null : {
    value: `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta).toLocaleString('ko-KR')}`,
    unit, label: grid.unit === 'week' ? '4주 평균보다' : '3달 평균보다',
  };
  const span = { from: bucket.from, to: bucket.to };
  if (segment === 'pitch') {
    const rows = thrown(items).filter((r) => inSpan(r.date, span));
    const perDay = new Map<string, number>();
    for (const r of rows) perDay.set(r.date, (perDay.get(r.date) ?? 0) + r.pitches);
    const avg = rows.length ? Math.round(value / rows.length) : null;
    return {
      bucket, index, value, values, average, delta, cells: [
        { value: String(perDay.size), unit: '일', label: '던진 날' },
        { value: perDay.size ? String(Math.max(...perDay.values())) : '–', unit: perDay.size ? '구' : '', label: '하루 최다' },
        cmpCell() ?? { value: avg == null ? '–' : String(avg), unit: avg == null ? '' : '구', label: '회당 평균' },
      ],
    };
  }
  if (segment === 'workout') {
    const rows = workouts(items).filter((r) => inSpan(r.date, span));
    const days = uniqDays(rows);
    const rpe = mean(rows.map((r) => r.intensity).filter((v): v is number => v != null));
    const minutes = mean(rows.map((r) => r.minutes).filter((v): v is number => v != null));
    return {
      bucket, index, value, values, average, delta, cells: [
        { value: String(days.size), unit: '일', label: '운동한 날' },
        { value: rpe == null ? '–' : rpe.toFixed(1), unit: '', label: '체감 강도' },
        cmpCell() ?? { value: minutes == null ? '–' : String(Math.round(minutes)), unit: minutes == null ? '' : '분', label: '회당 시간' },
      ],
    };
  }
  const care = armcares(items).filter((r) => inSpan(r.date, span));
  const careDays = uniqDays(care);
  const pitched = uniqDays(thrown(items).filter((r) => inSpan(r.date, span)));
  const both = [...pitched].filter((d) => careDays.has(d)).length;
  const areas = new Set(care.flatMap((r) => r.areas ?? []));
  const exercises = care.reduce((a, r) => a + r.count, 0);
  const showsAreas = care.some((r) => r.areas != null) && careDays.size > 0;
  return {
    bucket, index, value, values, average, delta, cells: [
      pitched.size ? { value: String(both), of: `/ ${pitched.size}`, unit: '일', label: '투구일 암케어' } : { value: '–', unit: '', label: '투구일 암케어' },
      showsAreas ? { value: String(areas.size), of: '/ 8', unit: '곳', label: '다룬 부위' } : { value: String(exercises), unit: '개', label: '한 운동' },
      /* 둘째 칸이 이미 '한 운동'이면 같은 칸을 두 번 보이지 않는다 */
      cmpCell() ?? (showsAreas
        ? { value: String(exercises), unit: '개', label: '한 운동' }
        : { value: careDays.size ? String(Math.round(exercises / careDays.size)) : '–', unit: careDays.size ? '개' : '', label: '회당 운동' }),
    ],
  };
}

/** 그 칸의 말 — '지난주 12.7 – 13' · '이번 주 12.14 –' · '11월' */
export function bucketTitle(grid: Grid, i: number, today: string): { lead: string; dates: string } {
  const b = grid.buckets[i];
  if (grid.unit === 'month') {
    const y = b.from.slice(0, 4) !== today.slice(0, 4) ? `${b.from.slice(0, 4)}년 ` : '';
    return { lead: `${y}${+b.from.slice(5, 7)}월`, dates: b.partial && b.to === today ? '이번 달' : '' };
  }
  const sameMonth = b.from.slice(5, 7) === b.to.slice(5, 7);
  const dates = `${md(b.from)} – ${sameMonth ? +b.to.slice(8, 10) : md(b.to)}`;
  const current = sundayOf(today);
  if (b.from <= today && today <= b.to) return { lead: '이번 주', dates: `${md(b.from)} –` };
  if (sundayOf(b.from) === addDays(current, -7)) return { lead: '지난주', dates };
  return { lead: '', dates };
}

/** 막대 하나를 읽어 주는 말 — '11월 30일부터 12월 6일까지' · '2026년 11월' */
export function bucketSpoken(grid: Grid, i: number): string {
  const b = grid.buckets[i];
  const day = (k: string) => `${+k.slice(5, 7)}월 ${+k.slice(8, 10)}일`;
  return grid.unit === 'month' ? `${b.from.slice(0, 4)}년 ${+b.from.slice(5, 7)}월` : `${day(b.from)}부터 ${day(b.to)}까지`;
}

/** 고른 주의 일~토 한 줄 — 투구 수 · 세트 · 단계 */
export type DayDot = { date: string; weekday: string; text: string | null; future: boolean };
export function weekDays(segment: Segment, items: readonly RecordItem[], b: Bucket, today: string): DayDot[] {
  const start = sundayOf(b.from);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const future = date > today || date < b.from || date > b.to;
    let text: string | null = null;
    if (segment === 'pitch') {
      const n = thrown(items).filter((r) => r.date === date).reduce((a, r) => a + r.pitches, 0);
      text = n ? String(n) : null;
    } else if (segment === 'workout') {
      const rows = workouts(items).filter((r) => r.date === date);
      const sets = rows.reduce((a, r) => a + (r.setCount ?? 0), 0);
      text = rows.length ? (sets ? String(sets) : '✓') : null;
    } else {
      const row = armcares(items).find((r) => r.date === date);
      text = row ? (row.tier ? TIER_TEXT[row.tier] : '✓') : null;
    }
    return { date, weekday: WEEKDAY[i], text, future };
  });
}

/* ---------- 투구 분석 ---------- */
export type Note = { id: string; date: string; type: string; pitches: number; satisfaction: number; good: string[]; bad: string[] };
export function notesOf(items: readonly RecordItem[], span: Span): Note[] {
  return thrown(items)
    .filter((r) => inSpan(r.date, span) && r.satisfaction != null)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? '').localeCompare(a.at ?? ''))
    .map((r) => ({ id: r.id, date: r.date, type: r.title, pitches: r.pitches, satisfaction: r.satisfaction as number, good: r.cuesGood ?? [], bad: r.cuesBad ?? [] }));
}

export type Satisfaction = { average: number; series: number[]; first: string; last: string; good: [string, number][]; bad: [string, number][] };
/** 만족도 — 2회부터. 감각은 많이 나온 차례(같으면 이름 차례) */
export function satisfactionOf(notes: readonly Note[]): Satisfaction | null {
  if (notes.length < 2) return null;
  const chrono = [...notes].reverse();
  const count = (pick: (n: Note) => string[]) => {
    const m = new Map<string, number>();
    for (const n of notes) for (const c of pick(n)) m.set(c, (m.get(c) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
  };
  return {
    average: Math.round((mean(notes.map((n) => n.satisfaction)) ?? 0) * 10) / 10,
    series: chrono.map((n) => n.satisfaction),
    first: chrono[0].date,
    last: chrono[chrono.length - 1].date,
    good: count((n) => n.good).slice(0, 4),
    bad: count((n) => n.bad).slice(0, 3),
  };
}

export type MixRow = { key: string; label: string; pitches: number };
export const MIX_ORDER = ['불펜', '라이브', '경기', '캐치볼'];
export const EFFORT_BANDS = [
  { key: 'high', label: '90% 이상', test: (e: number) => e >= 90 },
  { key: 'mid', label: '70 – 89%', test: (e: number) => e >= 70 && e < 90 },
  { key: 'low', label: '70% 미만', test: (e: number) => e < 70 },
] as const;
/** 투구 구성 — 종류(불펜 · 라이브 · 경기 · 캐치볼, 그 밖은 뒤로) · 체감 강도(모르는 강도는 따로) */
export function mixOf(items: readonly RecordItem[], span: Span, by: 'type' | 'effort'): { total: number; rows: MixRow[] } | null {
  const rows = thrown(items).filter((r) => inSpan(r.date, span));
  if (!rows.length) return null;
  const total = rows.reduce((a, r) => a + r.pitches, 0);
  if (by === 'type') {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.title, (m.get(r.title) ?? 0) + r.pitches);
    const order = (k: string) => (MIX_ORDER.includes(k) ? MIX_ORDER.indexOf(k) : MIX_ORDER.length);
    return { total, rows: [...m].sort((a, b) => order(a[0]) - order(b[0]) || b[1] - a[1]).map(([k, p]) => ({ key: k, label: k, pitches: p })) };
  }
  const out: MixRow[] = EFFORT_BANDS.map((b) => ({
    key: b.key, label: b.label,
    pitches: rows.filter((r) => r.effortPct != null && b.test(r.effortPct)).reduce((a, r) => a + r.pitches, 0),
  }));
  const unknown = rows.filter((r) => r.effortPct == null).reduce((a, r) => a + r.pitches, 0);
  if (unknown) out.push({ key: 'unknown', label: '강도 모름', pitches: unknown });
  return { total, rows: out.filter((r) => r.pitches > 0) };
}

/** 최고 구속 — 그날 가장 빠른 공(입력 · 측정 모두), 2일부터 */
export function velocityOf(items: readonly RecordItem[], span: Span): { date: string; kmh: number }[] | null {
  const byDay = new Map<string, number>();
  for (const r of items) {
    if (r.kind !== 'pitch' || r.rested || r.maxKmh == null || !inSpan(r.date, span)) continue;
    byDay.set(r.date, Math.max(byDay.get(r.date) ?? 0, r.maxKmh));
  }
  const series = [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([date, kmh]) => ({ date, kmh }));
  return series.length >= 2 ? series : null;
}

/** 던지는 리듬 — 최근 12주 × 7일 칸(일~토) · 던진 날 사이 · 가장 길게 쉰 날. 던진 날 3일부터 */
export type Rhythm = { weeks: { from: string; days: ('on' | 'off' | 'future')[] }[]; between: number; longest: number };
export function rhythmOf(items: readonly RecordItem[], span: Span, today: string): Rhythm | null {
  const days = [...uniqDays(thrown(items).filter((r) => inSpan(r.date, span)))].sort();
  if (days.length < 3) return null;
  const gaps = days.slice(1).map((d, i) => dayDiff(days[i], d) - 1);
  const pitched = new Set(days);
  const current = sundayOf(today);
  const weeks = Array.from({ length: 12 }, (_, w) => {
    const from = addDays(current, -7 * (11 - w));
    return { from, days: Array.from({ length: 7 }, (_, i) => {
      const d = addDays(from, i);
      return d > today ? 'future' as const : pitched.has(d) ? 'on' as const : 'off' as const;
    }) };
  });
  return { weeks, between: Math.round((mean(gaps) ?? 0) * 10) / 10, longest: Math.max(...gaps) };
}

export function drillOf(items: readonly RecordItem[], span: Span): { days: number; lastDate: string; lastName: string | null } | null {
  const rows = drills(items).filter((r) => inSpan(r.date, span)).sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  return { days: uniqDays(rows).size, lastDate: last.date, lastName: last.exerciseNames?.[0] ?? null };
}

/* ---------- 운동 분석 ---------- */
export type RecordKind = 'weight' | 'reps' | 'hold';
export type PersonalRecord = {
  id: string;
  title: string;
  kind: RecordKind;
  /** kg · 회 · 초 */
  best: number;
  date: string;
  /** 기간 첫 기록보다 늘어난 양(같은 견줌 열쇠) — 없으면 null */
  growth: number | null;
  /** 이 기간 전 최고를 넘었는가 — 앞 기록이 없으면 false(첫 기록) */
  isNew: boolean;
  first: boolean;
  /** 날마다 최고(같은 열쇠) — 작은 곡선 */
  series: number[];
  perHand: boolean;
  /** 이 운동 최고 세트의 견줌 열쇠(무게만) */
  key: string | null;
};

/** 기간 안 운동마다 최고 세트 — 앞 최고는 따로 받아(loadAppPriorBests) 견준다 */
export function periodBests(range: ExerciseRange | null): Omit<PersonalRecord, 'isNew' | 'first'>[] {
  if (!range) return [];
  const out: Omit<PersonalRecord, 'isNew' | 'first'>[] = [];
  for (const ex of range.exercises) {
    if (ex.inMinutes) continue;
    const sets = range.sets.filter((s) => s.exerciseId === ex.id);
    if (!sets.length) continue;
    const weighted = sets.filter((s) => s.metricKg != null && s.key);
    let kind: RecordKind;
    let pick: { value: number; date: string; key: string | null } | null = null;
    let daily: Map<string, number>;
    if (weighted.length) {
      kind = 'weight';
      const top = weighted.reduce((a, s) => ((s.metricKg as number) > (a.metricKg as number) || ((s.metricKg as number) === (a.metricKg as number) && (s.reps ?? 0) > (a.reps ?? 0)) ? s : a));
      pick = { value: top.metricKg as number, date: top.date, key: top.key };
      daily = maxBy(weighted.filter((s) => s.key === top.key), (s) => s.metricKg as number);
    } else if (sets.some((s) => s.reps != null && s.reps > 0)) {
      kind = 'reps';
      const top = sets.reduce((a, s) => ((s.reps ?? 0) > (a.reps ?? 0) ? s : a));
      pick = { value: top.reps as number, date: top.date, key: null };
      daily = maxBy(sets, (s) => s.reps ?? 0);
    } else if (sets.some((s) => s.holdSeconds != null && s.holdSeconds > 0)) {
      kind = 'hold';
      const top = sets.reduce((a, s) => ((s.holdSeconds ?? 0) > (a.holdSeconds ?? 0) ? s : a));
      pick = { value: top.holdSeconds as number, date: top.date, key: null };
      daily = maxBy(sets, (s) => s.holdSeconds ?? 0);
    } else continue;
    const series = [...daily].sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v);
    /* ponytail: 첫날이 최고의 40% 밑이면(맨 봉 · 잘못 친 무게) 늘어난 양을 안 보인다 — 기준을 첫 주 가운데 값으로 바꿀 일이 생기면 그때 */
    const growth = series.length >= 2 && series[0] >= pick.value * 0.4 ? pick.value - series[0] : null;
    out.push({ id: ex.id, title: ex.title, kind, best: pick.value, date: pick.date, growth: growth && growth > 0 ? growth : null, series, perHand: ex.perHand, key: pick.key });
  }
  return out;
}
function maxBy<T extends { date: string }>(rows: readonly T[], v: (r: T) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.date, Math.max(m.get(r.date) ?? 0, v(r)));
  return m;
}

/** 앞 최고와 견줘 '최고 경신' · '첫 기록'을 가르고 보일 차례로 — 경신(최근 먼저) → 늘어난 양 → 기록한 날 수 */
export function personalRecords(bests: ReturnType<typeof periodBests>, prior: Record<string, PriorBest> | null, limit = 5): PersonalRecord[] {
  const field = { weight: 'weightKg', reps: 'reps', hold: 'holdSeconds' } as const;
  const rows = bests.map((b): PersonalRecord => {
    const p = prior?.[b.id];
    const before = p ? p[field[b.kind]] : null;
    return { ...b, isNew: before != null && b.best > before, first: prior != null && !p };
  });
  return rows.sort((a, b) =>
    Number(b.isNew) - Number(a.isNew) || (a.isNew && b.isNew ? b.date.localeCompare(a.date) : 0)
    || (b.growth ?? 0) - (a.growth ?? 0) || b.series.length - a.series.length || a.title.localeCompare(b.title, 'ko'),
  ).slice(0, limit);
}

/* 부위 — 훈련 부하의 근육 묶음(lib/report/fatigue-groups.ts) 첫 칸(주동) */
const LOWER = new Set(['앞허벅지', '햄스트링·둔근', '종아리·발목', '내전근', '고관절 외전근', '고관절']);
const UPPER = new Set(['어깨', '견갑', '가슴', '등', '이두', '삼두', '손목·전완']);
export type Composition = { total: number; lower: number; upper: number; core: number; push: number; pull: number };
/** 운동 구성 — 세트를 주동 근육으로 하체 · 상체 · 코어로, 본운동 · 복합 보조는 밀기 · 당기기로. 분류 안 된 세트는 세지 않는다 */
export function compositionOf(range: ExerciseRange | null): Composition | null {
  if (!range) return null;
  const byId = new Map(range.exercises.map((e) => [e.id, e]));
  const c: Composition = { total: 0, lower: 0, upper: 0, core: 0, push: 0, pull: 0 };
  for (const s of range.sets) {
    const ex = byId.get(s.exerciseId);
    const g = ex?.groups?.[0];
    if (g && LOWER.has(g)) c.lower++;
    else if (g && UPPER.has(g)) c.upper++;
    else if (g === '코어') c.core++;
    const p = ex?.pattern ?? '';
    if (p.includes('밀기')) c.push++;
    else if (p.includes('당기기')) c.pull++;
  }
  c.total = c.lower + c.upper + c.core;
  return c.total >= 6 ? c : null;
}

/** 체감 강도 — 칸마다 평균(기록 없는 칸은 null), 기록한 칸 3개부터 */
export function effortTrend(items: readonly RecordItem[], grid: Grid): { values: (number | null)[]; average: number } | null {
  const rows = workouts(items);
  const values = grid.buckets.map((b) => mean(rows.filter((r) => inSpan(r.date, b) && r.intensity != null).map((r) => r.intensity as number)));
  const have = values.filter((v): v is number => v != null);
  if (have.length < 3) return null;
  const all = rows.filter((r) => inSpan(r.date, analysisSpan(grid)) && r.intensity != null).map((r) => r.intensity as number);
  return { values: values.map((v) => (v == null ? null : Math.round(v * 10) / 10)), average: Math.round((mean(all) ?? 0) * 10) / 10 };
}

export type ProgramRow = ExerciseRangeProgram & { sessions: number };
/** 프로그램 — 기간과 겹친 것, 하는 중 먼저. 기간 안 그 프로그램 운동 수 */
export function programsOf(range: ExerciseRange | null, items: readonly RecordItem[], span: Span): ProgramRow[] {
  const list = range?.programs ?? [];
  const done = workouts(items).filter((r) => inSpan(r.date, span) && r.programId);
  const rank = (s: ExerciseRangeProgram['status']) => (s === 'active' ? 0 : s === 'done' ? 1 : 2);
  return list
    .map((p) => ({ ...p, sessions: done.filter((r) => r.programId === p.id).length }))
    .filter((p) => p.status === 'active' || p.sessions > 0 || p.status === 'done')
    .sort((a, b) => rank(a.status) - rank(b.status) || b.startedAt.localeCompare(a.startedAt));
}

/* ---------- 암케어 분석 ---------- */
export const TIER_TEXT: Record<'strength' | 'light' | 'recovery', string> = { strength: '강화', light: '보통', recovery: '회복' };
export type PitchDayCare = { pitched: number; both: number; days: { date: string; done: boolean }[] };
/** 투구일 암케어 — 던진 날마다 같은 날 암케어를 했는가(기록에 시각이 없어 '던진 뒤'는 모른다) */
export function pitchDayCare(items: readonly RecordItem[], span: Span): PitchDayCare | null {
  const pitched = [...uniqDays(thrown(items).filter((r) => inSpan(r.date, span)))].sort();
  if (!pitched.length) return null;
  const care = uniqDays(armcares(items));
  const days = pitched.map((date) => ({ date, done: care.has(date) }));
  return { pitched: pitched.length, both: days.filter((d) => d.done).length, days: days.slice(-30) };
}

export type CalendarCell = { date: string; state: 'strength' | 'light' | 'recovery' | 'done' | 'none' | 'future'; pitched: boolean; today: boolean };
/** 수행 달력 — 최근 12주 × 일~토. 단계를 모르는 날은 'done'(단계 기록 전 · 내 루틴) */
export function careCalendar(items: readonly RecordItem[], today: string): { from: string; cells: CalendarCell[] }[] | null {
  const care = new Map(armcares(items).map((r) => [r.date, r]));
  const pitched = uniqDays(thrown(items));
  const current = sundayOf(today);
  const first = addDays(current, -77);
  if ([...care.keys()].filter((d) => d >= first && d <= today).length < 4) return null;
  return Array.from({ length: 12 }, (_, w) => {
    const from = addDays(first, 7 * w);
    return {
      from,
      cells: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(from, i);
        const row = care.get(date);
        const state: CalendarCell['state'] = date > today ? 'future' : row ? (row.tier ?? 'done') : 'none';
        return { date, state, pitched: pitched.has(date), today: date === today };
      }),
    };
  });
}

export const AREA_GROUPS: { label: string; areas: { key: string; label: string }[] }[] = [
  { label: '어깨', areas: [{ key: 'shoulder-front', label: '앞쪽' }, { key: 'shoulder-back', label: '뒤쪽' }, { key: 'shoulder-top', label: '위쪽' }] },
  { label: '견갑', areas: [{ key: 'scapula', label: '견갑' }] },
  { label: '팔꿈치', areas: [{ key: 'elbow-inner', label: '안쪽' }, { key: 'elbow-outer', label: '바깥쪽' }, { key: 'elbow-front', label: '앞쪽' }, { key: 'elbow-back', label: '뒤쪽' }] },
];
/** 부위별 — 그 부위를 다룬 날 수. 옛 서버(부위 칸 없음)면 null */
export function areaDays(items: readonly RecordItem[], span: Span): Record<string, number> | null {
  const rows = armcares(items).filter((r) => inSpan(r.date, span));
  if (!rows.length || rows.every((r) => r.areas == null)) return null;
  const out: Record<string, number> = {};
  for (const g of AREA_GROUPS) for (const a of g.areas) out[a.key] = 0;
  for (const r of rows) for (const a of new Set(r.areas ?? [])) if (a in out) out[a]++;
  return out;
}

/** 많이 한 운동 — 한 날 수(같은 날 두 번은 한 번) */
export function careRanking(items: readonly RecordItem[], span: Span, limit = 5): [string, number][] {
  const m = new Map<string, number>();
  for (const r of armcares(items).filter((r) => inSpan(r.date, span))) for (const n of new Set(r.exerciseNames ?? [])) m.set(n, (m.get(n) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, limit);
}

/** 이 묶음의 기록이 기간 안에 하나라도 있는가 — 없으면 빈 화면 */
export function hasAny(segment: Segment, items: readonly RecordItem[], span: Span): boolean {
  const rows = segment === 'pitch' ? thrown(items) : segment === 'workout' ? workouts(items) : armcares(items);
  return rows.some((r) => inSpan(r.date, span));
}
