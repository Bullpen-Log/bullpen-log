/**
 * 코치가 연 화면 한 번의 상태(COACH-V2-1216 3절) — 순수 파일(시험: scripts/native-coach-v2-selftest.mts).
 * 여는 중(going) → 그 화면이 실제로 그려졌다고 스스로 알린 뒤에만 보임(shown). 기록이 없으면 missing — 다른 기록을 대신 보이지 않는다.
 * 늦게 온 답은 저절로 옮기지 않는다(그새 다른 대화 · 화면 · 쓰던 글이 있으면 열기 단추만 남긴다).
 */
export type Trip = { seq: number; href: string; route: string; /** 강조할 기록 번호 — 화면만 열면 null */ record: string | null; reply: string; /** 이 답을 쓴 코치(사진) */ coach: string | null; owner: string | null; /** unsure — 정한 시간 안에 화면이 알리지 않았다 */ state: 'going' | 'shown' | 'missing' | 'unsure' };
export type TripState = { seq: number; trip: Trip | null };
export const noTrip: TripState = { seq: 0, trip: null };

export type AutoInput = {
  /** 서버가 '이번 말로 열어 달라고 했다'고 본 카드 */
  auto: boolean;
  sameThread: boolean;
  focused: boolean;
  active: boolean;
  draft: string;
  /** 화면 이동 세대 — 보낼 때와 답이 왔을 때 */
  navBefore: number;
  navNow: number;
  /** 하단 탭 안의 화면인가 — 쌓인 화면을 걷어야 열 수 있다 */
  tab: boolean;
  /** 코치 창 밑에 셸 말고 다른 화면이 쌓여 있나 */
  deepStack: boolean;
};
export const autoOpen = (i: AutoInput): 'open' | 'button' =>
  i.auto && i.sameThread && i.focused && i.active && !i.draft.trim() && i.navBefore === i.navNow && !(i.tab && i.deepStack) ? 'open' : 'button';

export const beginTrip = (s: TripState, t: { href: string; route: string; record: string | null; reply: string; coach?: string | null; owner?: string | null }): TripState => ({
  seq: s.seq + 1,
  trip: { seq: s.seq + 1, href: t.href, route: t.route, record: t.record, reply: t.reply, coach: t.coach ?? null, owner: t.owner ?? null, state: 'going' },
});
const isFor = (t: Trip | null, route: string, record: string | null): t is Trip => !!t && t.route === route && t.record === record;
/**
 * 화면이 스스로 알림 — 지금 여행의 그 화면 · 그 기록 · 그 번호가 아니면 같은 상태를 그대로 돌려준다(COACH-V2-5000-R1 9번). 같은 화면을 다시 열었을 때
 * 앞 요청의 늦은 알림이 새 요청을 끝내지 않는다. 번호는 여는 주소에 실려 간다(tripHref)
 */
export function settleTrip(s: TripState, route: string, record: string | null, found: boolean, seq: number | null): TripState {
  if (!isFor(s.trip, route, record) || s.trip.seq !== seq) return s;
  const state = found ? 'shown' : 'missing';
  return s.trip.state === state ? s : { ...s, trip: { ...s.trip, state } };
}
/** 정한 시간 안에 화면이 알리지 않음 — 열렸다고도 없다고도 하지 않는다. 늦게라도 그 번호로 알리면 그 값이 된다 */
export const expireTrip = (s: TripState, seq: number): TripState => (s.trip && s.trip.seq === seq && s.trip.state === 'going' ? { ...s, trip: { ...s.trip, state: 'unsure' } } : s);
export const TRIP_WAIT_MS = 8_000;
export const tripHref = (href: string, seq: number): string => `${href}${href.includes('?') ? '&' : '?'}trip=${seq}`;
export const tripSeqOf = (v: unknown): number | null => (typeof v === 'string' && /^\d{1,6}$/.test(v) ? Number(v) : null);
export const endTrip = (s: TripState): TripState => (s.trip ? { ...s, trip: null } : s);
export const ownTrip = (s: TripState, owner: string | null): TripState => (s.trip && s.trip.owner !== owner ? endTrip(s) : s);
/** 작은 코치에 보일 답 — 그 기록이 실제로 보인 뒤에만 */
export const peekText = (s: TripState, route: string, record: string | null): string | null => (isFor(s.trip, route, record) && s.trip.state === 'shown' ? s.trip.reply : null);

/** 영수증의 새로 받을 곳('pitch:2026-12-15') → 달 목록 */
export const monthsToRefresh = (views: readonly string[]): string[] => [...new Set(views.flatMap((v) => /^pitch:(\d{4}-\d{2})-\d{2}$/.exec(v)?.[1] ?? []))];

/** 이 앱 판이 그릴 수 있는 카드 — 보내기마다 서버에 알린다(모르는 서버는 버린다) */
export const COACH_CAPS: readonly string[] = ['view', 'receipt'];
