import assert from 'node:assert/strict';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';

import {
  selectionFacts,
  readDailyIntent,
  type DailySource,
} from '../lib/report/daily-intent.ts';
import { decideAutoFence } from '../lib/report/auto-setup.ts';
import { fingerprintOf } from '../lib/report/plan-fingerprint.ts';
import { remakeFieldsOf } from '../lib/report/state-notice.ts';
import { dayKindOf } from '../lib/engine/microcycle.ts';
import { buildDayState } from '../lib/engine/day-state.ts';
import { armBudget } from '../lib/engine/arbiter.ts';
import { todayPrefsOf } from '../lib/report/facts.ts';
const date = '2026-12-12';
const facts = buildFacts({
  nickname: 'QA',
  age: 24,
  heightCm: 180,
  trainingLevel: '중급',
  today: new Date(date + 'T09:00:00+09:00'),
  logs: [],
  memos: [],
  baselineDailyLoad: 100,
  checkins: [
    {
      date,
      condition: 8,
      sleep: '보통',
      sleepQuality: 3,
      throwPlan: '없음',
      preferredWorkout: '웨이트',
      preferredParts: [],
      shoulder: '정상',
      elbow: '정상',
      wrist: '정상',
      lowerBack: '정상',
      lowerBody: '정상',
    },
  ],
});

const form = new FormData();
form.set('mode', 'auto');
assert.equal(readDailyIntent(form, facts).sourceKind, 'weight');
const tired = {
  ...facts,
  load: { ...facts.load, zone: 'danger' as const, ratio: 2 },
  patterns: {
    ...facts.patterns,
    hardOutings: [{ pitches: 90, daysAgo: 1, load: 8100 }],
    restDays: 1,
    lastThrowDate: '2026-12-11',
    lastOutingPitches: 90,
    gameDates: ['2026-12-05', '2026-11-28'],
  },
  condition: {
    ...facts.condition,
    throwPlanYesterday: '오늘 등판',
    trainingEffort: { ...facts.condition.trainingEffort!, spikeFlag: true },
  },
};
for (const key of ['weight', 'power', 'recovery', 'custom'] as DailySource[]) {
  form.set('sourceKind', key);
  form.set('sourceFocus', 'upperPush');
  const intent = readDailyIntent(form, tired);
  assert.equal(intent.sourceKind, key);
  assert.equal(intent.sourceFocus, key === 'weight' ? 'upperPush' : null);
  const f = selectionFacts(tired, intent),
    g = selectionFacts(facts, intent);
  assert.deepEqual(fingerprintOf(f), fingerprintOf(g));
  assert.deepEqual(dayKindOf(f), dayKindOf(g));
  const expected = { weight: '웨이트', power: '파워', recovery: '회복', custom: null }[
    key
  ];
  assert.equal(todayPrefsOf(f).preferredWorkout, expected);
  const plan = buildPitchPlan(tired);
  const state = buildDayState({ facts: f, plan });
  assert.equal(armBudget({ state }).spent, false);
  const choose = (input: typeof f) =>
    decideAutoFence({
      facts: input,
      plan,
      defaultMinutes: 90,
      lastLowerKey: null,
      lastUpperKey: null,
      workout: null,
    }).draft;
  assert.deepEqual(choose(f), choose(g));
  if (key === 'weight') assert.equal(choose(f).focus, 'upperPush');
  if (key === 'power') assert.equal(choose(f).goal, '파워 향상');
  const saved = remakeFieldsOf(
    {
      ...intent,
      goal: choose(f).goal,
      requestedMinutes: 90,
      equipment: {
        available: [],
        excludedCount: 0,
        narrowed: false,
        bestAddition: null,
      },
    },
    { returnTo: '/training' }
  );
  const remake = new FormData();
  for (const [name, value] of saved) remake.set(name, value);
  assert.equal(remake.get('mode'), 'auto');
  assert.deepEqual(readDailyIntent(remake, facts), intent);
  assert.equal(readDailyIntent(form, facts, true).sourceKind, 'weight');
}
// 이전 수동 일정에는 종류와 자동 판단이 모두 없다.
const legacy = { goal: '근력 향상', requestedMinutes: 60, equipment: {
  available: [], excludedCount: 0, narrowed: false, bestAddition: null,
} };
assert.equal(new Map(remakeFieldsOf(legacy, { returnTo: '/training' })).get('mode'), 'manual');
const custom = new Map(remakeFieldsOf({ ...legacy, sourceKind: 'custom' }, { returnTo: '/training' }));
assert.equal(custom.get('mode'), 'auto');
assert.equal(custom.get('sourceKind'), 'custom');
assert.equal(tired.patterns.hardOutings.length, 1);
assert.equal(tired.load.zone, 'danger');
const planned = selectionFacts({
  ...tired,
  condition: { ...tired.condition, throwPlanToday: '내일 등판' },
});
assert.notEqual(dayKindOf(planned).rule, 'none');
assert.equal(
  selectionFacts({ ...facts, condition: { ...facts.condition, painToday: true } })
    .condition.painToday,
  true
);
console.log('Daily intent, pitch isolation and remake checks passed');
