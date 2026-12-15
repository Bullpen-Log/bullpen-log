import { weightFactor } from '@/lib/training-load';
import { intensityLevel } from '@/lib/exercise-meta';
import { shiftDateKey } from '@/lib/pitch-stats';
import { ARMCARE_CATEGORY } from '@/lib/armcare/anatomy';
import { armcareTierOf, type ArmcareRoutine, type RecentStrength } from '@/lib/armcare/routine';

type Completion = {
  day: string;
  exerciseId: string;
  setsDone: number | null;
  repsDone?: number | null;
  holdSecondsDone?: number | null;
  weightKg?: number | null;
  exercise: { category: string; intensity: string; armcareTier: string | null; targetMuscles: string[]; bodyParts: string[] };
};

// 후보 순서에만 쓰는 최근 수행량. 같은 운동의 이전 실측값과 비교하며 누락 값은 추정하지 않는다.
// kg와 횟수·초를 서로 더하거나, 이 값으로 운동 제한을 풀지 않는다.
function recentWorkOf(rows: Completion[]) {
  const work = new Map<string, number>();
  const previous = new Map<string, Completion>();
  for (const row of [...rows].sort((a, b) => a.day.localeCompare(b.day))) {
    if (!row.setsDone || row.setsDone < 1 || row.exercise.category !== ARMCARE_CATEGORY) continue;
    const id = row.exerciseId;
    const earlier = previous.get(id);
    const resistance = weightFactor(row.weightKg, earlier?.weightKg);
    const amount = row.repsDone != null
      ? weightFactor(row.repsDone, earlier?.repsDone)
      : weightFactor(row.holdSecondsDone, earlier?.holdSecondsDone);
    work.set(id, (work.get(id) ?? 0) + row.setsDone * resistance * amount);
    previous.set(id, row);
  }
  return work;
}

export function creditedSets(plan: ArmcareRoutine, completed: Set<string>) {
  const current = plan.items.filter(it => !plan.carriedIds?.includes(it.exerciseId));
  // 이전 앱이 만든 계획만 체크 기록으로 환산한다. 새 계획은 오늘 루틴에서 기록한 세트만 인정한다.
  const legacy = !plan.generation && plan.kind === 'strength';
  const target = plan.strengthTarget ?? (legacy ? current.reduce((n,it) => n + it.sets, 0) : 0);
  const recorded = plan.strengthProgress ?? (legacy ? Object.fromEntries(current.map(it => [it.exerciseId,it.sets])) : {});
  const sets = Object.entries(recorded).reduce((n,[id,count]) => n + (completed.has(id) ? count : 0), 0);
  return { target, sets, qualified: target > 0 && sets * 2 >= target };
}

export function armcareWorkload(today: string, rows: Completion[], active: ArmcareRoutine | null,
  plans: Map<string, ArmcareRoutine> = active ? new Map([[today,active]]) : new Map()) {
  // 운동 순서에는 이전 7일 기록을 유지한다. 강화 한도는 오늘과 직전 6일만 센다.
  const from = shiftDateKey(today, -7);
  const weekStart = shiftDateKey(today, -6);
  // 한 운동의 같은 날짜 기록을 한 번만 센다. 완료 체크만 있어도 노출일 제한은 유지한다.
  const unique = new Map<string, Completion>();
  for (const row of rows) {
    if (row.day < from || row.day > today || (row.setsDone != null && row.setsDone <= 0)) continue;
    const key = row.day + '/' + row.exerciseId;
    if (!unique.has(key) || unique.get(key)?.setsDone == null) unique.set(key, row);
  }
  const days = new Set<string>();
  const trainedToday = new Set<string>();
  const setsToday = new Map<string, number>();
  const completed = new Map<string, Set<string>>();
  let lifting = false;
  for (const { day, exerciseId, setsDone, exercise: ex } of unique.values()) {
    if (day < weekStart) continue;
    const ids = completed.get(day) ?? new Set<string>();
    ids.add(exerciseId);
    completed.set(day, ids);
    if (day !== today) continue;
    if (setsDone != null) setsToday.set(exerciseId, setsDone);
    if (ex.category !== ARMCARE_CATEGORY && ex.bodyParts.some(p => p === '어깨' || p === '팔')
      && intensityLevel(ex.intensity) >= intensityLevel('중간')) lifting = true;
    if (ex.category === ARMCARE_CATEGORY && armcareTierOf(ex) === '강화' && !active?.progress?.[exerciseId])
      for (const muscle of ex.targetMuscles) trainedToday.add(muscle);
  }
  for (const [day, ids] of completed) {
    const plan = plans.get(day);
    if (plan && creditedSets(plan, ids).qualified) days.add(day);
  }
  const recent: RecentStrength = {
    today: days.has(today),
    yesterday: days.has(shiftDateKey(today, -1)),
    dayBeforeYesterday: days.has(shiftDateKey(today, -2)),
    last7: days.size - Number(days.has(today)),
  };
  // 이어하기만 현재 목록의 완료분을 뺀다. 추가 생성과 내 루틴은 전체 수행량을 본다.
  const recentWork = recentWorkOf([...unique.values()].filter((r) => r.day < today));
  const strengthDays = recent.last7;
  return { recent, resume: { ...recent, today: false }, trainedToday, setsToday, recentWork, strengthDays, lifting };
}
