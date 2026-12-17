import { conditionVisualStage } from '@/components/checkin-flow/condition-visual';
import type { AppHome } from '~/home/api';
import { cacheEpoch } from '~/lib/store';

// 저장된 점수는 홈 읽기가 따라올 때까지만 보강한다. 완료 연출은 홈이 보일 때 별도로 소비한다.
type Saved = {
  day: string;
  epoch: number;
  condition: number;
  pending: boolean;
  reconcileUntil: number;
};
let saved: Saved | undefined;
const listeners = new Set<() => void>();
const current = (day: string) =>
  saved?.day === day && saved.epoch === cacheEpoch() ? saved : undefined;

export function onCheckinSaved(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function checkinSaved(day: string, condition: number, first: boolean) {
  saved = {
    day,
    epoch: cacheEpoch(),
    condition,
    pending: current(day)?.pending ?? first,
    // 홈 탭의 새로 읽기 간격을 넘어서 다른 기기의 수정까지 가리지 않는다.
    reconcileUntil: Date.now() + 30_000,
  };
  listeners.forEach((notify) => notify());
}

export const hasCheckinFeedback = (day: string) => !!current(day)?.pending;
export function takeCheckinFeedback(day: string) {
  const item = current(day);
  if (!item?.pending) return false;
  item.pending = false;
  return true;
}

export function applyCheckin(home: AppHome, fromServer = false): AppHome {
  const item = current(home.today);
  if (!item || !item.reconcileUntil) return home;
  const { condition, day } = item;
  const { board } = home;
  if (
    fromServer &&
    (Date.now() >= item.reconcileUntil ||
      (home.checkinDone && (!board || board.condition?.value === condition)))
  ) {
    item.reconcileUntil = 0;
    return home;
  }
  const week = board?.week.map((row) =>
    row.date === day ? { ...row, checkin: true } : row
  );
  return {
    ...home,
    checkinDone: true,
    rings: home.rings.map((ring) =>
      ring.key === 'checkin'
        ? { ...ring, value: 1, caption: `컨디션 ${condition}` }
        : ring
    ),
    board:
      board && week
        ? {
            ...board,
            condition: {
              value: condition,
              label: conditionVisualStage(condition).shortLabel,
            },
            recordedDays: [
              ...new Set([
                ...(board.recordedDays ??
                  week
                    .filter((d) => d.checkin || d.pitch || d.workout)
                    .map((d) => d.date)),
                day,
              ]),
            ],
            week,
            weekDays: week.filter((d) => d.checkin || d.pitch || d.workout).length,
          }
        : board,
  };
}
