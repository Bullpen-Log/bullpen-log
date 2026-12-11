import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { dueBacklog, expirePending, sweepStuck } from '@/lib/coach/nudge-ledger';
import { nudgeShadow, planUser } from '@/lib/coach/proactive-plan';
import { dispatchDue, expoPushSender, type DispatchResult, type PushSender } from '@/lib/coach/proactive-send';

/**
 * 코치 시간 알림 크론(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 5절) — GET /api/cron/coach, 10분마다(vercel.json crons).
 * Vercel 이 `Authorization: Bearer <CRON_SECRET>` 를 붙인다. 비밀이 없거나 머리가 다르면 401(시간이 새지 않는 비교).
 * 차례: ① 10분 넘게 'sending' 에 멈춘 줄 → 'unknown' ② 버릴 때가 지난 pending → 'expired' ③ 알림을 켠 계정(notify.on)만 오늘 · 이번 주
 * 후보를 정한다(전 회원을 훑지 않는다 — 박응원은 운동 저장이 정하고 여기서는 놓친 것만 잇는다) ④ 보낼 때가 온 줄을 (status, dueAt) 색인으로 묶음만큼 보낸다.
 * 매일 18시 크론(app/api/cron/daily)과 따로 — 그 작업 · 섭취 기록 크론의 장애와 섞이지 않게. 생성 AI 를 부르지 않는다.
 */
export type CoachCronRuntime = {
  db: PrismaClient;
  now: () => Date;
  push: PushSender;
  shadow: boolean;
  /** 한 번에 집는 보낼 줄 수(여러 번 — 한 실행에 DISPATCH_PAGES 번까지) · 한 실행에 정할 계정 수(넘치면 다음 실행이 이어서 — 돌아가며) */
  batch: number;
  users: number;
  /** 정하기에 쓸 시간 예산(ms) — 넘으면 남은 계정은 다음 실행에서. 보내기는 예산과 상관없이 한다 */
  budgetMs?: number;
  /**
   * 보내기 마감(ms, 실행 시작부터 — now() 로 잰다). 넘으면 새로 집지 않고, 집었어도 제공자를 부르기 전이면 되돌린다(다음 실행에서). 함수 한도(maxDuration 60초)
   * 안에서 마지막 제공자 호출(최대 10초)까지 끝나게 둔다(2026-12-11 감사 15).
   */
  dispatchMs?: number;
};

/**
 * 크론 요약(라우트가 그대로 돌려준다) — 수 · 분만, 개인 정보 · 본문 없음. errors 는 정하기 오류 + 보내기 오류(집기 전에 던진 줄).
 * dueLeft · oldestDueMin 은 실행이 끝난 뒤에도 보낼 수 있는데(때가 됐고 버릴 때 전) 남은 줄 수와 그중 가장 오래 기다린 분(없으면 null) — 밀림 · 굶김을 본다(감사 24).
 */
