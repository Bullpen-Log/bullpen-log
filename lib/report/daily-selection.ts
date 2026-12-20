import { HEAVY_EQUIPMENT, intensityLevel, isPrehab } from '@/lib/exercise-meta';
import { isLowerPower, isUpperPower } from '@/lib/engine/exercise-class';
import { dayKindOf } from '@/lib/engine/microcycle';
import { trainingPainParts, type ReportFacts } from '@/lib/report/facts';
import { HIGH_ARM_FATIGUE } from '@/lib/checkin';
import { coreProfiles, coreAllowed, coreAllowedPower } from '@/lib/report/core-roles';
import { isHold, directOnly, HOLD } from '@/lib/report/isometric';
import { overheadPress, dailyExercise, dailyRole, dailyTaken, holdConflict } from '@/lib/report/daily-roles';
import { normalizeDailyEquipment } from '@/lib/report/equipment';
import { movement, variantTaken, type Arm } from '@/lib/report/daily-movements';
import type { ThemedExercise } from '@/lib/report/theme';

type DailyExercise = Pick<
  ThemedExercise,
  'id' | 'category' | 'movementPattern' | 'equipment'
>;
// 같은 칸에 실제로 넣을 수 있는 후보끼리만 비교한다. 대안이 없으면 칸을 비우지 않는다.
export function preferRetained<T extends ThemedExercise>(
  chosen: T, eligible: readonly T[], recent?: ReadonlySet<string>,
  preference?: { repeated: ReadonlySet<string>; less?: ReadonlySet<string> | null; today?: ReadonlySet<string> }
): T {
  const role = dailyRole(chosen.id);
  if (!role || !preference?.repeated.has(chosen.id)) return chosen;
  const options = eligible.filter(x => {
    const other = dailyRole(x.id);
    return other?.slot === role.slot && other.role === role.role &&
      x.category === chosen.category && x.movementPattern === chosen.movementPattern &&
      !preference.repeated.has(x.id) && !preference.less?.has(x.id) && !preference.today?.has(x.id);
  });
  // 같은 강도의 대안을 먼저 쓴다. 직전 수행 종목은 계속 마지막 순위다.
  const rank = (x: T) => (recent?.has(x.id) ? 10 : 0) +
    Math.abs(intensityLevel(x.intensity) - intensityLevel(chosen.intensity));
  return options.sort((a, b) => rank(a) - rank(b))[0] ?? chosen;
}

export type ArmUse = { planned: readonly string[]; completed: readonly string[] };

/**
 * 회복날에 내보내도 되는 운동인가 — 낮음 이하 강도, 무게를 드는 장비 없이.
 *
 * 회복날은 몸을 쉬게 하려고 잡은 날이다. 강도가 '중간'이면 평소 훈련일 수준이고
 * (lib/exercise-meta.ts 의 INTENSITY_LEVELS), 덤벨·바벨·케틀벨·원판·케이블은
 * 그 자체로 무게를 싣는다. 90구를 던진 다음 날 팔꿈치에 덤벨을 드는 운동이
 * 나오는 일을 막는다.
 *
 * 새로 고르는 것에만 쓴다. 오늘 이미 마친 운동이나 직접 더한 운동은 빼지
 * 않는다 — 한 것은 사실이고, 넣은 것은 본인이다.
 *
 * 유산소는 장비를 보지 않는다(2026-12-10 김민: 회복을 위한 유산소). 실내 자전거 · 로잉 머신 · 스텝밀은 장비가 '머신'이지만
 * 무게를 싣는 운동이 아니다 — 강도 '낮음'이면 회복날 맨 앞의 가벼운 유산소로 나간다.
 */
export function isRecoveryLight(ex: ThemedExercise): boolean {
  return (
    intensityLevel(ex.intensity) <= intensityLevel('낮음') &&
    (ex.category === '유산소' || !(ex.equipment ?? []).some((q) => HEAVY_EQUIPMENT.includes(q)))
  );
}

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
  equipment: readonly string[],
  rejected?: (id: string, why: 'equipment' | 'level' | 'posture') => void
) {
  const accessible = dailyGear(equipment);
  const posture = dailyPosture(facts);
  const experienced = level === '중급' || level === '상급';
  return (ex: DailyExercise) => {
    const reason = !accessible(ex) ? 'equipment' : movement(ex.id).technical && !experienced
      ? 'level' : !posture(ex) ? 'posture' : null;
    if (reason) rejected?.(ex.id, reason);
    return !reason;
  };
}

