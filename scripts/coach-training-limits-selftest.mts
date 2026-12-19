import assert from 'node:assert/strict';
import { mergeStep, type CoachSaved } from '@/lib/coach/answers';
import { trainingLimits, relatedLimits, sameLimits, limitSummary } from '@/lib/coach/training-limits';

const all = trainingLimits(['jump', 'heavyLower', 'jump', 'overhead', 'throwing', 'unknown']);
assert.deepEqual(all, ['heavyLower', 'jump', 'overhead', 'throwing']);
for (const raw of [null, undefined, 'heavyLower', {}, [null, 'other']]) {
  assert.equal(limitSummary(trainingLimits(raw)), null);
}
assert.equal(limitSummary(['heavyLower']), '코치 설정에 따라 무거운 하체 운동은 제외해요.');
assert.match(limitSummary(all)!, /외 3개/);
assert.ok(sameLimits(all, [...all].reverse()));
assert.ok(!sameLimits(all, ['jump', 'jump', 'heavyLower', 'overhead']));
assert.ok(!sameLimits(all, undefined));
for (const focus of [null, 'lower', 'upper', 'upperPush', 'upperPull']) {
  assert.deepEqual(relatedLimits(all, 'recovery', focus), []);
  assert.deepEqual(relatedLimits(all, 'custom', focus), all);
  assert.deepEqual(relatedLimits([], 'weight', focus), []);
}
assert.deepEqual(relatedLimits(all, 'weight', null), ['heavyLower', 'overhead']);
assert.deepEqual(relatedLimits(all, 'weight', 'lower'), ['heavyLower']);
assert.deepEqual(relatedLimits(all, 'weight', 'upper'), ['overhead']);
assert.deepEqual(relatedLimits(all, 'weight', 'upperPush'), ['overhead']);
assert.deepEqual(relatedLimits(all, 'weight', 'upperPull'), []);
assert.deepEqual(relatedLimits(all, 'power', null), all);
assert.deepEqual(relatedLimits(all, 'power', 'lower'), ['heavyLower', 'jump']);
assert.deepEqual(relatedLimits(all, 'power', 'upper'), ['overhead', 'throwing']);
const saved: CoachSaved = { days: [1, 2], limits: all };
const limits = all.filter((x) => x !== 'heavyLower');
const next = mergeStep(saved, 'limits', { previousLimits: all, limits }, true);
assert.deepEqual(next, { days: [1, 2], limits });
assert.deepEqual(relatedLimits(next!.limits!, 'weight', 'lower'), []);
assert.deepEqual(relatedLimits(next!.limits!, 'power', 'lower'), ['jump']);
assert.deepEqual(mergeStep(next!, 'limits', { limits: [] }, true), { days: [1, 2], limits: [] });
assert.equal(saved.limits!.length, 4);
console.log('코치 제외 동작 표시 · 종류와 부위 · 부분 해제 · 전체 해제 통과');
