import { useSyncExternalStore } from 'react';
import { dockShellNow } from '~/coach/dock-store';
import { beginTrip, endTrip, expireTrip, noTrip, ownTrip, settleTrip, TRIP_WAIT_MS, type TripState } from './trip-model';

/** 코치가 연 화면 — 코치 창 · 도착한 화면 · 작은 코치가 같이 보는 한 칸(메모리만). 규칙은 trip-model.ts. 계정이 바뀌면 버린다 */
let state: TripState = noTrip;
const subs = new Set<() => void>();
const put = (next: TripState) => {
  if (next === state) return;
  state = next;
  subs.forEach((f) => f());
};
const owner = () => dockShellNow().owner ?? null;
export const startTrip = (t: { href: string; route: string; record: string | null; reply: string; coach?: string | null }) => {
  put(beginTrip(state, { ...t, owner: owner() }));
  const { seq } = state;
  setTimeout(() => put(expireTrip(state, seq)), TRIP_WAIT_MS);
  return seq;
};
/** seq — 그 화면의 주소에 실려 온 번호(tripSeqOf). 계정이 바뀌었으면 먼저 버린다 */
export const reportTrip = (route: string, record: string | null, found: boolean, seq: number | null) => put(settleTrip(ownTrip(state, owner()), route, record, found, seq));
/** seq 를 주면 그 여행일 때만 끝낸다 — 앞 화면이 걷히면서 새로 연 화면의 여행을 끝내지 않게 */
export const stopTrip = (seq?: number) => {
  if (seq == null || state.trip?.seq === seq) put(endTrip(state));
};
export const tripNow = () => state;
export function useTrip(): TripState {
  const s = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => state
  );
  return ownTrip(s, owner());
}

/** 화면 이동 세대 — 뿌리 스택이 움직일 때마다 하나씩(app/_layout.tsx). 답을 기다리는 동안 움직였으면 늦은 답이 화면을 옮기지 않는다 */
let nav = 0;
export const noteNav = () => void (nav += 1);
export const navNow = () => nav;
