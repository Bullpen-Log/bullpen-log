/**
 * COACH-V2-5000-R2 P0 — 앱 쪽 확인과 철회(순수 규칙). 화면은 시뮬레이터에서 따로 본다.
 */
import { makeLedger } from './coach-v2-ledger.mts';
import { confirmOf } from '@/lib/coach/card';
const CS = await import('~/coach/card-state');
const W = await import('~/coach/withdraw-model');
const { uxCopy } = await import('~/coach/i18n-ux');
const { scenario, finish } = makeLedger('native-coach-v2-confirm-selftest', 'native-pure');
const change = { label: '투구 수', from: '30구', to: '32구' };
const edit = (id: string, o: object = {}) => ({ id, changes: [change], ...o });
const msgs = [
  { id: 'm1', role: 'coach', cards: [edit('c0')] },
  { id: 'u1', role: 'user', cards: [] },
  { id: 'm2', role: 'coach', cards: [{ id: 'c0', changes: undefined }, { id: 'c1', open: { kind: 'view' } }] },
];
const keys = (l: readonly { m: string; c: string }[]) => l.map((x) => `${x.m}/${x.c}`).join(' ');

await scenario({ id: 'UI-601', family: 'UI', fixture: 'an edit card from the current server', locale: 'ko', trigger: 'tap apply', expected: 'sends the token and the exact values drawn' }, () => {
  const r = confirmOf({ confirmToken: 't', changes: [{ ...change, extra: 1 } as never] });
  return { ok: JSON.stringify(r) === JSON.stringify({ v: 1, token: 't', changes: [change] }), actual: r };
});
await scenario({ id: 'UI-602', family: 'UI', fixture: 'a card from an older server without a token', locale: 'ko', trigger: 'tap apply', expected: 'sends what older servers accept' }, () => confirmOf({ changes: undefined }) === undefined);
for (const [i, l, parts] of [[3, 'ko', ['투구 수', '30구', '32구']], [4, 'en', ['투구 수', '30구', '32구']], [5, 'ja', ['투구 수', '30구', '32구']]] as const)
  await scenario({ id: `LOC-60${i}`, family: 'LOC', fixture: 'VoiceOver on a change row', locale: l, trigger: 'focus the row', expected: 'reads a sentence with both values and no arrow', forbidden: 'reading an arrow symbol' }, () => {
    const s = uxCopy(l).changeA11y(change);
    return { ok: parts.every((p) => s.includes(p)) && !/[→>]/.test(s) && s.indexOf('30구') < s.lastIndexOf('32구'), actual: s };
  });
await scenario({ id: 'UI-606', family: 'UI', fixture: 'VoiceOver on the apply button', locale: 'ko', trigger: 'focus it', expected: 'the label carries what will change' }, () => {
  const s = uxCopy('ko').applyA11y('수정하기', uxCopy('ko').changeA11y(change));
  return { ok: s.includes('수정하기') && s.includes('30구') && s.includes('32구'), actual: s };
});

/* ── 말로 거두기 ── */
await scenario({ id: 'UI-610', family: 'UI', fixture: 'an edit card and a workout card are waiting', locale: 'ko', trigger: '하지 마 (before any reply)', expected: 'both close at once; the open button stays' }, () => {
  const t = W.withdrawTargets(msgs, '하지 마');
  return { ok: keys(t) === 'm1/c0 m2/c0', actual: keys(t) };
});
await scenario({ id: 'UI-611', family: 'UI', fixture: 'same', locale: 'ko', trigger: '아니 35구로', expected: 'only the edit card closes' }, () => ({ ok: keys(W.withdrawTargets(msgs, '아니 35구로')) === 'm1/c0', actual: keys(W.withdrawTargets(msgs, '아니 35구로')) }));
await scenario({ id: 'UI-612', family: 'UI', fixture: 'same', locale: 'ko', trigger: '어제 몇 구였지?', expected: 'nothing closes' }, () => W.withdrawTargets(msgs, '어제 몇 구였지?').length === 0);
await scenario({ id: 'UI-613', family: 'UI', fixture: 'a saved card and an ended card', locale: 'ko', trigger: '하지 마', expected: 'neither is touched' }, () => W.withdrawTargets([{ id: 'a', role: 'coach', cards: [edit('c0', { done: true }), edit('c1', { end: 'expired' })] }], '하지 마').length === 0);

