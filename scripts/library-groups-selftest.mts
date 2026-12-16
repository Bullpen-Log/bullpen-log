import assert from 'node:assert/strict';
import { groupLibraryItems, purposeRanks } from '../lib/library-groups.ts';

const first = { id: 'a', focusPoints: ['드롭', '드리프트', '브레이크'] };
const second = { id: 'b', focusPoints: ['드리프트'] };
const unclassified = { id: 'c', focusPoints: [] };
const items = [first, second, unclassified];
assert.deepEqual(purposeRanks(items), [
  { rank: 0, label: '1순위 훈련 목적' },
  { rank: 1, label: '2순위 훈련 목적' },
  { rank: 2, label: '3순위 훈련 목적' },
]);
assert.deepEqual(groupLibraryItems(items, (g) => g.focusPoints.slice(1, 2), ['드리프트', '드롭']), [
  { name: '드리프트', items: [first] },
  { name: '미분류', items: [second, unclassified] },
]);
assert.deepEqual(groupLibraryItems([first], () => ['메디신볼', '메디신볼', '밴드'], ['밴드']), [
  { name: '밴드', items: [first] },
  { name: '메디신볼', items: [first] },
]);
assert.deepEqual(groupLibraryItems([], () => []), []);
console.log('library groups: rank, missing value, duplicate tag, order and empty list passed');
