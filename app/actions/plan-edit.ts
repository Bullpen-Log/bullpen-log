'use server';

import { allowFeature } from '@/lib/release-gate';
import { appNow } from '@/lib/clock';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/dal';
import { withSwaps } from '@/lib/report/plan-swaps';
import { loadTodayCore } from '@/lib/report/today-data';
import { selectCandidates } from '@/lib/report/prescription';
import { runTxOp } from '@/lib/tx-op';
import {
  WORKING_OUT_ERROR,
  addToTodayPlanTx,
  afterPlanEdit,
  loadTodayPlan,
  removeFromTodayPlanTx,
  saveTodayPlan,
} from '@/lib/report/plan-edit-ops';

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
 * 오늘 목록에서 운동 하나를 뺀다 — 규칙 · 쓰기는 lib/report/plan-edit-ops.ts(코치 카드와 같은 것), 트랜잭션 하나로 읽고 쓴다.
 * 이미 완료 표시를 해 둔 운동이면 그 표시도 함께 지운다(같은 운동이 오늘 암케어 · 내 루틴에 있으면 남긴다).
 */
export async function removeFromTodayPlan(exerciseId: string): Promise<Result> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };
  return runTxOp({ write: (tx) => removeFromTodayPlanTx(tx, user.id, exerciseId), after: afterPlanEdit });
}

/**
 * 만들어 둔 오늘 일정을 지운다(2026-12-12 김민) — 장비는 두고 직접 만든 일정의 운동 답도 함께 지운다.
 * 운동 중(세트를 남긴 열린 판)에는 막는다 — 운동 화면은 시작할 때 얼린 목록을 써서 지워도 운동과 어긋나기만 한다. 이미 한 체크 · 마친 기록은 그대로.
 */
export async function clearTodayPlan(): Promise<Result> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };
  return runTxOp({
    write: async (tx) => {
      const { date, plan, working } = await loadTodayPlan(tx, user.id);
      if (working) return { error: WORKING_OUT_ERROR };
      if (!plan) return { error: '오늘 만들어 둔 일정이 없어요.' };
      await tx.dailyTrainingSetup.update({
        where: { userId_date: { userId: user.id, date } },
        data: {
          plan: Prisma.DbNull, generatedAt: null,
          ...(plan.ownDaily ? { preferredWorkout: null, preferredParts: [] } : {}),
        },
      });
      return { ok: true as const };
    },
    after: afterPlanEdit,
  });
}

/**
 * 오늘 목록에 운동 하나를 더한다 — 규칙 · 쓰기는 lib/report/plan-edit-ops.ts(코치 카드와 같은 것), 트랜잭션 하나로 읽고 쓴다.
 * 안전 필터를 통과했는지 여기서 따지지 않는다(화면이 표시하고 본인이 정한다).
 */
export async function addToTodayPlan(exerciseId: string): Promise<Result> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };
  return runTxOp({ write: (tx) => addToTodayPlanTx(tx, user.id, exerciseId), after: afterPlanEdit });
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
  const { date, plan, working } = await loadTodayPlan(prisma, user.id);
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
  await saveTodayPlan(
    prisma,
    user.id,
    date,
    withSwaps(
      { ...plan, picks: plan.picks.map((p) => (p.exerciseId === fromId ? { exerciseId: toId, slot: from.slot, manual: true } : p)) },
      [{ from: fromId, to: toId, kind: 'replace', where: 'plan', slot: from.slot, at: appNow().toISOString() }]
    )
  );
  await afterPlanEdit();
  return { ok: true };
}
