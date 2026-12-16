/**
 * COACH-V2-5000-R2 P0 — 바꾸기 카드의 확인. 실제 서버 동작 · 격리 DB · 가짜 제공자. 확인은 서버가 묶은 표(계정 · 카드 · 기록의 판 · 앞뒤 값 · 동의 · 로그인
 * 세대 · 시간)와 앱이 실제로 보인 앞뒤 값이 모두 맞을 때 한 번만 쓴다. 옛 앱(인자 둘)은 앞뒤 값을 그리지 못하므로 아무것도 바꾸지 못한다.
 */
import * as H from './coach-v2-harness.mts';
import { makeLedger } from './coach-v2-ledger.mts';
const { A, barrier, cardsOf, closeDb, countOf, day, idOf, inLang, provider, raw, realPg, say, seedA, seedAthlete, sendTo, tool, asUser, log, mainOf } = H;
const { scenario, check, finish } = makeLedger('coach-v2-confirm-db-selftest', 'server-stub-model');
type Card = { id: string; title: string; lines: string[]; changes?: { label: string; from: string; to: string }[]; confirmToken?: string; end?: string; done?: boolean };
type Out = { ok?: true; code?: string; error?: string; receipt?: { op: string; undo: boolean } };
const applyRaw = (m: string, c: string, third?: unknown, lang = 'ko') =>
  inLang(lang, () => (A.applyCoachCard as (...x: unknown[]) => Promise<Out>)(...(third === undefined ? [m, c] : [m, c, third])));
