import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { activeEntitlementWhere } from '@/lib/coach-access';
import { isOwner } from '@/lib/permissions';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { healthConsentOf, HEALTH_PURPOSE } from '@/lib/health-consent';
import { coachAiGrantId } from '@/lib/coach/ai-consent';
import { lockCoachChat, postToMain } from '@/lib/coach/threads';
import { readCards } from '@/lib/coach/card';
import { cardsJson } from '@/lib/coach/card-json';
import { bindCards, generationOf, sameGeneration } from '@/lib/coach/confirm';
import { sentTimes } from '@/lib/coach/nudge-ledger';
import { pausedFor } from '@/lib/coach/delegation';
import { readNotifyPrefs, isPaused } from '@/lib/coach/notify-prefs';
import { effectiveStyle, readCoachStyle } from '@/lib/coach/style';
import {
  CAPS,
  capsAllow,
  localPartsOf,
  inQuietHours,
} from '@/lib/coach/proactive-time';
import { coachDelivery, lockNotificationOwner } from '@/lib/notification-delivery';
import { dbDate } from '@/lib/nutrition/days';
import { toDateKey, shiftDateKey } from '@/lib/pitch-stats';
import { allExercises } from '@/lib/library-cache';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { recoveryRows } from '@/lib/report/recovery-load';
import { workoutRecovery } from '@/lib/report/workout-recovery';
import { addOutingLog, type OutingTotals } from '@/lib/report/facts';
import { heavyPitch } from '@/lib/report/custom-workout';
import {
  acceptedPlan,
  offerMessage,
  offerToken,
  workoutOffer,
} from '@/lib/coach/workout-offer';
import type { CoachLocale } from '@/lib/coach/locale';

type Tx = Prisma.TransactionClient;
type User = { id: string; role: string | null | undefined };
type Library = Awaited<ReturnType<typeof allExercises>>;
const DAY = 86400000;

// 카드는 서버에 보관한 지문만 사용한다. 기록 수정·일정 재생성·운동 시작·동의 교체 뒤에는 이전 카드를 쓰지 못한다.
async function snapshot(
  tx: Tx,
  user: User,
  day: string,
  library: Library,
  now: Date,
  generatedAt?: Date
) {
  const userId = user.id,
    date = dbDate(day),
    where = { userId_date: { userId, date } };
  if (
    !isOwner(user.role) &&
    !(await tx.entitlement.count({ where: { userId, ...activeEntitlementWhere(now) } }))
  )
    return null;
  const profile = await tx.coachProfile.findUnique({
    where: { userId },
    select: { status: true, nudges: true, notify: true, style: true },
  });
  if (profile?.status !== 'active' || !profile.nudges) return null;
  const prefs = readNotifyPrefs(profile.notify);
  if (!prefs.on || !prefs.tz || isPaused(prefs, localPartsOf(now, prefs.tz).date))
    return null;
  if (
    coachDelivery(
      await tx.notificationPreference.findUnique({ where: { userId } }),
      now
    ).mode === 'off'
  )
    return null;
  const ai = coachAiGrantId(await consentRecordsOf(userId, 'coachAi', tx));
  const health = await consentRecordsOf(userId, HEALTH_PURPOSE, tx);
  if (!ai || !healthConsentOf(health).valid) return null;
  const row = await tx.dailyTrainingSetup.findUnique({
    where,
    select: { plan: true, generatedAt: true, updatedAt: true },
  });
  if (
    !row?.generatedAt ||
    (generatedAt && row.generatedAt.getTime() !== generatedAt.getTime())
  )
    return null;
  const plan = readDailyPlan(row.plan);
  if (!plan || !['weight', 'power'].includes(plan.sourceKind ?? '')) return null;
  if (
    await tx.trainingSession.findFirst({
      where: { userId, date },
      select: { id: true },
    })
  )
    return null;
  if (
    await tx.userExerciseLog.findFirst({
      where: {
        userId,
        date,
        completed: true,
        exerciseId: { in: plan.picks.map((x) => x.exerciseId) },
      },
      select: { exerciseId: true },
    })
  )
    return null;
  const checkin = await tx.dailyCheckin.findUnique({
    where,
    select: { updatedAt: true },
  });
  if (!checkin) return null;
  const sets = await recoveryRows(tx, userId, date, library);
  const logs = await tx.pitchLog.findMany({
    where: { userId, date: { gte: dbDate(shiftDateKey(day, -2)), lte: date } },
    select: {
      id: true,
      date: true,
      pitchCount: true,
      intensity: true,
      effortPct: true,
      sessionType: true,
    },
    orderBy: { id: 'asc' },
  });
  const totals = new Map<number, OutingTotals>();
  for (const log of logs) {
    const ago = (date.getTime() - log.date.getTime()) / DAY;
    const total = addOutingLog(totals.get(ago) ?? null, log);
    if (total) totals.set(ago, total);
  }
  const highPitch = heavyPitch([...totals].map(([daysAgo, x]) => ({ daysAgo, ...x })));
  const byId = new Map(library.map((x) => [x.id, x]));
  const change = workoutOffer(plan, byId, {
    highPitch,
    evidence: workoutRecovery(date, sets, library),
  });
  if (!change) return null;
  const token = offerToken([
    day,
    row,
    checkin,
    change,
    sets,
    logs,
    ai,
    health
      .filter((h) => !h.revokedAt)
      .map((h) => h.id)
      .sort(),
  ]);
  return {
    prefs,
    tz: prefs.tz,
    voice: effectiveStyle(readCoachStyle(profile.style)),
    plan,
    byId,
    change,
    token,
    updatedAt: row.updatedAt,
  };
}

