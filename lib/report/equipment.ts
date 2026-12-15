import { WALL, HIGH_ANCHOR, CHEST_ANCHOR } from '@/lib/report/isometric';
import { movement } from '@/lib/report/daily-movements';
import { EXERCISE_EQUIPMENT } from '@/lib/exercise-meta';
import { canUseEquipment, primaryEquipment, type EquipmentSource } from '@/lib/equipment-requirements';

/**
 * 가진 장비로 할 수 있는 운동만 남긴다.
 *
 * 이건 안전 규칙이 아니다. 위험해서 빼는 것이 아니라, 바벨이 없는 사람에게
 * 바벨 운동을 시켜봐야 못 하기 때문에 빼는 것이다. 그래서 안전 필터
 * (lib/report/prescription.ts)와 파일을 나눠 두었다 — 두 가지가 섞이면
 * "후보가 모자라니 좀 풀어주자"는 판단이 안전 규칙에까지 번진다.
 *
 * 여기서 빼는 것은 언제든 완화해도 된다. 장비를 사면 되니까.
 */

/** 몸은 누구나 가지고 있다. 고르는 목록에도 넣지 않는다. */
export const ALWAYS_OWNED = '맨몸';

/** 프로필에서 고를 수 있는 장비 — 맨몸은 빼고 보여준다. */
export const SELECTABLE_EQUIPMENT = EXERCISE_EQUIPMENT.filter(
  (name) => name !== ALWAYS_OWNED
);

// 사용자가 확인하기 전에는 특수 장비를 기본 선택하지 않는다. 장기 프로그램 선택지는 유지한다.
export const DAILY_EQUIPMENT = [
  ...SELECTABLE_EQUIPMENT, '보수볼', '트랩바', '랜드마인 거치대', '슬라이더',
];

/**
 * 오늘 실제로 쓸 수 있는 장비를 정한다.
 *
 * 두 가지를 나눠 둔 이유가 있다. '가지고 있는 것'은 잘 안 바뀌지만, 그중
 * 오늘 쓸 수 있는 것은 날마다 다르다 — 집에서 하는 날과 헬스장 가는 날이
 * 다르고, 밴드는 가방에 있지만 바벨은 없는 날이 있다.
 *
 * 오늘 것을 안 골랐으면 가진 것을 다 쓸 수 있다고 본다(가진 것도 안 골랐으면 아무것도 안 거른다). 매일 고르라고 하면
 * 대부분은 안 고를 텐데, 그때 아무것도 못 쓴다고 보면 훈련이 맨몸만 남는다.
 *
 * 오늘 고른 것이 있으면 그것이 이긴다(2026-10-20 김민: 가진 장비 설정을 없애고 장비는 프로그램 시작 · 오늘 운동 만들기 때만
 * 고른다 — 오늘 만들기 칸은 모든 장비를 켜고 시작한다). 예전엔 가진 것과 겹치는 것만 남겼는데, 그러면 설정을 못 고치는 지금은
 * 헬스장에 간 날 켠 바벨이 말없이 빠졌다.
 */
export function equipmentForToday(
  owned: string[],
  availableToday: string[] | null | undefined
): string[] {
  if (!availableToday || availableToday.length === 0) return owned.length ? normalizeDailyEquipment([ALWAYS_OWNED, ...owned]) : []; // 비어 있으면 아무것도 안 거른다
  return normalizeDailyEquipment([ALWAYS_OWNED, ...availableToday]);
}

// 바벨은 랙 사용을, 벤치는 각도 조절을 포함한다. 예전에 랙만 켰다면 바벨을 임의로 켜지 않는다.
// 안전핀은 보유로 간주하지 않아 핀이 필수인 운동이 자동 생성·교체 후보에 들어가지 않는다.
export function normalizeDailyEquipment(list: readonly string[]): string[] {
  const names = new Set(list);
  // 과거 선택값과 구버전 앱이 보낸 고정 환경은 오늘 확인한 장비로 취급하지 않는다.
  for (const gear of [WALL, HIGH_ANCHOR, CHEST_ANCHOR]) names.delete(gear);
  names.delete('랙');
  names.delete('안전핀');
  if (names.delete('각도 조절 벤치')) names.add('벤치');
  return [...names];
}

type WithEquipment = EquipmentSource;

/** 자동 추천과 직접 선택 안내에서 같은 필수 장비를 사용한다. 중량 기록의 장비명은 바꾸지 않는다. */
export function dailyEquipmentOf(ex: WithEquipment, available: ReadonlySet<string>) {
  const { gear = [], step } = movement(ex.id);
  const normal = gear.includes('트랩바') ? ex.equipment.filter(e => e !== '바벨') : ex.equipment;
  const names = new Set([...normal, ...gear]);
  if (step && !available.has('박스')) names.add('스텝박스');
  if (names.size > 1) names.delete(ALWAYS_OWNED);
  return { id: ex.id, equipment: [...names] };
}

