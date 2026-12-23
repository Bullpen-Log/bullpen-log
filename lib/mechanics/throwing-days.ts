/**
 * 스로잉 프로그램이 같이 쓰는 날짜 키(YYYY-MM-DD, 서버 날짜) 셈 — lib/mechanics/throwing.ts 에서 떼었다(VELO-16W-01).
 * 16주 일정(throwing-calendar.ts · throwing-velo.ts)이 throwing.ts 를 거꾸로 부르지 않게 따로 둔다. 순수 파일이다.
 */
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isDayKey(x: unknown): x is string {
  if (typeof x !== 'string') return false;
  const m = DAY_RE.exec(x);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === x;
}
const dayNum = (key: string) => Math.round(Date.parse(`${key}T00:00:00Z`) / 86_400_000);
const keyOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
export const addDays = (key: string, days: number) => keyOf(dayNum(key) + days);
export const daysBetween = (from: string, to: string) => dayNum(to) - dayNum(from);

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const isThrowingId = (x: unknown): x is string => typeof x === 'string' && ID_RE.test(x);
