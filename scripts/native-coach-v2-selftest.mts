/**
 * COACH-V2-1216 — 앱 쪽 규칙(순수): 저절로 열기 · 화면이 뜬 뒤 알림 · 늦은 답 취소 · 카드 상태 · 끊긴 답 · 영수증 뒤 새로 받기.
 * 화면을 그리지 않는다 — 실제 화면은 시뮬레이터 증거로 따로. 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-v2-selftest.mts
 */
import { readFileSync } from 'node:fs';
import { makeLedger } from './coach-v2-ledger.mts';
const { scenario, check, finish } = makeLedger('native-coach-v2-selftest', 'native-pure');
const T = await import('~/coach/trip-model').catch(() => null);
const S = await import('~/coach/card-state');
const UX = await import('~/coach/i18n-ux');

type Why = string;
const base = { auto: true, sameThread: true, focused: true, active: true, draft: '', navBefore: 4, navNow: 4, tab: false, deepStack: false };
const AUTO: [string, string, Partial<typeof base>, 'open' | 'button', Why][] = [
  ['NAV-201', 'answer arrives with nothing else going on', {}, 'open', 'the athlete asked and nothing changed'],
  ['NAV-202', 'server did not mark the card as an explicit request', { auto: false }, 'button', 'a suggestion waits for a tap'],
  ['NAV-203', 'another thread was opened while waiting', { sameThread: false }, 'button', 'late answer'],
  ['NAV-204', 'another screen is on top', { focused: false }, 'button', 'late answer'],
  ['NAV-205', 'app went to the background', { active: false }, 'button', 'no movement behind the athlete’s back'],
  ['NAV-206', 'a new message is being typed', { draft: '잠깐 ' }, 'button', 'typing is never interrupted'],
  ['NAV-207', 'the athlete opened and closed a screen while waiting', { navNow: 6 }, 'button', 'stale generation'],
  ['NAV-208', 'tab destination over other open screens', { tab: true, deepStack: true }, 'button', 'would drop the screens under the chat'],
  ['NAV-209', 'tab destination with only the home shell below', { tab: true }, 'open', 'nothing is lost'],
];
for (const [id, trigger, o, want, why] of AUTO)
  await scenario({ id, family: 'NAV', fixture: 'view card in the answer', locale: 'ko', trigger, expected: `${want}: ${why}`, writes: 0, forbidden: want === 'button' ? 'automatic navigation' : '' }, () => {
    const got = T?.autoOpen({ ...base, ...o });
    return { ok: got === want, actual: got ?? 'no module' };
  });

