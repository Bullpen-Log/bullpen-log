import 'server-only';
import type { Prisma } from '@prisma/client';
import { appNow } from '@/lib/clock';
import { offerToken } from '@/lib/coach/workout-offer';
import type { loadTodayCore } from '@/lib/report/today-data';
import type { FrozenPlan } from '@/lib/workout/session-plan';
import { execute, type CommandType, type CommandDb } from '@/lib/workout/v2/command';
import { entryIdOfExercise, readPlanV2, type RawPlan } from '@/lib/workout/v2/plan-v2';
import { serverOperationId, workoutV2SchemaApplied } from '@/lib/workout/v2/gate';
import { lockOwner } from '@/lib/workout/v2/store';
import type { Structure } from '@/lib/coach/dialogue/structure-request';

type Setup = NonNullable<Awaited<ReturnType<typeof loadTodayCore>>['todaySetup']>;
type Tx = Prisma.TransactionClient;
export function liveSnapshot(db: Pick<Tx, 'trainingSession'>, userId: string, id: string, date: Date) {
  return db.trainingSession.findFirst({
    where: { id, userId, date },
    select: {
      id: true,
      userId: true,
      date: true,
      status: true,
      plan: true,
      mainStartedAt: true,
      updatedAt: true,
      sets: {
        orderBy: { id: 'asc' },
        select: {
          id: true,
          userId: true,
          exerciseId: true,
          setNo: true,
          reps: true,
          holdSeconds: true,
          weightKg: true,
          rir: true,
          recordedAt: true,
          orgEventId: true,
        },
      },
    },
  });
}
type Session = NonNullable<Awaited<ReturnType<typeof liveSnapshot>>>;

// Submit the regular versioned commands on the *card's* transaction. Any
// failure makes applyCoachCard roll back revisions, receipts and the card.
async function versioned(
  tx: Tx,
  row: Session,
  next: FrozenPlan,
  changed: Set<string>,
  insert: Structure['insert']
) {
  const db: CommandDb = { $transaction: (work) => work(tx) };
  const read = async () =>
    (await tx.trainingSession.findUniqueOrThrow({ where: { id: row.id }, select: { plan: true } }))
      .plan as RawPlan;
  const command = async (type: CommandType, payload: unknown) => {
    const result = await execute(db, {
      actorId: row.userId,
      ownerId: row.userId,
      sessionId: row.id,
      type,
      operationId: serverOperationId(),
      payload,
      now: appNow,
      loadStructured: process.env.WORKOUT_LOAD_SCHEMA === '1',
    });
    return result.code === 'APPLIED' || result.code === 'NO_CHANGE';
  };
  const initial = row.plan as RawPlan;
  const ids = next.exercises.map((e) => e.id);
  const anchor = ids.find((id) => entryIdOfExercise(initial, id));
  if (!anchor) return false;
  for (const { id, from } of insert) {
    const ex = next.exercises.find((e) => e.id === id);
    if (!ex) return false;
    const item = { ...ex };
    delete item.userTarget;
    if (
      !(await command('plan.change', {
        mode: from ? 'replace' : 'add',
        fromEntryId: entryIdOfExercise(initial, from ?? anchor),
        exercise: item,
      }))
    )
      return false;
  }
  for (const ex of initial.exercises as { id: string }[]) {
    if (ids.includes(ex.id) || insert.some((x) => x.from === ex.id)) continue;
    if (!(await command('plan.remove', { entryId: entryIdOfExercise(initial, ex.id) }))) return false;
  }
  const plan = await read();
  const v2 = readPlanV2(plan);
  if (!v2) return false;
  for (const id of changed) {
    const ex = next.exercises.find((e) => e.id === id);
    const entryId = entryIdOfExercise(plan, id);
    if (!ex || !entryId) return false;
    const fields = Object.fromEntries(
      (['sets', 'reps', 'restSeconds', 'kg'] as const).map((k) => [
        k,
        ex.userTarget?.[k] != null ? { set: ex.userTarget[k] } : { follow: true },
      ])
    );
    if (
      !(await command('target.patch', {
        entryId,
        expectedRevisionId: v2.entries[entryId]?.currentRevisionId ?? null,
        patch: { fields },
      }))
    )
      return false;
  }
  return command('plan.reorder', { order: ids.map((id) => entryIdOfExercise(plan, id)) });
}

export function liveWrite(
  row: Session,
  setup: Setup,
  check: Date | undefined,
  next: FrozenPlan,
  changed: Set<string>,
  insert: Structure['insert']
) {
  return async (tx: Tx) => {
    const { userId, date, id } = row;
    if (workoutV2SchemaApplied()) await lockOwner(tx, userId);
    await tx.$queryRaw`SELECT id FROM "TrainingSession" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "UserExerciseSet" WHERE "sessionId" = ${id} FOR UPDATE`;
    await tx.$queryRaw`SELECT "userId" FROM "DailyTrainingSetup" WHERE "userId" = ${userId} AND date = ${date} FOR UPDATE`;
    const now = await liveSnapshot(tx, userId, id, date);
    if (!now || now.status !== 'ACTIVE' || offerToken(row) !== offerToken(now)) return false;
    const today = await tx.dailyCheckin.findUnique({
      where: { userId_date: { userId, date } },
      select: { updatedAt: true },
    });
    if (!today || today.updatedAt.getTime() !== check?.getTime()) return false;
    if (
      !(await tx.dailyTrainingSetup.findFirst({
        where: {
          userId,
          date,
          generatedAt: setup.generatedAt,
          availableEquipment: { equals: setup.availableEquipment },
          plan: { equals: setup.plan as Prisma.InputJsonValue },
        },
        select: { userId: true },
      }))
    )
      return false;
    if (readPlanV2(row.plan))
      return workoutV2SchemaApplied() && (await versioned(tx, row, next, changed, insert));
    const saved = await tx.trainingSession.updateMany({
      where: {
        id,
        userId,
        status: 'ACTIVE',
        date,
        updatedAt: row.updatedAt,
        plan: { equals: row.plan as Prisma.InputJsonValue },
      },
      data: { plan: { ...(row.plan as object), ...next } as unknown as Prisma.InputJsonValue },
    });
    return saved.count === 1;
  };
}
