import type { Prisma, PrismaClient } from '@prisma/client';
import { localPartsOf } from '@/lib/coach/proactive-time';
import { categoryFor, parsePrefs, type Category } from '@/lib/notification-center';
import type { NotifyKind } from '@/lib/notify-rules';

export type NotifyInput = {
  kind: NotifyKind;
  title: string;
  body?: string;
  link?: string;
  category?: Category;
  eventKey?: string;
  revision?: string;
  topic?: string;
  actionKey?: string;
  /** Server-only eligibility check. Runs under the same per-owner lock as every center write. */
  confirm?: (tx: Prisma.TransactionClient) => Promise<boolean>;
  /** Only real, same-day changes/cancellations can override quiet hours. */
  urgentDate?: string;
  /** Group matching activity for ten minutes, preserving a separate arrival for bulk snapshots. */
  group?: boolean;
  /** A fixed, reviewed label only. Never populate this from a form, message or record. */
  previewTitle?: string;
};
export type DeliveryPreference = { value: unknown; focusUntil: Date | null };
const minutesOf = (hhmm: string) =>
  Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function deliveryPolicy(
  row: DeliveryPreference | null,
  category: Category,
  now: Date,
  topic?: string,
  urgentDate?: string
) {
  const p = parsePrefs(row?.value);
  const local = localPartsOf(now, p.zone);
  const from = minutesOf(p.start),
    to = minutesOf(p.end);
  const quiet =
    p.quiet &&
    (from > to
      ? local.minutes >= from || local.minutes < to
      : local.minutes >= from && local.minutes < to);
  const urgent =
    category === 'team' && p.urgent && !!urgentDate && local.date === urgentDate;
  const paused = !!p.pauseUntil && Date.parse(p.pauseUntil) > now.getTime();
  const focused = p.workout && !!row?.focusUntil && row.focusUntil > now;
  const muted =
    paused || (!!topic && p.muted.includes(topic)) || ((quiet || focused) && !urgent);
  const mode = p.modes[category];
  return {
    mode: mode === 'push' && muted ? ('inbox' as const) : mode,
    sound: p.sound,
    preview: p.preview,
    urgent,
  };
}

/** Coach has its own existing timed, privacy and consent gates. The center can only narrow them. */
export function coachDelivery(row: DeliveryPreference | null, now: Date) {
  return row
    ? deliveryPolicy(row, 'coach', now)
    : { mode: 'push' as const, sound: true, preview: false, urgent: false };
}

