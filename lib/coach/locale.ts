/**
 * 코치 언어(2026-12-11, docs/work-orders/coach-final-dec11.md 2절 · docs/designs/2026-12-10-coach-voice-localization.md 1절) — 순수 파일.
 * 한국어 · 미국 영어 · 일본어. 앱이 알려 준 언어(iOS 앱 언어 — 사용자가 기기 · 앱 설정에서 고른 언어)가 이기고, 모르면 이 계정에 마지막으로
 * 저장된 언어(앱이 알려 줄 때마다 서버가 남긴다 — 앱 밖에서 보내는 알림용), 그것도 없으면 지금 앱 화면 언어인 한국어.
 * 나라 · 시간대 · 이름 · 위치로 언어를 짐작하지 않는다. 언어를 바꿔도 코치 · 말투 · 강한 표현 · 대화는 그대로다(코치는 id 로만 가른다).
 */
export const COACH_LOCALES = ['ko', 'en', 'ja'] as const;
export type CoachLocale = (typeof COACH_LOCALES)[number];
export const DEFAULT_COACH_LOCALE: CoachLocale = 'ko';

export const isCoachLocale = (v: unknown): v is CoachLocale => typeof v === 'string' && (COACH_LOCALES as readonly string[]).includes(v);

/** 앱이 알려 준 언어 표기(BCP 47 — 'ja-JP' · 'en_US' · 'ko') → 코치 언어. 지원 밖이거나 모양이 틀리면 null */
export function coachLocaleOf(tag: unknown): CoachLocale | null {
  if (typeof tag !== 'string') return null;
  const m = /^([A-Za-z]{2})(?:[-_][A-Za-z0-9]{1,8})*$/.exec(tag.trim());
  if (!m) return null;
  const lang = m[1].toLowerCase();
  return isCoachLocale(lang) ? lang : null;
}

/** 이번에 쓸 언어 — 앱 언어 → 저장된 언어 → 한국어 */
export function resolveCoachLocale(appTag: unknown, saved: unknown): CoachLocale {
  return coachLocaleOf(appTag) ?? (isCoachLocale(saved) ? saved : DEFAULT_COACH_LOCALE);
}
