import assert from 'node:assert/strict';
import { createEventAlarmQueue } from '../native/src/calendar/alarm-queue.ts';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const event = {
  id,
  date: '2030-05-02',
  time: '12:00',
  remindMin: 30,
  title: 'Private title',
  memo: 'Secret memo\nprivate',
};
let copy = '';
const q = createEventAlarmQueue({
  epoch: () => 1,
  now: () => 0,
  armed: async () => {},
  cancel: async () => {},
  schedule: async (_id, _at, title, body) => {
    copy = title + body;
    return { scheduled: true };
  },
});
assert.equal(await q.run(event), 'ready');
assert.ok(
  copy && !/Private title|Secret memo|12:00/.test(copy),
  'calendar alarm leaked private content'
);
const {
  pushTarget,
  resolveTarget,
  matchingRequests,
  foreground,
  validQuiet,
  focusPath,
  inWorkout,
  notificationRoutes,
  quietDigits,
  toggleMuted,
  isPushEnabled,
} = await import('../native/src/notifications/push-model.ts');
assert.equal(pushTarget('bullpen.rest', { link: '/training' }), null);
assert.equal(pushTarget('bullpen.event-bad', { link: '/coach' }), null);
assert.deepEqual(pushTarget('bullpen.event-' + id, {}), { kind: 'calendar', id });
assert.equal(pushTarget('a', { notificationId: 'BAD', link: '/coach' }), null);
assert.equal(pushTarget('b', { link: '//example.test' }), null);
assert.equal(pushTarget('b', { link: 'https://example.test' }), null);
assert.deepEqual(pushTarget('b', { link: '/training' }), {
  kind: 'legacy',
  href: '/training',
});
const owned = pushTarget('n', { notificationId: id, link: '/bad' });
assert.deepEqual(owned, { kind: 'center', id });
assert.deepEqual(pushTarget('n', { notificationId: id }), owned);
const deps = {
  lookup: async () => [{ id, link: '/training' }],
  events: async () => [event],
  live: () => true,
  origin: 'https://app.test',
};
assert.equal(await resolveTarget(owned!, deps), '/training');
assert.equal(
  await resolveTarget(owned!, {
    ...deps,
    lookup: async () => [{ id: other, link: '/wrong' }],
  }),
  null
);
assert.equal(
  await resolveTarget(owned!, { ...deps, lookup: async () => [{ id, link: null }] }),
  '/notice?notificationId=' + id
);
assert.equal(
  await resolveTarget(owned!, {
    ...deps,
    lookup: async () => [{ id, link: '//external.invalid' }],
  }),
  null
);
let current = true;
assert.equal(
  await resolveTarget(owned!, {
    ...deps,
    live: () => current,
    lookup: async () => {
      current = false;
      return [{ id, link: '/coach' }];
    },
  }),
  null
);
const calendar = pushTarget('bullpen.event-' + id, null)!;
assert.equal(await resolveTarget(calendar, deps), '/calendar?date=2030-05-02');
assert.equal(
  await resolveTarget(calendar, {
    ...deps,
    events: async () => [{ ...event, owner: 'other' }],
  }),
  null
);
assert.equal(await resolveTarget(calendar, { ...deps, events: async () => [] }), null);
assert.equal(
  await resolveTarget(calendar, {
    ...deps,
    events: async () => [{ ...event, remindMin: null }],
  }),
  null
);
const items = [
  { identifier: 'foo', content: { data: { notificationId: id } } },
  { identifier: 'bar', content: { data: { notificationId: other } } },
  { identifier: 'bullpen.rest', content: { data: { notificationId: id } } },
  { identifier: 'baz', content: { data: { notificationId: id } } },
];
assert.deepEqual(matchingRequests(items, [id]), ['foo', 'baz']);
assert.deepEqual(matchingRequests(items, []), []);
assert.deepEqual(foreground('bullpen.rest', {}, '/workout', true), {
  show: false,
  sound: false,
});
assert.deepEqual(foreground('bullpen.event-' + id, {}, '/workout', true), {
  show: true,
  sound: true,
});
assert.deepEqual(foreground('new', { link: '/chat/8' }, '/chat/8', false), {
  show: false,
  sound: false,
});
assert.deepEqual(foreground('new', { link: '/chat/89' }, '/chat/8', false), {
  show: true,
  sound: true,
});
assert.deepEqual(foreground('new', { link: '/coach-chat' }, '/coach-chat', false), {
  show: false,
  sound: false,
});
assert.deepEqual(foreground('new', { link: '/training', sound: false }, '/', false), {
  show: true,
  sound: false,
});
assert.deepEqual(foreground('new', { link: '/training' }, '/workout', true), {
  show: false,
  sound: false,
});
assert.ok(validQuiet('21:30', '08:00'));
assert.ok(!validQuiet('21:30', '21:30'));
assert.ok(!validQuiet('21:30', '80:00'));
assert.ok(!validQuiet('21:60', '08:00'));
assert.ok(
  focusPath('/workout') && focusPath('/armcare/xyz') && !focusPath('/workout-done')
);
assert.equal(quietDigits('0730'), '07:30');
assert.equal(quietDigits('21:30'), '21:30');
assert.equal(quietDigits('21:3'), '21:3');
assert.equal(quietDigits('08:'), '08');
assert.equal(quietDigits('08h3s3'), '08:33');
assert.deepEqual(toggleMuted(['post:a'], 'team:b'), ['post:a', 'team:b']);
assert.deepEqual(toggleMuted(['post:a', 'team:b'], 'team:b'), ['post:a']);
assert.deepEqual(toggleMuted([], 'invalid'), []);
assert.equal(isPushEnabled({ granted: false, ios: { status: 3 } }), true);
assert.equal(isPushEnabled({ granted: false, ios: { status: 1 } }), false);
assert.equal(isPushEnabled({ granted: true }), true);
assert.deepEqual(
  foreground('new', { link: '/org/open', urgent: true }, '/workout', true),
  { show: true, sound: true }
);

