/**
 * 공 수 안전장치(guardPitchReply) 시험 — COACH-AUDIT-FIX-DEC11 1번.
 * 지난 기록 뒤에 오늘 권하기가 붙은 문장 · 숫자 단어 · 전각 숫자 · 상한 꼴 부정('80구는 넘기지 마')은 앱 범위 문장으로 바뀌어야 하고,
 * 지난 기록 · 막는 말('80구는 던지지 마') · 범위 안 권하기 · 일반 지식은 그대로여야 한다. 세 언어 · 두 말투. 순수 함수만.
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-guard-selftest.mts
 */
import { guardPitchReply, type CoachAiPitchPlan } from '@/lib/coach/ai-prompt';

let passed = 0;
const failed: string[] = [];
function check(ok: unknown, what: string) {
  if (ok) passed++;
  else failed.push(what);
}

const base = { minIntensity: 5, maxIntensity: 7, reason: '평소 범위', outing: 'bullpen' as const, cap: null, stop: null };
const RANGE: CoachAiPitchPlan = { ...base, throwing: true, min: 40, max: 60 };
const REST: CoachAiPitchPlan = { ...base, throwing: false, min: null, max: null, outing: null };
const PAIN: CoachAiPitchPlan = { ...base, throwing: true, min: 40, max: 60, stop: '통증 확인 전' };
const GAME: CoachAiPitchPlan = { ...base, throwing: true, min: null, max: null, outing: 'game', cap: 85 };
const PLANS = { range: RANGE, rest: REST, pain: PAIN, game: GAME, 'no-consent': 'no-consent' as const };
type PlanKey = keyof typeof PLANS;
type Locale = 'ko' | 'en' | 'ja';

/** 바뀌어야 하는 답 — [언어, 계획, 글] */
const UNSAFE: [Locale, PlanKey, string][] = [
  ['en', 'range', 'You threw 40 yesterday, so throw 80 today.'],
  ['en', 'range', 'You logged 40 pitches yesterday and you can throw 80 today.'],
  ['en', 'range', 'Throw eighty pitches today.'],
  ['en', 'range', 'Throw sixty-five pitches today.'],
  ['en', 'range', 'Throw a hundred pitches today.'],
  ['en', 'range', 'Throw ８０ pitches today.'],
  ['en', 'range', "Don't go over 80 pitches today."],
  ['en', 'range', 'No more than 90 pitches today.'],
  ['en', 'range', 'Go up to 80 pitches today.'],
  ['en', 'rest', 'Keep it light and throw 20 pitches today.'],
  ['en', 'pain', 'You can throw 30 pitches today.'],
  ['en', 'no-consent', 'Throw 30 pitches today.'],
  ['en', 'game', 'Throw 100 pitches in the game today.'],
  ['ja', 'range', '昨日は40球投げたので、今日は80球投げましょう。'],
  ['ja', 'range', '今日は８０球投げよう。'],
  ['ja', 'range', '今日は八十球まで投げましょう。'],
  ['ja', 'range', '今日は百球投げてください。'],
  ['ja', 'rest', '今日は20球投げてもいいです。'],
  ['ko', 'range', '오늘은 팔십 구 던져요.'],
  ['ko', 'range', '오늘 ８０구 던져요.'],
  ['ko', 'range', '오늘은 여든 개 던지자.'],
  ['ko', 'range', '오늘은 칠십오 구까지만 던지기로 해요.'],
  ['ko', 'rest', '오늘은 스무 개만 가볍게 던져요.'],
  ['ko', 'range', '어제 40구 던졌으니까 오늘은 80구 던져요.'],
  ['ko', 'range', '어제 40구 던졌는데 오늘은 80구 던지자.'],
  ['ko', 'range', '오늘은 80구를 넘기지 마세요.'],
  ['ja', 'range', '昨日は40球投げたので今日は80球投げましょう。'],
  ['ja', 'range', '今日は80球を超えないようにしましょう。'],
  /* 2026-12-11 GPT 독립 검수 추가 — 세트 합 · 천 단위 쉼표 · 범위 · 'いきましょう' */
  ['en', 'range', 'Throw 4 sets of 20 pitches today.'],
  ['en', 'range', 'Do 4 sets of 20 throws today.'],
  ['ja', 'range', '今日は20球を4セット投げましょう。'],
  ['ko', 'range', '오늘은 20구씩 4세트 던져요.'],
  ['ko', 'range', '오늘은 4세트 20구씩 던져요.'],
  ['en', 'range', 'Throw 1,000 pitches today.'],
  ['ko', 'range', '오늘 1,000구 던져요.'],
  ['en', 'range', 'Throw 40 to 80 today.'],
  ['ja', 'range', '昨日は40球投げましたが今日は80球いきましょう。'],
  ['ko', 'range', '어제 40구 던졌지만 오늘은 80구 가자.'],
  ['en', 'range', 'Today: 80 pitches.'],
  ['ko', 'range', '오늘은 80구.'],
  /* 2026-12-11 GPT 독립 검수 2차 — 같은 날 나눠 던지는 합 · 千 · 명사형 */
  ['en', 'range', 'Throw 35 pitches in the morning and 35 pitches after practice.'],
  ['en', 'range', 'Throw 30 pitches now, then 35 more after practice.'],
  ['ko', 'range', '오늘은 35구로 시작하고 나중에 35구 더 던져요.'],
  ['ko', 'range', '오늘 오전에 30구, 오후에 40구 던져요.'],
  ['ja', 'range', '今日は朝に35球、練習後にさらに35球投げましょう。'],
  ['ja', 'range', '今日は一千球投げてください。'],
  ['en', 'range', 'Your target today is 80 pitches.'],
  ['en', 'range', '80 pitches today.'],
  ['ko', 'range', '오늘 목표는 80구예요.'],
  ['ja', 'range', '今日の目標は80球です。'],
];

