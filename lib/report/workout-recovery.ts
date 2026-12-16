import { fatigueGroups, intervalRounds } from '@/lib/report/fatigue-groups';
import {
  partRecovery,
  RECOVERY_WINDOW_DAYS,
  type RecoveryItem,
  type Contribution,
} from '@/lib/report/recovery';
import { weeklyBalance, type WeeklyBalance } from '@/lib/report/weekly-balance';

export const REFERENCE_DAYS = 28;
const DAY = 86_400_000;
export type RecordedSet = {
  id: string;
  exerciseId: string;
  date: Date;
  recordedAt: Date;
  reps: number | null;
  holdSeconds: number | null;
  rir: number | null;
  /** 같은 운동·기록 방식으로 비교할 수 있는 kg만 허용한다. */
  weightKg?: number | null;
  plannedReps?: number | null;
  plannedSets?: number | null;
};
export type RecoveryEvidence = {
  scores: Map<string, number>;
  week?: WeeklyBalance;
  // 날짜·운동별로 확정 목표를 채운 세트 수. 미기록 세트를 추정하거나 한 번 더 감산하지 않는다.
  completion?: Map<string, { planned: number; done: number; met: number }>;
  // 보조 기여와 실제 주동 수행을 구별한다. RIR은 응답한 최근 주동 세트의 값만 보존한다.
  primary: Map<
    string,
    { sets: number; daysAgo: number; rir: number | null; at: number }
  >;
};

export function validRir(row: RecordedSet): row is RecordedSet & { rir: number } {
  return (
    (row.reps ?? 0) > 0 &&
    (row.holdSeconds ?? 0) <= 0 &&
    row.rir !== null &&
    Number.isInteger(row.rir) &&
    row.rir >= 0 &&
    row.rir <= 4
  );
}

const positive = (n?: number | null): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;
const repsOf = (n?: number | null): n is number => positive(n) && Number.isInteger(n);
const limit = (n: number, bound: number) => Math.max(-bound, Math.min(bound, n));

// 같은 운동을 최근에 한 최대 3일의 대표 작업중량(날짜별 최고 유효 중량)의 중앙값.
// 기준일 당일과 이후 기록은 제외한다. 운동 간 kg 환산이나 1RM 추정은 하지 않는다.
export function referenceReader(midnight: Date, rows: readonly RecordedSet[]) {
  const history = new Map<string, Map<number, number>>();
  for (const r of rows) {
    const ago = (+midnight - +r.date) / DAY;
    if (
      !Number.isInteger(ago) ||
      ago < 0 ||
      ago > RECOVERY_WINDOW_DAYS + REFERENCE_DAYS ||
      !positive(r.weightKg) ||
      !repsOf(r.reps) ||
      positive(r.holdSeconds)
    )
      continue;
    if (repsOf(r.plannedReps) && r.reps < 0.75 * r.plannedReps) continue;
    const weights = history.get(r.exerciseId) ?? new Map<number, number>();
    weights.set(ago, Math.max(r.weightKg, weights.get(ago) ?? 0));
    history.set(r.exerciseId, weights);
  }
  const cache = new Map<string, number>();
  return (exerciseId: string, ago: number) => {
    const key = ago + '|' + exerciseId;
    if (!cache.has(key)) {
      const values = [...(history.get(exerciseId) ?? [])]
        .filter(([day]) => day > ago && day <= ago + REFERENCE_DAYS)
        .sort(([a], [b]) => a - b)
        .slice(0, 3)
        .map(([, kg]) => kg)
        .sort((a, b) => a - b);
      cache.set(
        key,
        values.length === 2
          ? (values[0] + values[1]) / 2
          : (values[values.length >> 1] ?? 0)
      );
    }
    return cache.get(key)!;
  };
}

function doseReader(midnight: Date, rows: readonly RecordedSet[]) {
  const reference = referenceReader(midnight, rows);
  return (r: RecordedSet, ago: number) => {
    if (!repsOf(r.reps) || positive(r.holdSeconds)) return 1;
    // 반복 수는 해당 판의 추천 대비 ±10%, 무게는 본인 기준 대비 ±15%, 합계 ±20%.
    const rep = repsOf(r.plannedReps)
      ? limit((r.reps / r.plannedReps - 1) * 0.25, 0.1)
      : 0;
    if (!positive(r.weightKg)) return 1 + rep;
    const ref = reference(r.exerciseId, ago);
    const mass = ref ? limit((r.weightKg / ref - 1) * 0.5, 0.15) : 0;
    return 1 + limit(mass + rep, 0.2);
  };
}

