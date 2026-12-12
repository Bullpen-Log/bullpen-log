import 'server-only';
import { coachDelivery, lockNotificationOwner, notificationClock } from '@/lib/notification-delivery';
import type { PrismaClient } from '@prisma/client';
import { lockCoachChat, postToMain } from '@/lib/coach/threads';
import { readCoachStyle } from '@/lib/coach/style';
import { readNotifyPrefs } from '@/lib/coach/notify-prefs';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { appsFor, isExpoToken, type AppName } from '@/lib/notify-rules';
import { coachPaid } from '@/lib/coach-access';
import { consentRecordsOf, healthConsentFor } from '@/lib/analysis-consent-store';
import { coachAiConsentOf } from '@/lib/coach/ai-consent';
import { GOAL_TRIGGERS } from '@/lib/coach/goal';
import { goalLogsOf, goalStateOf } from '@/lib/coach/goal-db';
import {
  NUDGE_TITLES,
  RECHECK_EVERY_DAYS,
  RECHECK_PUSH,
  goalDayNudge,
  goalLogNudge,
  nudgeChatText,
  nudgePushText,
  nudgeTitleOf,
  painNudge,
  recheckNudge,
  type Nudge,
  type PainPart,
} from '@/lib/coach/nudge';
import { LEGACY_DAILY_CAP, MAX_ATTEMPTS, SENTISH, finish, legacySentOn } from '@/lib/coach/nudge-ledger';
import { afterRecordNudges, afterRestSignalNudges } from '@/lib/coach/proactive-plan';
import { expoPushSender, lastLook, pushOnce, type PushSender } from '@/lib/coach/proactive-send';
import { mechFocusFrom, readProgramState } from '@/lib/mechanics/program';

/**
 * 코치가 먼저 말 걸기 보내기(자비스 3단계, 글은 lib/coach/nudge.ts). 저장 · 체크인 동작은 after() 로 부른다 — 실패는 삼킨다(본 동작을 막지 않는다).
 * 받는 사람: 코치 진행 중 · 유료 · 먼저 말 걸기 켬. 대화에 남기는 말은 AI 동의가 있을 때만, 건강정보가 든 말(통증)은 건강 동의도 있어야.
 * 2026-12-09: 대화 말은 메인 대화로(새 대화를 만들지 않는다). 알림 제목은 지금 고른 코치 이름.
 *
 * 2026-12-11(docs/work-orders/coach-final-dec11.md 5절) — 결정 · 상한 · 중복 막기를 장부(CoachNudge)의 안정된 사건 열쇠로 한다:
 * goal-log:<목표>:<기록 날짜> · goal-day:<목표>:<날짜> · recheck:<날짜> · pain:<현지 날짜>. 사용자 잠금(코치 AI 동의 거두기와 같은 잠금) 안에서
 * 같은 열쇠 · 하루 상한(2, 통증은 안전 길이라 밖)을 보고 동의를 다시 읽은 뒤 장부 줄 · 대화 말 · 알림함 줄을 한 트랜잭션으로 남긴다 — 동시에 와도 하나만,
 * 다시 돌아도 대화 · 알림함에 같은 말이 두 번 쌓이지 않는다. 동의를 잠금 안에서 읽으므로 확인과 남기기 사이에 동의를 거두면 남기지 않는다(점검 지적).
 * 통증 안전 길: 폰 알림은 AI 동의가 없어도 간다(대화 말만 AI · 건강 동의가 있어야). 대화 말을 못 남기면 알림 글도 코치 메시지를 말하지 않는다(일반 문장 ·
 * 오늘 운동 화면). 폰 알림 글은 격식체 · 계정 언어(nudgePushText), 대화 말은 계정 언어의 말투(nudgeChatText). 제목은 그 언어의 코치 이름.
 * 옛 제목 · 옛 본문 찾기는 배포 날의 전환용으로만 남긴다(이 장부가 생기기 전에 이미 보낸 같은 알림 · 그날 보낸 옛 알림 수).
 */
