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

/** 운동 목적과 부담을 분리한다. 암케어는 완료한 강화 동작만, 일반 운동은 어깨·팔의 중간 이상 부하를 센다. */
export function armcareWorkload(today: string, rows: Completion[], active: ArmcareRoutine | null) {
  const carried = new Set(active?.carriedIds ?? []);
  const activeIds = new Set(active?.off ? [] : active?.items.filter((it) => !carried.has(it.exerciseId)).map((it) => it.exerciseId));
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
  const armcareDays = new Set<string>();
  const trainedToday = new Set<string>();
  const setsToday = new Map<string, number>();
  let otherStrength = false;
  for (const { day, exerciseId, setsDone, exercise: ex } of unique.values()) {
    if (day < weekStart) continue;
    if (day === today && setsDone != null) setsToday.set(exerciseId, setsDone);
    const armcare = ex.category === ARMCARE_CATEGORY;
    const strong = armcare
      ? armcareTierOf(ex) === '강화'
      : ex.bodyParts.some((p) => p === '어깨' || p === '팔') && intensityLevel(ex.intensity) >= intensityLevel('중간');
    if (!strong) continue;
    days.add(day);
    if (armcare) armcareDays.add(day);
    if (day === today) {
      for (const muscle of ex.targetMuscles) trainedToday.add(muscle);
      if (!armcare || !activeIds.has(exerciseId)) otherStrength = true;
    }
  }
  const recent: RecentStrength = {
    today: days.has(today),
    yesterday: days.has(shiftDateKey(today, -1)),
    dayBeforeYesterday: days.has(shiftDateKey(today, -2)),
    last7: days.size - Number(days.has(today)),
  };
  // 이어하기만 현재 목록의 완료분을 뺀다. 추가 생성과 내 루틴은 전체 수행량을 본다.
  const recentWork = recentWorkOf([...unique.values()].filter((r) => r.day < today));
  const strengthDays = [...armcareDays].filter((d) => d !== today).length;
  return { recent, resume: { ...recent, today: otherStrength }, trainedToday, setsToday, recentWork, strengthDays };
}
