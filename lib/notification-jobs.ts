import { todayOutingRole } from '@/lib/checkin';
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  parsePrefs,
  reminderHours,
  type NotificationPrefs,
} from '@/lib/notification-center';
import type { NotifyInput } from '@/lib/notification-delivery';
import {
  CAPS,
  capsAllow,
  localPartsOf,
  mondayOf,
  zonedToUtc,
} from '@/lib/coach/proactive-time';
import { readNotifyPrefs } from '@/lib/coach/notify-prefs';
import { activeEntitlementWhere } from '@/lib/coach-access';
import { isOwner } from '@/lib/permissions';
import { lockCoachChat } from '@/lib/coach/threads';
import { orgOpenHref } from '@/lib/org/space-nav';
import { shiftDateKey } from '@/lib/pitch-stats';

type Db = Prisma.TransactionClient;
type Reminder = keyof typeof reminderHours;
const day = 86400000;
const asDate = (date: string) => new Date(date + 'T00:00:00.000Z');
const asObject = (v: unknown) =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const hours = Object.keys(reminderHours) as Reminder[];

// Re-evaluate active membership, current plans and actual completions at the moment of insertion.
async function decide(
  db: Db,
  userId: string,
  p: NotificationPrefs,
  now: Date
): Promise<NotifyInput[]> {
  const local = localPartsOf(now, p.zone),
    key = local.date,
    date = asDate(key);
  const enabled = (name: Reminder) =>
    p.reminders[name] && Math.floor(local.minutes / 60) === reminderHours[name];
  if (
    !hours.some(enabled) ||
    !zonedToUtc(key, Math.floor(local.minutes / 60) * 60, p.zone).ok
  )
    return [];
  const profile = await db.coachProfile.findUnique({
    where: { userId },
    select: { notify: true, nudges: true, status: true },
  });
  const coach = readNotifyPrefs(profile?.notify);
  const t = (ko: string, en: string, ja: string) =>
    coach.locale === 'en' ? en : coach.locale === 'ja' ? ja : ko;
  if (enabled('deadline') && p.modes.team !== 'off') {
    const members = await db.orgMember.findMany({
      where: { userId, status: 'ACTIVE', role: 'PLAYER' },
      select: { id: true, orgId: true },
    });
    if (!members.length) return [];
    const due = asDate(shiftDateKey(key, 1));
    const tasks = await db.orgAssignment.findMany({
      where: {
        OR: members.map((m) => ({ memberId: m.id, orgId: m.orgId })),
        dueDate: due,
        status: { in: ['assigned', 'in_progress'] },
        doneAt: null,
      },
      orderBy: { id: 'asc' },
      take: 50,
    });
    return tasks.map((a) => ({
      kind: 'team',
      topic: 'team:' + a.orgId,
      eventKey: 'homework:' + a.id,
      revision: 'due:' + key,
      actionKey: 'homework:' + a.id,
      title: t(
        '내일 마감인 과제가 있어요.',
        'An assignment is due tomorrow.',
        '明日が期限の課題があります。'
      ),
      link: orgOpenHref(a.orgId, 'p', 'homework', { kind: 'homework', id: a.id }),
    }));
  }
  // Personal alarm wins within 15 minutes of this slot. Do not read titles or memos.
  const slotStart = Math.floor(local.minutes / 60) * 60;
  const alarms = await db.calendarEvent.findMany({
    where: {
      userId,
      date: { gte: date, lte: new Date(+date + day) },
      remindMin: { not: null },
    },
    select: { date: true, time: true, remindMin: true },
  });
  if (
    alarms.some((a) => {
      const [h, m] = (a.time ?? '09:00').split(':').map(Number);
      const due = (+a.date - +date) / 60000 + h * 60 + m - (a.remindMin ?? 0);
      return Math.abs(slotStart - due) <= 15;
    })
  )
    return [];
  const since = new Date(+now - day * 7);
  const [recent, nudges] = await Promise.all([
    db.notification.findMany({
      where: { userId, eventKey: { startsWith: 'habit:' }, createdAt: { gt: since } },
      select: { createdAt: true },
    }),
    db.coachNudge.findMany({
      where: {
        userId,
        sentAt: { gt: since },
        status: { in: ['sent', 'unknown', 'sending'] },
      },
      select: { sentAt: true },
    }),
  ]);
  const times = [
    ...recent.map((n) => n.createdAt),
    ...nudges.flatMap((n) => (n.sentAt ? [n.sentAt] : [])),
  ];
  if (!capsAllow(times, now, p.zone, CAPS[coach.on ? coach.mode : 'normal'])) return [];
  const habit = (
    kind: 'care' | 'record' | 'training',
    title: string,
    link: string,
    actionKey?: string,
    body?: string
  ): NotifyInput[] =>
    p.modes[kind] === 'off'
      ? []
      : [
          {
            kind,
            title,
            body,
            link,
            actionKey,
            eventKey: 'habit:' + key,
            revision: '1',
          },
        ];
  if (enabled('pitch')) {
    const entry = await db.dailyCheckin.findUnique({
      where: { userId_date: { userId, date } },
      select: { throwPlan: true },
    });
    if (
      !entry ||
      todayOutingRole(entry.throwPlan, null) === null ||
      (await db.pitchLog.count({ where: { userId, date } }))
    )
      return [];
    return habit(
      'record',
      t(
        '오늘 던졌다면 기록을 남겨 주세요.',
        'Did you pitch today? Add your log.',
        '今日は投げましたか？記録を残しましょう。'
      ),
      '/pitch/' + key,
      'pitch:' + key
    );
  }
  if (enabled('checkin') || enabled('training')) {
    if (
      await db.trainingSession.count({
        where: { userId, date },
      })
    )
      return [];
    const setup = await db.dailyTrainingSetup.findUnique({
      where: { userId_date: { userId, date } },
      select: { plan: true, preferredWorkout: true },
    });
    const plannedDay = asObject(setup?.plan);
    if (
      setup?.preferredWorkout === '회복' ||
      asObject(plannedDay.theme).key === 'recovery'
    )
      return [];
    const schedule = await db.coachWeek.findUnique({
      where: { userId_weekStart: { userId, weekStart: asDate(mondayOf(key)) } },
      select: { slots: true },
    });
    const slot = Array.isArray(schedule?.slots)
      ? schedule.slots.map(asObject).find((v) => v.date === key)
      : null;
    const entries = Array.isArray(slot?.items) ? slot.items.map(asObject) : [];
    if (
      slot?.late ||
      (Array.isArray(slot?.reasons) && slot.reasons.includes('skipped')) ||
      entries.some((v) => v.kind === 'rest')
    )
      return [];
    let planned =
      (Array.isArray(plannedDay.picks) && plannedDay.picks.length > 0) ||
      entries.some(
        (v) => v.kind === 'train' || v.kind === 'program' || v.kind === 'mechanics'
      );
    if (!planned) {
      const events = await db.$queryRaw<{ id: string }[]>`SELECT e.id FROM "OrgEvent" e
    JOIN "OrgMember" m ON m."orgId"=e."orgId" AND m."userId"=${userId} AND m."role"='PLAYER' AND m.status='ACTIVE'
    WHERE e.date=${date} AND e.kind='training' AND e.status='planned'
    AND (e."memberId" IS NULL OR e."memberId"=m.id)
    AND (e."rosterAt" IS NULL OR EXISTS (SELECT FROM "OrgEventAttendee" a WHERE a."eventId"=e.id AND a."memberId"=m.id AND a."workStatus" IS DISTINCT FROM 'absent'))
    LIMIT 1`;
      planned = events.length > 0;
    }
    if (!planned) return [];
    if (enabled('checkin')) {
      if (await db.dailyCheckin.count({ where: { userId, date } })) return [];
      return habit(
        'care',
        t(
          '오늘 훈련 전 체크인을 확인해 주세요.',
          'Check in before today’s training.',
          '今日の練習前にチェックインを確認してください。'
        ),
        '/checkin'
      );
    }
    return habit(
      'training',
      t(
        '오늘의 훈련 일정을 확인해 주세요.',
        'Check today’s training plan.',
        '今日の練習予定を確認してください。'
      ),
      '/training-today'
    );
  }
  if (enabled('care') && p.modes.care !== 'off') {
    const routine = await db.dailyArmcare.findUnique({
      where: { userId_date: { userId, date } },
      select: { plan: true },
    });
    const plan = asObject(routine?.plan);
    const ids = Array.isArray(plan.items)
      ? plan.items
          .map((i) => asObject(i).exerciseId)
          .filter((v): v is string => typeof v === 'string')
      : [];
    if (
      !plan.off &&
      ids.length &&
      !(await db.userExerciseLog.count({
        where: { userId, date, completed: true, exerciseId: { in: ids } },
      }))
    )
      return habit(
        'care',
        t(
          '오늘 정한 암케어 일정이 있어요.',
          'You have an arm care plan today.',
          '今日のアームケア予定があります。'
        ),
        '/training-armcare'
      );
  }
  if (enabled('best')) {
    const top = async (when: Date | { lt: Date }) =>
      (
        await db.pitchLog.aggregate({
          where: { userId, date: when, pitchCount: { gt: 0 }, maxVelocity: { gt: 0 } },
          _max: { maxVelocity: true },
        })
      )._max.maxVelocity;
    const value = await top(date);
    if (value == null) return [];
    const previous = await top({ lt: date });
    if (previous != null && value > previous)
      return habit(
        'record',
        t(
          '새 최고 구속을 기록했어요.',
          'You logged a new top velocity.',
          '自己最高球速を記録しました。'
        ),
        '/records?date=' + key
      );
  }
  if (enabled('weekly') && local.weekday === 0) {
    if (profile?.status === 'active' && profile.nudges && p.modes.coach !== 'off') {
      const member = await db.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      if (
        member &&
        (isOwner(member.role) ||
          (await db.entitlement.count({
            where: { userId, ...activeEntitlementWhere(now) },
          })))
      )
        return [];
    }
    const week = asDate(mondayOf(key));
    const [pitch, training] = await Promise.all([
      db.pitchLog.count({
        where: { userId, date: { gte: week, lte: date }, pitchCount: { gt: 0 } },
      }),
      db.trainingSession.count({
        where: { userId, date: { gte: week, lte: date }, status: 'FINISHED' },
      }),
    ]);
    if (pitch + training > 0)
      return habit(
        'record',
        t(
          '이번 주 기록을 모았어요.',
          'Your weekly summary is ready.',
          '今週の記録がまとまりました。'
        ),
        '/records?view=stats',
        undefined,
        t(
          '투구 기록 ' + pitch + '건 · 운동 ' + training + '회',
          pitch + ' pitching logs · ' + training + ' workouts',
          '投球記録 ' + pitch + '件・運動 ' + training + '回'
        )
      );
  }
  return [];
}

