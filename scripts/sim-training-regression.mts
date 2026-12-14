// node --import ./scripts/alias-register.mjs scripts/sim-training-regression.mts
// Pass .sim/library.json to exercise the full snapshot instead of the small fixture.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFacts } from '../lib/report/facts.ts';
import { decideTheme, effectiveMinutes } from '../lib/report/theme.ts';
import { decideArmcare } from '../lib/armcare/routine.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { buildDailyPlan, isHalted } from '../lib/report/daily-plan.ts';
import { dailyTaken } from '../lib/report/daily-roles.ts';
import { dailyAlternatives } from '../lib/report/daily-selection.ts';
import { DAILY_EQUIPMENT } from '../lib/report/equipment.ts';
import { pinsFor } from '../lib/report/pin.ts';
import { suggestFreeWeight } from '../lib/workout/free-weight.ts';

const date = '2026-12-12';
const facts = buildFacts({
  nickname: 'QA', age: 24, heightCm: 180, trainingLevel: '상급',
  today: new Date(date + 'T09:00:00+09:00'), logs: [], memos: [], baselineDailyLoad: 100,
  checkins: [{
    date, condition: 8, sleep: '보통', sleepQuality: 3, throwPlan: '없음',
    preferredWorkout: '파워', preferredParts: [],
    shoulder: '정상', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상',
  }],
});
function row(id: string, title: string, gear: string, power = false) {
  return {
    id, title, category: power ? '파워' : '상체 스트렝스', movementPattern: '당기기',
    equipment: [gear], bodyParts: ['등', '견갑', '코어'], intensity: '높음',
    sets: 3, reps: power ? 5 : 10, holdSeconds: null, perSide: false, restSeconds: 90,
    difficulty: '상급', thumbPath: null,
  };
}
const rows = [
  row('7bdc77c5-6ea6-417e-b5df-8356e8f29eeb', '펜들레이 로우', '바벨', true),
  row('f9a30be4-1c48-492f-9467-e9731c38ab0f', '바벨 로우', '바벨'),
  row('0968eec9-5c6d-4d90-8b63-01b3f6384f62', '덤벨 벤트오버 로우', '덤벨'),
];
const fixture = [...rows, row('ae14fc46-956e-4568-a70d-78df6d703466', '풀업', '철봉'), {
  ...row('cc1f99c3-c33b-495c-a0b0-02e1c0387121', '벤치 프레스', '바벨'),
  movementPattern: '밀기', equipment: ['바벨', '벤치'], bodyParts: ['가슴', '어깨', '삼두'],
}];
const library: typeof fixture = process.argv[2]
  ? JSON.parse(readFileSync(process.argv[2], 'utf8')).exerciseVideo : fixture;
const plan = buildPitchPlan(facts);
const sore = structuredClone(facts);
sore.condition.painRecentParts = ['shoulder'];
sore.condition.today!.shoulder = '뻐근';
const painDay = decideTheme({
  facts: sore, plan: buildPitchPlan(sore), lastLowerKey: '2026-12-11', lastUpperKey: null,
});
assert.equal(painDay.key, 'assist');
assert.match(painDay.reason, /어깨.*어제.*하체/);
// 경기일 추정에 따른 추가 단축은 이번 변경에서 제외한다.
assert.equal(effectiveMinutes('assist', 60), 60);
function armReason(chronic: number, acute: number, estimated: boolean) {
  const day = structuredClone(facts);
  Object.assign(day.load, { chronic, acute, estimated, zone: 'danger', ratio: acute / chronic });
  return decideArmcare({ facts: day, plan: buildPitchPlan(day), armFatigue: null }).reason;
}
assert.doesNotMatch(armReason(100, 240, false), /투구 부하 위험|투구 부하 주의/);
assert.match(armReason(700, 1700, true), /투구 부하 주의/);
assert.match(armReason(700, 1700, false), /투구 부하 위험/);

