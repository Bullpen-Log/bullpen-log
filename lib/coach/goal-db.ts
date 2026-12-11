import 'server-only';
import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { toDateKey } from '@/lib/pitch-stats';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import type { CoachGoalState, GoalLog } from '@/lib/coach/goal';

/** 정한 목표 읽기(자비스 2단계) — 대화 · 목표 카드(app/actions/coach-chat.ts) · 먼저 말 걸기(lib/coach/nudge-send.ts)가 같이 쓴다 */
export type GoalRow = Awaited<ReturnType<typeof prisma.coachGoal.findUnique>>;

/** DB 줄 → 순수 상태(날짜는 한국 날짜) */
export function goalStateOf(row: GoalRow): CoachGoalState | null {
  if (!row) return null;
  return {
    what: row.what,
    trigger: row.trigger === '불펜' || row.trigger === '라이브' || row.trigger === '경기' ? row.trigger : null,
    checkOn: keyOfDbDate(row.checkOn),
    watchFrom: keyOfDbDate(row.watchFrom),
    status: row.status === 'done' || row.status === 'dropped' ? row.status : 'open',
    feel: row.feel === 'good' || row.feel === 'meh' || row.feel === 'bad' ? row.feel : null,
    result: row.result,
    setOn: toDateKey(row.setAt),
    laterOn: row.laterOn ? keyOfDbDate(row.laterOn) : null,
    answeredOn: row.answeredAt ? toDateKey(row.answeredAt) : null,
  };
}

/**
 * 정한 목표의 판(C15 후속) — 이어 묻기 카드가 본 그 목표 · 그 상태. 새 목표(정한 때) · 날 옮김 · [나중에] · 끝냄 · 지움이면 바뀐다.
 * 같은 줄을 다시 쓰므로(upsert) id 만으로는 못 가른다. 겉으로는 알 수 없는 짧은 글자(목표 글을 앱에 다시 보내지 않는다)
 */
export function goalVersionOf(row: NonNullable<GoalRow>): string {
  const parts = [row.id, row.setAt.toISOString(), row.what, row.trigger, keyOfDbDate(row.checkOn), keyOfDbDate(row.watchFrom), row.status, row.laterOn ? keyOfDbDate(row.laterOn) : null];
  return createHash('sha256').update(JSON.stringify(parts)).digest('base64url').slice(0, 22);
}

/** 읽은 그 판일 때만 바꾸는 조건(compare-and-set) — 목표의 모든 칸이 읽을 때와 같아야 한다 */
export function goalCasOf(row: NonNullable<GoalRow>): Prisma.CoachGoalWhereInput {
  return { userId: row.userId, id: row.id, setAt: row.setAt, what: row.what, trigger: row.trigger, checkOn: row.checkOn, watchFrom: row.watchFrom, status: row.status, laterOn: row.laterOn };
}

/** 목표 카드가 보는 투구 기록 — 정한 종류만, 지켜보기 시작한 날 ~ 오늘(날짜만 정한 목표면 빈 목록) */
export async function goalLogsOf(userId: string, goal: CoachGoalState, today: string): Promise<GoalLog[]> {
  if (!goal.trigger) return [];
  const rows = await prisma.pitchLog.findMany({
    where: { userId, date: { gte: dbDate(goal.watchFrom), lte: dbDate(today) }, sessionType: goal.trigger },
    select: { date: true, sessionType: true, pitchCount: true },
  });
  return rows.map((l) => ({ ...l, date: keyOfDbDate(l.date) }));
}
