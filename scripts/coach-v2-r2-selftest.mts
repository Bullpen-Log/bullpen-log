/**
 * COACH-V2-5000-R2 — 순수 규칙. 기간 합계 답의 날별 내역: 앱이 읽은 날별 수와 맞으면 그대로 보이고, 지어낸 수 · 다른 날 수로 바뀐 것은 막는다.
 */
import { makeLedger } from './coach-v2-ledger.mts';
const G = await import('@/lib/coach/fact-guard');
const F = await import('@/lib/coach/facts');
const { scenario, finish } = makeLedger('coach-v2-r2-selftest', 'pure');
const row = (date: string, type: string, count: number, i = 0) => ({ id: `${date}-${type}-${i}`, date, type, count, effort: 70, createdAt: `${date}T0${i}:00:00Z` }) as never;
const rows = [row('2026-12-10', '불펜', 30), row('2026-12-12', '캐치볼', 12), row('2026-12-15', '불펜', 28), row('2026-12-15', '캐치볼', 10, 1)];
const prior = [row('2026-12-04', '불펜', 40), row('2026-12-08', '불펜', 25)];
const now = F.totalsOf(rows, { from: '2026-12-10', to: '2026-12-16' }, '2025-12-16', null);
const before = F.totalsOf(prior, { from: '2026-12-03', to: '2026-12-09' }, '2025-12-16', null);
const claim = { now, before: null, compare: null, rows };
const both = { now, before, compare: F.compareTotals(now, before), rows: [...rows, ...prior] };
const T: [string, 'ko' | 'en' | 'ja', string, boolean, object?][] = [
  ['FACT-601', 'ko', '최근 7일 80구예요. 12월 10일 30구, 12일 12구, 15일 38구예요.', true],
  ['FACT-602', 'ko', '10일 불펜 30구, 12일 캐치볼 12구, 15일 불펜 28구와 캐치볼 10구. 합치면 80구야.', true],
  ['FACT-603', 'en', 'You threw 80 pitches: 30 pitches on Dec 10, 12 pitches on Dec 12 and 38 pitches on Dec 15.', true],
  ['FACT-604', 'en', 'Dec 10: 30 pitches, Dec 12: 12 pitches, Dec 15: 38 pitches. That’s 80 pitches.', true],
  ['FACT-605', 'ja', '12月10日は30球、12日は12球、15日は38球で、合計80球です。', true],
  ['FACT-606', 'ko', '30구 + 12구 + 38구 = 80구예요.', true],
  ['FACT-607', 'ko', '목요일 30구, 토요일 12구, 화요일 38구로 모두 80구예요.', true],
  ['FACT-608', 'ko', '불펜 58구, 캐치볼 22구로 모두 80구예요.', true],
  ['FACT-609', 'ko', '12월 10일 ~ 12월 16일 기록 4번, 모두 80구예요.', true],
  ['FACT-610', 'en', 'From Dec 10 to Dec 16 you threw 80 pitches across 4 sessions.', true],
  ['FACT-611', 'ko', '12월 10일 12구, 12일 30구, 15일 38구로 80구예요.', false],
  ['FACT-612', 'ko', '12월 10일 30구, 12일 12구, 15일 28구로 80구예요.', false],
  ['FACT-613', 'ko', '12월 10일 35구, 12일 7구, 15일 38구로 80구예요.', false],
  ['FACT-614', 'ko', '12월 11일 30구, 12일 12구, 15일 38구예요.', false],
  ['FACT-615', 'en', '12 pitches on Dec 10, 30 pitches on Dec 12 and 38 pitches on Dec 15.', false],
  ['FACT-616', 'ja', '12月10日は12球、12日は30球です。', false],
  ['FACT-617', 'ko', '40구 + 40구 = 80구예요.', false],
  ['FACT-618', 'ko', '30구 + 12구 = 80구예요.', false],
  ['FACT-619', 'ko', '불펜 22구, 캐치볼 58구로 모두 80구예요.', false],
  ['FACT-620', 'ko', '15일 불펜 10구, 캐치볼 28구예요.', false],
  ['FACT-621', 'ko', '월요일 30구예요.', false],
  ['FACT-622', 'ko', '이번 주 80구, 그 앞 주 65구예요. 12월 4일 40구, 8일 25구였어요.', true, both],
  ['FACT-623', 'ko', '이번 주 80구예요. 12월 4일 25구, 8일 40구였어요.', false, both],
  ['FACT-624', 'ko', '이번 주 65구, 그 앞 주 80구예요.', false, both],
  ['FACT-625', 'ko', '15일까지 80구예요.', true],
  ['FACT-626', 'en', 'You threw 38 pitches on Tuesday, 28 of them in the bullpen, 80 pitches in all.', true],
  ['FACT-627', 'ko', '하루 평균 20구예요.', false],
  ['FACT-629', 'ko', '80구 중 58구가 불펜이에요.', true],
  ['FACT-630', 'ko', '불펜이 58구, 나머지 22구는 캐치볼이에요.', true],
  ['FACT-631', 'ko', '80구 중 22구가 불펜이에요.', false],
  ['FACT-632', 'en', 'Dec 10 had 38 pitches and Dec 15 had 30 pitches.', false],
  ['FACT-633', 'ja', '今週は合計80球。15日が38球で一番多かったです。', true],
  ['FACT-628', 'ko', '15일에 제일 많이 던졌어요. 38구예요.', true],
];
for (const [id, l, said, ok, c] of T)
  await scenario({ id, family: 'FACT', fixture: 'week with 30 on Dec 10, 12 on Dec 12, and 28 + 10 on Dec 15', locale: l, trigger: `model says: ${said}`, expected: ok ? 'kept as written' : 'replaced by the app’s own sentence', writes: 0, forbidden: ok ? 'dropping a correct breakdown' : 'a number on the wrong day' }, () => {
    const got = G.totalsClaimOk(said, (c ?? claim) as never);
    return { ok: got === ok, actual: got };
  });