export function dailyPosture(facts: ReportFacts) {
  const c = facts.condition.today;
  const shoulder = c?.shoulder === '통증';
  const grip = c?.elbow === '통증' || c?.wrist === '통증';
  return (ex: DailyExercise) => {
    const m = movement(ex.id);
    if (!shoulder && !grip) return true;
    if (ex.id === HOLD.pallof || ex.id === HOLD.lat || ex.id === HOLD.fly) return false;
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

// 포고·착지와 고정된 저항에 힘을 내는 동작은 파워 훈련을 보완한다.
// 실제 점프·던지기·가속을 할 수 있다면 그 자리를 대신하지 않는다.
const powerDrills = new Set(['착지·감속', '반복 탄성 점프', '등척성 힘 발휘']);
export function primaryPower(ex: { id: string; category: string }) {
  return ex.category === '파워' && !powerDrills.has(dailyRole(ex.id)?.slot ?? '');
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

export function customSupportRules(facts: ReportFacts, yesterday?: ReadonlySet<string>) {
  const c = facts.condition;
  const spareArm = [c.today?.shoulder, c.today?.elbow, c.today?.wrist].includes('통증') ||
    [...trainingPainParts(c), ...(c.rehabParts ?? [])].some(
      key => key === 'shoulder' || key === 'elbow' || key === 'wrist'
    );
  return { yesterday, spareArm };
}

// 맞춤의 코어·보강은 운동 이름이 달라도 어제 마친 변형이나 오늘 이미 고른 역할을 피한다.
export function supportAvailable(
  ex: DailyExercise,
  taken: ReadonlySet<string>,
  { yesterday, spareArm }: ReturnType<typeof customSupportRules>
) {
  if (ex.category !== '코어' && !isPrehab(ex)) return true;
  if (yesterday && (yesterday.has(ex.id) || variantTaken(ex.id, yesterday))) return false;
  if (isPrehab(ex)) {
    if (spareArm && movement(ex.id).support === '상지 지지') return false;
    const slot = dailyRole(ex.id)?.slot;
    return !slot || ![...taken].some(id => dailyRole(id)?.slot === slot);
  }
  const profile = coreProfiles.get(ex.id);
  if (spareArm && (profile?.armLoad || profile?.support)) return false;
  const core = [...taken].filter(id => coreProfiles.has(id));
  return core.length < 3 && coreAllowed(ex, core.map(id => ({ id, category: '코어' })), []);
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
    sourceKind?: string;
    customLoadVersion?: 1;
  } | null,
  facts: ReportFacts,
  use: ArmUse,
  never: ReadonlyMap<string, string>,
  yesterday?: ReadonlySet<string>
): T[] {
  if (plan?.omitOverhead) pool = pool.filter((ex) => !overheadPress(ex.id));
  if (!plan || plan.program) return pool;
  const ids = new Set(currentIds);
  ids.delete(targetId);
  const original = library.find((x) => x.id === targetId);
  const target = original && dailyExercise(original);
  if (!target) return [];
  const postureForHold = dailyPosture(facts);
  pool = pool.filter(ex => {
    if (holdConflict(ex.id, ids)) return false;
    if (!isHold(ex.id)) return true;
    if (directOnly(ex.id) || (facts.profile.age ?? 0) < 18 || !postureForHold(ex)) return false;
    if (plan.theme.key !== 'upper' && plan.theme.key !== 'lower') return false;
    if (ex.category === '코어') {
      return ![...ids].some(id => isHold(id) && coreProfiles.has(id)) &&
        coreProfiles.get(target.id)?.role === coreProfiles.get(ex.id)?.role;
    }
    return plan.minutes >= 60 && plan.goal === '근력 향상' &&
      ![...ids].some(id => isHold(id) && !coreProfiles.has(id)) &&
      !primaryLift(target) && dailyRole(target.id)?.slot === dailyRole(ex.id)?.slot;
  });
  if (plan.sourceKind === 'custom' || plan.customLoadVersion === 1) {
    const rules = customSupportRules(facts, yesterday);
    const posture = dailyPosture(facts);
    pool = pool.filter(ex => supportAvailable(ex, ids, rules) && posture(ex));
  }
  const split = (plan.theme.key === 'upper' || plan.theme.key === 'lower') &&
    (plan.goal === '근력 향상' || plan.goal === '파워 향상');
  if (!split) {
    // 보조·회복일에도 나머지 목록에 있는 변형을 권하지 않는다.
    return pool.filter(ex => ex.category === target.category && isPrehab(ex) === isPrehab(target) &&
      ex.id !== targetId && !ids.has(ex.id) && !variantTaken(ex.id, ids) &&
      never.get(ex.id) !== 'never' && (plan.theme.key !== 'recovery' || isRecoveryLight(ex)));
  }
  const others = library.filter((x) => ids.has(x.id)).map(dailyExercise);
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
      if (primaryPower(target) && !others.some(primaryPower) && !primaryPower(ex)) return false;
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
