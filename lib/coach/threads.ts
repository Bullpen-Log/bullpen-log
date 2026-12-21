/**
 * 코치 대화 묶음(스레드) 저장 — 대화 여러 개 · 대화별 AI 기억 · 늦은 답은 자기 대화로만.
 * 설계: docs/superpowers/specs/2026-12-07-coach-conversations-design.md 6-1 ~ 6-7.
 * DB 손잡이를 받아서 쓴다(서버 동작은 prisma · 잠금 트랜잭션을, 시험은 격리된 PGlite 를 넘긴다).
 * 모든 함수가 계정(userId)을 함께 본다 — 남의 대화 번호로는 읽지도 쓰지도 못한다.
 */
import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { toDateKey } from '@/lib/pitch-stats';
import type { ChatLine } from '@/lib/coach/ai';
import { UNREAD_NUDGE } from '@/lib/coach/unread';
import { THREAD_LIST_MAX, THREAD_LOAD, cleanTitle, readSource, sourceKey, titleFromText, withMainSlot, type ThreadSource } from '@/lib/coach/thread-rules';
import { readCards } from '@/lib/coach/card';
import { bindCards, generationOf } from '@/lib/coach/confirm';

export type Db = Prisma.TransactionClient | PrismaClient;

/** 대화를 남겨 두는 날 수(마지막으로 쓴 날부터) — 마디와 같은 30일 */
const KEEP_DAYS = 30;
/** AI 에 보내는 지난 마디 수(그 대화 안에서만) */
export const HISTORY_TURNS = 20;
const DAY = 86_400_000;
const LEGACY_TITLE = '이전 대화';
/** 메인 대화의 이름표(2026-12-09) — 고른 옛 대화의 저장된 제목은 그대로 두고, 화면 · 목록에는 늘 이 이름 */
export const MAIN_TITLE = '메인 대화';

/** 사용자 한 사람의 코치 대화 잠금(트랜잭션 안) — 보내기 · 지우기 · 메인 고르기 · 코치 설정 저장이 같은 열쇠로 줄 선다 */
export const lockCoachChat = (tx: Prisma.TransactionClient, userId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`coach-chat:${userId}`}, 0))`;

/** 모든 계정이 같이 쓰는 월 상한의 잠금(2026-12-11 감사 5) — 자리 잡기(들이기 · 예약)만 잡는다. 늘 사용자 잠금 뒤에 잡는다(차례가 같아 맞물리지 않는다) */
export const lockCoachBudget = (tx: Prisma.TransactionClient) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'coach-ai-budget'}, 0))`;

const keepFrom = (now: Date) => new Date(now.getTime() - KEEP_DAYS * DAY);
const unreadWhere = (userId: string, now: Date) => ({ userId, role: 'coach', adjusts: { equals: UNREAD_NUDGE }, createdAt: { gte: keepFrom(now) } });

const MESSAGE_SELECT = { id: true, createdAt: true, role: true, text: true, adjusts: true, goal: true, act: true, requestId: true, author: true } as const;
export type ThreadMessageRow = Prisma.CoachMessageGetPayload<{ select: typeof MESSAGE_SELECT }>;

/** 마디 순서 — 시각, 같으면 번호 */
const byTime = (a: ThreadMessageRow, b: ThreadMessageRow) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
const merged = (...lists: ThreadMessageRow[][]) => [...new Map(lists.flat().map((m) => [m.id, m])).values()].sort(byTime);

/** 그 사람의 메인 대화 번호 — 아직 없으면 null(읽기만) */
export async function findMain(db: Db, userId: string): Promise<string | null> {
  const t = await db.coachThread.findUnique({ where: { mainOf: userId }, select: { id: true } });
  return t?.id ?? null;
}

const isUniqueClash = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/**
 * 메인 대화 고르기 · 만들기(2026-12-09, 발주서 3절) — 있으면 그것. 없으면 가장 최근에 쓴 기록 없는 그냥 대화를 메인으로 삼는다(같은 시각이면 번호 순 —
 * 마디 · 번호 · 제목은 그대로). 그것도 없으면 빈 메인을 만든다. 두 번 불러도 같다. 부르는 쪽이 사용자 잠금 안에서 부르고, 잠금 없이 부딪혀도
 * 유일 열쇠(CoachThread.mainOf)가 둘째 메인을 막아 이미 있는 메인을 돌려준다.
 */