await scenario({ id: 'NAV-210', family: 'NAV', fixture: 'trip started', locale: 'ko', trigger: 'destination has not rendered yet', expected: 'not acknowledged; no success text', writes: 0, forbidden: 'ack before render' }, () => {
  const s = T?.beginTrip(T.noTrip, { href: '/pitch/2026-12-15?focusLog=P1', route: 'pitch/[date]', record: 'P1', reply: '어제 불펜은 30구였어.' });
  return { ok: !!s && s.trip?.state === 'going' && T!.peekText(s, 'pitch/[date]', 'P1') === null, actual: s ?? 'no module' };
});
await scenario({ id: 'NAV-211', family: 'NAV', fixture: 'trip to P1', locale: 'ko', trigger: 'the day screen shows P1', expected: 'acknowledged; the answer is shown there', writes: 0 }, () => {
  if (!T) return { ok: false, actual: 'no module' };
  const s = T.settleTrip(T.beginTrip(T.noTrip, { href: 'x', route: 'pitch/[date]', record: 'P1', reply: '어제 불펜은 30구였어.' }), 'pitch/[date]', 'P1', true, 1);
  return { ok: s.trip?.state === 'shown' && T.peekText(s, 'pitch/[date]', 'P1') === '어제 불펜은 30구였어.', actual: s.trip?.state };
});
await scenario({ id: 'NAV-212', family: 'NAV', fixture: 'trip to P1', locale: 'ko', trigger: 'the day screen loaded without P1', expected: 'missing: no success, no substitute record', writes: 0, forbidden: 'wrong record' }, () => {
  if (!T) return { ok: false, actual: 'no module' };
  const s = T.settleTrip(T.beginTrip(T.noTrip, { href: 'x', route: 'pitch/[date]', record: 'P1', reply: '어제 불펜은 30구였어.' }), 'pitch/[date]', 'P1', false, 1);
  return { ok: s.trip?.state === 'missing' && T.peekText(s, 'pitch/[date]', 'P1') !== '어제 불펜은 30구였어.', actual: s.trip?.state };
});
await scenario({ id: 'NAV-213', family: 'NAV', fixture: 'trip to P1', locale: 'ko', trigger: 'a different record or screen reports itself', expected: 'ignored', writes: 0 }, () => {
  if (!T) return { ok: false, actual: 'no module' };
  const s0 = T.beginTrip(T.noTrip, { href: 'x', route: 'pitch/[date]', record: 'P1', reply: 'r' });
  return { ok: T.settleTrip(s0, 'pitch/[date]', 'P2', true, 1) === s0 && T.settleTrip(s0, 'analysis', null, true, 1) === s0, actual: 'compared by identity' };
});
await scenario({ id: 'NAV-214', family: 'NAV', fixture: 'two trips in a row', locale: 'ko', trigger: 'the first screen reports late', expected: 'only the newest trip can be acknowledged', writes: 0 }, () => {
  if (!T) return { ok: false, actual: 'no module' };
  const a = T.beginTrip(T.noTrip, { href: 'a', route: 'pitch/[date]', record: 'P1', reply: 'one' });
  const b = T.beginTrip(a, { href: 'b', route: 'analysis', record: null, reply: 'two' });
  return { ok: T.settleTrip(b, 'pitch/[date]', 'P1', true, 1) === b && T.settleTrip(b, 'analysis', null, true, 2).trip?.state === 'shown', actual: b.trip?.seq };
});
await scenario({ id: 'NAV-215', family: 'NAV', fixture: 'trip shown', locale: 'ko', trigger: 'closing the small coach', expected: 'the current screen stays; the trip ends', writes: 0 }, () => {
  if (!T) return { ok: false, actual: 'no module' };
  const s = T.endTrip(T.beginTrip(T.noTrip, { href: 'a', route: 'analysis', record: null, reply: 'r' }));
  return { ok: s.trip === null && s.seq === 1, actual: s };
});
await scenario({ id: 'PRIV-210', family: 'PRIV', fixture: 'trip shown, then another account logs in', locale: 'ko', trigger: 'owner changes', expected: 'the old answer is dropped', writes: 0, forbidden: 'previous account’s text' }, () => {
  if (!T) return { ok: false, actual: 'no module' };
  const s = T.beginTrip(T.noTrip, { href: 'a', route: 'analysis', record: null, reply: 'secret', owner: 'A' });
  return { ok: T.ownTrip(s, 'B').trip === null && T.ownTrip(s, 'A') === s, actual: 'owner checked' };
});

/* 카드 상태 */
type Card = Parameters<typeof S.initialCardPhase>[0];
const PH: [string, string, object, string][] = [
  ['ERR-201', 'view card', { open: { kind: 'view' } }, 'open'],
  ['ERR-202', 'return card', { open: { kind: 'back' } }, 'open'],
  ['ERR-203', 'superseded edit', { end: 'superseded' }, 'ended'],
  ['ERR-204', 'cancelled edit (saved on the server)', { end: 'cancelled' }, 'cancelled'],
  ['ERR-205', 'expired edit', { end: 'expired' }, 'ended'],
  ['ERR-206', 'applied edit', { done: true, receipt: { op: '1' } }, 'applied'],
];
for (const [id, trigger, card, want] of PH)
  await scenario({ id, family: 'ERR', fixture: 'stored card', locale: 'ko', trigger, expected: `phase ${want}`, writes: 0 }, () => {
    const got = S.initialCardPhase(card as Card) as string;
    return { ok: got === want && (want === 'ended' ? !S.cardActionable(got as never) : true), actual: got };
  });
