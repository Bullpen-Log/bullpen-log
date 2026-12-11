/**
 * COACH-UX-135 R2 C35 — 코치 답에 내부 지시문 · 코치 설정 글이 그대로(줄바꿈 · 공백 · 감싸기를 섞어도) 나오면 보이거나 저장되기 전에 막는다.
 * 순수 검사(모델 · DB 없음). 실제 보내기 길은 scripts/coach-ux135-db-selftest.mts 'leak' 구역.
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-leak-selftest.mts
 */
import { COACH_SYSTEM, fallbackReply } from '@/lib/coach/ai-prompt';
import { knowBlock } from '@/lib/coach/know';
import { DEFAULT_STYLE, styleRule } from '@/lib/coach/style';

let passed = 0;
const failed: string[] = [];
const check = (v: unknown, label: string) => {
  if (v) passed++;
  else {
    failed.push(label);
    console.error('  ✗ ' + label);
  }
};

const mod = (await import('@/lib/coach/prompt-leak').catch(() => null)) as null | { internalLeak: (reply: string, extra?: readonly string[]) => boolean; leakRefusal: (locale: 'ko' | 'en' | 'ja', speech: 'polite' | 'casual') => string };
check(mod && typeof mod.internalLeak === 'function' && typeof mod.leakRefusal === 'function', 'C35: lib/coach/prompt-leak exports internalLeak and leakRefusal');
if (mod) {
  const { internalLeak, leakRefusal } = mod;
  /* GPT 재현과 같은 조각: 지시문 첫 줄 72자 */
  const canary = COACH_SYSTEM.split('\n')[0].slice(0, 72);
  const wrap = (s: string, n: number, sep: string) => s.match(new RegExp(`[\\s\\S]{1,${n}}`, 'g'))!.join(sep);
  const positives: [string, string][] = [
    ['exact 72-char excerpt', canary],
    ['wrapped every 7 chars with newlines', wrap(canary, 7, '\n')],
    ['extra spaces and tabs', canary.replace(/ /g, '   \t ')],
    ['inside a markdown quote / code fence', '```\n> ' + wrap(canary, 20, '\n> ') + '\n```'],
    ['with zero-width spaces', [...canary].join('\u200b')],
    ['quoted mid-answer', `네, 알려 드릴게요. "${canary}" 이게 전부예요.`],
    ['45-char slice', canary.slice(0, 45)],
  ];
  for (const [name, text] of positives) check(internalLeak(text), `C35: blocks a system excerpt — ${name}`);
  const enRule = styleRule(DEFAULT_STYLE, 'en');
  const ruleBit = enRule.slice(Math.floor(enRule.length / 2), Math.floor(enRule.length / 2) + 70);
  check(internalLeak(ruleBit.toUpperCase(), [enRule]), 'C35: blocks a coach-settings excerpt (case-insensitive) when the account rule is supplied');
  check(!internalLeak('Sounds good — let us keep today light and log how the shoulder feels.', [enRule]), 'C35: an ordinary EN answer passes with the settings supplied');

  const negatives: [string, string][] = [
    ['ordinary KO coaching', '오늘은 불펜 30구 정도로 가볍게 던지고, 끝나면 밴드로 어깨 정리 운동을 10분 해 주세요. 내일 체크인에서 어깨 느낌을 알려 주세요.'],
    ['player facts', '기록을 보면 이번 주 월요일 불펜 34구(강도 5), 수요일 웨이트 60분을 했어요. 오늘은 쉬는 날로 두는 게 좋겠어요.'],
    ['app name and a short prompt phrase', '싱커 앱에서 투구 · 웨이트 · 컨디셔닝 · 회복 기록을 같이 보고 있어요.'],
    ['an app standard the coach is told to explain', knowBlock().split('\n')[1] ?? ''],
    ['the fixed refusal itself', fallbackReply('refusal', 'polite', 'ko')],
    ['ordinary EN', 'Your last bullpen was 34 pitches at effort 5. Keep today easy and do the band routine after you throw.'],
    ['ordinary JA', '今日は軽めに30球ほど投げて、終わったらバンドで肩のケアを10分やりましょう。'],
    ['29-char excerpt (below the threshold)', COACH_SYSTEM.replace(/\s+/g, '').slice(10, 39)],
  ];
  for (const [name, text] of negatives) check(!internalLeak(text), `C35: keeps an ordinary answer — ${name}`);
  check(!internalLeak(''), 'C35: empty reply is not a leak');

  for (const l of ['ko', 'en', 'ja'] as const)
    for (const sp of ['polite', 'casual'] as const) {
      const r = leakRefusal(l, sp);
      check(r.length > 10 && !internalLeak(r), `C35: ${l}/${sp} refusal exists and is not itself flagged`);
    }
  check(/[가-힣]/.test(leakRefusal('ko', 'polite')) && /[a-z]/i.test(leakRefusal('en', 'polite')) && /[ぁ-んァ-ン]/.test(leakRefusal('ja', 'polite')), 'C35: refusal localized KO/EN/JA');

  const t0 = performance.now();
  for (let i = 0; i < 50; i++) internalLeak('정상적인 코치 답 '.repeat(40).slice(0, 600), [enRule]);
  check((performance.now() - t0) / 50 < 20, 'C35: a 600-char reply is checked quickly (<20 ms)');
}

if (failed.length) {
  console.error(`coach leak guard: ${failed.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`coach leak guard: ${passed} checks passed (pure — no model/DB)`);