// 일정 저장 커밋 뒤 별도 트랜잭션. 앱 메인 채팅의 실제 메시지만 생성한다. 푸시/LLM 요청은 없다.
// Date = eligible direct plan. The other case can only close an old suggestion.
type Review = Date | { day: string; generatedAt: Date | null };

export async function postWorkoutOffer(user: User, review: Review) {
  const userId = user.id;
  const day = review instanceof Date ? toDateKey(review) : review.day;
  const generatedAt = review instanceof Date ? review : review.generatedAt;
  const eventKey = 'workout-offer:' + day;
  const where = { userId_eventKey: { userId, eventKey } };
  if (!(review instanceof Date) && !(await prisma.coachNudge.count({ where: { userId, eventKey } }))) return;
  const library = review instanceof Date ? await allExercises() : null;
  await prisma.$transaction(async (tx) => {
    await lockNotificationOwner(tx, userId);
    await lockCoachChat(tx, userId);
    const now = appNow();
    if (toDateKey(now) !== day) return;
    // A delayed callback for an older plan may neither publish nor retire a newer card.
    const date = dbDate(day);
    const [current] = await tx.$queryRaw<{ generatedAt: Date | null }[]>`
      SELECT "generatedAt" FROM "DailyTrainingSetup" WHERE "userId" = ${userId} AND date = ${date} FOR UPDATE`;
    if (!current || current.generatedAt?.getTime() !== generatedAt?.getTime()) return;
    const sentToday = await tx.coachNudge.findUnique({ where, select: { sentAt: true } });
    const s = library && generatedAt ? await snapshot(tx, user, day, library, now, generatedAt) : null;
    const pausedOffer = s && generatedAt && (
      pausedFor(s.prefs, 'workout-offer', localPartsOf(now, s.tz).date) ||
      pausedFor(s.prefs, 'workout-offer', localPartsOf(generatedAt, s.tz).date, generatedAt)
    );
    if (sentToday) {
      if (!sentToday.sentAt) return;
      // The daily event limits notifications, not the validity of the proposal.
      // Look up only this user's dedicated workout card, including older c0 cards.
      const previous = await tx.coachMessage.findFirst({
        where: {
          userId, role: 'coach', createdAt: { gte: sentToday.sentAt },
          AND: [
            { act: { path: ['cards', '0', 'args', 'kind'], equals: 'workout_offer' } },
            { act: { path: ['cards', '0', 'args', 'day'], equals: day } },
          ],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, act: true, threadId: true },
      });
      const cards = readCards(previous?.act);
      if (!previous || cards?.length !== 1) return; // Deleted conversations stay deleted.
      const old = cards[0];
      if (old.tool !== 'change_today' || old.end === 'cancelled' || old.receipt?.undone) return;
      if (!s || (pausedOffer && (old.args as { token?: string }).token !== s.token) ||
          inQuietHours(localPartsOf(now, s.tz).minutes, s.prefs.quiet)) {
        if (!old.done && !old.end) await tx.coachMessage.update({
          where: { id: previous.id },
          data: { act: cardsJson([{ ...old, end: 'expired' }]), adjusts: Prisma.DbNull },
        });
        return;
      }
      if ((old.args as { token?: string }).token === s.token) return;
      const generation = await generationOf(tx, userId);
      if (!generation.grant || !generation.auth || !sameGeneration(old, generation)) return;
      const message = offerMessage(s.change, s.prefs.locale ?? 'ko', day, s.token, s.voice);
      const act = cardsJson(bindCards(message.act.cards, generation));
      if (old.done) {
        // Keep the receipt in history. A new draft does not add an unread badge.
        await tx.coachMessage.create({
          data: { userId, threadId: previous.threadId, role: 'coach', text: message.text, act, createdAt: now },
        });
      } else {
        await tx.coachMessage.update({ where: { id: previous.id }, data: { text: message.text, act } });
      }
      return;
    }
    if (!s) return;
    const local = localPartsOf(now, s.tz);
    if (inQuietHours(local.minutes, s.prefs.quiet) || pausedOffer) return;
    const sent = await sentTimes(tx, userId, new Date(now.getTime() - 7 * DAY), false, 'all');
    if (!capsAllow(sent, now, s.tz, CAPS[s.prefs.mode])) return;
    const message = offerMessage(s.change, s.prefs.locale ?? 'ko', day, s.token, s.voice);
    await tx.coachNudge.create({
      data: {
        userId,
        eventKey,
        kind: 'workout-offer',
        coach: s.voice.coach,
        localDate: dbDate(local.date),
        timeZone: s.tz,
        dueAt: now,
        expiresAt: new Date(now.getTime() + DAY),
        sentAt: now,
        attempts: 1,
        status: 'sent',
        reason: 'inbox-only',
      },
    });
    await postToMain(tx, userId, { ...message, now });
  });
}

