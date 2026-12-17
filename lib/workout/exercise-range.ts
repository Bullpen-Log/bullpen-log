/**
 * SINKER-STATS-02 slice C — the read-only exercise range projection behind Records › 통계 › 운동별 기록.
 *
 * Pure: the server action (app/actions/app-training-parts.ts loadAppExerciseRange) reads the rows and the load gate
 * (lib/workout/load/gate.ts viewSetLoad) once, then this folds them into a compact range answer. The app never sees rawKg.
 * - A set counts once by its id. Only saved set rows are sets — completion-only checks stay checks (never ranked as sets).
 * - 암케어 is excluded here exactly as in the Records day projection (lib/records/day-records.ts) — it has its own chart.
 * - metricKg / key come from the gate: incomparable, unverified or mixed equipment stay null and are never converted into a weight.
 */
import type { SetLoadView } from '@/lib/workout/load/gate';

export const EXERCISE_RANGE_MAX_DAYS = 400;
/** A bounded answer — a year of ten sets a day stays far below this. Above it the answer says truncated (never silently complete). */
export const EXERCISE_RANGE_MAX_SETS = 6000;

export type ExerciseRangeExercise = {
  id: string;
  title: string;
  category: string;
  /** Dumbbell work records the load per hand (lib/program/next-weight.ts weightKindOf). */
  perHand: boolean;
  perSide: boolean;
  /** 유산소 records minutes in holdSeconds — shown as time, never as weight. */
  inMinutes: boolean;
  /**
   * Records › 부위별 세트 — the training-load muscle groups (lib/report/fatigue-groups.ts): first = primary, the rest assist. Empty when the
   * exercise is not classified (never guessed from the search tags). Missing on old servers.
   */
  groups?: string[];
  /**
   * 기록 › 통계 운동 구성 — 밀기 · 당기기 같은 큰 동작(lib/report/weekly-balance.ts balancePattern). 본운동 · 복합 보조만, 나머지는 null.
   * 옛 서버엔 없다.
   */
  pattern?: string | null;
};

/** 기간과 겹친 근력 프로그램 — 기록 › 통계 프로그램 줄. id 는 표지 그림 열쇠(ProgramDef.id) */
export type ExerciseRangeProgram = {
  rowId: string;
  id: string;
  name: string;
  status: 'active' | 'done' | 'stopped';
  startedAt: string;
  endedAt: string | null;
  /** 넘긴 일차(건너뛴 날 포함) / 전체 일차 — 진행 막대 */
  doneDays: number;
  totalDays: number;
};

export type ExerciseRangeSet = {
  id: string;
  date: string;
  exerciseId: string;
  setNo: number;
  reps: number | null;
  holdSeconds: number | null;
  /** Comparable load for maxima (gate metricKg). Null when unverified, incompatible, a band, mixed tools or bodyweight. */
  metricKg: number | null;
  /** The comparison key for metricKg — sets with different keys are never combined. */
  key: string | null;
  /** What the record shows (equipment setting or tool weight included). Display only. */
  displayKg: number | null;
  /** Named machine/setup the set used, when the player named one. */
  setup: string | null;
};

export type ExerciseRangeCheck = { date: string; exerciseId: string };

export type ExerciseRange = {
  from: string;
  to: string;
  exercises: ExerciseRangeExercise[];
  sets: ExerciseRangeSet[];
  /** Completed exercise logs on dates without any saved set for that exercise. */
  checks: ExerciseRangeCheck[];
  /** More set rows existed than EXERCISE_RANGE_MAX_SETS. */
  truncated: boolean;
  /** 기간과 겹친 근력 프로그램(시작 차례). 옛 서버엔 없다 */
  programs?: ExerciseRangeProgram[];
};

export const ARMCARE_CATEGORY_NAME = '암케어';

export function projectExerciseRange(input: {
  from: string;
  to: string;
  sets: readonly {
    id: string;
    date: string;
    exerciseId: string;
    setNo: number;
    reps: number | null;
    holdSeconds: number | null;
    view: Pick<SetLoadView, 'metricKg' | 'key' | 'displayKg' | 'setup'>;
  }[];
  checks: readonly { date: string; exerciseId: string }[];
  exercises: readonly ExerciseRangeExercise[];
  truncated?: boolean;
  programs?: readonly ExerciseRangeProgram[];
}): ExerciseRange {
  const byId = new Map(input.exercises.map((e) => [e.id, e]));
  /* an exercise removed from the library keeps its saved sets under the same placeholder name the day projection uses ('운동') */
  for (const id of [...input.sets.map((s) => s.exerciseId), ...input.checks.map((c) => c.exerciseId)]) {
    if (!byId.has(id)) byId.set(id, { id, title: '운동', category: '', perHand: false, perSide: false, inMinutes: false });
  }
  const counted = (exerciseId: string) => byId.get(exerciseId)?.category !== ARMCARE_CATEGORY_NAME;
  const inRange = (date: string) => date >= input.from && date <= input.to;
  const seen = new Set<string>();
  const sets: ExerciseRangeSet[] = [];
  for (const s of input.sets) {
    if (seen.has(s.id) || !inRange(s.date) || !counted(s.exerciseId)) continue;
    seen.add(s.id);
    const metricKg = s.view.metricKg != null && s.view.metricKg > 0 && s.view.key ? s.view.metricKg : null;
    sets.push({
      id: s.id,
      date: s.date,
      exerciseId: s.exerciseId,
      setNo: s.setNo,
      reps: s.reps != null && s.reps >= 0 ? s.reps : null,
      holdSeconds: s.holdSeconds != null && s.holdSeconds >= 0 ? s.holdSeconds : null,
      metricKg,
      key: metricKg != null ? s.view.key : null,
      displayKg: s.view.displayKg != null && s.view.displayKg > 0 ? s.view.displayKg : null,
      setup: s.view.setup?.label ?? null,
    });
  }
  sets.sort((a, b) => a.date.localeCompare(b.date) || a.exerciseId.localeCompare(b.exerciseId) || a.setNo - b.setNo || a.id.localeCompare(b.id));
  const withSets = new Set(sets.map((s) => `${s.date}|${s.exerciseId}`));
  const checkSeen = new Set<string>();
  const checks: ExerciseRangeCheck[] = [];
  for (const c of input.checks) {
    const k = `${c.date}|${c.exerciseId}`;
    if (!inRange(c.date) || !counted(c.exerciseId) || withSets.has(k) || checkSeen.has(k)) continue;
    checkSeen.add(k);
    checks.push({ date: c.date, exerciseId: c.exerciseId });
  }
  checks.sort((a, b) => a.date.localeCompare(b.date) || a.exerciseId.localeCompare(b.exerciseId));
  const used = new Set([...sets.map((s) => s.exerciseId), ...checks.map((c) => c.exerciseId)]);
  const exercises = [...byId.values()].filter((e) => used.has(e.id)).sort((a, b) => a.title.localeCompare(b.title, 'ko') || a.id.localeCompare(b.id));
  return { from: input.from, to: input.to, exercises, sets, checks, truncated: !!input.truncated, ...(input.programs ? { programs: [...input.programs] } : {}) };
}
