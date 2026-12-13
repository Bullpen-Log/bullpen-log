import type { ArmcareKind } from '@/lib/armcare/routine';

/** 자동 생성에서만 쓰는 당일 장비. 일반 운동 장비 설정과 내 루틴은 그대로 둔다. */
export const BASIC_GEAR = ['밴드', '덤벨'];
export const STRENGTH_GEAR = [...BASIC_GEAR, '케이블', '벤치'];
export const ARMCARE_GEAR = [...STRENGTH_GEAR, '케틀벨', '플라이오볼', 'TRX', '박스', '철봉', '원판'];

export function armcareGear(input: unknown): string[] {
  return Array.isArray(input) ? ARMCARE_GEAR.filter((g) => input.includes(g)) : [];
}

export function missingGear(kind: ArmcareKind, gear: readonly string[]): string[] {
  return (kind === 'strength' ? STRENGTH_GEAR : BASIC_GEAR).filter((g) => !gear.includes(g));
}

export function gearHint(gear: readonly string[], strengthAllowed: boolean): string | null {
  const basic = missingGear('light', gear);
  if (basic.length) return '모든 단계에 필요한 장비를 선택해 주세요. ' + basic.join(' · ');
  const extra = missingGear('strength', gear);
  return strengthAllowed && extra.length ? '강화 단계에 필요한 장비도 선택해 주세요. ' + extra.join(' · ') : null;
}

export function toggleGear(gear: string[], item: string) {
  return gear.includes(item) ? gear.filter((g) => g !== item) : [...gear, item];
}

/** 몸 상태의 상한을 넘거나 장비가 빠진 단계는 잠근다. 값이 바뀌어도 대체 단계를 고르지 않는다. */
export function selectable(kind: ArmcareKind, limit: ArmcareKind | 'rest', gear: readonly string[]) {
  if (limit === 'rest' || missingGear(kind, gear).length > 0) return false;
  return limit === 'strength' || limit === kind || kind === 'recovery';
}
