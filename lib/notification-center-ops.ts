import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient, Notification } from '@prisma/client';
import { INBOX_PAGE_SIZE } from '@/lib/notification-inbox';
import { serviceTimeZone } from '@/lib/time-zone';
import {
  categoryFor,
  parsePrefs,
  parseRequest,
  type CenterItem,
  type CenterFilter,
  type CenterResult,
  type CenterRequest,
} from '@/lib/notification-center';

type Tx = Prisma.TransactionClient;
type Where = Prisma.NotificationWhereInput;
const invalid = {
  ok: false as const,
  error: '알림을 새로고침하고 다시 시도해 주세요.',
};
const week = 7 * 86400000;
// Direct Coach messages have an independent read state in CoachMessage.
const general: Where = {
  OR: [{ kind: { not: 'coach' } }, { link: null }, { link: { not: '/coach-chat' } }],
};
const live = { deletedAt: null, supersededAt: null };
const count = (tx: Tx, userId: string) =>
  tx.notification.count({ where: { userId, ...live, ...general, readAt: null } });
const trash = (now: Date) => ({
  deletedAt: { gte: new Date(+now - week) },
  supersededAt: null,
});
type ItemRow = Pick<
  Notification,
  | 'id'
  | 'kind'
  | 'title'
  | 'body'
  | 'link'
  | 'readAt'
  | 'createdAt'
  | 'deletedAt'
  | 'actionKey'
  | 'category'
  | 'topic'
>;
const select = {
  id: true,
  kind: true,
  title: true,
  body: true,
  link: true,
  readAt: true,
  createdAt: true,
  deletedAt: true,
  actionKey: true,
  category: true,
  topic: true,
} as const;
function display(n: ItemRow, actions: Set<string>): CenterItem {
  return {
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    link: n.link,
    at: n.createdAt.toISOString(),
    read: !!n.readAt,
    deletedAt: n.deletedAt?.toISOString() ?? null,
    topic: n.topic,
    category: categoryFor(n.category ?? n.kind),
    pitchReminder: !!n.actionKey?.startsWith('pitch:'),
    action: !!n.actionKey && actions.has(n.actionKey),
  };
}

// Reading or deleting a notification never acknowledges team notices or completes assignments.
async function remaining(tx: Tx, userId: string, keys?: Array<string | null>) {
  if (keys && !keys.some(Boolean)) return new Set<string>();
  const pending = await tx.$queryRaw<{ key: string }[]>`
 SELECT 'homework:'||a.id AS "key" FROM "OrgAssignment" a
 JOIN "OrgMember" m ON m.id=a."memberId" AND m."orgId"=a."orgId"
 WHERE m."userId"=${userId} AND m.status='ACTIVE' AND a.status IN ('assigned','in_progress') AND a."doneAt" IS NULL
 UNION ALL
 SELECT 'notice:'||n.id AS "key" FROM "OrgNotice" n
 JOIN "OrgMember" m ON n."orgId"=m."orgId"
 WHERE m."userId"=${userId} AND m.status='ACTIVE'
 AND NOT EXISTS (SELECT FROM "OrgNoticeRead" r WHERE r."noticeId"=n.id AND r."memberId"=m.id)`;
  return new Set(pending.map((v) => v.key));
}
function scope(
  userId: string,
  filter: CenterFilter,
  now: Date,
  before: Date,
  actions: Set<string>
): Where {
  return {
    userId,
    ...general,
    createdAt: { lt: before },
    ...(filter === 'trash' ? trash(now) : live),
    ...(filter === 'unread'
      ? { readAt: null }
      : filter === 'action'
        ? { actionKey: { in: [...actions] } }
        : {}),
  };
}
async function page(
  tx: Tx,
  userId: string,
  cmd: Extract<CenterRequest, { op: 'page' }>,
  now: Date
): Promise<CenterResult> {
  const before = cmd.before ? new Date(cmd.before) : now;
  if (before > now) return invalid;
  const actions = cmd.filter === 'action' ? await remaining(tx, userId) : null;
  const where = scope(userId, cmd.filter, now, before, actions ?? new Set());
  const cursor = cmd.cursor;
  const rows = await tx.notification.findMany({
    where: {
      AND: [
        where,
        ...(cursor
          ? [
              {
                OR: [
                  { createdAt: { lt: new Date(cursor.at) } },
                  { createdAt: new Date(cursor.at), id: { lt: cursor.id } },
                ],
              },
            ]
          : []),
      ],
    },
    select,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: INBOX_PAGE_SIZE + 1,
  });
  const current =
    actions ??
    (await remaining(
      tx,
      userId,
      rows.map((n) => n.actionKey)
    ));
  const items = rows.slice(0, INBOX_PAGE_SIZE).map((n) => display(n, current));
  const last = items.at(-1);
  const total = await tx.notification.count({ where });
  const readCount =
    cmd.filter === 'unread'
      ? 0
      : await tx.notification.count({ where: { ...where, readAt: { not: null } } });
  return {
    ok: true,
    page: {
      items,
      total,
      readCount,
      unread: await count(tx, userId),
      before: before.toISOString(),
      next: last && rows.length > items.length ? { id: last.id, at: last.at } : null,
    },
  };
}

