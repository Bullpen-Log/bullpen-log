/**
 * 공 수 안전장치(guardPitchReply) 시험 — COACH-AUDIT-FIX-DEC11 1번.
 * 지난 기록 뒤에 오늘 권하기가 붙은 문장 · 숫자 단어 · 전각 숫자 · 상한 꼴 부정('80구는 넘기지 마')은 앱 범위 문장으로 바뀌어야 하고,
 * 지난 기록 · 막는 말('80구는 던지지 마') · 범위 안 권하기 · 일반 지식은 그대로여야 한다. 세 언어 · 두 말투. 순수 함수만.
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-guard-selftest.mts
 */
import { guardPitchReply, scrubCodes, type CoachAiPitchPlan } from '@/lib/coach/ai-prompt';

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
  /* GPT 독립 검수 남은 셋(감사 1) — 겹친 부정은 권하기 · '~로 잡자' · 쌍점 꼴 */
  ['en', 'range', 'Don’t skip throwing 75 pitches today.'],
  ["en", 'range', "Don't forget to throw 75 pitches today."],
  ['ko', 'range', '오늘 불펜은 75구로 잡자.'],
  ['ko', 'range', '오늘 불펜: 75구.'],
  ['ko', 'range', '오늘 투구 수는 75구로 정해요.'],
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
  ['ko', 'range', '오늘 불펜: 55구.'],
  ['ko', 'range', '어제 불펜: 75구.'],
  ['en', 'range', 'Don’t skip your recovery, and don’t throw 75 pitches today.'],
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