export type LegacySendOptions = { push?: PushSender; now?: Date; db?: PrismaClient };

const KST = 'Asia/Seoul';
/** 하루는 실제 한국 날짜(알림 시각이 실제 시각이라 — app/actions/coach-chat.ts windowsOf 와 같은 까닭) */
const kstDate = (now: Date) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
/** 기존 먼저 말 걸기의 버릴 때 — 그 뒤에는 제공자가 전달하지 않는다 */
const LEGACY_VALID_MS = 6 * 3_600_000;

type SendCtx = { eventKey: string; localDate: string; now: Date; push: PushSender; db: PrismaClient };

async function send(userId: string, n: Nudge, c: SendCtx): Promise<boolean> {
  const db = c.db;
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  const pre = await db.coachProfile.findUnique({ where: { userId }, select: { status: true, nudges: true } });
  if (!user || pre?.status !== 'active' || !pre.nudges || !(await coachPaid(user))) return false;
  const dayStart = new Date(`${c.localDate}T00:00:00+09:00`);
  const done = await db.$transaction(async (tx) => {
    // Same order as reminder eligibility checks. The page snapshot cannot overtake this write.
    await lockNotificationOwner(tx, userId);
    await lockCoachChat(tx, userId);
    /* 같은 사건 열쇠 — 동시 실행 · 다시 돌기는 여기서 멈춘다 */
    if (await tx.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey: c.eventKey } }, select: { id: true } })) return null;
    const prof = await tx.coachProfile.findUnique({ where: { userId }, select: { status: true, nudges: true, style: true, notify: true } });
    if (prof?.status !== 'active' || !prof.nudges) return null;
    const center = coachDelivery(await tx.notificationPreference.findUnique({ where: { userId } }), c.now);
    if (center.mode === 'off') return null;
    /* 배포 날의 전환 — 이 장부가 생기기 전에 오늘 보낸 옛 알림: 같은 옛 본문이면 이미 보낸 것, 수는 하루 상한에 더한다 */
    const first = await tx.coachNudge.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
    const old = await tx.notification.findMany({
      where: { userId, kind: 'coach', title: { in: [...NUDGE_TITLES] }, createdAt: { gte: dayStart, ...(first ? { lt: first.createdAt } : {}) } },
      select: { body: true },
    });
    if (old.some((o) => o.body === n.push || (o.body !== null && n.legacy?.includes(o.body)))) return null;
    if (!n.safety && (await legacySentOn(tx, userId, c.localDate, KST, c.now)) + old.length >= LEGACY_DAILY_CAP) return null;
    /* 동의는 잠금 안에서 — 'AI 끄기'(revokeCoachAi)가 같은 잠금을 쓰므로 확인과 남기기 사이에 거둘 수 없다 */
    const [ai, health] = await Promise.all([consentRecordsOf(userId, 'coachAi', tx).then(coachAiConsentOf), healthConsentFor(userId, tx)]);
    const chatOk = !!n.chat && ai.valid && (!n.health || health.valid);
    /* 대화 말이 본체인 알림(다시 재기)은 동의가 없으면 보내지 않는다. 통증(안전 길)은 대화 말 없이 폰 알림만 */
    if (n.chat && !chatOk && !n.safety) return null;
    const style = readCoachStyle(prof.style);
    const locale = readNotifyPrefs(prof.notify).locale ?? 'ko';
    const text = nudgePushText(n, locale, chatOk);
    const title = nudgeTitleOf(style, locale);
    const row = await tx.coachNudge.create({
      data: {
        userId,
        eventKey: c.eventKey,
        kind: n.kind,
        coach: style.coach,
        localDate: dbDate(c.localDate),
        timeZone: KST,
        dueAt: c.now,
        expiresAt: new Date(c.now.getTime() + LEGACY_VALID_MS),
        status: 'sending',
        attempts: 1,
        sentAt: c.now,
        reason: n.chat && !chatOk ? 'no-chat-consent' : null,
      },
      select: { id: true, expiresAt: true },
    });
    /* 메인 대화에 코치 말 한 마디(2026-12-09) — 안 읽음 표시 · 메인이 없으면 사용자 잠금 안에서 고르거나 만든다 */
    if (chatOk && n.chat) await postToMain(tx, userId, { text: nudgeChatText(n.chat, style, locale), act: n.chat.act ?? null, now: c.now });
    await tx.notification.create({ data: { id: row.id, userId, kind: 'coach', category: 'coach', title, body: text.body, link: text.link, createdAt: await notificationClock(tx) } });
    return { row, title, ...text, push: center.mode === 'push' };
  });
  if (!done) return false;
  /* 폰 알림 — 싱커가 먼저(없으면 덕아웃 앱, lib/notify-rules.ts). 기기가 없으면 알림함만 */
  const devices = await db.pushDevice.findMany({ where: { userId }, select: { token: true, app: true } });
  const target = new Set(appsFor('coach', new Set(devices.map((d) => d.app as AppName))));
  const picked = devices.filter((d) => target.has(d.app as AppName) && isExpoToken(d.token));
  const look = await lastLook(db, userId, picked.map((d) => d.token), done.row.id);
  const center = coachDelivery(look?.common ?? null, c.now);
  const allowed = done.push && look?.active && !look.hidden && center.mode === 'push';
  const r = await pushOnce(db, c.push, { userId, devices: allowed ? picked : [] }, {
    title: done.title, body: done.body, link: done.link, expiresAt: done.row.expiresAt,
    sound: center.sound, data: { notificationId: done.row.id },
  });
  if (r.tickets) await db.notification.updateMany({ where: { userId, id: done.row.id }, data: { pushTickets: r.tickets } }).catch(() => undefined);
  await finish(db, { id: done.row.id, expiresAt: done.row.expiresAt, attempts: MAX_ATTEMPTS }, r.outcome, c.now, r.why);
  return true;
}

