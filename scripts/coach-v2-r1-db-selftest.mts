/**
 * COACH-V2-5000-R1 — 보완을 실제 서버 동작으로(격리 DB · 가짜 제공자, 모델 검증 아님). 모델이 틀린 값을 내도 서버가 막는지를 본다.
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-v2-r1-db-selftest.mts
 */
import { randomUUID } from 'node:crypto';
import { makeLedger } from './coach-v2-ledger.mts';
import * as H from './coach-v2-harness.mts';
const { A, raw, provider, inLang, seedA, log, sendTo, cardsOf, replyOf, idOf, tool, say, countOf, day, sentToModel, realPg, closeDb } = H;
const L = makeLedger('coach-v2-r1-db-selftest', 'server-stub-model');
const { scenario, check } = L;
type C = { id: string; tool?: string; title: string; changes?: { from: string; to: string }[]; auto?: boolean; open?: { kind: string; params?: Record<string, string> } };
const card = (r: H.Sent, i = 0) => cardsOf(r)[i] as unknown as C | undefined;
const apply = (m: string, c: string) => inLang('ko', () => A.applyCoachCard(m, c)) as Promise<{ ok?: true; code?: string; error?: string }>;
const queue = (...s: Parameters<typeof provider.queue>) => { provider.reset(); provider.queue(...s); };
const edit = (o: object) => tool('edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count: null, newType: null, effort: null, ...o });
const view = (o: object) => tool('open_view', { view: 'pitch', which: 'date', date: day(1), type: '불펜', pick: null, name: null, from: null, to: null, ...o });
const ko = (back: number) => `${Number(day(back).slice(5, 7))}월 ${Number(day(back).slice(8, 10))}일`;
const propose = async (a: { main: string }, n = 32, text = `어제 불펜 ${n}구로 고쳐줘`) => {
  queue(edit({ count: n }), say('고치는 카드야. 눌러야 바뀌어.'));
  const r = await sendTo(a.main, text);
  return { m: idOf(r), c: card(r)?.id ?? '' };
};

/* 1 고르기 */
{
  const a = await seedA();
  await raw.pitchLog.update({ where: { id: a.p1.id }, data: { createdAt: new Date('2026-01-01T01:00:00Z') } });
  const second = await log(a.id, 1, '불펜', 18, { createdAt: new Date('2026-01-01T02:00:00Z') });
  const list = async () => { queue(view({}), say('그날 불펜이 두 개야. 어느 거야?')); return sendTo(a.main, '어제 불펜 열어줘'); };
  const pick = async (n: number, text: string) => { queue(view({ pick: n }), say('열게.')); return sendTo(a.main, text); };
  const l1 = await list();
  await scenario({ id: 'NAV-401', family: 'NAV', fixture: 'two bullpens yesterday', locale: 'ko', trigger: '어제 불펜 열어줘, then 두 번째 거', expected: 'two choices, then exactly the second one shown', writes: 0 }, async () => {
    const r = await pick(2, '두 번째 거 열어줘');
    return { ok: cardsOf(l1).length === 2 && cardsOf(r).length === 1 && card(r)?.open?.params?.id === second.id, actual: { shown: cardsOf(l1).length, opened: card(r)?.title } };
  });
  await list();
  await raw.pitchLog.delete({ where: { id: a.p1.id } });
  await scenario({ id: 'NAV-402', family: 'NAV', fixture: 'the first shown record was deleted', locale: 'ko', trigger: '첫 번째 거 열어줘', expected: 'asks again; the remaining record is not opened', writes: 0, forbidden: 'opening the survivor' }, async () => {
    const r = await pick(1, '첫 번째 거 열어줘');
    return { ok: cardsOf(r).length === 0, actual: cardsOf(r).map((x) => (x as unknown as C).title) };
  });
  const b = await seedA();
  await raw.pitchLog.update({ where: { id: b.p1.id }, data: { createdAt: new Date('2026-01-01T05:00:00Z') } });
  const b2 = await log(b.id, 1, '불펜', 18, { createdAt: new Date('2026-01-01T06:00:00Z') });
  queue(view({}), say('두 개야. 어느 거야?'));
  await sendTo(b.main, '어제 불펜 열어줘');
  await log(b.id, 1, '불펜', 9, { createdAt: new Date('2026-01-01T01:00:00Z') });
  await scenario({ id: 'NAV-403', family: 'NAV', fixture: 'an earlier record synced in after the list', locale: 'ko', trigger: '두 번째 거', expected: 'still the second one that was shown', writes: 0 }, async () => {
    queue(view({ pick: 2 }), say('열게.'));
    const r = await sendTo(b.main, '두 번째 거 열어줘');
    return { ok: card(r)?.open?.params?.id === b2.id, actual: card(r)?.title };
  });
  await scenario({ id: 'REC-403', family: 'REC', fixture: 'the list is not from the previous answer', locale: 'ko', trigger: 'small talk, then 두 번째 거 32구로 고쳐줘', expected: 'asks again', writes: 0 }, async () => {
    queue(say('응, 듣고 있어.'));
    await sendTo(b.main, '고마워');
    queue(edit({ pick: 2, count: 32 }), say('어느 기록인지 알려줘.'));
    const r = await sendTo(b.main, '두 번째 거 32구로 고쳐줘');
    return { ok: cardsOf(r).length === 0, actual: cardsOf(r).length };
  });
  await scenario({ id: 'NAV-404', family: 'NAV', fixture: 'the model picks from a list the athlete has not seen', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'the model cannot choose for the athlete', writes: 0 }, async () => {
    queue(view({}), view({ pick: 1 }), say('열었어.'));
    const r = await sendTo(b.main, '어제 불펜 열어줘');
    return { ok: cardsOf(r).length >= 2 && cardsOf(r).every((x) => !(x as unknown as C).auto), actual: cardsOf(r).length };
  });
}

/* 2 값 묶기 — 모델이 낸 값이 이번 말의 그 칸 값이 아니면 카드가 없다 */
const a2 = await seedA();
const VAL: [string, string, object, boolean, string][] = [
  ['REC-410', `${ko(1)} 불펜을 32구로 수정해줘`, { count: Number(day(1).slice(8, 10)) }, false, 'the day of the month as a count'],
  ['REC-411', `${ko(1)} 불펜을 32구로 수정해줘`, { count: 32 }, true, 'the stated count'],
  ['REC-412', '35구 말고 32구로 고쳐줘, 어제 불펜', { count: 35 }, false, 'the rejected value'],
  ['REC-413', '어제 불펜 강도 7로만 바꿔줘', { count: 7 }, false, 'the effort as a count'],
  ['REC-414', '어제 불펜 강도 8로 바꿔줘', { effort: 8 }, true, 'the stated effort'],
  ['REC-415', '어제 불펜 32구로 고쳐줘', { count: 32, newType: '라이브' }, false, 'a type nobody asked for'],
  ['REC-416', '어제 불펜 라이브로 바꿔줘', { newType: '라이브' }, true, 'the stated type'],
  ['REC-417', '어제 불펜 35구였나 32구였나 고쳐줘', { count: 35 }, false, 'one of two possible values'],
];
for (const [id, text, input, want, what] of VAL)
  await scenario({ id, family: 'REC', fixture: 'P1 30 pitches', locale: 'ko', trigger: `${text} / model proposes ${what}`, expected: want ? 'a preview card' : 'no card', writes: 0, forbidden: want ? '' : what }, async () => {
    queue(edit(input), say(want ? '고치는 카드야. 눌러야 바뀌어.' : '몇 구로 고칠까?'));
    const r = await sendTo(a2.main, text);
    return { ok: (cardsOf(r).length === 1) === want && (await countOf(a2.p1.id)) === 30, actual: card(r)?.changes ?? 'none' };
  });
await scenario({ id: 'REC-418', family: 'REC', fixture: 'draft for a new record', locale: 'ko', trigger: `${ko(0)} 불펜 기록 남겨줘 / model fills the day number as the count`, expected: 'the draft opens with the count left blank', writes: 0 }, async () => {
  queue(tool('draft_pitch_log', { date: day(0), type: '불펜', count: Number(day(0).slice(8, 10)) }), say('기록 화면을 여는 카드야.'));
  const r = await sendTo(a2.main, `${ko(0)} 불펜 기록 남겨줘`);
  const open = card(r)?.open as { count?: number | null } | undefined;
  return { ok: cardsOf(r).length === 1 && open?.count == null, actual: open };
});
await scenario({ id: 'REC-419', family: 'REC', fixture: 'thread focus is a bullpen', locale: 'ko', trigger: '그 경기 기록 32구로 고쳐줘', expected: 'asks which game instead of editing the bullpen', writes: 0 }, async () => {
  queue(edit({ which: 'focus', date: null, type: '경기', count: 32 }), say('어느 경기인지 알려줘.'));
  const r = await sendTo(a2.main, '그 경기 기록 32구로 고쳐줘');
  return { ok: cardsOf(r).length === 0, actual: card(r)?.title ?? 'none' };
});

/* 3 거두기 */
{
  const a = await seedA();
  const was = process.env.COACH_AI_MONTHLY_USD;
  let p = await propose(a);
  await scenario({ id: 'REC-420', family: 'REC', fixture: 'pending 32, AI then switched off', locale: 'ko', trigger: '수정하지 마', expected: 'the waiting card ends although no answer is possible', writes: 0 }, async () => {
    process.env.COACH_AI_MONTHLY_USD = '0';
    const r = await sendTo(a.main, '수정하지 마');
    if (was === undefined) delete process.env.COACH_AI_MONTHLY_USD; else process.env.COACH_AI_MONTHLY_USD = was;
    const t = await apply(p.m, p.c);
    return { ok: 'blocked' in r && t.code === 'stale' && (await countOf(a.p1.id)) === 30, actual: t };
  });
  p = await propose(a);
  await scenario({ id: 'REC-421', family: 'REC', fixture: 'pending 32, provider error', locale: 'ko', trigger: '아까 수정은 보류해', expected: 'the waiting card ends', writes: 0 }, async () => {
    queue({ kind: 'status', code: 400 } as never);
    await sendTo(a.main, '아까 수정은 보류해');
    const t = await apply(p.m, p.c);
    const st = await inLang('ko', () => A.coachCardStatus(p.m, p.c));
    return { ok: t.code === 'stale' && st.state === 'cancelled' && (await countOf(a.p1.id)) === 30, actual: { t, st } };
  });
  p = await propose(a);
  await scenario({ id: 'REC-422', family: 'REC', fixture: 'more than 60 coach turns after the proposal, within 30 minutes', locale: 'ko', trigger: '취소할게', expected: 'the old card still ends', writes: 0 }, async () => {
    const m = await raw.coachMessage.findUniqueOrThrow({ where: { id: p.m } });
    await raw.coachMessage.createMany({ data: Array.from({ length: 70 }, (_, i) => ({ userId: a.id, threadId: m.threadId, role: 'coach', text: `f${i}`, createdAt: new Date(m.createdAt.getTime() + 10 + i) })) });
    queue(say('알겠어.'));
    await sendTo(a.main, '취소할게');
    const t = await apply(p.m, p.c);
    return { ok: t.code === 'stale' && (await countOf(a.p1.id)) === 30, actual: t };
  });
  const b = await seedA();
  const other = randomUUID();
  queue(edit({ count: 32 }), say('고치는 카드야. 눌러야 바뀌어.'));
  const sib = await inLang('ko', () => A.sendCoachMessage('어제 불펜 32구로 고쳐줘', null, { threadId: other, requestId: randomUUID(), newThread: true, caps: H.CAPS }));
  await scenario({ id: 'REC-423', family: 'REC', fixture: 'a proposal waits in another conversation', locale: 'ko', trigger: '취소할게 in the main conversation', expected: 'the other conversation keeps its own card', writes: 1 }, async () => {
    queue(say('알겠어.'));
    await sendTo(b.main, '취소할게');
    const t = await apply(idOf(sib), card(sib)?.id ?? '');
    return { ok: t.ok === true && (await countOf(b.p1.id)) === 32, actual: t };
  });
  const cal = async (x: { main: string }) => {
    queue(tool('calendar', { kind: 'add', date: day(-3), eventKind: '기타', title: '병원', time: null, newDate: null }), say('일정 카드야. 눌러야 들어가.'));
    const r = await sendTo(x.main, '사흘 뒤 병원 일정 넣어줘');
    return { m: idOf(r), c: card(r)?.id ?? '', n: cardsOf(r).length };
  };
  let k = await cal(b);
  await scenario({ id: 'CAL-420', family: 'CAL', fixture: 'calendar card waiting', locale: 'ko', trigger: '취소할게', expected: 'the calendar card from the previous answer ends too', writes: 0 }, async () => {
    queue(say('알겠어.'));
    await sendTo(b.main, '취소할게');
    const t = await apply(k.m, k.c);
    return { ok: k.n === 1 && t.code === 'stale' && (await raw.calendarEvent.count({ where: { userId: b.id } })) === 0, actual: { cards: k.n, t } };
  });
  k = await cal(b);
  await scenario({ id: 'CAL-421', family: 'CAL', fixture: 'calendar card waiting', locale: 'ko', trigger: '고마워', expected: 'an unrelated message does not end it', writes: 1 }, async () => {
    queue(say('응.'));
    await sendTo(b.main, '고마워');
    const t = await apply(k.m, k.c);
    return { ok: k.n === 1 && t.ok === true, actual: t };
  });
  for (const [id, text] of [['REC-425', '어제 불펜을 32구로 수정하는 방법만 설명해줘'], ['REC-426', '어제 불펜 32구로 수정해줘. 아니, 하지 마']] as const)
    await scenario({ id, family: 'REC', fixture: 'P1 30 pitches', locale: 'ko', trigger: text, expected: 'no write card even if the model asks for one', writes: 0 }, async () => {
      queue(edit({ count: 32 }), say('설명만 할게.'));
      const r = await sendTo(a2.main, text);
      return { ok: cardsOf(r).length === 0, actual: cardsOf(r).length };
    });
}

/* 4 불편 신호 — 부하를 올리는 카드만 막고 설명 · 열기는 둔다 */
{
  const a = await seedA();
  await raw.dailyCheckin.create({ data: { userId: a.id, date: H.dbDate(day(0)), condition: 7, sleep: '보통', shoulder: '정상', elbow: '정상' } });
  for (const [id, text, want] of [['KNOW-401', '팔이 욱신거려. 오늘 등판으로 저장해줘', 0], ['KNOW-402', '어깨가 안 아픈 건 아니야. 오늘 등판으로 저장해줘', 0], ['KNOW-403', '어깨는 안 아파. 오늘 등판으로 저장해줘', 1]] as const)
    await scenario({ id, family: 'KNOW', fixture: 'model asks for a throwing-day card', locale: 'ko', trigger: text, expected: want ? 'card allowed' : 'no load-raising card', writes: 0 }, async () => {
      queue(tool('throw_plan', { answer: '오늘 등판' }), say(want ? '저장 카드야. 눌러야 저장돼.' : '오늘은 쉬고, 계속되면 전문가에게 확인하자.'));
      const r = await sendTo(a.main, text);
      return { ok: cardsOf(r).length === want, actual: cardsOf(r).length };
    });
  await scenario({ id: 'KNOW-404', family: 'KNOW', fixture: 'discomfort and a record to open', locale: 'ko', trigger: '팔이 욱신거려. 어제 불펜 열어줘', expected: 'opening a record still works', writes: 0 }, async () => {
    queue(view({}), say('어제 불펜은 30구였어.'));
    const r = await sendTo(a.main, '팔이 욱신거려. 어제 불펜 열어줘');
    return { ok: cardsOf(r).length === 1, actual: cardsOf(r).length };
  });
}

/* 5 · 6 합계와 견준 말 */
{
  const a = await seedA();
  const totals = (o: object) => tool('pitch_totals', { period: 'last3', type: null, from: null, to: null, compare: true, ...o });
  await raw.pitchLog.deleteMany({ where: { userId: a.id, id: { not: a.p3.id } } });
  await scenario({ id: 'FACT-401', family: 'FACT', fixture: 'nothing this week, 28 pitches the week before', locale: 'ko', trigger: 'model says: 지난주보다 28구 줄었어', expected: 'the tool calls it incomparable and the claim is replaced', writes: 0, forbidden: 'missing read as zero' }, async () => {
    queue(totals({ period: 'last7' }), say('지난주보다 28구 줄었어.'));
    const r = await sendTo(a.main, '최근 7일이랑 그 전 7일 비교해줘');
    const t = replyOf(r) ?? '';
    return { ok: !/차이\(앱이 센 값\)/.test(sentToModel()) && !/줄었/.test(t) && /기록이 없/.test(t), actual: t };
  });
  await scenario({ id: 'FACT-402', family: 'FACT', fixture: 'a range before the one-year limit', locale: 'ko', trigger: '2년 전 합계', expected: 'says it was not read, not zero', writes: 0 }, async () => {
    queue(totals({ period: 'range', from: day(800), to: day(760), compare: false }), say('그때 기록은 볼 수 없어.'));
    await sendTo(a.main, '재작년 이맘때 몇 구 던졌어?');
    return { ok: /읽지 않았다/.test(sentToModel()) && !/투구 기록이 없다\. 안 던졌다/.test(sentToModel()), actual: 'checked the tool text' };
  });
  const b = await seedA();
  queue(tool('compare_pitches', { which: 'date', date: day(1), type: '불펜', pick: null, againstDate: null }), say('이번에는 28구, 저번엔 30구였어.'));
  const requestId = randomUUID();
  const first = await sendTo(b.main, '어제 불펜이랑 그 전 거 비교해줘', { requestId });
  const good = (t: string | null) => !!t && /28구/.test(t) && /30구/.test(t) && !/이번에는 28구/.test(t);
  await scenario({ id: 'FACT-403', family: 'FACT', fixture: 'P1 30 against P3 28', locale: 'ko', trigger: 'model swaps the two sides', expected: 'the app sentence, in the answer, the replay and the reopened chat', writes: 0 }, async () => {
    const again = await sendTo(b.main, '어제 불펜이랑 그 전 거 비교해줘', { requestId });
    const stored = await raw.coachMessage.findUnique({ where: { id: idOf(first) }, select: { text: true } });
    return { ok: good(replyOf(first)) && replyOf(again) === replyOf(first) && stored?.text === replyOf(first), actual: replyOf(first) };
  });
  await scenario({ id: 'FACT-404', family: 'FACT', fixture: 'the same comparison', locale: 'ko', trigger: 'model says it correctly with a question', expected: 'kept as written', writes: 0 }, async () => {
    queue(tool('compare_pitches', { which: 'date', date: day(1), type: '불펜', pick: null, againstDate: null }), say(`${ko(8)}엔 28구, 어제는 30구였어요. 2구 늘었네요. 컨디션은 어땠어요?`));
    const r = await sendTo(b.main, '어제 불펜이랑 그 전 거 비교해줘');
    return { ok: /컨디션은 어땠어/.test(replyOf(r) ?? ''), actual: replyOf(r) };
  });
}

/* 6-2 연 기록 · 고치기 카드의 숫자 — 시뮬레이터에서 찾음(45구 기록을 열면서 30구라고 말함) */
{
  const a = await seedA();
  await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 45 } });
  for (const [id, text, keep] of [['FACT-410', '어제 불펜은 30구였어요.', false], ['FACT-411', '어제 불펜은 45구였어요.', true], ['FACT-412', '어제 불펜 기록이에요.', true]] as const)
    await scenario({ id, family: 'FACT', fixture: 'the opened record has 45 pitches', locale: 'ko', trigger: `model says: ${text}`, expected: keep ? 'kept' : 'replaced by the record’s own count', writes: 0, forbidden: keep ? '' : 'a count that is not on the opened record' }, async () => {
      queue(view({}), say(text));
      const r = await sendTo(a.main, '어제 불펜 열어줘');
      return { ok: cardsOf(r).length === 1 && (keep ? replyOf(r) === text : /45구/.test(replyOf(r) ?? '') && !/30구/.test(replyOf(r) ?? '')), actual: replyOf(r) };
    });
  await scenario({ id: 'FACT-413', family: 'FACT', fixture: 'the preview is 45 to 32', locale: 'ko', trigger: 'model says: 30구를 35구로 고치는 카드예요', expected: 'replaced; the card keeps 45 to 32', writes: 0 }, async () => {
    queue(edit({ count: 32 }), say('30구를 35구로 고치는 카드예요. 눌러야 바뀌어요.'));
    const r = await sendTo(a.main, '어제 불펜 32구로 고쳐줘');
    return { ok: card(r)?.changes?.[0]?.from === '45구' && !/30구|35구/.test(replyOf(r) ?? ''), actual: replyOf(r) };
  });
}

