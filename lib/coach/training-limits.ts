import { COACH_LIMITS, type CoachLimit } from '@/lib/coach/answers';

const order: Record<CoachLimit, number> = { heavyLower: 0, jump: 1, overhead: 2, throwing: 3 };
export const trainingLimitOptions = [...COACH_LIMITS].sort((a, b) => order[a.value] - order[b.value]);

// Keep the order stable across devices. Never echo unknown values from stored JSON.
export function trainingLimits(raw: unknown): CoachLimit[] {
  return trainingLimitOptions.map((o) => o.value).filter((key) => Array.isArray(raw) && raw.includes(key));
}

export function sameLimits(a: readonly CoachLimit[], b: unknown): boolean {
  return Array.isArray(b) && a.length === b.length && a.every((key) => b.includes(key));
}

export function relatedLimits(
  limits: readonly CoachLimit[],
  kind: 'custom' | 'weight' | 'power' | 'recovery',
  focus: string | null
): CoachLimit[] {
  if (kind === 'recovery') return [];
  if (kind === 'custom') return [...limits];
  return limits.filter((limit) => {
    switch (limit) {
      case 'heavyLower':
        return !focus || focus === 'lower';
      case 'jump':
        return kind === 'power' && (!focus || focus === 'lower');
      case 'overhead':
        return focus !== 'lower' && focus !== 'upperPull';
      case 'throwing':
        return kind === 'power' && focus !== 'lower';
    }
  });
}

export function limitSummary(limits: readonly CoachLimit[]): string | null {
  if (!limits.length) return null;
  const label = COACH_LIMITS.find((o) => o.value === limits[0])!.label;
  if (limits.length > 1) return `코치 설정으로 ${label} 외 ${limits.length - 1}개 동작을 제외해요.`;
  return `코치 설정에 따라 ${limits[0] === 'heavyLower' ? '무거운 하체 운동은' : label + '는'} 제외해요.`;
}
