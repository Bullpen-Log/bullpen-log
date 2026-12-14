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
  for (const ex of exercises) {
    const logged = counts.get(ex.id) ?? 0;
    // 선택 동작은 기록한 만큼만 반영한다. 직접 넣어 목표가 없는 운동은 첫 세트까지 안내한다.
    const target = isOptionalProgramExercise(ex) ? logged
      : ex.plannedSets && ex.plannedSets > 0 ? ex.plannedSets + (added?.get(ex.id) ?? 0)
      : Math.max(1, logged);
    done += Math.min(logged, target);
    total += target;
  }
  return { done, total };
}
