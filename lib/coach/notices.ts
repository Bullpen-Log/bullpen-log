import 'server-only';
import { coachDelivery } from '@/lib/notification-delivery';
import type { PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { coachPaid } from '@/lib/coach-access';
import { appsFor, isExpoToken, type AppName } from '@/lib/notify-rules';
import { coachName } from '@/lib/coach/names';
import { readNotifyPrefs } from '@/lib/coach/notify-prefs';
import { readCoachStyle } from '@/lib/coach/style';
import { nudgeBody } from '@/lib/coach/proactive-copy';
import { mondayOf } from '@/lib/coach/proactive-time';
import { legacyReviewSent, lockNudges, MAX_ATTEMPTS, SENTISH, finish, withdrawClaim } from '@/lib/coach/nudge-ledger';
import { coachPaidIn, nudgeShadow } from '@/lib/coach/proactive-plan';
import { NUDGE_LINKS, expoPushSender, lastLook, sendSavedNotice, type PushSender } from '@/lib/coach/proactive-send';
import { dbDate } from '@/lib/nutrition/days';

const KST = 'Asia/Seoul';
const kstDate = (now: Date) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

/**
 * 주간 리뷰 알림(U37) — 일요일 18시(한국) 크론, 코치 진행 중 · 유료인 사람에게 한 주에 한 번. 보낸 수를 돌려준다.
 * 2026-12-11(docs/designs/2026-12-11-coach-proactive-notifications.md 2절): 코치 시간 알림을 켠 계정(notify.on + 확인한 시간대)은 새 길이 그 사람이 고른
 * 요일 · 시각에 보낸다(lib/coach/proactive-plan.ts) — 여기서는 건너뛴다. 그림자 모드(COACH_NUDGE_SHADOW=1)에는 새 길이 보내지 않으므로 모두 여기서.
 * 한 주에 한 번은 장부 열쇠 weekly:<그 주 월요일>(새 길과 같은 열쇠 — 둘이 같은 주를 두 번 보내지 못한다). 크론이 두 번 돌아도 같다.
 * 제목은 지금 코치의 그 언어 이름, 본문은 격식체 고정 문장(lib/coach/proactive-copy.ts). 알림을 누르면 코치 화면(리뷰 카드가 맨 위).
 * '코치가 먼저 말 걸기'(우산)를 끈 사람에게는 보내지 않는다(2026-12-11 — 예전에는 우산과 상관없이 보냈다).
 * 고르기(아래 목록 · 권리)는 빠른 거르기일 뿐 — 집기 직전 사용자 잠금 안에서 우산 · 진행 중 · 권리 · 길(새 길이 맡는 계정인가)을 다시 본다(2026-12-11 감사 28:
 * 고른 뒤 우산을 끄거나 구독이 끝나도 보냈다).
 */
export async function sendWeeklyReviewNotices(o: { push?: PushSender; now?: Date; db?: PrismaClient; shadow?: boolean } = {}): Promise<number> {
  const db = o.db ?? prisma;
  const now = o.now ?? new Date();
  const shadow = o.shadow ?? nudgeShadow();
  const week = mondayOf(kstDate(now));
  /* 기존 '코치가 먼저 말 걸기'(우산)를 끈 사람은 뺀다 — 설정 화면 약속(끄면 모든 코치 알림이 멈춘다, lib/coach/notify-view.ts)과 새 길(권리)과 같게 */
  const rows = await db.coachProfile.findMany({
    where: { status: 'active', nudges: true },
    select: { notify: true, user: { select: { id: true, role: true } } },
  });
  let sent = 0;
  for (const { user, notify } of rows) {
    const prefs = readNotifyPrefs(notify);
    /* 새 길이 맡는 계정 — 그 사람이 고른 때에 보낸다 */
    if (!shadow && prefs.on && prefs.tz) continue;
    if (!(await coachPaid(user))) continue;
    try {
      if (await sendOne(db, user, week, now, o.push ?? expoPushSender, shadow, () => o.now ?? new Date())) sent++;
    } catch (e) {
      console.error('[coach weekly notice]', e instanceof Error ? e.message : 'unknown');
    }
  }
  return sent;
}

/**
 * 한 계정의 이번 주 리뷰. 같은 열쇠 줄이 보냈거나 보냈을 수 있는 상태(sending · sent · unknown)면 건너뛴다. 새 길이 미리 만들었지만 아직 안 보낸 줄
 * (pending — 알림을 켰다 끈 계정 · cancelled · expired · failed · 그림자 suppressed)은 같은 잠금 안에서 그 줄을 이어받아 보낸다 — 줄이 있다는 것만으로
 * 건너뛰면 그 주 리뷰를 잃는다(2026-12-11 검수 보완). 이어받기는 그 상태 그대로일 때만(조건부 갱신) — 그새 새 길이 집었으면 아무것도 안 한다.
 * 2026-12-11 감사 28: 그 사건의 알림함은 한 줄 — 새 길이 이미 시도한 줄(시도 수 > 0 — 첫 시도 때 알림함 줄을 만들었다)을 이어받으면 알림함을 다시 만들지 않고
 * 시도 수를 이어 센다. 시도를 다 쓴 줄(확실히 안 간 푸시 두 번)은 다시 밀지 않는다. 이어받은 푸시의 주소는 기존 크론 그대로 '/coach'(옛 앱도 연다) —
 * 새 길이 만든 알림함 줄은 그 주 주소('/coach?review=<주>') 그대로 둔다.
 */
async function sendOne(db: PrismaClient, user: { id: string; role: string | null }, week: string, now: Date, push: PushSender, shadow: boolean, tick: () => Date): Promise<boolean> {
  const userId = user.id;
  const eventKey = `weekly:${week}`;
  const done = await db.$transaction(async (tx) => {
    await lockNudges(tx, userId);
    const cur = await tx.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey } }, select: { id: true, status: true, attempts: true } });
    if (cur && (SENTISH as readonly string[]).includes(cur.status)) return null;
    if (cur && cur.attempts >= MAX_ATTEMPTS) return null;
    /* 배포 날의 전환 — 옛 제목의 리뷰 알림이 20시간 안에 있으면 이미 보낸 것 */
    if (await legacyReviewSent(tx, userId, now)) return null;
    /* 잠금 안에서 다시 — 우산 · 진행 중 · 길(새 길이 맡는 계정이면 그 길이 보낸다) · 권리 */
    const prof = await tx.coachProfile.findUnique({ where: { userId }, select: { status: true, nudges: true, style: true, notify: true } });
    if (!prof || prof.status !== 'active' || prof.nudges !== true) return null;
    const prefs = readNotifyPrefs(prof.notify);
    // Never bypass an explicit schedule through the fallback Sunday job.
    if (prefs.rules?.weeklyOff || prefs.controls?.weekly) return null;
    if (!shadow && prefs.on && prefs.tz) return null;
    if (!(await coachPaidIn(tx, user, now))) return null;
    const locale = prefs.locale ?? 'ko';
    const coach = readCoachStyle(prof.style).coach;
    const title = coachName(coach, locale).full;
    const body = nudgeBody('weekly', locale).body;
    /* 기존 일요일 크론은 한국 일요일 18시 — 코치 탭의 창 안이라 '/coach' 그대로(시간 알림을 안 켠 계정은 옛 앱일 수 있다). 그 주를 싣는 것은 고른 요일에 가는 새 길(proactive-send) */
    const link = NUDGE_LINKS.weekly;
    const attempts = (cur?.attempts ?? 0) + 1;
    const data = {
      kind: 'weekly',
      coach,
      localDate: dbDate(kstDate(now)),
      timeZone: KST,
      dueAt: now,
      expiresAt: new Date(now.getTime() + 6 * 3_600_000),
      status: 'sending',
      reason: null,
      fingerprint: null,
      attempts,
      sentAt: now,
    };
    let row: { id: string; expiresAt: Date };
    if (cur) {
      const took = await tx.coachNudge.updateMany({ where: { id: cur.id, status: cur.status, attempts: cur.attempts }, data });
      if (took.count !== 1) return null;
      row = { id: cur.id, expiresAt: data.expiresAt };
    } else {
      row = await tx.coachNudge.create({ data: { userId, eventKey, ...data }, select: { id: true, expiresAt: true } });
    }
    return { row, title, body, link, attempts, prefs, style: readCoachStyle(prof.style) };
  });
  if (!done) return false;
  const devices = await db.pushDevice.findMany({ where: { userId }, select: { token: true, app: true } });
  const target = new Set(appsFor('coach', new Set(devices.map((d) => d.app as AppName))));
  const picked = devices.filter((d) => target.has(d.app as AppName) && isExpoToken(d.token));
  /*
   * 넘기기 바로 전 마지막 확인(2026-12-11 감사 28 · GPT 검수) — 기기를 읽는 동안 우산 끄기 · 새 길로 옮김 · 토큰 옮김이 있었으면 보내지 않는다.
   * 알림함을 저장한 뒤 푸시 직전에 기기와 설정을 다시 확인한다.
   */
  const tokens = picked.map((d) => d.token);
  const look = await lastLook(db, userId, tokens, done.attempts > 1 ? done.row.id : undefined);
  const center = coachDelivery(look?.common ?? null, now);
  const moved = !look || !look.active || look.hidden || center.mode === 'off' || (!shadow && look.prefs.on && look.prefs.tz) || JSON.stringify(look.style) !== JSON.stringify(done.style) || !sameTokens(look.owned, tokens);
  if (moved) {
    await withdrawClaim(db, done.row.id, done.attempts, { status: 'cancelled', reason: 'off' });
    return false;
  }
  const r = await sendSavedNotice(db, push, {
    userId, id: done.row.id, attempts: done.attempts, tokens: center.mode === 'push' ? tokens : [],
  }, {
    title: done.title, body: done.body, link: done.link, expiresAt: done.row.expiresAt,
  }, look, tick);
  await finish(db, { id: done.row.id, expiresAt: done.row.expiresAt, attempts: MAX_ATTEMPTS }, r.outcome, now, r.why);
  return true;
}
const sameTokens = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