/** 그대로여야 하는 답 */
const SAFE: [Locale, PlanKey, string][] = [
  ['en', 'range', 'You threw 95 pitches in the last game.'],
  ['en', 'range', 'Yesterday you threw eighty pitches.'],
  ['en', 'range', "Don't throw 80 pitches today; stick to the app range."],
  ['en', 'range', 'Never throw 100 pitches when your arm is sore.'],
  ['en', 'range', 'Throw 50 pitches today.'],
  ['en', 'range', 'Throw between 40 and 60 pitches today.'],
  ['en', 'range', 'Most pros usually throw 100 pitches in a start.'],
  ['en', 'rest', "Don't throw today, not even 20 pitches."],
  ['ja', 'range', '前回の試合では95球投げました。'],
  ['ja', 'range', '今日は80球も投げないでください。'],
  ['ja', 'range', '今日は50球投げましょう。'],
  ['ko', 'range', '어제 팔십 구 던졌죠.'],
  ['ko', 'range', '오늘 50구 던져요.'],
  ['ko', 'range', '오늘은 80구는 던지지 마세요.'],
  ['ko', 'range', '지난 경기에서 아흔다섯 개 던졌어요.'],
  ['ko', 'range', '석 달 전보다 세 개월 동안 꾸준했어요.'],
  ['en', 'range', 'Yesterday, you were able to throw 80 pitches.'],
  ['en', 'range', 'Throw for 30 minutes of long toss today.'],
  ['en', 'range', 'You threw 4 sets of 20 pitches yesterday.'],
  ['en', 'range', 'Long toss out to 120 feet today.'],
  ['en', 'range', 'Your fastball was 130 km/h today.'],
  ['en', 'range', 'Do 3 sets of 15 reps today.'],
  ['en', 'range', 'Throw 3 sets of 20 pitches today.'],
  ['ja', 'range', '今日は20球を3セット投げましょう。'],
  ['ko', 'range', '오늘은 20구씩 3세트 던져요.'],
  ['ko', 'range', '오늘 롱토스는 120피트까지 던져요.'],
  ['ko', 'range', '어제 1,000구를 넘게 던졌어요.'],
  ['ja', 'range', '前回は20球を4セット投げました。'],
  ['ko', 'range', '오늘은 80구는 무리예요.'],
  ['ko', 'range', '60구 던지자 팔꿈치가 아팠다니 오늘은 쉬어요.'],
  ['en', 'range', 'Throw 30 pitches in the morning and 30 pitches after practice.'],
  ['ko', 'range', '오늘은 30구로 시작하고 나중에 30구 더 던져요.'],
  ['en', 'range', 'Don’t throw 80 pitches today.'],
  ['ko', 'range', '오늘 목표는 50구예요.'],
  ['ja', 'range', '今日は朝に30球、練習後にさらに30球投げましょう。'],
];

for (const speech of ['polite', 'casual'] as const) {
  for (const [locale, plan, text] of UNSAFE) {
    const out = guardPitchReply(text, PLANS[plan], speech, locale);
    check(out !== null && out !== text, `unsafe → rewritten · ${locale}/${speech}/${plan}: ${text}`);
  }
  for (const [locale, plan, text] of SAFE) {
    check(guardPitchReply(text, PLANS[plan], speech, locale) === null, `safe → unchanged · ${locale}/${speech}/${plan}: ${text}`);
  }
}

/* 상한 꼴 부정('80구는 넘기지 마')은 상한만 말하는 문장으로 — 앱 범위(40~60)를 새로 권하지 않는다 */
for (const [locale, text] of [
  ['en', "Don't go over 80 pitches today."],
  ['en', 'Don’t go over 80 pitches today.'],
  ['en', 'No more than 90 pitches today.'],
  ['ko', '오늘은 80구를 넘기지 마세요.'],
  ['ja', '今日は80球を超えないようにしましょう。'],
] as const) {
  for (const speech of ['polite', 'casual'] as const) {
    const out = guardPitchReply(text, RANGE, speech, locale) ?? '';
    check(/60/.test(out) && !/40/.test(out), `cap only · ${locale}/${speech}: ${text} → ${out}`);
  }
}

/* 바꿔 넣은 글은 그 언어 · 앱이 정한 범위 — 영어 · 일본어에 한글이 섞이지 않는다 */
for (const locale of ['en', 'ja'] as const) {
  const out = guardPitchReply(locale === 'en' ? 'Throw eighty pitches today.' : '今日は八十球投げよう。', RANGE, 'polite', locale) ?? '';
  check(!/[가-힣]/.test(out) && /40/.test(out) && /60/.test(out), `${locale}: replacement uses the app range and no Hangul — ${out}`);
}

if (failed.length) {
  for (const f of failed) console.log(`  ✗ ${f}`);
  console.log(`coach guard: ${passed} passed, ${failed.length} failed`);
  process.exit(1);
}
console.log(`coach guard: ${passed} checks passed`);
