import 'server-only';
import type { CoachNudge, Prisma, PrismaClient } from '@prisma/client';
import { lockCoachChat } from '@/lib/coach/threads';
import { NUDGE_KINDS, type NudgeKind } from '@/lib/coach/proactive-copy';
import { localPartsOf, zonedToUtc } from '@/lib/coach/proactive-time';
import type { NudgeCandidate } from '@/lib/coach/proactive';
import { dbDate } from '@/lib/nutrition/days';
import { shiftDateKey } from '@/lib/pitch-stats';

/**
 * 코치가 먼저 보내는 알림의 결정 장부(CoachNudge, 2026-12-11 — docs/designs/2026-12-11-coach-proactive-notifications.md 5절). 사건 하나에 한 줄(사용자 · 사건 열쇠 유일).
 * - 정하기: pending 줄을 넣는다. 같은 열쇠가 이미 있으면 아무것도 안 넣는다(재실행 · 동시 실행이 둘째 줄을 만들지 못한다). 아직 안 집힌 pending 줄은
 *   다시 정할 때(설정을 바꿈) 보낼 때 · 버릴 때만 새 결정을 따른다.
 * - 보내기: 사용자 잠금(lockCoachChat — 코치 AI 동의 거두기와 같은 잠금) 안에서 상한을 세고, 'pending → sending' 조건부 갱신으로 한 번만 집는다.
 *   집을 때 보낸 시각(sentAt)을 잡아 둔다 — 그 뒤 다른 보내기는 이 줄까지 센다.
 * - 제공자 부른 뒤: 'sent' | 'unknown'(받았는지 모름 — 다시 밀어 넣지 않는다) | 'failed'(확실히 안 감 — 유효 기간 안에서 두 번까지). 10분 넘게
 *   'sending' 에 멈춘 줄은 'unknown'(보냈는지 모른다).
 * 상태 · 까닭은 코드만 남긴다 — 본문 · 건강 글 · 기록 내용은 넣지 않는다. 생성 AI 를 부르지 않는다.
 */
export type Db = PrismaClient | Prisma.TransactionClient;

export type LedgerStatus = 'pending' | 'sending' | 'sent' | 'unknown' | 'failed' | 'cancelled' | 'expired' | 'suppressed';
/** 보냈거나 보냈을 수 있는 줄 — 상한에 센다 */
export const SENTISH = ['sending', 'sent', 'unknown'] as const;
/** 개인화 시간 알림(주간 리뷰 포함) — 현지 날짜 1회 · 최근 7일 3회(간단히 1회) 상한이 센다 */
export const PERSONAL_KINDS: readonly NudgeKind[] = NUDGE_KINDS;
/** 기존 먼저 말 걸기(목표 · 통증 · 3D 다시 재기) — 하루 두 번 상한(통증은 안전 길이라 상한 밖) */
export type LegacyKind = 'goal-log' | 'goal-day' | 'recheck' | 'pain';
export const LEGACY_KINDS: readonly LegacyKind[] = ['goal-log', 'goal-day', 'recheck', 'pain'];
export const LEGACY_DAILY_CAP = 2;
/** '이미 했음 · 오늘 건너뛰기' 답 — reply:<현지 날짜>, 그날 김강단 시작 알림을 막는다 */
export const REPLY_KIND = 'reply';
export type ReplyReason = 'done' | 'skip';
/** 'sending' 에 이만큼 넘게 멈추면 'unknown' */
export const STUCK_MS = 10 * 60_000;
/** 확실히 안 간 푸시를 다시 해 볼 횟수(처음 포함) */
export const MAX_ATTEMPTS = 2;

/** 사용자 잠금 — 결정 · 상한 · 집기 · 대화 글을 한 사용자에 대해 줄 세운다(코치 AI 동의 거두기 · 대화 지우기와 같은 잠금이라 그 사이에 끼지 않는다) */
export const lockNudges = (tx: Prisma.TransactionClient, userId: string) => lockCoachChat(tx, userId);

/** 옛 주간 리뷰 알림 제목(2026-12-11 전) — 배포 날 이미 보낸 리뷰를 다시 보내지 않게 찾는 전환용(새 길 · 기존 일요일 크론이 같이 쓴다) */
export const LEGACY_REVIEW_TITLE = '이번 주 돌아보기가 왔어요';
const LEGACY_REVIEW_WINDOW_MS = 20 * 3_600_000;

