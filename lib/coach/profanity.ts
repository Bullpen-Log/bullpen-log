import type { CoachLocale } from '@/lib/coach/locale';

/**
 * 코치 답의 욕 · 욕처럼 들리는 말 찾기(2026-12-11, docs/designs/2026-12-10-coach-voice-localization.md 3절 · docs/work-orders/coach-final-dec11.md 4절) — 순수 파일.
 * 거친 코칭(김강단)에서도 세 언어 모두 욕 · 초성 · 별표나 철자 · 발음을 바꾼 욕 · 완곡한 욕 · 상대를 욕하는 호칭은 금지다. 지시문(lib/coach/style.ts)이 먼저 막고,
 * 이 찾기는 뒤를 받친다 — 찾으면 한 번 다시 쓰게 하고(lib/coach/ai.ts), 그래도 있으면 정해진 답으로 바꾼다. 거친 명령형('핑계는 집어치워' · 'Cut the excuses' ·
 * '始めろ')은 욕이 아니다. 답 언어와 다른 언어의 욕도 찾는다(섞여 나올 수 있다). 걸리면 비용이 한 번 더 들 뿐이라 애매하면 찾는 쪽으로 둔다.
 */
const KO =
  /시발|씨발|씨빨|씨바(?!견)|시바(?!견)|ㅅㅂ|ㅆㅂ|ㅂㅅ|ㅄ|병신|븅신|빙신|좆|존나|졸라|ㅈㄴ|개새|새끼(?!\s*(?:손가락|발가락))|썅|쌍놈|염병|지랄|ㅈㄹ|미친\s*(?:놈|년|새끼)|꺼져|닥치|닥쳐|엿\s*먹|젠장|빌어먹|[시씨]\s*[Xx×]|십새|니미|느금|애미|멍청|등신|한심|찌질|루저|게으름뱅이|게을러\s*(?:터|빠)|머저리|얼간이|바보(?!\s*같은\s*(?:질문|생각))/g;
/* 띄어 쓰거나 점 · 별표를 끼운 욕('씨 발' · '병.신') — 글자 사이 구두점 · 빈칸을 지우고 한 번 더 본다 */
const KO_SQUASHED = /시발|씨발|ㅅㅂ|ㅆㅂ|병신|존나|개새끼/g;
const EN =
  /\bf+[\W_]*u+[\W_]*c+[\W_]*k+|\bf[*@#!_-]+c?k|\bfck|\bfuk|\bfrick(?:in|ing)?\b|\bfreak(?:in|ing)\b|\bsh[i!1*]t|\bbullsh|\bb[i!1*]tch|\bdamn|\bdammit|\bhell\b|\bcrap|\bass(?:hole)?\b|\bbastard|\bdick\b|\bpiss|\bscrew (?:this|that|it|you)\b|\bwtf\b|\bstfu\b|\bgod ?dam|\bmotherf|\bloser\b|\bidiot|\bmoron|\bstupid\b|\bshut up\b|\bpathetic\b|\bdumb(?:ass)?\b(?![\s-]*bell)|\byou(?:[’']re| are)?\s+(?:so\s+|such a\s+|just\s+)?(?:lazy|useless|worthless)\b/gi;
const JA =
  /クソ|くそ(?!真面目)|糞|ちくしょう|チクショウ|畜生|ふざけんな|ぶっ殺|殺す|死ね|しね(?=[。！!、\s]|$)|バカ|ばか|馬鹿|アホ|あほ|てめえ|てめぇ|テメエ|貴様|きさま|お前|おまえ|カス|ボケ|クズ|黙れ|だまれ|うざい|ウザい|キモい|きもい/g;

/** 찾은 말(겹치면 하나) — 없으면 빈 목록 */
export function profanityIn(text: string, locale: CoachLocale = 'ko'): string[] {
  void locale;
  if (!text) return [];
  const found = new Set<string>();
  for (const re of [KO, EN, JA]) for (const m of text.matchAll(re)) {
    // 기능 상태를 서술한 그 한 단어만 제외한다. 같은 답의 다른 명령형은 계속 검사한다.
    if (m[0] === '꺼져' && /(?:기능|기억|알림|설정|옵션|스위치)(?:이|가|은|는)?\s*(?:(?:현재|지금)\s*)?$/.test(text.slice(0, m.index)) &&
        /^\s*있/.test(text.slice(m.index + 2))) continue;
    found.add(m[0].toLowerCase());
  }
  const squashed = text.replace(/[\s.·*_~!?,\-]+/g, '');
  for (const m of squashed.matchAll(KO_SQUASHED)) found.add(m[0]);
  return [...found];
}
