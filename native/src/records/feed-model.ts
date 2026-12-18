import type { RecordItem } from '@/lib/records/day-records';
import { sleepQualityWord } from '@/lib/checkin';
import { formatAmount, formatSeconds } from '@/lib/exercise-meta';
import { formatSpeed, formatWeight, type SpeedUnit, type WeightUnit } from '@/lib/units';
import type { RecordExercise } from '@/lib/workout/record-model';
import { ARMCARE_AREAS } from '@/lib/armcare/anatomy';
import { TIER_TEXT } from '~/records/dash/model';
import type { RecordsCategory } from './intent';
import { byTimeDesc, titleOf } from '~/records/model';

/**
 * 기록 탭 목록(2026-12-18 김민 확정 시안 6 · 7) — 하루가 카드 한 장, 최신 날이 위. 날짜는 카드 머리에 한 번만,
 * 컨디션은 줄이 아니라 머리 오른쪽에. 순수 규칙만 — 화면(feed.tsx · tab.tsx)과 자체 시험(scripts/native-records-feed-selftest.mts)이 같이 쓴다.
 */
export type FeedFilter = 'all' | 'pitch' | 'workout' | 'armcare';
export type FeedKind = Exclude<FeedFilter, 'all'>;
export const FEED_FILTERS: readonly { value: FeedFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'pitch', label: '투구' },
  { value: 'workout', label: '운동' },
  { value: 'armcare', label: '암케어' },
];

type Checkin = Extract<RecordItem, { kind: 'checkin' }>;
export type FeedRecord = Exclude<RecordItem, Checkin>;

/** 통계 묶음과 같은 나눔 — 투구 레슨(드릴)은 투구에 든다. 체크인은 묶음이 없다(카드 머리) */
export const feedKindOf = (r: RecordItem): FeedKind | null =>
  r.kind === 'pitch' || r.kind === 'drill' ? 'pitch' : r.kind === 'training' ? 'workout' : r.kind === 'armcare' ? 'armcare' : null;

export type FeedDay = { date: string; rows: FeedRecord[]; checkin: Checkin | null };

/**
 * 날짜 카드 — 고른 묶음의 줄이 있는 날만(전체면 체크인만 있는 날도). upto 뒤의 날은 뺀다(고른 달의 끝).
 * keep 의 날(오늘 · 달력에서 고른 날)은 기록이 없어도 카드가 선다.
 */
