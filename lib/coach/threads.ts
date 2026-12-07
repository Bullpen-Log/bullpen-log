/**
 * 코치 대화 묶음(스레드) 저장 — 대화 여러 개 · 대화별 AI 기억 · 늦은 답은 자기 대화로만.
 * 설계: docs/superpowers/specs/2026-12-07-coach-conversations-design.md 6-1 ~ 6-7.
 * DB 손잡이를 받아서 쓴다(서버 동작은 prisma · 잠금 트랜잭션을, 시험은 격리된 PGlite 를 넘긴다).
 * 모든 함수가 계정(userId)을 함께 본다 — 남의 대화 번호로는 읽지도 쓰지도 못한다.
 */
import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { ChatLine } from '@/lib/coach/ai';
import { UNREAD_NUDGE } from '@/lib/coach/unread';
import { THREAD_LIST_MAX, THREAD_LOAD, cleanTitle, readSource, sourceKey, titleFromText, type ThreadSource } from '@/lib/coach/thread-rules';

export type Db = Prisma.TransactionClient | PrismaClient;

/** 대화를 남겨 두는 날 수(마지막으로 쓴 날부터) — 마디와 같은 30일 */
const KEEP_DAYS = 30;
/** AI 에 보내는 지난 마디 수(그 대화 안에서만) */
export const HISTORY_TURNS = 20;
const DAY = 86_400_000;
const LEGACY_TITLE = '이전 대화';

const keepFrom = (now: Date) => new Date(now.getTime() - KEEP_DAYS * DAY);
const unreadWhere = (userId: string, now: Date) => ({ userId, role: 'coach', adjusts: { equals: UNREAD_NUDGE }, createdAt: { gte: keepFrom(now) } });

const MESSAGE_SELECT = { id: true, createdAt: true, role: true, text: true, adjusts: true, goal: true, act: true, requestId: true } as const;
export type ThreadMessageRow = Prisma.CoachMessageGetPayload<{ select: typeof MESSAGE_SELECT }>;

/** 마디 순서 — 시각, 같으면 번호 */
const byTime = (a: ThreadMessageRow, b: ThreadMessageRow) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
const merged = (...lists: ThreadMessageRow[][]) => [...new Map(lists.flat().map((m) => [m.id, m])).values()].sort(byTime);

/** 기록에 묶이지 않은 가장 최근 '그냥' 대화(30일 안) — 없으면 null. 옛 앱의 보내기 · 보기가 이 대화를 쓴다 */
export async function findPlainThread(db: Db, userId: string, now: Date): Promise<string | null> {
  const t = await db.coachThread.findFirst({
    where: { userId, kind: 'chat', source: { equals: Prisma.DbNull }, lastActiveAt: { gte: keepFrom(now) } },
    orderBy: [{ lastActiveAt: 'desc' }, { id: 'asc' }],
    select: { id: true },
  });
  return t?.id ?? null;
}

/** 옛 앱의 보내기가 들어갈 대화 — 가장 최근 그냥 대화, 없으면 '이전 대화'를 만든다 */
export async function plainThreadFor(db: Db, userId: string, now: Date): Promise<string> {
  const found = await findPlainThread(db, userId, now);
  if (found) return found;
  const t = await db.coachThread.create({ data: { id: randomUUID(), userId, title: LEGACY_TITLE, kind: 'chat', createdAt: now, lastActiveAt: now }, select: { id: true } });
  return t.id;
}

/**
 * 번호 없는 마디(옛 앱 · 옛 서버가 쓴 것)를 그냥 대화로 옮긴다. 두 번 불러도 같다(옮길 것이 없으면 0).
 * 부르는 쪽이 사용자 잠금 안에서 부른다.
 */
export async function adoptLooseMessages(db: Db, userId: string): Promise<number> {
  const loose = await db.coachMessage.aggregate({ where: { userId, threadId: null }, _count: { _all: true }, _max: { createdAt: true } });
  const n = loose._count._all;
  if (!n) return 0;
  const now = new Date();
  const target = await plainThreadFor(db, userId, now);
  const moved = await db.coachMessage.updateMany({ where: { userId, threadId: null }, data: { threadId: target } });
  const last = loose._max.createdAt;
  if (last) await db.coachThread.updateMany({ where: { id: target, userId, lastActiveAt: { lt: last } }, data: { lastActiveAt: last } });
  return moved.count;
}

