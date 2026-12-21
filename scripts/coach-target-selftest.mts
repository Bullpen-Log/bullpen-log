import assert from 'node:assert/strict';
import { targetClarification, targetRequest } from '@/lib/coach/dialogue/target-request';
import { planPrescription } from '@/lib/report/volume';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { fitDuration, type TimedExercise } from '@/lib/coach/duration';

const rows = [
  { id: 'a', title: '바벨 백 스쿼트' },
  { id: 'b', title: '덤벨 벤치 프레스' },
  { id: 'c', title: '덤벨 로우' },
];
const read = (text: string) => targetRequest(text, rows, 'ko');
for (const [text, expected] of [
  ['오늘 바벨 백 스쿼트만 3세트로 바꿔줘.', { sets: 3 }],
  ['스쿼트 3×5로 맞춰 줘', { sets: 3, reps: 5 }],
  ['스쿼트 휴식 2분 30초로 해줘', { restSeconds: 150 }],
  ['스쿼트 휴식만 90초로 변경해 주세요. 오늘 운동 시간은 그대로 둬.', { restSeconds: 90 }],
  ['스쿼트 3세트 4회 52.5킬로에 휴식 1분 반으로 바꿔 줘', { sets: 3, reps: 4, kg: 52.5, restSeconds: 90 }],
  ['바벨 백 스쿼트 3세트로 바꿔줘. 중량은 건드리지 마.', { sets: 3 }],
] as const)
  assert.deepEqual(read(text), { id: 'a', values: expected }, text);
assert.deepEqual(read('스쿼트 한 세트 줄여줘'), { id: 'a', values: { sets: -1 }, relative: 'sets' });
assert.deepEqual(read('덤벨 벤치프레스 한 손에 12kg으로 바꿔줘'), {
  id: 'b',
  values: { kg: 12 },
  perHand: true,
});
for (const text of [
  '오늘 바벨 백 스쿼트 3세트로 바꾸지 마',
  '스쿼트 중량 60kg이나 70kg으로 설정해줘',
  '어제 스쿼트 4세트 했어',
  '스쿼트 50kg으로 바꾸면 어때?',
  '스쿼트 4세트 3회씩 할까?',
  '스쿼트 5세트로 변경하고 싶지만 지금은 하지 마',
  '스쿼트 50kg으로 바꿔줘. 중량은 건드리지 마',
  '덤벨 3세트로 바꿔줘',
  '스쿼트 -2세트로 바꿔줘',
  '스쿼트 1.5회로 해줘',
  '스쿼트 50파운드로 변경해줘',
  '덤벨 프론트 스쿼트 3세트로 해줘',
  '프론트 스쿼트 3세트로 해줘',
  '스쿼트랑 덤벨 로우 3세트로 바꿔줘',
  '스쿼트 3세트랑 벤치프레스 8회로 바꿔줘',
  '오늘 운동 25분으로 바꿔줘',
  '스쿼트 3세트로 설정하고 휴식은 2분 또는 3분으로 변경해줘',
  '스쿼트 중량을 32.555kg으로 설정해줘',
])
  assert.ok(!read(text), text);
const ex: TimedExercise = {
  id: 'a',
  title: '바벨 백 스쿼트',
  category: '하체 스트렝스',
  intensity: '높음',
  bodyParts: ['하체'],
  sets: 3,
  reps: 5,
  restSeconds: 90,
};
const other = { ...ex, id: 'b', title: '불가리안 스플릿 스쿼트' };
const x = readDailyPlan({
  version: 1,
  sourceKind: 'weight',
  goal: '근력 향상',
  theme: { key: 'lower' },
  minutes: 60,
  requestedMinutes: 60,
  picks: [
    { exerciseId: 'a', slot: 'main' },
    {
      exerciseId: 'b',
      slot: 'main',
      coachTarget: { at: '2026-12-20', sets: 3, reps: 4, restSeconds: 150, kg: 50 },
    },
  ],
})!;
const orig = structuredClone(x),
  lib = new Map([
    ['a', ex],
    ['b', other],
  ]);
assert.deepEqual(planPrescription(ex, x), planPrescription(ex, { goal: x.goal }));
const b = planPrescription(other, x);
assert.deepEqual([b.sets, b.reps, b.restSeconds], [3, 4, 150]);
let kept = 0;
for (let t = 1; t <= 60; t++) {
  const r = fitDuration(x, lib, t, true);
  if ('plan' in r) {
    assert.ok(r.plan.estimatedMinutes <= t);
    assert.deepEqual(r.plan.picks.find((p) => p.exerciseId === 'b')?.coachTarget, x.picks[1].coachTarget);
    assert.deepEqual(planPrescription(other, r.plan), b);
    kept++;
  }
}
assert.ok(kept > 0);
assert.deepEqual(x, orig);
console.log('target requests, scope and duration checks OK', kept);
assert.match(
  targetClarification('스쿼트 휴식 시간을 2분으로 바꿀 수 있어? 오늘 운동 시간은 그대로 둬.', 'ko', false) ??
    '',
  /휴식만 바꿀 수 있어요/
);
assert.match(targetClarification('스쿼트를 45kg이나 65kg으로 바꿔줘.', 'ko', true) ?? '', /어느 쪽/);
assert.equal(targetClarification('스쿼트 휴식 90초로 바꿔줘.', 'ko', true), null);
assert.equal(targetClarification('스쿼트 중량 45kg에서 65kg으로 바꿔줘.', 'ko', true), null);