export function feedDays(items: readonly RecordItem[], filter: FeedFilter, o: { upto?: string; keep?: readonly string[] } = {}): FeedDay[] {
  const days = new Map<string, FeedDay>();
  const at = (date: string) => {
    let d = days.get(date);
    if (!d) days.set(date, (d = { date, rows: [], checkin: null }));
    return d;
  };
  for (const r of [...items].sort(byTimeDesc)) {
    if (o.upto && r.date > o.upto) continue;
    if (r.kind === 'checkin') {
      const d = at(r.date);
      d.checkin ??= r;
    } else if (filter === 'all' || feedKindOf(r) === filter) at(r.date).rows.push(r);
  }
  const keep = new Set((o.keep ?? []).filter((d) => !o.upto || d <= o.upto));
  for (const d of keep) at(d);
  return [...days.values()]
    .filter((d) => d.rows.length > 0 || keep.has(d.date) || (filter === 'all' && d.checkin != null))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** 달력 점 — 그날 한 묶음. 쉰 날(투구 0)은 투구 점이 없다 */
export type DayMarks = { pitch: boolean; workout: boolean; armcare: boolean };
export function dayMarks(items: readonly RecordItem[]): Map<string, DayMarks> {
  const out = new Map<string, DayMarks>();
  for (const r of items) {
    const kind = r.kind === 'pitch' && r.rested ? null : feedKindOf(r);
    if (!kind) continue;
    const m = out.get(r.date) ?? { pitch: false, workout: false, armcare: false };
    m[kind] = true;
    out.set(r.date, m);
  }
  return out;
}

export type RowIcon = 'pitch' | 'workout' | 'armcare' | 'drill' | 'rest';
export type RowView = { icon: RowIcon; title: string; sub: string | null; value: { n: string; unit: string } | null };

const join = (parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(' · ') || null;

/** 한 줄 = 그림 · 이름 · 보조 한 줄 · 핵심 숫자 하나(단위는 한 글자). 모르는 값은 비운다(0 으로 채우지 않는다) */
export function rowView(r: FeedRecord, speed: SpeedUnit | null): RowView {
  if (r.kind === 'pitch') {
    if (r.rested) return { icon: 'rest', title: '휴식', sub: null, value: null };
    const max = speed ? formatSpeed(r.maxKmh, speed) : null;
    return {
      icon: 'pitch', title: r.title,
      sub: join([max && `최고 ${max}`, r.effortPct != null && `체감 ${r.effortPct}%`]),
      value: r.pitches > 0 ? { n: String(r.pitches), unit: '구' } : null,
    };
  }
  if (r.kind === 'training') {
    const title = titleOf(r);
    if (title !== r.title) return { icon: 'workout', title, sub: null, value: null };
    return {
      icon: 'workout', title,
      sub: join([r.active && '진행 중', r.setCount ? `${r.setCount}세트` : null, r.count > 0 && `${r.count}종목`]) ?? r.programLabel ?? null,
      value: r.minutes != null && r.minutes > 0 ? { n: String(r.minutes), unit: '분' } : null,
    };
  }
  const value = r.count > 0 ? { n: String(r.count), unit: '개' } : null;
  if (r.kind === 'armcare') {
    return { icon: 'armcare', title: '암케어', sub: join([r.tier && `${TIER_TEXT[r.tier]} 루틴`, r.areas?.length ? `부위 ${r.areas.length}곳` : null]), value };
  }
  const names = r.exerciseNames ?? [];
  return { icon: 'drill', title: '투구 레슨', sub: names.length ? `${names[0]}${names.length > 1 ? ` 외 ${names.length - 1}개` : ''}` : null, value };
}

export const rowLabel = (v: RowView) => [v.title, v.sub, v.value ? `${v.value.n}${v.value.unit}` : null].filter(Boolean).join(', ');

/** 펼쳤을 때만 보이는 것 — 접힌 줄에 이미 있는 숫자(구속 · 체감 · 세트 수)는 다시 싣지 않는다 */
export type Extra = { facts: { label: string; value: string }[]; note: string | null };
export function extraOf(r: RecordItem): Extra {
  const facts: Extra['facts'] = [];
  if (r.kind === 'pitch') {
    if (r.videos > 0) facts.push({ label: '영상', value: `${r.videos}개` });
    return { facts, note: r.memo };
  }
  if (r.kind === 'training') {
    if (r.programLabel && rowView(r, null).sub !== r.programLabel) facts.push({ label: '프로그램', value: r.programLabel });
    if (r.intensity != null) facts.push({ label: '강도', value: `${r.intensity}/10` });
    if (r.status === 'partial') facts.push({ label: '상태', value: '자동 종료' });
    return { facts, note: r.note ?? null };
  }
  if (r.kind === 'checkin') {
    const sleep = sleepQualityWord(r.sleepQuality);
    if (sleep) facts.push({ label: '수면', value: sleep });
    return { facts, note: r.note };
  }
  return { facts, note: null };
}

/** 운동 표의 세트 · 양 칸 — 무게를 남긴 운동은 최고 무게, 아니면 횟수(버티기는 시간). 세트 없이 요약만 남은 옛 기록은 요약 */
export function exerciseCols(e: RecordExercise, unit: WeightUnit): { sets: string; amount: string } {
  const sets = e.sets ?? [];
  const max = sets.reduce<number | null>((m, s) => (s.weightKg != null && s.weightKg > 0 ? Math.max(m ?? 0, s.weightKg) : m), null);
  if (max != null) return { sets: String(sets.length), amount: formatWeight(max, unit) ?? '' };
  const amounts = sets.map((s) => s.holdSeconds ?? s.reps).filter((n): n is number => n != null);
  if (amounts.length) {
    const [lo, hi] = [Math.min(...amounts), Math.max(...amounts)];
    const timed = sets.some((s) => s.holdSeconds != null);
    const one = (n: number) => (timed ? formatSeconds(n) : String(n));
    return { sets: String(sets.length), amount: `${one(lo)}${lo !== hi ? `–${one(hi)}` : ''}${timed ? '' : '회'}` };
  }
  return { sets: sets.length ? String(sets.length) : '', amount: sets.length ? '' : formatAmount(e, unit) ?? '' };
}
/** 표의 셋째 칸 이름 — 무게를 남긴 운동이 하나라도 있으면 '최고' */
export const amountHead = (list: readonly RecordExercise[]) =>
  list.some((e) => e.sets?.some((s) => s.weightKg != null && s.weightKg > 0)) ? '최고' : '횟수';

/**
 * 다른 화면에서 온 부탁 · 저장 뒤 돌아오기 — 고른 묶음이 가리킨 기록(또는 그 묶음)을 가리면 '전체'로. 보이면 그대로 둔다.
 * 묶음 '트레이닝'은 운동 · 암케어 · 레슨을 다 품어서, 어느 기록인지 모르면 전체로 푼다.
 */
export function feedFilterAfterIntent(current: FeedFilter, category: RecordsCategory, record: RecordItem | null): FeedFilter {
  if (current === 'all' || (category === 'all' && !record)) return current;
  const need = record ? feedKindOf(record) : category === 'pitch' ? 'pitch' : null;
  return need === current ? current : 'all';
}

/* ---------------- 달 · 날짜 글 ---------------- */

export function monthLast(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}
/** '12월' — 올해가 아니면 '2025년 12월' */
export const monthLabel = (month: string, today: string) =>
  `${month.slice(0, 4) === today.slice(0, 4) ? '' : `${month.slice(0, 4)}년 `}${Number(month.slice(5, 7))}월`;
const WEEKDAY = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
/** '18일' · '금요일' — 달은 위(달 줄 · 달 가름)에 한 번만 */
export const dayHead = (date: string) => ({
  day: `${Number(date.slice(8, 10))}일`,
  weekday: WEEKDAY[new Date(`${date}T12:00:00.000Z`).getUTCDay()],
});

/* ---------------- 캘린더 메인(2026-12-19 김민 확정 시안 8 · 9 · 14) ---------------- */

/** 달력에서 고른 날 하루 — 그날 줄(최신이 위)과 체크인 */
export function dayOf(items: readonly RecordItem[], date: string, filter: FeedFilter): FeedDay {
  return feedDays(items.filter((r) => r.date === date), filter, { keep: [date] })[0];
}

/** 타일 아래 게이지 — 체감 강도는 이어진 막대, 강도(10칸) · 부위(8칸)는 칸 막대 */
export type Meter = { label: string; text: string; fill: number; steps?: number };
export type TileView = { icon: RowIcon; title: string; hero: { n: string; unit: string } | null; sub: string | null; lines: string[]; meter: Meter | null };

const AREA_COUNT = ARMCARE_AREAS.length;

/** 그날 타일 하나 = 그림 · 이름 · 큰 숫자 하나 · 한 줄 · 게이지 하나. 없는 값은 비운다 */
export function tileView(r: FeedRecord, speed: SpeedUnit | null): TileView {
  const row = rowView(r, speed);
  const base = { icon: row.icon, title: row.title, hero: row.value, lines: [] as string[] };
  if (r.kind === 'pitch') {
    const max = !r.rested && speed ? formatSpeed(r.maxKmh, speed) : null;
    const effort = r.rested ? null : r.effortPct ?? null;
    return { ...base, sub: max ? `최고 ${max}` : null, meter: effort != null ? { label: '체감 강도', text: `${effort}%`, fill: Math.max(0, Math.min(1, effort / 100)) } : null };
  }
  if (r.kind === 'training') {
    const plain = titleOf(r) === r.title;
    return {
      ...base,
      sub: plain ? join([r.setCount ? `${r.setCount}세트` : null, r.count > 0 && `${r.count}종목`]) : null,
      meter: plain && r.intensity != null ? { label: '강도', text: `${r.intensity}/10`, fill: r.intensity / 10, steps: 10 } : null,
    };
  }
  if (r.kind === 'armcare') {
    const areas = r.areas?.length ?? 0;
    return { ...base, sub: r.tier ? `${TIER_TEXT[r.tier]} 루틴` : null, meter: areas > 0 ? { label: '부위', text: `${areas}/${AREA_COUNT}`, fill: areas / AREA_COUNT, steps: AREA_COUNT } : null };
  }
  return { ...base, sub: null, lines: (r.exerciseNames ?? []).slice(0, 3), meter: null };
}
export const tileLabel = (v: TileView) =>
  [v.title, v.hero ? `${v.hero.n}${v.hero.unit}` : null, v.sub, ...v.lines, v.meter ? `${v.meter.label} ${v.meter.text}` : null].filter(Boolean).join(', ');

/** 상세 화면 맨 위 수치 — 이름표 위 · 값 아래, 최대 셋. sets 는 상세를 받은 뒤에 아는 세트 수(암케어 · 레슨) */
export type Stat = { label: string; value: string };
export function detailStats(r: FeedRecord, speed: SpeedUnit | null, sets: number | null = null): Stat[] {
  const out: (Stat | null | false)[] = [];
  if (r.kind === 'pitch') {
    if (r.rested) return [];
    const max = speed ? formatSpeed(r.maxKmh, speed) : null;
    out.push(r.pitches > 0 && { label: '투구수', value: `${r.pitches}구` }, max != null && { label: '최고 구속', value: max }, r.effortPct != null && { label: '체감 강도', value: `${r.effortPct}%` });
  } else if (r.kind === 'training') {
    const count = r.setCount ?? sets;
    out.push(
      r.minutes != null && r.minutes > 0 && { label: '시간', value: `${r.minutes}분` },
      count ? { label: '세트', value: `${count}세트` } : r.count > 0 && { label: '종목', value: `${r.count}개` },
      r.intensity != null && { label: '강도', value: `${r.intensity}/10` },
    );
  } else {
    out.push(
      r.kind === 'armcare' && r.tier != null && { label: '루틴', value: TIER_TEXT[r.tier] },
      r.count > 0 && { label: '동작', value: `${r.count}개` },
      sets != null && sets > 0 && { label: '세트', value: `${sets}세트` },
    );
  }
  return out.filter((x): x is Stat => !!x);
}

/** 세트 한 줄 — '90kg × 5' · '15회' · '30초' */
export function setLine(set: { weightKg: number | null; reps: number | null; holdSeconds: number | null }, unit: WeightUnit): string {
  const amount = set.holdSeconds != null ? formatSeconds(set.holdSeconds) : set.reps != null ? `${set.reps}회` : null;
  if (set.weightKg != null && set.weightKg > 0) return `${formatWeight(set.weightKg, unit)}${set.reps != null ? ` × ${set.reps}` : amount ? ` × ${amount}` : ''}`;
  return amount ?? '–';
}

/** '12월 18일 금요일' — 상세 화면 제목 */
export const detailTitle = (date: string) => `${Number(date.slice(5, 7))}월 ${dayHead(date).day} ${dayHead(date).weekday}`;

/** 달을 넘길 때 고를 날 — 같은 날짜(그 달에 없으면 말일), 오늘을 넘지 않는다 */
export function sameDayIn(month: string, from: string, today: string): string {
  const last = monthLast(month);
  const d = `${month}-${from.slice(8, 10)}`;
  const day = d > last ? last : d;
  return day > today ? today : day;
}
