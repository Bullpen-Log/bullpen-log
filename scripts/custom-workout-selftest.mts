import assert from 'node:assert/strict';
import { finishCustom, heavyPitch, tiredLifts } from '../lib/report/custom-workout.ts';
import { planReasonLines, type DailyPlan } from '../lib/report/daily-plan.ts';
import { buildFacts, addOutingLog } from '../lib/report/facts.ts';
import { dailyAlternatives } from '../lib/report/daily-selection.ts';
import { planPrescription, readPlanVolume } from '../lib/report/volume.ts';
import { freezePlan } from '../lib/workout/session-plan.ts';
const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00',
  press = 'f55d1b91-9fde-44a9-a955-88acb699c3cc',
  row = 'f9a30be4-1c48-492f-9467-e9731c38ab0f';
const lift = (id: string, movementPattern = '밀기') => ({
  id,
  title: id,
  thumbPath: null,
  category: '상체 스트렝스',
  bodyParts: ['가슴'],
  intensity: '높음',
  difficulty: null,
  movementPattern,
  equipment: ['덤벨'],
  sets: 4,
  reps: 6,
  restSeconds: 90,
  holdSeconds: null,
  perSide: false,
});
const pool = [lift(bench), lift(press), lift(row, '당기기')];
const byId = new Map(pool.map((x) => [x.id, x]));
const plan: DailyPlan = {
  version: 1,
  sourceKind: 'custom',
  goal: '근력 향상',
  theme: { key: 'upper', label: '상체', reason: '' },
  minutes: 90,
  estimatedMinutes: 60,
  requestedMinutes: 90,
  picks: pool.map((x) => ({ exerciseId: x.id, slot: 'main' })),
  basis: [],
  notes: [],
  excluded: [],
  levelExcludedCount: 0,
  equipment: {
    available: ['덤벨'],
    excludedCount: 0,
    narrowed: false,
    bestAddition: null,
  },
};
const facts = buildFacts({
  nickname: 'QA',
  age: 24,
  heightCm: 180,
  trainingLevel: '중급',
  today: new Date('2026-12-13'),
  logs: [],
  memos: [],
  checkins: [],
  baselineDailyLoad: 100,
});
const meta = { sets: 6, daysAgo: 1, rir: 1, at: 1 };
const evidence = {
  scores: new Map([['가슴', 29]]),
  primary: new Map([['가슴', meta]]),
};
const prior = JSON.stringify(plan);
const result = finishCustom(plan, pool, { evidence, highPitch: true }, facts);
assert.deepEqual(
  result.picks.map((p) => p.exerciseId),
  [bench, row]
);
assert.equal(result.volume?.exerciseId, bench);
assert.equal(result.minutes, 90);
const reasonPlan = { ...result, reasons: [{ text: '원래 일정' }] };
assert.equal(planReasonLines(reasonPlan)[0], result.volume?.why);
assert.deepEqual(planReasonLines(reasonPlan, { shown: [{ exerciseId: row }] }), [
  '원래 일정',
]);
assert.equal(
  planPrescription(pool[0], result).sets,
  planPrescription(pool[0], plan).sets - 1
);
assert.equal(
  planPrescription(pool[2], result).sets,
  planPrescription(pool[2], plan).sets
);
const frozen = freezePlan(
  result.theme.key,
  result.theme.label,
  result.picks,
  byId,
  result.goal,
  result.volume
);
assert.equal(
  frozen.exercises.find((x) => x.id === bench)?.plannedSets,
  planPrescription(pool[0], result).sets
);
assert.equal(
  frozen.exercises.find((x) => x.id === row)?.plannedSets,
  planPrescription(pool[2], result).sets
);
assert.equal(readPlanVolume({ ...result.volume, exerciseId: '' }), null);
const noReturn = dailyAlternatives(
  pool,
  pool,
  [bench, row],
  bench,
  result,
  facts,
  { planned: [], completed: [] },
  new Map()
);
assert.ok(!noReturn.some((x) => x.id === press));
const run = (score: number) =>
  finishCustom(
    plan,
    pool,
    { evidence: { ...evidence, scores: new Map([['가슴', score]]) }, highPitch: false },
    facts
  );
assert.equal(run(30).volume, undefined);
assert.equal(run(29).volume?.exerciseId, bench);
assert.equal(
  tiredLifts(plan, { scores: evidence.scores, primary: new Map() }).length,
  0
);
const both = {
  scores: new Map([
    ['가슴', 20],
    ['등', 20],
  ]),
  primary: new Map([
    ['가슴', { ...meta, rir: 4 }],
    ['등', meta],
  ]),
};
assert.equal(tiredLifts(plan, both)[0].pick.exerciseId, row);
const other = finishCustom(
  { ...plan, picks: [plan.picks[0]] },
  pool,
  { evidence, highPitch: false },
  facts
);
assert.equal(other.picks[0].exerciseId, press);
assert.equal(other.volume, undefined);
assert.ok(
  finishCustom(
    { ...plan, picks: [plan.picks[1]] },
    pool,
    { evidence, highPitch: true },
    facts
  ).unavailable
);
const priorReduction = {
  setDelta: -1 as const,
  intensityStep: 0 as const,
  why: '체크인',
};
assert.deepEqual(
  finishCustom(
    { ...plan, volume: priorReduction },
    pool,
    { evidence, highPitch: false },
    facts
  ).volume,
  priorReduction
);
assert.equal(JSON.stringify(plan), prior);
const day = (daysAgo: number, load: number, pitches = 60, nearMaxPitches = 0) => ({
  daysAgo,
  load,
  pitches,
  nearMaxPitches,
});
assert.equal(heavyPitch([day(1, 5399)]), false);
assert.equal(heavyPitch([day(0, 5400)]), true);
assert.equal(heavyPitch([day(2, 9000)]), false);
assert.equal(heavyPitch([day(1, 2700), day(1, 2700)]), false);
assert.equal(heavyPitch([day(1, 2550, 30, 30), day(2, 2700)]), true);
assert.equal(heavyPitch([day(1, 2700), day(3, 2700)]), false);
assert.equal(
  heavyPitch([
    { daysAgo: 0, pitches: 80 },
    { daysAgo: 1, pitches: 80 },
  ]),
  false
);
const short = (daysAgo: number, n = 20, pct = 95) => ({
  daysAgo,
  ...addOutingLog(null, {
    pitchCount: n,
    intensity: Math.round(pct / 10),
    effortPct: pct,
    sessionType: '불펜',
  })!,
});
assert.equal(heavyPitch([short(2), short(1), short(0)]), true);
assert.equal(heavyPitch([short(2, 19), short(1), short(0)]), false);
assert.equal(heavyPitch([short(0), short(0), short(1)]), false);
assert.equal(heavyPitch([short(0), short(1), short(3)]), false);
assert.equal(heavyPitch([short(0), short(1), short(-1)]), false);
assert.equal(heavyPitch([short(0, 20, 84), short(1), short(2)]), false);
assert.equal(heavyPitch([short(0, 20, 85), short(1), short(2)]), true);
assert.equal(heavyPitch([short(0, 60, 85)]), false);
assert.equal(heavyPitch([short(1, 45, 90), short(0, 15, 95)]), true);
assert.equal(heavyPitch([short(0), short(1), day(2, 500, 25, 20)]), false);
assert.equal(heavyPitch([day(0, 5399), day(2, 0, 0, 0)]), false);
console.log(
  'Custom adjustment, press-only omission, alternatives, volume and frozen plan passed'
);
