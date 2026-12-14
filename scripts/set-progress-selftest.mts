// node --import ./scripts/alias-register.mjs scripts/set-progress-selftest.mts
import assert from 'node:assert/strict';
import { restoreAddedSets, workoutSetProgress } from '../lib/workout/set-progress.ts';

const plan = Array.from({ length: 6 }, (_, i) => ({ id: String(i), plannedSets: 2, equipment: [] }));
const logs = new Map(plan.map(({ id }) => [id, 1]));
const expected = (done: number, total: number, extra = 0, optional = 0, pendingExtra = 0) =>
  ({ done, total, extra, optional, pendingExtra });
assert.deepEqual(workoutSetProgress(plan, logs), expected(6, 12));
logs.set('5', 2);
assert.deepEqual(workoutSetProgress(plan, logs), expected(7, 12));
logs.set('5', 9);
assert.deepEqual(workoutSetProgress(plan, logs), expected(7, 12, 7));
logs.delete('0');
assert.deepEqual(workoutSetProgress(plan, logs), expected(6, 12, 7));
const optional = { id: 'throw', equipment: ['메디신볼'], programSlot: { variant: 'medball' as const }, plannedSets: 3 };
const custom = { id: 'custom', equipment: [], plannedSets: null };
const list = [plan[5], optional, custom];
assert.deepEqual(workoutSetProgress(list, logs), expected(2, 3, 7));
logs.set('custom', 1);
assert.deepEqual(workoutSetProgress(list, logs), expected(3, 3, 7));
logs.set('throw', 1);
assert.deepEqual(workoutSetProgress(list, logs), expected(3, 3, 7, 1));
assert.deepEqual(workoutSetProgress(plan, logs, new Map([['1', 1]])), expected(6, 12, 7, 0, 1));
assert.deepEqual(workoutSetProgress([], logs), expected(0, 0));
const rows = JSON.stringify([['1',2,1],['2',2,0],['3',2,29],['4',5,2],['removed',2,1],['5',2,-1]]);
assert.deepEqual([...restoreAddedSets(rows, plan, 30)], [['1',1]]);
assert.equal(restoreAddedSets(null, plan, 30).size, 0);
assert.equal(restoreAddedSets('{', plan, 30).size, 0);
logs.set('1', 3);
assert.deepEqual(workoutSetProgress(plan, logs, restoreAddedSets(rows, plan, 30)), expected(7, 12, 8));
console.log('세트 진행률·복원 13건 통과');
