import 'server-only';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { appNow } from '@/lib/clock';
import { toDateKey } from '@/lib/pitch-stats';
import { readDailyPlan, type DailyPlan } from '@/lib/report/daily-plan';
import { withSwaps } from '@/lib/report/plan-swaps';
import { slotForTheme } from '@/lib/report/theme';
import { readArmcareRoutine } from '@/lib/armcare/routine';
import { readRoutineItems } from '@/lib/armcare/my-routines';
import { workingOutToday } from '@/lib/workout/open-session';

/**
 * 오늘 일정에서 운동을 빼고 더하는 쓰기(app/actions/plan-edit.ts 의 규칙 그대로) — 받은 tx 하나로만 읽고 쓴다(2026-12-11 COACH-AUDIT-FIX 11).
 * 일정(JSON)은 읽고 고쳐 통째로 저장하므로 읽기도 같은 tx 로 한다(커밋 때의 일정을 고친다). 운동 화면의 고치기(손으로 쓰는 길)는 제 트랜잭션
 * 하나로, 코치 카드는 제 잠금 · 동의 울타리 트랜잭션 안에서 부른다 — 바꾸기(빼기 + 더하기)는 한 트랜잭션이라 더하기가 막히면 빼기도 되돌려진다.
 * 화면 다시 그리기는 커밋 뒤(afterPlanEdit).
 */

export type PlanEditResult = { ok: true } | { error: string };

/**
 * 운동 중에는 일정을 고치지 않는다 — 운동 화면은 시작할 때 얼린 목록(TrainingSession.plan)을 쓰니 일정을 고쳐도 열린 판에 안 닿는다.
 * 운동 중의 더하기 · 빼기 · 바꾸기는 운동 화면에서 한다. '운동 중'은 상태 바뀜 띠와 같은 판정(lib/report/state-notice.ts — 오늘 판이 ACTIVE).
 */
export const WORKING_OUT_ERROR = '운동 중에는 오늘 일정을 바꿀 수 없어요.';

/** 일정을 고친 뒤 — 트레이닝 · 홈을 다시 그린다 */
export async function afterPlanEdit(): Promise<void> {
  revalidatePath('/training');
  revalidatePath('/today');
}

/** 오늘 일정을 읽어 온다. 없으면 고칠 것도 없다. 오늘 판이 운동 중이면 working(세트 없이 열린 판은 지운다 — workingOutToday) */
export async function loadTodayPlan(db: Prisma.TransactionClient, userId: string) {
  const date = new Date(`${toDateKey(appNow())}T00:00:00.000Z`);
  const setup = await db.dailyTrainingSetup.findUnique({
    where: { userId_date: { userId, date } },
    select: { plan: true },
  });
  const working = await workingOutToday(userId, date, db);
  return { date, plan: readDailyPlan(setup?.plan), working };
}

/** 고친 일정을 통째로 저장한다 — picks 와 함께 뺀 기록(swaps)도 같은 줄에 실리게(P2) */
export async function saveTodayPlan(db: Prisma.TransactionClient, userId: string, date: Date, next: DailyPlan) {
  await db.dailyTrainingSetup.update({
    where: { userId_date: { userId, date } },
    data: { plan: next as unknown as Prisma.InputJsonValue },
  });
}

/**
 * 오늘 목록에서 운동 하나를 뺀다.
 *
 * 이미 완료 표시를 해 둔 운동이면 그 표시도 함께 지운다. 목록에서 뺐다는 것은
 * "오늘 한 일이 아니다"라는 뜻인데, 완료 기록만 남으면 부하 계산에는 한 것으로
 * 잡히고 목록에는 없는 어긋난 상태가 된다. 다시 넣고 다시 체크하면 된다.
 */
