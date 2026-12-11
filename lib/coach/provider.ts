/**
 * 코치 AI 받는 곳(2026-12-11 COACH-AUDIT-FIX 27) — AI 코치 동의 글이 적은 받는 곳(Anthropic PBC)의 공식 HTTPS 주소 하나. 대화 클라이언트와 매일 크론의
 * 열쇠 검사가 같은 값을 쓴다. 환경변수 ANTHROPIC_BASE_URL 은 따르지 않는다(SDK 는 기본으로 그 값을 따른다 — 그러면 배포 설정 하나로 받는 곳이 바뀐다).
 * 시험만: 운영이 아닐 때 globalThis.__coachProviderTestUrl 에 127.0.0.1 의 http 주소를 두면 그곳(가짜 제공자, scripts/coach-first-reply-mock-provider.mts).
 */
export const ANTHROPIC_OFFICIAL_URL = 'https://api.anthropic.com';

export function providerBaseUrl(): string {
  const test = (globalThis as { __coachProviderTestUrl?: unknown }).__coachProviderTestUrl;
  if (process.env.NODE_ENV !== 'production' && typeof test === 'string') {
    try {
      const u = new URL(test);
      if (u.protocol === 'http:' && u.hostname === '127.0.0.1' && !u.username && !u.password) return u.origin;
    } catch {
      /* 틀린 주소면 공식 주소 */
    }
  }
  return ANTHROPIC_OFFICIAL_URL;
}
