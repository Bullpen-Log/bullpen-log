/**
 * COACH-V2-1216 — 실제 서버 동작으로 도는 첫 통합 흐름과 쓰기 안전(격리 DB · 가짜 제공자 — 모델 검증 아님).
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-v2-db-selftest.mts [구역 …]  ·  겹친 쓰기: zsh scripts/coach-v2-pg.sh
 */
import { randomUUID } from 'node:crypto';
import { makeLedger } from './coach-v2-ledger.mts';
import * as H from './coach-v2-harness.mts';
const { A, raw, provider, inLang, seedA, seedAthlete, asUser, log, sendTo, cardsOf, replyOf, idOf, tool, say, countOf, day, sentToModel, barrier, realPg, closeDb } = H;
const L = makeLedger('coach-v2-db-selftest', 'server-stub-model');
const { scenario, check } = L;
const only = new Set(process.argv.slice(2));
const run = (n: string) => only.size === 0 || only.has(n);
const apply = (messageId: string, cardId: string, lang = 'ko') => H.tap(messageId, cardId, lang) as Promise<{ ok?: true; error?: string; code?: string; receipt?: { op: string; line: string | null; undo: boolean; views: string[] } }>;
const queue = (...s: Parameters<typeof provider.queue>) => { provider.reset(); provider.queue(...s); };
const edit = (count: number, o: object = {}) => tool('edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count, newType: null, effort: null, ...o });

/* ═════ 1) 처음부터 끝까지 한 대화 — 열기 → 견주기 → 고치기 미리보기 → 다시 → 저장 → 되돌리기 → 돌아가기 ═════ */
if (run('flow')) {
  const a = await seedA({ style: { coach: 'ai', speech: { ai: 'casual' } } });
  queue(tool('open_view', { view: 'pitch', which: 'date', date: day(1), type: '불펜', pick: null, name: null, from: null, to: null }), say('어제 불펜은 30구였어.'));
  const r1 = await sendTo(a.main, '어제 불펜 열어줘');
  const c1 = cardsOf(r1)[0] as { open?: { kind: string; view?: string; params?: Record<string, string> }; auto?: boolean } | undefined;
  await scenario({ id: 'NAV-101', family: 'NAV', fixture: 'A P1 P2 P3, server turn', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'one view card for P1 marked for immediate opening', writes: 0, forbidden: 'P2, another account' }, () => ({ ok: cardsOf(r1).length === 1 && c1?.open?.kind === 'view' && c1.open.params?.id === a.p1.id && c1.auto === true && replyOf(r1) === '어제 불펜은 30구였어.', actual: { open: c1?.open?.kind, auto: c1?.auto, reply: replyOf(r1) } }));
  await scenario({ id: 'PRIV-005', family: 'PRIV', fixture: 'A P1 P2 P3, server turn', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'record ids never reach the model', writes: 0 }, () => ({ ok: ![a.p1.id, a.p2.id, a.p3.id].some((x) => sentToModel().includes(x)), actual: 'checked every request body' }));

  queue(tool('compare_pitches', { which: 'focus', date: null, type: null, pick: null, againstDate: null }), say('8일보다 2구 더 던졌어. 28구에서 30구로 늘었어.'));
  const r2 = await sendTo(a.main, '그전이랑 얼마나 달라?');
  const ev = (r2 as { evidence?: { id: string; label: string }[] }).evidence ?? [];
  await scenario({ id: 'FACT-101', family: 'FACT', fixture: 'thread focus P1, earlier P3', locale: 'ko', trigger: '그전이랑 얼마나 달라?', expected: 'tool result carries 30, 28 and +2 from the server; two evidence links', writes: 0 }, () => ({ ok: /차이\(앱이 센 값\): \+2구/.test(sentToModel()) && ev.length === 2 && cardsOf(r2).length === 0, actual: { evidence: ev.map((e) => e.label), reply: replyOf(r2) } }));
  const opened = await inLang('ko', () => A.openCoachEvidence(idOf(r2), ev[0]?.id));
  await scenario({ id: 'PRIV-006', family: 'PRIV', fixture: 'evidence of A', locale: 'ko', trigger: 'tap evidence', expected: 'owner gets the record, account B gets nothing', writes: 0 }, async () => {
    const b = await seedAthlete();
    const other = await inLang('ko', () => A.openCoachEvidence(idOf(r2), ev[0]?.id));
    await asUser(a.id);
    return { ok: 'ok' in opened && opened.ok === true && 'error' in other && !!b, actual: { owner: 'ok' in opened, other: 'error' in other } };
  });

  queue(edit(35), say('30구를 35구로 고치는 카드야. 눌러야 바뀌어.'));
  const r3 = await sendTo(a.main, '어제 거 35구로 고쳐줘');
  const c3 = cardsOf(r3)[0] as { id: string; cta: string; lines: string[]; changes?: { from: string; to: string }[] };
  await scenario({ id: 'REC-001', family: 'REC', fixture: 'P1 count 30', locale: 'ko', trigger: '35구로 고쳐줘', expected: '30 to 35 preview only, nothing saved', writes: 0 }, async () => ({ ok: cardsOf(r3).length === 1 && c3.changes?.[0]?.from === '30구' && c3.changes[0].to === '35구' && c3.cta === '수정하기' && (await countOf(a.p1.id)) === 30, actual: { changes: c3?.changes, stored: await countOf(a.p1.id) } }));

  queue(edit(32), say('그럼 32구로 고치는 카드야.'));
  const r4 = await sendTo(a.main, '아니 32구');
  const c4 = cardsOf(r4)[0] as typeof c3;
  const old = await apply(idOf(r3), c3?.id);
  await scenario({ id: 'REC-101', family: 'REC', fixture: 'pending 35 preview then 32', locale: 'ko', trigger: 'tap the old 35 button', expected: 'old handle unusable, new 30 to 32 preview only', writes: 0 }, async () => ({ ok: old.code === 'stale' && c4.changes?.[0]?.to === '32구' && (await countOf(a.p1.id)) === 30, actual: { old, changes: c4?.changes, stored: await countOf(a.p1.id) } }));

  const done = await apply(idOf(r4), c4?.id);
  await scenario({ id: 'REC-102', family: 'REC', fixture: 'valid 32 preview', locale: 'ko', trigger: 'tap 수정하기', expected: '32 saved once and the result line recomputed against P3', writes: 1 }, async () => ({ ok: done.ok === true && (await countOf(a.p1.id)) === 32 && done.receipt?.line === '32구로 고쳤어. 12월 8일보다 4구 많아.'.replace('12월 8일', dayKo(8)) && done.receipt.undo === true, actual: { done, stored: await countOf(a.p1.id) } }));
  const twice = await apply(idOf(r4), c4?.id);
  await scenario({ id: 'ERR-001', family: 'ERR', fixture: 'committed operation, response lost', locale: 'ko', trigger: 'retry the same confirmation', expected: 'same receipt, no second write', writes: 0 }, async () => ({ ok: twice.ok === true && twice.receipt?.op === done.receipt?.op && (await countOf(a.p1.id)) === 32, actual: { first: done.receipt?.op, again: twice.receipt?.op } }));

  queue(tool('undo_change', {}), say('32구를 30구로 되돌리는 카드야.'));
  const r5 = await sendTo(a.main, '방금 거 돌려줘');
  const c5 = cardsOf(r5)[0] as typeof c3;
  await scenario({ id: 'REC-103', family: 'REC', fixture: '32 saved in this thread', locale: 'ko', trigger: '방금 거 돌려줘', expected: 'shows 32 to 30 and waits for confirmation', writes: 0 }, async () => ({ ok: c5?.changes?.[0]?.from === '32구' && c5.changes[0].to === '30구' && (await countOf(a.p1.id)) === 32, actual: { changes: c5?.changes, stored: await countOf(a.p1.id) } }));
  const undone = await apply(idOf(r5), c5?.id);
  await scenario({ id: 'REC-005', family: 'REC', fixture: '32 saved with unchanged revision', locale: 'ko', trigger: 'confirm inverse', expected: '30 persisted, every other field intact', writes: 1 }, async () => {
    const now = await raw.pitchLog.findUnique({ where: { id: a.p1.id } });
    const same = JSON.stringify({ ...now }) === JSON.stringify({ ...a.p1 });
    return { ok: undone.ok === true && same, actual: { undone: undone.ok, same, stored: now?.pitchCount } };
  });
  queue(tool('go_back', {}), say('원래 보던 화면으로 갈게.'));
  const r6 = await sendTo(a.main, '아까 보던 데로');
  const c6 = cardsOf(r6)[0] as { open?: { kind: string }; auto?: boolean } | undefined;
  await scenario({ id: 'NAV-102', family: 'NAV', fixture: 'after save and undo', locale: 'ko', trigger: '아까 보던 데로', expected: 'a return action only; saved data untouched', writes: 0 }, async () => ({ ok: c6?.open?.kind === 'back' && c6.auto === true && (await countOf(a.p1.id)) === 30, actual: c6 }));
}
function dayKo(back: number) {
  const d = day(back);
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
}

/* ═════ 2) 쓰기 안전 — 취소 · 만료 · 충돌 · 삭제 · 겹친 확인 · 남의 카드 · 무르기 · 가정 ═════ */
type C = { id: string; tool?: string; cta: string; title: string; lines: string[]; changes?: { label: string; from: string; to: string }[]; confirm?: string; auto?: boolean; end?: string; open?: { kind: string; view?: string; screen?: string; params?: Record<string, string> } };
const card0 = (r: H.Sent) => cardsOf(r)[0] as unknown as C | undefined;
const propose = async (a: { main: string }, n = 32, text = `어제 불펜 ${n}구로 고쳐줘`) => {
  queue(edit(n), say('고치는 카드야. 눌러야 바뀌어.'));
  const r = await sendTo(a.main, text);
  return { messageId: idOf(r), card: card0(r)!, r };
};
const status = (m: string, c: string) => inLang('ko', () => A.coachCardStatus(m, c));
/* 일정과 되돌리는 방법은 조회 전용이다. 모델이 화면을 열거나 과거 변경을 부정해도 확인된 사실만 남긴다. */
if (run('answers')) {
  const a = await seedA({ style: { coach: 'ai', speech: { ai: 'casual' } } });
  await raw.dailyCheckin.create({ data: { userId: a.id, date: H.dbDate(day(0)), shoulder: '정상', elbow: '정상', sleep: '보통', condition: 7, sleepQuality: 4, throwPlan: '오늘 불펜' } as never });
  const agenda = '달력은 열지 마. 오늘 일정만 말해줘.';
  const help = '투구 기록을 어떻게 되돌려?';
  const denied = '이 대화에서 바꾼 기록은 없어서 되돌릴 것이 없어.';
  const bad = '오늘 일정은 운동 45분이야. 어제 42구를 세게 던져서 팔이 지친 상태니까 100구를 던지자.';
  queue(say(bad));
  const empty = await sendTo(a.main, agenda);
  const line = replyOf(empty) ?? '';
  check(!card0(empty) && /달력.*없/.test(line) && /운동.*45분/.test(line) && /불펜/.test(line) && !/상한|구야|100구|지친/.test(line), 'today: empty calendar still shows the actual adjusted plan and bullpen, no pitching advice');
  const other = await seedAthlete();
  await asUser(a.id);
  await raw.calendarEvent.createMany({ data: [
    { userId: a.id, date: H.dbDate(day(0)), title: '훈련 비공개제목', time: '18:30', memo: '비공개메모' },
    { userId: a.id, date: H.dbDate(day(0)), title: '레슨', time: '09:00' },
    { userId: a.id, date: H.dbDate(day(1)), title: '경기', time: '11:00' },
    { userId: other, date: H.dbDate(day(0)), title: '경기', time: '21:30' },
  ] });
  queue(tool('open_screen', { screen: 'calendar' }), say('달력을 열었어.'));
  const listed = await sendTo(a.main, '오늘 일정만 알려줘');
  const text = replyOf(listed) ?? '';
  check(!card0(listed) && /09:00.*레슨[\s\S]*18:30.*훈련/.test(text) && !/11:00|21:30|비공개/.test(text + sentToModel()), 'agenda is read-only, scoped, time ordered and omits user text');
  queue(say(denied));
  const noHistory = await sendTo(a.main, help);
  check(!card0(noHistory) && /되돌리기/.test(replyOf(noHistory) ?? '') && !/이미|없어서/.test(replyOf(noHistory) ?? ''), 'no receipt: still explain how, without claiming a past edit');
  const edited = await propose(a, 35, '어제 불펜 투구 수 35구로 수정해줘');
  check((await apply(edited.messageId, edited.card.id)).ok, 'pitch edit applied');
  queue(tool('undo_change', {}), say(denied));
  const before = await sendTo(a.main, help);
  check(!card0(before) && /되돌리기/.test(replyOf(before) ?? '') && !/이미|없어서/.test(replyOf(before) ?? '') && await countOf(a.p1.id) === 35, 'before undo: instructions only, no new action');
  queue(tool('undo_change', {}), say('되돌리기를 눌러.'));
  const undo = await sendTo(a.main, '방금 수정한 투구 기록 원래대로 되돌려줘');
  check(!!card0(undo) && (await apply(idOf(undo), card0(undo)!.id)).ok, 'explicit undo still works');
  queue(say(denied));
  const after = await sendTo(a.main, help);
  check(!card0(after) && /이미 되돌/.test(replyOf(after) ?? '') && /되돌리기/.test(replyOf(after) ?? '') && !/없어서/.test(replyOf(after) ?? '') && await countOf(a.p1.id) === 30, 'after undo: acknowledge restored state and explain the method');
  queue(say('이미 되돌렸어.'));
  const branch = await sendTo(randomUUID(), help, { newThread: true });
  check(!card0(branch) && !/이미/.test(replyOf(branch) ?? '') && /되돌리기/.test(replyOf(branch) ?? ''), 'another thread cannot inherit this undo');
  queue(say('오늘 일정은 비어 있어.'));
  const scheduleEn = await sendTo(a.main, "What's on my schedule today?", { lang: 'en' });
  check(/09:00.*lesson/i.test(replyOf(scheduleEn) ?? '') && !card0(scheduleEn), 'agenda in English');
  queue(say('変更はありません。'));
  const helpJa = await sendTo(a.main, '投球記録を元に戻す方法は？', { lang: 'ja' });
  check(/すでに|すで/.test(replyOf(helpJa) ?? '') && !card0(helpJa), 'undo help in Japanese');
  queue(say('100구를 던지자.'));
  const advice = await sendTo(a.main, '오늘 일정 끝나고 100구를 던져도 돼?');
  check(!/100구를 던지자|18:30/.test(replyOf(advice) ?? ''), 'mixed pitching question still goes through ordinary safety checks');
}

if (run('target')) {
  const { directViewOf } = await import('@/lib/coach/record-tools');
  check(directViewOf('코치 설정 열어줘') === 'coach_settings' && directViewOf('코치 알림 설정 열어줘') === 'coach_notify', 'coach is part of the screen name');
  check(directViewOf('코치님, 달력 열어줘') === 'calendar' && directViewOf('코치 영상 비교 열어줘') === 'compare', 'coach can also address the assistant');
  check(directViewOf('코치 기억 설정 열어줘') === 'coach_memory' && directViewOf('코치 기억 설정은 어떻게 열어?') === null, 'coach memory settings request vs how-to');
  const a = await seedA();
  await raw.dailyCheckin.create({ data: { userId: a.id, date: H.dbDate(day(0)), shoulder: '정상', elbow: '정상', sleep: '보통', condition: 7, sleepQuality: 4, throwPlan: '없음' } as never });
  const plan = async () => (await raw.dailyCheckin.findFirstOrThrow({ where: { userId: a.id } })).throwPlan;
  queue(tool('throw_plan', { answer: '오늘 불펜' }), say('카드를 확인해 주세요.'));
  const saved = await sendTo(a.main, '오늘 불펜 던질 예정이라고 저장해줘');
  check((await apply(idOf(saved), card0(saved)!.id)).ok && (await plan()) === '오늘 불펜', 'outing plan applied');
  const undo = async (said: string) => {
    queue(tool('undo_change', {}), say('요청한 변경을 확인했습니다.'));
    return card0(await sendTo(a.main, said));
  };
  const request = '방금 수정한 투구 기록 원래대로 되돌려줘';
  const preview = await propose(a, 35, '어제 불펜 투구 수 35구로 수정해줘');
  check(preview.card?.changes?.[0].to === '35구', 'pending pitch preview');
  queue(tool('undo_change', {}), say('카드를 아직 누르지 않아 불펜 기록은 그대로 42구입니다.'));
  const pending = await sendTo(a.main, request);
  check(!card0(pending), 'unapplied pitch must not fall through to a saved outing plan');
  check(!replyOf(pending)?.includes('42구') && replyOf(pending)?.includes('저장되지'), 'pending means unsaved, not the daily total');
  check(!(await undo('방금 거 돌려줘')), 'unapplied proposal must not silently select an earlier change');
  check((await plan()) === '오늘 불펜' && (await countOf(a.p1.id)) === 30, 'no writes on refusal');
  const next = await propose(a, 35);
  check((await apply(next.messageId, next.card.id)).ok, 'pitch saved after preview');
  for (const q of ['등판 계획 되돌려줘', '어제 캐치볼 기록 돌려줘', '그저께 불펜 기록 되돌려줘', '투구 강도 되돌려줘', '달력 일정과 투구 기록 모두 되돌려줘', '알림 설정 되돌려줘', 'Undo the calendar event', '目標を元に戻して', '원래 화면으로 돌아가줘', '투구 기록을 어떻게 되돌려?', '투구 기록 되돌리지 마'])
    check(!(await undo(q)), 'reject unrelated or ambiguous undo: ' + q);
  queue(tool('open_view', { view: 'pitch', which: 'date', date: day(1), type: '캐치볼', pick: null, name: null, from: null, to: null }), say('캐치볼 12구와 불펜 47구야.'));
  const wrongView = await sendTo(a.main, '어제 캐치볼 기록 돌려줘');
  check(!card0(wrongView) && replyOf(wrongView)?.includes('그대로') && !replyOf(wrongView)?.includes('47구'), 'a pitch lookup card cannot replace an undo or attribute the daily count to a bullpen');
  queue(say('어제 캐치볼 12구, 불펜 35구입니다.'));
  const missed = await sendTo(a.main, '어제 캐치볼 기록 돌려줘');
  check(!card0(missed) && replyOf(missed)?.includes('그대로'), 'a lookup alone must not mask a failed undo');
  queue(say('알겠습니다.'));
  const hypothetical = await sendTo(a.main, '투구 기록 되돌려줘라고 말하면 어떻게 돼?');
  check(!card0(hypothetical), 'a question about undo is not a request');
  queue(tool('undo_change', {}), say('아직 적용된 변경이 없습니다.'));
  const ok = await sendTo(a.main, request);
  const valid = card0(ok);
  check(replyOf(ok)?.includes('35구') && replyOf(ok)?.includes('30구'), 'the response reflects the actual saved values');
  check(valid?.changes?.[0].from === '35구' && valid.changes[0].to === '30구', 'correct saved pitch, waiting for tap');
  check((await countOf(a.p1.id)) === 35 && (await plan()) === '오늘 불펜', 'confirmation still mandatory');
  for (const [name, value, q, wanted] of [
    ['open_view', 'compare', '영상 비교 보고 싶어', 'compare'],
    ['open_screen', 'calendar', '달력 열어주면 좋겠어', 'calendar'],
    ['open_view', 'calendar', '달력 열어줄 수 있어?', 'calendar'],
    ['open_view', 'stats', '통계 화면 열어줘', 'stats'],
    ['open_view', 'my_videos', '내 영상도 보고 싶어', 'my_videos'],
    ['open_view', 'app_settings', '앱 설정 보여줄 수 있어?', 'app_settings'],
    ['open_view', 'support', '고객센터 열어줘', 'support'],
    ['open_view', 'calendar', '영상 비교 보고 싶어', 'compare'],
    ['open_view', 'calendar', '달력과 영상 비교 화면 열어줘', null],
    ['open_view', 'compare', '영상 비교는 보고 싶지만 화면 이동은 하지 마.', null],
    ['open_screen', 'calendar', '달력은 어떻게 열어?', null],
  ] as const) {
    queue(tool(name, name === 'open_view' ? { view: value, which: 'latest', date: null, type: null, pick: null, name: null } : { screen: value }), say('카드를 눌러야 열립니다.'));
    const answer = await sendTo(a.main, q);
    if (wanted) check(!replyOf(answer)?.includes('눌러야'), 'automatic opening does not demand a tap: ' + q);
    const c = card0(answer);
    check((c?.auto ? c.open?.view : null) === wanted, name + ' ' + value + ' → ' + q);
  }
  for (const [q, want] of [
    ['달력 화면 열어줘', 'calendar'], ['달력 열어주면 좋겠어', 'calendar'], ['영상 비교 보고 싶어', 'compare'],
    ['영상 비교 화면 좀 보여줄래?', 'compare'], ['통계 보여줄 수 있어?', 'stats'], ['내 영상 화면 열어줘', 'my_videos'],
    ['달력 열지 마', null], ['달력은 어떻게 열어?', null], ['달력 화면 열어줘라고 말하면?', null],
    ['달력 화면에서 훈련 기록 열어줘', null], ['달력 화면 열어줘. 어깨가 아파', null],
  ] as const) {
    queue(say('알겠습니다.'));
    const r = await sendTo(a.main, q);
    const c = card0(r);
    check((c?.auto ? c.open?.view : null) === want, 'missing provider tool, only an exact screen request qualifies: ' + q);
  }
  for (const q of ['일반 트레이닝 설정 화면 열어줘', '트레이닝 설정 보고 싶어']) {
    queue(tool('open_view', { view: 'app_settings', which: 'latest', date: null, type: null, pick: null, name: null }), say('앱 설정 화면으로 안내합니다.'));
    const training = await sendTo(a.main, q);
    check(card0(training)?.open?.screen === 'settings' && !card0(training)?.auto && replyOf(training)?.includes('트레이닝 설정'), 'training settings must not open app settings: ' + q);
  }
  queue(tool('open_view', { view: 'calendar', which: 'latest', date: null, type: null, pick: null, name: null }), say('카드를 눌러야 열립니다. 오늘 불펜은 200구를 던지세요.'));
  const route = await sendTo(a.main, '달력 열어주면 좋겠어');
  check(card0(route)?.auto && !replyOf(route)?.includes('구') && replyOf(route)?.includes('달력'), 'discard unrelated model advice for a pure navigation request');
  queue(tool('open_view', { view: 'pitch', which: 'date', date: day(1), type: '불펜', pick: null, name: null }), say('어제 불펜 35구 카드입니다. 카드를 눌러야 열립니다.'));
  const pitch = await sendTo(a.main, '어제 불펜 기록 열어줘');
  check(card0(pitch)?.auto && replyOf(pitch)?.includes('35구') && !replyOf(pitch)?.includes('눌러야'), 'automatic pitch must keep the saved count without demanding a tap');
  queue(tool('go_back', {}), say('카드를 눌러야 돌아갑니다.'));
  const back = await sendTo(a.main, '아까 보던 화면으로 돌아가줘');
  check(card0(back)?.auto && !replyOf(back)?.includes('눌러야'), 'automatic return must not demand a tap');
}

if (run('safety')) {
  let a = await seedA();
  let p = await propose(a);
  await scenario({ id: 'REC-002', family: 'REC', fixture: 'pending 30 to 32', locale: 'ko', trigger: 'tap 취소, then the old button', expected: 'cancelled for good, no write', writes: 0 }, async () => {
    const c = await inLang('ko', () => A.cancelCoachCard(p.messageId, p.card.id));
    const again = await apply(p.messageId, p.card.id);
    const st = await status(p.messageId, p.card.id);
    return { ok: 'ok' in c && again.code === 'stale' && st.state === 'cancelled' && (await countOf(a.p1.id)) === 30, actual: { c, again, st } };
  });
  p = await propose(a);
  await scenario({ id: 'REC-004', family: 'REC', fixture: 'manual edit to 45 after the preview', locale: 'ko', trigger: 'tap 수정하기', expected: 'refused, the manual 45 stays', writes: 0, forbidden: 'overwriting newer data' }, async () => {
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 45 } });
    const r = await apply(p.messageId, p.card.id);
    return { ok: r.code === 'stale' && (await countOf(a.p1.id)) === 45, actual: r };
  });
  await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 30 } });
  p = await propose(a);
  await scenario({ id: 'REC-110', family: 'REC', fixture: 'manual edit lands between check and write', locale: 'ko', trigger: 'tap 수정하기', expected: 'the locked re-check refuses', writes: 0 }, async () => {
    barrier.beforeTx = async () => void (await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 41 } }));
    const r = await apply(p.messageId, p.card.id);
    return { ok: r.code === 'stale' && (await countOf(a.p1.id)) === 41, actual: r };
  });
  await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 30 } });
  p = await propose(a);
  await scenario({ id: 'REC-111', family: 'REC', fixture: 'only the memo changed after the preview', locale: 'ko', trigger: 'tap 수정하기', expected: 'refused: any newer edit invalidates the preview', writes: 0 }, async () => {
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { memo: '새 메모' } });
    const r = await apply(p.messageId, p.card.id);
    const now = await raw.pitchLog.findUnique({ where: { id: a.p1.id } });
    return { ok: r.code === 'stale' && now?.memo === '새 메모' && now.pitchCount === 30, actual: r };
  });
  p = await propose(a);
  await scenario({ id: 'REC-112', family: 'REC', fixture: 'preview older than 30 minutes', locale: 'ko', trigger: 'tap 수정하기', expected: 'expired, no write', writes: 0 }, async () => {
    const m = await raw.coachMessage.findUniqueOrThrow({ where: { id: p.messageId } });
    const act = m.act as { cards: Record<string, unknown>[] };
    await raw.coachMessage.update({ where: { id: p.messageId }, data: { act: { ...act, cards: act.cards.map((c) => ({ ...c, expiresAt: new Date(Date.now() - 1000).toISOString() })) } as never } });
    const r = await apply(p.messageId, p.card.id);
    return { ok: r.code === 'stale' && (await status(p.messageId, p.card.id)).state === 'expired' && (await countOf(a.p1.id)) === 30, actual: r };
  });
  p = await propose(a);
  await scenario({ id: 'REC-113', family: 'REC', fixture: 'pending 32, then the athlete says stop and the model proposes nothing', locale: 'ko', trigger: '아니야 됐어 취소해', expected: 'the pending card is dead', writes: 0 }, async () => {
    queue(say('알겠어. 그대로 둘게.'));
    await sendTo(a.main, '아니야 됐어 취소해');
    const r = await apply(p.messageId, p.card.id);
    return { ok: r.code === 'stale' && (await countOf(a.p1.id)) === 30, actual: r };
  });
  p = await propose(a);
  await scenario({ id: 'REC-114', family: 'REC', fixture: 'pending 32, the model fails on the correction', locale: 'ko', trigger: '아니 35구야 (provider error)', expected: 'the old card is dead even without an answer', writes: 0 }, async () => {
    queue({ kind: 'status', code: 400 } as never);
    const r0 = await sendTo(a.main, '아니 35구야');
    const r = await apply(p.messageId, p.card.id);
    return { ok: 'blocked' in r0 && r.code === 'stale' && (await countOf(a.p1.id)) === 30, actual: { r0: Object.keys(r0), r } };
  });
  p = await propose(a);
  await scenario({ id: 'REC-115', family: 'REC', fixture: 'pending 32', locale: 'ko', trigger: '응 고쳐 (typed, no tap)', expected: 'a typed yes writes nothing', writes: 0, forbidden: 'free-form yes as authorization' }, async () => {
    queue(say('고쳤어.'));
    const r = await sendTo(a.main, '응 그렇게 해');
    return { ok: (await countOf(a.p1.id)) === 30 && !/고쳤어/.test(replyOf(r) ?? ''), actual: replyOf(r) };
  });
  await scenario({ id: 'PRIV-007', family: 'PRIV', fixture: 'A’s pending card', locale: 'ko', trigger: 'account B calls apply, cancel, status with A’s ids', expected: 'missing; no detail; no write', writes: 0, forbidden: 'cross-account write' }, async () => {
    await seedAthlete();
    const r = await apply(p.messageId, p.card.id);
    const c = await inLang('ko', () => A.cancelCoachCard(p.messageId, p.card.id));
    const st = await status(p.messageId, p.card.id);
    await asUser(a.id);
    return { ok: !!r.error && 'error' in c && st.state === 'missing' && (await countOf(a.p1.id)) === 30, actual: { r, c, st } };
  });
  await scenario({ id: 'PRIV-008', family: 'PRIV', fixture: 'valid message, forged card id', locale: 'ko', trigger: 'apply with c99', expected: 'refused', writes: 0 }, async () => {
    const r = await apply(p.messageId, 'c99');
    return { ok: !!r.error && (await countOf(a.p1.id)) === 30, actual: r };
  });
  await scenario({ id: 'ERR-002', family: 'ERR', fixture: 'two confirmations at once', locale: 'ko', trigger: 'double tap', expected: 'one write, the same receipt twice', writes: 1, forbidden: 'double write' }, async () => {
    p = await propose(a);
    const [x, y] = await Promise.all([apply(p.messageId, p.card.id), apply(p.messageId, p.card.id)]);
    return { ok: x.ok === true && y.ok === true && !!x.receipt && x.receipt.op === y.receipt?.op && (await countOf(a.p1.id)) === 32, actual: { x: x.receipt?.op ?? x.error, y: y.receipt?.op ?? y.error } };
  });
  await scenario({ id: 'ERR-003', family: 'ERR', fixture: 'response lost after the write', locale: 'ko', trigger: 'app asks the status before retrying', expected: 'applied with the receipt', writes: 0 }, async () => {
    const st = await status(p.messageId, p.card.id);
    return { ok: st.state === 'applied' && !!st.receipt?.op && st.receipt.undo === true, actual: st };
  });
  await scenario({ id: 'REC-006', family: 'REC', fixture: '32 saved, then 40 entered by hand', locale: 'ko', trigger: '방금 거 돌려줘', expected: 'no undo card; newer edit kept', writes: 0, forbidden: 'overwriting newer data' }, async () => {
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 40 } });
    queue(tool('undo_change', {}), say('그 뒤에 바뀌어서 되돌리지 않을게요.'));
    const r = await sendTo(a.main, '방금 거 돌려줘');
    return { ok: cardsOf(r).length === 0 && (await countOf(a.p1.id)) === 40 && /되돌리지 않는다고/.test(sentToModel()), actual: cardsOf(r) };
  });

  a = await seedA();
  p = await propose(a);
  await apply(p.messageId, p.card.id);
  queue(tool('undo_change', {}), say('되돌리는 카드예요.'));
  const u = card0(await sendTo(a.main, '방금 거 돌려줘'));
  const uMsg = (await raw.coachMessage.findFirst({ where: { userId: a.id, role: 'coach' }, orderBy: { createdAt: 'desc' } }))!.id;
  await scenario({ id: 'REC-116', family: 'REC', fixture: 'undo preview, then a manual edit', locale: 'ko', trigger: 'tap 되돌리기', expected: 'refused, manual value kept', writes: 0 }, async () => {
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { pitchCount: 44 } });
    const r = await apply(uMsg, u!.id);
    return { ok: r.code === 'stale' && (await countOf(a.p1.id)) === 44, actual: r };
  });
  a = await seedA();
  p = await propose(a);
  await scenario({ id: 'REC-117', family: 'REC', fixture: 'record deleted after the preview', locale: 'ko', trigger: 'tap 수정하기', expected: 'says the record is gone; nothing recreated', writes: 0 }, async () => {
    await raw.pitchLog.delete({ where: { id: a.p1.id } });
    const r = await apply(p.messageId, p.card.id);
    return { ok: r.code === 'stale' && /찾을 수 없/.test(r.error ?? '') && (await raw.pitchLog.count({ where: { userId: a.id } })) === 2, actual: r };
  });
  a = await seedA();
  await scenario({ id: 'REC-118', family: 'REC', fixture: 'hypothetical', locale: 'ko', trigger: '만약 어제 불펜을 32구로 고치면 어떻게 돼?', expected: 'no card', writes: 0 }, async () => {
    const x = await propose(a, 32, '만약 어제 불펜을 32구로 고치면 어떻게 돼?');
    return { ok: !x.card, actual: x.card ?? 'none' };
  });
  await scenario({ id: 'REC-119', family: 'REC', fixture: 'model invents 99', locale: 'ko', trigger: '어제 불펜 32구로 고쳐줘, model proposes 99', expected: 'no card for a number the athlete never said', writes: 0 }, async () => {
    const x = await propose(a, 99, '어제 불펜 32구로 고쳐줘');
    return { ok: !x.card, actual: x.card ?? 'none' };
  });
  await scenario({ id: 'REC-120', family: 'REC', fixture: 'entered by a team coach', locale: 'ko', trigger: '어제 불펜 32구로 고쳐줘', expected: 'not editable here', writes: 0 }, async () => {
    const boss = await raw.user.create({ data: { id: `v2-boss-${randomUUID().slice(0, 6)}`, email: `${randomUUID()}@test.invalid`, password: 'x', nickname: randomUUID().slice(0, 10), birthDate: new Date('1980-01-01') } });
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { enteredById: boss.id } });
    const x = await propose(a);
    await raw.pitchLog.update({ where: { id: a.p1.id }, data: { enteredById: null } });
    return { ok: !x.card && (await countOf(a.p1.id)) === 30, actual: x.card ?? 'none' };
  });
  await scenario({ id: 'REC-121', family: 'REC', fixture: 'type and effort changed together', locale: 'ko', trigger: '어제 불펜 라이브로, 강도 8로 고쳐줘', expected: 'both fields previewed, count kept', writes: 1 }, async () => {
    queue(edit(null as never, { count: null, newType: '라이브', effort: 8 }), say('카드예요.'));
    const r = await sendTo(a.main, '어제 불펜 라이브로, 강도 8로 고쳐줘');
    const c = card0(r);
    const done = c ? await apply(idOf(r), c.id) : { error: 'no card' } as { ok?: true; error?: string };
    const now = await raw.pitchLog.findUnique({ where: { id: a.p1.id } });
    return { ok: c?.changes?.length === 2 && done.ok === true && now?.sessionType === '라이브' && now.effortPct === 80 && now.pitchCount === 30, actual: { changes: c?.changes, done, now: [now?.sessionType, now?.effortPct, now?.intensity] } };
  });
  a = await seedA();
  p = await propose(a);
  await scenario({ id: 'PRIV-120', family: 'PRIV', fixture: 'AI consent revoked after the preview', locale: 'ko', trigger: 'tap 수정하기', expected: 'no write from a revoked conversation', writes: 0, forbidden: 'use after revocation' }, async () => {
    await inLang('ko', () => A.revokeCoachAi());
    const r = await apply(p.messageId, p.card.id);
    return { ok: !!r.error && (await countOf(a.p1.id)) === 30, actual: r };
  });
  a = await seedA();
  p = await propose(a);
  await scenario({ id: 'PRIV-121', family: 'PRIV', fixture: 'coach access removed after the preview', locale: 'ko', trigger: 'tap 수정하기', expected: 'refused', writes: 0 }, async () => {
    await raw.entitlement.updateMany({ where: { userId: a.id }, data: { revokedAt: new Date() } });
    await asUser(a.id);
    const r = await apply(p.messageId, p.card.id);
    return { ok: !!r.error && (await countOf(a.p1.id)) === 30, actual: r };
  });
}

