import 'server-only';
import { prisma } from '@/lib/prisma';
import { notify, notifyMany, type NotifyInput } from '@/lib/notify';
import type { Prisma } from '@prisma/client';

/**
 * 팀 · 레슨장 알림 받는 사람(계약 9-6 ③-1) — 서버 동작 파일이 아니다(권한을 확인한 서버 코드만 부른다).
 * 일정은 그 일정의 선수, 메뉴는 그 메뉴의 선수, 공유 바꿈 · 나감은 대표 · 코치. 앱에 연결된(계정 있는) 활동 선수만 받는다.
 */

type CalendarTarget = { id: string; memberId: string | null };
type Recipient = { memberId: string; userId: string };

/** Read the event, frozen roster, lesson and active account together. Empty frozen rosters stay empty. */
export async function eventPlayerUsers(
  orgId: string, event: CalendarTarget, planMembers?: readonly string[],
  revision?: string, db: Prisma.TransactionClient = prisma, userId?: string,
): Promise<Recipient[]> {
  const people = await db.$queryRaw<Recipient[]>`
    SELECT p.id AS "memberId", p."userId"
    FROM "OrgEvent" e JOIN "OrgMember" p ON p."orgId"=e."orgId"
    WHERE e.id=${event.id} AND e."orgId"=${orgId}
      AND e."memberId" IS NOT DISTINCT FROM ${event.memberId}::text
      AND (${revision ?? null}::text IS NULL OR e."updatedAt"=${revision ?? null}::timestamp)
      AND p.role='PLAYER' AND p.status='ACTIVE' AND p."userId" IS NOT NULL
      AND (${userId ?? null}::text IS NULL OR p."userId"=${userId ?? null})
      AND (e."memberId" IS NULL OR e."memberId"=p.id)
      AND (e."rosterAt" IS NULL OR EXISTS (
        SELECT 1 FROM "OrgEventAttendee" a WHERE a."eventId"=e.id AND a."memberId"=p.id
      ))`;
  return planMembers?.length ? people.filter((p) => planMembers.includes(p.memberId)) : people;
}

/** Retire stale details without sending the new title, date or deep link to former recipients. */
export async function retireEventNotifications(id: string, revision: string, keep: string[] = []) {
  await prisma.notification.updateMany({
    where: { eventKey: `event:${id}`, revision: { lt: revision }, userId: { notIn: keep }, supersededAt: null },
    data: { supersededAt: new Date() },
  });
}

async function fanout(recipients: Recipient[], input: NotifyInput, eligible: (tx: Prisma.TransactionClient, person: Recipient) => Promise<boolean>) {
  const people = [...new Map(recipients.map((p) => [p.userId, p])).values()];
  for (let i = 0; i < people.length; i += 8)
    await Promise.all(people.slice(i, i + 8).map((p) => notify(p.userId, {
      ...input,
      confirm: async (tx) => (await eligible(tx, p)) && (!input.confirm || await input.confirm(tx)),
    })));
}

export async function notifyEventPlayers(orgId: string, event: CalendarTarget, input: NotifyInput, planMembers?: readonly string[]): Promise<void> {
  const people = await eventPlayerUsers(orgId, event, planMembers, input.revision);
  if (input.revision) await retireEventNotifications(event.id, input.revision, people.map((p) => p.userId));
  await fanout(people, input, async (tx, p) =>
    (await eventPlayerUsers(orgId, event, planMembers, input.revision, tx, p.userId)).some((r) => r.memberId === p.memberId));
}

/** The event and attendance rows have been removed. Revalidate the captured member/account pairs. */
export async function notifyRemovedEventPlayers(orgId: string, id: string, recipients: Recipient[], input: NotifyInput) {
  await retireEventNotifications(id, 'removed');
  await fanout(recipients, input, async (tx, p) => !!(await tx.orgMember.findFirst({
    where: { id: p.memberId, orgId, userId: p.userId, role: 'PLAYER', status: 'ACTIVE' },
    select: { id: true },
  })));
}

/** 대표 · 코치 — 조직 주인과 활동 중인 대표 · 코치 줄 */
export async function notifyCoaches(orgId: string, input: NotifyInput): Promise<void> {
  const [org, staff] = await Promise.all([
    prisma.org.findUnique({ where: { id: orgId }, select: { ownerId: true } }),
    prisma.orgMember.findMany({ where: { orgId, role: { in: ['MASTER', 'STAFF'] }, status: 'ACTIVE', userId: { not: null } }, select: { userId: true } }),
  ]);
  await notifyMany([org?.ownerId, ...staff.map((s) => s.userId)].filter((x): x is string => !!x), input);
}

/** '10월 28일(화) 19:00 훈련' — 알림 본문 한 줄 */
export function eventLine(e: { date: Date; time: string | null; title: string }): string {
  const d = e.date;
  const wd = ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${wd})${e.time ? ` ${e.time}` : ''} ${e.title}`;
}