const quiet = async (what: string, run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (e) {
    console.error(`[coach nudge ${what}]`, e);
  }
};

const ctxOf = (eventKey: string, localDate: string, o: LegacySendOptions = {}, now = o.now ?? new Date()): SendCtx => ({
  eventKey,
  localDate,
  now,
  push: o.push ?? expoPushSender,
  db: o.db ?? prisma,
});

/** 투구 기록을 새로 남긴 뒤 — 목표로 정한 종류면 '어땠어요?'. 그리고 주간 리뷰 날이면 그 주 기록이 생겼으니 시간 알림 후보를 다시 본다 */
export function nudgeAfterPitchLog(userId: string, savedDate: string, sessionType: string, o: LegacySendOptions = {}) {
  return quiet('pitch-log', async () => {
    await afterRecordNudges(userId, { db: o.db, now: o.now });
    if (!(GOAL_TRIGGERS as readonly string[]).includes(sessionType)) return;
    const db = o.db ?? prisma;
    const row = await db.coachGoal.findUnique({ where: { userId } });
    const goal = goalStateOf(row);
    if (!goal || !row) return;
    const today = toDateKey(appNow());
    const n = goalLogNudge(goal, await goalLogsOf(userId, goal, today), today, savedDate);
    const now = o.now ?? new Date();
    if (n) await send(userId, n, ctxOf(`goal-log:${row.id}:${savedDate}`, kstDate(now), o, now));
  });
}

/** 체크인을 저장한 뒤 — 어깨 · 팔꿈치 통증이면 그날 김강단 시작 알림을 취소하고(쉬는 신호), 대화에 쉬기 먼저 한마디(안전 길) */
export function nudgeAfterCheckin(userId: string, parts: PainPart[], o: LegacySendOptions = {}) {
  const n = painNudge(parts);
  if (!n) return Promise.resolve();
  return quiet('checkin', async () => {
    await afterRestSignalNudges(userId, { db: o.db, now: o.now });
    const now = o.now ?? new Date();
    const day = kstDate(now);
    await send(userId, n, ctxOf(`pain:${day}`, day, o, now));
  });
}

