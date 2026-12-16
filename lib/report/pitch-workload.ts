import { isHardOuting, type HardOuting } from '@/lib/report/facts';

// 훈련 부하와 암케어가 공유하는 최근 투구량 기준. 평소 대비 증감 지수와는 구분한다.
export const PITCH_CUT = 5400;
// 기존 일일 부하와 강한 날 조건을 유지하고, 서로 다른 날의 짧은 고강도 세션을 합친다.
export const THREE_DAY_NEAR_MAX_PITCHES = 60;
function heavyReason(days: readonly HardOuting[] = [], cut = PITCH_CUT) {
  const strong = new Set<number>();
  // 날짜 합계만 받는다. 같은 날 요약이 겹쳐도 강한 공을 두 번 세지 않는다.
  const nearByDay = new Map<number, number>();
  for (const day of days) {
    if (
      !Number.isInteger(day.daysAgo) ||
      day.daysAgo < 0 ||
      day.daysAgo > 2 ||
      !Number.isInteger(day.pitches) ||
      day.pitches <= 0
    )
      continue;
    // 강도 없는 과거 요약은 높은 강도로 추측하지 않는다.
    if (day.load == null || !Number.isFinite(day.load) || day.load <= 0) continue;
    if (day.daysAgo <= 1 && day.load >= cut) return { kind: 'day', ago: day.daysAgo } as const;
    if (isHardOuting(day)) strong.add(day.daysAgo);
    const near = day.nearMaxPitches ?? 0;
    if (
      Number.isInteger(near) &&
      near > 0 &&
      near <= day.pitches &&
      near * 85 <= day.load
    )
      nearByDay.set(day.daysAgo, Math.max(nearByDay.get(day.daysAgo) ?? 0, near));
  }
  if (strong.size >= 2) return { kind: 'repeated', count: strong.size } as const;
  const total = [...nearByDay.values()].reduce((sum, n) => sum + n, 0);
  if (nearByDay.size >= 2 && total >= THREE_DAY_NEAR_MAX_PITCHES) {
    return { kind: 'nearMax', count: total } as const;
  }
  return null;
}

export function heavyPitch(days: readonly HardOuting[] = [], cut = PITCH_CUT) {
  return heavyReason(days, cut) !== null;
}

export function pitchWorkload(outings: readonly HardOuting[] = []) {
  const days = outings.filter(x =>
    Number.isInteger(x.daysAgo) && x.daysAgo >= 0 && x.daysAgo < 7 &&
    Number.isInteger(x.pitches) && x.pitches > 0 &&
    x.load != null && Number.isFinite(x.load) && x.load > 0
  ).sort((a, b) => a.daysAgo - b.daysAgo);
  const high = heavyReason(days);
  const hard = days.find(x => x.daysAgo <= 2 && isHardOuting(x));
  const level = !days.length ? 'unknown' : high ? 'high' : hard ? 'elevated' : 'normal';
  const reason = high ?? (hard ? { kind: 'day', ago: hard.daysAgo } as const : null);
  return { days, level, reason } as const;
}
