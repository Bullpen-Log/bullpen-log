/**
 * 기록 › 통계(시안 22, 2026-12-19 김민 확정) — 숫자 계산만(그리기 없음). 화면 · 읽어 주는 글 · 시험이 같은 값을 쓴다.
 *
 * 규칙:
 * - 묶음마다 답하는 물음이 다르다 — 투구: 공이 좋아지나 · 무리하나, 운동: 더 강해지나, 암케어: 던진 날 챙겼나 · 빠진 부위는.
 * - 비교는 같은 길이의 바로 앞 기간. 받는 창(400일)을 넘으면(1년) 하지 않는다.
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

/* ---------- 칸(주 · 달) ---------- */
export type Bucket = { from: string; to: string; partial: boolean };
export type Grid = { unit: 'week' | 'month'; buckets: Bucket[]; title: string; label: string };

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
    return { unit: 'month', buckets, title: preset.title, label: preset.label };
  }
  const weeks = period === '4w' ? 4 : period === '6m' ? 26 : 12;
  const current = sundayOf(today);
  const buckets: Bucket[] = [];
  for (let i = weeks; i >= 0; i--) {
    const from = addDays(current, -7 * i);
    const end = addDays(from, 6);
    buckets.push({ from, to: end > today ? today : end, partial: end >= today });
  }
  return { unit: 'week', buckets, title: preset.title, label: preset.label };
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
    return { unit: 'week', buckets, title: label, label: '직접' };
  }
  for (let s = monthStart(from); s <= to; s = addMonths(s, 1)) {
    const end = monthEnd(s);
    buckets.push({ from: s < from ? from : s, to: end > to ? to : end, partial: s < from || end > to || end >= today });
  }
  return { unit: 'month', buckets, title: label, label: '직접' };
}

export const analysisSpan = (grid: Grid): Span => ({ from: grid.buckets[0].from, to: grid.buckets[grid.buckets.length - 1].to });
const inSpan = (date: string, s: Span) => date >= s.from && date <= s.to;
/** lib/records/day-records.ts RECORDS_MAX_DAYS 와 같다(그 파일은 서버 전용이라 값만 옮겼다) */
const PRIOR_MAX_DAYS = 400;
/** 같은 길이의 바로 앞 기간 — 받는 창 안일 때만(1년은 견주지 않는다) */
export function priorSpan(span: Span, today: string): Span | null {
  const from = addDays(span.from, -(dayDiff(span.from, span.to) + 1));
  return dayDiff(from, today) <= PRIOR_MAX_DAYS ? { from, to: addDays(span.from, -1) } : null;
}
/** 받을 기간 — 견줄 앞 기간까지 */
export function loadSpan(grid: Grid, today: string): Span {
  const span = analysisSpan(grid);
  return { from: priorSpan(span, today)?.from ?? span.from, to: span.to };
}
/* ---------- 기록 고르기 ---------- */
type Pitch = Extract<RecordItem, { kind: 'pitch' }>;
type Training = Extract<RecordItem, { kind: 'training' }>;
type Armcare = Extract<RecordItem, { kind: 'armcare' }>;
/** 던진 기록 — 쉰 날 · 측정만 한 공(던진 수가 아님)은 뺀다 */
export const thrown = (items: readonly RecordItem[]) => items.filter((r): r is Pitch => r.kind === 'pitch' && !r.rested && !r.measurement && r.pitches > 0);
/** 운동한 기록 — 메모만 · 하는 중은 빼고, 세트 · 체크가 있는 날만 */
export const workouts = (items: readonly RecordItem[]) =>
  items.filter((r): r is Training => r.kind === 'training' && !r.active && r.status !== 'note' && ((r.setCount ?? 0) > 0 || r.count > 0));
export const armcares = (items: readonly RecordItem[]) => items.filter((r): r is Armcare => r.kind === 'armcare' && r.count > 0);
const uniqDays = (rows: readonly { date: string }[]) => new Set(rows.map((r) => r.date));
const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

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
    good: count((n) => n.good).slice(0, 3),
    bad: count((n) => n.bad).slice(0, 3),
  };
}

export const EFFORT_BANDS = [
  { key: 'high', label: '90% 이상', test: (e: number) => e >= 90 },
  { key: 'mid', label: '70–89%', test: (e: number) => e >= 70 && e < 90 },
  { key: 'low', label: '70% 미만', test: (e: number) => e < 70 },
] as const;
type Band = (typeof EFFORT_BANDS)[number]['key'];
const bandOf = (e: number): Band => EFFORT_BANDS.find((b) => b.test(e))!.key;

