import assert from 'node:assert/strict';
import { workoutRecovery } from '../lib/report/workout-recovery.ts';
import { fatigueGroups } from '../lib/report/fatigue-groups.ts';
const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00';
const library = [{ id: bench, intensity: '높음' }];
const now = new Date('2026-12-13T00:00:00Z');
const yesterday = new Date('2026-12-12T00:00:00Z');
const rows = Array.from({ length: 10 }, (_, i) => ({
  id: String(i),
  date: yesterday,
  recordedAt: new Date(yesterday.getTime() + 100 * i),
  exerciseId: bench,
  reps: 5,
  holdSeconds: null,
  rir: i === 5 ? 0 : null,
}));
for (const [n, expected] of [
  [4, 56],
  [5, 43],
  [6, 26],
  [7, 20],
  [10, 20],
]) {
  const sample = rows.slice(0, n);
  const r = workoutRecovery(
    now,
    [
      ...sample,
      ...sample,
      { ...sample[0], id: '0reps', reps: 0 },
      { ...sample[0], id: 'future', date: new Date('2026-12-14') },
      { ...sample[0], id: 'missing', exerciseId: 'unknown' },
    ],
    library
  );
  assert.equal(r.scores.get('가슴'), expected);
  assert.equal(r.primary.get('가슴')?.sets, n);
  assert.equal(r.primary.has('삼두'), false);
  assert.equal(r.primary.get('가슴')?.rir, n === 6 ? 0 : null);
  assert.deepEqual(workoutRecovery(now, sample.reverse(), library), r);
}
assert.equal(workoutRecovery(now, [], library).scores.size, 0);
assert.equal(
  workoutRecovery(
    now,
    [{ ...rows[0], reps: null, holdSeconds: 12 }],
    library
  ).primary.get('가슴')?.sets,
  1
);
assert.equal(
  fatigueGroups('868d711f-84fb-42f3-8693-a1e02ac725e9')[0],
  fatigueGroups('e09ce651-cdc3-44b7-b881-3c9ec698dc2e')[0]
);
assert.equal(fatigueGroups('a20a0ef4-fe4f-4e78-821a-130fce07f85e')[0], '햄스트링·둔근');
assert.equal(fatigueGroups('f9a30be4-1c48-492f-9467-e9731c38ab0f')[0], '등');
assert.equal(fatigueGroups('324ae715-2f02-4b31-ba40-525fe1ea48b2')[0], '삼두');
assert.deepEqual(fatigueGroups('unknown'), []);
const six = (rir: number | null, prior: number | null = null) =>
  workoutRecovery(
    now,
    rows.slice(0, 6).map((x, i) => ({ ...x, rir: i === 5 ? rir : prior })),
    library
  );
assert.deepEqual(
  [0, 1, 2, 3, 4, null, -1, 5, 1.5].map((r) => six(r).scores.get('가슴')),
  [26, 28, 29, 31, 32, 29, 29, 29, 29]
);
assert.deepEqual(six(null, 0).scores, six(null).scores);
assert.deepEqual(six(4, 0).scores, six(4).scores);
assert.equal(six(0).scores.get('삼두'), six(4).scores.get('삼두'));
assert.equal(six(0).scores.get('어깨'), six(4).scores.get('어깨'));
const holds = rows.slice(0, 6).map((x) => ({ ...x, reps: null, holdSeconds: 15 }));
assert.equal(workoutRecovery(now, holds, library).scores.get('가슴'), 29);
assert.equal(workoutRecovery(now, holds, library).primary.get('가슴')?.rir, null);
const tied = rows.slice(0, 6).map((x) => ({ ...x, recordedAt: yesterday }));
assert.deepEqual(
  workoutRecovery(now, tied, library),
  workoutRecovery(now, [...tied].reverse(), library)
);
console.log('Executed sets, recorded RIR, dates, duplicates and groups passed');