/** 옛 코드가 이 계정에 주간 리뷰를 20시간 안에 이미 보냈나 — 보냈으면 이번 주 리뷰는 간 것으로 본다(장부 열쇠가 없던 때의 알림) */
export async function legacyReviewSent(db: Db, userId: string, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - LEGACY_REVIEW_WINDOW_MS);
  return !!(await db.notification.findFirst({ where: { userId, kind: 'coach', title: LEGACY_REVIEW_TITLE, createdAt: { gte: since } }, select: { id: true } }));
}

const dataOf = (c: NudgeCandidate) => ({
  kind: c.kind,
  coach: c.coach,
  localDate: dbDate(c.localDate),
  timeZone: c.timeZone,
  dueAt: c.dueAt,
  expiresAt: c.expiresAt,
  fingerprint: c.fingerprint ?? null,
});

/**
 * 정하기 — 없으면 pending 줄을 넣는다(같은 열쇠면 아무것도 안 넣음). 이미 있는 pending 줄이 다른 때 · 코치 · 지문이면 그것만 맞춘다(아직 안 집힌 줄만).
 * 보냈거나 취소된 줄은 그대로 — 같은 사건을 두 번 보내지 않는다.
 */
export async function decide(db: Db, userId: string, c: NudgeCandidate): Promise<'inserted' | 'updated' | 'kept'> {
  const data = dataOf(c);
  const made = await db.coachNudge.createMany({ data: [{ userId, eventKey: c.eventKey, status: 'pending', ...data }], skipDuplicates: true });
  if (made.count) return 'inserted';
  const cur = await db.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey: c.eventKey } } });
  if (!cur || cur.status !== 'pending') return 'kept';
  const same =
    cur.dueAt.getTime() === data.dueAt.getTime() &&
    cur.expiresAt.getTime() === data.expiresAt.getTime() &&
    cur.coach === data.coach &&
    cur.timeZone === data.timeZone &&
    cur.localDate.getTime() === data.localDate.getTime() &&
    (cur.fingerprint ?? null) === data.fingerprint;
  if (same) return 'kept';
  const u = await db.coachNudge.updateMany({ where: { id: cur.id, status: 'pending' }, data });
  return u.count ? 'updated' : 'kept';
}

/** 아직 안 집힌 줄 하나를 까닭과 함께 취소 — 바꾼 수 */
export async function cancelPendingKey(db: Db, userId: string, eventKey: string, reason: string): Promise<number> {
  return (await db.coachNudge.updateMany({ where: { userId, eventKey, status: 'pending' }, data: { status: 'cancelled', reason } })).count;
}

/** 아직 안 집힌 그 종류 줄들을 까닭과 함께 취소 — 바꾼 수 */
export async function cancelPendingKinds(db: Db, userId: string, kinds: readonly string[], reason: string): Promise<number> {
  if (!kinds.length) return 0;
  return (await db.coachNudge.updateMany({ where: { userId, kind: { in: [...kinds] }, status: 'pending' }, data: { status: 'cancelled', reason } })).count;
}

/**
 * 상한에 셀 보낸 시각들 — 개인화 알림(주간 리뷰 포함) 중 보냈거나 보냈을 수 있는 줄. 그림자 모드(COACH_NUDGE_SHADOW=1)면 그림자로 '보냈을' 줄도 센다
 * (실제 보낼 때와 같은 빈도를 흉내 낸다). since 는 지금부터 8일 전쯤(현지 날짜 · 7일 창을 덮게).
 */
export async function sentTimes(db: Db, userId: string, since: Date, shadow = false, scope: 'timed' | 'all' = 'timed'): Promise<Date[]> {
  const rows = await db.coachNudge.findMany({
    where: {
      userId,
      ...(scope === 'timed' ? { kind: { in: [...PERSONAL_KINDS, 'workout-offer'] } } : {}),
      sentAt: { gte: since },
      OR: [{ status: { in: [...SENTISH] } }, ...(shadow ? [{ status: 'suppressed', reason: 'shadow' }] : [])],
    },
    select: { sentAt: true },
  });
  // A reminder sent by the inbox uses the same allowance even if the user later deletes it.
  const habits = await db.notification.findMany({
    where: { userId, eventKey: { startsWith: 'habit:' }, createdAt: { gte: since } },
    select: { createdAt: true },
  });
  return [...rows.flatMap((r) => (r.sentAt ? [r.sentAt] : [])), ...habits.map((r) => r.createdAt)];
}

