'use server';

import { allowFeature } from '@/lib/release-gate';
import { appNow } from '@/lib/clock';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/dal';
import { toDateKey } from '@/lib/pitch-stats';
import { readDailyPlan, type DailyPlan } from '@/lib/report/daily-plan';
import { withSwaps } from '@/lib/report/plan-swaps';
import { slotForTheme } from '@/lib/report/theme';
import { readArmcareRoutine } from '@/lib/armcare/routine';
import { readRoutineItems } from '@/lib/armcare/my-routines';
import { loadTodayCore } from '@/lib/report/today-data';
import { selectCandidates } from '@/lib/report/prescription';

/**
 * 오늘 일정에서 운동을 빼고 더한다.
 *
 * 만들어 준 목록을 그대로 하는 사람은 없다. 오늘은 어깨가 뻐근해서 벤치를
 * 빼고 싶고, 팀에서 하던 운동을 하나 넣고 싶다. 그때마다 일정을 통째로 다시
 * 만들게 하면 이미 체크해 둔 것까지 날아간다.
 *
 * 여기서는 저장해 둔 일정(DailyTrainingSetup.plan)의 picks 만 고친다. 테마도
 * 시간 배분도 그대로 둔다 — 사용자가 바꾸겠다고 한 것은 목록이지 그날의
 * 성격이 아니다.
 */

type Result = { ok: true } | { error: string };

/**
 * 운동 중에는 일정을 고치지 않는다 — 운동 화면은 시작할 때 얼린 목록(TrainingSession.plan)을 쓰니 일정을 고쳐도 열린 판에 안 닿는다.
 * 운동 중의 더하기 · 빼기 · 바꾸기는 운동 화면에서 한다. '운동 중'은 상태 바뀜 띠와 같은 판정(lib/report/state-notice.ts — 오늘 판이 ACTIVE).
 */
const WORKING_OUT_ERROR = '운동 중에는 오늘 일정을 바꿀 수 없어요.';

/** 오늘 일정을 읽어 온다. 없으면 고칠 것도 없다. 오늘 판이 운동 중이면 working */
async function loadToday(userId: string) {
  const date = new Date(`${toDateKey(appNow())}T00:00:00.000Z`);
  const [setup, session] = await Promise.all([
    prisma.dailyTrainingSetup.findUnique({
      where: { userId_date: { userId, date } },
      select: { plan: true },
    }),
    prisma.trainingSession.findUnique({
      where: { userId_date: { userId, date } },
      select: { status: true },
    }),
  ]);
  return { date, plan: readDailyPlan(setup?.plan), working: session?.status === 'ACTIVE' };
}

/** 고친 일정을 통째로 저장한다 — picks 와 함께 뺀 기록(swaps)도 같은 줄에 실리게(P2) */
async function savePlan(userId: string, date: Date, next: DailyPlan) {
  await prisma.dailyTrainingSetup.update({
    where: { userId_date: { userId, date } },
    data: { plan: next as unknown as Prisma.InputJsonValue },
  });
  revalidatePath('/training');
  revalidatePath('/today');
}

/**
 * 오늘 목록에서 운동 하나를 뺀다.
 *
 * 이미 완료 표시를 해 둔 운동이면 그 표시도 함께 지운다. 목록에서 뺐다는 것은
 * "오늘 한 일이 아니다"라는 뜻인데, 완료 기록만 남으면 부하 계산에는 한 것으로
 * 잡히고 목록에는 없는 어긋난 상태가 된다. 다시 넣고 다시 체크하면 된다.
 */
