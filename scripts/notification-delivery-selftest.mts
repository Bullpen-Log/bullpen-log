/** No live credentials, providers or app DB. Fixtures use a private in-memory DB. */
import { strict as assert } from 'node:assert';
import { register } from 'node:module';
import { execFileSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { KIND_LABEL, appsFor } from '@/lib/notify-rules';
assert.equal(KIND_LABEL.service, '고객센터');
assert.deepEqual(appsFor('community', ['sinker', 'dugout']), ['dugout']);
assert.deepEqual(appsFor('mechanics', ['sinker', 'dugout']), ['sinker']);

const {
  noticeRecipients,
  canRequestNotice,
  waitingOutcome,
  coachDelivery,
  deliveryPolicy,
  topicOf,
  pushCopy,
  storeDelivery,
  ticketSummary,
} = await import('@/lib/notification-delivery');
const { parsePrefs } = await import('@/lib/notification-center');
const now = new Date('2026-12-12T13:00:00Z');
const prefs = {
  ...parsePrefs(null),
  zone: 'Asia/Seoul',
  quiet: true,
  start: '21:30',
  end: '08:00',
};
assert.ok(canRequestNotice('TEAM', '', 'on'));
assert.ok(!canRequestNotice('LESSON', '', 'on'));
assert.ok(!canRequestNotice('TEAM', '', null));
assert.ok(!canRequestNotice('TEAM', 'old', 'on'));
assert.equal(
  waitingOutcome(
    'a',
    'j',
    { requestedBy: 'b', jobId: 'j', status: 'running' },
    'done',
    true
  ),
  'remove'
);
assert.equal(
  waitingOutcome(
    'a',
    'j',
    { requestedBy: 'a', jobId: 'j', status: 'running' },
    'done',
    false
  ),
  'wait'
);
assert.equal(
  waitingOutcome(
    'a',
    'j',
    { requestedBy: 'a', jobId: 'j', status: 'running' },
    'done',
    true
  ),
  'ready'
);
assert.equal(
  waitingOutcome(
    'a',
    'j',
    { requestedBy: 'a', jobId: 'j', status: 'running' },
    'failed',
    false
  ),
  'failure'
);
assert.equal(
  waitingOutcome(
    'a',
    'j',
    { requestedBy: 'a', jobId: 'k', status: 'running' },
    'failed',
    false
  ),
  'remove'
);
assert.equal(coachDelivery(null, now).mode, 'push');
assert.equal(
  coachDelivery(
    { value: { ...prefs, modes: { ...prefs.modes, coach: 'off' } }, focusUntil: null },
    now
  ).mode,
  'off'
);
assert.equal(
  coachDelivery(
    { value: { ...prefs, quiet: false, sound: false }, focusUntil: null },
    now
  ).sound,
  false
);
const policy = (
  p: typeof prefs,
  date = now,
  topic?: string,
  urgentDate?: string,
  focusUntil?: Date
) =>
  deliveryPolicy(
    { value: p, focusUntil: focusUntil ?? null },
    'team',
    date,
    topic,
    urgentDate
  ).mode;
assert.equal(policy(prefs), 'inbox');
assert.equal(policy(prefs, new Date('2026-12-12T23:00:00Z')), 'push');
assert.equal(policy(prefs, new Date('2026-12-12T12:30:00Z')), 'inbox');
assert.equal(policy({ ...prefs, urgent: true }, now, undefined, '2026-12-12'), 'push');
assert.equal(policy({ ...prefs, urgent: true }, now, undefined, '2026-12-13'), 'inbox');
assert.equal(
  policy({ ...prefs, urgent: true, muted: ['team:t'] }, now, 'team:t', '2026-12-12'),
  'inbox'
);
assert.equal(
  policy(
    { ...prefs, quiet: false, workout: true },
    now,
    undefined,
    undefined,
    new Date(+now + 10_000)
  ),
  'inbox'
);
assert.equal(
  policy({ ...prefs, quiet: false, pauseUntil: new Date(+now + 60_000).toISOString() }),
  'inbox'
);
assert.equal(policy({ ...prefs, modes: { ...prefs.modes, team: 'off' } }), 'off');
assert.equal(topicOf('/community/abc-1?thread=xyz'), 'post:abc-1');
assert.equal(topicOf('/org/open?org=t&as=p&to=homework'), 'team:t');
assert.equal(topicOf('/org/open?org=bad%2Fteam'), undefined);
const chat = {
  kind: 'chat' as const,
  title: 'private nickname and message',
  body: 'private memo',
  link: '/chat/room',
};
for (const preview of [true, false])
  assert.ok(!JSON.stringify(pushCopy(chat, preview)).includes('private'));
assert.equal(
  pushCopy({ ...chat, kind: 'service', previewTitle: '문의 답변' }, true).title,
  '문의 답변'
);
const tickets = ticketSummary(
  [{ status: 'ok', id: 'a' }, { status: 'error' }, { status: 'unexpected' }],
  3,
  now
);
assert.deepEqual(tickets, {
  pending: ['a'],
  accepted: 1,
  rejected: 1,
  unknown: 1,
  requestedAt: now.toISOString(),
});
assert.equal(ticketSummary([{ status: 'ok', id: 'x' }], 2, now).unknown, 2);
assert.equal(
  ticketSummary(
    [
      { status: 'ok', id: 'x' },
      { status: 'ok', id: 'x' },
    ],
    2,
    now
  ).unknown,
  2
);
const offline = 'postgresql://none@127.0.0.1:1/none';
globalThis.fetch = async () => {
  throw Error('external request forbidden');
};
const ddl = execFileSync(
  'node_modules/.bin/prisma',
  [
    'migrate',
    'diff',
    '--from-empty',
    '--to-schema',
    'prisma/schema.prisma',
    '--script',
  ],
  {
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: offline, DIRECT_URL: offline },
  }
);
const pg = await PGlite.create();
await pg.exec(ddl);
const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0 });
await server.start();
const port = (
  server as unknown as { server: { address(): { port: number } } }
).server.address().port;
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString:
      'postgresql://postgres@127.0.0.1:' + port + '/postgres?sslmode=disable',
    max: 1,
  }),
});
try {
  for (const id of ['a', 'b'])
    await db.user.create({
      data: {
        id,
        email: id + '@test.invalid',
        password: 'x',
        nickname: id,
        ownedEquipment: [],
      },
    });
  await db.org.create({
    data: { id: 'team', name: 'Test', kind: 'TEAM', ownerId: 'a' },
  });
  await db.orgNotice.create({
    data: { id: 'notice', orgId: 'team', authorId: 'a', title: 'Test', body: 'Test' },
  });
  await db.orgMember.createMany({
    data: [
      { orgId: 'team', role: 'STAFF', userId: 'a', nickname: 'a' },
      { orgId: 'team', role: 'PLAYER', id: 'player', userId: 'b', nickname: 'b' },
      { orgId: 'team', role: 'PLAYER', nickname: 'empty' },
    ],
  });
  assert.deepEqual(await noticeRecipients(db, 'team', 'notice', 'a'), [
    { memberId: 'player', userId: 'b' },
  ]);
  assert.deepEqual(await noticeRecipients(db, 'team', 'notice', 'b'), []);
  const { noticeStillDue } = await import('@/lib/notification-delivery');
  const recipient = {
    orgId: 'team',
    noticeId: 'notice',
    authorId: 'a',
    memberId: 'player',
    userId: 'b',
  };
  assert.ok(await noticeStillDue(db, recipient));
  await db.orgNoticeRead.create({ data: { noticeId: 'notice', memberId: 'player' } });
  assert.ok(!(await noticeStillDue(db, recipient)));
  await db.orgMember.update({ where: { id: 'player' }, data: { status: 'LEFT' } });
  assert.deepEqual(await noticeRecipients(db, 'team', 'notice', 'a'), []);
  const event = {
    kind: 'team' as const,
    title: 'new',
    eventKey: 'event:one',
    revision: now.toISOString(),
  };
  const delivered = await Promise.all(
    [0, 1].map(() => storeDelivery(db, 'a', event, now))
  );
  assert.equal(delivered.filter(Boolean).length, 1);
  const original = delivered.find(Boolean)!;
  assert.equal(
    await storeDelivery(
      db,
      'a',
      {
        ...event,
        revision: new Date(+now + 500).toISOString(),
        confirm: async (tx) => {
          assert.equal(await tx.notification.count({ where: { userId: 'a' } }), 1);
          return false;
        },
      },
      now
    ),
    null
  );
  assert.equal(
    (await db.notification.findUniqueOrThrow({ where: { id: original.id } }))
      .supersededAt,
    null
  );
  await db.notification.update({
    where: { id: original.id },
    data: { deletedAt: now },
  });
  assert.equal(await storeDelivery(db, 'a', event, now), null);
  assert.ok(await storeDelivery(db, 'b', event, now));
  assert.ok(
    await storeDelivery(
      db,
      'a',
      { ...event, title: 'moved', revision: new Date(+now + 2000).toISOString() },
      now
    )
  );
  assert.equal(
    await storeDelivery(
      db,
      'a',
      { ...event, title: 'late', revision: new Date(+now + 1000).toISOString() },
      now
    ),
    null
  );
  const visible = { userId: 'a', supersededAt: null, deletedAt: null };
  assert.equal(await db.notification.count({ where: visible }), 1);
  assert.equal(
    (
      await db.notification.findUnique({ where: { id: original.id } })
    )?.supersededAt?.getTime(),
    +now
  );
  const comment = {
    kind: 'community' as const,
    title: '댓글',
    link: '/community/post',
    group: true,
  };
  const one = await storeDelivery(db, 'a', comment, new Date('2026-12-12T02:00:00Z'));
  const two = await storeDelivery(db, 'a', comment, new Date('2026-12-12T02:09:00Z'));
  assert.ok(one?.push && two && !two.push);
  assert.notEqual(one.id, two.id);
  assert.ok(
    (await db.notification.findUnique({ where: { id: two.id } }))?.title.includes('2')
  );
  await db.notification.update({ where: { id: two.id }, data: { deletedAt: now } });
  assert.ok(
    (await storeDelivery(db, 'a', comment, new Date('2026-12-12T02:09:01Z')))?.push
  );
  const afterDelete = await storeDelivery(
    db,
    'a',
    comment,
    new Date('2026-12-12T02:09:02Z')
  );
  assert.equal(
    (await db.notification.findUniqueOrThrow({ where: { id: afterDelete!.id } })).title,
    '댓글 · 2건'
  );
  assert.ok(
    (await storeDelivery(db, 'a', comment, new Date('2026-12-12T02:20:01Z')))?.push
  );
  await db.notificationPreference.create({
    data: { userId: 'a', value: { ...prefs, modes: { ...prefs.modes, team: 'off' } } },
  });
  assert.equal(await storeDelivery(db, 'a', { ...event, eventKey: 'new' }, now), null);
  Object.assign(globalThis, { __deliveryDb: db });
  const stubs = {
    'server-only': '',
    '@/lib/prisma': 'export const prisma = globalThis.__deliveryDb;',
    '@/lib/analysis-consent-store': 'export const consentRecordsOf = async () => [];',
    '@/lib/analysis-consent':
      'export const analysisConsentReady = () => false;export const consentStateOf = ()=>({valid:false});',
    '@/lib/pitch-lab':
      'export async function loadLabJob(user,id){return {jobId:id,status:"running",requestedBy:user,gpuCallId:id}};export const loadV2Result=async(user,id,jobId)=>({jobId,ok:true});',
    '@/lib/pitch-3d/v2/gpu-client':
      'export const getGpuStatus=async(id)=>id==="old"?{kind:"done"}:{kind:"failed",code:"internal"};',
    '@/lib/pitch-3d/v2/contract': 'export const readPitch3dV2Result=x=>x;',
  };
  register(
    'data:text/javascript,' +
      encodeURIComponent(`const stubs=${JSON.stringify(stubs)};
  export async function resolve(specifier,ctx,next) {
    if(Object.hasOwn(stubs,specifier))return {url:'data:text/javascript,'+encodeURIComponent(stubs[specifier]),shortCircuit:true};
    return next(specifier,ctx);
  }`)
  );
  const { notifySyncFailure, deliverNotification } = await import('@/lib/notify');
  const requests: {
    title: string;
    body: string;
    data: { notificationId: string; sound?: boolean; link: string };
    sound?: string;
  }[] = [];
  globalThis.fetch = async (_url, init) => {
    const messages = JSON.parse(String(init?.body));
    if (messages[0]?.data?.link === '/lab/old') {
      // A tap may arrive before the provider responds. A separate read must see the committed pair.
      const id = messages[0].data.notificationId;
      assert.equal(
        await db.notification.count({
          where: { id, userId: 'a', eventKey: 'lab:old' },
        }),
        1
      );
      assert.equal(
        await db.notificationAnalysisWait.count({
          where: { userId: 'a', sampleId: 'old' },
        }),
        0
      );
    }
    requests.push(...messages);
    return new Response(
      JSON.stringify({ data: [{ status: 'ok', id: 'test-ticket' }] }),
      { status: 200 }
    );
  };
  await db.pushDevice.create({
    data: { app: 'sinker', userId: 'a', token: 'ExpoPushToken[abc]' },
  });
  await db.notificationPreference.update({
    where: { userId: 'a' },
    data: { value: { ...prefs, quiet: false, sound: false } },
  });
  await db.$executeRawUnsafe("SET TIME ZONE 'Asia/Seoul'");
  const before = Date.now();
  await deliverNotification(db, 'a', chat);
  assert.equal(requests.length, 1);
  assert.ok(!JSON.stringify(requests).includes('private'));
  assert.ok(!requests[0].sound && requests[0].data.sound === false);
  const row = await db.notification.findUniqueOrThrow({
    where: { id: requests[0].data.notificationId },
  });
  assert.ok(
    +row.createdAt >= before && +row.createdAt <= Date.now(),
    'delivery instant stays UTC in a Seoul DB session'
  );
  assert.ok(row.userId === 'a' && row.title === chat.title);
  assert.deepEqual((row.pushTickets as { pending: string[] }).pending, ['test-ticket']);
  await db.notificationPreference.update({
    where: { userId: 'a' },
    data: { value: { ...prefs, quiet: false, muted: ['post:post'] } },
  });
  await deliverNotification(db, 'a', comment);
  assert.equal(requests.length, 1);
  const { checkWaitingAnalyses } = await import('@/lib/notification-delivery-lab');
  const seenAt = new Date(+now - 300_000);
  await db.notificationAnalysisWait.createMany({
    data: [
      { userId: 'a', sampleId: 'old', jobId: 'old', seenAt, requestedAt: seenAt },
      { userId: 'a', sampleId: 'stale', jobId: 'new', seenAt, requestedAt: seenAt },
      {
        userId: 'a',
        sampleId: 'open',
        jobId: 'open',
        seenAt: now,
        requestedAt: seenAt,
      },
    ],
  });
  // The wait must survive a failed inbox insert. A retry may race with another worker.
  let failures = 0;
  const transient = db.$extends({
    query: {
      notification: {
        async create({ args, query }) {
          if (args.data.eventKey === 'lab:old' && !failures) {
            failures++;
            throw new Error('simulated inbox write failure');
          }
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
  const labWhere = { userId: 'a', eventKey: 'lab:old', revision: 'old' };
  const waitWhere = { userId: 'a', sampleId: 'old', jobId: 'old' };
  const first = await checkWaitingAnalyses(transient, now);
  assert.deepEqual(
    {
      failures,
      reported: first,
      pending: await db.notificationAnalysisWait.count({ where: waitWhere }),
      durable: await db.notification.count({ where: labWhere }),
      pushes: requests.length - 1,
    },
    { failures: 1, reported: 0, pending: 1, durable: 0, pushes: 0 },
    'rollback must preserve exactly one retryable analysis wait'
  );
  const retryAt = new Date(+now + 600_000);
  await db.notificationAnalysisWait.updateMany({
    where: { sampleId: 'open' },
    data: { seenAt: retryAt },
  });
  const retries = await Promise.all([
    checkWaitingAnalyses(db, retryAt),
    checkWaitingAnalyses(db, retryAt),
  ]);
  assert.deepEqual(retries.sort(), [0, 1]);
  assert.equal(await checkWaitingAnalyses(db, retryAt), 0);
  assert.equal(await db.notification.count({ where: labWhere }), 1);
  assert.equal(await db.notificationAnalysisWait.count({ where: waitWhere }), 0);
  const savedLab = await db.notification.findFirstOrThrow({ where: labWhere });
  assert.equal(savedLab.id, requests[1].data.notificationId);
  assert.match(savedLab.title, /준비/);
  // A duplicate signal must not send or count another delivery.
  await db.notificationAnalysisWait.create({
    data: { ...waitWhere, seenAt, requestedAt: seenAt },
  });
  assert.equal(await checkWaitingAnalyses(db, retryAt), 0);
  assert.equal(await db.notification.count({ where: labWhere }), 1);
  assert.equal(await db.notificationAnalysisWait.count({ where: waitWhere }), 0);
  // User re-opened the analysis after the background poll had started.
  const racing = { userId: 'a', sampleId: 'race', jobId: 'race' };
  await db.notificationAnalysisWait.create({
    data: { ...racing, seenAt, requestedAt: seenAt },
  });
  const reopened = db.$extends({
    query: {
      notificationAnalysisWait: {
        async findMany({ args, query }) {
          const polled = await query(args);
          await db.notificationAnalysisWait.updateMany({
            where: racing,
            data: { seenAt: retryAt },
          });
          return polled;
        },
      },
    },
  }) as unknown as PrismaClient;
  assert.equal(await checkWaitingAnalyses(reopened, retryAt), 0);
  assert.equal(await db.notification.count({ where: { eventKey: 'lab:race' } }), 0);
  assert.equal(await db.notificationAnalysisWait.count({ where: racing }), 1);
  await db.notificationAnalysisWait.deleteMany({ where: racing });
  for (const mode of ['inbox', 'off']) {
    const job = 'failed-' + mode;
    const where = { userId: 'a', sampleId: job, jobId: job };
    await db.notificationPreference.update({
      where: { userId: 'a' },
      data: {
        value: { ...prefs, quiet: false, modes: { ...prefs.modes, mechanics: mode } },
      },
    });
    await db.notificationAnalysisWait.create({
      data: { ...where, seenAt, requestedAt: seenAt },
    });
    assert.equal(await checkWaitingAnalyses(db, retryAt), mode === 'inbox' ? 1 : 0);
    const failed = await db.notification.findMany({
      where: { userId: 'a', eventKey: 'lab:' + job },
    });
    assert.equal(failed.length, mode === 'inbox' ? 1 : 0);
    if (mode === 'inbox') assert.match(failed[0].title, /완료하지 못/);
    assert.equal(await db.notificationAnalysisWait.count({ where }), 0);
  }
  await db.notificationPreference.update({
    where: { userId: 'a' },
    data: { value: { ...prefs, quiet: false, muted: ['post:post'] } },
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].data.link, '/lab/old');
  assert.equal(await db.notificationAnalysisWait.count(), 1);
  await Promise.all(
    [0, 1, 2].map((i) => notifySyncFailure(db, 'a', 'workout', 'mock-request-' + i))
  );
  assert.equal(requests.length, 3);
  assert.equal(requests[2].data.link, '/workout-recovery');
  assert.ok(
    !JSON.stringify(
      await db.notification.findUnique({
        where: { id: requests[2].data.notificationId },
      })
    ).includes('mock-request-')
  );
  await db.notification.update({
    where: { id: requests[2].data.notificationId },
    data: { deletedAt: new Date() },
  });
  await notifySyncFailure(db, 'a', 'workout', 'mock-request-0');
  await notifySyncFailure(db, 'a', 'workout', 'mock-request-4');
  assert.equal(requests.length, 3);
  await notifySyncFailure(db, 'a', 'video', 'mock-request-1');
  assert.equal(requests.length, 4);
  assert.equal(requests[3].data.link, '/my-videos');
  await notifySyncFailure(db, 'b', 'video', {
    toString: () => 'mock-request-1',
  } as unknown as string);
  assert.equal(
    await db.notification.count({ where: { userId: 'b', eventKey: 'sync:video' } }),
    0
  );
  const simultaneous = {
    ...comment,
    eventKey: 'comments:simultaneous',
    link: '/community/fast',
  };
  await Promise.all(
    ['1', '2', '3'].map((revision) =>
      deliverNotification(db, 'a', { ...simultaneous, revision })
    )
  );
  assert.equal(requests.length, 5, 'concurrent grouping emits exactly one push');
  const latest = await db.notification.findMany({
    where: { userId: 'a', eventKey: simultaneous.eventKey, supersededAt: null },
  });
  assert.equal(latest.length, 1);
  assert.equal(
    requests[4].data.notificationId,
    latest[0].id,
    'group push points at latest row'
  );
  const { eventPlayerUsers, notifyEventPlayers, notifyRemovedEventPlayers } =
    await import('@/lib/org/notify-org');
  await db.orgMember.update({ where: { id: 'player' }, data: { status: 'ACTIVE' } });
  await db.user.create({
    data: {
      id: 'c',
      email: 'c@test.invalid',
      password: 'x',
      nickname: 'c',
      ownedEquipment: [],
    },
  });
  await db.orgMember.create({
    data: { orgId: 'team', role: 'PLAYER', id: 'joined', userId: 'c', nickname: 'c' },
  });
  const frozen = await db.orgEvent.create({
    data: {
      id: 'frozen',
      orgId: 'team',
      kind: 'training',
      rosterAt: now,
      date: now,
      title: 'frozen',
      createdById: 'a',
    },
  });
  await db.orgEventAttendee.create({
    data: { eventId: frozen.id, memberId: 'player' },
  });
  const captured = await eventPlayerUsers('team', frozen);
  assert.deepEqual(
    captured,
    [{ userId: 'b', memberId: 'player' }],
    'do not include late joiners'
  );
  await notifyEventPlayers('team', frozen, {
    kind: 'team',
    title: '팀 훈련',
    eventKey: 'event:frozen',
    revision: frozen.updatedAt.toISOString(),
  });
  assert.equal(
    await db.notification.count({ where: { eventKey: 'event:frozen', userId: 'b' } }),
    1
  );
  const canceled = await db.orgEvent.update({
    where: { id: frozen.id },
    data: { status: 'canceled', updatedAt: new Date(+frozen.updatedAt + 100) },
  });
  await notifyEventPlayers('team', canceled, {
    kind: 'team',
    title: '훈련 취소',
    eventKey: 'event:frozen',
    revision: canceled.updatedAt.toISOString(),
  });
  assert.equal(
    await db.notification.count({
      where: {
        eventKey: 'event:frozen',
        userId: 'b',
        supersededAt: null,
        title: '훈련 취소',
      },
    }),
    1
  );
  assert.equal(
    await db.notification.count({ where: { eventKey: 'event:frozen', userId: 'c' } }),
    0
  );
  assert.deepEqual(
    await eventPlayerUsers('team', frozen, ['joined']),
    [],
    'plan intersects frozen roster'
  );
  await db.orgMember.update({ where: { id: 'player' }, data: { status: 'LEFT' } });
  assert.deepEqual(
    await eventPlayerUsers('team', frozen),
    [],
    'no inactive frozen attendee'
  );
  await db.orgMember.update({ where: { id: 'player' }, data: { status: 'ACTIVE' } });
  await db.orgEventAttendee.deleteMany({ where: { eventId: frozen.id } });
  assert.deepEqual(
    await eventPlayerUsers('team', canceled),
    [],
    'an empty frozen roster must not widen'
  );
  await db.orgEvent.delete({ where: { id: frozen.id } });
  await notifyRemovedEventPlayers('team', frozen.id, captured, {
    kind: 'team',
    title: '취소',
    eventKey: 'event:frozen',
    revision: 'removed',
  });
  const deleted = await db.notification.findMany({
    where: { eventKey: 'event:frozen', supersededAt: null },
    select: { userId: true, title: true },
  });
  assert.deepEqual(deleted, [{ userId: 'b', title: '취소' }]);
  const lesson = await db.orgEvent.create({
    data: {
      id: 'lesson',
      orgId: 'team',
      kind: 'lesson',
      memberId: 'player',
      date: now,
      title: 'B',
      createdById: 'a',
    },
  });
  const oldItem = {
    kind: 'team' as const,
    title: 'B',
    eventKey: 'event:lesson',
    revision: lesson.updatedAt.toISOString(),
  };
  await notifyEventPlayers('team', lesson, oldItem);
  const moved = await db.orgEvent.update({
    where: { id: 'lesson' },
    data: {
      memberId: 'joined',
      title: 'C',
      updatedAt: new Date(+lesson.updatedAt + 1000),
    },
  });
  await notifyEventPlayers('team', moved, {
    ...oldItem,
    title: 'C',
    revision: moved.updatedAt.toISOString(),
  });
  await notifyEventPlayers('team', lesson, oldItem);
  const eventNotes = await db.notification.findMany({
    where: { eventKey: 'event:lesson', supersededAt: null },
    select: { userId: true, title: true },
  });
  assert.deepEqual(eventNotes, [{ userId: 'c', title: 'C' }]);
  assert.equal(await db.notification.count({ where: { userId: 'b', title: 'C' } }), 0);
  console.log(
    'notification delivery passed: policy, privacy, tickets, owner, retry, deletion, revision ordering and grouping (isolated PGlite)'
  );
} finally {
  await db.$disconnect();
  await server.stop();
  await pg.close();
}
