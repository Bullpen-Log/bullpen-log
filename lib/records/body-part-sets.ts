/**
 * 기록 탭 › 통계 › 부위별 세트(2026-12-17, 시안 .claude/shots/records-hevy-v3.png · 코덱스 검토 P0-3 반영). 순수.
 *
 * 무엇을 세나:
 * - 실제로 남긴 세트(ExerciseRangeSet)만. 완료 체크만 있는 날(checks)은 세트로 바꾸지 않는다. 암케어는 이미 범위에서 빠져 있다
 *   (lib/workout/exercise-range.ts — 암케어 · 드릴 통계가 따로 있다).
 * - 세트 하나는 그 운동의 주동 부위(훈련 부하 분류 lib/report/fatigue-groups.ts 의 맨 앞)에 1. 보조 부위는 따로 센다(펼친 내역에만).
 *   검색 태그(bodyParts)의 차례로 주동을 짐작하지 않는다. 분류가 없는 운동은 '분류 안 됨'(추정하지 않는다).
 * - 전체 세트 = 고유 세트 수 = 부위별 주동 세트 합 + 분류 안 됨.
 * - 범위가 잘렸으면(truncated) partial — 화면은 합계 · 순위 · 비교를 확정하지 않는다.
 */
import type { ExerciseRange } from '@/lib/workout/exercise-range';

/** 부위 차례(같은 세트 수일 때) — 몸 위에서 아래로. 훈련 부하 근육 분류의 이름 그대로 */
export const BODY_PART_ORDER = [
  '어깨',
  '견갑',
  '가슴',
  '등',
  '이두',
  '삼두',
  '손목·전완',
  '코어',
  '고관절',
  '앞허벅지',
  '햄스트링·둔근',
  '내전근',
  '고관절 외전근',
  '종아리·발목',
] as const;

export type PartExercise = { exerciseId: string; title: string; sets: number };
export type PartRow = {
  part: string;
  /** 주동으로 한 세트 */
  sets: number;
  primary: PartExercise[];
  /** 보조로 쓴 세트(다른 부위가 주동인 운동) — 펼친 내역에만 */
  assistSets: number;
  assist: PartExercise[];
};
export type BodyPartSets = {
  /** 고유 세트 수 */
  total: number;
  /** 주동 세트가 있는 부위 — 많은 차례(같으면 몸 위에서 아래로) */
  rows: PartRow[];
  /** 분류가 없는 운동의 세트 */
  unclassified: { sets: number; exercises: PartExercise[] };
  /** 주동 세트가 없는 부위(차례대로) — 기본 목록 밑에 접는다. 보조만 있으면 그 수도 */
  zero: { part: string; assistSets: number }[];
  partial: boolean;
};

const rank = (part: string) => {
  const i = (BODY_PART_ORDER as readonly string[]).indexOf(part);
  return i < 0 ? BODY_PART_ORDER.length : i;
};
const byCount = (a: PartExercise, b: PartExercise) => b.sets - a.sets || a.title.localeCompare(b.title, 'ko') || a.exerciseId.localeCompare(b.exerciseId);

export function bodyPartSets(range: ExerciseRange | null | undefined): BodyPartSets {
  const empty: BodyPartSets = { total: 0, rows: [], unclassified: { sets: 0, exercises: [] }, zero: BODY_PART_ORDER.map((part) => ({ part, assistSets: 0 })), partial: false };
  if (!range) return empty;
  const exById = new Map(range.exercises.map((e) => [e.id, e]));
  const primary = new Map<string, Map<string, number>>();
  const assist = new Map<string, Map<string, number>>();
  const loose = new Map<string, number>();
  const seen = new Set<string>();
  const bump = (m: Map<string, Map<string, number>>, part: string, exerciseId: string) => {
    const per = m.get(part) ?? new Map<string, number>();
    per.set(exerciseId, (per.get(exerciseId) ?? 0) + 1);
    m.set(part, per);
  };
  for (const s of range.sets) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const groups = exById.get(s.exerciseId)?.groups ?? [];
    if (!groups.length) {
      loose.set(s.exerciseId, (loose.get(s.exerciseId) ?? 0) + 1);
      continue;
    }
    bump(primary, groups[0], s.exerciseId);
    for (const g of new Set(groups.slice(1))) if (g !== groups[0]) bump(assist, g, s.exerciseId);
  }
  const list = (per: Map<string, number> | undefined): PartExercise[] =>
    [...(per ?? new Map<string, number>()).entries()].map(([exerciseId, sets]) => ({ exerciseId, title: exById.get(exerciseId)?.title ?? '운동', sets })).sort(byCount);
  const sum = (xs: readonly PartExercise[]) => xs.reduce((t, x) => t + x.sets, 0);

  const parts = new Set<string>([...BODY_PART_ORDER, ...primary.keys(), ...assist.keys()]);
  const all = [...parts].map((part): PartRow => {
    const p = list(primary.get(part));
    const a = list(assist.get(part));
    return { part, sets: sum(p), primary: p, assistSets: sum(a), assist: a };
  });
  const rows = all.filter((r) => r.sets > 0).sort((a, b) => b.sets - a.sets || rank(a.part) - rank(b.part) || a.part.localeCompare(b.part, 'ko'));
  const zero = all
    .filter((r) => r.sets === 0)
    .sort((a, b) => rank(a.part) - rank(b.part) || a.part.localeCompare(b.part, 'ko'))
    .map((r) => ({ part: r.part, assistSets: r.assistSets }));
  const looseList = list(loose);
  return { total: seen.size, rows, unclassified: { sets: sum(looseList), exercises: looseList }, zero, partial: !!range.truncated };
}

/** 진하기 눈금 — 기간이 바뀌어도 같은 세트 수는 같은 진하기(주마다 최대치에 맞추지 않는다). 0 이면 칠하지 않는다 */
export function bodyPartShade(sets: number): number {
  return sets <= 0 ? 0 : sets <= 3 ? 0.32 : sets <= 7 ? 0.55 : sets <= 11 ? 0.78 : 1;
}

/** 막대 눈금 — 이번 · 직전 기간이 같은 끝을 쓴다(짝수로 올림, 최소 8) */
export function bodyPartScale(...counts: number[]): number {
  const top = Math.max(0, ...counts);
  return Math.max(8, Math.ceil(top / 2) * 2);
}