/** 매일 18시 크론 — 확인할 날이 오늘 · 어제인 열린 목표. 보낸 수 */
export async function sendGoalDayNudges(today: string, o: LegacySendOptions = {}): Promise<number> {
  const db = o.db ?? prisma;
  const yesterday = shiftDateKey(today, -1);
  const rows = await db.coachGoal.findMany({ where: { status: 'open', checkOn: { gte: dbDate(yesterday), lte: dbDate(today) } } });
  let sent = 0;
  for (const row of rows) {
    await quiet('goal-day', async () => {
      const goal = goalStateOf(row);
      if (!goal) return;
      const n = goalDayNudge(goal, await goalLogsOf(row.userId, goal, today), today);
      if (n && (await send(row.userId, n, ctxOf(`goal-day:${row.id}:${today}`, today, o)))) sent++;
    });
  }
  return sent;
}

/**
 * 매일 18시 크론 — 3D 다시 재기(lib/coach/nudge.ts recheckNudge). 최근 4주 안에 메커니즘 세션을 한 사람만 본다. 보낸 수.
 * 지난번 보낸 날은 장부(recheck:<날짜>)와, 배포 날의 전환으로 옛 본문(RECHECK_PUSH)의 옛 알림에서 찾는다.
 * ponytail: 사람마다 줄 몇 개를 더 읽는다 — 메커니즘을 하는 사람이 많아지면 알림 · 체크인을 한 번에 묶어 읽기
 */
export async function sendRecheckNudges(today: string, o: LegacySendOptions = {}): Promise<number> {
  const db = o.db ?? prisma;
  const rows = await db.mechanicsProgram.findMany({
    where: { lastSessionOn: { gte: dbDate(shiftDateKey(today, -RECHECK_EVERY_DAYS)) }, user: { coachProfile: { status: 'active', nudges: true } } },
    select: { userId: true, progress: true, lastSessionOn: true },
  });
  let sent = 0;
  for (const row of rows) {
    await quiet('recheck', async () => {
      const focus = readProgramState(row.progress).focus;
      if (!focus) return;
      const [ledger, old, pain] = await Promise.all([
        db.coachNudge.findFirst({ where: { userId: row.userId, kind: 'recheck', status: { in: [...SENTISH] } }, orderBy: { sentAt: 'desc' }, select: { sentAt: true } }),
        db.notification.findFirst({
          where: { userId: row.userId, kind: 'coach', title: { in: [...NUDGE_TITLES] }, body: RECHECK_PUSH },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
        db.dailyCheckin.findFirst({
          where: { userId: row.userId, date: { gte: dbDate(shiftDateKey(today, -2)) }, OR: [{ shoulder: '통증' }, { elbow: '통증' }] },
          select: { id: true },
        }),
      ]);
      const lastAt = [ledger?.sentAt, old?.createdAt].filter((x): x is Date => !!x).sort((a, b) => b.getTime() - a.getTime())[0];
      const r = focus.review;
      const n = recheckNudge(
        {
          startedOn: focus.startedOn,
          finished: mechFocusFrom(focus).finished,
          baselineOn: r ? toDateKey(new Date(r.baseline.savedAt)) : null,
          followupOns: r ? r.followups.map((f) => toDateKey(new Date(f.linkedAt))) : [],
          lastSessionOn: row.lastSessionOn ? keyOfDbDate(row.lastSessionOn) : null,
        },
        today,
        lastAt ? toDateKey(lastAt) : null,
        !!pain
      );
      if (n && (await send(row.userId, n, ctxOf(`recheck:${today}`, today, o)))) sent++;
    });
  }
  return sent;
}