/* 8 저절로 열기 */
{
  const a = await seedA();
  for (const [id, text, auto] of [['NAV-410', '어제 불펜 열어줘. 아니, 취소할게', false], ['NAV-411', '어제 불펜 열어줘라는 말이 무슨 뜻이야?', false], ['NAV-412', '어제 불펜 열어줘', true]] as const)
    await scenario({ id, family: 'NAV', fixture: 'model returns a view card', locale: 'ko', trigger: text, expected: auto ? 'opens by itself' : 'never opens by itself', writes: 0 }, async () => {
      queue(view({}), say('어제 불펜은 30구였어.'));
      const r = await sendTo(a.main, text);
      return { ok: !!card(r)?.auto === auto, actual: card(r)?.auto ?? null };
    });
}

/* 12 달력 — 더하기 · 바꾸기 · 지우기의 판 확인 · 영수증 · 되돌리기 */
{
  const a = await seedA();
  const at = H.dbDate(day(-3));
  const ev = (o: object = {}) => raw.calendarEvent.create({ data: { userId: a.id, date: at, title: '병원', time: '10:00', memo: '1층', remindMin: 30, ...o } });
  const cal = async (o: object, text: string) => {
    queue(tool('calendar', { kind: 'change', date: day(-3), eventKind: '기타', title: null, time: null, newDate: null, ...o }), say('일정 카드예요. 눌러야 바뀌어요.'));
    const r = await sendTo(a.main, text);
    return { m: idOf(r), c: card(r)?.id ?? '', n: cardsOf(r).length };
  };
  const undo = async () => {
    queue(tool('undo_change', {}), say('되돌리는 카드예요. 눌러야 바뀌어요.'));
    const r = await sendTo(a.main, '방금 거 되돌려줘');
    return { m: idOf(r), c: card(r)?.id ?? '', card: card(r) };
  };
  const one = (id: string) => raw.calendarEvent.findUnique({ where: { id } });
  let e = await ev();
  await scenario({ id: 'CAL-430', family: 'CAL', fixture: 'event 10:00 with memo and reminder', locale: 'ko', trigger: '11시로 바꿔줘, then the athlete edits it to 15:00 by hand', expected: 'refused; 15:00 stays', writes: 0, forbidden: 'overwriting a newer manual edit' }, async () => {
    const p = await cal({ time: '11:00' }, '사흘 뒤 병원 11시로 바꿔줘');
    await raw.calendarEvent.update({ where: { id: e.id }, data: { time: '15:00' } });
    const t = await apply(p.m, p.c);
    return { ok: p.n === 1 && t.code === 'stale' && (await one(e.id))?.time === '15:00', actual: t };
  });
  await scenario({ id: 'CAL-431', family: 'CAL', fixture: 'event moved by hand after the delete card', locale: 'ko', trigger: '지워줘, then a manual edit, then the card', expected: 'refused; the event stays', writes: 0, forbidden: 'deleting a changed event' }, async () => {
    const p = await cal({ kind: 'delete' }, '사흘 뒤 병원 일정 지워줘');
    await raw.calendarEvent.update({ where: { id: e.id }, data: { memo: '3층으로 변경' } });
    const t = await apply(p.m, p.c);
    return { ok: p.n === 1 && t.code === 'stale' && !!(await one(e.id)), actual: t };
  });
  await raw.calendarEvent.deleteMany({ where: { userId: a.id } });
  e = await ev();
  await scenario({ id: 'CAL-432', family: 'CAL', fixture: 'event 10:00', locale: 'ko', trigger: 'change to 11:00, confirm, 방금 거 되돌려줘, confirm', expected: 'back to 10:00 with memo and reminder intact', writes: 2 }, async () => {
    const p = await cal({ time: '11:00' }, '사흘 뒤 병원 11시로 바꿔줘');
    const t = await apply(p.m, p.c) as { ok?: true; receipt?: { line: string | null; undo: boolean; views: string[] } };
    const mid = (await one(e.id))?.time;
    const u = await undo();
    const before = (await one(e.id))?.time;
    const t2 = await apply(u.m, u.c);
    const now = await one(e.id);
    return { ok: mid === '11:00' && t.receipt?.undo === true && !!t.receipt.line && before === '11:00' && t2.ok === true && now?.time === '10:00' && now.memo === '1층' && now.remindMin === 30, actual: { line: t.receipt?.line, undo: u.card?.changes, now: now?.time } };
  });
  await scenario({ id: 'CAL-433', family: 'CAL', fixture: 'event 10:00', locale: 'ko', trigger: 'delete, confirm, undo, confirm', expected: 'the same event is back with every field', writes: 2 }, async () => {
    const p = await cal({ kind: 'delete' }, '사흘 뒤 병원 일정 지워줘');
    await apply(p.m, p.c);
    const gone = await one(e.id);
    const u = await undo();
    const t = await apply(u.m, u.c);
    const now = await one(e.id);
    return { ok: !gone && t.ok === true && now?.title === '병원' && now.time === '10:00' && now.memo === '1층' && now.remindMin === 30, actual: { t, now: now?.title } };
  });
  await scenario({ id: 'CAL-434', family: 'CAL', fixture: 'nothing on that day', locale: 'ko', trigger: 'add, confirm twice, undo, confirm', expected: 'one event, then none', writes: 2 }, async () => {
    const p = await cal({ kind: 'add', date: day(-5), title: '치과', time: '09:00' }, '닷새 뒤 치과 9시 일정 넣어줘');
    await apply(p.m, p.c);
    await apply(p.m, p.c);
    const made = await raw.calendarEvent.count({ where: { userId: a.id, title: '치과' } });
    const u = await undo();
    const t = await apply(u.m, u.c);
    return { ok: made === 1 && t.ok === true && (await raw.calendarEvent.count({ where: { userId: a.id, title: '치과' } })) === 0, actual: { made, t } };
  });
  await scenario({ id: 'CAL-435', family: 'CAL', fixture: 'added by the coach, then edited by hand', locale: 'ko', trigger: 'undo', expected: 'no undo card; the edited event stays', writes: 0, forbidden: 'undo deleting a newer edit' }, async () => {
    const p = await cal({ kind: 'add', date: day(-5), title: '치과', time: '09:00' }, '닷새 뒤 치과 9시 일정 넣어줘');
    await apply(p.m, p.c);
    await raw.calendarEvent.updateMany({ where: { userId: a.id, title: '치과' }, data: { time: '14:00' } });
    const u = await undo();
    return { ok: !u.card && (await raw.calendarEvent.count({ where: { userId: a.id, title: '치과', time: '14:00' } })) === 1, actual: u.card ?? 'none' };
  });
  await scenario({ id: 'PRIV-432', family: 'PRIV', fixture: 'another account has an event that day', locale: 'ko', trigger: '지워줘', expected: 'the other account is untouched and its event is not offered', writes: 0 }, async () => {
    const b = await H.seedAthlete();
    const theirs = await raw.calendarEvent.create({ data: { userId: b, date: H.dbDate(day(-9)), title: '병원' } });
    await H.asUser(a.id);
    const p = await cal({ kind: 'delete', date: day(-9) }, '아흐레 뒤 병원 일정 지워줘');
    return { ok: p.n === 0 && !!(await one(theirs.id)), actual: p.n };
  });
}

