import 'server-only';
import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { usesSinker } from '@/lib/brand';
import { appsFor, isExpoToken, type AppName } from '@/lib/notify-rules';
import {
  deliveryPolicy,
  pushCopy,
  storeDelivery,
  ticketSummary,
  type NotifyInput,
} from '@/lib/notification-delivery';

export type { NotifyInput } from '@/lib/notification-delivery';
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Keep notification failures independent of the source transaction. */
export async function notify(userId: string, input: NotifyInput): Promise<void> {
  await deliverNotification(prisma, userId, input);
}

export async function notifyMany(userIds: string[], input: NotifyInput): Promise<void> {
  const ids = [...new Set(userIds)];
  for (let i = 0; i < ids.length; i += 8)
    await Promise.all(ids.slice(i, i + 8).map((id) => notify(id, input)));
}

export async function deliverNotification(
  db: PrismaClient,
  userId: string,
  input: NotifyInput
): Promise<void> {
  try {
    await persistNotification(db, userId, input);
  } catch {
    console.warn('[notification] inbox write incomplete');
  }
}

/** Queue workers must see storage failures. True means a new inbox row committed. */
export async function persistNotification(
  db: PrismaClient,
  userId: string,
  input: NotifyInput
): Promise<boolean> {
  if (!userId) return false;
  const saved = await storeDelivery(db, userId, input);
  if (!saved) return false;
  if (saved.push) await sendStored(db, userId, input, saved);
  return true;
}

// Push is best effort after commit. Never hold the inbox lock during a provider call.
async function sendStored(
  db: PrismaClient,
  userId: string,
  input: NotifyInput,
  saved: NonNullable<Awaited<ReturnType<typeof storeDelivery>>>
): Promise<void> {
  try {
    const devices = await db.pushDevice.findMany({
      where: { userId },
      select: { token: true, app: true },
    });
    if (!devices.length) return;
    const has = new Set(devices.map((d) => d.app as AppName));
    const player =
      has.size > 1
        ? await db.user
            .findUnique({
              where: { id: userId },
              select: { accountType: true, sinkerStartedAt: true },
            })
            .then((u) => (u ? usesSinker(u) : false))
        : false;
    const target = new Set(appsFor(input.kind, has, { player }));
    const wanted = devices
      .filter((d) => target.has(d.app as AppName) && isExpoToken(d.token))
      .map((d) => d.token);
    if (!wanted.length) return;
    // Recheck ownership, mute settings and any superseding revision before sending.
    // If comments arrived concurrently, the first sender owns the one push for the newest row.
    const [current] = await db.$queryRaw<
      {
        id: string;
        link: string | null;
        tokens: string[] | null;
        value: unknown;
        focusUntil: Date | null;
      }[]
    >`
      SELECT n.id, n.link, p."value", p."focusUntil",
        (SELECT array_agg(d."token") FROM "PushDevice" d WHERE d."userId"=n."userId"
          AND d."token"=ANY(${wanted}::text[]) AND d."app"=ANY(${[...target]}::text[])) AS tokens
      FROM "Notification" first_note
      JOIN "Notification" n ON n."userId"=first_note."userId" AND (
        n.id=first_note.id OR (${!!input.group}::boolean AND n."eventKey"=first_note."eventKey"
          AND first_note."supersededAt" IS NOT NULL AND n."createdAt">=first_note."createdAt"))
      LEFT JOIN "NotificationPreference" p ON p."userId"=n."userId"
      WHERE first_note."userId"=${userId} AND first_note.id=${saved.id}
        AND first_note."readAt" IS NULL AND first_note."deletedAt" IS NULL
        AND n."readAt" IS NULL AND n."deletedAt" IS NULL AND n."supersededAt" IS NULL
      ORDER BY n."createdAt" DESC, n.id DESC LIMIT 1`;
    const tokens = current?.tokens;
    if (!tokens?.length) return;
    const now = new Date();
    const p = deliveryPolicy(
      current,
      saved.category,
      now,
      saved.topic,
      input.urgentDate
    );
    if (p.mode !== 'push') return;
    const copy = pushCopy(input, p.preview);
    const messages = tokens.map((to) => ({
      to,
      ...copy,
      data: {
        notificationId: current.id,
        link: current.link ?? '/notice',
        kind: input.kind,
        ...(p.urgent ? { urgent: true } : {}),
        ...(!p.sound ? { sound: false } : {}),
      },
      ...(p.sound ? { sound: 'default' } : {}),
      ...(input.eventKey ? { expiration: Math.floor(+now / 1000) + 3600 } : {}),
    }));
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const json = res?.ok
      ? ((await res.json().catch(() => null)) as {
          data?: { status?: string; details?: { error?: string } }[];
        } | null)
      : null;
    const tickets = ticketSummary(json?.data, tokens.length, now);
    if (Array.isArray(json?.data) && json.data.length === tokens.length) {
      const dead = json.data.flatMap((t, i) =>
        t?.status === 'error' && t.details?.error === 'DeviceNotRegistered'
          ? [tokens[i]]
          : []
      );
      if (dead.length)
        await db.pushDevice.deleteMany({
          where: { userId, token: { in: dead }, app: { in: [...target] } },
        });
    }
    await db.notification.updateMany({
      where: { id: current.id, userId },
      data: { pushTickets: tickets },
    });
  } catch {
    // Never log the message, user's identifiers, or token.
    console.warn('[notification] delivery incomplete');
  }
}

// The authenticated sync RPC may only create this fixed, self-addressed recovery notice.
export async function notifySyncFailure(
  db: PrismaClient,
  userId: string,
  source: 'workout' | 'video',
  requestId: string
): Promise<void> {
  if (
    (source !== 'workout' && source !== 'video') ||
    typeof requestId !== 'string' ||
    !/^[a-zA-Z0-9-]{12,80}$/.test(requestId)
  )
    return;
  const video = source === 'video';
  await deliverNotification(db, userId, {
    kind: video ? 'record' : 'training',
    eventKey: 'sync:' + source,
    revision: createHash('sha256').update(requestId).digest('hex'),
    title: video
      ? '저장하지 못한 영상이 있습니다.'
      : '보내지 못한 운동 세트가 있습니다.',
    body: '기록한 기기에서 상태를 확인하고 다시 보내 주세요.',
    previewTitle: '저장 상태를 확인해 주세요.',
    link: video ? '/my-videos' : '/workout-recovery',
  });
}

export async function countUnreadNotifications(userId: string): Promise<number> {
  return prisma.notification.count({
    where: {
      userId,
      readAt: null,
      deletedAt: null,
      supersededAt: null,
      OR: [
        { kind: { not: 'coach' } },
        { link: null },
        { link: { not: '/coach-chat' } },
      ],
    },
  });
}