async function lookup(tx: Tx, userId: string, ids: string[]): Promise<CenterResult> {
  const found = await tx.notification.findMany({
    where: { userId, id: { in: ids } },
    select: { ...select, supersededAt: true, eventKey: true },
  });
  const only = ids.length === 1 ? found[0] : null;
  const replacement =
    only?.supersededAt && !only.deletedAt && only.eventKey
      ? await tx.notification.findFirst({
          where: {
            userId,
            ...live,
            eventKey: only.eventKey,
            createdAt: { gte: only.createdAt },
          },
          orderBy: { createdAt: 'desc' },
          select,
        })
      : null;
  const pending = await remaining(tx, userId, [
    ...found.map((n) => n.actionKey),
    replacement?.actionKey ?? null,
  ]);
  return {
    ok: true,
    items: found
      .filter((n) => !n.deletedAt && !n.supersededAt)
      .map((n) => display(n, pending)),
    hiddenIds: found.filter((n) => n.deletedAt || n.supersededAt).map((n) => n.id),
    ...(replacement ? { latest: display(replacement, pending) } : {}),
  };
}

type Mutation = Extract<CenterRequest, { op: 'change' | 'undo' | 'verify' }>;
async function change(
  tx: Tx,
  userId: string,
  cmd: Mutation,
  now: Date
): Promise<CenterResult> {
  const { requestId } = cmd;
  const old = await tx.notificationOperation.findUnique({
    where: { userId_requestId: { userId, requestId } },
  });
  const digest = createHash('sha256').update(JSON.stringify(cmd)).digest('hex');
  if (cmd.op === 'verify' || old) {
    if (old && cmd.op !== 'verify' && old.digest !== digest) return invalid;
    return {
      ok: true,
      applied: !!old,
      changed: old?.changed ?? 0,
      unread: await count(tx, userId),
    };
  }
  let where: Where, data: Prisma.NotificationUpdateManyMutationInput;
  if (cmd.op === 'undo') {
    where = { userId, ...trash(now), deletedBy: { in: cmd.batches } };
    data = { deletedAt: null, deletedBy: null };
  } else {
    const before = new Date(cmd.before);
    if (before > now) return invalid;
    const pending =
      cmd.filter === 'action' ? await remaining(tx, userId) : new Set<string>();
    const base = scope(userId, cmd.filter, now, before, pending);
    // Strict boundary also protects changes on other devices while the confirmation is open.
    where = {
      AND: [
        base,
        { OR: [{ stateAt: null }, { stateAt: { lt: before } }] },
        { OR: [{ readAt: null }, { readAt: { lt: before } }] },
        ...(cmd.target === 'read'
          ? [{ readAt: { not: null } }]
          : Array.isArray(cmd.target)
            ? [{ id: { in: cmd.target } }]
            : []),
      ],
    };
    switch (cmd.action) {
      case 'delete':
        data = { deletedAt: now, deletedBy: requestId };
        break;
      case 'restore':
        data = { deletedAt: null, deletedBy: null };
        break;
      case 'read':
        where.readAt = null;
        data = { readAt: now };
        break;
      case 'unread':
        where.readAt = { not: null };
        data = { readAt: null };
        break;
    }
  }
  const { count: changed } = await tx.notification.updateMany({
    where,
    data: { ...data, stateAt: now },
  });
  await tx.notificationOperation.create({
    data: { userId, requestId, digest, changed },
  });
  return { ok: true, applied: true, changed, unread: await count(tx, userId) };
}

