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
  if (basic.length) return basic.join(' · ') + ' 장비가 필요해요.';
  const extra = missingGear('strength', gear);
  if (!strengthAllowed) return null;
  return extra.length ? '보통·회복 가능 · 강화에는 ' + extra.join(' · ') + ' 장비가 필요해요.' : '모든 단계를 선택할 수 있어요.';
}

export function toggleGear(gear: string[], item: string) {
  return gear.includes(item) ? gear.filter((g) => g !== item) : [...gear, item];
}

/** 몸 상태의 상한을 넘거나 장비가 빠진 단계는 잠근다. 값이 바뀌어도 대체 단계를 고르지 않는다. */
export function selectable(kind: ArmcareKind, limit: ArmcareKind | 'rest', gear: readonly string[]) {
  if (limit === 'rest' || missingGear(kind, gear).length > 0) return false;
  return limit === 'strength' || limit === kind || kind === 'recovery';
}

export function fitRemaining<T extends { exerciseId: string; sets: number; pair?: string }>(
  items: T[], carried: Set<string>, budget: number, priority: (id: string) => boolean
): T[] {
  const planned = items.map(item => ({ ...item }));
  let excess = planned.reduce((n,i) => n+i.sets, 0) - budget;
  if (excess <= 0) return planned;
  const trim = planned.filter(i => !carried.has(i.exerciseId)).reverse()
    .sort((a,b) => Number(priority(a.exerciseId)) - Number(priority(b.exerciseId)));
  for (const min of [1,0]) for (const i of trim) {
    const cut = Math.min(excess, i.sets - min);
    i.sets -= cut;
    excess -= cut;
  }
  const kept = planned.filter(i => i.sets > 0);
  for (const item of kept) if (item.pair && !kept.some(i => i.exerciseId === item.pair)) delete item.pair;
  return kept;
}
