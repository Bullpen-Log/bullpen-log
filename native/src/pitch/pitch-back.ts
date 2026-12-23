import { useEffect, useId, useSyncExternalStore } from 'react';
import { innerTop } from './navigation';

/**
 * 투구 안에서 한 겹 들어간 것(드릴 상세 · 고른 고민 · 날짜별 기록) — 위 막대의 뒤로가 투구를 나가기 전에 이것부터 닫는다(pitch/navigation.ts pitchBackStep).
 * 보이는 판만 올린다. 깊은 겹(level)이 먼저, 같은 겹이면 나중에 연 것이 먼저 닫힌다.
 */
let open: { id: string; level: number; close: () => void }[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const pitchInnerNow = () => open.length;
export const usePitchInnerCount = () => useSyncExternalStore(subscribe, pitchInnerNow, () => 0);

/** 맨 위 한 겹을 닫는다 — 닫을 것이 없으면 false */
export function closePitchInner(): boolean {
  const top = innerTop(open);
  top?.close();
  return top != null;
}

/** level — 판 위에 바로 선 것 0(고른 고민 · 날짜별 기록), 그 위의 상세 1(드릴) */
export function usePitchInner(on: boolean, close: () => void, level = 0) {
  const id = useId();
  useEffect(() => {
    if (!on) return;
    open = [...open.filter((x) => x.id !== id), { id, level, close }];
    emit();
  }, [on, id, close, level]);
  useEffect(
    () => () => {
      if (!open.some((x) => x.id === id)) return;
      open = open.filter((x) => x.id !== id);
      emit();
    },
    [on, id]
  );
}
