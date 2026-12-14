// node --import ./scripts/alias-register.mjs scripts/set-progress-selftest.mts
import assert from 'node:assert/strict';
import { workoutSetProgress } from '../lib/workout/set-progress.ts';

const plan = Array.from({ length: 6 }, (_, i) => ({ id: String(i), plannedSets: 2, equipment: [] }));
const logs = new Map(plan.map(({ id }) => [id, 1]));
assert.deepEqual(workoutSetProgress(plan, logs), { done: 6, total: 12 });
logs.set('5', 2);
assert.deepEqual(workoutSetProgress(plan, logs), { done: 7, total: 12 });
logs.set('5', 9);
assert.deepEqual(workoutSetProgress(plan, logs), { done: 7, total: 12 });
logs.delete('0');
assert.deepEqual(workoutSetProgress(plan, logs), { done: 6, total: 12 });
const optional = { id: 'throw', equipment: ['메디신볼'], programSlot: { variant: 'medball' as const }, plannedSets: 3 };
const custom = { id: 'custom', equipment: [], plannedSets: null };
const list = [plan[5], optional, custom];
assert.deepEqual(workoutSetProgress(list, logs), { done: 2, total: 3 });
logs.set('custom', 1);
assert.deepEqual(workoutSetProgress(list, logs), { done: 3, total: 3 });
logs.set('throw', 1);
assert.deepEqual(workoutSetProgress(list, logs), { done: 4, total: 4 });
assert.deepEqual(workoutSetProgress(plan, logs, new Map([['1', 1]])), { done: 6, total: 13 });
assert.deepEqual(workoutSetProgress([], logs), { done: 0, total: 0 });
console.log('세트 진행률 9건 통과');