/** 그 현지 날짜(그 시간대)에 이미 간 기존 코치 알림(목표 · 다시 재기 · 통증)이 있나 — 있으면 새 행동 알림을 더 밀어 넣지 않는다(설계 2절) */
export async function generalPushOn(db: Db, userId: string, localDate: string, tz: string, now: Date): Promise<boolean> {
  const rows = await db.coachNudge.findMany({
    where: { userId, kind: { in: [...LEGACY_KINDS] }, status: { in: [...SENTISH] }, sentAt: { gte: new Date(now.getTime() - 3 * 86_400_000) } },
    select: { sentAt: true },
  });
  return rows.some((r) => r.sentAt && localPartsOf(r.sentAt, tz).date === localDate);
}

/** 그 현지 날짜(그 시간대)에 보낸 기존 코치 알림 수(통증 포함 — 예전처럼 통증도 다른 알림의 하루 상한에는 센다) */
export async function legacySentOn(db: Db, userId: string, localDate: string, tz: string, now: Date): Promise<number> {
  const rows = await db.coachNudge.findMany({
    where: { userId, kind: { in: [...LEGACY_KINDS] }, status: { in: [...SENTISH] }, sentAt: { gte: new Date(now.getTime() - 3 * 86_400_000) } },
    select: { sentAt: true },
  });
  return rows.filter((r) => r.sentAt && localPartsOf(r.sentAt, tz).date === localDate).length;
}

/**
 * 집기 — 'pending → sending'(조건부 갱신이라 동시에 집어도 하나만 이긴다). 보낸 시각을 지금으로 잡고 시도 수를 올린다. 이겼으면 true.
 * 지금 때가 된 줄만(보낼 때 ≤ now — 2026-12-11 감사 22: 예전에는 다시 읽은 보낼 때와 같기만 보면 집어, 뒤로 옮겨진 줄을 옛 일꾼이 일찍 보냈다).
 * dueAt 을 주면 그 보낼 때일 때만 — 그새 설정을 바꿔 다시 정한 줄(보낼 때가 옮겨짐)을 옛 때에 보내지 않는다.
 */
export async function claim(db: Db, id: string, now: Date, dueAt?: Date): Promise<boolean> {
  const due = dueAt ? { equals: dueAt, lte: now } : { lte: now };
  return (await db.coachNudge.updateMany({ where: { id, status: 'pending', dueAt: due }, data: { status: 'sending', sentAt: now, attempts: { increment: 1 } } })).count === 1;
}

/**
 * 집은 뒤 제공자를 부르기 전에 멈춘 줄 되돌리기(2026-12-11 감사 15) — 아무것도 보내지 않았으니 보낸 것으로 세지 않는다(보낸 시각 비움 · 시도 수 되돌림).
 * to 가 'pending' 이면 다음에 다시(실행 마감), 아니면 그 까닭으로 끝. 이 일꾼이 집은 그 줄(sending · 그 시도 수)일 때만 바꾼다.
 */
export async function withdrawClaim(db: Db, id: string, attempts: number, to: { status: 'pending' } | { status: 'cancelled' | 'expired'; reason: string }): Promise<boolean> {
  const data = to.status === 'pending' ? { status: 'pending', sentAt: null } : { status: to.status, reason: to.reason, sentAt: null };
  return (await db.coachNudge.updateMany({ where: { id, status: 'sending', attempts }, data: { ...data, attempts: { decrement: 1 } } })).count === 1;
}

/**
 * 껐다 켜기 · 쉬기 풀기 · 시각 되돌리기처럼 설정 때문에 취소된 줄 중 한 번도 시도하지 않은 것은 지금 설정으로 다시 연다(2026-12-11 감사 20).
 * 보냈거나 · 받았는지 모르거나 · 시도한 적이 있거나 · 사실(시작함 · 건너뛰기 · 통증) · 권리 · 상한으로 끝난 줄은 그대로다.
 */
export const REOPENABLE_REASONS: ReadonlySet<string> = new Set(['off', 'paused', 'coach-changed', 'tz-changed', 'no-start-time', 'quiet', 'time-gap', 'time-ambiguous', 'next-day', 'rule-off']);
export async function reopen(db: Db, userId: string, c: NudgeCandidate, fromReason: string): Promise<boolean> {
  if (!REOPENABLE_REASONS.has(fromReason)) return false;
  const u = await db.coachNudge.updateMany({
    where: { userId, eventKey: c.eventKey, status: 'cancelled', reason: fromReason, attempts: 0, sentAt: null },
    data: { status: 'pending', reason: null, ...dataOf(c) },
  });
  return u.count === 1;
}

