import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
let passed = 0;
const check = (v: unknown, label: string) => {
  assert.ok(v, label);
  passed++;
};
const sql = execSync(
  'npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script',
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
);
const pg = await PGlite.create();
await pg.exec(sql);
const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
await server.start();
const port = (
  server as unknown as { server: { address(): { port: number } } }
).server.address().port;
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`,
    max: 1,
  }),
});
const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
import { parsePrefs, parseRequest, reminderHours } from '@/lib/notification-center';
import { storeDelivery } from '@/lib/notification-delivery';
import { manageCenter } from '@/lib/notification-center-ops';
assert.equal(reminderHours?.pitch, 20);
assert.equal(
  parseRequest({ op: 'syncFailure', source: 'video', requestId: id(23) })?.op,
  'syncFailure'
);
assert.equal(
  parseRequest({ op: 'syncFailure', source: 'arbitrary', requestId: id(1) }),
  null
);
const { remindersFor, collectReceipts, runReminderBatch } =
  await import('@/lib/notification-jobs');
try {
  const userId = 'fixture',
    date = new Date('2026-12-12T00:00:00.000Z');
  const prefs = parsePrefs({
    zone: 'Asia/Seoul',
    reminders: {
      pitch: true,
      deadline: true,
      checkin: true,
      training: true,
      care: true,
      weekly: true,
      best: true,
    },
  });
  await db.user.create({
    data: {
      id: userId,
      email: 'fixture@test.invalid',
      nickname: 'Fixture',
      password: 'x',
      ownedEquipment: [],
    },
  });
  await db.notificationPreference.create({
    data: { userId, value: prefs, editedAt: date },
  });
  const at = (h: number) => new Date(+date + (h - 9) * 3600000 + 60_000);
  const plan = (h: number) => remindersFor(db, userId, prefs, at(h));
  check((await plan(20)).length === 0, 'no guessing expected pitch');
  check((await plan(8)).length === 0, 'no unscheduled check-in');
  await db.dailyTrainingSetup.create({
    data: {
      userId,
      date,
      availableEquipment: [],
      preferredWorkout: '회복',
      plan: { theme: { key: 'recovery' }, picks: [] },
    },
  });
  check(
    !(await plan(8)).length && !(await plan(16)).length,
    'no recovery or rest reminders'
  );
  await db.dailyTrainingSetup.update({
    where: { userId_date: { userId, date } },
    data: { preferredWorkout: null, plan: { theme: { key: 'lower' }, picks: [{}] } },
  });
  check((await plan(8)).length === 1, 'scheduled training before check-in');
  await db.calendarEvent.create({
    data: { date, userId, title: 'fixture', time: '13:00', remindMin: 5 },
  });
  check((await plan(8)).length === 1, 'unrelated reminder does not suppress morning');
  await db.calendarEvent.create({
    data: { date, userId, title: 'fixture', time: '08:30', remindMin: 30 },
  });
  check(
    (await plan(8)).length === 0,
    'scheduled local alarm takes priority near same time'
  );
  await db.coachProfile.create({ data: { userId, status: 'active', answers: {} } });
  const sunday = new Date('2026-12-13T09:03:00Z');
  await db.trainingSession.create({
    data: {
      userId,
      date: new Date(+date - 86400000),
      plan: {},
      themeKey: 'upper',
      status: 'FINISHED',
    },
  });
  check(
    (await remindersFor(db, userId, prefs, sunday)).some(
      (n) => n.link === '/records?view=stats'
    ),
    'expired Coach entitlement cannot suppress weekly summary'
  );
  await db.entitlement.create({
    data: { userId, product: 'coach', source: 'admin', startsAt: date },
  });
  check(
    !(await remindersFor(db, userId, prefs, sunday)).length,
    'no duplicate weekly for active eligible Coach'
  );
  await db.dailyCheckin.create({
    data: {
      userId,
      date,
      shoulder: '정상',
      elbow: '정상',
      condition: 6,
      sleep: '충분',
      preferredParts: [],
      throwPlan: '오늘 불펜',
    },
  });
  const first = (await plan(20))[0];
  check(first?.link === '/pitch/2026-12-12', 'scheduled day only');
  await db.pitchLog.create({
    data: {
      userId,
      date,
      sessionType: '불펜',
      intensity: 7,
      pitchCount: 22,
      videoPaths: [],
      maxVelocity: 120,
    },
  });
  check((await plan(20)).length === 0, 'no nag after record');
  check(
    !(await storeDelivery(db, userId, first, at(20))),
    'late record cancels before send'
  );
  check((await plan(19)).length === 0, 'no unsupported best');
  await db.pitchLog.create({
    data: {
      userId,
      date: new Date(+date - 86400000),
      intensity: 7,
      pitchCount: 22,
      videoPaths: [],
      maxVelocity: 110,
    },
  });
  check((await plan(19)).length === 1, 'actual new best');
  const send = async (owner: string, input: typeof first) => {
    await storeDelivery(db, owner, input, at(19));
  };
  await db.notificationPreference.createMany({
    data: Array.from({ length: 251 }, (_, i) => ({
      userId: 'disabled' + i,
      value: parsePrefs(null),
      editedAt: date,
    })),
  });
  await runReminderBatch(db, at(19), send);
  check(
    !(await db.notificationPreference.count({
      where: { userId: { startsWith: 'disabled' }, checkedAt: { not: null } },
    })),
    'disabled accounts cannot starve a due reminder'
  );
  check((await db.notification.count()) === 1, 'bounded eligible batch');
  await runReminderBatch(db, new Date(+at(19) + 600000), send);
  check((await db.notification.count()) === 1, 'daily cap and duplicate');
  await db.notification.updateMany({ data: { deletedAt: at(19) } });
  check((await plan(20)).length === 0, 'deleting does not reset cadence');
  const receipt = await db.notification.create({
    data: {
      kind: 'team',
      userId,
      title: 'test',
      createdAt: at(18),
      pushTickets: {
        pending: ['t1', 't2', 't3'],
        accepted: 3,
        rejected: 0,
        unknown: 0,
        requestedAt: at(18).toISOString(),
      },
    },
  });
  const posted: string[] = [];
  await collectReceipts(db, at(20), async (ids) => {
    posted.push(...ids);
    return { t1: { status: 'ok' }, t2: { status: 'error' } };
  });
  const saved = await db.notification.findUniqueOrThrow({ where: { id: receipt.id } });
  check(posted.join() === 't1,t2,t3', 'receipt request contains only ticket ids');
  assert.deepEqual((saved.pushTickets as { pending: string[] }).pending, ['t3']);
  check(!saved.openedAt, 'receipt never implies opened');
  const empty = 'empty';
  check(
    (await remindersFor(db, empty, prefs, new Date('2026-12-13T09:05:00.000Z')))
      .length === 0,
    'empty week suppressed'
  );
  await db.orgMember.create({
    data: { id: 'm', orgId: 'o', userId, role: 'PLAYER', nickname: 'user' },
  });
  const assignment = await db.orgAssignment.create({
    data: {
      orgId: 'o',
      memberId: 'm',
      assignedById: 's',
      items: [],
      dueDate: new Date(+date + 86400000),
    },
  });
  const due = (await plan(9))[0];
  check(due?.actionKey === 'homework:' + assignment.id, 'due tomorrow');
  await storeDelivery(db, userId, due, at(9));
  const action = () => manageCenter(db, userId, { op: 'page', filter: 'action' });
  const pending = await action();
  check(pending.ok && pending.page?.total === 1, 'genuine action');
  await db.orgAssignment.update({
    where: { id: assignment.id },
    data: { status: 'done' },
  });
  const done = await action();
  check(done.ok && done.page?.total === 0, 'resolved leaves filter');
  check((await plan(9)).length === 0, 'no reminder after completion');
  console.log('reminder and receipt checks', passed);
} finally {
  await db.$disconnect();
  await server.stop();
  await pg.close();
}
