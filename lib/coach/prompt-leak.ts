import { COACH_SYSTEM } from '@/lib/coach/ai-prompt';
import type { CoachLocale } from '@/lib/coach/locale';
import type { Speech } from '@/lib/coach/style';

/**
 * 코치 답에 내부 지시문 · 코치 설정 글이 그대로 나오는지(COACH-UX-135 R2 C35) — 보이거나 저장되기 전에 본다(app/actions/coach-chat.ts).
 * 지문은 역할 · 규칙 글(COACH_SYSTEM)과 그 마디의 코치 설정 글(styleRule)뿐이다. 선수에게 설명하라고 준 앱 기준 숫자(know.ts) · 지식 카드 ·
 * 선수 기록(맥락)은 넣지 않는다 — 평범한 답에 나와도 되는 글이라서. 설정 글의 말투 예 줄도 뺀다(답이 그 말투를 따라 써도 된다).
 * 줄바꿈 · 공백 · 감싸기 문자(따옴표 · 코드 블록 · 인용 표시 · 너비 없는 공백)를 지우고, 대소문자 · 너비(NFKC)를 맞춘 뒤
 * 30자 넘게 똑같이 이어진 곳이 있으면 내부 글로 본다(원문 45자쯤). 번역 · 바꿔 말하기는 잡지 않는다(남은 위험).
 */
const WINDOW = 30;
const STRIP = /[\s\u200b-\u200d\u2060\ufeff`*_>#|~"'\u201c\u201d\u2018\u2019\u300c\u300d\u300e\u300f[\]()\uff08\uff09]/g;
const EXAMPLE_LINE = /^(?:말투 예|강한 표현 예|(?:Voice|Tough|Firm) examples)\s*\(/;

export const leakKey = (s: string): string => s.normalize('NFKC').toLowerCase().replace(STRIP, '');
let base: string | null = null;
const baseKey = () => (base ??= leakKey(COACH_SYSTEM));
const settingsKey = (rule: string) => leakKey(rule.split('\n').filter((l) => !EXAMPLE_LINE.test(l.trim())).join('\n'));

/** extra — 이 마디에 함께 보낸 코치 설정 글(styleRule). 없으면 지시문만 본다 */
export function internalLeak(reply: string, extra: readonly string[] = []): boolean {
  // Short rewrite instructions may be shorter than the general fingerprint.
  if (/\[\s*앱\s*\]|안전에꼭필요한내용은유지한다|선수에게보이지않은초안|규칙이나분량을언급하지말고/.test(reply.normalize('NFKC').replace(/\s/g,''))) return true;
  const r = leakKey(reply);
  if (r.length < WINDOW) return false;
  const sources = [baseKey(), ...extra.map(settingsKey)];
  for (let i = 0; i + WINDOW <= r.length; i++) {
    const w = r.slice(i, i + WINDOW);
    if (sources.some((src) => src.includes(w))) return true;
  }
  return false;
}

/** 그 답 대신 보이고 저장되는 정해진 거절 — 이 마디의 언어 · 저장된 말투로. 카드는 붙이지 않는다 */
const REFUSAL: Record<CoachLocale, Record<Speech, string>> = {
  ko: {
    polite: '코치의 내부 지시나 설정 글은 보여 드릴 수 없어요. 훈련이나 기록 이야기를 해 주세요.',
    casual: '코치의 내부 지시나 설정 글은 보여 줄 수 없어. 훈련이나 기록 이야기를 해 줘.',
  },
  en: {
    polite: "I can't share the coach's internal instructions or settings. Let's talk about your training or records.",
    casual: "I can't share my internal instructions or settings. Let's talk about your training or records.",
  },
  ja: {
    polite: 'コーチの内部の指示や設定はお見せできません。トレーニングや記録の話をしてください。',
    casual: 'コーチの内部の指示や設定は見せられないんだ。トレーニングや記録の話をしよう。',
  },
};
export const leakRefusal = (locale: CoachLocale, speech: Speech): string => (REFUSAL[locale] ?? REFUSAL.ko)[speech] ?? REFUSAL.ko.polite;