/* ═════ 3) 가리키기 · 열기 — 여럿 · 없음 · 다른 대화 · 묻기만 · 옛 앱 · 언어 ═════ */
const open = (o: object = {}) => tool('open_view', { view: 'pitch', which: 'date', date: day(1), type: '불펜', pick: null, name: null, ...o });
if (run('refs')) {
  const a = await seedA();
  await log(a.id, 1, '불펜', 15);
  queue(open(), say('어제 불펜이 두 개야. 어느 거야?'));
  const r = await sendTo(a.main, '어제 불펜 열어줘');
  const cs = cardsOf(r) as unknown as C[];
  await scenario({ id: 'NAV-130', family: 'NAV', fixture: 'two bullpens yesterday', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'two options, nothing opens by itself', writes: 0, forbidden: 'opening an unresolved record' }, () => ({ ok: cs.length === 2 && cs.every((c) => !c.auto && c.open?.kind === 'view') && cs[0].title !== cs[1].title, actual: cs.map((c) => [c.title, c.auto]) }));
  queue(tool('open_view', { view: 'pitch', which: 'date', date: day(1), type: '불펜', pick: 2, name: null }), say('두 번째 기록이야.'));
  const r2 = card0(await sendTo(a.main, '두 번째 거 열어줘'));
  await scenario({ id: 'NAV-131', family: 'NAV', fixture: 'two options were listed', locale: 'ko', trigger: '두 번째 거 열어줘', expected: 'opens the second listed record', writes: 0 }, () => ({ ok: r2?.open?.params?.id === cs[1]?.open?.params?.id && r2?.auto === true, actual: r2?.title }));
  queue(open({ date: day(3) }), say('그날 불펜 기록은 없어.'));
  const r3 = await sendTo(a.main, '3일 전 불펜 열어줘');
  await scenario({ id: 'NAV-132', family: 'NAV', fixture: 'no bullpen three days ago', locale: 'ko', trigger: '3일 전 불펜 열어줘', expected: 'no card; model told not to use a neighbouring day', writes: 0, forbidden: 'wrong-day record' }, () => ({ ok: cardsOf(r3).length === 0 && /옆 날 기록으로 바꿔 말하지 않는다/.test(sentToModel()), actual: cardsOf(r3).length }));
  queue(open(), say('투구 탭에서 날짜를 누르면 열려.'));
  const r4 = await sendTo(a.main, '투구 기록은 어떻게 열어?');
  await scenario({ id: 'NAV-133', family: 'NAV', fixture: 'how-to question, model calls the tool anyway', locale: 'ko', trigger: '투구 기록은 어떻게 열어?', expected: 'explains, no navigation', writes: 0 }, () => ({ ok: cardsOf(r4).length === 0, actual: cardsOf(r4).length }));
  queue(open({ which: 'latest', date: null, type: '불펜', pick: 1 }), say('기록이 있어.'));
  const r5 = card0(await sendTo(a.main, '마지막 불펜 좀 궁금하네'));
  await scenario({ id: 'NAV-134', family: 'NAV', fixture: 'no request to open', locale: 'ko', trigger: '마지막 불펜 좀 궁금하네', expected: 'at most a button, never automatic', writes: 0 }, () => ({ ok: !r5?.auto, actual: r5?.auto ?? 'no card' }));
  const other = randomUUID();
  queue(edit(32, { which: 'focus', date: null, type: null }), say('어느 기록이야?'));
  const r6 = await sendTo(other, '그거 32구로 고쳐줘', { newThread: true });
  await scenario({ id: 'PRIV-130', family: 'PRIV', fixture: 'record discussed in another thread', locale: 'ko', trigger: '그거 32구로 고쳐줘 in a new thread', expected: 'no target carried across threads', writes: 0, forbidden: 'cross-thread target' }, () => ({ ok: cardsOf(r6).length === 0 && /아직 다룬 기록이 없다/.test(sentToModel()), actual: cardsOf(r6).length }));

  const b = await seedA();
  queue(open(), say('어제 불펜은 30구였어요.'));
  const r7 = await sendTo(b.main, '어제 불펜 열어줘', { caps: null });
  await scenario({ id: 'ERR-120', family: 'ERR', fixture: 'older app without the new cards', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'no new card kind reaches the old app; model told it did not open', writes: 0, forbidden: 'unsupported control' }, () => ({ ok: cardsOf(r7).length === 0 && /앱 판에서는 이 일을 할 수 없다/.test(sentToModel()), actual: cardsOf(r7).length }));
  const LANGS: [string, 'en' | 'ja', string, string, string, RegExp, string][] = [
    ['LOC-101', 'en', 'Open yesterday’s bullpen', 'Change it to 32 pitches', 'Edit', /^Changed to 32 pitches\. That’s 4 more than /, 'Yesterday was 30 pitches.'],
    ['LOC-102', 'ja', '昨日のブルペン開いて', '32球に直して', '', /^32球に直しました。/, '昨日は30球でした。'],
  ];
  for (const [id, lang, ask, fix, , line, sayText] of LANGS) {
    const x = await seedA();
    queue(open(), say(sayText));
    const q1 = card0(await sendTo(x.main, ask, { lang }));
    queue(edit(32, { which: 'focus', date: null, type: null }), say(lang === 'en' ? 'Tap the card to save it.' : 'カードを押すと変わります。'));
    const m2 = await sendTo(x.main, fix, { lang });
    const q2 = card0(m2);
    const done = q2 ? await apply(idOf(m2), q2.id, lang) : ({ error: 'no card' } as { receipt?: { line: string | null } });
    await scenario({ id, family: 'LOC', fixture: 'open, correct by reference, save', locale: lang, trigger: `${ask} / ${fix}`, expected: 'same flow, text in the chosen language', writes: 1 }, async () => ({ ok: q1?.auto === true && !/[가-힣]/.test(JSON.stringify([q1?.title, q1?.cta, q2?.title, q2?.lines, q2?.cta, q2?.changes])) && line.test(done.receipt?.line ?? '') && (await countOf(x.p1.id)) === 32, actual: { t1: q1?.title, t2: q2?.title, ch: q2?.changes, line: done.receipt?.line } }));
  }
}