export type PushOutcome = 'sent' | 'unknown' | 'failed' | 'inbox-only';

/**
 * 제공자를 부른 뒤 — 'sending' 줄만 바꾼다(그새 멈춤 정리가 'unknown' 으로 바꿨으면 그대로). 확실히 안 갔고 다시 해 볼 수 있는 푸시(retryable — 요청 전체가
 * 확실히 안 감 · 받는 곳마다 다시 해 볼 거절)는 시도가 남고 유효 기간 안이면 다시 pending(다음 크론이 다시 집는다 · 알림함 줄은 다시 만들지 않는다), 아니면 'failed'.
 * 알림함만 남긴 것(기기 없음)은 'sent' · 까닭 'inbox-only'.
 */
export async function finish(
  db: Db,
  row: Pick<CoachNudge, 'id' | 'expiresAt'> & { attempts: number },
  outcome: PushOutcome,
  now: Date,
  why?: string,
  retryable = true
): Promise<LedgerStatus> {
  if (outcome === 'failed' && retryable && row.attempts < MAX_ATTEMPTS && now.getTime() < row.expiresAt.getTime()) {
    await db.coachNudge.updateMany({ where: { id: row.id, status: 'sending' }, data: { status: 'pending', sentAt: null, reason: 'retry' } });
    return 'pending';
  }
  const status: LedgerStatus = outcome === 'inbox-only' ? 'sent' : outcome;
  const reason = outcome === 'inbox-only' ? 'inbox-only' : outcome === 'failed' ? (why ?? 'failed') : outcome === 'unknown' ? (why ?? 'unknown') : null;
  /* 보냄이면 앞서 적은 까닭(대화 말 없이 보낸 안전 알림 'no-chat-consent' · 다시 해 본 'retry')은 그대로 둔다 */
  await db.coachNudge.updateMany({ where: { id: row.id, status: 'sending' }, data: reason === null ? { status } : { status, reason } });
  return status;
}

/** 10분 넘게 'sending' 에 멈춘 줄 → 'unknown'(받았는지 모르니 다시 밀어 넣지 않는다). 바꾼 수 */
export async function sweepStuck(db: Db, now: Date): Promise<number> {
  return (await db.coachNudge.updateMany({ where: { status: 'sending', sentAt: { lt: new Date(now.getTime() - STUCK_MS) } }, data: { status: 'unknown', reason: 'stuck' } })).count;
}

/**
 * 크론 요약용(2026-12-11 감사 24) — 지금 보낼 수 있는데(때가 됐고 버릴 때 전) 아직 pending 인 개인화 알림 수와 그중 가장 이른 보낼 때. 개인 정보 없이 수 · 때만.
 */
export async function dueBacklog(db: Db, now: Date): Promise<{ count: number; oldestDueAt: Date | null }> {
  const where = { status: 'pending', dueAt: { lte: now }, expiresAt: { gt: now }, kind: { in: [...PERSONAL_KINDS] } };
  const [count, oldest] = await Promise.all([
    db.coachNudge.count({ where }),
    db.coachNudge.findFirst({ where, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], select: { dueAt: true } }),
  ]);
  return { count, oldestDueAt: oldest?.dueAt ?? null };
}

/** 버릴 때가 지난 pending → 'expired'. 바꾼 수 */
export async function expirePending(db: Db, now: Date): Promise<number> {
  return (await db.coachNudge.updateMany({ where: { status: 'pending', expiresAt: { lte: now } }, data: { status: 'expired', reason: 'expired' } })).count;
}

/**
 * 보낼 때가 온 pending 줄 — (status, dueAt) 색인으로, 일찍 온 것부터 limit 개(시간 알림 종류만 — 기존 먼저 말 걸기는 바로 보내 pending 이 없다).
 * skip — 이번 실행에서 이미 본 줄(다시 해 볼 줄을 같은 실행에서 곧바로 다시 집지 않게)
 */
export function dueRows(db: Db, now: Date, limit: number, skip: ReadonlySet<string> = new Set()): Promise<CoachNudge[]> {
  return db.coachNudge.findMany({
    where: { status: 'pending', dueAt: { lte: now }, kind: { in: [...PERSONAL_KINDS] }, ...(skip.size ? { id: { notIn: [...skip] } } : {}) },
    orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
    take: limit,
  });
}

