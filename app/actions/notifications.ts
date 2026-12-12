'use server';

import { manageCenter } from '@/lib/notification-center-ops';
import { parseRequest, type CenterResult } from '@/lib/notification-center';
import { allowFeature } from '@/lib/release-gate';
import { revalidatePath } from 'next/cache';
import { getCurrentUser, requireUser } from '@/lib/dal';
import { prisma } from '@/lib/prisma';
import {
  markVisibleRead,
  readInboxPage,
  verifyInboxRead,
  writeInboxRead,
} from '@/lib/notification-inbox-ops';

/** 알림함(2026-10-21 개편 5단계 5-2) — 읽음 표시. 하나 또는 전부 */
export async function markNotificationsRead(formData: FormData): Promise<void> {
  allowFeature('notifications');
  const user = await requireUser();
  const id = String(formData.get('id') ?? '');
  await markVisibleRead(prisma, user.id, id ? { id } : {});
  revalidatePath('/notifications');
  revalidatePath('/', 'layout');
}

/**
 * 종 밑 작은 창(components/notification-list.tsx — 싱커 · 덕아웃 둘 다, 2026-10-22 금윤호 "진짜 알림으로, 없으면 알림이 없습니다")이 열릴 때 읽는다.
 * 로그인 전이면 빈 목록(덕아웃은 로그인 없이 보는 공간이라 막지 않는다).
 */
export type BellNotification = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  /** ISO — 화면이 '방금 · 3분 전'으로 바꾼다 */
  at: string;
};

export async function loadBellNotifications(): Promise<{
  items: BellNotification[];
  unread: number;
}> {
  allowFeature('notifications');
  const user = await getCurrentUser();
  if (!user) return { items: [], unread: 0 };
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id, deletedAt: null, supersededAt: null },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        kind: true,
        title: true,
        body: true,
        link: true,
        readAt: true,
        createdAt: true,
      },
    }),
    prisma.notification.count({
      where: { userId: user.id, deletedAt: null, supersededAt: null, readAt: null },
    }),
  ]);
  return {
    items: rows.map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      link: n.link,
      read: !!n.readAt,
      at: n.createdAt.toISOString(),
    })),
    unread,
  };
}

/** 종의 점 — 안 읽은 알림 수(로그인 전 0) */
export async function countBellNotifications(scope?: 'general'): Promise<number> {
  allowFeature('notifications');
  const user = await getCurrentUser();
  if (!user) return 0;
  return prisma.notification.count({
    where: {
      userId: user.id,
      deletedAt: null,
      supersededAt: null,
      readAt: null,
      ...(scope === 'general'
        ? {
            OR: [
              { kind: { not: 'coach' } },
              { link: null },
              { link: { not: '/coach-chat' } },
            ],
          }
        : {}),
    },
  });
}

/** 종 창에서 읽음 — 하나(id) 또는 전부(id 없음). 화면 다시 그리기는 부르는 쪽이 한다(창이 닫히지 않게 revalidate 하지 않는다) */
export async function readBellNotifications(id?: string): Promise<number> {
  allowFeature('notifications');
  const user = await requireUser();
  await markVisibleRead(prisma, user.id, id ? { id } : {});
  return prisma.notification.count({
    where: { userId: user.id, deletedAt: null, supersededAt: null, readAt: null },
  });
}

/** Additive native inbox contract. The legacy bell/web contracts above remain unchanged. */
export async function loadAppInboxPage(request: unknown = null) {
  allowFeature('notifications');
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: '로그인이 필요해요.' };
  return readInboxPage(prisma, user.id, request);
}
export async function setAppInboxRead(command: unknown) {
  allowFeature('notifications');
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: '로그인이 필요해요.' };
  return writeInboxRead(prisma, user.id, command);
}
export async function loadAppInboxReadResult(command: unknown) {
  allowFeature('notifications');
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: '로그인이 필요해요.' };
  return verifyInboxRead(prisma, user.id, command);
}

export async function manageAppInbox(
  owner: string,
  command: unknown
): Promise<CenterResult> {
  allowFeature('notifications');
  const user = await getCurrentUser();
  if (!user || user.id !== owner)
    return { ok: false, error: '계정을 다시 확인해 주세요.' };
  const request = parseRequest(command);
  if (request?.op === 'syncFailure') {
    const { notifySyncFailure } = await import('@/lib/notify');
    await notifySyncFailure(prisma, user.id, request.source, request.requestId);
    return { ok: true };
  }
  return manageCenter(prisma, user.id, request);
}