export async function removeFromTodayPlanTx(tx: Prisma.TransactionClient, userId: string, exerciseId: string): Promise<PlanEditResult> {
  const { date, plan, working } = await loadTodayPlan(tx, userId);
  if (working) return { error: WORKING_OUT_ERROR };
  if (!plan) return { error: '오늘 만들어 둔 일정이 없어요.' };

  const picks = plan.picks.filter((p) => p.exerciseId !== exerciseId);
  const inPicks = picks.length !== plan.picks.length;

  /*
   * 같은 운동이 오늘의 암케어나 내 암케어 루틴에도 있으면 체크는 남긴다. 운동 기록은 운동·날짜마다 한 줄이라 두 화면이
   * 같은 줄을 쓴다 — 여기서 지우면 암케어에서 한 체크까지 사라진다. 일정에서 뺀 것은 일정의 일이다.
   */
  const armcare = await tx.dailyArmcare.findUnique({
    where: { userId_date: { userId, date } },
    select: { plan: true },
  });
  const myRoutines = await tx.userArmcareRoutine.findMany({
    where: { userId },
    select: { items: true },
  });
  const inArmcare =
    readArmcareRoutine(armcare?.plan)?.items.some((it) => it.exerciseId === exerciseId) ||
    myRoutines.some((r) => readRoutineItems(r.items).some((it) => it.exerciseId === exerciseId));

  /*
   * 일정에는 없는데 오늘 체크해 목록에 도로 든 운동(lib/report/today-data.ts 의 strays) — 빼기는 그 체크를 푸는 것이다.
   * 예전에는 일정에 없다고 '오늘 목록에 없는 운동입니다'만 떠서 ✕ 가 늘 안 먹었다.
   */
  if (!inPicks) {
    if (inArmcare) return { error: '암케어에서 한 체크라 여기서는 뺄 수 없어요.' };
    const res = await tx.userExerciseLog.deleteMany({
      where: { userId, date, exerciseId },
    });
    if (res.count === 0) return { error: '오늘 목록에 없는 운동이에요.' };
    return { ok: true };
  }

  if (!inArmcare) {
    await tx.userExerciseLog.deleteMany({
      where: { userId, date, exerciseId },
    });
  }
  /*
   * 뺐다는 사실은 일정의 swaps 에 남긴다(P2, lib/report/plan-swaps.ts) — 다음 추천이 '두 번 이상 뺀 운동'을 뒤로 민다.
   * 같은 날 같은 운동을 다시 더해도(addToTodayPlan) 이 줄은 지우지 않는다 — 마음을 바꿨어도 한 번은 거절한 것이다.
   */
  const removed = plan.picks.find((p) => p.exerciseId === exerciseId);
  await saveTodayPlan(
    tx,
    userId,
    date,
    withSwaps({ ...plan, picks }, [
      {
        from: exerciseId,
        to: null,
        kind: 'remove',
        where: 'plan',
        ...(removed ? { slot: removed.slot } : {}),
        at: appNow().toISOString(),
      },
    ])
  );
  return { ok: true };
}

/**
 * 오늘 목록에 운동 하나를 더한다.
 *
 * 안전 필터를 통과했는지 여기서 따지지 않는다. 통과하지 못한 운동을 넣으면
 * 화면이 그 사실을 표시하고, 하고 말고는 본인이 정한다. 통증이 있는 날에는
 * 애초에 목록 자체가 안 나오므로 여기까지 오지 않는다.
 */
export async function addToTodayPlanTx(tx: Prisma.TransactionClient, userId: string, exerciseId: string): Promise<PlanEditResult> {
  const { date, plan, working } = await loadTodayPlan(tx, userId);
  if (working) return { error: WORKING_OUT_ERROR };
  if (!plan) return { error: '오늘 만들어 둔 일정이 없어요.' };
  const existing = plan.picks.find((p) => p.exerciseId === exerciseId);
  if (existing?.manual) {
    return { error: '이미 오늘 목록에 있어요.' };
  }
  /*
   * 저장된 자동 고름인데 몸 상태가 바뀌어 화면에서 빠진 것(lib/report/today-data.ts planned — 안전하지 않고 · 안 했고 · 직접 넣지 않은 고름)을
   * 다시 넣으면, 새로 붙이지 않고 그 자리를 직접 넣은 것으로 바꾼다. 예전엔 '이미 있어요'로 막혀 다시 넣을 길이 없었다(목록에 안 보이는데).
   */
  if (existing) {
    await saveTodayPlan(tx, userId, date, {
      ...plan,
      picks: plan.picks.map((p) => (p.exerciseId === exerciseId ? { ...p, manual: true } : p)),
    });
    return { ok: true };
  }

  const exercise = await tx.exerciseVideo.findUnique({
    where: { id: exerciseId },
    select: { id: true, category: true, intensity: true, bodyParts: true },
  });
  if (!exercise) return { error: '없는 운동이에요.' };

  /*
   * 자기 구간에 넣는다. 맨 뒤에 붙이면 워밍업을 더했는데 암케어 뒤에 오게
   * 되어, 위에서 아래로 따라 하는 순서가 뜻을 잃는다.
   */
  const slot = slotForTheme(exercise, plan.theme.key);
  await saveTodayPlan(tx, userId, date, {
    ...plan,
    picks: [...plan.picks, { exerciseId, slot, manual: true }],
  });
  return { ok: true };
}