async function settings(
  tx: Tx,
  userId: string,
  cmd: Extract<CenterRequest, { op: 'prefs' | 'save' | 'focus' }>,
  now: Date
): Promise<CenterResult> {
  const old = await tx.notificationPreference.findUnique({ where: { userId } });
  const prefs = parsePrefs(old?.value ?? { zone: serviceTimeZone() });
  const version = old?.editedAt?.toISOString() ?? null;
  if (cmd.op === 'prefs') return { ok: true, prefs, version };
  if (cmd.op === 'save') {
    if (version !== cmd.version) return invalid;
    const editedAt = new Date(Math.max(+now, (old?.editedAt?.getTime() ?? 0) + 1));
    const update = { value: cmd.prefs, editedAt, checkedAt: null };
    await tx.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...update },
      update,
    });
    return { ok: true, prefs: cmd.prefs, version: editedAt.toISOString() };
  }
  const previous = old?.focusUntil && old.focusUntil > now ? old.focusFrom : null;
  const update = {
    focusFrom: cmd.active ? (previous ?? now) : null,
    focusUntil: cmd.active ? new Date(+now + 7200000) : null,
  };
  if (cmd.active || old)
    await tx.notificationPreference.upsert({
      where: { userId },
      create: { userId, value: prefs, ...update },
      update,
    });
  const focusCount =
    !cmd.active && previous && prefs.workout
      ? await tx.notification.count({
          where: {
            userId,
            ...live,
            ...general,
            readAt: null,
            createdAt: { gte: previous, lt: now },
          },
        })
      : 0;
  return { ok: true, prefs, version, focusCount };
}

export async function manageCenter(
  db: PrismaClient,
  userId: string,
  raw: unknown
): Promise<CenterResult> {
  const cmd = parseRequest(raw);
  if (!userId || !cmd || cmd.op === 'syncFailure') return invalid;
  // Page boundary must be after pending writers commit. A repeatable-read snapshot
  // acquired while waiting for the lock would still miss those rows.
  const read = cmd.op === 'lookup' || cmd.op === 'prefs';
  return db.$transaction(
    async (tx) => {
      if (!read)
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}),hashtext('notification-center'))::text`;
      const [{ now }] = await tx.$queryRaw<
        { now: Date }[]
      >`SELECT date_trunc('milliseconds',clock_timestamp() AT TIME ZONE 'UTC') AS "now"`;
      switch (cmd.op) {
        case 'page':
          return page(tx, userId, cmd, now);
        case 'lookup':
          return lookup(tx, userId, cmd.ids);
        case 'prefs':
        case 'focus':
        case 'save':
          return settings(tx, userId, cmd, now);
        case 'open': {
          const where = { id: cmd.id, userId, ...live };
          if (!(await tx.notification.findFirst({ where, select: { id: true } })))
            return invalid;
          await tx.notification.updateMany({
            where: { ...where, openedAt: null },
            data: { openedAt: now },
          });
          await tx.notification.updateMany({
            where: { ...where, readAt: null },
            data: { readAt: now, stateAt: now },
          });
          return { ok: true as const, unread: await count(tx, userId) };
        }
        default:
          return change(tx, userId, cmd, now);
      }
    },
    { isolationLevel: read ? 'RepeatableRead' : 'ReadCommitted' }
  );
}
