import 'server-only';
import { nonProgramLogFilter } from '@/lib/armcare/today';
import { prisma } from '@/lib/prisma';
import { shiftDateKey } from '@/lib/pitch-stats';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';

export type ArmcareHistoryItem = { on: string; title: string; amount: string };

/** 과거에 수행한 보류 운동도 기록으로는 보존한다. 다시 하기 링크나 건강 점수로 바꾸지 않는다. */
export async function loadArmcareHistory(
  userId: string,
  todayKey: string
): Promise<ArmcareHistoryItem[]> {
  const range = { gte: dbDate(shiftDateKey(todayKey, -13)), lte: dbDate(todayKey) };
  const [keepLog, rows] = await Promise.all([
    nonProgramLogFilter(prisma, userId, range.gte, range.lte),
    prisma.userExerciseLog.findMany({
      where: {
        userId,
        completed: true,
        date: range,
        exercise: { category: '암케어' },
      },
      select: {
        date: true,
        exerciseId: true,
        setsDone: true,
        repsDone: true,
        holdSecondsDone: true,
        exercise: { select: { title: true } },
      },
      orderBy: [{ date: 'desc' }, { exerciseId: 'asc' }],
    }),
  ]);
  return rows.filter(keepLog).slice(0, 20).map((r) => ({
    on: keyOfDbDate(r.date),
    title: r.exercise.title,
    amount:
      r.setsDone != null && (r.repsDone != null || r.holdSecondsDone != null)
        ? `${r.setsDone}세트 × ${r.repsDone != null ? `${r.repsDone}회` : `${r.holdSecondsDone}초`}`
        : r.setsDone != null ? r.setsDone + '세트 완료' : '수행 체크 · 실제 양 미기록',
  }));
}
