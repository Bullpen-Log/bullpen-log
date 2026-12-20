import assert from 'node:assert/strict';
import { compoundRequest } from '@/lib/coach/dialogue/compound-request';
import { fitDuration, type TimedExercise } from '@/lib/coach/duration';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { planPrescription } from '@/lib/report/volume';
const rows = ['바벨 백 스쿼트', '루마니안 데드리프트', '덤벨 리버스 런지', '카프 레이즈'].map((title, i) => ({
  title,
  id: String(i),
}));
const read = (s: string) => compoundRequest(s, rows, 60, 'ko');
function parsed(q: string) {
  const result = read(q);
  assert.ok(result && 'request' in result, q + JSON.stringify(result));
  return result.request;
}
const example = parsed(
  '오늘 35분밖에 없으니까 스쿼트는 3세트로 줄이고, 런지는 빼고, 데드리프트는 80kg으로 바꿔줘.'
);
assert.deepEqual(example, {
  minutes: 35,
  targets: [
    { id: '0', values: { sets: 3 } },
    { id: '1', values: { kg: 80 } },
  ],
  remove: ['2'],
  keep: [],
});
assert.equal(parsed('오늘 10분 줄이고 스쿼트는 3세트로 바꿔줘.').minutes, 50);
assert.deepEqual(parsed('스쿼트 휴식 2분 30초, 데드리프트 휴식 90초로 맞춰줘.').targets, [
  { id: '0', values: { restSeconds: 150 } },
  { id: '1', values: { restSeconds: 90 } },
]);
assert.deepEqual(parsed('런지와 카프 레이즈는 빼줘.').remove, ['2', '3']);
assert.equal(parsed('스쿼트 한 세트 줄이고 런지 빼줘').targets[0].values.sets, -1);
assert.equal(parsed('런지 빼고 스쿼트 휴식 2분으로 바꿔줘.').minutes, undefined);
assert.equal(parsed('런지 빼고 스쿼트 3세트로 바꿔줘. 주간 일정은 그대로 둬.').targets.length, 1);
assert.deepEqual(parsed('스쿼트는 3세트로 줄여주고 런지는 빼 줘.').remove, ['2']);
assert.deepEqual(
  parsed('스쿼트랑 데드리프트 둘 다 2세트로 바꿔줘.').targets.map((t) => t.values.sets),
  [2, 2]
);
assert.deepEqual(parsed('런지는 빼지 말고 스쿼트는 3세트로 바꿔 줘.').keep, ['2']);
assert.deepEqual(parsed('오늘 운동 20분으로 줄이고 런지만 빼줘. 나머지는 그대로 둬.').keep, ['0', '1', '3']);
for (const text of [
  '런지는 빼지 말고 스쿼트는 3세트로 바꿔 줘. 저장하지 마.',
  '스쿼트랑 데드리프트랑 런지 둘 다 2세트로 바꿔줘.',
  '스쿼트 4세트로 바꾸고 스쿼트는 빼줘',
  '프론트 스쿼트 3세트로 바꾸고 런지는 빼줘.',
  '스쿼트는 3세트로, 데드리프트는 3세트 또는 4세트로 맞춰 줘.',
  '스쿼트 3세트랑 데드리프트 2세트로 바꿔줘. 저장하지 마.',
  '무릎이 아파. 스쿼트 5세트로 늘리고 런지 빼줘.',
  '내일 스쿼트 3세트로 바꾸고 런지 빼줘.',
  '30분이나 40분에 맞춰서 런지 빼줘.',
  '오늘 스쿼트 2세트, 런지 빼고 덤벨 컬 추가해줘.',
  '스쿼트는 3세트로 바꾸고 레그 프레스 80kg 해줘.',
  '스쿼트는 3세트, 데드리프트는 2세트로 하면 어때? 바꾸지 마.',
  '스쿼트 3세트로 하고 런지는 빼지 마.',
]) {
  const r = read(text);
  assert.ok(!r || 'refuse' in r, text + JSON.stringify(r));
}
for (const text of [
  '오늘 운동 34분에 맞춰줘',
  '스쿼트 3세트 5회 65kg 휴식 2분으로 바꿔줘.',
  '스쿼트 한 세트 줄여줘',
  '런지 빼줘',
  '카프 레이즈 빼고 런지 넣어줘',
  '어제 스쿼트 3세트 데드리프트 2세트 했어.',
])
  assert.equal(read(text), undefined, text);
const lifts = new Map(
  rows.map((row) => [
    row.id,
    {
      ...row,
      bodyParts: ['하체'],
      category: '하체 스트렝스',
      intensity: '중간',
      sets: 3,
      reps: 6,
      restSeconds: 90,
    } as TimedExercise,
  ])
);
const plan = readDailyPlan({
  version: 1,
  sourceKind: 'weight',
  theme: { key: 'lower' },
  minutes: 60,
  requestedMinutes: 60,
  goal: '근력 향상',
  picks: rows.map((r) => ({ slot: 'main', exerciseId: r.id })),
})!;
const baseline = structuredClone(plan);
let fit = 0;
for (let i = 1; i < 60; i++) {
  const out = fitDuration(plan, lifts, i, false, new Set(['0', '1']));
  assert.deepEqual(plan, baseline);
  if (!('plan' in out)) continue;
  assert.ok(out.plan.estimatedMinutes <= i);
  for (const id of ['0', '1']) {
    assert.ok(out.plan.picks.some((p) => p.exerciseId === id));
    assert.deepEqual(planPrescription(lifts.get(id)!, out.plan), planPrescription(lifts.get(id)!, plan));
  }
  fit++;
}
assert.ok(fit > 0);
console.log('compound intent, conflict and protected set checks OK');