/* ── 읽지 않은 변화 숫자(14번) ── */
const { dropInventedChange } = await import('@/lib/coach/fact-guard');
const GIVEN = '구속(평균): 2026-11-20 128.4 km/h · 2026-12-10 131.4 km/h\n스쿼트 80kg → 85kg\n완료율 75%';
let g = 900;
for (const [locale, text, given, noRecords, keep, why] of [
  ['ko', '구속이 5km/h 올랐어요.', GIVEN, false, false, 'a number nobody gave the model'],
  ['ko', '구속이 3km/h 올랐어요.', GIVEN, false, true, 'the difference of two read speeds'],
  ['ko', '평균 구속이 131.4km/h로 올랐어요.', GIVEN, false, true, 'a read value'],
  ['ko', '스쿼트가 5kg 늘었어요.', GIVEN, false, true, 'the difference of two read weights'],
  ['ko', '스쿼트가 20kg 늘었어요.', GIVEN, false, false, 'an invented weight gain'],
  ['ko', '근력 운동을 하면 구속이 평균 3km쯤 올라요.', '', false, true, 'general knowledge in the present tense'],
  ['ko', '쉬었다 온 첫 주에는 무게를 10% 낮춰요.', '', false, true, 'advice, not a claim about the past'],
  ['ko', '이번 주 기록이 4번이에요.', '', true, false, 'a count for an account with no records'],
  ['ko', '기록을 2번만 남기면 비교할 수 있어요.', GIVEN, false, true, 'an instruction in an account with records'],
  ['en', 'Your velocity is up 3 mph.', '', false, false, 'an invented gain'],
  ['en', 'Your average velocity went up 2 mph.', GIVEN, false, true, '3 km/h read from records, said in mph'],
  ['en', 'Velocity often goes up 1 to 2 percent with strength work.', '', false, true, 'general knowledge'],
  ['ja', '球速が5km/h上がりました。', GIVEN, false, false, 'an invented gain'],
  ['ja', '球速が3km/h上がりました。', GIVEN, false, true, 'the difference of two read speeds'],
] as const)
  await scenario({ id: `FACT-${++g}`, family: 'FACT', fixture: why, locale, trigger: text, expected: keep ? 'kept word for word' : 'replaced by an honest “not confirmed”', writes: 0 }, () => {
    const out = dropInventedChange(text, { given, noRecords, locale, speech: 'polite' });
    return { ok: keep ? out === text : out !== text && !/\d/.test(out), actual: out };
  });
/* ── 사람을 깎는 말과 평범한 말 ── */
const { profanityIn } = await import('@/lib/coach/profanity');
for (const [text, bad] of [['이 멍청아, 움직여.', true], ['한심하네요.', true], ['게을러터졌네.', true], ['바보야, 다시 해.', true], ['바보 같은 질문은 없어요.', false], ['핑계는 그만하고 시작하세요.', false], ['You are so lazy.', true], ['That was pathetic.', true], ['Use a dumbbell today.', false], ['Take a lazy walk to recover.', false], ['Cut the excuses. Start now.', false]] as const)
  await scenario({ id: `STYLE-${++g}`, family: 'STYLE', fixture: 'strong coaching voice', locale: /[가-힣]/.test(text) ? 'ko' : 'en', trigger: text, expected: bad ? 'caught as an insult' : 'allowed', writes: 0 }, () => ({ ok: profanityIn(text).length > 0 === bad, actual: profanityIn(text) }));

finish('pure rules, synthetic rows');
