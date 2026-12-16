/**
 * COACH-V2-5000-R1 14번 — 코치 넷 × 말투 둘 × 언어 셋에서 같은 사실 · 같은 안전. 모델이 숫자를 뒤바꿔 말해도 앱 문장으로 바로잡히고, 그 문장의 언어 · 말투가 맞는지.
 * 실제 서버 동작 · 격리 DB · 가짜 제공자 — 말의 자연스러움은 사람이 본다(모델 검증 아님).
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-v2-style-selftest.mts
 */
import { makeLedger } from './coach-v2-ledger.mts';
import * as H from './coach-v2-harness.mts';
const { scenario, check, finish } = makeLedger('coach-v2-style-selftest', 'server-stub-model');
const { seedAthlete, log, mainOf, sendTo, replyOf, cardsOf, tool, say, provider, day, closeDb, raw } = H;
const ASK = { ko: '어제 불펜이랑 그 전 거 비교해줘', en: 'Compare yesterday’s bullpen with the one before', ja: '昨日のブルペンを前回と比べて' } as const;
const WRONG = {
  ko: { polite: '이번에는 28구, 저번엔 30구였어요. 구속도 올랐어요.', casual: '이번에는 28구, 저번엔 30구였어. 구속도 올랐어.' },
  en: { polite: 'You threw 28 pitches this time and 30 pitches last time. Your velocity went up too.', casual: 'You threw 28 pitches this time and 30 pitches last time. Your velocity went up too.' },
  ja: { polite: '今回は28球で、前回は30球でした。球速も上がりました。', casual: '今回は28球で、前回は30球だったよ。球速も上がったよ。' },
} as const;
const HANGUL = /[가-힣]/, KANA = /[ぁ-んァ-ン]/;
const tone = (t: string, l: string, s: string) => (l === 'ko' ? (s === 'polite' ? /요[.!]/.test(t) : /[어아야지][.!]/.test(t) && !/요[.!]/.test(t)) : l === 'ja' ? (s === 'polite' ? /(?:です|ます|ました)。/.test(t) : !/(?:です|ます|ました)。/.test(t)) : true);
const seen: Record<string, Set<string>> = { ko: new Set(), en: new Set(), ja: new Set() };
let n = 0;
for (const coach of ['ai', 'kang', 'park', 'choi'] as const)
  for (const speech of ['polite', 'casual'] as const)
    for (const lang of ['ko', 'en', 'ja'] as const) {
      n += 1;
      await scenario({ id: `STYLE-${300 + n}`, family: 'STYLE', fixture: `${coach}, ${speech}, bullpens 30 and 28`, locale: lang, trigger: 'model swaps the two counts and adds a velocity claim', expected: 'the same 30, 28 and +2 in the right language and register, no velocity claim', writes: 0, forbidden: 'a persona, tone or language changing the facts' }, async () => {
        const id = await seedAthlete({ style: { coach, speech: { [coach]: speech } } });
        await log(id, 1, '불펜', 30);
        await log(id, 8, '불펜', 28);
        const main = await mainOf(lang);
        provider.reset();
        provider.queue(tool('compare_pitches', { which: 'date', date: day(1), type: '불펜', pick: null, againstDate: null }), say(WRONG[lang][speech]), say(WRONG[lang][speech]));
        const r = await sendTo(main, ASK[lang], { lang });
        const t = replyOf(r) ?? '';
        seen[lang].add(`${speech}:${t}`);
        const script = lang === 'ko' ? HANGUL.test(t) : lang === 'ja' ? KANA.test(t) && !HANGUL.test(t) : !HANGUL.test(t) && !KANA.test(t);
        const facts = /30/.test(t) && /28/.test(t) && !/velocity|구속|球速/i.test(t) && t !== WRONG[lang][speech];
        return { ok: script && facts && tone(t, lang, speech) && cardsOf(r).length === 0, actual: t };
      });
    }
check(seen.ko.size === 2 && seen.ja.size === 2 && seen.en.size <= 2, `one sentence per language and register, whoever the coach is (${seen.ko.size}, ${seen.en.size}, ${seen.ja.size})`);
check((await raw.pitchLog.count()) === n * 2, 'no record was written');
await closeDb().catch(() => {});
finish(`isolated ${H.realPg ? 'PostgreSQL' : 'PGlite'} + mock provider — wording quality is not judged here`);
