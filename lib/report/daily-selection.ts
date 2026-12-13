import { isLowerPower, isUpperPower } from '@/lib/engine/exercise-class';
import { dayKindOf } from '@/lib/engine/microcycle';
import type { ReportFacts } from '@/lib/report/facts';
import { HIGH_ARM_FATIGUE } from '@/lib/checkin';
import { coreProfiles, coreAllowed, coreAllowedPower } from '@/lib/report/core-roles';
import { overheadPress, dailyExercise, dailyRole, dailyTaken } from '@/lib/report/daily-roles';
import { normalizeDailyEquipment } from '@/lib/report/equipment';
import { movement, type Arm } from '@/lib/report/daily-movements';
import type { ThemedExercise } from '@/lib/report/theme';

type DailyExercise = Pick<
  ThemedExercise,
  'id' | 'category' | 'movementPattern' | 'equipment'
>;
export type ArmUse = { planned: readonly string[]; completed: readonly string[] };

// 오늘의 자동 추천과 교체 후보에만 추가하는 조건. 관리자가 등록한 필수 장비도 그대로 검사한다.
export function dailyGear(equipment: readonly string[]) {
  const available = new Set(normalizeDailyEquipment(equipment));
  return (ex: { id: string }) => {
    const { gear, step } = movement(ex.id);
    if (gear?.some((name) => !available.has(name))) return false;
    return !step || available.has('박스') || available.has('스텝박스');
  };
}

export function dailyEligibility(
  facts: ReportFacts,
  level: string | null,
  equipment: readonly string[]
) {
  const accessible = dailyGear(equipment);
  const posture = dailyPosture(facts);
  const experienced = level === '중급' || level === '상급';
  return (ex: DailyExercise) =>
    accessible(ex) && (!movement(ex.id).technical || experienced) && posture(ex);
}

export function dailyPosture(facts: ReportFacts) {
  const c = facts.condition.today;
  const shoulder = c?.shoulder === '통증';
  const grip = c?.elbow === '통증' || c?.wrist === '통증';
  return (ex: DailyExercise) => {
    const m = movement(ex.id);
    if (!shoulder && !grip) return true;
    const core = coreProfiles.get(ex.id);
    if (m.support || core?.support || core?.armLoad) return false;
    if (grip && ex.equipment?.some((name) => gripEquipment.has(name))) return false;
    return true;
  };
}
const gripEquipment = new Set([
  '덤벨',
  '바벨',
  '원판',
  '케틀벨',
  '철봉',
  'TRX',
  '메디신볼',
  '워터볼',
  '플라이오볼',
  '케이블',
]);

// 당일 암케어에 실제로 들어 있는 직접 보강만 센다. 견갑 운동이나 스트레칭은 이두·삼두 보강이 아니다.
export function armOptions(
  facts: ReportFacts,
  use?: ArmUse,
  restricted = false
): Arm[] {
  const c = facts.condition.today;
  if (
    restricted ||
    !c ||
    (c.armFatigue ?? 0) >= HIGH_ARM_FATIGUE ||
    [c.shoulder, c.elbow, c.wrist].some((value) => value === '통증') ||
    facts.condition.rehab
  )
    return [];
  const used = new Set(
    [...(use?.planned ?? []), ...(use?.completed ?? [])].map((id) => movement(id).arm)
  );
  return (['이두', '삼두'] as const).filter((arm) => !used.has(arm));
}

export function primaryLift(ex: DailyExercise) {
  return (
    (!dailyRole(ex.id) || dailyRole(ex.id)?.role === '근력 본운동') &&
    ex.category.endsWith('스트렝스') &&
    !movement(ex.id).arm &&
    ex.movementPattern !== '고립' &&
    ex.movementPattern !== '보강'
  );
}

export function armCandidates<T extends DailyExercise>(
  ordered: readonly T[],
  focus: string | null,
  arms: readonly Arm[],
  ago?: ReadonlyMap<string, number>
) {
  const last = new Map<Arm, number>();
  if (ago)
    for (const [id, n] of ago) {
      const arm = movement(id).arm;
      if (arm) last.set(arm, Math.min(last.get(arm) ?? Infinity, n));
    }
  const result = ordered.filter((x) => {
    const a = movement(x.id).arm;
    return (
      x.category === '상체 스트렝스' &&
      a &&
      arms.includes(a) &&
      (focus !== 'upperPull' || a === '이두') &&
      (focus !== 'upperPush' || a === '삼두')
    );
  });
  const recency = (x: T) => last.get(movement(x.id).arm!) ?? Number.MAX_SAFE_INTEGER;
  return result.sort((a, b) => recency(b) - recency(a));
}