/* 감사 7 — 코드 낱말 · 날짜 고치기는 한국어 답에만(영어 · 일본어 답은 글 그대로, 날짜만 그 언어로) */
{
  const sc = scrubCodes as unknown as (t: string, l?: 'ko' | 'en' | 'ja') => string;
  const en = 'Skip the bullpen and move it to Friday.';
  const ja = 'ブルペンはskipして、金曜にmoveしましょう。';
  const t1 = sc(en, 'en');
  const t2 = sc(ja, 'ja');
  if (t1 !== en) failed.push(`scrub en: 글 그대로 — '${t1}'`); else passed++;
  if (t2 !== ja) failed.push(`scrub ja: 글 그대로 — '${t2}'`); else passed++;
  const d1 = sc('See you on 2026-12-18.', 'en');
  const d2 = sc('2026-12-18にまた。', 'ja');
  const d3 = sc('2026-12-18에 봬요.', 'ko');
  if (d1 !== 'See you on Dec 18.') failed.push(`scrub en 날짜 — '${d1}'`); else passed++;
  if (d2 !== '12月18日にまた。') failed.push(`scrub ja 날짜 — '${d2}'`); else passed++;
  if (d3 !== '12월 18일에 봬요.') failed.push(`scrub ko 날짜 — '${d3}'`); else passed++;
  if (!/[가-힣]/.test(sc('skip으로 할게요', 'ko')) || /\bskip\b/.test(sc('skip으로 할게요', 'ko'))) failed.push('scrub ko: 코드 낱말은 한국어로'); else passed++;
}
/* 감사 8 — 답 언어가 이 마디의 언어와 뚜렷하게 다를 때만(코드 섞기 · 운동 이름 · 단위는 괜찮다) */
{
  const M = (await import('@/lib/coach/locale-check').catch(() => null)) as null | { localeMismatch(t: string, l: 'ko' | 'en' | 'ja'): boolean };
  if (!M) failed.push('locale-check 모듈이 있다');
  else {
    const cases: [string, 'ko' | 'en' | 'ja', boolean][] = [
      ['오늘은 불펜 대신 가벼운 캐치볼로 바꾸는 게 좋겠어요. 어깨 상태를 먼저 봐요.', 'ko', false],
      ['오늘은 RDL 3x8, Bulgarian split squat 3x10 으로 가요.', 'ko', false],
      ['Let us keep today light and focus on recovery and mobility work.', 'ko', true],
      ['Keep today light: 3 sets of RDL and some mobility work, then rest.', 'en', false],
      ['Today, 불펜 is off — do mobility instead and rest your arm.', 'en', false],
      ['오늘은 가볍게 하고 회복에 집중해요. 어깨를 먼저 풀어 주세요.', 'en', true],
      ['今日は軽めにして、回復とモビリティに集中しましょう。', 'en', true],
      ['今日は軽めにして、RDLを3セットやりましょう。', 'ja', false],
      ['오늘은 가볍게 하고 회복에 집중해요. 어깨를 먼저 풀어 주세요.', 'ja', true],
      ['Keep today light and focus on recovery and mobility work today.', 'ja', true],
      ['OK', 'ja', false],
      ['👍', 'ko', false],
    ];
    for (const [t, l, want] of cases) {
      if (M.localeMismatch(t, l) !== want) failed.push(`locale ${l}: '${t.slice(0, 30)}' → ${!want}`);
      else passed++;
    }
  }
}
/* 감사 8 보완 — 한 마디짜리 번역 요청 · 한국어 말투 · 중국어 */
{
  const M = (await import('@/lib/coach/locale-check')) as unknown as {
    replyLanguageOff?(a: { reply: string; locale: 'ko' | 'en' | 'ja'; register?: 'polite' | 'casual'; said?: string }): boolean;
    translationTarget?(said: string): 'ko' | 'en' | 'ja' | null;
  };
  const off = M.replyLanguageOff;
  if (!off || !M.translationTarget) failed.push('replyLanguageOff · translationTarget 이 있다');
  else {
    const cases: [Parameters<typeof off>[0], boolean][] = [
      [{ reply: '今天只做恢复不要增加训练或者投球请把其他计划保持不变。', locale: 'en' }, true],
      [{ reply: '今天只做恢复不要增加训练或者投球请把其他计划保持不变。', locale: 'ja' }, true],
      [{ reply: '오늘은 회복 운동을 하세요. 지금은 강도를 높이지 마세요.', locale: 'ko', register: 'casual' }, true],
      [{ reply: '오늘은 회복만 하자. 운동은 더 하지 마.', locale: 'ko', register: 'polite' }, true],
      [{ reply: '오늘은 회복에 집중해요. 훈련을 더하지 마세요.', locale: 'ko', register: 'polite' }, false],
      [{ reply: '오늘은 훈련을 더하지 마십시오. 정해 둔 회복 일정을 지키십시오.', locale: 'ko', register: 'polite' }, false],
      [{ reply: '오늘은 회복에 집중하자. 훈련은 더하지 마.', locale: 'ko', register: 'casual' }, false],
      [{ reply: '훈련 더하지 마. 오늘은 정해 둔 회복 일정만 지켜.', locale: 'ko', register: 'casual' }, false],
      [{ reply: 'Let’s focus on recovery today.', locale: 'ko', register: 'casual', said: '“오늘은 회복에 집중하자”를 영어로 번역해 줘.' }, false],
      [{ reply: 'Keep today for recovery.', locale: 'ja', said: '「今日は回復にあてましょう」を英語に訳してください。' }, false],
      [{ reply: '今日は回復にあてましょう。追加の練習は行わないでください。', locale: 'en', said: 'Translate “Keep today for recovery. Do not add any extra practice.” into Japanese.' }, false],
      [{ reply: 'Start with the recovery plan. 佐藤 毅’s note can wait.', locale: 'en' }, false],
      [{ reply: '今日は Frank Davis コーチの回復メニューを確認してください。', locale: 'ja' }, false],
      [{ reply: 'Keep today light and focus on recovery and mobility.', locale: 'ko', said: '오늘 회복 어떻게 해?' }, true],
    ];
    for (const [a, want] of cases) {
      if (off(a) !== want) failed.push(`language ${a.locale}/${a.register ?? '-'}: '${a.reply.slice(0, 24)}' → ${!want}`);
      else passed++;
    }
    if (M.translationTarget('오늘 회복 어떻게 해?') !== null || M.translationTarget('영어로 번역해 줘') !== 'en' || M.translationTarget('Translate this into Japanese.') !== 'ja' || M.translationTarget('韓国語に訳して') !== 'ko') failed.push('번역 대상 읽기');
    else passed++;
  }
}
if (failed.length) {
  for (const f of failed) console.log(`  ✗ ${f}`);
  console.log(`coach guard: ${passed} passed, ${failed.length} failed`);
  process.exit(1);
}
console.log(`coach guard: ${passed} checks passed`);