const AS = (S as unknown as { afterStatus?: (r: unknown) => { phase: string; receipt?: unknown } }).afterStatus;
const ST: [string, string, unknown, string][] = [
  ['ERR-210', 'status says applied after a lost response', { state: 'applied', receipt: { op: '1', line: '32구로 고쳤어.', undo: true, views: [] } }, 'applied'],
  ['ERR-211', 'status says still pending', { state: 'pending' }, 'proposed'],
  ['ERR-212', 'status cannot be reached either', null, 'unknown'],
  ['ERR-213', 'status says replaced', { state: 'superseded' }, 'ended'],
  ['ERR-214', 'status says missing', { state: 'missing' }, 'unavailable'],
];
for (const [id, trigger, r, want] of ST)
  await scenario({ id, family: 'ERR', fixture: 'confirmation sent, no answer', locale: 'ko', trigger, expected: `phase ${want}`, writes: 0, forbidden: want === 'unknown' ? 'success or failure claim' : '' }, () => {
    const got = AS?.(r);
    return { ok: got?.phase === want, actual: got ?? 'no function' };
  });
const months = T?.monthsToRefresh;
await scenario({ id: 'UI-201', family: 'UI', fixture: 'receipt for a pitch record', locale: 'ko', trigger: 'saved', expected: 'that month is read again', writes: 0 }, () => ({ ok: JSON.stringify(months?.(['pitch:2026-12-15', 'pitch:2026-12-15', 'x'])) === '["2026-12"]', actual: months?.(['pitch:2026-12-15']) ?? 'no function' }));

/* 글 — 세 언어에 같은 열쇠 · 한국어는 합니다체 */
const keys = ['cardReplaced', 'cardUnknown', 'cardCheck', 'cardUndoHint', 'peekReturn', 'peekClose', 'peekMissing', 'evidenceLabel', 'localAnswer'] as const;
for (const l of ['ko', 'en', 'ja'] as const) {
  const u = UX.uxCopy(l) as unknown as Record<string, unknown>;
  check(keys.every((k) => typeof u[k] === 'string' && (u[k] as string).length > 1), `${l}: new card and peek copy present: ${keys.filter((k) => typeof u[k] !== 'string').join(', ')}`);
  if (l !== 'ko') check(keys.every((k) => !/[가-힣]/.test(String(u[k]))), `${l}: no Korean left`);
}
/* 이어진 곳 — 원본에서 확인(화면은 시뮬레이터로 따로) */
const src = (p: string) => readFileSync(p, 'utf8');
const chat = src('native/src/app/coach-chat.tsx');
check(
  /caps:\s*\(intake \|\| followGreeting\)\s*&&\s*!paused\s*&&\s*k\s*===\s*shown\?\.key\s*&&\s*!sent\s*\?\s*\[\.\.\.COACH_CAPS,\s*['"]first-session['"]\]\s*:\s*COACH_CAPS\b/.test(chat),
  'both chat paths retain card capabilities and only active, unattached intake adds first-session'
);
check(/coach-chat\.coachCardStatus/.test(chat), 'chat asks the status after a lost confirmation');
check(/coach-chat\.cancelCoachCard/.test(readFileSync('native/src/coach/withdraw-store.ts', 'utf8')) && /withdrawCards\(\[\{ m: messageId, c: card\.id \}\]\)/.test(chat), 'cancel is saved on the server');
check(/screenLayout=/.test(src('native/src/app/_layout.tsx')), 'the small coach is attached to every stack screen in one place');
check(/focusLog/.test(src('native/src/app/pitch/[date].tsx')), 'the day screen understands focusLog');
finish('client rules only — screens are checked separately on the simulator');
