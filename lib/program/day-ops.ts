import 'server-only';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { appNow } from '@/lib/clock';
import { prisma } from '@/lib/prisma';
import { activeProgram } from '@/lib/program/load';
import { parseProgram } from '@/lib/program/program';
import { readFrozenPlan } from '@/lib/workout/session-plan';
import type { TxOp } from '@/lib/tx-op';

/**
 * 근력 프로그램의 건너뛰기 · 그만두기를 쓰기 하나로(2026-12-11 COACH-AUDIT-FIX 11) — 트레이닝 화면(app/actions/program.ts)과 코치 카드
 * (lib/coach/assist.ts)가 같은 검사 · 같은 쓰기를 쓴다. 쓰기는 받은 tx 로만(조건부 갱신의 줄 수로 커밋 때 다시 본다), 화면 다시 그리기는 커밋 뒤.
 */

type Result = { ok: true } | { error: string };

const NO_PROGRAM = '진행 중인 프로그램이 없어요.';
const OPEN_DAY = '운동 중인 날은 건너뛸 수 없어요. 먼저 마치거나 그만둬 주세요.';
const afterProgram = async () => revalidatePath('/training');

/** 그만두기(§13-16) — 이 판은 끝, 기록은 남는다. 진행 중인 것이 없으면 커밋 때 줄 수로 안다 */
export function prepareStopProgram(userId: string): TxOp<Result> {
  return {
    write: async (tx) => {
      const moved = await tx.userTrainingProgram.updateMany({
        where: { userId, status: 'active' },
        data: { status: 'stopped', endedAt: appNow(), endReason: 'stopped' },
      });
      return moved.count === 0 ? { error: NO_PROGRAM } : { ok: true };
    },
    after: afterProgram,
  };
}

/** 이 날 건너뛰기(§13-16) — 건너뜀으로 세고 다음 일차로. 마지막 일차를 넘으면 끝 */
export async function prepareSkipProgramDay(userId: string, day: number): Promise<TxOp<Result> | { error: string }> {
  const row = await activeProgram(userId);
  if (!row) return { error: NO_PROGRAM };
  const total = parseProgram(row.programKey)?.totalDays;
  if (total == null) return { error: '이 프로그램은 더 이어 갈 수 없어요. 새로 골라 주세요.' };
  /*
   * 그 일차의 판이 열려 있으면 건너뛰지 않는다 — 넘겨 버리면 판은 nextDay 가 안 맞아 일차를 못 넘기고(lib/program/advance.ts)
   * 그날은 '건너뜀'으로 셈됐다(2026-10-16 점검 A4). 마치거나 그만둔 뒤에 건너뛴다. 커밋 때 tx 로 한 번 더 본다.
   */
  const openOnDay = async (db: Prisma.TransactionClient) => {
    const open = await db.trainingSession.findFirst({
      where: { userId, status: 'ACTIVE' },
      select: { plan: true },
    });
    const openProgram = open ? readFrozenPlan(open.plan)?.program : null;
    return !!openProgram && openProgram.key === row.programKey && openProgram.day === day;
  };
  if (await openOnDay(prisma)) return { error: OPEN_DAY };
  return {
    write: async (tx) => {
      if (await openOnDay(tx)) return { error: OPEN_DAY };
      /* 화면이 본 일차일 때만 — 두 번 눌러도 한 번 */
      const moved = await tx.userTrainingProgram.updateMany({
        where: { id: row.id, status: 'active', nextDay: day },
        data: { nextDay: { increment: 1 }, skippedDays: { increment: 1 } },
      });
      if (moved.count === 0) return { error: '이미 넘어간 날이에요. 화면을 새로 열어 주세요.' };
      if (day >= total) {
        await tx.userTrainingProgram.update({
          where: { id: row.id },
          data: { status: 'done', endedAt: appNow(), endReason: 'done' },
        });
      }
      return { ok: true };
    },
    after: afterProgram,
  };
}
