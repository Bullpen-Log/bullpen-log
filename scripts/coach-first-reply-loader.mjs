/**
 * 시험 전용 모듈 바꾸기(2026-12-10, docs/work-orders/coach-first-reply-dec10.md) — scripts/coach-first-reply-send-selftest.mts 만 쓴다. 운영 코드는 바꾸지 않는다.
 * 실제 서버 동작(app/actions/coach-chat.ts sendCoachMessage · setCoachStyle)을 node 에서 그대로 돌리려고, 요청 밖에서는 돌 수 없는 것만 흉내 낸다.
 * - '@/lib/dal': 로그인 쿠키 대신 시험이 정한 지어낸 사용자(globalThis.__coachFirstReplyUser)
 * - 'server-only' · next/cache · next/headers: 요청 · 캐시 흉내(아무것도 하지 않음). next/navigation 은 실제 모듈(이동이 일어나면 던진다)
 * DB 는 바꾸지 않는다 — lib/prisma.ts 가 globalThis.prisma 를 먼저 쓰므로 시험이 PGlite 에 붙은 PrismaClient 를 거기 둔다.
 */
const STUBS = {
  'server-only': '',
  '@/lib/dal': `
const user = () => { const u = globalThis.__coachFirstReplyUser; if (!u) throw new Error('test user not set'); return u; };
export async function getCurrentUser() { return globalThis.__coachFirstReplyUser ?? null; }
export async function requireUser() { return user(); }
export const loadSessionUserUnchecked = async () => globalThis.__coachFirstReplyUser ?? null;
export async function betaPanelHidden() { return false; }
export async function requireAdmin() { throw new Error('requireAdmin is not used by this test'); }
export async function requirePermission() { throw new Error('requirePermission is not used by this test'); }
export async function requireMaster() { throw new Error('requireMaster is not used by this test'); }
export function isMasterUser(u) { return u.role === 'ADMIN' || u.accountType === 'MASTER'; }
`,
  'next/cache': `
export const revalidatePath = () => {};
export const revalidateTag = () => {};
export const updateTag = () => {};
export const refresh = () => {};
export const unstable_noStore = () => {};
export const cacheLife = () => {};
export const cacheTag = () => {};
export const unstable_cache = (fn) => fn;
`,
  'next/headers': `
export async function cookies() { return { get: () => undefined, getAll: () => [], has: () => false, set: () => {}, delete: () => {} }; }
export async function headers() { return new Headers(); }
export async function draftMode() { return { isEnabled: false }; }
`,
};

export async function resolve(specifier, context, next) {
  if (Object.hasOwn(STUBS, specifier)) return { url: 'data:text/javascript,' + encodeURIComponent(STUBS[specifier]), shortCircuit: true };
  /* Next 파일을 확장자 없이 부르는 곳(next/navigation · lib/coach/today-sync.ts 의 next/dist/…/redirect-error) — 번들러는 찾지만 node ESM 은
     exports 표가 없는 패키지의 하위 파일을 확장자 없이 못 찾는다. 같은 실제 파일로 */
  if (specifier.startsWith('next/') && !/\.[cm]?js$/.test(specifier)) return next(`${specifier}.js`, context);
  return next(specifier, context);
}
