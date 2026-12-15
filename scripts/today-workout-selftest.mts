import assert from 'node:assert/strict';
import { DAILY_EQUIPMENT, dailyEquipmentOf, dailyEquipmentPool, normalizeDailyEquipment } from '../lib/report/equipment.ts';
import { HIGH_ANCHOR, CHEST_ANCHOR, WALL } from '../lib/report/isometric.ts';
import { effectiveInput, groupInOrder, progressLabel, summarizeToday, withQueuedSets } from '../lib/workout/today-display.ts';

const hidden = [HIGH_ANCHOR, WALL, CHEST_ANCHOR];
for (const item of hidden) assert.ok(!DAILY_EQUIPMENT.includes(item));
assert.deepEqual(normalizeDailyEquipment([...hidden, '맨몸', '덤벨', '각도 조절 벤치', '덤벨']), ['맨몸', '덤벨', '벤치']);

// 라이브러리의 맨몸 태그만 믿으면 회복 일정에 도구가 섞인다.
const tools = [
  ['e9e4d088-4b68-4456-9e54-34bff2f9e9f4', '막대'],
  ['d0f6bafe-4e80-4fec-acf1-c028e6a03f8e', '막대'],
  ['2d2948d6-99d6-4389-83c8-a36ddeb220da', '막대'],
  ['c0589b73-b251-430b-959c-0d9f46036e22', '폼롤러'],
  ['3c825adc-90f7-4626-b9fc-620a101ca4ab', '폼롤러'],
  ['b4e7f412-c432-4e9e-80bc-7cc1c3c92993', WALL],
  ['953f9d01-3669-485d-a607-259365c82f46', CHEST_ANCHOR],
  ['91f9abad-a8b1-4ff1-bbc0-65f743fdfb1e', HIGH_ANCHOR],
];
for (const [id, tool] of tools) {
  const ex = { id, equipment: ['맨몸'] };
  assert.deepEqual(dailyEquipmentOf(ex, new Set()).equipment, [tool]);
  assert.equal(dailyEquipmentPool([ex], ['맨몸', ...hidden]).pool.length, 0);
}
const pushup = { id: 'plain', equipment: ['맨몸'] };
assert.deepEqual(dailyEquipmentPool([pushup], ['맨몸']).pool, [pushup]);

const order = ['본운동', '코어', '본운동', '본운동'].map((slot, row) => ({ slot, row }));
assert.deepEqual(groupInOrder(order).map(x => x.items), [[0], [1], [2, 3]]);
const progress = { target: 3, setNos: [1], optional: false };
const queued = withQueuedSets(progress, [1, 2, 2]);
assert.deepEqual(queued.setNos, [1, 2]);
assert.deepEqual(progress.setNos, [1]);
assert.equal(progressLabel(summarizeToday([{ progress }])!), '계획 1 / 3세트');
assert.equal(progressLabel(summarizeToday([
  { progress: queued },
  { progress: { ...progress, setNos: [1, 2, 3, 4] } },
  { progress: { ...progress, optional: true } },
])!), '계획 5 / 6세트 · 추가 1세트 · 선택 1세트');
assert.equal(summarizeToday([{}]), null);
assert.equal(effectiveInput('', '5', true), '5');
assert.equal(effectiveInput('7', '5', true), '7');
assert.equal(effectiveInput('', '5', false), '');
assert.equal(effectiveInput('', null, true), '');
console.log('OK 오늘 운동 장비 · 순서 · 전송 대기 · 추가 세트 · 입력 확인');
