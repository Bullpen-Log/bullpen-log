import 'server-only';
import type { Prisma } from '@prisma/client';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';

/**
 * 코치가 읽고 열 수 있는 팀 · 레슨 일정(COACH-V2-5000-R2) — 앱의 선수 화면(app/actions/app-team.ts loadMyTeam)과 같은 거름이다: 지금 들어 있는 조직의,
 * 취소하지 않은, 모두의 일정이거나 내 레슨인 것만. 예전에는 취소 글자를 잘못 견줘('cancelled') 취소한 훈련을 예정으로 읽었고, 같은 레슨장 다른 회원의
 * 개인 레슨까지 내 일정처럼 읽었다. 이름 · 메모 · 다른 회원은 돌려주지 않는다.
 */
export type TeamEvent = { id: string; orgId: string; memberId: string; player: boolean; date: string; time: string | null; kind: string };
export async function teamEventsOf(db: Pick<Prisma.TransactionClient, 'orgMember' | 'orgEvent'>, userId: string, from: string, to: string): Promise<TeamEvent[]> {
  const mine = await db.orgMember.findMany({ where: { userId, status: 'ACTIVE' }, select: { id: true, orgId: true, role: true } });
  if (!mine.length) return [];
  const rows = await db.orgEvent.findMany({
    where: { date: { gte: dbDate(from), lte: dbDate(to) }, status: { not: 'canceled' }, OR: mine.map((m) => ({ orgId: m.orgId, OR: [{ memberId: null }, { memberId: m.id }] })) },
    orderBy: [{ date: 'asc' }, { time: 'asc' }],
    select: { id: true, orgId: true, date: true, time: true, kind: true },
  });
  return rows.map((r) => {
    const m = mine.find((x) => x.orgId === r.orgId)!;
    return { ...r, date: keyOfDbDate(r.date), memberId: m.id, player: m.role === 'PLAYER' };
  });
}