export async function removeFromTodayPlan(exerciseId: string): Promise<Result> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };

  const { date, plan, working } = await loadToday(user.id);
  if (working) return { error: WORKING_OUT_ERROR };
  if (!plan) return { error: '오늘 만들어 둔 일정이 없어요.' };

  const picks = plan.picks.filter((p) => p.exerciseId !== exerciseId);
  const inPicks = picks.length !== plan.picks.length;

  /*
   * 같은 운동이 오늘의 암케어나 내 암케어 루틴에도 있으면 체크는 남긴다. 운동 기록은 운동·날짜마다 한 줄이라 두 화면이
   * 같은 줄을 쓴다 — 여기서 지우면 암케어에서 한 체크까지 사라진다. 일정에서 뺀 것은 일정의 일이다.
   */
  const [armcare, myRoutines] = await Promise.all([
    prisma.dailyArmcare.findUnique({
      where: { userId_date: { userId: user.id, date } },
      select: { plan: true },
    }),
    prisma.userArmcareRoutine.findMany({
      where: { userId: user.id },
      select: { items: true },
    }),
  ]);
  const inArmcare =
    readArmcareRoutine(armcare?.plan)?.items.some(
      (it) => it.exerciseId === exerciseId
    ) ||
    myRoutines.some((r) =>
      readRoutineItems(r.items).some((it) => it.exerciseId === exerciseId)
    );

  /*
   * 일정에는 없는데 오늘 체크해 목록에 도로 든 운동(lib/report/today-data.ts 의 strays) — 빼기는 그 체크를 푸는 것이다.
   * 예전에는 일정에 없다고 '오늘 목록에 없는 운동입니다'만 떠서 ✕ 가 늘 안 먹었다.
   */
  if (!inPicks) {
    if (inArmcare) return { error: '암케어에서 한 체크라 여기서는 뺄 수 없어요.' };
    const res = await prisma.userExerciseLog.deleteMany({
      where: { userId: user.id, date, exerciseId },
    });
    if (res.count === 0) return { error: '오늘 목록에 없는 운동이에요.' };
    revalidatePath('/training');
    revalidatePath('/today');
    return { ok: true };
  }

  if (!inArmcare) {
    await prisma.userExerciseLog.deleteMany({
      where: { userId: user.id, date, exerciseId },
    });
  }
  /*
   * 뺐다는 사실은 일정의 swaps 에 남긴다(P2, lib/report/plan-swaps.ts) — 다음 추천이 '두 번 이상 뺀 운동'을 뒤로 민다.
   * 같은 날 같은 운동을 다시 더해도(addToTodayPlan) 이 줄은 지우지 않는다 — 마음을 바꿨어도 한 번은 거절한 것이다.
   */
  const removed = plan.picks.find((p) => p.exerciseId === exerciseId);
  await savePlan(
    user.id,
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
export async function addToTodayPlan(exerciseId: string): Promise<Result> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };

  const { date, plan, working } = await loadToday(user.id);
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
    await savePlan(user.id, date, {
      ...plan,
      picks: plan.picks.map((p) => (p.exerciseId === exerciseId ? { ...p, manual: true } : p)),
    });
    return { ok: true };
  }

  const exercise = await prisma.exerciseVideo.findUnique({
    where: { id: exerciseId },
    select: { id: true, category: true, intensity: true, bodyParts: true },
  });
  if (!exercise) return { error: '없는 운동이에요.' };

  /*
   * 자기 구간에 넣는다. 맨 뒤에 붙이면 워밍업을 더했는데 암케어 뒤에 오게
   * 되어, 위에서 아래로 따라 하는 순서가 뜻을 잃는다.
   */
  const slot = slotForTheme(exercise, plan.theme.key);
  await savePlan(user.id, date, {
    ...plan,
    picks: [...plan.picks, { exerciseId, slot, manual: true }],
  });
  return { ok: true };
}

/**
 * 운동 시작 전에 오늘 일정의 운동 하나를 다른 운동으로 바꾼다(2026-11-29 김민 — 예전엔 운동을 시작해야 바꿀 수 있었다).
 * 그 자리(구간)를 이어받고 직접 넣은 것으로 둔다. 바꾼 사실은 swaps 에 남긴다(운동 중 교체와 같은 kind 'replace').
 * 이미 완료 체크한 운동은 바꾸지 않는다 — 한 기록이 목록에서 사라진다. 몸 상태에 맞지 않는 운동도 막지 않는다(운동 중 교체와 같다, 2026-10-19).
 */
export async function swapInTodayPlan(fromId: string, toId: string): Promise<Result> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };
  const { date, plan, working } = await loadToday(user.id);
  if (working) return { error: WORKING_OUT_ERROR };
  if (!plan) return { error: '오늘 만들어 둔 일정이 없어요.' };
  const from = plan.picks.find((p) => p.exerciseId === fromId);
  if (!from) return { error: '오늘 목록에 없는 운동이에요.' };
  if (plan.picks.some((p) => p.exerciseId === toId)) return { error: '이미 오늘 목록에 있는 운동이에요.' };
  const done = await prisma.userExerciseLog.findFirst({
    where: { userId: user.id, date, exerciseId: fromId, completed: true },
    select: { exerciseId: true },
  });
  if (done) return { error: '이미 완료한 운동은 바꿀 수 없어요. 체크를 풀고 바꿔 주세요.' };
  const core = await loadTodayCore(user, appNow());
  const to = core.library.find((ex) => ex.id === toId);
  if (!to) return { error: '운동을 찾을 수 없어요.' };
  if (selectCandidates({ facts: core.facts, plan: core.plan, library: [to] }).halted) {
    return { error: '최근 통증 기록이 있는데 오늘 체크인이 없어 운동을 바꿀 수 없어요. 체크인을 먼저 남겨 주세요.' };
  }
  await savePlan(
    user.id,
    date,
    withSwaps(
      { ...plan, picks: plan.picks.map((p) => (p.exerciseId === fromId ? { exerciseId: toId, slot: from.slot, manual: true } : p)) },
      [{ from: fromId, to: toId, kind: 'replace', where: 'plan', slot: from.slot, at: appNow().toISOString() }]
    )
  );
  return { ok: true };
}