export async function ensureMain(db: Db, userId: string, now: Date): Promise<string> {
  const found = await findMain(db, userId);
  if (found) return found;
  try {
    /* 30일 넘게 안 쓴 대화는 메인으로 올리지 않는다 — 지난 주제 제목이 메인 줄에 남지 않게(2026-12-11 감사 12). 그 대화는 매일 지우기가 지운다 */
    const cand = await db.coachThread.findFirst({
      where: { userId, kind: 'chat', source: { equals: Prisma.DbNull }, lastActiveAt: { gte: keepFrom(now) } },
      orderBy: [{ lastActiveAt: 'desc' }, { id: 'asc' }],
      select: { id: true },
    });
    if (cand) {
      await db.coachThread.update({ where: { id: cand.id }, data: { mainOf: userId } });
      return cand.id;
    }
    const t = await db.coachThread.create({
      data: { id: randomUUID(), userId, mainOf: userId, title: MAIN_TITLE, kind: 'chat', createdAt: now, lastActiveAt: now },
      select: { id: true },
    });
    return t.id;
  } catch (e) {
    if (!isUniqueClash(e)) throw e;
    const again = await findMain(db, userId);
    if (!again) throw e;
    return again;
  }
}

/** 코치가 먼저 거는 대화 말은 메인으로(2026-12-09) — 안 읽음 표시 · 메인의 마지막 쓴 때를 올린다. 사용자 잠금 안에서 */
export async function postToMain(db: Db, userId: string, m: { text: string; act: Prisma.InputJsonValue | null; now: Date }): Promise<{ threadId: string; messageId: string }> {
  const threadId = await ensureMain(db, userId, m.now);
  /* 먼저 거는 말에 붙은 카드도 확인 표를 묶는다(COACH-V2-5000-R2 P0) */
  const cards = readCards(m.act);
  const act = cards?.length ? ({ ...(m.act as object), cards: bindCards(cards, await generationOf(db, userId)) } as unknown as Prisma.InputJsonObject) : m.act;
  const msg = await db.coachMessage.create({
    data: { userId, threadId, role: 'coach', adjusts: UNREAD_NUDGE, text: m.text, act: act ?? undefined, createdAt: m.now },
    select: { id: true },
  });
  await db.coachThread.updateMany({ where: { id: threadId, userId, lastActiveAt: { lt: m.now } }, data: { lastActiveAt: m.now } });
  return { threadId, messageId: msg.id };
}