type Call = (m: string, c: string) => Promise<unknown>;
const run = async (list: { m: string; c: string; at: number }[], call: Call) => W.reconcile(list, call);
const at = Date.now();
await scenario({ id: 'ERR-620', family: 'ERR', fixture: 'the withdrawal never reached the server', locale: 'ko', trigger: 'still offline', expected: 'stays closed and is kept for later', forbidden: 'a live button after the athlete said no' }, async () => {
  const r = await run([{ m: 'm1', c: 'c0', at }], async () => null);
  return { ok: r.left.length === 1 && r.settled.length === 0 && CS.shownPhase('proposed', null, true) === 'withdrawing' && !CS.cardActionable('withdrawing'), actual: r };
});
await scenario({ id: 'ERR-621', family: 'ERR', fixture: 'the withdrawal reached the server but the answer was lost', locale: 'ko', trigger: 'reconnect', expected: 'asks again; ends cancelled' }, async () => {
  const r = await run([{ m: 'm1', c: 'c0', at }], async () => ({ ok: true }));
  return { ok: r.left.length === 0 && r.settled[0]?.state === 'cancelled', actual: r };
});
await scenario({ id: 'ERR-622', family: 'ERR', fixture: 'another device had already saved it', locale: 'ko', trigger: 'reconnect', expected: 'shown as saved, not as cancelled', forbidden: 'hiding a saved change' }, async () => {
  const r = await run([{ m: 'm1', c: 'c0', at }], async () => ({ error: 'x', code: 'applied' }));
  return { ok: r.left.length === 0 && r.settled[0]?.state === 'applied', actual: r };
});
await scenario({ id: 'ERR-623', family: 'ERR', fixture: 'the chat was deleted meanwhile', locale: 'ko', trigger: 'reconnect', expected: 'nothing left to do' }, async () => {
  const r = await run([{ m: 'm1', c: 'c0', at }], async () => ({ error: 'x', code: 'missing' }));
  return { ok: r.left.length === 0 && r.settled[0]?.state === 'missing', actual: r };
});
await scenario({ id: 'ERR-624', family: 'ERR', fixture: 'an older server answers without a reason code', locale: 'ko', trigger: 'reconnect', expected: 'kept closed, asked again later' }, async () => (await run([{ m: 'm1', c: 'c0', at }], async () => ({ error: 'x' }))).left.length === 1);
await scenario({ id: 'ERR-625', family: 'ERR', fixture: 'three withdrawn cards, the connection drops after the first', locale: 'ko', trigger: 'reconnect', expected: 'the first settles, two remain' }, async () => {
  let n = 0;
  const r = await run(['a', 'b', 'c'].map((m) => ({ m, c: 'c0', at })), async () => (++n === 1 ? { ok: true } : null));
  return { ok: r.left.length === 2 && r.settled.length === 1 && n === 2, actual: { left: keys(r.left), calls: n } };
});
await scenario({ id: 'ERR-626', family: 'ERR', fixture: 'the app was closed and opened again', locale: 'ko', trigger: 'read what was kept on the phone', expected: 'the same cards stay closed; broken or old rows are dropped' }, () => {
  const l = W.readWithdrawn([{ m: 'm1', c: 'c0', at }, { m: 1 }, null, { m: 'old', c: 'c0', at: at - 3 * 86_400_000 }], at);
  return { ok: keys(l) === 'm1/c0', actual: keys(l) };
});
await scenario({ id: 'PRIV-620', family: 'PRIV', fixture: 'what the phone keeps', locale: 'ko', trigger: 'mark two cards twice', expected: 'ids and time only, once each' }, () => {
  const l = W.markWithdrawn(W.markWithdrawn([], W.withdrawTargets(msgs, '하지 마'), at), W.withdrawTargets(msgs, '하지 마'), at);
  return { ok: l.length === 2 && l.every((x) => Object.keys(x).sort().join() === 'at,c,m'), actual: l };
});
await scenario({ id: 'UI-620', family: 'UI', fixture: 'saved on this screen, then withdrawn by words', locale: 'ko', trigger: 'draw the card', expected: 'saved' }, () => CS.shownPhase('proposed', 'applied', true) === 'applied' && CS.shownPhase('applied', null, true) === 'applied');
await scenario({ id: 'UI-621', family: 'UI', fixture: 'the server says replaced while the phone still holds the withdrawal', locale: 'ko', trigger: 'draw the card', expected: 'replaced' }, () => CS.shownPhase('ended', null, true) === 'ended');
await scenario({ id: 'UI-622', family: 'UI', fixture: 'withdrawing', locale: 'ko', trigger: 'draw the card in three languages', expected: 'says it will not be saved and is still being confirmed' }, () => {
  const s = (['ko', 'en', 'ja'] as const).map((l) => uxCopy(l).cardWithdrawing);
  return { ok: new Set(s).size === 3 && s.every(Boolean), actual: s.join(' / ') };
});
finish('client rules only — screens are checked separately on the simulator');