export async function remindersFor(
  db: Db,
  userId: string,
  prefs: NotificationPrefs,
  now: Date
): Promise<NotifyInput[]> {
  const items = await decide(db, userId, prefs, now);
  return items.map((item) => ({
    ...item,
    confirm: async (tx) => {
      await lockCoachChat(tx, userId);
      const fresh = await tx.notificationPreference.findUnique({ where: { userId } });
      if (!fresh?.editedAt) return false;
      const valid = await decide(tx, userId, parsePrefs(fresh.value), now);
      return valid.some(
        (v) =>
          v.eventKey === item.eventKey &&
          v.revision === item.revision &&
          v.actionKey === item.actionKey &&
          v.link === item.link &&
          v.body === item.body
      );
    },
  }));
}

export async function runReminderBatch(
  db: PrismaClient,
  now: Date,
  send: (userId: string, input: NotifyInput) => Promise<void>
) {
  const before = new Date(+now - 9 * 60000);
  let requested = 0,
    errors = 0;
  const until = Date.now() + 35000;
  // Only opted-in accounts use this queue. Older pages stay ahead of recent claims.
  for (let page = 0; page < 8 && Date.now() < until; page++) {
    const startErrors = errors;
    const users = await db.notificationPreference.findMany({
      where: {
        editedAt: { not: null },
        AND: [
          {
            OR: hours.map((name) => ({
              value: { path: ['reminders', name], equals: true },
            })),
          },
        ],
        OR: [{ checkedAt: null }, { checkedAt: { lt: before } }],
      },
      orderBy: [{ checkedAt: { sort: 'asc', nulls: 'first' } }, { userId: 'asc' }],
      take: 250,
    });

    for (let i = 0; i < users.length && Date.now() < until; i += 5) {
      await Promise.all(
        users.slice(i, i + 5).map(async (u) => {
          try {
            const claim = await db.notificationPreference.updateMany({
              where: {
                userId: u.userId,
                updatedAt: u.updatedAt,
                checkedAt: u.checkedAt,
              },
              data: { checkedAt: now },
            });
            if (!claim.count) return;
            const decisions = await remindersFor(
              db,
              u.userId,
              parsePrefs(u.value),
              now
            );
            for (const item of decisions) {
              if (Date.now() >= until) break;
              await send(u.userId, item);
              requested++;
            }
          } catch {
            errors++;
          }
        })
      );
    }
    if (users.length < 250 || errors !== startErrors) break;
  }
  return { requested, errors };
}