export function topicOf(link?: string) {
  const post = /^\/community\/([\w-]{1,128})(?:[/?#]|$)/.exec(link ?? '');
  if (post) return 'post:' + post[1];
  if (!link?.startsWith('/org/open?')) return undefined;
  const org = new URLSearchParams(link.slice(link.indexOf('?') + 1)).get('org');
  return org && /^[\w-]{1,64}$/.test(org) ? 'team:' + org : undefined;
}

const privateCopy: Record<NotifyKind, string> = {
  chat: '새 메시지가 도착했습니다.',
  listing: '장터에 새 소식이 있습니다.',
  booking: '레슨 예약에 새 소식이 있습니다.',
  venue: '연습장 예약에 새 소식이 있습니다.',
  community: '커뮤니티에 새 소식이 있습니다.',
  lesson: '레슨에 새 소식이 있습니다.',
  team: '소속 팀에서 새 소식이 도착했습니다.',
  record: '기록에서 확인할 소식이 있습니다.',
  coach: '코치에게 새 소식이 있습니다.',
  service: '고객센터에 새 소식이 있습니다.',
  mechanics: '동작 분석에서 확인할 소식이 있습니다.',
  training: '트레이닝에서 확인할 소식이 있습니다.',
  care: '오늘 확인할 소식이 있습니다.',
};
export function pushCopy(input: NotifyInput, preview: boolean) {
  return {
    title: (preview && input.previewTitle) || privateCopy[input.kind],
    body: '',
  };
}

type Ticket = { status?: unknown; id?: unknown };
export function ticketSummary(raw: unknown, expected: number, now: Date) {
  const empty = {
    pending: [] as string[],
    accepted: 0,
    rejected: 0,
    unknown: expected,
    requestedAt: now.toISOString(),
  };
  if (!Array.isArray(raw) || raw.length !== expected) return empty;
  const tickets: Ticket[] = raw;
  const pending = tickets.flatMap((t) =>
    t?.status === 'ok' && typeof t.id === 'string' && /^[\w-]{1,128}$/.test(t.id)
      ? [t.id]
      : []
  );
  if (new Set(pending).size !== pending.length) return empty;
  const accepted = tickets.filter((t) => t?.status === 'ok').length;
  const rejected = tickets.filter((t) => t?.status === 'error').length;
  return {
    ...empty,
    pending,
    accepted,
    rejected,
    unknown: expected - accepted - rejected,
  };
}

const GROUP_MS = 10 * 60_000;
const isoVersion = (s: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s);

export async function lockNotificationOwner(
  tx: Prisma.TransactionClient,
  userId: string
) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}),hashtext('notification-center'))::text`;
}

export async function notificationClock(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<
    { now: Date }[]
  >`SELECT date_trunc('milliseconds',clock_timestamp() AT TIME ZONE 'UTC') AS "now"`;
  return row.now;
}

/** Serialize per account and cause. Never rewrite a row targeted by an older read/delete snapshot. */
export async function storeDelivery(
  db: PrismaClient,
  userId: string,
  input: NotifyInput,
  clock?: Date
) {
  const { kind, body, link, revision, group, actionKey } = input;
  const category = input.category ?? categoryFor(kind);
  const topic = input.topic ?? topicOf(link);
  const eventKey =
    input.eventKey ??
    (group ? 'group:' + kind + ':' + link + ':' + input.title : undefined);
  return db.$transaction(async (tx) => {
    await lockNotificationOwner(tx, userId);
    if (input.confirm && !(await input.confirm(tx))) return null;
    const now = clock ?? (await notificationClock(tx));
    const preference = await tx.notificationPreference.findUnique({
      where: { userId },
    });
    const policy = deliveryPolicy(preference, category, now, topic, input.urgentDate);
    let title = input.title;
    let push = policy.mode === 'push';
    if (eventKey) {
      const identity = { userId, eventKey };
      // Include deleted and superseded rows in the rate cap; deletion never re-arms a request.
      if (
        eventKey.startsWith('sync:') &&
        (await tx.notification.findFirst({
          where: { ...identity, createdAt: { gt: new Date(+now - 6 * 3_600_000) } },
          select: { id: true },
        }))
      )
        return null;
      if (revision) {
        const repeat = await tx.notification.findFirst({
          where: {
            ...identity,
            revision: isoVersion(revision) ? { gte: revision } : revision,
          },
          select: { id: true },
        });
        if (repeat) return null;
      }
      const active = { ...identity, supersededAt: null };
      if (group) {
        const since = new Date(+now - GROUP_MS);
        const prev = await tx.notification.findFirst({
          where: { ...active, deletedAt: null, readAt: null, createdAt: { gt: since } },
          select: { id: true },
        });
        if (prev) {
          push = false;
          const ended = await tx.notification.findFirst({
            where: {
              ...identity,
              createdAt: { gt: since },
              OR: [{ readAt: { not: null } }, { deletedAt: { not: null } }],
            },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true },
          });
          const count = await tx.notification.count({
            where: {
              ...identity,
              deletedAt: null,
              readAt: null,
              createdAt: { gt: ended?.createdAt ?? since },
            },
          });
          title += ' · ' + (count + 1) + '건';
        }
        if (prev)
          await tx.notification.updateMany({
            where: { ...active, id: prev.id },
            data: { supersededAt: now },
          });
      } else {
        await tx.notification.updateMany({
          where: active,
          data: { supersededAt: now },
        });
      }
    }
    if (policy.mode === 'off') return null;
    const row = await tx.notification.create({
      data: {
        userId,
        kind,
        title,
        body,
        link,
        category,
        eventKey,
        revision,
        topic,
        actionKey,
        createdAt: now,
      },
      select: { id: true },
    });
    return { id: row.id, push, category, topic };
  });
}

/** A pinned notice is not an acknowledgement request. Only the new-notice form may opt in. */
export function canRequestNotice(kind: string, id: string, request: unknown) {
  return kind === 'TEAM' && !id && request === 'on';
}

export async function noticeRecipients(
  db: Prisma.TransactionClient,
  orgId: string,
  noticeId: string,
  authorId: string,
  memberId?: string
) {
  const players = await db.orgMember.findMany({
    where: {
      id: memberId,
      orgId,
      org: { kind: 'TEAM', notices: { some: { id: noticeId, authorId } } },
      role: 'PLAYER',
      status: 'ACTIVE',
      userId: { not: authorId },
    },
    select: { id: true, userId: true },
  });
  return players.flatMap((p) =>
    p.userId ? [{ userId: p.userId, memberId: p.id }] : []
  );
}

/** Fanout can outlive the original membership, unread state or notice itself. */
export async function noticeStillDue(
  tx: Prisma.TransactionClient,
  recipient: {
    orgId: string;
    noticeId: string;
    authorId: string;
    memberId: string;
    userId: string;
  }
) {
  const { orgId, noticeId, authorId, memberId, userId } = recipient;
  const [current] = await noticeRecipients(tx, orgId, noticeId, authorId, memberId);
  if (current?.userId !== userId) return false;
  return !(await tx.orgNoticeRead.findUnique({
    where: { noticeId_memberId: { noticeId, memberId } },
    select: { readAt: true },
  }));
}

/** Only off-screen, still-current requests may generate a new status notification. */
export function waitingOutcome(
  userId: string,
  jobId: string,
  job: { requestedBy: string; jobId: string; status: string } | null,
  remote: string,
  resultReady: boolean
) {
  if (
    !job ||
    job.requestedBy !== userId ||
    job.jobId !== jobId ||
    !['running', 'queued'].includes(job.status)
  )
    return 'remove';
  if (remote === 'failed') return 'failure';
  return remote === 'done' && resultReady ? 'ready' : 'wait';
}