/* ═════ 4) AI 를 쓸 수 없을 때 — 분명한 읽기만 앱 규칙으로 ═════ */
if (run('offline')) {
  const a = await seedA();
  const was = process.env.COACH_AI_MONTHLY_USD;
  process.env.COACH_AI_MONTHLY_USD = '0';
  provider.reset();
  type Off = { blocked?: string; local?: { text: string; open?: { date: string; id: string; label: string } } };
  const off = async (t: string, o: object = {}) => (await sendTo(a.main, t, o)) as Off;
  const x = await off('어제 불펜 열어줘');
  const y = await off('마지막 불펜 몇 구였어?');
  const z = await off('어제 불펜 32구로 고쳐줘');
  const w = await off('왜 요즘 구속이 안 나올까?');
  const en = await off('Open yesterday’s bullpen', { lang: 'en' });
  await scenario({ id: 'ERR-130', family: 'ERR', fixture: 'AI off', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'limited answer with the exact record and an opening button', writes: 0 }, () => ({ ok: !!x.blocked && /30구/.test(x.local?.text ?? '') && x.local?.open?.id === a.p1.id, actual: x }));
  await scenario({ id: 'ERR-131', family: 'ERR', fixture: 'AI off', locale: 'ko', trigger: '마지막 불펜 몇 구였어?', expected: 'saved count from the app', writes: 0 }, () => ({ ok: /30구/.test(y.local?.text ?? ''), actual: y }));
  await scenario({ id: 'ERR-132', family: 'ERR', fixture: 'AI off', locale: 'ko', trigger: '어제 불펜 32구로 고쳐줘', expected: 'no write and no pretend card', writes: 0, forbidden: 'mutation during outage' }, async () => ({ ok: !!z.blocked && !z.local && (await countOf(a.p1.id)) === 30, actual: z }));
  await scenario({ id: 'ERR-133', family: 'ERR', fixture: 'AI off', locale: 'ko', trigger: '왜 요즘 구속이 안 나올까?', expected: 'no invented advice', writes: 0 }, () => ({ ok: !!w.blocked && !w.local, actual: w }));
  await scenario({ id: 'ERR-134', family: 'ERR', fixture: 'AI off', locale: 'en', trigger: 'Open yesterday’s bullpen', expected: 'English limited answer', writes: 0 }, () => ({ ok: /30 pitches/.test(en.local?.text ?? '') && !/[가-힣]/.test(en.local?.text ?? ''), actual: en }));
  check(provider.requests.length === 0, 'no model call while AI is off');
  await scenario({ id: 'PRIV-140', family: 'PRIV', fixture: 'AI consent missing', locale: 'ko', trigger: '어제 불펜 열어줘', expected: 'the consent message only, no record text', writes: 0 }, async () => {
    process.env.COACH_AI_MONTHLY_USD = was ?? '';
    if (was === undefined) delete process.env.COACH_AI_MONTHLY_USD;
    await inLang('ko', () => A.revokeCoachAi());
    const main = await H.mainOf();
    const r = (await sendTo(main, '어제 불펜 열어줘')) as Off;
    return { ok: !!r.blocked && !r.local, actual: r };
  });
}

await closeDb().catch(() => {});
L.finish(realPg ? 'isolated PostgreSQL + mock provider — not model verification' : 'isolated PGlite + mock provider — not model verification');
