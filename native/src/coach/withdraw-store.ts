import { useSyncExternalStore } from 'react';
import type { cancelCoachCard } from '@/app/actions/coach-chat';
import { loadJson, trySaveJson } from '~/lib/store';
import { coachRpc } from './coach-rpc';
import { keyOf, markWithdrawn, readWithdrawn, reconcile, type Settled, type Withdrawn } from './withdraw-model';

/**
 * 거둔 제안을 서버가 확인할 때까지 들고 있는 곳(COACH-V2-5000-R2 P0, 규칙은 withdraw-model.ts) — 계정마다 이 폰에 마디 · 카드 번호만 남긴다.
 * 계정이 바뀌면 메모리를 비우고 그 계정의 것을 새로 읽는다.
 */
const KEY = (owner: string) => `bullpen-coach-withdrawn:${owner}`;
let owner: string | null = null;
let list: Withdrawn[] = [];
let done = new Map<string, Settled['state']>();
let ready: Promise<void> = Promise.resolve();
let running: Promise<void> | null = null;
const subs = new Set<() => void>();
const changed = () => {
  subs.forEach((f) => f());
};
const save = () => (owner ? trySaveJson(KEY(owner), list.length ? list : null) : Promise.resolve(false));

export function openWithdrawn(next: string): Promise<void> {
  if (owner === next) return ready;
  owner = next;
  list = [];
  done = new Map();
  ready = loadJson(KEY(next)).then((raw) => {
    if (owner !== next) return;
    /* 읽는 동안 거둔 것이 있으면 같이 남긴다 */
    list = markWithdrawn(readWithdrawn(raw, Date.now()), list, Date.now());
    changed();
  });
  changed();
  return ready;
}
/** 거뒀다 — 화면의 단추는 곧바로 닫히고, 폰에 남긴 뒤 서버에 부탁한다 */
export function withdrawCards(cards: readonly { m: string; c: string }[]): void {
  if (!cards.length) return;
  list = markWithdrawn(list, cards, Date.now());
  changed();
  void ready.then(save);
}
/** 서버와 맞춘다 — 답을 받은 뒤 · 대화를 다시 열 때 · 앱이 앞으로 올 때. 겹쳐 부르면 하나만 돈다 */
export function reconcileWithdrawn(): Promise<void> {
  if (running) return running;
  const who = owner;
  running = ready
    .then(async () => {
      if (!list.length || owner !== who) return;
      const r = await reconcile(list, (m, c) => coachRpc<Awaited<ReturnType<typeof cancelCoachCard>>>('coach-chat.cancelCoachCard', m, c).catch(() => null));
      if (owner !== who) return;
      const gone = new Set(r.settled.map(keyOf));
      for (const s of r.settled) done.set(keyOf(s), s.state);
      list = list.filter((x) => !gone.has(keyOf(x)));
      changed();
      await save();
    })
    .finally(() => {
      running = null;
    });
  return running;
}
export type HeldState = 'held' | Settled['state'] | null;
const stateOf = (m: string, c: string): HeldState => {
  const k = keyOf({ m, c });
  return done.get(k) ?? (list.some((x) => keyOf(x) === k) ? 'held' : null);
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
/**
 * 값 자체를 구독한다 — 판 번호만 구독하고 값을 따로 읽으면 React 컴파일러가 '같은 마디 · 같은 카드'로 보고 처음 값을 기억해, 거둔 카드가 화면에 '제안'으로
 * 남는다(기기에서 봄, ERR-710 이 컴파일한 코드로 지킨다)
 */
export function useWithdrawn(m: string, c: string): HeldState {
  const now = () => stateOf(m, c);
  return useSyncExternalStore(subscribe, now, now);
}