const seen = (c: Card, over: object = {}) => ({ v: 1, token: c.confirmToken, changes: c.changes ?? [], ...over });
async function preview(said = '어제 불펜을 32구로 수정해줘', args: object = { count: 32 }, o: { lang?: string } = {}) {
  const u = await seedA();
  provider.reset();
  provider.queue(tool('edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count: null, newType: null, effort: null, ...args }), say(o.lang === 'en' ? 'Check the card.' : o.lang === 'ja' ? 'カードを確認して。' : '수정 카드를 확인해.'));
  const r = await sendTo(u.main, said, o);
  const card = cardsOf(r)[0] as unknown as Card;
  if (!card) throw new Error(`no card: ${JSON.stringify(r).slice(0, 200)}`);
  return { u, m: idOf(r), card };
}
const actRaw = async (m: string) => (await raw.coachMessage.findUnique({ where: { id: m }, select: { act: true } }))!.act as { cards: Record<string, unknown>[] };
const patchCard = async (m: string, f: (c: Record<string, unknown>) => void) => {
  const act = await actRaw(m);
  f(act.cards[0]);
  await raw.coachMessage.update({ where: { id: m }, data: { act: act as never } });
};

/* ── 옛 앱 ── */
for (const [i, lang, said, word] of [[1, 'ko', '어제 불펜을 32구로 수정해줘', /업데이트/], [2, 'en', 'Change yesterday’s bullpen to 32 pitches', /update/i], [3, 'ja', '昨日のブルペンを32球に直して', /アップデート/]] as const)
  await scenario({ id: `ERR-60${i}`, family: 'ERR', fixture: 'an older app that cannot draw before and after', locale: lang, trigger: 'confirm with two arguments', expected: 'nothing is written; asks to update', writes: 0, forbidden: 'a write the athlete could not see' }, async () => {
    const { u, m, card } = await preview(said, { count: 32 }, { lang });
    const r = await applyRaw(m, card.id, undefined, lang);
    return { ok: (await countOf(u.p1.id)) === 30 && r.ok !== true && r.code === 'unavailable' && word.test(r.error ?? ''), actual: { count: await countOf(u.p1.id), r } };
  });
await scenario({ id: 'ERR-604', family: 'ERR', fixture: 'older app, change of type', locale: 'ko', trigger: 'two-argument confirm', expected: 'type unchanged', writes: 0 }, async () => {
  const { u, m, card } = await preview('어제 불펜 종류를 라이브로 바꿔줘', { newType: '라이브' });
  const r = await applyRaw(m, card.id);
  const row = await raw.pitchLog.findUnique({ where: { id: u.p1.id } });
  return { ok: row?.sessionType === '불펜' && r.code === 'unavailable', actual: { type: row?.sessionType, r } };
});
await scenario({ id: 'ERR-605', family: 'ERR', fixture: 'older app, undo card', locale: 'ko', trigger: 'two-argument confirm of an undo', expected: 'the saved 32 stays', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await applyRaw(m, card.id, seen(card));
  provider.reset();
  provider.queue(tool('undo_change', {}), say('되돌리기 카드를 확인해.'));
  const r = await sendTo(u.main, '방금 거 되돌려줘');
  const x = await applyRaw(idOf(r), cardsOf(r)[0].id);
  return { ok: (await countOf(u.p1.id)) === 32 && x.code === 'unavailable', actual: { count: await countOf(u.p1.id), x } };
});
await scenario({ id: 'ERR-606', family: 'ERR', fixture: 'older app', locale: 'ko', trigger: 'reads the chat and keeps talking after a refused edit', expected: 'the thread loads and a new message is answered', writes: 0, forbidden: 'locking an older app out of reading or chat' }, async () => {
  const { u, m, card } = await preview();
  await applyRaw(m, card.id);
  const t = await inLang('ko', () => A.loadCoachThread(u.main));
  provider.reset();
  provider.queue(say('안녕, 오늘도 잘 해보자.'));
  const r = await sendTo(u.main, '안녕', { caps: null });
  return { ok: JSON.stringify(t).includes(card.id) && H.replyOf(r) === '안녕, 오늘도 잘 해보자.', actual: H.replyOf(r) };
});
await scenario({ id: 'ERR-607', family: 'ERR', fixture: 'older app, an operation it has always shown in full', locale: 'ko', trigger: 'two-argument confirm of a calendar add', expected: 'still works', writes: 1, forbidden: 'breaking an existing compatible operation' }, async () => {
  const u = await seedA();
  provider.reset();
  provider.queue(tool('calendar', { kind: 'add', date: day(-3), eventKind: '경기', title: '연습경기', time: '14:00', newDate: null }), say('일정 카드예요. 눌러야 들어가요.'));
  const r = await sendTo(u.main, '사흘 뒤 2시 연습경기 넣어줘');
  const x = await applyRaw(idOf(r), cardsOf(r)[0].id);
  return { ok: x.ok === true && (await raw.calendarEvent.count({ where: { userId: u.id } })) === 1, actual: x };
});

/* ── 새 앱 ── */
await scenario({ id: 'REC-601', family: 'REC', fixture: 'current app', locale: 'ko', trigger: 'confirm with the bound token and the changes it drew', expected: '32 saved once with a receipt', writes: 1 }, async () => {
  const { u, m, card } = await preview();
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.ok === true && !!r.receipt?.op && (await countOf(u.p1.id)) === 32, actual: { r, token: typeof card.confirmToken } };
});
await scenario({ id: 'REC-602', family: 'REC', fixture: 'the same confirmation sent twice', locale: 'ko', trigger: 'replay', expected: 'same receipt, one write', writes: 1, forbidden: 'a second write' }, async () => {
  const { u, m, card } = await preview();
  const a = await applyRaw(m, card.id, seen(card));
  await raw.pitchLog.update({ where: { id: u.p1.id }, data: { pitchCount: 41 } });
  const b = await applyRaw(m, card.id, seen(card));
  return { ok: !!a.receipt && a.receipt.op === b.receipt?.op && (await countOf(u.p1.id)) === 41, actual: [a.receipt?.op === b.receipt?.op, await countOf(u.p1.id)] };
});
const bad = (id: string, what: string, make: (c: Card) => unknown) =>
  scenario({ id, family: 'PRIV', fixture: 'current app, altered confirmation', locale: 'ko', trigger: what, expected: 'refused, 30 stays', writes: 0, forbidden: 'writing on a confirmation that does not match' }, async () => {
    const { u, m, card } = await preview();
    const r = await applyRaw(m, card.id, make(card));
    return { ok: r.ok !== true && (await countOf(u.p1.id)) === 30, actual: r };
  });
await bad('PRIV-601', 'token changed by one character', (c) => seen(c, { token: `${c.confirmToken?.slice(0, -1)}${c.confirmToken?.endsWith('A') ? 'B' : 'A'}` }));
await bad('PRIV-602', 'token missing', (c) => seen(c, { token: undefined }));
await bad('PRIV-603', 'shown value differs from the card (33)', (c) => seen(c, { changes: (c.changes ?? []).map((x) => ({ ...x, to: '33구' })) }));
await bad('PRIV-604', 'the app drew no changes', (c) => seen(c, { changes: [] }));
await bad('PRIV-605', 'unknown confirmation version', (c) => seen(c, { v: 9 }));
await bad('PRIV-606', 'a plain true', () => true);
await bad('PRIV-607', 'one change drawn twice', (c) => seen(c, { changes: [...(c.changes ?? []), ...(c.changes ?? [])] }));
await scenario({ id: 'PRIV-610', family: 'PRIV', fixture: 'token of card one used on card two of the same account', locale: 'ko', trigger: 'confirm card two', expected: 'refused', writes: 0 }, async () => {
  const one = await preview();
  provider.reset();
  provider.queue(tool('edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count: 35, newType: null, effort: null }), say('수정 카드를 확인해.'));
  const r2 = await sendTo(one.u.main, '어제 불펜을 35구로 수정해줘');
  const two = cardsOf(r2)[0] as unknown as Card;
  const r = await applyRaw(idOf(r2), two.id, seen(two, { token: one.card.confirmToken }));
  return { ok: r.ok !== true && (await countOf(one.u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'PRIV-611', family: 'PRIV', fixture: 'account B holds A’s message id, card id and token', role: 'another athlete', locale: 'ko', trigger: 'confirm', expected: 'refused without saying it exists', writes: 0 }, async () => {
  const a = await preview();
  const b = await seedAthlete();
  const r = await applyRaw(a.m, a.card.id, seen(a.card));
  await asUser(b);
  return { ok: r.ok !== true && r.code === 'unavailable' && !JSON.stringify(r).includes('불펜') && (await countOf(a.u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'PRIV-612', family: 'PRIV', fixture: 'the stored card was altered to 99 after the preview', locale: 'ko', trigger: 'confirm what was shown (32)', expected: 'refused', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await patchCard(m, (c) => void ((c.args as { patch: { pitchCount?: number } }).patch = { pitchCount: 99 }));
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.ok !== true && (await countOf(u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'PRIV-613', family: 'PRIV', fixture: 'AI consent revoked and given again while the card row survived', locale: 'ko', trigger: 'confirm the older card', expected: 'refused; consent given later does not cover it', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await raw.analysisConsent.updateMany({ where: { userId: u.id, purpose: 'coachAi' }, data: { revokedAt: new Date() } });
  const off = await applyRaw(m, card.id, seen(card));
  const was = await raw.analysisConsent.findFirst({ where: { userId: u.id, purpose: 'coachAi' } });
  await raw.analysisConsent.create({ data: { userId: u.id, purpose: 'coachAi', version: was!.version, source: 'test' } });
  const on = await applyRaw(m, card.id, seen(card));
  return { ok: off.code === 'consent' && on.ok !== true && (await countOf(u.p1.id)) === 30, actual: { off: off.code, on } };
});
await scenario({ id: 'PRIV-614', family: 'PRIV', fixture: 'password changed after the preview', locale: 'ko', trigger: 'confirm the older card from the new login', expected: 'refused', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await raw.user.update({ where: { id: u.id }, data: { password: 'changed' } });
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.ok !== true && (await countOf(u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'PRIV-615', family: 'PRIV', fixture: 'what the app and the model receive', locale: 'ko', trigger: 'open the chat again', expected: 'a token but no server key, record id or revision', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  const act = (await actRaw(m)).cards[0] as { bind?: { nonce?: string } };
  const t = JSON.stringify(await inLang('ko', () => A.loadCoachThread(u.main)));
  return { ok: !!act.bind?.nonce && !t.includes(act.bind.nonce) && !t.includes(u.p1.id) && t.includes(String(card.confirmToken)) && !H.sentToModel().includes(String(card.confirmToken)), actual: { nonce: !!act.bind?.nonce, same: t.includes(String(card.confirmToken)) } };
});
await scenario({ id: 'REC-610', family: 'REC', fixture: 'the record was edited by hand after the preview', locale: 'ko', trigger: 'confirm', expected: 'refused; the hand edit stays', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await raw.pitchLog.update({ where: { id: u.p1.id }, data: { pitchCount: 34 } });
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.code === 'stale' && (await countOf(u.p1.id)) === 34, actual: r };
});
await scenario({ id: 'REC-611', family: 'REC', fixture: 'the preview is older than its limit', locale: 'ko', trigger: 'confirm', expected: 'refused as expired', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await patchCard(m, (c) => void (c.expiresAt = new Date(Date.now() - 1000).toISOString()));
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.code === 'stale' && (await countOf(u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'REC-612', family: 'REC', fixture: 'expiry pushed later in the stored card', locale: 'ko', trigger: 'confirm', expected: 'refused; the token covers the time', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await patchCard(m, (c) => void (c.expiresAt = new Date(Date.now() + 86_400_000).toISOString()));
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.ok !== true && (await countOf(u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'REC-613', family: 'REC', fixture: 'edited by hand between the check and the write', locale: 'ko', trigger: 'confirm', expected: 'refused; 34 stays', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  barrier.beforeTx = async () => void (await raw.pitchLog.update({ where: { id: u.p1.id }, data: { pitchCount: 34 } }));
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.ok !== true && (await countOf(u.p1.id)) === 34, actual: r };
});
await scenario({ id: 'REC-614', family: 'REC', fixture: 'two devices of one account', locale: 'ko', trigger: 'both confirm at once', expected: 'one write, one receipt shared by both', writes: 1, forbidden: 'a double write' }, async () => {
  const { u, m, card } = await preview();
  const rs = await Promise.all(Array.from({ length: realPg ? 5 : 2 }, () => applyRaw(m, card.id, seen(card))));
  const ops = new Set(rs.map((r) => r.receipt?.op));
  return { ok: rs.every((r) => r.ok) && ops.size === 1 && !ops.has(undefined) && (await countOf(u.p1.id)) === 32, actual: [...ops].length };
});
await scenario({ id: 'REC-615', family: 'REC', fixture: 'one device withdraws while the other confirms', locale: 'ko', trigger: 'cancel first, then confirm', expected: 'refused', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  await inLang('ko', () => A.cancelCoachCard(m, card.id));
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.code === 'stale' && (await countOf(u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'REC-616', family: 'REC', fixture: 'withdrawn while the confirmation is on its way', locale: 'ko', trigger: 'cancel lands just before the write', expected: 'refused', writes: 0 }, async () => {
  const { u, m, card } = await preview();
  barrier.beforeTx = async () => void (await inLang('ko', () => A.cancelCoachCard(m, card.id)));
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: r.ok !== true && (await countOf(u.p1.id)) === 30, actual: r };
});
await scenario({ id: 'REC-617', family: 'REC', fixture: 'a saved card', locale: 'ko', trigger: 'withdraw after it was saved', expected: 'says it is saved; stays 32', writes: 1, forbidden: 'showing a saved change as cancelled' }, async () => {
  const { u, m, card } = await preview();
  await applyRaw(m, card.id, seen(card));
  const c = (await inLang('ko', () => A.cancelCoachCard(m, card.id))) as Out;
  const s = await inLang('ko', () => A.coachCardStatus(m, card.id));
  return { ok: !!c.error && s.state === 'applied' && (await countOf(u.p1.id)) === 32, actual: { c, s: s.state } };
});
await scenario({ id: 'REC-618', family: 'REC', fixture: 'a replaced card', locale: 'ko', trigger: 'withdraw the older card', expected: 'it keeps the reason "replaced"', writes: 0 }, async () => {
  const { m, card } = await preview();
  await patchCard(m, (c) => void (c.end = 'superseded'));
  await inLang('ko', () => A.cancelCoachCard(m, card.id));
  const s = await inLang('ko', () => A.coachCardStatus(m, card.id));
  return { ok: s.state === 'superseded', actual: s.state };
});
await scenario({ id: 'REC-619', family: 'REC', fixture: 'the answer to the confirmation was lost', locale: 'ko', trigger: 'ask for the state, then undo', expected: 'applied with its receipt; undo restores 30', writes: 2 }, async () => {
  const { u, m, card } = await preview();
  await applyRaw(m, card.id, seen(card));
  const s = (await inLang('ko', () => A.coachCardStatus(m, card.id))) as { state: string; receipt?: { undo: boolean } };
  provider.reset();
  provider.queue(tool('undo_change', {}), say('되돌리기 카드를 확인해.'));
  const r = await sendTo(u.main, '방금 거 되돌려줘');
  const back = cardsOf(r)[0] as unknown as Card;
  await applyRaw(idOf(r), back.id, seen(back));
  return { ok: s.state === 'applied' && s.receipt?.undo === true && (await countOf(u.p1.id)) === 30, actual: { s: s.state, n: await countOf(u.p1.id) } };
});
await scenario({ id: 'REC-620', family: 'REC', fixture: 'the chat is opened on a second device', locale: 'ko', trigger: 'confirm there', expected: 'the same token works once', writes: 1 }, async () => {
  const { u, m, card } = await preview();
  const t = (await inLang('ko', () => A.loadCoachThread(u.main))) as { thread?: unknown };
  const all = JSON.stringify(t);
  const tokenThere = all.includes(String(card.confirmToken));
  const r = await applyRaw(m, card.id, seen(card));
  return { ok: tokenThere && r.ok === true && (await countOf(u.p1.id)) === 32, actual: { tokenThere, r } };
});
await scenario({ id: 'REC-621', family: 'REC', fixture: 'changing an event on the current app with an altered token', locale: 'ko', trigger: 'confirm', expected: 'refused although older apps may still confirm this kind', writes: 0 }, async () => {
  const u = await seedA();
  provider.reset();
  provider.queue(tool('calendar', { kind: 'add', date: day(-3), eventKind: '경기', title: '연습경기', time: '14:00', newDate: null }), say('일정 카드예요. 눌러야 들어가요.'));
  const r = await sendTo(u.main, '사흘 뒤 2시 연습경기 넣어줘');
  const c = cardsOf(r)[0] as unknown as Card;
  const x = await applyRaw(idOf(r), c.id, seen(c, { token: 'x'.repeat(43) }));
  return { ok: !!c.confirmToken && x.ok !== true && (await raw.calendarEvent.count({ where: { userId: u.id } })) === 0, actual: x };
});
check(typeof log === 'function' && typeof mainOf === 'function', 'harness');
await closeDb();
finish(`${realPg ? 'isolated PostgreSQL' : 'isolated PGlite'} + mock provider — not model verification`);
