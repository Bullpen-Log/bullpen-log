import assert from 'node:assert/strict';
import type { DailyPlan } from '../lib/report/daily-plan.ts';
import {
  finishCustom,
  lowerOne,
  measuredMinutes,
} from '../lib/report/custom-workout.ts';
import { plannedLoads, recheckLoad } from '../lib/report/workout-load-check.ts';
import { buildFacts } from '../lib/report/facts.ts';
import { freezePlan } from '../lib/workout/session-plan.ts';

const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00';
const row = 'f9a30be4-1c48-492f-9467-e9731c38ab0f';
const press = 'f55d1b91-9fde-44a9-a955-88acb699c3cc';
const core = '402d7bab-a25f-40cf-be66-46999ea41b9f';
const carry = '510db540-932d-4f2d-9db8-11a1bf16f6ef';
const second = 'e60efa7c-68ea-4083-9bca-2e992b13c6fe';
const pool = [bench, row, press, core, carry, second].map((id, i) => ({
  id,
  title: id,
  category: i >= 3 ? '코어' : '상체 스트렝스',
  bodyParts: [],
  thumbPath: null,
  difficulty: null,
  equipment: [],
  intensity: i < 3 ? '높음' : '중간',
  movementPattern: i === 1 ? '당기기' : '밀기',
  sets: i < 3 ? 4 : i === 3 ? 2 : 3,
  reps: 6,
  restSeconds: 90,
  holdSeconds: null,
  perSide: false,
}));
const lib = new Map(pool.map((x) => [x.id, x]));
function fixture(main: string[], trunk: string[]): DailyPlan {
  return {
    version: 1,
    sourceKind: 'custom',
    goal: '근력 향상',
    theme: { key: 'upper', label: '상체', reason: '' },
    minutes: 90,
    requestedMinutes: 90,
    estimatedMinutes: 90,
    picks: [
      ...main.map((exerciseId) => ({ exerciseId, slot: 'main' as const })),
      ...trunk.map((exerciseId) => ({ exerciseId, slot: 'core' as const })),
    ],
    basis: [],
    notes: [],
    excluded: [],
    levelExcludedCount: 0,
    equipment: { available: [], excludedCount: 0, narrowed: false, bestAddition: null },
  };
}
const base = fixture([bench, row], [carry, second]);
const plan = fixture([bench, row, press], [core]);
const meta = { daysAgo: 1, sets: 6, at: 0, rir: 0 };
const evidence = {
  scores: new Map([
    ['가슴', 0],
    ['어깨', 16],
    ['코어', 45],
  ]),
  primary: new Map([
    ['가슴', meta],
    ['어깨', meta],
  ]),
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
const snapshot = JSON.stringify([base, plan]);
const unguarded = finishCustom(plan, pool, { evidence, highPitch: false }, facts);
const result = finishCustom(
  plan,
  pool,
  { evidence, highPitch: false },
  facts,
  undefined,
  () => base
);
const loads = (p: DailyPlan) => plannedLoads(p, lib)!;
assert.ok(loads(unguarded).all.get('어깨')! > loads(base).all.get('어깨')!);
assert.ok(loads(result).all.get('어깨')! <= loads(base).all.get('어깨')!);
assert.deepEqual(
  result.picks.filter((p) => p.slot === 'core').map((p) => p.exerciseId),
  [core]
);
assert.equal(loads(result).coreSets, 2);
assert.equal(loads(result).coreCount, 1);
assert.equal(loads(result).coreWeight, loads(unguarded).coreWeight);
assert.equal(result.volume?.exerciseId, bench);
assert.equal(result.estimatedMinutes, measuredMinutes(result, lib));
const frozen = freezePlan(
  result.theme.key,
  result.theme.label,
  result.picks,
  lib,
  result.goal,
  result.volume
);
assert.deepEqual(
  frozen.exercises.map((x) => x.plannedSets),
  [3, 4, 2]
);
assert.equal(JSON.stringify([base, plan]), snapshot);
assert.deepEqual(
  finishCustom(plan, pool, { evidence, highPitch: true }, facts, undefined, () => base)
    .picks,
  result.picks
);
const none = fixture([bench, row, press], []);
const noCore = recheckLoad(
  none,
  () => base,
  lib,
  evidence.scores,
  (p) => p
);
assert.equal(loads(noCore).coreCount, 0);
assert.equal(loads(noCore).all.get('어깨'), loads(base).all.get('어깨'));
assert.equal(
  recheckLoad(
    plan,
    () => {
      throw Error('unnecessary rebuild');
    },
    lib,
    new Map([['어깨', 50]]),
    (p) => p
  ),
  plan
);
assert.equal(
  recheckLoad(
    plan,
    () => null,
    lib,
    evidence.scores,
    (p) => p
  ),
  plan
);
const manual = { ...plan, picks: plan.picks.map((p) => ({ ...p, manual: true })) };
assert.equal(
  recheckLoad(
    manual,
    () => base,
    lib,
    evidence.scores,
    (p) => p
  ),
  manual
);
const applied = { ...base, volume: lowerOne(base, pool[0], '감량')! };
assert.equal(lowerOne(applied, pool[0], '두 번째 감량'), null);
assert.equal(plannedLoads(plan, new Map()), null);
console.log(
  'Regional loads, preserved core, one reduction, frozen sets and neutral paths passed'
);
