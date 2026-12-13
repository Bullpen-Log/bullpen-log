import assert from 'node:assert/strict';
import { workoutRecovery, type RecordedSet } from '../lib/report/workout-recovery.ts';
import { weeklyPenalty } from '../lib/report/weekly-balance.ts';
import { planPrescription } from '../lib/report/volume.ts';
import { suggestFreeWeight, type FreeLast } from '../lib/workout/free-weight.ts';

const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00';
const row = 'f9a30be4-1c48-492f-9467-e9731c38ab0f';
const press = 'f55d1b91-9fde-44a9-a955-88acb699c3cc';
const close = '324ae715-2f02-4b31-ba40-525fe1ea48b2';
const arm = '5fbf7e4f-28f4-472c-93e7-706377b1e5ca';
const jump = '5b19a6d2-a9e0-4e08-9a97-4044952fba8e';
const reverseNordic = 'd231717f-0891-4c51-9d51-ce866d3b0334';
const library = [bench, row, press].map((id) => ({ id, intensity: '높음' }));
const now = new Date('2026-12-13');
function rows(
  lag: number,
  count: number,
  extra: Partial<RecordedSet> = {}
): RecordedSet[] {
  const date = new Date(+now - 86400000 * lag);
  return Array.from({ length: count }, (_, i) => ({
    id: [extra.exerciseId ?? bench, lag, i].join(':'),
    date,
    recordedAt: new Date(+date + 1000 * i),
    exerciseId: bench,
    reps: 5,
    rir: null,
    holdSeconds: null,
    plannedReps: 5,
    plannedSets: 6,
    weightKg: 20,
    ...extra,
  }));
}
const read = (r: RecordedSet[]) => workoutRecovery(now, r, library);
const score = (r: RecordedSet[]) => read(r).scores.get('가슴')!;
const reference = rows(11, 3);
const dose = (kg: number | null, reps = 5) => [
  ...rows(1, 6, { weightKg: kg, reps }),
  ...reference,
];
assert.deepEqual(
  [16, 20, 24, null].map((k) => score(dose(k))),
  [37, 29, 21, 29]
);
assert.ok(score(dose(20, 4)) > score(dose(20, 5)));
assert.ok(score(dose(20, 6)) < score(dose(20, 5)));
assert.equal(score(dose(20, 5)), score(dose(20, 5).reverse()));
const light = rows(1, 6, { weightKg: 16 });
assert.equal(score(light), 29);
assert.equal(
  score([...light, ...rows(30, 3), ...rows(-1, 3), ...rows(8, 3, { exerciseId: row })]),
  29
);
assert.equal(score([...light, ...rows(29, 3)]), 37);
assert.equal(
  score([...light, ...rows(10, 3), ...rows(15, 2), ...rows(19, 1, { weightKg: 150 })]),
  37
);
const incomplete = rows(1, 3);
incomplete[2].reps = 3;
const evidence = read([
  ...incomplete,
  ...incomplete,
  ...reference,
  ...rows(2, 1, { reps: 0 }),
]);
assert.equal(evidence.primary.get('가슴')?.sets, 3);
assert.deepEqual([...evidence.completion!.values()], [{ planned: 6, done: 3, met: 2 }]);
assert.equal(evidence.week?.groups.get('가슴')?.dates.size, 1);
assert.equal(weeklyPenalty(bench, read(rows(1, 14)).week), 0);
const two = [...rows(6, 3), ...rows(1, 3)];
const week = read(two).week!;
assert.equal(weeklyPenalty(bench, week), 1);
assert.equal(weeklyPenalty(row, week), 0);
assert.equal(weeklyPenalty(press, week), 0);
assert.equal(week.groups.get('삼두')?.sets, 3);
assert.equal(
  weeklyPenalty(bench, read([...two, ...rows(3, 4, { exerciseId: row })]).week),
  0
);
assert.equal(weeklyPenalty(bench, read([...rows(7, 3), ...rows(1, 3)]).week), 0);
assert.ok(
  read([...rows(1, 4), ...rows(2, 4), ...rows(3, 4)]).week?.busyGroups.has('가슴')
);
const shoulder = read([
  ...rows(2, 3, { exerciseId: press }),
  ...rows(1, 3, { exerciseId: press }),
]);
assert.ok(shoulder.week?.protectedGroups.has('어깨'));