assert.equal(
  await resolveTarget(owned!, {
    ...deps,
    lookup: async () => [{ id, link: '/a/..//external.example' }],
  }),
  null
);
assert.equal(
  await resolveTarget(owned!, {
    ...deps,
    lookup: async () => [{ id, link: 'https://app.test//external.example' }],
  }),
  null
);
assert.equal(
  inWorkout('/coach-chat', [
    { name: 'index' },
    { name: 'workout' },
    { name: 'coach-chat' },
  ]),
  true
);
assert.equal(
  inWorkout('/coach-chat', [
    { name: 'index' },
    { name: 'armcare/[id]' },
    { name: 'coach-chat' },
  ]),
  true
);
assert.equal(
  inWorkout('/workout-done', [
    { name: 'index' },
    { name: 'workout' },
    { name: 'workout-done' },
  ]),
  false
);
assert.equal(inWorkout('/workout', []), true);
assert.equal(
  inWorkout('/coach-chat', [{ name: 'index' }, { name: 'coach-chat' }]),
  false
);
for (const href of [
  '/notice?notificationId=' + id,
  '/notice',
  '/checkin',
  '/training-today',
  '/training-armcare',
  '/my-videos',
  '/workout-recovery',
  '/calendar?date=2026-12-12',
  '/org/notice-view?member=' + id + '&id=' + other,
])
  assert.ok(
    notificationRoutes.some((r) => r.test(href)),
    href
  );
for (const href of [
  '/calendar?date=oops',
  '/notice?notificationId=../..',
  '/org/notice-view?member=../a&id=foo',
  '/checkin/home',
])
  assert.ok(!notificationRoutes.some((r) => r.test(href)), href);

assert.deepEqual(
  foreground('new', { link: '/coach-chat' }, '/coach-chat', false, true),
  { show: false, sound: false }
);
assert.deepEqual(foreground('new', { link: '/training' }, '/coach-chat', true, true), {
  show: false,
  sound: false,
});
assert.deepEqual(foreground('new', { link: '/training' }, '/coach-chat', false, true), {
  show: true,
  sound: true,
});
assert.deepEqual(
  foreground('new', { link: '/chat/id', urgent: true }, '/coach-chat', true, true),
  { show: true, sound: true }
);
console.log(
  'Native notifications: calendar privacy, owner-safe links, delivery cleanup, foreground, quiet time and exercise passed'
);
