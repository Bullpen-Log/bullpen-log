import assert from 'node:assert/strict';
import { compoundRequest } from '@/lib/coach/dialogue/compound-request';
const lib = ['바벨 백 스쿼트', '덤벨 리버스 런지', '데드버그', '덤벨 스텝업', '버드독', '플랭크 리치'].map(
  (title, i) => ({ id: String(i), title })
);
const read = (q: string, all = lib) => compoundRequest(q, lib.slice(0, 3), 60, 'ko', all);
function valid(q: string) {
  const result = read(q);
  assert.ok(result && 'request' in result, q);
  return result.request;
}
const mix = valid(
  '45분 안에 맞추고 스쿼트 3세트, 런지 대신 덤벨 스텝업 2세트 6회로 교체하고 데드버그 바로 앞에 버드독을 추가해줘.'
);
assert.deepEqual(mix.structure, {
  insert: [{ id: '4' }, { id: '3', from: '1' }],
  moves: [{ id: '4', anchor: '2', position: 'before' }],
});
assert.equal(mix.minutes, 45);
assert.deepEqual(mix.targets, [
  { id: '0', values: { sets: 3 } },
  { id: '3', values: { sets: 2, reps: 6 } },
]);
assert.deepEqual(valid('버드독을 데드버그 바로 뒤에 추가하고 런지는 빼줘').structure?.moves, [
  { id: '4', anchor: '2', position: 'after' },
]);
assert.equal(valid('버드독과 플랭크 리치를 추가하고 런지는 빼줘').structure?.insert.length, 2);
assert.equal(valid('런지를 덤벨 스텝업으로 변경하고 스쿼트 3세트로 해줘').structure?.insert[0].from, '1');
for (const q of [
  '런지를 덤벨 스텝업으로 교체하고 런지는 2세트로 바꿔줘.',
  '버드독 2세트 추가하고 버드독 또 추가해줘.',
  '버드독 추가하고 런지는 빼줘. 저장하지 마.',
  '버드독 추가하고 런지는 빼줘. 내일 일정도 바꿔줘.',
  '런지 빼고 데드버그 뒤에 런지를 배치해줘.',
  '스쿼트 3세트로 변경하고 없는운동을 추가해줘.',
  '데드버그 앞으로 런지를 옮기고 버드독 추가하지 마.',
  '스쿼트 3세트로 하고 버드독 대신 런지로 교체해 줘.',
  '버드독 추가하고 스쿼트 3세트로 해줘. 무릎이 아파.',
]) {
  const result = read(q);
  assert.ok(result && 'refuse' in result, q + ' ' + JSON.stringify(result));
}
const ambiguous = read('버드독 추가하고 런지는 빼줘.', [...lib, { id: '6', title: '버드독' }]);
assert.ok(ambiguous && 'refuse' in ambiguous);
console.log('structure intent tests OK');