// 명시적으로 고른 부위에 맞는 주 운동이 하나도 없으면 이전 일정을 덮어쓰지 않는다.
export function availabilityNotice(
  main: readonly DailyExercise[],
  theme: string,
  goal: string,
  focus?: string | null
) {
  if (theme !== 'upper' && theme !== 'lower') return;
  if (goal === '파워 향상' && !main.some((x) => x.category === '파워'))
    return '지금 조건에 맞는 파워 운동이 없어요. 사용할 수 있는 장비를 추가하거나 다른 부위 또는 목표를 선택해 주세요.';
  if (goal !== '근력 향상') return;
  const primary = main.filter(primaryLift);
  const has = (pattern: string) => primary.some((x) => x.movementPattern === pattern);
  if (focus === 'upperPull' && !has('당기기'))
    return '지금 조건에 맞는 당기기 운동이 없어요. 사용할 수 있는 밴드나 덤벨, 철봉을 추가하거나 다른 부위를 선택해 주세요.';
  if (focus === 'upperPush' && !has('밀기'))
    return '지금 조건에 맞는 밀기 운동이 없어요. 사용할 수 있는 장비를 추가하거나 다른 부위를 선택해 주세요.';
  if (!primary.length)
    return '지금 조건에 맞는 근력 본운동이 없어요. 사용할 수 있는 장비를 추가하거나 다른 부위를 선택해 주세요.';
}

export function missingDirection(
  main: readonly DailyExercise[],
  theme: string,
  goal: string,
  focus?: string | null
) {
  if (
    theme !== 'upper' ||
    goal !== '근력 향상' ||
    focus === 'upperPull' ||
    focus === 'upperPush'
  )
    return;
  const patterns = new Set(main.filter(primaryLift).map((x) => x.movementPattern));
  if (patterns.has('밀기') && patterns.has('당기기')) return;
  return patterns.has('밀기') ? '당기기' : '밀기';
}

// 자동 교체 추천에서만 사용. 직접 고르는 목록, 완료 기록, 프로그램은 별도 경로를 따른다.
export function dailyAlternatives<T extends ThemedExercise>(
  pool: T[],
  library: readonly T[],
  currentIds: readonly string[],
  targetId: string,
  plan: {
    goal: string | null;
    theme: { key: string };
    focus?: string | null;
    minutes: number;
    program?: unknown;
    omitOverhead?: true;
  } | null,
  facts: ReportFacts,
  use: ArmUse,
  never: ReadonlyMap<string, string>
): T[] {
  if (plan?.omitOverhead) pool = pool.filter((ex) => !overheadPress(ex.id));
  if (
    !plan ||
    plan.program ||
    (plan.theme.key !== 'upper' && plan.theme.key !== 'lower') ||
    (plan.goal !== '근력 향상' && plan.goal !== '파워 향상')
  )
    return pool;
  const original = library.find((x) => x.id === targetId);
  const target = original && dailyExercise(original);
  if (!target) return [];
  const ids = new Set(currentIds);
  ids.delete(targetId);
  const others = library.filter((x) => ids.has(x.id));
  const core = others.filter((x) => x.category === '코어');
  const role = movement(target.id).arm;
  const day = dayKindOf(facts);
  const allowed = armOptions(
    facts,
    use,
    day.shorten || (day.rule !== 'none' && day.rule !== 'outingFar')
  );
  return pool.map(dailyExercise).filter((ex) => {
    if (
      ex.category !== target.category ||
      ex.id === targetId ||
      ids.has(ex.id) ||
      never.get(ex.id) === 'never' ||
      dailyTaken(ex.id, ids) ||
      (ex.category !== '코어' && !dailyRole(ex.id))
    )
      return false;
    if (ex.category === '코어') return coreAllowed(ex, core, others, plan.focus);
    if (ex.category === '파워') {
      if (plan.goal !== '파워 향상') return false;
      const typed = { ...ex, equipment: ex.equipment ?? [] };
      const side =
        plan.theme.key === 'lower'
          ? isLowerPower(typed)
          : isUpperPower(typed) && !isLowerPower(typed);
      return side && (ex.movementPattern !== '회전' || coreAllowedPower(core));
    }
    if (movement(ex.id).arm !== role) return false;
    if (dailyRole(target.id)?.slot === '측면 어깨' || dailyRole(ex.id)?.slot === '측면 어깨')
      return dailyRole(target.id)?.slot === dailyRole(ex.id)?.slot;
    if (role)
      return (
        plan.minutes >= 60 &&
        allowed.includes(role) &&
        !others.some((x) => movement(x.id).arm) &&
        others.some(
          (x) =>
            primaryLift(x) &&
            x.movementPattern === (role === '이두' ? '당기기' : '밀기')
        )
      );
    if (plan.focus === 'upperPull' && ex.movementPattern !== '당기기') return false;
    if (plan.focus === 'upperPush' && ex.movementPattern !== '밀기') return false;
    if (primaryLift(target) && !primaryLift(ex)) return false;
    return (
      target.category !== '상체 스트렝스' ||
      target.movementPattern === ex.movementPattern
    );
  });
}