let checked = 0, pendlay = 0, duplicates = 0, adjacentBarbell = 0, pairedBarbell = 0;
for (const availableToday of [['맨몸','바벨'], ['맨몸','바벨','벤치','덤벨','철봉'], [...DAILY_EQUIPMENT]]) {
  for (const requestedMinutes of [30, 45, 60, 75, 90]) {
    for (let seed = 0; seed < 24; seed++) {
      const built = buildDailyPlan({
        user: { ownedEquipment: [], trainingLevel: '상급' }, facts, plan, library, availableToday,
        trainingGoal: '파워 향상', trainingFocus: 'upper', requestedMinutes, pin: true,
        recentIds: new Set(), rotationSeed: String(seed), lastLowerKey: null, lastUpperKey: null,
        sourceKind: 'power',
      });
      assert.ok(!isHalted(built));
      assert.equal(built.theme.key, 'upper');
      const ids = built.picks.map((p) => p.exerciseId);
      if (ids.includes(rows[0].id)) {
        pendlay++;
        if (ids.includes(rows[1].id)) pairedBarbell++;
        if (ids[ids.indexOf(rows[0].id) + 1] === rows[1].id) adjacentBarbell++;
      }
      if (rows.filter((x) => ids.includes(x.id)).length > 1) duplicates++;
      checked++;
    }
  }
}
console.log({ checked, pendlay, duplicates, pairedBarbell, adjacentBarbell });
assert.ok(pendlay > 0);
assert.equal(duplicates, 0);
for (const a of rows) for (const b of rows) assert.ok(dailyTaken(a.id, new Set([b.id])));
assert.ok(!dailyTaken(fixture[3].id, new Set([rows[0].id])));
const alternatives = dailyAlternatives(
  fixture, fixture, [rows[0].id, fixture[3].id], fixture[3].id,
  { goal: '파워 향상', theme: { key: 'upper' }, focus: 'upper', minutes: 90 },
  facts, { planned: [], completed: [] }, new Map()
);
assert.ok(!alternatives.some((x) => rows.some((r) => r.id === x.id)));

const usable = [{ id: 'a', title: '바벨 런지' }, { id: 'b', title: '불가리안 스플릿 스쿼트' }];
const pin = (n: number, less = false) => pinsFor({
  theme: 'lower', dateKey: '2026-11-09', usable, pool: usable, age: 24, level: '중급',
  skipIds: new Set(), swappedOut: new Map([['a', n]]), lessIds: new Set(less ? ['a'] : []),
});
assert.deepEqual(pin(1)?.ids, ['a']);
assert.deepEqual(pin(2)?.ids, ['b']);
assert.match(pin(2)!.line, /교체/);
assert.deepEqual(pin(0, true)?.ids, ['b']);

function completed(date: string, reps = 5, rir: number | null = null, weightKg = 8) {
  return { date, plannedSets: 3, plannedReps: reps, rir,
    sets: Array.from({ length: 3 }, () => ({ weightKg, reps })) };
}
const history = {
  equipment: ['덤벨'], plannedSets: 3, plannedReps: 5, bigLower: false,
  prev: completed('2026-11-01'), last: completed('2026-11-11'), todayKey: '2026-11-21',
  trainingDays: ['2026-11-06', '2026-11-16'],
};
assert.equal(suggestFreeWeight(history)?.reps, 6);
const beforeBreak = { ...history, last: completed('2026-11-11', 5, null, 16) };
assert.equal(suggestFreeWeight({ ...beforeBreak, trainingDays: [] })?.kg, 14);
assert.equal(suggestFreeWeight({ ...beforeBreak, trainingDays: ['2026-11-20'] })?.kg, 14);
assert.equal(suggestFreeWeight({ ...history, hold: true })?.reps, undefined);
assert.equal(suggestFreeWeight({ ...history, holdProgress: '유지' })?.reps, undefined);
assert.equal(suggestFreeWeight({ ...history, repProgression: false })?.reps, undefined);
const ceiling = (date: string, rir: number | null = null) =>
  ({ ...completed(date, 7, rir), progressionBaseReps: 5 });
const high = { ...history, cautious: true, prev: ceiling('2026-11-01') };
assert.equal(suggestFreeWeight({ ...high, last: ceiling('2026-11-11') })?.kg, 8);
assert.equal(suggestFreeWeight({ ...high, last: ceiling('2026-11-11', 3) })?.kg, 10);
assert.equal(suggestFreeWeight({ ...high, last: ceiling('2026-11-11', 0) })?.kg, 8);
console.log('Upper power, pin preferences, training gaps and dumbbell progression passed');
