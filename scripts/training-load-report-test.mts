import assert from 'node:assert/strict';
import { loadSummary, withSchedule } from '../lib/report/training-load-report.ts';
import type { RecordedSet } from '../lib/report/workout-recovery.ts';
import type { DailyPlan } from '../lib/report/daily-plan.ts';

const now = new Date('2026-12-13T00:00:00Z');
const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00',
  row = '0968eec9-5c6d-4d90-8b63-01b3f6384f62',
  ohp = 'f55d1b91-9fde-44a9-a955-88acb699c3cc',
  squat = '868d711f-84fb-42f3-8693-a1e02ac725e9';
const lib = [bench, row, ohp, squat].map((id) => ({ id, title: id, intensity: '높음' }));
function sets(exerciseId: string, ago: number, n: number, kg: number, rir: number | null): RecordedSet[] {
  const date = new Date(+now - ago * 86400000);
  return Array.from({ length: n }, (_, i) => ({
    exerciseId,
    id: [exerciseId, ago, i].join('-'),
    date,
    recordedAt: new Date(+date + i),
    weightKg: kg,
    plannedSets: n,
    plannedReps: 5,
    reps: 5,
    holdSeconds: null,
    rir,
  }));
}
const data = [
  ...sets(bench, 1, 6, 22, 0),
  ...sets(bench, 6, 3, 20, 2),
  ...sets(bench, 12, 2, 20, 2),
  ...sets(bench, 15, 2, 24, 2),
  ...sets(row, 5, 3, 15, null),
];
const pitch = [
  { daysAgo: 1, load: 5400, pitches: 60, nearMaxPitches: 60 },
  { daysAgo: 5, load: 1500, pitches: 24 },
  { daysAgo: 7, load: 9000, pitches: 100 },
];
const s = loadSummary(now, data, lib, pitch);
const [chest] = s.parts;
assert.equal(chest.name, '가슴');
assert.equal(chest.level, 'high');
assert.equal(chest.delta, 10);
assert.equal(chest.prior, 2);
assert.equal(chest.rir, 0);
assert.ok(chest.met);
assert.equal(s.parts.find((x) => x.name === '삼두')?.primary, false);
assert.equal(s.parts.find((x) => x.name === '어깨')?.level, 'normal');
assert.equal(s.balance[0].busy, true);
// Six days ago the 20kg session had an older 22kg baseline (20 and 24). With
// one more historical day the median becomes 20kg and the distribution changes.
assert.equal(s.balance[0].percent, 75);
assert.equal(loadSummary(now, [...data, ...sets(bench, 18, 2, 20, 2)], lib, pitch).balance[0].percent, 76);
assert.equal(s.pitch?.level, 'high');
assert.equal(s.pitch?.total, 84);
assert.equal(s.pitch?.share, 71);
assert.equal(s.pitch?.intensity, 90);
assert.equal(loadSummary(now, [], lib, []).level, 'unknown');
assert.equal(loadSummary(now, [], lib, pitch).level, 'high');
assert.equal(loadSummary(now, [], lib, pitch).parts.length, 0);
assert.equal(loadSummary(now, data, lib, []).pitch, null);
assert.deepEqual(loadSummary(now, data, lib, []).parts, s.parts);
assert.equal(loadSummary(now, sets(bench, 0, 1, 5, null), lib, []).parts[0].delta, null);
assert.equal(loadSummary(now, sets(bench, 0, 1, 5, null), lib, []).parts[0].rir, null);
assert.equal(loadSummary(now, sets(bench, 8, 6, 10, 0), lib, []).parts.length, 0);
assert.equal(
  loadSummary(now, [], lib, [{ daysAgo: 0, pitches: 59, load: 5310 }]).pitch?.level,
  'elevated',
);
assert.equal(loadSummary(now, [], lib, [{ daysAgo: 0, pitches: 59 }]).pitch, null);
const card = { app: 'today', tone: 'normal', status: '', state: 'planned', action: null } as const;
const plan = {
  theme: { key: 'lower' },
  sourceKind: 'custom',
  minutes: 60,
  omitOverhead: true,
} as DailyPlan;
const snap = JSON.stringify(plan);
const custom = withSchedule(s, card, plan, [{ exerciseId: squat }]);
assert.equal(custom.plan.label, '하체 60분');
assert.equal(withSchedule(s,card,{...plan,requestedMinutes:60},[{exerciseId:squat}]).plan.label,'하체 60분 유지');
assert.equal(withSchedule(s,card,{...plan,requestedMinutes:90},[{exerciseId:squat}]).plan.label,'하체 60분');
assert.equal(custom.plan.overlap, '가슴 관련 동작 없음');
assert.equal(custom.plan.omit, true);
assert.equal(JSON.stringify(plan), snap);
assert.equal(withSchedule(s, card, plan, [{ exerciseId: ohp }]).plan.overhead, true);
for (const sourceKind of ['weight', 'power', 'recovery'] as const) {
  const direct = withSchedule(s, card, { ...plan, sourceKind }, [{ exerciseId: bench }]);
  assert.equal(direct.plan.omit, false);
  assert.equal(direct.plan.direct, true);
  assert.equal(direct.plan.overlap, null);
}
assert.ok(withSchedule(s, { ...card, state: 'none' }, plan, []).plan.before);
assert.equal(withSchedule(s, { ...card, state: 'active' }, plan, []).plan.custom, false);
assert.equal(withSchedule(s, card, plan, [{ exerciseId: 'unknown' }]).plan.overlap, null);
console.log('Training load report fixtures passed');