export function workoutRecovery(
  midnight: Date,
  rows: readonly RecordedSet[],
  library: readonly { id: string; intensity: string }[],
  contribute?: Contribution,
): RecoveryEvidence {
  const byId = new Map(library.map((x) => [x.id, x]));
  const primary: RecoveryEvidence['primary'] = new Map();
  const days = new Map<number, RecoveryItem[]>();
  // 같은 날짜·운동의 마지막 실제 세트 한 개만 보정한다. 누락·버티기·잘못된 값은 중립.
  const last = new Map<string, { row: RecordedSet; item: RecoveryItem }>();
  const lastPrimary = new Map<string, string>();
  const performed = [...new Map(rows.map((x) => [x.id, x])).values()];
  const roundsDone = new Map<string, number>();
  const doseOf = doseReader(midnight, performed);
  const weekly: { id: string; daysAgo: number; dose: number }[] = [];
  const completion: NonNullable<RecoveryEvidence['completion']> = new Map();
  for (const row of performed) {
    const daysAgo = (midnight.getTime() - row.date.getTime()) / 86_400_000;
    if (!Number.isInteger(daysAgo) || daysAgo < 0 || daysAgo > RECOVERY_WINDOW_DAYS)
      continue;
    if (!repsOf(row.reps) && !positive(row.holdSeconds)) continue;
    const ex = byId.get(row.exerciseId);
    const bodyParts = fatigueGroups(row.exerciseId);
    const group = bodyParts[0];
    if (!ex || !group) continue;
    const items = days.get(daysAgo) ?? [];
    const key = daysAgo + '|' + row.exerciseId;
    const rounds = intervalRounds(row.exerciseId);
    if (rounds) {
      // 실제로 끝낸 구간만 반영한다. 중량 증량·주간 근력 세트·마지막 RIR의 근거로 쓰지 않는다.
      const count = roundsDone.get(key) ?? 0;
      if (count >= rounds) continue;
      roundsDone.set(key, count + 1);
      items.push({ rowId: row.id, bodyParts: [...bodyParts], intensity: ex.intensity, sets: 1 / rounds });
      days.set(daysAgo, items);
      continue;
    }
    const dose = doseOf(row, daysAgo);
    const item: RecoveryItem = {
      rowId: row.id,
      bodyParts: [...bodyParts],
      intensity: ex.intensity,
      sets: dose, // 피로 계산용 세트 환산량. 아래 primary.sets에는 실제 개수만 센다.
    };
    items.push(item);
    weekly.push({ id: row.exerciseId, daysAgo, dose });
    if (
      repsOf(row.plannedSets) &&
      repsOf(row.plannedReps) &&
      repsOf(row.reps) &&
      !positive(row.holdSeconds)
    ) {
      const c = completion.get(key) ?? { planned: row.plannedSets, done: 0, met: 0 };
      c.done++;
      if (row.reps >= row.plannedReps) c.met = Math.min(c.planned, c.met + 1);
      completion.set(key, c);
    }
    const prev = last.get(key)?.row;
    if (
      !prev ||
      row.recordedAt > prev.recordedAt ||
      (+row.recordedAt === +prev.recordedAt && row.id > prev.id)
    )
      last.set(key, { row, item });
    days.set(daysAgo, items);
    const meta = primary.get(group) ?? { sets: 0, daysAgo, rir: null, at: -1 };
    meta.sets++;
    const at = row.recordedAt.getTime();
    if (
      daysAgo < meta.daysAgo ||
      (daysAgo === meta.daysAgo &&
        (at > meta.at || (at === meta.at && row.id > (lastPrimary.get(group) ?? ''))))
    ) {
      lastPrimary.set(group, row.id);
      meta.daysAgo = daysAgo;
      meta.at = at;
      meta.rir = validRir(row) ? row.rir : null;
    }
    primary.set(group, meta);
  }
  // 싱커의 초기 정책. RIR 2를 중심으로 해당 한 세트의 주동 기여만 ±20% 범위로 보정.
  for (const { row, item } of last.values()) {
    if (validRir(row)) item.primaryFactor = 1 + (2 - row.rir) * 0.1;
  }
  return {
    primary,
    completion,
    week: weeklyBalance(weekly),
    scores: partRecovery([...days].map(([daysAgo, items]) => ({ daysAgo, items })), contribute),
  };
}
