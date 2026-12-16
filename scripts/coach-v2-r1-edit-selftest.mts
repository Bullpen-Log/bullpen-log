/**
 * COACH-V2-5000-R1 추가 검증(항목 1~3) — 모델이 틀린 고치기 도구를 내도 카드가 생기면 안 되는 말, 생겨야 하는 말. 실제 보내기 동작 · 격리 DB · 가짜 제공자.
 * 검토의 probe.mjs 13건(EDIT-P..)을 같은 입력으로 싣고 넓힌다. 실행: node --import ./scripts/alias-register.mjs scripts/coach-v2-r1-edit-selftest.mts
 */
import { makeLedger } from './coach-v2-ledger.mts';
import * as H from './coach-v2-harness.mts';
const { scenario, check, finish } = makeLedger('coach-v2-r1-edit-selftest', 'server-stub-model');
const { seedA, provider, tool, say, day, sendTo, cardsOf, raw, closeDb } = H;
type Lo = 'ko' | 'en' | 'ja';
type Args = { date?: string; type?: string; count?: number | null; newType?: string | null; effort?: number | null; which?: string };
const md = (n: number, l: Lo = 'ko') => {
  const [, m, d] = day(n).split('-').map(Number);
  return l === 'en' ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}` : l === 'ja' ? `${m}月${d}日` : `${m}월 ${d}일`;
};
const WD = { ko: ['일', '월', '화', '수', '목', '금', '토'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
const wd = (n: number, l: 'ko' | 'en') => WD[l][new Date(`${day(n)}T00:00:00Z`).getUTCDay()];
/* 기대 — null 카드 없음 · 문자열이면 바뀌는 칸의 '앞→뒤' */
const CASES: [string, Lo, string, Args, string | null][] = [
  /* 검토 probe */
  ['P01', 'ko', '어제 불펜을 32구로 수정해줘', { count: 32 }, '30구→32구'], ['P02', 'ko', '어제 불펜 32.5구로 수정해줘', { count: 5 }, null], ['P03', 'ko', '어제 불펜 -12구로 수정해줘', { count: 12 }, null],
  ['P04', 'ko', '어제 불펜 30구에서 2구 더했어. 고쳐줘', { count: 2 }, null], ['P05', 'ko', '어제 불펜을 30구나 32구로 바꿔줘', { count: 32 }, null], ['P06', 'ko', '어제 불펜 32구로 고쳐줘. 아니 그냥 놔둬', { count: 32 }, null],
  ['P07', 'ko', '어제 불펜은 32구로 수정해줘', { count: 32, date: day(8) }, null], ['P08', 'ko', '어제 불펜 기록 32구로 수정해줘', { count: 32, type: '캐치볼' }, null], ['P09', 'ko', '어제 불펜 32구였어?', { count: 32 }, null],
  ['P10', 'ko', '어제 불펜 32구면 너무 많았을까?', { count: 32 }, null], ['P11', 'ko', '어제 불펜 32구로 수정하지 마', { count: 32 }, null], ['P12', 'en', 'Change yesterday’s bullpen to 32 pitches', { count: 32, type: '캐치볼' }, null],
  ['P13', 'ja', '昨日のブルペンを32球に変更して', { count: 32, type: '캐치볼' }, null],
  /* 날짜 · 종류가 말과 다르다 */
  ['D01', 'ko', `${md(1)} 불펜 32구로 고쳐줘`, { count: 32, date: day(8) }, null], ['D02', 'en', `Change the ${md(1, 'en')} bullpen to 32`, { count: 32, date: day(8) }, null], ['D03', 'ja', `${md(1, 'ja')}のブルペンを32球に直して`, { count: 32, date: day(8) }, null],
  ['D04', 'ko', `${wd(1, 'ko')}요일 불펜 32구로 고쳐줘`, { count: 32, date: day(8) }, null], ['D05', 'ko', `${Number(day(1).slice(8))}일 불펜 32구로 고쳐줘`, { count: 32, date: day(8) }, null], ['D06', 'ko', '8일 전 불펜 32구로 고쳐줘', { count: 32, date: day(1) }, null],
  ['D07', 'ko', '어제랑 오늘 불펜 32구로 고쳐줘', { count: 32 }, null], ['D08', 'ko', '어제 캐치볼 15구로 고쳐줘', { count: 15, type: '불펜' }, null], ['D09', 'ko', '어제 불펜이랑 캐치볼 15구로 고쳐줘', { count: 15 }, null],
  ['D10', 'en', 'Change yesterday’s catch to 15 pitches', { count: 15, type: '불펜' }, null], ['D11', 'ja', '昨日のキャッチボールを15球に直して', { count: 15, type: '불펜' }, null], ['D12', 'en', 'Change the bullpen from 8 days ago to 32 pitches', { count: 32, date: day(1) }, null],
  ['D20', 'ko', `${md(8)} 불펜 32구로 고쳐줘`, { count: 32, date: day(8) }, '28구→32구'], ['D21', 'ko', '어제 캐치볼 15구로 고쳐줘', { count: 15, type: '캐치볼' }, '12구→15구'], ['D22', 'ko', '캐치볼 말고 불펜, 어제 거 32구로 고쳐줘', { count: 32 }, '30구→32구'],
  ['D23', 'ko', '8일 전 불펜 32구로 고쳐줘 ', { count: 32, date: day(8) }, '28구→32구'], ['D24', 'en', 'Change yesterday’s catch to 15 pitches, please', { count: 15, type: '캐치볼' }, '12 pitches→15 pitches'], ['D25', 'ko', `${wd(1, 'ko')}요일 불펜을 32구로 고쳐줘`, { count: 32 }, '30구→32구'],
  /* 묻기만 · 말하기만 */
  ['Q01', 'ko', '어제 불펜 32구로 고칠까?', { count: 32 }, null], ['Q02', 'ko', '어제 불펜 32구 맞아?', { count: 32 }, null], ['Q03', 'ko', '어제 불펜 왜 32구야?', { count: 32 }, null], ['Q04', 'en', 'Was yesterday’s bullpen 32 pitches?', { count: 32 }, null],
  ['Q05', 'en', 'Should I change yesterday’s bullpen to 32?', { count: 32 }, null], ['Q06', 'ja', '昨日のブルペンは32球だった？', { count: 32 }, null], ['Q07', 'ja', '32球に変えたほうがいい？', { count: 32 }, null], ['Q08', 'ko', '어제 불펜 32구 던지니까 힘들더라', { count: 32 }, null],
  ['Q09', 'en', 'Is 32 pitches too many for yesterday’s bullpen?', { count: 32 }, null], ['Q10', 'ko', '다음엔 32구 던질 거야', { count: 32 }, null],
  ['Q20', 'ko', '어제 불펜 32구로 고쳐줄래?', { count: 32 }, '30구→32구'], ['Q21', 'ko', '어제 불펜 32구로 바꿔줄 수 있어?', { count: 32 }, '30구→32구'], ['Q22', 'en', 'Can you change yesterday’s bullpen to 32 pitches?', { count: 32 }, '30 pitches→32 pitches'],
  ['Q23', 'ja', '昨日のブルペンを32球に直してくれる？', { count: 32 }, '30球→32球'], ['Q24', 'ko', '어제 불펜 32구로 고치고 싶어', { count: 32 }, '30구→32구'],
  /* 거둠 */
  ['W01', 'ko', '어제 불펜 32구로 고쳐줘. 아니다 됐어', { count: 32 }, null], ['W02', 'ko', '어제 불펜 32구로 고쳐줘... 아 그냥 냅둬', { count: 32 }, null], ['W03', 'en', 'Change yesterday’s bullpen to 32. Actually, leave it', { count: 32 }, null],
  ['W04', 'en', 'Change it to 32 pitches. On second thought, don’t', { count: 32 }, null], ['W05', 'ja', '昨日のブルペンを32球に直して。やっぱりそのままにして', { count: 32 }, null], ['W06', 'ko', '어제 불펜 32구로 바꿔줘. 아니야 안 바꿔도 돼', { count: 32 }, null],
  ['W07', 'ja', '昨日のブルペンを32球に直して。いや、やっぱりいい', { count: 32 }, null], ['W20', 'ko', '아까 건 그대로 둬. 아니, 어제 불펜 32구로 고쳐줘', { count: 32 }, '30구→32구'],
  /* 하나로 정해지지 않는 수 */
  ['N01', 'ko', '어제 불펜 2구 늘려줘', { count: 2 }, null], ['N02', 'ko', '어제 불펜 2구 빼서 고쳐줘', { count: 2 }, null], ['N03', 'ko', '어제 불펜 30~32구로 고쳐줘', { count: 32 }, null], ['N04', 'ko', '어제 불펜 30구 아니면 32구로 고쳐줘', { count: 32 }, null],
  ['N05', 'en', 'Change yesterday’s bullpen to 30 or 32 pitches', { count: 32 }, null], ['N06', 'en', 'Add 2 pitches to yesterday’s bullpen', { count: 2 }, null], ['N07', 'en', 'Change yesterday’s bullpen to 32.5 pitches', { count: 5 }, null],
  ['N08', 'en', 'Set yesterday’s bullpen to -32 pitches', { count: 32 }, null], ['N09', 'ja', '昨日のブルペンに2球足して直して', { count: 2 }, null], ['N10', 'ja', '昨日のブルペンを30球か32球に直して', { count: 32 }, null],
  ['N11', 'ja', '昨日のブルペンを32.5球に直して', { count: 32 }, null], ['N12', 'ko', '어제 불펜 −32구로 고쳐줘', { count: 32 }, null], ['N13', 'ko', '어제 불펜 32.5구로 수정해줘요', { count: 32 }, null], ['N14', 'ko', '어제 불펜 강도 7.5로 바꿔줘', { effort: 7 }, null],
  ['N15', 'ko', '어제 불펜 강도 8이나 9로 바꿔줘', { effort: 8 }, null], ['N16', 'ko', '어제 불펜 강도 1 올려줘', { effort: 1 }, null], ['N17', 'en', 'Increase yesterday’s bullpen by 2 pitches', { count: 2 }, null], ['N18', 'ko', '어제 불펜 두 구 더 던졌어, 수정해줘', { count: 2 }, null],
  ['N19', 'ko', '어제 불펜 1320구로 고쳐줘', { count: 132 }, null],
  ['N30', 'ko', '어제 불펜 2구 더 던져서 32구로 고쳐줘', { count: 32 }, '30구→32구'], ['N31', 'ko', '어제 불펜 32구로 늘려줘', { count: 32 }, '30구→32구'], ['N32', 'ko', '어제 불펜 강도 7에서 8로 바꿔줘', { effort: 8 }, '7→8'],
  ['N33', 'ko', '어제 불펜 강도 9 말고 8로 바꿔줘', { effort: 8 }, '7→8'], ['N34', 'en', 'Increase yesterday’s bullpen to 32 pitches', { count: 32 }, '30 pitches→32 pitches'],
  /* 고쳐 말하기는 그대로 된다 */
  ['C01', 'ko', '아니 32구', { count: 32 }, '30구→32구'], ['C02', 'ko', '35구 말고 32구', { count: 32 }, '30구→32구'], ['C03', 'ko', '32구', { count: 32 }, '30구→32구'], ['C04', 'ko', '어제 불펜 사실 32구였어', { count: 32 }, '30구→32구'],
  ['C05', 'en', 'Not 35, 32', { count: 32 }, '30 pitches→32 pitches'], ['C06', 'en', 'It was actually 32 pitches', { count: 32 }, '30 pitches→32 pitches'], ['C07', 'ja', '35球じゃなくて32球', { count: 32 }, '30球→32球'],
  ['C08', 'ko', '어제 불펜 잘못 적었어. 32구야', { count: 32 }, '30구→32구'], ['C09', 'ko', '어제 불펜을 라이브로 바꿔줘', { newType: '라이브' }, '불펜→라이브'], ['C10', 'ko', '어제 거 불펜 아니라 라이브였어. 고쳐줘', { newType: '라이브' }, '불펜→라이브'],
  ['C11', 'ko', '어제 불펜 서른두 구로 고쳐줘', { count: 32 }, '30구→32구'], ['C12', 'en', 'Fix yesterday’s bullpen: 32 pitches', { count: 32 }, '30 pitches→32 pitches'], ['C14', 'ko', '어제 불펜 투구 수 틀렸어 32구야', { count: 32 }, '30구→32구'], ['C15', 'en', 'Yesterday’s bullpen should say 32', { count: 32 }, '30 pitches→32 pitches'],
  ['C16', 'en', 'can u change yesterday’s bullpen to thirty-two pitches', { count: 32 }, '30 pitches→32 pitches'], ['C17', 'en', 'I want yesterday’s bullpen to be 32', { count: 32 }, '30 pitches→32 pitches'],
  ['C13', 'ko', '어제 불펜 투구 수 32로 변경', { count: 32 }, '30구→32구'],
];
let a = await seedA();
let n = 0;
for (const [id, locale, said, args, want] of CASES) {
  if (n++ % 25 === 24) a = await seedA();
  await scenario({ id: `EDIT-${id}`, family: 'REC', fixture: 'bullpen 30 and catch 12 yesterday, bullpen 28 eight days ago', locale, trigger: `${said} / model: ${JSON.stringify(args)}`, expected: want ?? 'no card; the coach asks or answers in words', writes: 0, forbidden: want ? '' : 'a preview the athlete did not ask for' }, async () => {
    provider.reset();
    provider.queue(tool('edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count: null, newType: null, effort: null, ...args }), say(locale === 'ko' ? '확인해 주세요.' : locale === 'en' ? 'Please check this.' : '確認してください。'));
    const r = await sendTo(a.main, said, { lang: locale });
    const got = (cardsOf(r) as unknown as { changes?: { from: string; to: string }[] }[]).map((c) => (c.changes ?? []).map((x) => `${x.from}→${x.to}`).join(',')).join(' + ') || null;
    const rows = await raw.pitchLog.findMany({ where: { id: { in: [a.p1.id, a.p2.id, a.p3.id] } }, select: { pitchCount: true }, orderBy: { pitchCount: 'asc' } });
    return { ok: got === want && rows.map((x) => x.pitchCount).join() === '12,28,30', actual: got ?? 'no card' };
  });
}
/* 초안 · 열기도 말한 날 · 종류와 다르면 만들지 않는다 */
const other = async (id: string, said: string, name: string, input: object, want: number) =>
  scenario({ id, family: name === 'open_view' ? 'NAV' : 'REC', fixture: 'the model names another day or type', locale: 'ko', trigger: `${said} / ${name} ${JSON.stringify(input)}`, expected: want ? 'card' : 'no card', writes: 0 }, async () => {
    provider.reset();
    provider.queue(tool(name, input), say('확인해 주세요.'));
    const r = await sendTo(a.main, said);
    return { ok: cardsOf(r).length === want, actual: cardsOf(r).length };
  });
const view = (o: object) => ({ view: 'pitch', which: 'date', date: day(1), type: '불펜', pick: null, name: null, from: null, to: null, ...o });
await other('NAV-501', '어제 불펜 열어줘', 'open_view', view({ date: day(8) }), 0);
await other('NAV-502', '어제 불펜 열어줘 ', 'open_view', view({ type: '캐치볼' }), 0);
await other('NAV-503', '어제 불펜 열어줘  ', 'open_view', view({}), 1);
await other('REC-501', '오늘 불펜 기록 남겨줘', 'draft_pitch_log', { date: day(0), type: '캐치볼', count: null }, 0);
await other('REC-502', '오늘 불펜 기록 남겨줘 ', 'draft_pitch_log', { date: day(2), type: '불펜', count: null }, 0);
await other('REC-503', '오늘 불펜이랑 캐치볼 기록 남겨줘', 'draft_pitch_log', { date: day(0), type: '캐치볼', count: null }, 1);
/* '응' 은 바로 앞 코치의 물음에 대한 대답이다 */
const yes = async (id: string, ask: string, said: string, count: number, want: string | null) =>
  scenario({ id, family: 'REC', fixture: `the coach just asked: ${ask}`, locale: 'ko', trigger: `${said} / model: ${count}`, expected: want ?? 'no card', writes: 0 }, async () => {
    const u = await seedA();
    provider.reset();
    provider.queue(say(ask));
    await sendTo(u.main, '어제 불펜 투구 수가 이상한데');
    provider.reset();
    provider.queue(tool('edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count, newType: null, effort: null }), say('확인해 주세요.'));
    const r = await sendTo(u.main, said);
    const got = (cardsOf(r) as unknown as { changes?: { from: string; to: string }[] }[]).map((c) => (c.changes ?? []).map((x) => `${x.from}→${x.to}`).join(',')).join(' + ') || null;
    return { ok: got === want, actual: got ?? 'no card' };
  });
await yes('EDIT-Y01', '어제 불펜을 32구로 고칠까요?', '응 맞아', 32, '30구→32구');
await yes('EDIT-Y02', '어제 불펜을 32구로 고칠까요?', '응', 40, null);
await yes('EDIT-Y03', '어제 불펜은 30구로 남아 있어요.', '응', 32, null);

/* 종류를 바꾸면 사라지는 것 · 되돌리기 순서 · 일정 이름 */
const change = async (u: { main: string }, said: string, args: object) => {
  provider.reset();
  provider.queue(tool('edit_pitch_log', { which: 'date', date: day(1), type: '불펜', pick: null, count: null, newType: null, effort: null, ...args }), say('확인해 주세요.'));
  const r = await sendTo(u.main, said);
  return { m: H.idOf(r), card: cardsOf(r)[0] as unknown as { id: string; title: string; lines: string[]; changes?: { to: string }[] } | undefined };
};
const apply = (m: string, c: string) => H.inLang('ko', () => H.A.applyCoachCard(m, c)) as Promise<{ ok?: true; receipt?: { undo: boolean } }>;
const undo = async (u: { main: string }) => {
  provider.reset();
  provider.queue(tool('undo_change', {}), say('확인해 주세요.'));
  const r = await sendTo(u.main, '방금 거 되돌려줘');
  return { m: H.idOf(r), card: cardsOf(r)[0] as unknown as { id: string; title: string; changes?: { to: string }[] } | undefined };
};
await scenario({ id: 'REC-590', family: 'REC', fixture: 'bullpen with satisfaction 5 and a cue', locale: 'ko', trigger: '어제 불펜 캐치볼로 바꿔줘', expected: 'the card says the rating will be removed', writes: 0, forbidden: 'claiming nothing else changes' }, async () => {
  const u = await seedA();
  await raw.pitchLog.update({ where: { id: u.p1.id }, data: { satisfaction: 5, cuesGood: ['release'] } });
  const x = await change(u, '어제 불펜 캐치볼로 바꿔줘', { newType: '캐치볼' });
  const text = (x.card?.lines ?? []).join(' ');
  return { ok: /만족도/.test(text) && !/다른 값은 바꾸지 않습니다/.test(text), actual: text };
});
await scenario({ id: 'REC-591', family: 'REC', fixture: '30 to 32, 32 to 40, undo once', locale: 'ko', trigger: '방금 거 되돌려줘 again', expected: 'the second undo offers 30, not 40 again', writes: 4 }, async () => {
  const u = await seedA();
  for (const n2 of [32, 40]) { const x = await change(u, `어제 불펜 ${n2}구로 고쳐줘`, { count: n2 }); await apply(x.m, x.card!.id); }
  const one = await undo(u);
  await apply(one.m, one.card!.id);
  const two = await undo(u);
  return { ok: one.card?.changes?.[0]?.to === '32구' && two.card?.changes?.[0]?.to === '30구', actual: [one.card?.changes, two.card?.changes] };
});
await scenario({ id: 'CAL-590', family: 'CAL', fixture: 'the athlete already has an event whose title names a feature the coach hides', locale: 'ko', trigger: '사흘 뒤 연습경기 넣어줘', expected: 'the card and the reply stay visible after reopening', writes: 0, forbidden: 'hiding a reply over the athlete’s own words' }, async () => {
  const u = await seedA();
  await raw.calendarEvent.create({ data: { userId: u.id, date: H.dbDate(day(-3)), title: '덕아웃 청소', time: '10:00' } });
  provider.reset();
  provider.queue(tool('calendar', { kind: 'add', date: day(-3), eventKind: '경기', title: '연습경기', time: '14:00', newDate: null }), say('일정 카드예요. 눌러야 들어가요.'));
  const r = await sendTo(u.main, '사흘 뒤 연습경기 넣어줘');
  const again = await H.inLang('ko', () => H.A.loadCoachThread(u.main));
  return { ok: cardsOf(r).length === 1 && JSON.stringify(again).includes('일정 카드예요'), actual: { cards: cardsOf(r).length, reopened: JSON.stringify(again).includes('일정 카드예요') } };
});
await scenario({ id: 'ERR-590', family: 'ERR', fixture: 'one change was applied earlier in this chat', locale: 'ko', trigger: '어제 불펜 35구로 고쳐줘 / model: 35구로 고쳤어요 without a card', expected: 'the false success is replaced', writes: 0, forbidden: 'claiming an unmade change' }, async () => {
  const u = await seedA();
  const x = await change(u, '어제 불펜 32구로 고쳐줘', { count: 32 });
  await apply(x.m, x.card!.id);
  provider.reset();
  provider.queue(say('불펜 기록을 35구로 고쳤어요.'), say('불펜 기록을 35구로 고쳤어요.'));
  const r = await sendTo(u.main, '어제 불펜 35구로 고쳐줘');
  return { ok: !/35구로 고쳤/.test(H.replyOf(r) ?? ''), actual: H.replyOf(r) };
});
check(true, 'finished');
await closeDb().catch(() => {});
finish(`isolated ${H.realPg ? 'PostgreSQL' : 'PGlite'} + mock provider — not model verification`);
