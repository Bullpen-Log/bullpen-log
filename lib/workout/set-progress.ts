import { isOptionalProgramExercise } from '@/lib/program/program';

type Entry = Parameters<typeof isOptionalProgramExercise>[0] & { id: string; plannedSets: number | null };

/** 한 종목의 추가 기록이 다른 종목의 미완료 세트를 채우지 않도록 종목별로 센다. 회차 승급 기준은 별도다. */
export function workoutSetProgress(
  exercises: readonly Entry[],
  counts: ReadonlyMap<string, number>,
  added?: ReadonlyMap<string, number>
) {
  let done = 0;
  let total = 0;
  let extra = 0;
  let optional = 0;
  let pendingExtra = 0;
  for (const ex of exercises) {
    const logged = counts.get(ex.id) ?? 0;
    // 선택·추가 세트를 해도 원래 계획의 분모는 변하지 않는다.
    if (isOptionalProgramExercise(ex)) {
      optional += logged;
      continue;
    }
    const target = ex.plannedSets && ex.plannedSets > 0 ? ex.plannedSets : 1;
    const beyond = Math.max(0, logged - target);
    extra += beyond;
    pendingExtra += Math.max(0, (added?.get(ex.id) ?? 0) - beyond);
    done += Math.min(logged, target);
    total += target;
  }
  return { done, total, extra, optional, pendingExtra };
}

/** 운동 중에 사용자가 추가한 줄만 복원한다. 목표 변경 · 교체 전의 줄은 가져오지 않는다. */
export function restoreAddedSets(raw: string | null, exercises: readonly Entry[], limit: number) {
  const restored = new Map<string, number>();
  if (!raw) return restored;
  try {
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries)) return restored;
    for (const row of entries) {
      if (!Array.isArray(row)) continue;
      const [id, target, count] = row;
      if (typeof id === 'string' && Number.isInteger(count) && count > 0 && Number.isInteger(target) && target > 0 &&
          target + count <= limit && exercises.some((ex) => ex.id === id && ex.plannedSets === target)) restored.set(id, count);
    }
  } catch {
    // 읽을 수 없는 임시 줄은 버려도 실제로 남긴 세트는 서버에 보존된다.
  }
  return restored;
}