/** 그 대화의 지난 마디(AI 기억) — floor 뒤 마지막 20마디, 오래된 것부터 */
export async function threadHistory(db: Db, userId: string, threadId: string, floor: Date): Promise<ChatLine[]> {
  const rows = await db.coachMessage.findMany({
    where: { userId, threadId, createdAt: { gte: floor } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: HISTORY_TURNS,
    select: { role: true, text: true },
  });
  return rows.reverse().map((m) => ({ role: m.role === 'user' ? 'user' : 'coach', text: m.text }));
}

/** 보내기 하나가 AI 답을 쓰는 동안 잡아 두는 시간 — 이보다 오래면 멈춘 요청으로 보고 다시 보낼 수 있다 */
export const SEAT_HOLD_MS = 120_000;

/**
 * 같은 보내기 번호가 아직 AI 답을 쓰는 중인가(자리는 잡혔고 · 답이 끝나지 않았고 · 2분 안). 그때 다시 보내면 두 번째 자리 · 값을 쓰지 않고 기다리게 한다.
 * 자리는 ok:false · ms:0 으로 만들어지고 AI 가 끝나면 ms 가 채워진다(app/actions/coach-chat.ts).
 */
export async function pendingSeat(db: Db, userId: string, requestId: string, now: Date): Promise<boolean> {
  const n = await db.coachLog.count({
    where: { userId, requestId, kind: 'chat', ok: false, ms: 0, createdAt: { gte: new Date(now.getTime() - SEAT_HOLD_MS) } },
  });
  return n > 0;
}

/** 같은 보내기 번호로 이미 저장된 답 — 있으면 AI 를 다시 부르지 않고 이것을 돌려준다 */
export async function findReplay(db: Db, userId: string, requestId: string): Promise<{ threadId: string; coachId: string; text: string; act: unknown } | null> {
  const m = await db.coachMessage.findFirst({ where: { userId, requestId, role: 'coach' }, select: { id: true, threadId: true, text: true, act: true } });
  if (!m || !m.threadId) return null;
  return { threadId: m.threadId, coachId: m.id, text: m.text, act: m.act };
}

export type PersistTurn = {
  threadId: string;
  /** 앱이 '아직 저장 안 된 새 대화'라고 보낸 첫 마디 — 이때만 대화를 만든다 */
  newThread: boolean;
  requestId: string | null;
  said: string;
  reply: string;
  act?: Prisma.InputJsonObject;
  source: ThreadSource | null;
  now: Date;
};

/**
 * 한 마디(내 말 + 답)를 그 대화에 저장한다. 내 말은 now, 답은 now + 1ms(한 트랜잭션 안에서도 순서가 바뀌지 않게).
 * - 대화가 없고 newThread → 그 번호로 만든다(제목 = 첫 말 앞부분)
 * - 대화가 없고 newThread 아님 → 'gone'(그새 지운 대화 — 되살리지 않는다)
 * - 남의 대화 → 'not-owner'
 * 같은 requestId 로 두 번 저장하면 유일 열쇠가 막는다(부르는 쪽이 findReplay 를 먼저 본다).
 * 부르는 쪽이 사용자 잠금 트랜잭션 안에서 부른다 — 막히면 앞서 바꾼 lastActiveAt 도 함께 되돌아가야 한다.
 */
export async function persistTurn(db: Db, userId: string, t: PersistTurn): Promise<{ ok: true; coachId: string } | { ok: false; reason: 'not-owner' | 'gone' }> {
  const thread = await db.coachThread.findUnique({ where: { id: t.threadId }, select: { userId: true } });
  if (thread && thread.userId !== userId) return { ok: false, reason: 'not-owner' };
  if (!thread) {
    if (!t.newThread) return { ok: false, reason: 'gone' };
    await db.coachThread.create({
      data: {
        id: t.threadId,
        userId,
        title: titleFromText(t.said),
        kind: 'chat',
        source: t.source ? (t.source as Prisma.InputJsonObject) : Prisma.DbNull,
        createdAt: t.now,
        lastActiveAt: t.now,
      },
    });
  } else {
    await db.coachThread.update({ where: { id: t.threadId }, data: { lastActiveAt: t.now } });
  }
  await db.coachMessage.create({
    data: { userId, threadId: t.threadId, role: 'user', text: t.said, requestId: t.requestId, createdAt: t.now },
    select: { id: true },
  });
  const coach = await db.coachMessage.create({
    data: { userId, threadId: t.threadId, role: 'coach', text: t.reply, act: t.act, requestId: t.requestId, createdAt: new Date(t.now.getTime() + 1) },
    select: { id: true },
  });
  return { ok: true, coachId: coach.id };
}

/** 대화에 붙은 기록. 대화가 없거나 남의 것이면 'missing' */
export async function threadSource(db: Db, userId: string, threadId: string): Promise<ThreadSource | null | 'missing'> {
  const t = await db.coachThread.findFirst({ where: { id: threadId, userId }, select: { source: true } });
  if (!t) return 'missing';
  return readSource(t.source);
}

export type ThreadRow = { id: string; title: string; kind: string; lastActiveAt: Date; unread: number; source: ThreadSource | null };

/** 대화 목록 — 최근 30일, 마지막으로 쓴 때 순서(최근 먼저), 최대 200개, 안 읽은 코치 말 수 */
export async function listThreads(db: Db, userId: string, now: Date): Promise<ThreadRow[]> {
  const [threads, unread] = await Promise.all([
    db.coachThread.findMany({
      where: { userId, lastActiveAt: { gte: keepFrom(now) } },
      orderBy: [{ lastActiveAt: 'desc' }, { id: 'asc' }],
      take: THREAD_LIST_MAX,
      select: { id: true, title: true, kind: true, lastActiveAt: true, source: true },
    }),
    db.coachMessage.findMany({ where: unreadWhere(userId, now), select: { threadId: true } }),
  ]);
  const counts = new Map<string, number>();
  for (const m of unread) if (m.threadId) counts.set(m.threadId, (counts.get(m.threadId) ?? 0) + 1);
  return threads.map((t) => ({ id: t.id, title: t.title, kind: t.kind, lastActiveAt: t.lastActiveAt, unread: counts.get(t.id) ?? 0, source: readSource(t.source) }));
}

/** 한 대화의 마디 — 30일 안 마지막 40마디 + 그 대화의 안 읽은 코치 말, 오래된 것부터 */
export async function threadMessages(db: Db, userId: string, threadId: string, now: Date): Promise<ThreadMessageRow[]> {
  const [rows, unread] = await Promise.all([
    db.coachMessage.findMany({
      where: { userId, threadId, createdAt: { gte: keepFrom(now) } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: THREAD_LOAD,
      select: MESSAGE_SELECT,
    }),
    db.coachMessage.findMany({ where: { ...unreadWhere(userId, now), threadId }, select: MESSAGE_SELECT }),
  ]);
  return merged(rows, unread);
}

/**
 * 옛 앱의 대화 보기 — 그냥 대화의 마지막 40마디 + 모든 대화의 안 읽은 코치 말(옛 앱이 읽음 표시를 해 알림 수가 사라지게).
 * 읽기만 한다(그냥 대화가 없어도 만들지 않는다).
 */
export async function legacyView(db: Db, userId: string, now: Date): Promise<ThreadMessageRow[]> {
  const plain = await findPlainThread(db, userId, now);
  const [rows, unread] = await Promise.all([
    plain
      ? db.coachMessage.findMany({
          where: { userId, threadId: plain, createdAt: { gte: keepFrom(now) } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: THREAD_LOAD,
          select: MESSAGE_SELECT,
        })
      : Promise.resolve([] as ThreadMessageRow[]),
    db.coachMessage.findMany({ where: unreadWhere(userId, now), select: MESSAGE_SELECT }),
  ]);
  return merged(rows, unread);
}

/** 이름 바꾸기 — 본인 대화 · 1~40자만 */
export async function renameThread(db: Db, userId: string, id: string, title: string): Promise<boolean> {
  const clean = cleanTitle(title);
  if (!clean) return false;
  const r = await db.coachThread.updateMany({ where: { id, userId }, data: { title: clean, titleByUser: true } });
  return r.count > 0;
}

/** 대화 지우기 — 본인 대화와 그 마디만. 목표 · 계획 · 동의는 그대로 */
export async function deleteThread(db: Db, userId: string, id: string): Promise<boolean> {
  const own = await db.coachThread.count({ where: { id, userId } });
  if (!own) return false;
  await db.coachMessage.deleteMany({ where: { userId, threadId: id } });
  await db.coachThread.deleteMany({ where: { id, userId } });
  return true;
}

/** '기록 없이 계속' — 대화에서 기록 연결만 뗀다 */
export async function clearThreadSource(db: Db, userId: string, id: string): Promise<boolean> {
  const r = await db.coachThread.updateMany({ where: { id, userId }, data: { source: Prisma.DbNull } });
  return r.count > 0;
}

/** 같은 기록(종류 + 번호 + 분석 번호)으로 연 대화 — 가장 최근 것 */
export async function findSourceThread(db: Db, userId: string, key: string, now: Date): Promise<string | null> {
  const rows = await db.coachThread.findMany({
    where: { userId, kind: 'chat', source: { not: Prisma.DbNull }, lastActiveAt: { gte: keepFrom(now) } },
    orderBy: [{ lastActiveAt: 'desc' }, { id: 'asc' }],
    take: THREAD_LIST_MAX,
    select: { id: true, source: true },
  });
  return rows.find((r) => sourceKey(readSource(r.source)) === key)?.id ?? null;
}

/** 코치가 먼저 말을 건 대화 — 먼저 말 걸기마다 새로 만든다 */
export async function createNudgeThread(db: Db, userId: string, title: string, now: Date): Promise<string> {
  const t = await db.coachThread.create({ data: { id: randomUUID(), userId, title, kind: 'nudge', createdAt: now, lastActiveAt: now }, select: { id: true } });
  return t.id;
}

/** 30일 넘게 안 쓴 대화와 그 마디를 지운다(매일 작업) */
export async function pruneThreads(db: Db, now: Date): Promise<number> {
  const old = await db.coachThread.findMany({ where: { lastActiveAt: { lt: keepFrom(now) } }, select: { id: true } });
  if (!old.length) return 0;
  const ids = old.map((t) => t.id);
  await db.coachMessage.deleteMany({ where: { threadId: { in: ids } } });
  const r = await db.coachThread.deleteMany({ where: { id: { in: ids } } });
  return r.count;
}