/** 그날 가장 빠른 공(입력 · 측정 모두)과 그 기록의 종류 */
function dailyBest(items: readonly RecordItem[], span: Span) {
  const m = new Map<string, { kmh: number; type: string }>();
  for (const r of items) {
    if (r.kind !== 'pitch' || r.rested || r.maxKmh == null || !inSpan(r.date, span)) continue;
    if (r.maxKmh > (m.get(r.date)?.kmh ?? 0)) m.set(r.date, { kmh: r.maxKmh, type: r.title });
  }
  return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([date, v]) => ({ date, ...v }));
}
export type VelocityStats = {
  series: { date: string; kmh: number; type: string }[];
  best: { date: string; kmh: number; type: string };
  /** 그날 최고 구속의 평균(km/h) */
  average: number;
  /** 앞 기간의 같은 평균 — 앞 기간이 없거나 구속 기록이 없으면 null */
  prior: number | null;
};
/** 최고 구속 — 날마다 가장 빠른 공. 최고 · 평균 · 앞 기간 평균 */
export function velocityStats(items: readonly RecordItem[], span: Span, prior: Span | null): VelocityStats | null {
  const series = dailyBest(items, span);
  if (!series.length) return null;
  const best = series.reduce((a, d) => (d.kmh > a.kmh ? d : a));
  const before = prior ? dailyBest(items, prior) : [];
  return { series, best, average: mean(series.map((d) => d.kmh)) as number, prior: mean(before.map((d) => d.kmh)) };
}

/** 세게 던진 날 — 체감 강도 90% 이상인 기록이 있는 날 */
function hardDates(items: readonly RecordItem[], span: Span): Set<string> {
  return uniqDays(thrown(items).filter((r) => inSpan(r.date, span) && r.effortPct != null && r.effortPct >= 90));
}
export type PitchLoad = {
  /** 칸마다 부하(투구수 × 체감 강도 ÷ 100)를 강도 구간으로 — 강도를 모르는 기록은 뺀다 */
  weeks: ({ partial: boolean } & Record<Band, number>)[];
  /** 투구수로 무게를 둔 평균 체감 강도(%) */
  effort: number | null;
  hardDays: number;
  /** 던진 날 사이 평균 쉰 날 — 던진 날 2일부터 */
  rest: number | null;
  /** 구간마다 던진 공 수 */
  pitches: Record<Band | 'unknown', number>;
};
/** 투구 부하 — 같은 공 수라도 세게 던진 공이 더 무겁다 */
export function pitchLoad(items: readonly RecordItem[], grid: Grid): PitchLoad | null {
  const span = analysisSpan(grid);
  const rows = thrown(items).filter((r) => inSpan(r.date, span));
  if (!rows.length) return null;
  const pitches = { high: 0, mid: 0, low: 0, unknown: 0 };
  let weighted = 0, known = 0;
  for (const r of rows) {
    if (r.effortPct == null) { pitches.unknown += r.pitches; continue; }
    pitches[bandOf(r.effortPct)] += r.pitches;
    weighted += r.pitches * r.effortPct;
    known += r.pitches;
  }
  const weeks = grid.buckets.map((b) => {
    const w = { partial: b.partial, high: 0, mid: 0, low: 0 };
    for (const r of rows) if (r.effortPct != null && inSpan(r.date, b)) w[bandOf(r.effortPct)] += (r.pitches * r.effortPct) / 100;
    return w;
  });
  const days = [...uniqDays(rows)].sort();
  const gaps = days.slice(1).map((d, i) => dayDiff(days[i], d) - 1);
  return {
    weeks, pitches,
    effort: known ? Math.round(weighted / known) : null,
    hardDays: hardDates(items, span).size,
    rest: gaps.length ? Math.round((mean(gaps) as number) * 10) / 10 : null,
  };
}

/* ---------- 운동 분석 ---------- */
/** 운동 요약 — 운동한 날 · 세트 · 평균 체감 강도 */
export function workoutSummary(items: readonly RecordItem[], span: Span): { days: number; sets: number; effort: number | null } | null {
  const rows = workouts(items).filter((r) => inSpan(r.date, span));
  if (!rows.length) return null;
  const effort = mean(rows.map((r) => r.intensity).filter((v): v is number => v != null));
  return { days: uniqDays(rows).size, sets: rows.reduce((a, r) => a + (r.setCount ?? 0), 0), effort: effort == null ? null : Math.round(effort * 10) / 10 };
}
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
export const TIERS = ['strength', 'light', 'recovery'] as const;
export const TIER_TEXT: Record<(typeof TIERS)[number], string> = { strength: '강화', light: '보통', recovery: '회복' };
export type PitchDayCare = {
  pitched: number; both: number; days: { date: string; done: boolean }[];
  /** 던지고 암케어를 빠뜨린 날(옛날부터) */
  missed: string[];
  /** 세게 던진 날(체감 강도 90% 이상) 가운데 챙긴 날 — 세게 던진 날이 없으면 null */
  hard: { days: number; done: number } | null;
};
/** 던진 날 암케어 — 던진 날마다 같은 날 암케어를 했는가(기록에 시각이 없어 '던진 뒤'는 모른다) */
export function pitchDayCare(items: readonly RecordItem[], span: Span): PitchDayCare | null {
  const pitched = [...uniqDays(thrown(items).filter((r) => inSpan(r.date, span)))].sort();
  if (!pitched.length) return null;
  const care = uniqDays(armcares(items));
  const days = pitched.map((date) => ({ date, done: care.has(date) }));
  const hard = [...hardDates(items, span)];
  return {
    pitched: pitched.length, both: days.filter((d) => d.done).length, days: days.slice(-30),
    missed: days.filter((d) => !d.done).map((d) => d.date),
    hard: hard.length ? { days: hard.length, done: hard.filter((d) => care.has(d)).length } : null,
  };
}

