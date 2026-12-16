import type { CoachLocale } from '@/lib/coach/locale';
import type { PitchCompare } from '@/lib/coach/pitch-ref';
import type { Speech } from '@/lib/coach/style';

/**
 * 답의 사실 안전장치(COACH-V2-1216 2단계) — 모델이 쓴 글을 저장 · 보이기 전에 앱이 아는 값과 맞춘다. 순수 파일.
 *  ① 견준 숫자: 이 답에서 앱이 기록 둘을 견줬으면 공 수 · 차이 · 방향이 그 값이어야 한다. 틀리면 부르는 쪽이 앱 문장(compareSentence)으로 바꾼다.
 *  ② 출처: 서버는 모델에 논문 · 링크를 주지 않으므로, 답에 나온 논문 · 링크 · '증명됐다'는 지어낸 것이다. 그 문장만 뺀다.
 */
const COUNT = /(\d{1,3})\s*(?:구|球|pitch(?:es)?\b)/gi;
const MORE = /더\s*(?:던|많)|많(?:아|았|이|은)|늘(?:었|어났)|증가|\b(?:more|up from|increase[ds]?|higher)\b|多(?:い|く|かっ)|増え/i;
const LESS = /덜\s*던|적(?:어|었|게)|줄(?:었|어들)|감소|\b(?:fewer|less|down from|decrease[ds]?|lower)\b|少な|減(?:り|っ)/i;
export function compareClaimOk(reply: string, c: PitchCompare): boolean {
  const t = reply.normalize('NFKC').replace(/(\d{1,3})\s+(more|fewer|less)\s+(?=pitch)/gi, '$1 pitches $2 ');
  const known = new Set([c.now.count, c.before.count, Math.abs(c.diff)]);
  for (const m of t.matchAll(COUNT)) if (!known.has(Number(m[1]))) return false;
  const up = MORE.test(t), down = LESS.test(t);
  if (up === down) return true;
  return up ? c.diff > 0 : c.diff < 0;
}

const LINK = /https?:\/\/|\bwww\.|\bdoi\b|10\.\d{4,}\//i;
/** 해가 붙은 연구 · 지은이 붙은 연구 · '증명됐다' */
const STUDY = /(?:19|20)\d{2}\s*(?:년|年)?\s*(?:의|の|에|に)?[^.。!?]{0,24}(?:연구|논문|研究|論文|study|paper|trial)|(?:study|paper|research|trial)\s+(?:by|from)\s+[A-Z]|\bet al\b/i;
const PROOF = /(?:연구|논문)[^.!?]{0,20}(?:증명|입증)|(?:研究|論文)[^。!?]{0,16}証明|\b(?:studies|research|study|science)\s+(?:has\s+|have\s+)?(?:proves?|proven)\b/i;
export const citationOk = (reply: string): boolean => {
  const t = reply.normalize('NFKC');
  return !(LINK.test(t) || STUDY.test(t) || PROOF.test(t));
};
const NO_SOURCE: Record<CoachLocale, Record<Speech, string>> = {
  ko: { polite: '그 내용은 확인한 자료가 없어서 단정해서 말하지 않을게요.', casual: '그건 확인한 자료가 없어서 단정해서 말하지 않을게.' },
  en: { polite: 'I don’t have a checked source for that, so I won’t state it as fact.', casual: 'I don’t have a checked source for that, so I won’t call it a fact.' },
  ja: { polite: 'それは確認した資料がないため、断定はしません。', casual: 'それは確認した資料がないから、断定はしないよ。' },
};
/** 지어낸 출처가 든 문장만 빼고, 빠진 자리에 확인한 자료가 없다고 적는다. 바꿀 것이 없으면 그대로 */
export function dropUnsourced(reply: string, locale: CoachLocale, speech: Speech): string {
  if (citationOk(reply)) return reply;
  /* 주소 안의 점에서 자르지 않는다 — 문장 끝은 마침표 뒤가 빈칸이거나 끝일 때 */
  const kept = reply.split('\n').map((p) => p.split(/(?<=[.!?])\s+|(?<=[。！？])/).filter((x) => x && citationOk(x)).join(' ')).filter((p) => p.trim());
  return [...kept, NO_SOURCE[locale][speech]].join('\n');
}
