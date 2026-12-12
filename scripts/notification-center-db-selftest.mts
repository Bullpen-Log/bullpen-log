import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  readInboxPage,
  verifyInboxRead,
  writeInboxRead,
} from '@/lib/notification-inbox-ops';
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
try {
  const now = new Date('2026-01-01T00:00:00Z');
  await db.notification.createMany({
    data: Array.from({ length: 25 }, (_, i) => ({
      userId: 'a',
      kind: 'team',
      title: 'Fixture',
      createdAt: now,
      id: id(i),
      readAt: i < 22 ? now : null,
    })),
  });
  await db.notification.create({
    data: { id: id(26), userId: 'b', kind: 'team', title: 'other', createdAt: now },
  });
  await db.$executeRaw`UPDATE "Notification" SET "deletedAt"=now() WHERE "id"=${id(24)}`;
  const legacy = await readInboxPage(db, 'a', null);
  check(
    legacy.ok && legacy.unread === 2 && legacy.items.every((n) => n.id !== id(24)),
    'legacy bell must hide removed unread item'
  );
  await db.notification.update({ where: { id: id(24) }, data: { deletedAt: null } });
  const { manageCenter } = await import('@/lib/notification-center-ops');
  const run = async (raw: unknown, user = 'a') => {
    const x = await manageCenter(db, user, raw);
    assert.ok(x.ok, JSON.stringify(x));
    return x;
  };
  const page = async (filter = 'all') => (await run({ op: 'page', filter })).page!;
  const p = await page();
  check(
    Math.abs(Date.parse(p.before) - Date.now()) < 10000,
    'database cutoff is UTC even in non-UTC server session'
  );
  check(
    p.items.length === 20 && p.total === 25 && p.unread === 3 && p.readCount === 22,
    'counts over pages'
  );
  check(
    (await run({ op: 'page', filter: 'all', cursor: p.next, before: p.before })).page
      ?.items.length === 5,
    'next page'
  );
  const remove = {
    op: 'change',
    requestId: 'delete-0000001',
    action: 'delete',
    filter: 'all',
    before: p.before,
    target: [id(24), id(26)],
  };
  check((await run(remove)).unread === 2, '3 to 2');
  const verify = { op: 'verify', requestId: remove.requestId };
  check(
    (await run(verify)).applied && !(await run(verify, 'b')).applied,
    'proof scoped'
  );
  check(
    !(await manageCenter(db, 'a', { ...remove, target: 'all' })).ok,
    'reject conflicting receipt'
  );
  check(
    (await run({ op: 'lookup', ids: [id(24), id(26)] })).hiddenIds?.join() === id(24),
    'hidden scoped'
  );
  check((await page('trash')).total === 1, 'trash visible');
  await writeInboxRead(db, 'a', { scope: 'one', id: id(24) });
  check(
    (await run({ op: 'undo', requestId: 'restore-00001', batches: [remove.requestId] }))
      .unread === 3,
    '2 to 3, hidden row never auto read'
  );
  await run(remove);
  check((await page()).unread === 3, 'replay cannot undo restore');
  check(
    (await run({ ...remove, requestId: 'delete-0000002', target: 'all' })).changed ===
      24,
    'avoid item restored since snapshot'
  );
  check((await page()).total === 1, 'unchanged rows removed across pages');
  await run({ op: 'undo', requestId: 'restore-00002', batches: ['delete-0000002'] });
  const first = await page();
  await db.notification.create({
    data: {
      userId: 'a',
      id: id(80),
      kind: 'lesson',
      title: 'later',
      createdAt: new Date(first.before),
    },
  });
  check(
    (
      await run({
        ...remove,
        requestId: 'delete-0000003',
        target: 'read',
        before: first.before,
      })
    ).changed === 22,
    'read cleanup'
  );
  check((await page('unread')).total === 4, 'new + unread retained');
  check((await run({ op: 'open', id: id(80) })).unread === 3, 'open read');
  check(
    !(await manageCenter(db, 'b', { op: 'open', id: id(80) })).ok,
    'foreign push denied'
  );
  const read = await page();
  check(
    (
      await run({
        ...remove,
        requestId: 'unread-0000003',
        target: [id(80)],
        action: 'unread',
        before: read.before,
      })
    ).unread === 4,
    'mark unread'
  );
  const trash = await page('trash');
  await db.notification.update({
    where: { id: id(1) },
    data: { deletedAt: new Date('2025-01-01') },
  });
  await db.notification.update({
    where: { id: id(2) },
    data: { supersededAt: new Date() },
  });
  check(
    (
      await run({
        ...remove,
        requestId: 'restore-00003',
        target: 'all',
        action: 'restore',
        filter: 'trash',
        before: trash.before,
      })
    ).changed === 20,
    'expired and superseded not restorable'
  );
  check((await page()).total === 24, 'other versions never reappear');
  const other = await run({ op: 'page', filter: 'all' }, 'b');
  check(other.page?.unread === 1, 'other account untouched');
  const prefs = (await run({ op: 'prefs' })).prefs!;
  const save = { op: 'save', prefs: { ...prefs, preview: true }, version: null };
  check(!!(await run(save)).version, 'save version');
  check(!(await manageCenter(db, 'a', save)).ok, 'stale settings rejected');
  check(
    !(
      await manageCenter(db, 'a', {
        ...remove,
        before: '2099-01-01T00:00:00.000Z',
        requestId: 'future-000001',
      })
    ).ok,
    'future snapshot rejected'
  );
  await run({ op: 'focus', active: true });
  await db.notification.create({
    data: { userId: 'a', kind: 'chat', title: 'during workout' },
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  check(
    (await run({ op: 'focus', active: false })).focusCount === 1,
    'workout summary'
  );
  check(
    (await run({ op: 'focus', active: false })).focusCount === 0,
    'summary consumed once'
  );
  await db.notification.create({
    data: {
      id: id(77),
      userId: 'a',
      kind: 'coach',
      link: '/coach-chat',
      title: 'coach',
    },
  });
  check((await page()).unread === 5, 'coach chat counted separately');
  check(
    (await verifyInboxRead(db, 'a', { scope: 'one', id: id(1) })).ok,
    'compatibility'
  );
  console.log('notification center DB checks', passed);
} finally {
  await db.$disconnect();
  await server.stop();
  await pg.close();
}