export type TierRow = { tier: (typeof TIERS)[number]; pitched: number; rest: number };
/** 루틴 단계 — 단계마다 던진 날 · 쉰 날에 한 날 수. 단계를 아는 날이 없으면 null(단계 기록 전 · 내 루틴) */
export function tierSplit(items: readonly RecordItem[], span: Span): TierRow[] | null {
  const rows = armcares(items).filter((r) => inSpan(r.date, span) && r.tier);
  if (!rows.length) return null;
  const pitched = uniqDays(thrown(items));
  return TIERS.map((tier) => {
    const mine = rows.filter((r) => r.tier === tier);
    const p = mine.filter((r) => pitched.has(r.date)).length;
    return { tier, pitched: p, rest: mine.length - p };
  });
}

export const AREA_GROUPS: { label: string; areas: { key: string; label: string; full: string }[] }[] = [
  { label: '어깨', areas: [
    { key: 'shoulder-front', label: '앞쪽', full: '어깨 앞쪽' }, { key: 'shoulder-back', label: '뒤쪽', full: '어깨 뒤쪽' },
    { key: 'shoulder-top', label: '위쪽', full: '어깨 위쪽' }, { key: 'scapula', label: '견갑', full: '견갑' },
  ] },
  { label: '팔꿈치', areas: [
    { key: 'elbow-inner', label: '안쪽', full: '팔꿈치 안쪽' }, { key: 'elbow-outer', label: '바깥쪽', full: '팔꿈치 바깥쪽' },
    { key: 'elbow-front', label: '앞쪽', full: '팔꿈치 앞쪽' }, { key: 'elbow-back', label: '뒤쪽', full: '팔꿈치 뒤쪽' },
  ] },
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
export type AreaStats = {
  covered: number;
  max: number;
  /** 어깨 · 팔꿈치 — 많이 한 차례. low = 가장 적게 한 부위 */
  columns: { label: string; rows: { key: string; label: string; days: number; low: boolean }[] }[];
  /** 가장 오래 안 한 부위 — 받은 기록 안에서 한 적이 없으면 daysAgo 가 null */
  stale: { label: string; daysAgo: number | null };
};
export function areaStats(items: readonly RecordItem[], span: Span, today: string): AreaStats | null {
  const days = areaDays(items, span);
  if (!days) return null;
  const all = Object.values(days);
  const max = Math.max(...all), min = Math.min(...all);
  /* 가장 적은 부위만 짚는다 — 다 같거나 넷 넘게 같으면 짚을 것이 없다 */
  const flag = min < max && all.filter((v) => v === min).length <= 3;
  const last = new Map<string, string>();
  for (const r of armcares(items)) if (r.date <= span.to) for (const a of r.areas ?? []) if ((last.get(a) ?? '') < r.date) last.set(a, r.date);
  const stale = AREA_GROUPS.flatMap((g) => g.areas).reduce((a, b) => ((last.get(b.key) ?? '') < (last.get(a.key) ?? '') ? b : a));
  const at = last.get(stale.key);
  return {
    covered: all.filter((v) => v > 0).length, max,
    columns: AREA_GROUPS.map((g) => ({
      label: g.label,
      rows: g.areas.map((a) => ({ key: a.key, label: a.label, days: days[a.key], low: flag && days[a.key] === min })).sort((a, b) => b.days - a.days),
    })),
    stale: { label: stale.full, daysAgo: at ? dayDiff(at, today) : null },
  };
}

/** 이 묶음의 기록이 기간 안에 하나라도 있는가 — 없으면 빈 화면 */
export function hasAny(segment: Segment, items: readonly RecordItem[], span: Span): boolean {
  const rows = segment === 'pitch' ? thrown(items) : segment === 'workout' ? workouts(items) : armcares(items);
  return rows.some((r) => inSpan(r.date, span));
}