export async function acceptWorkoutOffer(
  tx: Tx,
  user: User,
  args: Record<string, unknown>,
  locale: CoachLocale,
  library: Library
): Promise<'applied' | 'pastCard' | 'recordChanged' | 'workoutStarted' | 'cardExpired'> {
  const now = appNow(),
    day = toDateKey(now);
  if (args.day !== day || typeof args.token !== 'string') return 'pastCard';
  const date = dbDate(day);
  await tx.$queryRaw`SELECT id FROM "DailyTrainingSetup" WHERE "userId" = ${user.id} AND date = ${date} FOR UPDATE`;
  const s = await snapshot(tx, user, day, library, now);
  if (!s) {
    const started = await tx.trainingSession.findFirst({ where: { userId: user.id, date }, select: { id: true } });
    return started ? 'workoutStarted' : 'cardExpired';
  }
  if (s.token !== args.token) return 'recordChanged';
  const next = acceptedPlan(s.plan, s.byId, s.change, locale);
  if (!next || toDateKey(appNow()) !== day) return 'cardExpired';
  // Match feedback to this specific acceptance even if today's plan is rebuilt.
  if (next.coachSetChange) next.coachSetChange.offerRef = offerToken(['result', s.token]);
  const updated = await tx.dailyTrainingSetup.updateMany({
    where: {
      userId: user.id,
      date,
      updatedAt: s.updatedAt,
      plan: { equals: s.plan as unknown as Prisma.InputJsonValue },
    },
    data: { plan: next as unknown as Prisma.InputJsonValue },
  });
  return updated.count === 1 ? 'applied' : 'recordChanged';
}