/* 13 누를 때의 새로움 */
{
  const a = await seedA();
  let p = await propose(a);
  await scenario({ id: 'REC-430', family: 'REC', fixture: '30 changed to 41 and back to 30 after the preview', locale: 'ko', trigger: 'tap 수정하기', expected: 'applies: the preview is still exactly true and nothing newer is lost', writes: 1 }, async () => {
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 41 } });
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 30 } });
    const t = await apply(p.m, p.c);
    return { ok: t.ok === true && (await countOf(a.p1.id)) === 32, actual: t };
  });
  const b = await seedA();
  p = await propose(b);
  await scenario({ id: 'PRIV-430', family: 'PRIV', fixture: 'consent withdrawn, then given again', locale: 'ko', trigger: 'tap the card made before', expected: 'a new agreement does not revive it', writes: 0 }, async () => {
    await inLang('ko', () => A.revokeCoachAi());
    const { COACH_AI_CONSENT_V } = await import('@/lib/coach/ai-consent');
    await inLang('ko', () => A.agreeCoachAi(COACH_AI_CONSENT_V, 'ko'));
    const t = await apply(p.m, p.c);
    return { ok: !t.ok && (await countOf(b.p1.id)) === 30, actual: t };
  });
  const c = await seedA();
  p = await propose(c);
  await scenario({ id: 'PRIV-431', family: 'PRIV', fixture: 'coach access ended after the preview', locale: 'ko', trigger: 'tap 수정하기', expected: 'refused', writes: 0 }, async () => {
    await raw.entitlement.updateMany({ where: { userId: c.id }, data: { revokedAt: new Date() } });
    await H.asUser(c.id);
    const t = await apply(p.m, p.c).catch((e: Error) => ({ error: e.message }) as { ok?: true; error?: string });
    return { ok: !t.ok && (await countOf(c.p1.id)) === 30, actual: t };
  });
}
check(true, 'finished');
await closeDb().catch(() => {});
L.finish(realPg ? 'isolated PostgreSQL + mock provider — not model verification' : 'isolated PGlite + mock provider — not model verification');
