import { matchesSearch } from '@/lib/korean';
import { PAST_CHECK_MAX, pastCheckDate, type PastCatalogExercise, type PastExercise, type PastWorkout } from '@/lib/workout/past-checks';
import type { RecordFilter } from './model';

/**
 * 기록 탭 '기록하기'(RECORDS-HOME-QUICK-ENTRY-STATS) — 고른 날의 기록 남기기 길을 정하는 순수 규칙. 화면(tab.tsx · past-workout-sheet.tsx)과 시험이 같이 쓴다.
 * - 투구: 오늘까지, 투구 첫 설정 뒤, 투구 기록을 열 수 있을 때 — 기존 날짜별 투구 입력(/pitch/<날짜>?fromRecords=1)을 그대로 연다.
 * - 운동: 오늘이면 기존 트레이닝 진행 화면, 어제 ~ 7일 전이면 지난 운동 체크 시트(서버와 같은 날짜 창, lib/workout/past-checks.ts).
 * 투구 가능 여부는 운동 창과 따로 본다.
 */
export type RecordChoice = 'pitch' | 'workout';
export type WorkoutRoute = 'live' | 'past';

export function workoutRouteOf(day: string, today: string): WorkoutRoute | null {
  if (day === today) return 'live';
  return pastCheckDate(day, today) ? 'past' : null;
}

/** 그날 보일 고르기 — 찾는 중 · 그날을 아직 받는 중이면 없음(기존 가드 그대로). 하나뿐이면 화면이 바로 연다 */
export function recordChoicesOf(s: {
  day: string;
  today: string;
  searching: boolean;
  loading: boolean;
  /** 투구 첫 설정 뒤 · 투구 입력을 열 수 있음 */
  pitchOk: boolean;
  /** 오늘 운동 화면을 열 수 있음 */
  liveOk: boolean;
  /** 지난 운동 기록(트레이닝)을 열 수 있음 */
  pastOk: boolean;
}): RecordChoice[] {
  if (s.searching || s.loading) return [];
  const out: RecordChoice[] = [];
  if (s.day <= s.today && s.pitchOk) out.push('pitch');
  const route = workoutRouteOf(s.day, s.today);
  if ((route === 'live' && s.liveOk) || (route === 'past' && s.pastOk)) out.push('workout');
  return out;
}

/**
 * 지난 운동을 저장한 뒤의 캘린더 묶음 — 고른 묶음이 운동 줄을 가리면 운동 묶음으로(그날 묶음 줄에 운동 칩이 있을 때), 줄이 숨는 날이면 전체.
 * present 는 저장 뒤 그날 묶음(운동 포함).
 */
export function filterAfterWorkoutSave(filter: RecordFilter, present: readonly Exclude<RecordFilter, 'all'>[]): RecordFilter {
  if (filter === 'all' || filter === 'training') return filter;
  return present.includes('training') && present.length >= 2 ? 'training' : 'all';
}

/** 투구 입력을 열 때 넘기는 묶음 — 돌아와 방금 남긴 투구가 가려지지 않게(전체 · 투구는 그대로, 나머지는 투구) */
export const pitchEntryCategory = (dayFilter: RecordFilter): RecordFilter => (dayFilter === 'all' || dayFilter === 'pitch' ? dayFilter : 'pitch');

/* ---------------- 지난 운동 시트 ---------------- */

/** 이미 기록된 운동은 고를 수 없다(읽기만) — 나머지는 누를 때마다 넣고 뺀다. 고른 차례를 지키고, 서버가 한 번에 받는 수(30)를 넘기지 않는다 */
export function toggleChoice(selected: ReadonlySet<string>, id: string, recorded: ReadonlySet<string> = RECORDED_NONE): Set<string> {
  const next = new Set(selected);
  if (recorded.has(id)) return next;
  if (next.has(id)) next.delete(id);
  else if (next.size < PAST_CHECK_MAX) next.add(id);
  return next;
}

/**
 * 다시 받은 목록에 맞춘 고른 것 — 이제 일정 · 목록에 없거나(숨김 등) 서버가 돌려준 번호(rejected), 그새 기록된 운동은 뺀다.
 * 보이지 않는 번호가 남아 저장할 때마다 같은 거절을 받는 일이 없게 한다.
 */
export function pruneSelection(past: PastWorkout, selected: ReadonlySet<string>, rejected: readonly string[]): Set<string> {
  const recorded = new Set(past.recorded.map((e) => e.id));
  const selectable = new Set([...past.plan, ...past.catalog].map((e) => e.id));
  const gone = new Set(rejected);
  return new Set([...selected].filter((id) => selectable.has(id) && !recorded.has(id) && !gone.has(id)));
}
const RECORDED_NONE: ReadonlySet<string> = new Set();

export const saveLabel = (count: number) => (count > 0 ? `저장 (${count})` : '저장');

/**
 * 시트 줄 — 기록됨(체크 · 읽기만) → 그날 일정(먼저 고를 칸) → 찾기로 고른 것(찾는 말을 바꿔도 보인다) → 찾기 결과.
 * 일정이 있고 찾는 말이 없으면 목록은 찾기 뒤에 둔다. 일정이 없으면 찾는 말 없이도 목록을 차례로 보인다(limit 개씩).
 * 찾기 결과는 기록됨 · 일정 · 고른 것을 빼고 번호로 한 번만.
 */
export function pastRows(past: PastWorkout, selected: ReadonlySet<string>, query: string, limit: number) {
  const recordedIds = new Set(past.recorded.map((e) => e.id));
  const planIds = new Set(past.plan.map((e) => e.id));
  const byId = new Map<string, PastCatalogExercise>();
  for (const e of past.catalog) if (!byId.has(e.id)) byId.set(e.id, e);
  const picked: PastExercise[] = [...selected]
    .filter((id) => !recordedIds.has(id) && !planIds.has(id))
    .map((id) => byId.get(id))
    .filter((e): e is PastCatalogExercise => !!e);
  const pickedIds = new Set(picked.map((e) => e.id));
  const q = query.trim();
  const pool = q || past.plan.length === 0
    ? [...byId.values()].filter((e) => !recordedIds.has(e.id) && !planIds.has(e.id) && !pickedIds.has(e.id) && matchesSearch(e.title, q))
    : [];
  return {
    recorded: past.recorded,
    plan: past.plan,
    picked,
    results: pool.slice(0, limit),
    more: pool.length > limit,
    /* '없어요'는 보이는 어느 줄(기록됨 · 일정 · 고른 것 · 목록)에도 맞지 않을 때만 */
    noMatch: q.length > 0 && pool.length === 0
      && ![...past.recorded, ...past.plan, ...picked].some((e) => matchesSearch(e.title, q)),
  };
}

/** 고른 번호의 이름(일정 · 목록에서) — 저장 뒤 기록 탭에 바로 보일 줄의 이름 */
export function titlesOf(past: PastWorkout, ids: readonly string[]): string[] {
  const names = new Map<string, string>();
  for (const e of [...past.recorded, ...past.plan, ...past.catalog]) if (!names.has(e.id)) names.set(e.id, e.title);
  return ids.map((id) => names.get(id)).filter((t): t is string => !!t);
}
