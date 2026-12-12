import assert from 'node:assert/strict';
import type {
  CenterItem,
  CenterRequest,
  CenterPage,
  CenterResult,
} from '@/lib/notification-center';
import { inboxIcon } from '../native/src/notifications/model.ts';
assert.equal(inboxIcon('care'), 'heart-pulse', 'distinguish arm care notices');
const { createCenterCache } =
  await import('../native/src/notifications/center-cache.ts');

let passed = 0;
const check = (x: unknown, why: string) => {
  assert.ok(x, why);
  passed++;
};
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const at = '2026-12-08T12:00:00.000Z',
  before = '2026-12-12T11:00:00.000Z';
const item = (n: number): CenterItem => ({
  id: id(n),
  title: 'secret',
  kind: 'team',
  category: 'team',
  at,
  read: n >= 3,
  action: n === 1,
  deletedAt: null,
  topic: null,
  body: null,
  link: null,
});
const page: CenterPage = {
  items: [0, 1, 2, 3].map(item),
  unread: 3,
  total: 24,
  readCount: 21,
  before,
  next: { id: id(3), at },
};
const deferred = () => {
  let resolve!: (r: CenterResult) => void;
  const promise = new Promise<CenterResult>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
const tick = () => new Promise((r) => setImmediate(r));
function fixture() {
  let owner = 'alpha',
    epoch = 0,
    time = 0,
    storage = true;
  const sent: CenterRequest[] = [],
    memory = new Map<string, unknown>();
  let respond = async (req: CenterRequest): Promise<CenterResult> =>
    req.op === 'page'
      ? { ok: true, page }
      : { ok: true, applied: true, changed: 1, unread: 2 };
  const inbox = createCenterCache({
    epoch: () => epoch,
    owner: async () => owner,
    now: () => time,
    read: async (k) => ({ ok: true, value: memory.get(k) }),
    store: async (k, v) => {
      if (!storage) return false;
      memory.set(k, v);
      return true;
    },
    count: async () => 3,
    send: async (req, u) => {
      assert.equal(u, owner);
      sent.push(req);
      if (req.op === 'change' || req.op === 'undo')
        assert.ok(JSON.stringify([...memory.values()]).includes(req.requestId));
      return respond(req);
    },
  });
  return {
    inbox,
    sent,
    memory,
    set: (f: typeof respond) => {
      respond = f;
    },
    elapse: (ms: number) => {
      time += ms;
    },
    switch: (user: string) => {
      epoch++;
      owner = user;
      inbox.reset();
    },
    storageFail: () => {
      storage = false;
    },
  };
}
{
  const t = fixture(),
    q = t.inbox;
  await q.load();
  const wait = deferred();
  t.set(() => wait.promise);
  const p = q.change('delete', [id(0)]);
  check(
    q.snapshot().unread === 2 && q.snapshot().page?.items.length === 3,
    'row & count hidden immediately'
  );
  await tick();
  check(
    !JSON.stringify([...t.memory.values()]).includes('secret'),
    'journal contains no message copy'
  );
  await q.change('delete', [id(0)]);
  check(t.sent.length === 2, 'blocked duplicate');
  wait.resolve({ ok: true, applied: true, unread: 2, changed: 1 });
  await p;
  check(q.snapshot().undo?.count === 1, 'delete accepted');
  t.elapse(4900);
  t.set(async (r) =>
    r.op === 'page'
      ? { ok: true, page }
      : { ok: true, changed: 1, applied: true, unread: 1 }
  );
  await q.change('delete', [id(1)]);
  check(q.snapshot().undo?.count === 2, 'successive removals grouped');
  t.elapse(200);
  await q.undo();
  check(
    t.sent.some((c) => c.op === 'undo' && c.batches.length === 2),
    'grouped undo targets only own batches'
  );
  check(q.snapshot().unread === 3 && !q.snapshot().undo, 'server refresh after undo');
  await q.change('delete', [id(1)]);
  t.elapse(5001);
  const length = t.sent.length;
  await q.undo();
  check(t.sent.length === length, 'expired undo never sent');
}
{
  const t = fixture(),
    q = t.inbox;
  await q.load();
  t.set(async () => ({ ok: false, error: 'refused' }));
  await q.change('delete', 'read');
  check(
    q.snapshot().page?.total === 24 &&
      q.snapshot().unread === 3 &&
      !!q.snapshot().retry,
    'refusal rolls back and offers retry'
  );
  t.set(async () => ({ ok: true, changed: 21, applied: true, unread: 3 }));
  await q.retry();
  const command = t.sent.at(-1);
  check(
    command?.op === 'change' &&
      command.target === 'read' &&
      command.filter === 'all' &&
      command.before === before,
    'retry holds cutoff beyond loaded page'
  );
  check(
    q.snapshot().page?.total === 3 && q.snapshot().page?.items.every((n) => !n.read),
    'all 21 read removed, unread protected'
  );
}
{
  const t = fixture(),
    q = t.inbox;
  await q.load();
  t.set(async () => {
    throw Error('offline');
  });
  await q.change('delete', [id(1)]);
  check(
    q.snapshot().pending && q.snapshot().unread === 2,
    'unknown result retains optimistic pending'
  );
  const condition = t.sent.filter((x) => x.op === 'change').length;
  t.switch('bravo');
  t.set(async () => ({ ok: true, page }));
  await q.load();
  check(!q.snapshot().pending && q.snapshot().unread === 3, 'other user isolated');
  t.switch('alpha');
  t.set(async (c) =>
    c.op === 'verify'
      ? { ok: true, applied: true, changed: 1, unread: 2 }
      : { ok: true, page: { ...page, unread: 2 } }
  );
  await q.load();
  check(
    t.sent.some((c) => c.op === 'verify') &&
      t.sent.filter((x) => x.op === 'change').length === condition &&
      !q.snapshot().pending,
    'lost ack verified without second write'
  );
}
{
  const t = fixture(),
    q = t.inbox;
  await q.load();
  const wait = deferred();
  t.set(() => wait.promise);
  const sent = q.change('delete', 'all');
  await tick();
  t.switch('bravo');
  t.set(async () => ({ ok: true, page }));
  await q.load();
  wait.resolve({ ok: true, changed: 24, applied: true, unread: 0 });
  await sent;
  check(
    q.snapshot().unread === 3 && !q.snapshot().undo,
    'discard response from former user'
  );
  t.storageFail();
  const saved = t.sent.length;
  await q.change('delete', [id(1)]);
  check(
    t.sent.length === saved && q.snapshot().unread === 3,
    'storage failure blocks writes'
  );
}
{
  const t = fixture(),
    q = t.inbox;
  await q.load();
  const gate = deferred();
  t.set(() => gate.promise);
  const p = q.load('unread');
  await tick();
  t.set(async () => ({
    ok: true,
    page: { ...page, items: [item(1)], total: 1, readCount: 0, next: null },
  }));
  await q.load('action');
  gate.resolve({ ok: true, page });
  await p;
  check(
    q.snapshot().filter === 'action' && q.snapshot().page?.total === 1,
    'late page cannot replace filter'
  );
  const fresh = '2026-12-12T11:00:01.000Z';
  t.set(async (r) =>
    r.op === 'page'
      ? {
          ok: true,
          page: {
            ...page,
            before: fresh,
            unread: 2,
            items: [{ ...item(1), read: true }],
            total: 1,
            readCount: 1,
            next: null,
          },
        }
      : { ok: true, applied: true, changed: 1, unread: 2 }
  );
  await q.change('read', [id(1)]);
  check(q.snapshot().page?.before === fresh, 'read refreshes version for next edit');
  check(
    q.snapshot().page?.items[0]?.read && q.snapshot().page?.items[0]?.action,
    'reading does not resolve action'
  );
  t.set(async (r) =>
    r.op === 'page'
      ? {
          ok: true,
          page: { ...page, items: [item(1)], total: 1, readCount: 0, next: null },
        }
      : { ok: true, applied: true, changed: 1, unread: 3 }
  );
  await q.change('unread', [id(1)]);
  check(!q.snapshot().page?.items[0]?.read && q.snapshot().unread === 3, 'mark unread');
}
{
  const t = fixture(),
    q = t.inbox;
  await q.load();
  t.set(async () => {
    throw Error('offline');
  });
  await q.change('delete', [id(0)]);
  t.set(async (req) => {
    if (req.op === 'verify') return { ok: true, applied: false, unread: 3 };
    throw Error('stale');
  });
  await q.retry();
  check(
    q.snapshot().page?.items[0]?.id === id(0) &&
      q.snapshot().unread === 3 &&
      !!q.snapshot().retry,
    'rollback survives failed post-verification refresh'
  );
}
{
  const t = fixture(),
    q = t.inbox;
  t.set(async (req) =>
    req.op === 'page'
      ? {
          ok: true,
          page: req.cursor ? { ...page, next: null, items: [item(3), item(4)] } : page,
        }
      : { ok: false, error: 'unexpected' }
  );
  await q.load();
  await q.more();
  check(
    q.snapshot().page?.items.length === 5 && !q.snapshot().page?.next,
    'cursor appends unique rows'
  );
  const n = t.sent.length;
  await q.change(
    'delete',
    Array.from({ length: 201 }, (_, n) => id(n))
  );
  await q.change('delete', []);
  await q.change('restore', [id(1)]);
  check(
    t.sent.length === n,
    'oversize, empty and non-trash restore requests stay local'
  );
}
{
  const t = fixture(),
    q = t.inbox;
  t.set(async (req) =>
    req.op === 'page'
      ? {
          ok: true,
          page: {
            ...page,
            items: [{ ...item(1), deletedAt: at }],
            total: 1,
            readCount: 0,
            unread: 2,
            next: null,
          },
        }
      : { ok: true, applied: true, changed: 1, unread: 3 }
  );
  await q.load('trash');
  const gate = deferred();
  t.set(async (req) =>
    req.op === 'page'
      ? { ok: true, page: { ...page, items: [], total: 0, readCount: 0, next: null } }
      : gate.promise
  );
  const p = q.change('restore', [id(1)]);
  check(
    q.snapshot().unread === 3 && !q.snapshot().page?.items.length,
    'restore immediately returns unread and removes trash row'
  );
  gate.resolve({ ok: true, applied: true, changed: 1, unread: 3 });
  await p;
  check(
    q.snapshot().page?.total === 0 && q.snapshot().filter === 'trash',
    'authoritative empty trash'
  );
}
{
  const { inboxDay, inboxKind, inboxTime } =
    await import('../native/src/notifications/model.ts');
  const { inboxCopy } = await import('../native/src/notifications/inbox-copy.ts');
  const now = Date.parse(at);
  for (const lang of ['en', 'ko', 'ja'] as const) {
    const t = inboxCopy(lang);
    check(
      t.confirm(11, 5).includes('11') && t.confirm(11, 5).includes('5'),
      'translated confirmation counts ' + lang
    );
    check(
      [
        t.title,
        t.undo,
        t.trash,
        t.restore,
        t.pending,
        inboxDay(at, now, lang),
        inboxTime(at, now, lang),
        inboxKind('care', lang),
      ].every((v) => !!v && (lang === 'ko') === /[가-힣]/.test(v)),
      'localized copy ' + lang
    );
  }
}
const { safeInboxPath } = await import('../native/src/notifications/model.ts');
for (const url of ['/a/..//external.test', 'https://app.test//external.test']) {
  check(
    safeInboxPath(url, 'https://app.test') === null,
    'no network-path after normalization'
  );
}
{
  const { inboxCopy } = await import('../native/src/notifications/inbox-copy.ts');
  check(inboxCopy('ko').skipPitch === '오늘은 안 던졌어요', 'Korean reminder response');
  check(
    inboxCopy('en').skipPitch.includes('today') &&
      inboxCopy('ja').skipPitch.includes('今日'),
    'localized reminder responses'
  );
}
console.log('native notice center:', passed, 'checks passed');