/** 옛 앱의 보내기 · 보기가 쓸 대화 — 메인이 있으면 메인, 없으면 기록에 묶이지 않은 가장 최근 '그냥' 대화(30일 안), 그것도 없으면 null */
export async function findPlainThread(db: Db, userId: string, now: Date): Promise<string | null> {
  const main = await findMain(db, userId);
  if (main) return main;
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
export async function threadHistory(db: Db, userId: string, threadId: string, floor: Date): Promise<(ChatLine & { spokenOn: string })[]> {
  const rows = await db.coachMessage.findMany({
    where: { userId, threadId, createdAt: { gte: floor } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: HISTORY_TURNS,
    select: { role: true, text: true, act: true, createdAt: true },
  });
  // Local evidence belongs in the conversation UI only, never in the provider history.
  return rows.filter(m => !(m.act as { localDecision?: boolean } | null)?.localDecision).reverse().map((m) => ({ role: m.role === 'user' ? 'user' : 'coach', text: m.text, spokenOn: toDateKey(m.createdAt) }));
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

/** at · saidAt — 저장된 답 · 같은 번호 내 말의 만든 때(COACH-DM-1212 날짜 줄, 화면 표시만 — AI 에 보내지 않는다). 내 말이 다른 대화면 saidAt null */
export type Replay = { threadId: string; coachId: string; text: string; act: unknown; said: string | null; author: string | null; at: Date; saidAt: Date | null };

/** 답하지 못한 실패 · 멈춘 자리를 같은 번호로 다시 보낼 수 있는 동안(감사 4) — 그 뒤에는 그 번호로 다시 보내지 않는다 */
export const RETRY_MS = 24 * 3_600_000;
/**
 * 같은 번호의 지난 자리 가운데 다시 들일 수 없는 것이 있나(2026-12-11 감사 4 · GPT 검수) — 끝난 자리(값을 적은 기록)는 다시 보내지 않는다.
 * 답하지 못한 실패(ok false · 저장된 답 없음)와 멈춘 자리만 다시 보낼 수 있고, 그것도 같은 AI 동의 · 같은 대화에서 하루 안에만.
 * 동의를 거두고 다시 해도(새 동의) · 동의 판이 바뀌어도 옛 번호는 들이지 않는다.
 */
async function terminalSeat(db: Db, userId: string, a: { requestId: string; grantId: string | null; threadId: string | null; now: Date }): Promise<boolean> {
  const seats = await db.coachLog.findMany({ where: { userId, requestId: a.requestId, kind: 'chat' }, select: { ok: true, ms: true, grantId: true, threadId: true, createdAt: true } });
  const pendingFrom = a.now.getTime() - SEAT_HOLD_MS;
  return seats.some((x) => {
    if (x.ms === 0 && x.createdAt.getTime() >= pendingFrom) return false;
    return x.ok || !a.grantId || x.grantId !== a.grantId || x.threadId !== a.threadId || x.createdAt.getTime() < a.now.getTime() - RETRY_MS;
  });
}
/**
 * 같은 보내기 번호로 이미 저장된 답 — 있으면 AI 를 다시 부르지 않고 이것을 돌려준다. 보이는 기록과 같은 30일 선(2026-12-11 감사 12) —
 * 30일이 지난 답은 돌려주지 않는다(매일 지우기 전이라 남아 있어도).
 */
export async function findReplay(db: Db, userId: string, requestId: string, now: Date = new Date()): Promise<Replay | null> {
  const m = await db.coachMessage.findFirst({ where: { userId, requestId, role: 'coach', createdAt: { gte: keepFrom(now) } }, select: { id: true, threadId: true, text: true, act: true, author: true, createdAt: true } });
  if (!m || !m.threadId) return null;
  /* 같은 번호의 내 말 — 다시 보낸 것이 같은 대화 · 같은 글인지 본다(감사 4: 번호만 같고 다른 대화 · 고친 글이면 옛 답을 주지 않는다) */
  const u = await db.coachMessage.findFirst({ where: { userId, requestId, role: 'user' }, select: { text: true, threadId: true, createdAt: true } });
  const same = !!u && u.threadId === m.threadId;
  return { threadId: m.threadId, coachId: m.id, text: m.text, act: m.act, said: same ? u.text : null, author: m.author, at: m.createdAt, saidAt: same ? u.createdAt : null };
}

/** 같은 번호의 답이 30일 넘게 지나 남아 있나(아직 매일 지우기 전) — 그 번호로는 다시 보내지 않는다 */
async function expiredReplay(db: Db, userId: string, requestId: string, now: Date): Promise<boolean> {
  return (await db.coachMessage.count({ where: { userId, requestId, role: 'coach', createdAt: { lt: keepFrom(now) } } })) > 0;
}

/**
 * 대화 지우기 세대(2026-12-09 R2) — 보내기를 시작할 때 읽어 두고, 자리를 잡을 때 · 답을 저장할 때 사용자 잠금 안에서 다시 본다.
 * 그 사이 모두 지우기 · AI 끄기(계정 세대)나 그 대화(메인) 비우기(대화 세대)가 있었으면 늦게 끝난 답을 저장하지 않는다.
 * 시각이 아니라 셈이라 시험 계정의 옮긴 시계와 상관없다.
 */
export type ClearMark = { chatGen: number; threadId: string | null; threadGen: number | null };

export async function clearMarkOf(db: Db, userId: string, threadId: string | null): Promise<ClearMark> {
  const [profile, thread] = await Promise.all([
    db.coachProfile.findUnique({ where: { userId }, select: { chatGen: true } }),
    threadId ? db.coachThread.findFirst({ where: { id: threadId, userId }, select: { clearGen: true } }) : Promise.resolve(null),
  ]);
  return { chatGen: profile?.chatGen ?? 0, threadId, threadGen: thread ? thread.clearGen : null };
}

/** 시작한 뒤에 지웠나 — 계정 세대가 바뀌었거나, 시작할 때 있던 그 대화의 세대가 바뀌었다(없던 대화가 생긴 것은 지운 것이 아니다) */
export const clearedSince = (start: ClearMark, now: ClearMark): boolean =>
  now.chatGen !== start.chatGen || (start.threadGen !== null && now.threadGen !== null && now.threadGen !== start.threadGen);

/**
 * 다시 저장하지 않을 보내기 번호를 남긴다(R2 추가) — 지운 대화의 마디 · 자리 번호, 지운 뒤라 막은 보내기 번호. 비용 기록(CoachLog)과 따로라 하루 마디 수 · 비용 셈은 그대로
 */
async function markCleared(db: Db, userId: string, ids: readonly (string | null)[]): Promise<void> {
  const data = [...new Set(ids.filter((x): x is string => !!x))].map((requestId) => ({ userId, requestId }));
  if (data.length) await db.coachClearedRequest.createMany({ data, skipDuplicates: true });
}

/** 지울 대화(들)의 보내기 번호 — 그 대화 마디의 번호와 그 대화로 잡은 자리(30일 안)의 번호. threadIds 가 null 이면 그 사람의 모든 대화 */
async function requestIdsOf(db: Db, userId: string, threadIds: readonly string[] | null): Promise<string[]> {
  const [msgs, seats] = await Promise.all([
    db.coachMessage.findMany({ where: { userId, requestId: { not: null }, ...(threadIds ? { threadId: { in: [...threadIds] } } : {}) }, select: { requestId: true } }),
    db.coachLog.findMany({
      where: { userId, kind: 'chat', requestId: { not: null }, createdAt: { gte: keepFrom(new Date()) }, ...(threadIds ? { threadId: { in: [...threadIds] } } : {}) },
      select: { requestId: true },
    }),
  ]);
  return [...msgs, ...seats].map((r) => r.requestId!).filter(Boolean);
}

/**
 * 이 보내기 번호를 다시 저장하면 안 되나 — 지운 대화의 번호로 남았거나(R2 추가: 지운 주제 대화의 첫 보내기 · 지운 뒤라 막은 보내기),
 * 지우기 전에 자리를 잡았다(세대가 없는 옛 자리는 보지 않는다). 그렇다면 같은 번호로 다시 보내도 자리를 잡거나 저장하지 않는다
 */
export async function requestCleared(db: Db, userId: string, requestId: string, now: ClearMark): Promise<boolean> {
  if (await db.coachClearedRequest.findUnique({ where: { userId_requestId: { userId, requestId } }, select: { requestId: true } })) return true;
  const seats = await db.coachLog.findMany({
    where: { userId, requestId, kind: 'chat', chatGen: { not: null } },
    select: { chatGen: true, threadId: true, threadGen: true },
  });
  return seats.some((s) => (s.chatGen ?? 0) < now.chatGen || (s.threadId === now.threadId && s.threadGen !== null && now.threadGen !== null && s.threadGen < now.threadGen));
}

/**
 * 자리를 잡기 전 — 지운 뒤면 'cleared', 같은 번호의 답이 이미 저장됐으면 그 답(잠금 안에서 다시 본다 — 앞에서 놓친 저장, 2026-12-11 감사 4),
 * 30일 지난 답이 남은 번호면 'cleared', 같은 번호가 아직 쓰는 중이면 'busy'. 사용자 잠금 안에서
 */
export async function seatBlock(
  db: Db,
  userId: string,
  a: { requestId: string | null; start: ClearMark; now: Date; grantId: string | null }
): Promise<'cleared' | 'busy' | { replay: Replay } | null> {
  const mark = await clearMarkOf(db, userId, a.start.threadId);
  if (clearedSince(a.start, mark) || (a.requestId && (await requestCleared(db, userId, a.requestId, mark)))) {
    /* 막은 번호를 남긴다 — 자리 없이 막혀도 나중에 같은 번호로 다시 보내면 또 막힌다 */
    await markCleared(db, userId, [a.requestId]);
    return 'cleared';
  }
  if (a.requestId) {
    const again = await findReplay(db, userId, a.requestId, a.now);
    if (again) return { replay: again };
    if (await expiredReplay(db, userId, a.requestId, a.now)) return 'cleared';
    /* 끝난 자리가 있는 번호 — 답이 30일이 지나 지워졌어도 그 번호로는 다시 보내지 않는다. 답하지 못한 실패 · 멈춘 자리만 같은 동의 · 같은 대화에서 다시 */
    if (await terminalSeat(db, userId, { requestId: a.requestId, grantId: a.grantId, threadId: a.start.threadId, now: a.now })) return 'cleared';
    if (await pendingSeat(db, userId, a.requestId, a.now)) return 'busy';
  }
  return null;
}

/** 자리(빈 보내기 기록 — 실패 · 값 0)를 만든다. 시작할 때의 대화 · 세대를 함께 남긴다. 사용자 잠금 안에서 */
export async function openSeat(db: Db, userId: string, a: { requestId: string | null; start: ClearMark; model: string; reserveMicro?: number; grantId?: string | null }): Promise<string> {
  const log = await db.coachLog.create({
    data: {
      userId,
      kind: 'chat',
      model: a.model,
      ok: false,
      ms: 0,
      inTok: 0,
      outTok: 0,
      cacheTok: 0,
      /* 예약 — 끝나면 실제 값으로 바뀐다. 끝나지 못한 자리(멈춤)는 예약 그대로 남아 조심 쪽으로 센다(감사 5) */
      costMicro: a.reserveMicro ?? 0,
      requestId: a.requestId,
      threadId: a.start.threadId,
      chatGen: a.start.chatGen,
      threadGen: a.start.threadGen,
      grantId: a.grantId ?? null,
    },
    select: { id: true },
  });
  return log.id;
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
  /** 이 답을 쓴 코치 · 언어 · 말투(감사 9) — 보내기를 시작할 때 정한 값 */
  voice?: { author: string; locale: string; register: string };
};

/**
 * 한 마디(내 말 + 답)를 그 대화에 저장한다. 내 말은 now, 답은 now + 1ms(한 트랜잭션 안에서도 순서가 바뀌지 않게).
 * - 대화가 없고 newThread → 그 번호로 만든다(제목 = 첫 말 앞부분)
 * - 대화가 없고 newThread 아님 → 'gone'(그새 지운 대화 — 되살리지 않는다)
 * - 남의 대화 → 'not-owner'
 * 같은 requestId 로 두 번 저장하면 유일 열쇠가 막는다(부르는 쪽이 findReplay 를 먼저 본다).
 * 부르는 쪽이 사용자 잠금 트랜잭션 안에서 부른다 — 막히면 앞서 바꾼 lastActiveAt 도 함께 되돌아가야 한다.
 */
export async function persistTurn(db: Db, userId: string, t: PersistTurn): Promise<{ ok: true; coachId: string; at: Date; saidAt: Date } | { ok: false; reason: 'not-owner' | 'gone' }> {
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
  const mine = await db.coachMessage.create({
    data: { userId, threadId: t.threadId, role: 'user', text: t.said, requestId: t.requestId, createdAt: t.now },
    select: { id: true, createdAt: true },
  });
  const coach = await db.coachMessage.create({
    data: {
      userId,
      threadId: t.threadId,
      role: 'coach',
      text: t.reply,
      act: t.act,
      requestId: t.requestId,
      createdAt: new Date(t.now.getTime() + 1),
      author: t.voice?.author ?? null,
      locale: t.voice?.locale ?? null,
      register: t.voice?.register ?? null,
    },
    select: { id: true, createdAt: true },
  });
  /* 저장된 두 마디의 만든 때(COACH-DM-1212) — 앱의 날짜 줄이 지어낸 시각 대신 이 값을 쓴다 */
  return { ok: true, coachId: coach.id, at: coach.createdAt, saidAt: mine.createdAt };
}

export type SaveResult =
  | { kind: 'cleared' }
  | { kind: 'replay'; replay: Replay }
  | { kind: 'saved'; coachId: string; threadId: string; at: Date; saidAt: Date }
  | { kind: 'gone' }
  | { kind: 'not-owner' };

/**
 * 답 저장(2026-12-09 R2) — 사용자 잠금 안에서. 시작한 뒤 지웠으면 'cleared'(저장 안 함), 같은 번호가 그새 저장됐으면 그것(두 번 누름),
 * 아니면 한 마디를 저장한다. threadId 가 null 이면 옛 앱 — 그냥 대화(메인)로.
 */
export async function saveTurnChecked(
  db: Db,
  userId: string,
  a: Omit<PersistTurn, 'threadId' | 'requestId'> & { start: ClearMark; requestId: string | null; threadId: string | null },
): Promise<SaveResult> {
  const mark = await clearMarkOf(db, userId, a.start.threadId);
  if (clearedSince(a.start, mark) || (a.requestId && (await requestCleared(db, userId, a.requestId, mark)))) {
    await markCleared(db, userId, [a.requestId]);
    return { kind: 'cleared' };
  }
  if (a.requestId) {
    const again = await findReplay(db, userId, a.requestId);
    if (again) return { kind: 'replay', replay: again };
  }
  const threadId = a.threadId ?? (await plainThreadFor(db, userId, a.now));
  const r = await persistTurn(db, userId, {
    threadId,
    newThread: a.newThread,
    requestId: a.requestId,
    said: a.said,
    reply: a.reply,
    act: a.act,
    source: a.source,
    now: a.now,
    voice: a.voice,
  });
  return r.ok ? { kind: 'saved', coachId: r.coachId, threadId, at: r.at, saidAt: r.saidAt } : { kind: r.reason };
}

/** 대화에 붙은 기록. 대화가 없거나 남의 것이면 'missing' */
export async function threadSource(db: Db, userId: string, threadId: string): Promise<ThreadSource | null | 'missing'> {
  const t = await db.coachThread.findFirst({ where: { id: threadId, userId }, select: { source: true } });
  if (!t) return 'missing';
  return readSource(t.source);
}

export type ThreadRow = { id: string; title: string; kind: string; lastActiveAt: Date; unread: number; source: ThreadSource | null; main: boolean };

/**
 * 대화 목록 — 최근 30일(메인은 오래돼도), 마지막으로 쓴 때 순서(최근 먼저), 최대 200개, 안 읽은 코치 말 수. 메인의 이름표는 늘 '메인 대화'.
 * 메인은 자리를 따로 받는다(2026-12-09 R2) — 더 새 주제 대화가 200개 넘게 쌓여도 메인은 빠지지 않는다(주제는 199개까지).
 */
export async function listThreads(db: Db, userId: string, now: Date): Promise<ThreadRow[]> {
  const select = { id: true, title: true, kind: true, lastActiveAt: true, source: true, mainOf: true } as const;
  const [main, topics, unread] = await Promise.all([
    db.coachThread.findFirst({ where: { userId, mainOf: userId }, select }),
    db.coachThread.findMany({
      where: { userId, mainOf: null, lastActiveAt: { gte: keepFrom(now) } },
      orderBy: [{ lastActiveAt: 'desc' }, { id: 'asc' }],
      take: THREAD_LIST_MAX,
      select,
    }),
    db.coachMessage.findMany({ where: unreadWhere(userId, now), select: { threadId: true } }),
  ]);
  const counts = new Map<string, number>();
  for (const m of unread) if (m.threadId) counts.set(m.threadId, (counts.get(m.threadId) ?? 0) + 1);
  return withMainSlot(main, topics).map((t) => ({
    id: t.id,
    title: t.mainOf ? MAIN_TITLE : t.title,
    kind: t.kind,
    lastActiveAt: t.lastActiveAt,
    unread: counts.get(t.id) ?? 0,
    source: readSource(t.source),
    main: t.mainOf != null,
  }));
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

/** 이름 바꾸기 — 본인 주제 대화 · 1~40자만(메인은 늘 '메인 대화'라 바꾸지 않는다) */
export async function renameThread(db: Db, userId: string, id: string, title: string): Promise<boolean> {
  const clean = cleanTitle(title);
  if (!clean) return false;
  const r = await db.coachThread.updateMany({ where: { id, userId, mainOf: null }, data: { title: clean, titleByUser: true } });
  return r.count > 0;
}

/**
 * 대화 지우기 — 본인 대화와 그 마디만. 목표 · 계획 · 동의는 그대로.
 * 메인은 마디만 비우고 같은 번호로 남는다(제목도 처음으로) — 지운 뒤 메인에서 보낸 첫 말이 그 메인으로 간다.
 * 메인을 비우면 그 대화 세대를 올린다(R2) — 비우기 전에 시작한 늦은 답 · 같은 번호 다시 보내기가 저장되지 않는다.
 */
export async function deleteThread(db: Db, userId: string, id: string): Promise<boolean> {
  const own = await db.coachThread.findFirst({ where: { id, userId }, select: { mainOf: true } });
  if (!own) return false;
  /* 그 대화의 보내기 번호는 다시 저장하지 않는다(R2 추가 — 다른 기기에서 주제를 지운 뒤 같은 번호로 다시 보내도 되살아나지 않게) */
  await markCleared(db, userId, await requestIdsOf(db, userId, [id]));
  await db.coachMessage.deleteMany({ where: { userId, threadId: id } });
  if (own.mainOf) await db.coachThread.updateMany({ where: { id, userId }, data: { title: MAIN_TITLE, titleByUser: false, clearGen: { increment: 1 } } });
  else await db.coachThread.deleteMany({ where: { id, userId } });
  return true;
}

/** 대화 기록 모두 지우기 — 모든 마디 · 주제 대화를 지우고 메인은 빈 채로 같은 번호에 남긴다. 계정 세대를 올린다(R2). 사용자 잠금 안에서 */
export async function clearThreads(db: Db, userId: string): Promise<void> {
  await db.coachProfile.updateMany({ where: { userId }, data: { chatGen: { increment: 1 } } });
  await markCleared(db, userId, await requestIdsOf(db, userId, null));
  await db.coachMessage.deleteMany({ where: { userId } });
  await db.coachThread.deleteMany({ where: { userId, mainOf: null } });
  await db.coachThread.updateMany({ where: { userId }, data: { title: MAIN_TITLE, titleByUser: false } });
}

/** AI 끄기 — 모든 마디 · 대화(메인까지)를 지우고 계정 세대를 올린다(R2). 다음에 열면 새 번호의 빈 메인이 생긴다. 사용자 잠금 안에서 */
export async function dropAllThreads(db: Db, userId: string): Promise<void> {
  await db.coachProfile.updateMany({ where: { userId }, data: { chatGen: { increment: 1 } } });
  await markCleared(db, userId, await requestIdsOf(db, userId, null));
  await db.coachMessage.deleteMany({ where: { userId } });
  await db.coachThread.deleteMany({ where: { userId } });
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

/** 한 번에 지우는 대화 수 — 한 사람 잠금 트랜잭션이 길어지지 않게 */
const PRUNE_BATCH = 200;

/**
 * 30일 넘게 안 쓴 대화와 그 마디를 지운다(매일 작업). 메인 줄은 남긴다(오래된 마디는 매일 작업이 따로 지운다 — 빈 메인이 같은 번호로 남는다).
 * 고르기는 잠금 밖에서, 지우기는 그 사람 잠금 안에서 30일 선을 다시 보고 한다(2026-12-11 감사 12) — 고른 뒤 선수가 그 대화에 답하면
 * (보내기 저장도 같은 잠금 · lastActiveAt 을 올린다) 그 대화는 남는다.
 */
export async function pruneThreads(db: PrismaClient, now: Date): Promise<number> {
  /* 지운 대화의 보내기 번호도 30일이 지나면 지운다(앱은 보내지 못한 마디를 메모리에만 둔다 — 그보다 오래 다시 보낼 일이 없다) */
  await db.coachClearedRequest.deleteMany({ where: { createdAt: { lt: keepFrom(now) } } });
  const old = await db.coachThread.findMany({ where: { lastActiveAt: { lt: keepFrom(now) }, mainOf: null }, select: { id: true, userId: true } });
  if (!old.length) return 0;
  const byUser = new Map<string, string[]>();
  for (const t of old) byUser.set(t.userId, [...(byUser.get(t.userId) ?? []), t.id]);
  let n = 0;
  for (const [userId, all] of byUser) {
    for (let i = 0; i < all.length; i += PRUNE_BATCH) {
      const batch = all.slice(i, i + PRUNE_BATCH);
      n += await db.$transaction(async (tx) => {
        await lockCoachChat(tx, userId);
        const still = await tx.coachThread.findMany({ where: { id: { in: batch }, userId, mainOf: null, lastActiveAt: { lt: keepFrom(now) } }, select: { id: true } });
        if (!still.length) return 0;
        const ids = still.map((t) => t.id);
        await tx.coachMessage.deleteMany({ where: { userId, threadId: { in: ids } } });
        return (await tx.coachThread.deleteMany({ where: { id: { in: ids }, userId } })).count;
      });
    }
  }
  return n;
}

/* ───────── COACH-UX-135 5 — 대화 찾기 · 결과 자리로 열기 ───────── */

export type SearchHitRow = { id: string; threadId: string; role: string; text: string; createdAt: Date };

/**
 * 본문 찾기 — 그 사람의 30일 안 마디(메인 · 주제, 지운 대화는 줄째 없다)에서 글자 그대로(strpos, 와일드카드 없음 · 대소문자 무시).
 * 최근 먼저, 같은 시각은 번호 차례 — 이어 받기 표지(시각 · 번호) 뒤부터 take 개. 보관 규칙: 주제는 30일 안에 쓴 대화만, 메인은 늘(마디는 30일 안만).
 * 비용: (userId, createdAt) 색인으로 그 사람의 30일 마디만 훑는다. AI 는 부르지 않는다.
 */
export async function searchMessages(db: Db, userId: string, q: string, cursor: { at: string; id: string } | null, take: number, now: Date): Promise<SearchHitRow[]> {
  const keep = keepFrom(now);
  const after = cursor ? Prisma.sql`AND (m."createdAt" < ${new Date(cursor.at)} OR (m."createdAt" = ${new Date(cursor.at)} AND m."id" < ${cursor.id}))` : Prisma.empty;
  return db.$queryRaw<SearchHitRow[]>`
    SELECT m."id", m."threadId", m."role", m."text", m."createdAt"
    FROM "CoachMessage" m
    JOIN "CoachThread" t ON t."id" = m."threadId" AND t."userId" = ${userId}
    WHERE m."userId" = ${userId}
      AND m."createdAt" >= ${keep}
      AND (t."mainOf" IS NOT NULL OR t."lastActiveAt" >= ${keep})
      AND strpos(lower(m."text"), lower(${q})) > 0
      ${after}
    ORDER BY m."createdAt" DESC, m."id" DESC
    LIMIT ${take}`;
}

/** 제목 찾기 — 30일 안 주제 대화(메인 이름은 고정이라 빼고), 최근 먼저 */
export async function searchTitles(db: Db, userId: string, q: string, take: number, now: Date): Promise<{ id: string; title: string; lastActiveAt: Date }[]> {
  return db.$queryRaw<{ id: string; title: string; lastActiveAt: Date }[]>`
    SELECT t."id", t."title", t."lastActiveAt" FROM "CoachThread" t
    WHERE t."userId" = ${userId} AND t."mainOf" IS NULL AND t."lastActiveAt" >= ${keepFrom(now)} AND strpos(lower(t."title"), lower(${q})) > 0
    ORDER BY t."lastActiveAt" DESC, t."id" ASC
    LIMIT ${take}`;
}

/**
 * 찾은 마디의 자리로 열기 — 그 대화의 마지막 40마디 안이면 평소 창 그대로(found, partial false), 밖이면 그 마디 앞 10 · 뒤 29 창(partial — 더 새 마디가 있다).
 * 그 사람 · 그 대화 · 30일 안 마디만(아니면 null — 평소 창으로).
 */
export async function threadMessagesAround(db: Db, userId: string, threadId: string, messageId: string, now: Date): Promise<{ rows: ThreadMessageRow[]; partial: boolean } | null> {
  const keep = keepFrom(now);
  const target = await db.coachMessage.findFirst({ where: { id: messageId, userId, threadId, createdAt: { gte: keep } }, select: { id: true, createdAt: true } });
  if (!target) return null;
  const latest = await threadMessages(db, userId, threadId, now);
  if (latest.some((m) => m.id === target.id)) return { rows: latest, partial: false };
  const at = target.createdAt;
  const [older, newer] = await Promise.all([
    db.coachMessage.findMany({
      where: { userId, threadId, createdAt: { gte: keep }, OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: target.id } }] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
      select: MESSAGE_SELECT,
    }),
    db.coachMessage.findMany({
      where: { userId, threadId, OR: [{ createdAt: { gt: at } }, { createdAt: at, id: { gte: target.id } }] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: THREAD_LOAD - 10,
      select: MESSAGE_SELECT,
    }),
  ]);
  return { rows: merged(older, newer), partial: true };
}