type Receipts = Record<string, { status?: string }>;
export async function collectReceipts(
  db: PrismaClient,
  now: Date,
  fetchReceipts: (ids: string[]) => Promise<Receipts>
) {
  // Query pending tickets only. A provider receipt is never treated as an open.
  const rows = await db.$queryRaw<{ id: string; pushTickets: Prisma.JsonObject }[]>`
  SELECT id,"pushTickets" FROM "Notification"
  WHERE "createdAt" < ${new Date(+now - 900000)} AND "createdAt" > ${new Date(+now - day * 2)}
  AND "pushTickets"->'pending' <> '[]'::jsonb
  ORDER BY "createdAt" LIMIT 100`;
  const pending = rows.map((r) => ({
    id: r.id,
    t: r.pushTickets,
    ids: Array.isArray(r.pushTickets.pending)
      ? r.pushTickets.pending.filter(
          (s): s is string => typeof s === 'string' && /^[\w-]{1,128}$/.test(s)
        )
      : [],
  }));
  const ids = [...new Set(pending.flatMap((r) => r.ids))].slice(0, 500);
  if (!ids.length) return 0;
  const data = await fetchReceipts(ids);
  for (const { id, t, ids: rowIds } of pending) {
    let ok = Number(t.providerAccepted ?? 0),
      failed = Number(t.providerFailed ?? 0),
      unknown = Number(t.unconfirmed ?? 0);
    const left = rowIds.filter((token) => {
      if (data[token]?.status === 'ok') ok++;
      else if (data[token]?.status === 'error') failed++;
      else if (
        typeof t.requestedAt === 'string' &&
        Date.parse(t.requestedAt) < +now - day
      )
        unknown++;
      else return true;
      return false;
    });
    if (left.length !== rowIds.length)
      await db.notification.updateMany({
        where: { id, pushTickets: { equals: t as Prisma.InputJsonObject } },
        data: {
          pushTickets: {
            ...t,
            pending: left,
            providerAccepted: ok,
            providerFailed: failed,
            unconfirmed: unknown,
          } as Prisma.InputJsonObject,
        },
      });
  }
  return ids.length;
}
