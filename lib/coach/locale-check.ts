import type { CoachLocale } from '@/lib/coach/locale';

/**
 * 답 언어 맞추기(2026-12-11 COACH-AUDIT-FIX 8 · 결정 D8) — 이 마디의 언어와 뚜렷하게 다른 답만 잡는다. 순수 함수.
 * 코드 섞기(한국어 답 속 운동 이름 'RDL' · 영어 답 속 '불펜' 한 낱말) · 짧은 답 · 이모지는 그대로 둔다 — 글자 수가 충분하고 한 문자가 압도할 때만.
 * 잡히면 한 번 다시 쓰게 하고, 그래도 다르면 그 언어의 정해진 답(lib/coach/ai.ts). 말투(존댓말 · 반말) 판정은 하지 않는다(실제 모델 평가 몫 — scripts/coach-locale-live.mts).
 */
const MIN_LETTERS = 16;

function counts(text: string) {
  let hangul = 0;
  let kana = 0;
  let han = 0;
  let latin = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if ((c >= 0xac00 && c <= 0xd7a3) || (c >= 0x1100 && c <= 0x11ff) || (c >= 0x3130 && c <= 0x318f)) hangul++;
    else if ((c >= 0x3040 && c <= 0x30ff) || (c >= 0x31f0 && c <= 0x31ff) || (c >= 0xff66 && c <= 0xff9f)) kana++;
    else if (c >= 0x4e00 && c <= 0x9fff) han++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) latin++;
  }
  return { hangul, kana, han, latin, letters: hangul + kana + han + latin };
}

export function localeMismatch(text: string, locale: CoachLocale): boolean {
  const n = counts(text);
  if (n.letters < MIN_LETTERS) return false;
  const share = (x: number) => x / n.letters;
  if (locale === 'ko') return n.hangul === 0 || share(n.hangul) < 0.2;
  /* ja — 일본어 글은 가나가 있다(한자만이면 중국어) */
  if (locale === 'ja') return n.kana === 0 || n.hangul > n.kana || share(n.kana + n.han) < 0.2;
  /* en — 한글 · 가나 · 한자가 글자의 30% 넘게면 다른 언어(이름 · 짧은 인용은 그대로) */
  return share(n.hangul + n.kana + n.han) > 0.3;
}

/**
 * 이 마디의 사용자 말이 다른 언어로 옮겨 달라는 것인가(2026-12-11 감사 8 보완) — 그 마디에만 그 언어 답을 받는다(계정 언어 · 말투는 바꾸지 않는다).
 * 분명한 꼴만: '영어로 번역 · 옮겨 · 바꿔', '英語に訳して', 'translate … into Japanese', 'in English'.
 */
const TARGETS: [CoachLocale, RegExp][] = [
  ['en', /(?:영어|英語|english)\s*(?:로|으로|に|で)?\s*(?:번역|옮겨|바꿔|말해|써|訳|翻訳|書い|言い|して)|(?:translate|put)\b[\s\S]*?\b(?:in)?to\s+english|\bin\s+english\b/i],
  ['ja', /(?:일본어|日本語|japanese)\s*(?:로|으로|に|で)?\s*(?:번역|옮겨|바꿔|말해|써|訳|翻訳|書い|言い|して)|(?:translate|put)\b[\s\S]*?\b(?:in)?to\s+japanese|\bin\s+japanese\b/i],
  ['ko', /(?:한국어|韓国語|korean)\s*(?:로|으로|に|で)?\s*(?:번역|옮겨|바꿔|말해|써|訳|翻訳|書い|言い|して)|(?:translate|put)\b[\s\S]*?\b(?:in)?to\s+korean|\bin\s+korean\b/i],
];
export function translationTarget(said: string): CoachLocale | null {
  for (const [l, re] of TARGETS) if (re.test(said)) return l;
  return null;
}

/* 한국어 문장 끝 — 존댓말(요 · 니다 · 십시오 …) · 반말(자 · 마 · 해 · 야 · 지 …). 분명한 끝만 센다 */
const KO_POLITE_END = /(?:요|니다|니까|십시오|시오|세요|죠)$/;
const KO_CASUAL_END = /(?:자|마|해|야|어|아|지|게|네|냐|라|렴|봐|줘|돼|래|걸|군|구나|거든|잖아|다)$/;
function koRegisterOf(reply: string): { polite: number; casual: number } {
  let polite = 0;
  let casual = 0;
  for (const raw of reply.split(/[.!?。！？\n]+/)) {
    const t = raw.replace(/[\s"'”’)\]~…]+$/u, '');
    if (!/[가-힣]$/.test(t)) continue;
    if (KO_POLITE_END.test(t)) polite++;
    else if (KO_CASUAL_END.test(t)) casual++;
  }
  return { polite, casual };
}

/**
 * 답을 다시 쓰게 할 만큼 뚜렷하게 어긋났나 — 언어(번역 요청이면 그 언어도 받는다), 한국어면 고른 말투(모든 문장이 다른 말투일 때만).
 */
export function replyLanguageOff(a: { reply: string; locale: CoachLocale; register?: 'polite' | 'casual'; said?: string }): boolean {
  const target = a.said ? translationTarget(a.said) : null;
  if (target && target !== a.locale) return localeMismatch(a.reply, a.locale) && localeMismatch(a.reply, target);
  if (localeMismatch(a.reply, a.locale)) return true;
  if (a.locale !== 'ko' || !a.register) return false;
  const r = koRegisterOf(a.reply);
  if (r.polite + r.casual < 2) return false;
  return a.register === 'polite' ? r.polite === 0 : r.casual === 0;
}
