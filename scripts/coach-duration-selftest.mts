import assert from 'node:assert/strict';
import { durationRequest, todayOnlyText } from '@/lib/coach/dialogue/duration-request';
import { fitDuration, type TimedExercise } from '@/lib/coach/duration';
import { readDailyPlan, weeklyMinutesCap } from '@/lib/report/daily-plan';
import { measuredMinutes } from '@/lib/report/custom-workout';
import { planPrescription } from '@/lib/report/volume';
import { writeHoldOf } from '@/lib/coach/write-hold';

for (const [q, expected] of [
  ['오늘 60분으로 만들었는데 25분 안에 끝나게 바꿔줘', 25],
  ['오늘 운동을 37분으로 줄여줘', 37],
  ['오늘 운동 10분 줄여줘. 지금 60분으로 잡았어.', 50],
  ['오늘 10분 더 늘려줘', 70],
  ['오늘 운동 한 시간 7분으로 변경해줘', 67],
  ['반 시간으로 바꿔줘', 30],
  ['오늘 운동 25분으로 바꾸고 싶어', 25],
  ['오늘 25분으로 바꾸지 마', null],
  ['오늘 운동을 25분이나 35분으로 바꿔줘', null],
  ['오늘 운동 7시 25분으로 바꿔줘', null],
  ['오늘 10분 후에 바꿔줘', null],
  ['오늘 운동 세트 사이 휴식 2분으로 변경해줘', null],
  ['오늘 운동 90분 줄여줘', null],
  ['내일 운동 25분으로 바꿔줘', undefined],
  ['이번 주 운동 45분으로 조정해줘', undefined],
  ['오늘 25분으로 알림 바꿔줘', undefined],
] as const)
  assert.equal(durationRequest(q, 60, 'ko'), expected, q);
assert.equal(durationRequest('Change today’s workout to 27 minutes', 60, 'en'), 27);
assert.equal(durationRequest('今日の運動を27分に変更して', 60, 'ja'), 27);
assert.equal(writeHoldOf(todayOnlyText('오늘 45분으로 바꿔줘. 주간 일정은 그대로 둬.')), null);
assert.ok(writeHoldOf(todayOnlyText('오늘 25분으로 바꾸지 마. 주간 일정은 그대로 둬.')));

const exercise = (id: string, category: string): TimedExercise => ({
  id,
  title: id,
  category,
  intensity: '중간',
  bodyParts: ['하체'],
  sets: 3,
  reps: 5,
  restSeconds: 90,
});
const lib = new Map(['a', 'b', 'c', 'd'].map((id) => [id, exercise(id, '하체 스트렝스')]));
const original = readDailyPlan({
  version: 1,
  theme: { key: 'lower', label: '하체' },
  sourceKind: 'weight',
  goal: '근력 향상',
  sourceMinutes: 60,
  minutes: 60,
  requestedMinutes: 60,
  picks: [...lib.keys()].map((exerciseId) => ({ exerciseId, slot: 'main' })),
})!;
const copy = structuredClone(original);
let accepted = 0;
for (let target = 1; target <= 120; target++) {
  const r = fitDuration(original, lib, target, true);
  assert.deepEqual(original, copy);
  if (!('plan' in r)) continue;
  accepted++;
  assert.equal(r.plan.minutes, target);
  assert.equal(r.plan.sourceMinutes, 60);
  assert.equal(r.plan.estimatedMinutes, measuredMinutes(r.plan, lib));
  assert.ok(r.plan.estimatedMinutes! <= target);
  assert.ok(r.plan.picks.some((p) => p.exerciseId === 'a'));
  const ids = r.plan.picks.map((p) => p.exerciseId);
  assert.deepEqual(
    ids,
    original.picks.filter((p) => ids.includes(p.exerciseId)).map((p) => p.exerciseId)
  );
  for (const id of ids) {
    const ex = lib.get(id)!;
    const was = planPrescription(ex, original),
      next: TimedExercise = planPrescription(ex, r.plan);
    assert.equal(next.restSeconds, was.restSeconds);
    assert.equal(next.reps, was.reps);
    assert.ok(next.sets! >= 2 && next.sets! <= 5 && next.sets! <= was.sets! + 1);
    if (target < 60) assert.ok(next.sets! <= was.sets!);
  }
  const cap = (plan: unknown) =>
    weeklyMinutesCap({ planned: [{ date: '2026-12-13', plan }], todayKey: '2026-12-20' });
  assert.equal(cap(r.plan), cap(original));
}
assert.ok(accepted > 30);
assert.ok('problem' in fitDuration(original, lib, 70, false));
assert.ok(
  'problem' in fitDuration({ ...original, program: { key: '5/3/1', day: 1, label: 'A' } }, lib, 25, true)
);
assert.ok(
  'problem' in fitDuration({ ...original, pinned: { ids: ['a', 'b', 'c'], line: '' } }, lib, 15, true)
);
assert.ok(
  'problem' in
    fitDuration({ ...original, picks: original.picks.map((p) => ({ ...p, manual: true })) }, lib, 20, true)
);
const powerLib = new Map(lib);
powerLib.set('d', exercise('d', '파워'));
const power = fitDuration({ ...original, sourceKind: 'power', goal: '파워 향상' }, powerLib, 25, true);
assert.ok('plan' in power && power.main === 'd' && power.plan.picks.some((p) => p.exerciseId === 'd'));
console.log('duration OK, 120 budgets, ' + accepted + ' fits');