export type CoachCronSummary = {
  stuck: number;
  expired: number;
  users: number;
  planned: number;
  dispatched: Record<string, number>;
  errors: number;
  planErrors: number;
  dispatchErrors: number;
  dueLeft: number;
  oldestDueMin: number | null;
};

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/** Vercel 크론의 머리가 맞나 — 비밀이 없으면 늘 막는다 */
export function coachCronAuthorized(authorization: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  return timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${secret}`));
}

export function appCoachCronRuntime(): CoachCronRuntime {
  return { db: prisma, now: () => new Date(), push: expoPushSender, shadow: nudgeShadow(), batch: 100, users: 1000, budgetMs: 40_000, dispatchMs: DISPATCH_MS };
}

/** 한 실행에 보내기를 몇 묶음까지 — 밀린 줄이 많아도 한 실행이 끝없이 돌지 않게 */
const DISPATCH_PAGES = 10;
/** 보내기 마감 기본(실행 시작부터) — 라우트 maxDuration 60초 안에 마지막 제공자 호출(10초)까지 */
const DISPATCH_MS = 45_000;

/** 알림을 켠 계정만(코치 진행 중 · 먼저 말 걸기 켬 · notify.on) — 번호만 읽는다 */
async function optedIn(db: PrismaClient): Promise<string[]> {
  const rows = await db.coachProfile.findMany({
    where: { status: 'active', nudges: true, notify: { path: ['on'], equals: true } },
    orderBy: { userId: 'asc' },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

const GOLDEN = (Math.sqrt(5) - 1) / 2;

/**
 * 이번 실행이 정할 계정 — 실행마다(10분 칸마다) 시작 자리를 옮긴다. 계정이 limit 보다 적어도 옮긴다: 시간 예산이 앞에서 끊으면 늘 같은 앞 계정만
 * 정하던 것(2026-12-11 검수 보완). 시작 자리는 칸 번호 × 황금비의 소수 부분 — 이어지는 시작 자리가 고르게 퍼져, 한 실행에 앞 k 명만 정해도
 * 약 2·⌈n/k⌉ 실행 안에 모두 차례가 온다(저장할 커서 없이 · 같은 칸이면 같은 순서).
 */
export function plannedSlice(ids: readonly string[], limit: number, now: Date): string[] {
  const n = ids.length;
  if (n === 0) return [];
  const slot = Math.floor(now.getTime() / 600_000);
  const start = Math.min(n - 1, Math.floor(((slot * GOLDEN) % 1) * n));
  return Array.from({ length: Math.min(limit, n) }, (_, i) => ids[(start + i) % n]);
}

/**
 * 때가 된 줄을 묶음으로 — 이번 실행에서 본 줄은 다시 집지 않는다(확실히 안 간 푸시는 다음 실행 · 10분 뒤에 다시 해 본다). 집기 전에 던진 줄도 본 줄로 넘어가고
 * 묶음 수에 세어, 오류가 묶음 앞을 채워도 다음 묶음으로 간다(2026-12-11 감사 24: 예전에는 보낸 수로만 다음 묶음을 정해 오류 줄 뒤의 건강한 줄이 남았다).
 * 시계는 단계마다 새로(rt.now()), 마감을 넘기면 멈춘다.
 */
async function dispatchAll(rt: CoachCronRuntime, out: CoachCronSummary, seen: Set<string>, deadline: Date) {
  for (let page = 0; page < DISPATCH_PAGES; page++) {
    const now = rt.now();
    if (now.getTime() >= deadline.getTime()) break;
    const res: DispatchResult[] = await dispatchDue({ db: rt.db, now, push: rt.push, shadow: rt.shadow, clock: rt.now, deadline }, rt.batch, seen);
    for (const r of res) {
      const k = r.result === 'blocked' ? `blocked:${r.block}` : r.result;
      out.dispatched[k] = (out.dispatched[k] ?? 0) + 1;
      if (r.result === 'error') out.dispatchErrors++;
    }
    if (res.length < rt.batch) break;
  }
}

export async function runCoachCron(rt: CoachCronRuntime): Promise<CoachCronSummary> {
  const now = rt.now();
  const started = Date.now();
  const deadline = new Date(now.getTime() + (rt.dispatchMs ?? DISPATCH_MS));
  const out: CoachCronSummary = { stuck: 0, expired: 0, users: 0, planned: 0, dispatched: {}, errors: 0, planErrors: 0, dispatchErrors: 0, dueLeft: 0, oldestDueMin: null };
  out.stuck = await sweepStuck(rt.db, now);
  out.expired = await expirePending(rt.db, now);
  /* 때가 된 줄부터(늦지 않게) — 그다음 정하기, 방금 정해 바로 때가 된 줄(늦게 온 기록 · 버릴 때 안)을 한 번 더 */
  const seen = new Set<string>();
  await dispatchAll(rt, out, seen, deadline);
  const users = plannedSlice(await optedIn(rt.db), rt.users, now);
  for (const id of users) {
    /* 예산을 넘으면 남은 계정은 다음 실행에서 — 그래도 한 실행에 적어도 한 계정은 정한다(앞의 보내기가 예산을 다 써도 차례가 나아가게) */
    if (out.users > 0 && rt.budgetMs !== undefined && Date.now() - started > rt.budgetMs) break;
    out.users++;
    try {
      const r = await planUser(rt.db, id, now, { mode: 'ensure', shadow: rt.shadow });
      out.planned += r.filter((x) => x.result === 'inserted' || x.result === 'updated').length;
    } catch (e) {
      out.planErrors++;
      console.error('[coach cron plan]', e instanceof Error ? e.message : 'unknown');
    }
  }
  await dispatchAll(rt, out, seen, deadline);
  out.errors = out.planErrors + out.dispatchErrors;
  /* 남은 밀림 — 실행이 끝난 때 기준(보낼 수 있는데 아직 pending) */
  const end = rt.now();
  const left = await dueBacklog(rt.db, end);
  out.dueLeft = left.count;
  out.oldestDueMin = left.oldestDueAt ? Math.max(0, Math.round((end.getTime() - left.oldestDueAt.getTime()) / 60_000)) : null;
  return out;
}

/** GET /api/cron/coach 의 몸체 — 라우트와 시험이 같은 것을 부른다 */
export async function handleCoachCron(req: Request, secret: string | undefined, rt?: Partial<CoachCronRuntime>): Promise<Response> {
  if (!coachCronAuthorized(req.headers.get('authorization'), secret)) return new Response('unauthorized', { status: 401 });
  try {
    const summary = await runCoachCron({ ...appCoachCronRuntime(), ...rt });
    return Response.json({ ok: true, ...summary });
  } catch (e) {
    console.error('[coach cron]', e instanceof Error ? e.message : 'unknown');
    return Response.json({ ok: false }, { status: 500 });
  }
}
