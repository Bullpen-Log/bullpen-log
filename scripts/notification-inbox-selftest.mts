import { inboxSwipeEnd } from '../native/src/notifications/swipe-policy.ts';
import assert from 'node:assert/strict';
import { createInboxCache } from '../native/src/notifications/cache.ts';
import { inboxTaskState, inboxDestination, inboxWorkout, inboxCategoryView, inboxSender, inboxCoach, inboxDay, inboxSections, inboxTime, inboxIcon, inboxKind, safeInboxPath } from '../native/src/notifications/model.ts';
import { inboxPageRequest, inboxRead, type InboxItem, type InboxPage, type InboxRead, type InboxResult, type InboxVerification } from '@/lib/notification-inbox';
let passed = 0;
const check = (v: unknown, label: string) => { assert.ok(v, label);passed++; };
const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const before = '2026-11-02T12:00:00.000Z';
const item = (i: number): InboxItem => ({ id: id(i), kind: 'team', title: '팀 훈련', body: '구장 안내', link: null, at: '2026-11-01T10:00:00.000Z', read: false });
const page: InboxPage = { items: Array.from({ length: 20 }, (_, i) => item(i)), unread: 24, before, next: { at: item(19).at, id: id(19) } };
const command: InboxRead = { scope: 'all', before };
const defer = <T,>() => { let resolve!: (v: T) => void;const promise = new Promise<T>(r => { resolve = r; });return { promise, resolve }; };
const tick = () => new Promise(r => setImmediate(r));
function setup() {
  let epoch = 0, owner = 'a', writes = 0, queries = 0, completedCount = 0, storeFail = false, clearFail = false, unreadable = false;
  const memory = new Map<string, unknown>();
  let fetchPage: (req: unknown) => Promise<({ ok: true } & InboxPage) | { ok: false; error: string }> = async req => req ? { ok: true, items: [item(20), item(21), item(22), item(23)], unread: 24, before, next: null } : { ok: true, ...page };
  let write: (c: InboxRead) => Promise<InboxResult> = async () => ({ ok: true, unread: 0 });
  let verify: () => Promise<InboxVerification> = async () => ({ ok: true, state: 'applied', unread: 0 });
  let count: () => Promise<number> = async () => 24;
  const cache = createInboxCache({ epoch: () => epoch, owner: async () => owner, read: async k => unreadable ? { ok: false } : { ok: true, value: memory.get(k) }, store: async (k, v) => { if (storeFail || (v == null && clearFail)) return false;memory.set(k, v);return true; }, page: req => fetchPage(req), count: () => count(), write: async c => { writes++;assert.deepEqual(memory.get(`sinker:notification-read:${owner}`), c, 'journal precedes RPC');return write(c); }, verify: async () => { queries++;return verify(); }, rejected: () => false });
  const unsubscribe = cache.subscribe(() => { completedCount++; });
  return { cache, memory, stats: () => ({ writes, queries, completedCount }), switch: (to: string) => { owner = to;epoch++;cache.reset(); }, page: (f: typeof fetchPage) => { fetchPage = f; }, write: (f: typeof write) => { write = f; }, verify: (f: typeof verify) => { verify = f; }, count: (f: typeof count) => { count = f; }, failStore: () => { storeFail = true; }, failClear: () => { clearFail = true; }, unreadable: () => { unreadable = true; }, unsubscribe };
}
{
  check(inboxRead({ scope: 'one', id: id(1) })?.scope === 'one', 'single valid');
  check(!inboxRead({ scope: 'all', before: 'NaN' }), 'invalid cutoff');
  check(!inboxRead({ scope: 'one', id: '../../user' }), 'invalid id');
  check(!inboxPageRequest({ before, cursor: { at: before, id: id(1) } }), 'cursor cannot include cutoff boundary');
  check(inboxPageRequest(null)?.cursor === null, 'initial page request');
  check(safeInboxPath('/community/1?tab=replies', 'https://bullpen-log.vercel.app') === '/community/1?tab=replies', 'internal link');
  check(safeInboxPath('https://bullpen-log.vercel.app/coach', 'https://bullpen-log.vercel.app') === '/coach', 'same origin absolute');
  for (const link of ['//evil.test', '/\\evil.test', 'https://evil.test/x', 'javascript:alert(1)', '/x\n']) check(!safeInboxPath(link, 'https://bullpen-log.vercel.app'), `unsafe link ${JSON.stringify(link)}`);
  const now = new Date('2026-11-02T12:00:00Z').getTime();
  check(inboxSections([item(1), item(2)], now)[0].data.length === 2, 'date grouping');
  const days = [0, 1, 6, 7, 29, 30, 365].map((age, i) => ({
    ...item(i), at: new Date(now - age * 86_400_000).toISOString(),
  }));
  const grouped = inboxSections(days, now);
  check(grouped.map(s => s.title).join('/') === '오늘/최근 7일/최근 30일/이전 알림', 'rolling calendar sections');
  check(grouped.map(s => s.data.length).join() === '1,2,2,2', 'non-overlapping inclusive windows');
  check(grouped.flatMap(s => s.data).every((n,i) => n === days[i]), 'preserve item identity and order');
  check(inboxSections(days, now, 'en')[1].title === 'Last 7 days', 'English week');
  check(inboxSections(days, now, 'ja')[2].title === '過去30日間', 'Japanese month');
  check(inboxTime(days[1].at, now) === '1일', 'short Korean recency');
  check(inboxTime(days[2].at, now) === '6일', 'last relative day');
  check(inboxTime(days[3].at, now).includes('10월'), 'absolute beyond week');
  check(inboxTime(days[1].at, now, 'en') === 'Yesterday', 'English dates unchanged');
  check(inboxTime(days[6].at, now).includes('2025'), 'year visible on older events');
  check(inboxTime('bad', now) === '', 'invalid timestamp');
  check(inboxSections([], now).length === 0, 'no empty headings');
  const today = '2026-12-21';
  const currentHome = { today, checkinDone: true, pitchDone: false, pitchLocked: true };
  const flags = {date:today, checkin:'0', pitch:'1', locked:'0'};
  check(inboxTaskState(currentHome,flags,today)?.pitchLocked, 'current home wins over route flags');
  check(inboxTaskState(null,flags,today)?.pitchDone, 'matching dated flags');
  check(!inboxTaskState(currentHome,flags,'2026-12-22'), 'midnight suppresses old tasks');
  check(!inboxTaskState(null,{date:today},today), 'no invented outstanding tasks without state');
  check(!inboxTaskState(null,{...flags,locked:undefined},today), 'no pitch task without setup state');
  check(!inboxTaskState(currentHome,{only:'1'},today), 'notification-only entry omits tasks');
  const scheduled = { today, workout: { done: 2, total: 5 } };
  check(inboxWorkout(scheduled, today, true)?.done === 2, 'partial exercise progress from Home');
  check(inboxWorkout({ today, workout: { done: 0, total: 3 } }, today, true)?.total === 3, 'not started');
  check(!inboxWorkout(scheduled, today, false), 'release guard');
  check(!inboxWorkout({ ...scheduled, trainingLocked: true }, today, true), 'no task when locked');
  check(!inboxWorkout(scheduled, '2026-12-22', true), 'ignore stale plan');
  check(!inboxWorkout({today}, today, true), 'no workout without schedule');
  check(!inboxWorkout({today, workout: {done:1,total:3,finished:true}}, today, true), 'finished early');
  check(!inboxWorkout({today, workout: {done:3,total:3}}, today, true), 'all done');
  check(!inboxWorkout({today, workout: {done:-1,total:3}}, today, true), 'ignore bad counts');
  const route = (path:string) => inboxDestination(path,today);
  check(route('/coach?review=2026-12-14')?.week === '12/14–12/20','actual review week');
  check(route('/coach?review=2026-12-14')?.key === 'weekly', 'weekly button');
  check(inboxDestination('/coach?review=2026-12-28','2027-01-06')?.week === '12/28–1/3', 'review week crosses years');
  for (const path of ['/coach?review=2026-12-13','/coach?review=2026-10-05','/coach?review=2026-12-28','/coach?review=oops','/training-unknown','/pitch/2026-02-30','/lab/','https://outside.test/training']) check(!route(path), 'no false CTA ' + path);
  for (const [path,key] of [['/pitch/2026-12-14','pitch'],['/checkin','checkin'],['/training-armcare','armcare'],['/training-today','workout'],['/training','training'],['/records?cat=training&view=stats','stats'],['/records?date=2026-12-14&cat=training','records'],['/lab/123','analysis'],['/records?date=2026-12-14&cat=pitch&view=stats','records'],['/coach','coach']]) check(route(path)?.key === key, 'route ' + path);
  const rows = [{id:'a',category:'coach',read:false},{id:'b',category:'record',read:false},{id:'c',category:'coach',read:true}] as const;
  const coachView = inboxCategoryView([...rows], 'coach', false);
  assert.deepEqual(coachView.items.map(n=>n.id), ['a','c']);
  assert.deepEqual(coachView.unreadIds, ['a']);
  check(coachView.complete, 'category can act on complete snapshot');
  check(!inboxCategoryView([...rows], 'coach', true).complete, 'no category-wide actions with unloaded pages');
  check(!inboxCategoryView(Array(201).fill(rows[0]), 'coach', false).complete, 'respect ID request limit');
  check(inboxCategoryView([...rows], 'all', false).items.length === 3, 'reset category');
  const groups = [
    { id: '1', category: 'training', read: false },
    { id: '2', category: 'record', read: true },
    { id: '3', category: 'mechanics', read: true },
    { id: '4', category: 'care', read: false },
    { id: '5', category: 'team', read: false },
    { id: '6', category: 'social', read: true },
    { id: '7', category: 'service', read: false },
  ] as const;
  const activity = inboxCategoryView([...groups], 'activity', false);
  check(activity.items.map(n => n.id).join() === '1,2,3,4', 'activity group includes four related categories only');
  check(activity.unreadIds.join() === '1,4', 'activity bulk read excludes other groups');
  check(inboxCategoryView([...groups], 'community', false).items.map(n => n.id).join() === '5,6', 'community group includes team and social');
  check(inboxCategoryView([...groups], 'all', false).items.length === 7, 'all includes service and every grouped category');
  for (const width of [280, 360, 508]) {
    const end = (x:number, ok=true) => inboxSwipeEnd(x, width, ok);
    check(end(0) === 'closed' && end(-100) === 'closed','right swipe never deletes');
    check(end(90) === 'reveal','short swipe');
    check(end(width*.69) === 'reveal','retract below threshold');
    check(end(width*.70) === 'delete' && end(width) === 'delete','full swipe');
    check(end(width, false) === 'closed','cancelled gesture');
  }
  check(inboxSwipeEnd(340,0,true)==='closed','no layout');
  check(inboxSender('chat', '김민: 질문: 내용') === '김민', 'only the first chat prefix');
  check(inboxSender('booking', '투수 A 님이 레슨을 요청했어요') === '투수 A', 'booking sender only');
  check(inboxSender('team', '팀: 모임') === '', 'never infer a sender for other types');
  check(inboxSender('coach', '주간 리뷰') === '', 'no inferred coach from a generic title');
  check(inboxSender('coach', '김강단 코치') === '김강단 코치', 'coach sender');
  check(inboxCoach('coach', '김강단 코치')?.id === 'kang', 'known coach');
  check(inboxCoach('coach', 'Frank Davis')?.locale === 'en', 'historical locale');
  check(inboxCoach('coach', '山本 考太')?.id === 'choi', 'Japanese coach');
  check(!inboxCoach('team', '김강단 코치'), 'no portrait on team text');
  check(!inboxCoach('coach', '김강단 코치 소개'), 'no fuzzy attribution');
  const clock = globalThis as typeof globalThis & { __bpZone?: () => string | null };
  const previous = clock.__bpZone;
  try {
    clock.__bpZone = () => 'America/New_York';
    const late = Date.parse('2026-11-02T04:45:00Z');
    check(inboxTime('2026-11-01T04:05:00Z', late, 'en') === '24h ago', 'fall-back same day');
    check(inboxTime('2026-11-01T03:59:00Z', late, 'en') === 'Yesterday', 'fall-back yesterday');
  } finally {
    clock.__bpZone = previous;
  }
  check(inboxDay('bad', now) === '날짜 확인 필요', 'malformed date safe');
  check(inboxTime('2026-11-02T11:59:50Z', now) === '방금', 'relative time');
}
{
  const t = setup();await t.cache.load();check(t.cache.snapshot().items?.length === 20 && t.cache.snapshot().unread === 24, 'global count independent of first page');check(t.stats().writes === 0, 'load never writes read status');await t.cache.more();check(t.cache.snapshot().items?.length === 24 && !t.cache.snapshot().next, '20 plus 4 pagination');
  await t.cache.mark(command);check(t.cache.snapshot().unread === 0 && t.cache.snapshot().items?.every(n => n.read), 'confirmed read updates shared list/count');check(t.memory.get('sinker:notification-read:a') === null, 'successful journal cleared');
}
{
  const t = setup();await t.cache.load();t.failStore();await t.cache.mark(command);check(t.stats().writes === 0 && t.cache.snapshot().items?.every(n => !n.read), 'failed durable storage prevents write');
}
{
  const t = setup();await t.cache.load();t.write(async () => ({ ok: false, error: '거절' }));await t.cache.mark(command);check(!t.cache.snapshot().pending && t.cache.snapshot().retry?.scope === 'all' && t.cache.snapshot().unread === 24, 'known rejection retains previous state');
}
{
  const t = setup();await t.cache.load();t.write(async () => { throw Error('ack lost'); });await t.cache.mark(command);check(!!t.cache.snapshot().pending && t.cache.snapshot().unread === 24, 'lost acknowledgment retains pending/old state');await t.cache.mark(command);check(t.stats().writes === 1, 'pending blocks blind resend');await t.cache.verify();check(t.stats().writes === 1 && t.stats().queries === 1 && t.cache.snapshot().unread === 0, 'verification reads only');
}
{
  const t = setup();await t.cache.load();t.write(async () => { throw Error(); });await t.cache.mark(command);t.verify(async () => ({ ok: true, state: 'not-applied', unread: 24 }));await t.cache.verify();check(!t.cache.snapshot().pending && !!t.cache.snapshot().retry, 'not-applied offers explicit retry');t.write(async c => { assert.deepEqual(c, command);return { ok: true, unread: 1 }; });await t.cache.retry();check(t.stats().writes === 2 && t.cache.snapshot().newer && t.cache.snapshot().unread === 1, 'same boundary retry preserves newly arrived unread');
}
{
  const t = setup();await t.cache.load();t.write(async () => { throw Error(); });await t.cache.mark(command);t.verify(async () => { throw Error(); });await t.cache.verify();check(!!t.cache.snapshot().pending && t.stats().writes === 1, 'failed verification keeps recoverable pending');t.cache.reset();await t.cache.load();check(t.cache.snapshot().pending?.scope === 'all', 're-entry restores per-account command');t.switch('b');await t.cache.load();check(!t.cache.snapshot().pending, 'other account cannot see journal');t.switch('a');await t.cache.load();check(!!t.cache.snapshot().pending, 'returning account restores own journal');
}
{
  const t = setup();await t.cache.load();t.write(async () => { throw Error('ack lost'); });await t.cache.mark(command);t.write(async () => ({ ok: true, unread: 23 }));await t.cache.mark({ scope: 'one', id: id(3) });check(t.stats().queries === 1 && t.stats().writes === 2 && !t.cache.snapshot().pending, 'new tap checks stale pending first, then marks');
}
{
  const t = setup();await t.cache.load();t.write(async () => { throw Error('ack lost'); });await t.cache.mark(command);await t.cache.load(true);await tick();await tick();check(t.stats().queries === 1 && !t.cache.snapshot().pending && t.cache.snapshot().unread === 0, 'reload resolves stale pending');
}
{
  const t = setup();await t.cache.load();t.failClear();await t.cache.mark(command);check(!!t.cache.snapshot().pending && t.stats().writes === 1, 'cleanup failure keeps pending, no duplicate');
}
{
  const t = setup();t.unreadable();await t.cache.load();await t.cache.mark(command);check(t.cache.snapshot().items?.length === 20 && !t.cache.snapshot().ready && t.stats().writes === 0, 'unreadable journal blocks writes but allows reads');
}
{
  const t = setup();t.memory.set('sinker:notification-read:a', { scope: 'all', before: 'broken' });await t.cache.load();await t.cache.mark(command);check(t.stats().writes === 0 && !t.cache.snapshot().ready, 'corrupt journal never overwritten');
}
{
  const t = setup();await t.cache.load();const gate = defer<InboxResult>();t.write(() => gate.promise);const first = t.cache.mark(command);await tick();const second = t.cache.mark(command);gate.resolve({ ok: true, unread: 0 });await Promise.all([first, second]);check(t.stats().writes === 1, 'double click serialized');
}
{
  const t = setup();await t.cache.load();const gate = defer<number>();t.count(() => gate.promise);const counting = t.cache.count();await t.cache.mark(command);gate.resolve(24);await counting;check(t.cache.snapshot().unread === 0, 'late count cannot undo read result');
}
{
  const t = setup();await t.cache.load();const gate = defer<({ ok: true } & InboxPage)>();t.page(() => gate.promise);const refresh = t.cache.load(true);await tick();await t.cache.mark(command);gate.resolve({ ok: true, ...page });await refresh;check(t.cache.snapshot().unread === 0 && t.cache.snapshot().items?.every(n => n.read), 'pre-write page cannot restore unread');
}
{
  const t = setup();await t.cache.load();const gate = defer<InboxResult>();t.write(() => gate.promise);const writing = t.cache.mark(command);await tick();t.switch('b');await t.cache.load();gate.resolve({ ok: true, unread: 0 });await writing;check(t.cache.snapshot().unread === 24, 'old account write response ignored');
}
{
  const t = setup();await t.cache.load();t.page(async () => { throw Error(); });await t.cache.load(true);check(t.cache.snapshot().items?.length === 20 && !!t.cache.snapshot().error, 'refresh failure retains list');await t.cache.more();check(t.cache.snapshot().items?.length === 20 && !!t.cache.snapshot().next && !!t.cache.snapshot().moreError, 'more failure retains list/cursor');
}
{
  const t = setup();t.memory.set('sinker:notification-read:a', command);const old = defer<({ ok: true } & InboxPage)>();let calls = 0;
  t.page(async () => ++calls === 1 ? old.promise : { ok: true, ...page, items: page.items.map(n => ({ ...n, read: true })), unread: 0 });
  const loading = t.cache.load();await tick();await t.cache.verify();await tick();old.resolve({ ok: true, ...page });await loading;await tick();
  check(t.cache.snapshot().items?.every(n => n.read) && t.cache.snapshot().unread === 0, 'verification before initial page triggers fresh read, no empty loop');
}
{
  const t = setup();t.page(async () => ({ ok: true, items: [], unread: 1, before, next: null }));await t.cache.load();
  check(t.cache.snapshot().newer && t.cache.snapshot().unread === 1, 'arrival after empty snapshot offers refresh instead of claiming empty inbox');
}
check(inboxIcon('__proto__') === 'bell' && inboxKind('constructor') === '알림', 'unknown notification kinds always use safe fallback');
console.log(`notification inbox: ${passed} checks passed`);