/** 그 현지 날짜가 끝나는 때(다음 날 0시, 없으면 24시간 뒤) */
function endOfLocalDay(localDate: string, tz: string, now: Date): Date {
  const z = zonedToUtc(shiftDateKey(localDate, 1), 0, tz);
  return z.ok ? z.at : new Date(now.getTime() + 86_400_000);
}

/**
 * '이미 했음 · 오늘 건너뛰기' 답 — reply:<현지 날짜> 한 줄(같은 날 다시 누르면 답만 바꾼다). 운동 완료를 써 넣지 않는다(설계 3절).
 * 상한에는 안 센다(보낸 것이 아니다). 그날 아직 안 집힌 김강단 시작 알림은 취소한다.
 */
export async function recordReply(db: Db, i: { userId: string; coach: string; localDate: string; timeZone: string; reason: ReplyReason; now: Date }): Promise<void> {
  const eventKey = `${REPLY_KIND}:${i.localDate}`;
  await db.coachNudge.upsert({
    where: { userId_eventKey: { userId: i.userId, eventKey } },
    create: {
      userId: i.userId,
      eventKey,
      kind: REPLY_KIND,
      coach: i.coach,
      localDate: dbDate(i.localDate),
      timeZone: i.timeZone,
      dueAt: i.now,
      expiresAt: endOfLocalDay(i.localDate, i.timeZone, i.now),
      status: 'suppressed',
      reason: i.reason,
    },
    update: { reason: i.reason },
  });
  await cancelPendingKey(db, i.userId, `kang-start:${i.localDate}`, 'replied');
}

/* ─────────── 운영 지표(설계 5절 5 · 6절 3단계) — 장부 줄에서만. 본문 · 건강 글 · 기록 수치는 없다 ─────────── */

export type LedgerRow = Pick<CoachNudge, 'kind' | 'status' | 'reason' | 'dueAt' | 'sentAt'>;
export type LedgerSummary = {
  rows: number;
  /** 정한 후보 — 종류마다(답 줄 제외) */
  candidates: Record<string, number>;
  statuses: Record<string, number>;
  /** 막힘 · 취소 · 만료 · 실패 까닭마다(답 · 그림자 제외) */
  blocked: Record<string, number>;
  /** 보낼 때 → 실제 보낸 때(분) — 보냈거나 보냈을 수 있는 개인화 알림 */
  latency: { n: number; p50Min: number | null; p90Min: number | null; maxMin: number | null };
  /** 끄기 · 쉬기로 막힌 줄 */
  off: number;
  paused: number;
  replies: { done: number; skip: number };
  shadow: number;
  /** 이 길이 저절로 부른 생성 AI — 알림 길에는 모델을 부르는 코드가 없다(시험이 가짜 제공자 · fetch 가로채기로 0 을 본다) */
  modelCalls: number;
};

const pct = (xs: number[], p: number) => (xs.length ? xs[Math.min(xs.length - 1, Math.max(0, Math.ceil((p / 100) * xs.length) - 1))] : null);

export function summarizeLedger(rows: readonly LedgerRow[], modelCalls = 0): LedgerSummary {
  const bump = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);
  const out: LedgerSummary = { rows: rows.length, candidates: {}, statuses: {}, blocked: {}, latency: { n: 0, p50Min: null, p90Min: null, maxMin: null }, off: 0, paused: 0, replies: { done: 0, skip: 0 }, shadow: 0, modelCalls };
  const lat: number[] = [];
  for (const r of rows) {
    bump(out.statuses, r.status);
    if (r.kind === REPLY_KIND) {
      if (r.reason === 'done') out.replies.done++;
      if (r.reason === 'skip') out.replies.skip++;
      continue;
    }
    bump(out.candidates, r.kind);
    if (r.status === 'suppressed' && r.reason === 'shadow') out.shadow++;
    else if (['cancelled', 'expired', 'failed', 'suppressed'].includes(r.status) || (r.status === 'unknown' && r.reason === 'stuck')) bump(out.blocked, r.reason ?? r.status);
    if (r.reason === 'off') out.off++;
    if (r.reason === 'paused') out.paused++;
    if ((SENTISH as readonly string[]).includes(r.status) && r.sentAt && (PERSONAL_KINDS as readonly string[]).includes(r.kind)) lat.push(Math.max(0, (r.sentAt.getTime() - r.dueAt.getTime()) / 60_000));
  }
  lat.sort((a, b) => a - b);
  out.latency = { n: lat.length, p50Min: pct(lat, 50), p90Min: pct(lat, 90), maxMin: lat.length ? lat[lat.length - 1] : null };
  return out;
}
