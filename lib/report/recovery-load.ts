import 'server-only';
import { allExercises } from '@/lib/library-cache';
import { toDateKey } from '@/lib/pitch-stats';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { RECOVERY_WINDOW_DAYS } from '@/lib/report/recovery';
import { REFERENCE_DAYS, workoutRecovery } from '@/lib/report/workout-recovery';
import { readFrozenPlan } from '@/lib/workout/session-plan';
import { contractOfFrozen, hasFrozenContract } from '@/lib/workout/load/frozen';
import {
  contractOfLibrary,
  historyKgReader,
  readContextOf,
} from '@/lib/workout/load/server';

// 같은 사용자의 실제 세트와 그때 확정한 처방만 읽는다. 이전 기록은 중량 비교의 기준으로만 쓴다.
export async function recoveryRows(
  db: Prisma.TransactionClient,
  userId: string,
  midnight: Date,
  library: Awaited<ReturnType<typeof allExercises>>
) {
  const from = new Date(
    +midnight - (RECOVERY_WINDOW_DAYS + REFERENCE_DAYS) * 86_400_000
  );
  const rows = await db.userExerciseSet.findMany({
    where: { userId, date: { gte: from, lte: midnight } },
    select: {
      id: true,
      exerciseId: true,
      sessionId: true,
      date: true,
      recordedAt: true,
      reps: true,
      holdSeconds: true,
      rir: true,
      weightKg: true,
    },
    orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
  });
  const active = new Set(
    rows
      .filter((r) => +midnight - +r.date <= RECOVERY_WINDOW_DAYS * 86_400_000)
      .map((r) => r.exerciseId)
  );
  if (!active.size) return [];
  const history = rows.filter((r) => active.has(r.exerciseId));
  const sessions = await db.trainingSession.findMany({
    where: { userId, id: { in: [...new Set(history.map((r) => r.sessionId))] } },
    select: { id: true, plan: true },
  });
  const plans = new Map(
    sessions.map(({ id, plan }) => [
      id,
      new Map(
        (readFrozenPlan(plan)?.exercises ?? [])
          .filter((e) => e && active.has(e.id))
          .map((e) => [e.id, e])
      ),
    ])
  );
  const current = new Map(
    library.filter((x) => active.has(x.id)).map((x) => [x.id, contractOfLibrary(x)])
  );
  const empty = new Map();
  const kgOf = await historyKgReader(history, 'metric', {
    db,
    current,
    ctxOf(exerciseId, sessionId) {
      const ex = sessionId ? plans.get(sessionId)?.get(exerciseId) : null;
      if (!ex) return readContextOf(exerciseId, sessionId, empty, current);
      return {
        exerciseId,
        contract: contractOfFrozen(ex),
        evidence: hasFrozenContract(ex) ? 'contract' : 'equipment',
      };
    },
  });
  return history.map((row) => {
    const ex = plans.get(row.sessionId)?.get(row.exerciseId);
    return {
      ...row,
      weightKg: kgOf(row),
      plannedReps: ex?.plannedReps ?? null,
      plannedSets: ex?.plannedSets ?? null,
    };
  });
}

export async function loadRecoveryEvidence(userId: string, today: Date) {
  const midnight = new Date(toDateKey(today) + 'T00:00:00.000Z');
  const library = await allExercises();
  return workoutRecovery(
    midnight,
    await recoveryRows(prisma, userId, midnight, library),
    library
  );
}

export async function loadPartRecovery(userId: string, today: Date) {
  return (await loadRecoveryEvidence(userId, today)).scores;
}
