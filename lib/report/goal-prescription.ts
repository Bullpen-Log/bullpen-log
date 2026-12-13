import { intensityLevel, isPrehab } from '@/lib/exercise-meta';
import { TRAINING_GOAL_NAMES } from '@/lib/report/personalize';
import { dailyRole } from '@/lib/report/daily-roles';

/**
 * 일일 처방. 세트·횟수·휴식은 후보의 시간 계산부터 운동 시작 시 저장까지 같은 값으로 쓴다.
 * 근력 본운동은 고강도 4×5, 중강도 8회. 파워 날의 보조 근력은 3×4 또는 2×6.
 * 폭발 동작, 팔·하체 보조, 복합 보조는 아래에서 분리한다. 초 단위·암케어·가동성은 보존.
 * 숫자는 싱커의 운영 초기값이며 라이브러리 원본과 프로그램 처방은 변경하지 않는다.
 */
const STRENGTH_CATEGORIES = ['하체 스트렝스', '상체 스트렝스'];
/* 보강(하체 스트렝스의 계열 '보강' — isPrehab)도 여기 든다. 2026-12-09 전에는 '회복 및 보강' 카테고리였다 */
const SUPPORT_CATEGORIES = ['코어'];

type GoalReps = {
  /** 강도 '높음' 이상인 근력 운동 */
  heavy?: { sets: number; reps: number };
  /** 강도 '중간'인 근력 본운동 */
  moderate?: { reps: number };
  /** 횟수로 하는 코어 */
  support?: { reps: number };
};

const GOAL_REPS: Record<string, GoalReps> = {
  '근력 향상': { heavy: { sets: 4, reps: 5 }, moderate: { reps: 8 } },
  '파워 향상': { heavy: { sets: 3, reps: 4 }, moderate: { reps: 6 } },
  컨디셔닝: { support: { reps: 15 } },
};

/* 목표 이름이 바뀌면 여기 표가 조용히 안 걸린다. 그 자리에서 막는다. */
for (const name of Object.keys(GOAL_REPS)) {
  if (!TRAINING_GOAL_NAMES.includes(name)) {
    throw new Error(`목표별 횟수 표에 없는 목표가 있다: ${name}`);
  }
}

/* 세트 · 횟수가 없는 모양(일정을 짤 때 거르는 후보)도 받는다 — 그때는 그대로 돌려준다 */
type Prescribed = {
  id?: string;
  holdSeconds?: number | null;
  restSeconds?: number | null;
  perSide?: boolean;
  category: string;
  intensity: string;
  movementPattern?: string | null;
  sets?: number | null;
  reps?: number | null;
};

/**
 * 목표를 보고 세트 · 횟수를 바꾼 운동을 돌려준다. 바꿀 것이 없으면 받은 그대로.
 *
 * 일정을 짤 때(daily-plan.ts — 시간 계산이 이 값으로 맞아야 한다), 화면에 보일 때(training/page.tsx),
 * 운동을 시작해 찍어 둘 때와 운동 중에 바꿔 넣을 때(app/actions/workout.ts) 모두 이것을 거친다.
 * 한 곳이라도 빠지면 목록에는 5회인데 운동 화면에는 10회가 나온다.
 *
 * 2026-10-12(트레이닝 추천 2판 P5)부터 그 자리들은 이것을 바로 부르지 않고 lib/report/volume.ts 의 planPrescription 을 부른다 —
 * 이 결과 위에 그날 양 조절(본운동 세트 −1)을 댄 것이다. 이것을 바로 부르면 그 자리만 줄인 세트를 모른다.
 */
export function goalPrescription<T extends Prescribed>(
  ex: T,
  goalName: string | null | undefined
): T {
  const spec = goalName ? GOAL_REPS[goalName] : undefined;
  if (
    !spec ||
    ex.reps == null ||
    ex.reps <= 0 ||
    !ex.sets ||
    ex.sets < 1 ||
    ex.holdSeconds
  )
    return ex;
  const role = dailyRole(ex.id)?.role;
  const level = intensityLevel(ex.intensity);
  const power = goalName === '파워 향상';
  // 긴 휴식이 지정된 종목은 줄이지 않는다. 편측 파워는 양쪽 수행량을 고려한다.
  const rest = (min: number) => Math.max(ex.restSeconds ?? 0, min);
  if (
    role === '파워' &&
    (power || (spec.heavy && STRENGTH_CATEGORIES.includes(ex.category)))
  ) {
    const intense = level >= 4;
    return {
      ...ex,
      sets: Math.min(3, ex.sets),
      reps: Math.min(ex.reps, intense || ex.perSide ? 3 : 4),
      restSeconds: rest(intense ? 180 : 120),
    };
  }

  const prehab = isPrehab(ex);
  if (STRENGTH_CATEGORIES.includes(ex.category) && !prehab) {
    if (spec.heavy && role === '복합 보조') {
      return {
        ...ex,
        sets: Math.min(3, ex.sets),
        reps: power ? 6 : 8,
        restSeconds: rest(120),
      };
    }
    if (spec.heavy && role && role !== '근력 본운동') {
      if (role === '등척성 보조' || level < 3) return ex;
      if (level >= 4)
        return {
          ...ex,
          sets: Math.min(2, ex.sets),
          reps: Math.min(5, ex.reps),
          restSeconds: rest(180),
        };
      // 보조 운동을 고중량 본운동의 4×5로 올리지 않는다.
      const isolated = role === '팔 보조' || role === '고립 보조';
      // 중간 강도 하체 보조는 원래 3세트인 종목까지 일괄 감량하지 않는다.
      const lowerSupport = role === '하체 보조' && !power;
      return {
        ...ex,
        sets: Math.min(lowerSupport ? 3 : 2, ex.sets),
        reps: Math.min(ex.reps, isolated || lowerSupport ? 10 : 12),
        restSeconds: rest(isolated ? 75 : 90),
      };
    }
    if (level >= 4 && spec.heavy) {
      return { ...ex, ...spec.heavy, restSeconds: rest(180) };
    }
    if (level === 3 && spec.moderate) {
      return {
        ...ex,
        sets: Math.min(power ? 2 : 3, ex.sets),
        reps: spec.moderate.reps,
        restSeconds: rest(120),
      };
    }
    return ex;
  }
  if (!prehab && SUPPORT_CATEGORIES.includes(ex.category) && spec.support) {
    // 회복용 보강은 원래 운동량을 지키고 편측 코어를 양쪽 15회씩으로 늘리지 않는다.
    return {
      ...ex,
      reps: ex.perSide ? Math.min(10, ex.reps) : spec.support.reps,
      restSeconds: rest(60),
    };
  }
  return ex;
}
