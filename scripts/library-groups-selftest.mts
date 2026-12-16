import assert from 'node:assert/strict';
import { drillBrowseKind, drillBrowseEquipment, exerciseBrowseKind } from '../lib/library-browse-classification.ts';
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
assert.equal(drillBrowseKind({ id: 'ce5f020d-1a4b-411d-819f-209ee3c613dd', category: '나중에 촬영' }), '메디신볼 드릴');
assert.equal(drillBrowseKind({ id: 'fed40745-4fce-434f-bcd1-40b92dd8d3db', category: '나중에 촬영' }), '무브먼트 패턴 드릴');
assert.equal(drillBrowseKind({ id: 'e75eda1c-c958-45d7-bca4-90fce399b85e', category: '나중에 촬영' }), '근력 · 안정 드릴');
assert.equal(drillBrowseKind({ id: 'e75eda1c-c958-45d7-bca4-90fce399b85e', category: '무브먼트 패턴 드릴' }), '무브먼트 패턴 드릴');
assert.equal(drillBrowseKind({ id: 'unknown', category: '나중에 촬영' }), undefined);
assert.deepEqual(drillBrowseEquipment({ id: 'e75eda1c-c958-45d7-bca4-90fce399b85e', equipment: [] }), ['불가리안백']);
assert.deepEqual(drillBrowseEquipment({ id: 'e75eda1c-c958-45d7-bca4-90fce399b85e', equipment: ['워터백'] }), ['워터백']);
assert.equal(exerciseBrowseKind({ id: 'facf4de3-5927-4500-bd84-e63589714703', category: '나중에 촬영' }), '하체 스트렝스');
console.log('library groups: rank, missing value, duplicate tag, order and empty list passed');
