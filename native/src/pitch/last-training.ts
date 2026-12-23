import { useEffect, useSyncExternalStore } from 'react';
import { cacheEpoch, cacheGet, cacheSet } from '~/lib/store';

/**
 * 마지막에 연 훈련(이 폰 · 이 계정) — 투구 홈 · 전체 목록 · 다른 길로 연 것까지 훈련 화면이 스스로 적는다(home-training.ts MECHANICS_KEY · planKey).
 * 진행 중인 훈련의 실제 화면을 열었을 때만 적으니, 없으면 모르는 것이다. 로그아웃하면 지워진다(cacheClear).
 */
const KEY = 'pitch:last-training';
let last: { epoch: number; key: string | null } | null = null;
const subs = new Set<() => void>();
const put = (key: string | null) => {
  last = { epoch: cacheEpoch(), key };
  subs.forEach((f) => f());
};
const now = () => (last && last.epoch === cacheEpoch() ? last.key : null);

export function noteTraining(key: string) {
  if (now() === key) return;
  put(key);
  void cacheSet(KEY, key);
}
export function useLastTraining(): string | null {
  useEffect(() => {
    const at = cacheEpoch();
    if (last?.epoch === at) return;
    void cacheGet(KEY).then((v) => {
      if (at === cacheEpoch() && last?.epoch !== at) put(typeof v === 'string' ? v : null);
    });
  }, []);
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    now,
    () => null
  );
}
/** 진행 중인 훈련 화면이 열렸다 — key 가 null 이면(시작 전 · 아직 확인 중) 적지 않는다 */
export function useNoteTraining(key: string | null) {
  useEffect(() => {
    if (key) noteTraining(key);
  }, [key]);
}