const last: FreeLast = {
  date: '2026-12-11',
  plannedSets: 3,
  plannedReps: 8,
  sets: Array.from({ length: 3 }, () => ({ weightKg: 60, reps: 8 })),
};
const previous = { ...last, date: '2026-12-08' };
const ask = (day: FreeLast, prev: FreeLast | null = previous) =>
  suggestFreeWeight({
    equipment: ['바벨'],
    bigLower: false,
    plannedSets: 3,
    plannedReps: 8,
    last: day,
    prev,
    todayKey: '2026-12-13',
  })?.kg;
assert.equal(ask(last), 62.5);
assert.equal(ask({ ...last, plannedSets: 4, rir: 4 }), 60);
assert.equal(ask({ ...last, plannedReps: 10, rir: 4 }), 60);
assert.equal(ask(last, { ...previous, plannedSets: 4 }), 60);
assert.equal(ask(last, { ...previous, plannedReps: 10 }), 60);
assert.equal(ask({ ...last, rir: 0 }), 60);
assert.equal(ask({ ...last, rir: 5 }, null), 60);
assert.equal(ask({ ...last, rir: 2 }, null), 62.5);
let combinations = 0;
for (const equipment of ['바벨', '덤벨', '케이블', '머신'])
  for (const kg of [1, 2, 5, 10, 20, 25, 40, 61, 100])
    for (const plannedSets of [2, 3, 4])
      for (const plannedReps of [5, 8, 10])
        for (const rir of [null, 0, 1, 2, 4, 5])
          for (const hold of [false, true])
            for (const cautious of [false, true]) {
              const sets = last.sets.map((s) => ({ ...s, weightKg: kg }));
              const value = suggestFreeWeight({
                equipment: [equipment],
                bigLower: false,
                plannedSets: 3,
                plannedReps: 8,
                last: { ...last, plannedSets, plannedReps, rir, sets },
                prev: { ...previous, sets },
                hold,
                cautious,
                todayKey: '2026-12-13',
              });
              if (equipment === '머신') {
              assert.equal(value, null);
              combinations++;
              continue;
            }
            assert.ok(value);
              assert.ok(value.kg <= kg * 1.1 + 1e-8);
              if (hold || rir === 0 || plannedSets > 3 || plannedReps > 8)
                assert.equal(value.kg, kg);
              combinations++;
            }
const ex = {
  id: bench,
  category: '상체 스트렝스',
  intensity: '높음',
  sets: 3,
  reps: 10,
  restSeconds: 60,
  perSide: false,
};
const shape = (over: Partial<typeof ex>, goal = '근력 향상') => {
  const p = planPrescription({ ...ex, ...over }, { goal });
  return [p.sets, p.reps, p.restSeconds];
};
assert.deepEqual(shape({}), [4, 5, 180]);
assert.deepEqual(shape({ id: close }), [3, 8, 120]);
assert.deepEqual(shape({ id: arm, intensity: '중간' }), [2, 10, 75]);
assert.deepEqual(shape({ intensity: '중간' }, '파워 향상'), [2, 6, 120]);
assert.deepEqual(shape({ id: jump, category: '파워' }, '파워 향상'), [3, 3, 180]);
assert.deepEqual(
  shape({ id: jump, category: '파워', restSeconds: 210 }, '파워 향상'),
  [3, 3, 210]
);
assert.deepEqual(shape({ category: '코어', perSide: true }, '컨디셔닝'), [3, 10, 60]);
assert.deepEqual(
  shape({ id: reverseNordic, category: '하체 스트렝스', intensity: '중간' }),
  [3, 10, 90]
);
const held = { ...ex, holdSeconds: 20, reps: null };
assert.deepEqual(planPrescription(held, { goal: '근력 향상' }), held);
console.log(
  'Relative kg, reps, completion, weekly balance, RIR, prescriptions and',
  combinations,
  'weight cases passed'
);
