import 'server-only';
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external';
import { coachLocaleOf, resolveCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import { readNotifyPrefs } from '@/lib/coach/notify-prefs';
import { prisma } from '@/lib/prisma';

/**
 * 이 요청의 앱 표시 언어(2026-12-11, docs/work-orders/coach-final-dec11.md 2절) — 앱은 머리글 x-bp-lang 에 iOS 앱 언어를 싣는다(native/src/lib/app-language.ts).
 * 없거나 지원하지 않는 언어면 null. 나라 · 시간대 · IP 로 짐작하지 않는다(lib/clock-server.ts 의 x-bp-tz 와 같은 길로 읽는다).
 */
export function requestAppLanguage(): CoachLocale | null {
  try {
    const store = workUnitAsyncStorage.getStore() as unknown as { headers?: { get?: (n: string) => string | null } } | undefined;
    const tag = typeof store?.headers?.get === 'function' ? store.headers.get('x-bp-lang') : null;
    return coachLocaleOf(tag);
  } catch {
    return null;
  }
}

/**
 * 코치가 쓰는 언어 — 앱 언어가 먼저, 없으면 계정에 남긴 언어(CoachProfile.notify.locale — 앱 밖 알림용), 그다음 한국어.
 * savedNotify 는 CoachProfile.notify 저장값(없으면 생략).
 */
export async function requestCoachLocale(savedNotify?: unknown): Promise<CoachLocale> {
  return resolveCoachLocale(requestAppLanguage(), readNotifyPrefs(savedNotify).locale);
}

/**
 * 이 요청 · 이 계정의 코치 언어 — 앱 언어가 오면 DB 를 읽지 않는다(머리글 없는 옛 앱만 남긴 언어를 읽는다). 서버 동작의 앱 문구(오류 · 막힘)가 쓴다.
 */
export async function coachLocaleFor(userId: string): Promise<CoachLocale> {
  const app = requestAppLanguage();
  if (app) return app;
  const p = await prisma.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
  return resolveCoachLocale(null, readNotifyPrefs(p?.notify).locale);
}
