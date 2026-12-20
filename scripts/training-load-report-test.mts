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
assert.equal(s.pushPercent, 75);
const pushShare = (...rows: RecordedSet[]) => loadSummary(now, rows, lib, []).pushPercent;
assert.equal(pushShare(), null);
assert.equal(pushShare(...sets(squat, 0, 4, 50, null)), null);
assert.equal(pushShare(...sets(row, 0, 3, 25, null)), 0);
assert.equal(pushShare(...sets(ohp, 6, 2, 15, null), ...sets(row, 7, 1, 25, null)), 100);
assert.equal(pushShare(...sets(bench, 0, 2, 30, null), ...sets(row, 0, 2, 20, null)), 50);
// 3 of 5 horizontal sets and both vertical sets were pushes. Lower-body sets are separate.
assert.equal(
  pushShare(
    ...sets(bench, 0, 3, 30, null),
    ...sets(row, 0, 2, 20, null),
    ...sets(ohp, 1, 2, 15, null),
    ...sets(squat, 1, 6, 50, null)
  ),
  71
);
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
// 이름표에 분을 안 싣는다 — 카드가 '약 N분'(운동 합계)을 이미 보여 두 숫자가 어긋났다
assert.equal(custom.plan.label, '하체');
assert.equal(withSchedule(s,card,{...plan,requestedMinutes:60},[{exerciseId:squat}]).plan.label,'하체');
assert.equal(custom.plan.overlap, '가슴 관련 동작 없음');
assert.equal(custom.plan.omit, false);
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

const equipment = lib.map(ex => ({...ex, category: '상체 스트렝스', sets: 4, reps: 5}));
const benchPlan = {
  ...plan, picks: [{exerciseId: bench, slot: 'main'}],
  volume: {exerciseId: bench, setDelta: -1, intensityStep: 0, why: '가슴 운동량 조정'},
} as DailyPlan;
for (const sourceKind of ['weight', 'power'] as const) {
  const direct = { ...benchPlan, sourceKind };
  for (const why of ['코치와 정한 운동 한 종목만 한 세트 줄였어요.', 'You agreed to do one fewer set on one exercise.', '同意した1種目だけ1セット減らしました。']) {
    const legacy = { ...direct, volume: { ...direct.volume!, why } };
    assert.deepEqual(withSchedule(s, card, legacy, legacy.picks, equipment).plan.changes, [{ title: bench, before: 4, after: 3 }]);
  }
  const approved = { ...direct, coachSetChange: { id: bench, before: 4, after: 3 } };
  const result = withSchedule(s, card, approved, approved.picks, equipment).plan;
  assert.equal(result.custom, false);
  assert.equal(result.direct, true);
  assert.equal(result.delta, -1);
  assert.deepEqual(result.changes, [{ title: bench, before: 4, after: 3 }]);
  assert.deepEqual(withSchedule(s, card, direct, direct.picks, equipment).plan.changes, []);
  assert.deepEqual(withSchedule(s, card, approved, [], equipment).plan.changes, []);
  assert.deepEqual(withSchedule(s, { ...card, state: 'active' }, approved, approved.picks, equipment).plan.changes, []);
  assert.deepEqual(withSchedule(s, card, { ...approved, coachSetChange: { id: row, before: 4, after: 3 } }, approved.picks, equipment).plan.changes, []);
}
const reduced = withSchedule(s, card, benchPlan, benchPlan.picks, equipment);
assert.deepEqual(reduced.plan.changes, [{title: bench, before: 4, after: 3}]);
assert.deepEqual(withSchedule(s, card, benchPlan, [], equipment).plan.changes, []);
const backup: DailyPlan = {...benchPlan, pitchBackup: {picks: [...benchPlan.picks, {exerciseId: ohp, slot: 'main'}]}};
assert.deepEqual(withSchedule(s, card, backup, backup.picks, equipment).plan.removed, [ohp]);
assert.deepEqual(withSchedule(s, card, backup, backup.pitchBackup!.picks, equipment).plan.removed, []);
const swapped: DailyPlan = {...plan, picks: [{exerciseId: row, slot:'main'}],
  loadChange: {group: '가슴', removedId: bench, replacementId: row}};
assert.equal(withSchedule(s, card, swapped, swapped.picks, equipment).plan.adjustment?.to, row);
assert.equal(withSchedule(s, card, swapped, [], equipment).plan.adjustment, null);
const mix = loadSummary(now,[...sets(bench,1,8,50,2),...sets(bench,0,1,30,4)],lib,
  [{daysAgo:0,pitches:10,load:500}, ...pitch]);
assert.equal(mix.parts[0].sources[0].when, '어제');
assert.equal(mix.parts[0].sources[0].sets, 8);
assert.equal(mix.parts[0].sources[1].kg, 30);
assert.equal(mix.parts[0].rir, 4);
assert.equal(mix.parts[0].level, 'high');
assert.deepEqual(mix.pitch?.reason, {kind:'day',ago:1});
assert.equal(mix.pitch?.recent.length, 2);
assert.equal(loadSummary(now, [], lib, []).hasRecentSets, false);
const expired = loadSummary(now,sets(bench,5,5,50,2),lib,[]);
assert.equal(expired.hasRecentSets, true);
assert.equal(expired.parts.length, 0);
const repeated = [0,1].map(daysAgo=>({daysAgo,pitches:40,load:2800}));
assert.equal(loadSummary(now, [],lib,repeated).pitch?.reason?.kind,'repeated');
const near = [0,1,2].map(daysAgo=>({daysAgo,pitches:20,load:1800,nearMaxPitches:20}));
assert.equal(loadSummary(now, [],lib,near).pitch?.reason?.kind,'nearMax');
console.log('Training load report fixtures passed');
