import { dailyRole } from '@/lib/report/daily-roles';
import { fatigueGroups } from '@/lib/report/fatigue-groups';
import { SECONDARY_SHARE } from '@/lib/report/recovery';

const pairs = [
  ['수평 밀기', '수평 당기기'],
  ['수직 밀기', '수직 당기기'],
  ['무릎 중심', '힌지'],
] as const;

// 등척성·파워·팔 고립을 본운동 방향 비교에 섞지 않는다. 부위 집계는 별도다.
export function balancePattern(id: string): string | null {
  const lift = dailyRole(id);
  if (!lift || !['근력 본운동', '복합 보조'].includes(lift.role)) return null;
  switch (lift.slot) {
    case '경사 밀기':
    case '수평 밀기 + 삼두':
    case '수평 밀기':
      return '수평 밀기';
    case '스쿼트':
    case '한발 스쿼트':
    case '런지·스플릿':
    case '스텝업':
      return '무릎 중심';
    case '힌지':
    case '수평 당기기':
    case '수직 당기기':
    case '수직 밀기':
      return lift.slot;
    default:
      return null;
  }
}

type Exposure = { sets: number; dates: Set<number> };
export type WeeklyBalance = {
  groups: Map<string, Exposure>;
  patterns: Map<string, Exposure>;
  busyGroups: Set<string>;
  busyPatterns: Set<string>;
  protectedGroups: Set<string>;
};

export function weeklyBalance(
  entries: readonly { id: string; daysAgo: number; dose: number }[]
): WeeklyBalance {
  const groups = new Map<string, Exposure>();
  const patterns = new Map<string, Exposure>();
  function add(map: Map<string, Exposure>, key: string, day: number, sets: number) {
    const x = map.get(key) ?? { sets: 0, dates: new Set<number>() };
    x.dates.add(day);
    x.sets += sets;
    map.set(key, x);
  }
  for (const { id, daysAgo, dose } of entries) {
    fatigueGroups(id).forEach((g, i) =>
      add(groups, g, daysAgo, dose * (i ? SECONDARY_SHARE : 1))
    );
    const pattern = balancePattern(id);
    if (pattern) add(patterns, pattern, daysAgo, dose);
  }
  // 싱커 초기값. 한 번 많이 한 날은 단기 회복도에만 맡긴다. 운동 금지나 의학적 경계값이 아니다.
  const busyGroups = new Set<string>();
  const busyPatterns = new Set<string>();
  for (const [name, x] of groups) {
    if (x.dates.size >= 3 && x.sets >= 12) busyGroups.add(name);
  }
  for (const [a, b] of pairs) {
    for (const [name, other] of [
      [a, b],
      [b, a],
    ]) {
      const x = patterns.get(name);
      const y = patterns.get(other)?.sets ?? 0;
      if (x && x.dates.size >= 2 && x.sets >= 6 && x.sets - y >= 3 && x.sets >= 1.5 * y)
        busyPatterns.add(name);
    }
  }
  // 편중된 동작의 주동 부위가 다른 동작의 보조로 다시 늘어나는 경우도 검사한다.
  // 후보를 뒤로 보내는 패널티는 기존 동작에만 걸어 당기기끼리 서로 막지 않는다.
  const protectedGroups = new Set(busyGroups);
  if (busyPatterns.size) {
    for (const { id } of entries) {
      const part = fatigueGroups(id)[0];
      if (part && busyPatterns.has(balancePattern(id) ?? '')) protectedGroups.add(part);
    }
  }
  return { groups, patterns, busyGroups, busyPatterns, protectedGroups };
}

// 한 종목당 최대 한 점. 부위와 패턴이 겹쳐도 중복 차감하지 않는다.
export function weeklyPenalty(id: string, week?: WeeklyBalance) {
  if (!week) return 0;
  return week.busyGroups.has(fatigueGroups(id)[0]) ||
    week.busyPatterns.has(balancePattern(id) ?? '')
    ? 1
    : 0;
}
