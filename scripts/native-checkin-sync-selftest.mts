import assert from 'node:assert/strict';
import { cacheClear } from '~/lib/store';
import {
  checkinSaved,
  onCheckinSaved,
  applyCheckin,
  takeCheckinFeedback,
  hasCheckinFeedback,
} from '~/checkin/home-sync';
import type { AppHome } from '~/home/api';

const today = '2026-12-18';
const empty: AppHome = {
  pitchDone: false,
  feed: [],
  painWords: null,
  recovering: false,
  firstDay: null,
  pitchLocked: false,
  today,
  checkinDone: false,
  rings: [{ key: 'checkin', value: 0, label: '체크인', caption: '남기기' }],
  board: {
    weekStart: '2026-12-14',
    lastPitch: null,
    bestVelocity: null,
    load: null,
    condition: null,
    recordedDays: [],
    weekDays: 0,
    week: [{ date: today, checkin: false, pitch: null, workout: false }],
  },
};
let updates = 0;
const unsubscribe = onCheckinSaved(() => updates++);
assert.equal(applyCheckin(empty), empty);
assert.equal(takeCheckinFeedback(today), false);
checkinSaved(today, 7, true);
assert.equal(updates, 1);
const first = applyCheckin(empty);
assert.equal(first.checkinDone, true);
assert.equal(first.board?.condition?.value, 7);
assert.equal(first.rings[0].value, 1);
assert.equal(first.board?.week[0].checkin, true);
assert.equal(first.board?.weekDays, 1);
assert.deepEqual(first.board?.recordedDays, [today]);
assert.equal(empty.checkinDone, false);
assert.equal(applyCheckin({ ...empty, today: '2026-12-17' }).checkinDone, false);
assert.equal(takeCheckinFeedback('2026-12-17'), false);
assert.equal(hasCheckinFeedback(today), true);
checkinSaved(today, 8, false);
assert.equal(applyCheckin(first).board?.condition?.value, 8);
assert.equal(applyCheckin(empty).board?.condition?.value, 8);
assert.equal(takeCheckinFeedback(today), true);
assert.equal(takeCheckinFeedback(today), false);
checkinSaved(today, 9, false);
assert.equal(hasCheckinFeedback(today), false);
checkinSaved(today, 9, true);
assert.equal(hasCheckinFeedback(today), false);
unsubscribe();
checkinSaved('2026-12-19', 8, true);
assert.equal(updates, 4);
assert.equal(hasCheckinFeedback('2026-12-19'), true);
await cacheClear();
assert.equal(hasCheckinFeedback('2026-12-19'), false);
assert.equal(applyCheckin(empty), empty);
checkinSaved(today, 4, false);
assert.equal(takeCheckinFeedback(today), false);
assert.equal(applyCheckin(empty).board?.condition?.value, 4);

const updated = applyCheckin(empty);
assert.equal(applyCheckin(empty, true).checkinDone, true);
assert.equal(applyCheckin(updated, true), updated);
assert.equal(applyCheckin(first, true), first);
const before = Date.now;
try {
  const start = Date.now();
  checkinSaved(today, 6, false);
  assert.equal(applyCheckin(first, true).board?.condition?.value, 6);
  Date.now = () => start + 31_000;
  assert.equal(applyCheckin(first, true).board?.condition?.value, 7);
} finally {
  Date.now = before;
}
console.log('Check-in sync and feedback passed');