/** 운동 기록에서 트랩바는 바벨 중량으로 저장하지만 실제 선택 장비는 트랩바다. */
export function dailyEquipmentPool<T extends WithEquipment>(
  library: T[], owned: string[], suggestFrom?: readonly string[]
): EquipmentFilterResult<T> {
  // 미설정은 일반 장비만 허용한다. 선택을 전부 끈 날은 '맨몸' 하나가 온다.
  const available = owned.length ? normalizeDailyEquipment([ALWAYS_OWNED, ...owned]) : [...SELECTABLE_EQUIPMENT];
  const selected = new Set(available);
  const options = library.map(ex => ({ ...dailyEquipmentOf(ex, selected), ex }));
  const result = filterByEquipment(options, available, suggestFrom ? normalizeDailyEquipment(suggestFrom) : DAILY_EQUIPMENT);
  return { ...result, pool: result.pool.map(item=>item.ex) };
}

/** 이 운동을 가진 장비로 할 수 있는가 — 재활 세션의 장비 바꿔 넣기(lib/armcare/rehab.ts)도 쓴다 */
export function canDo(ex: WithEquipment, owned: Set<string>): boolean {
  return canUseEquipment(ex, owned);
}

export type EquipmentFilterResult<T> = {
  /** 할 수 있는 운동만 남긴 것 */
  pool: T[];
  /** 장비가 없어 빠진 개수. 0이면 화면에 아무 말도 하지 않는다. */
  excludedCount: number;
  /**
   * 하나만 더 있으면 가장 많이 늘어나는 장비.
   * 뺀 것이 없으면 null — 다 할 수 있는데 뭘 더 사라고 할 이유가 없다.
   */
  bestAddition: { name: string; unlocks: number } | null;
};

/**
 * 아직 장비를 안 고른 사람은 아무것도 빼지 않는다.
 *
 * 빈 목록을 "아무것도 없다"로 읽으면, 프로필을 한 번도 안 열어본 사람에게
 * 갑자기 맨몸 운동만 나온다. 안 고른 것과 없는 것은 다르다.
 */
export function filterByEquipment<T extends WithEquipment>(
  library: T[],
  ownedEquipment: string[],
  /**
   * 무엇을 더하라고 권할지 정하는 후보. 안 주면 목록 전체에서 찾는다.
   *
   * 오늘만 장비를 좁혀 놓은 날에는 여기에 '가지고 있지만 오늘 끈 것'을 넣는다.
   * 그렇게 하지 않으면 갖고 있지도 않은 기구를 "그날이면 더 할 수 있다"고
   * 권하게 되는데, 그건 오늘 다시 켠다고 되는 일이 아니다.
   */
  suggestFrom?: readonly string[]
): EquipmentFilterResult<T> {
  if (ownedEquipment.length === 0) {
    return { pool: library, excludedCount: 0, bestAddition: null };
  }

  const owned = new Set(ownedEquipment);
  const pool = library.filter((ex) => canDo(ex, owned));
  const excludedCount = library.length - pool.length;
  if (excludedCount === 0) {
    return { pool, excludedCount: 0, bestAddition: null };
  }

  /*
   * 하나를 더 샀을 때 몇 개가 늘어나는지 장비마다 세어 가장 큰 것을 고른다.
   * "밴드가 있으면 101개를 더 할 수 있습니다" 처럼, 무엇이 아쉬운지
   * 숫자로 알려주기 위한 것이다.
   */
  let bestAddition: EquipmentFilterResult<T>['bestAddition'] = null;
  let bestPrimaryUnlocks = -1;
  for (const name of suggestFrom ?? SELECTABLE_EQUIPMENT) {
    if (owned.has(name)) continue;
    const withIt = new Set(owned).add(name);
    const unlocked = library.filter(
      (ex) => !canDo(ex, owned) && canDo(ex, withIt)
    );
    const unlocks = unlocked.length;
    // 같은 수가 늘어나면 대체품보다 기본 장비를 먼저 권한다. 기존 필수 장비끼리의 동률 순서는 그대로다.
    const primaryUnlocks = unlocked.filter((ex) => primaryEquipment(ex).includes(name)).length;
    if (unlocks > 0 && (bestAddition == null || unlocks > bestAddition.unlocks || (unlocks === bestAddition.unlocks && primaryUnlocks > bestPrimaryUnlocks))) {
      bestAddition = { name, unlocks };
      bestPrimaryUnlocks = primaryUnlocks;
    }
  }

  return { pool, excludedCount, bestAddition };
}
