// node --import ./scripts/alias-register.mjs scripts/generation-final-selftest.mts .sim/library.json
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itemRx, parseProgram } from '../lib/program/program.ts';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { buildDailyPlan, isHalted } from '../lib/report/daily-plan.ts';
import { dailyRole, overheadPress } from '../lib/report/daily-roles.ts';
import { selectionFacts } from '../lib/report/daily-intent.ts';
import { preferRetained } from '../lib/report/daily-selection.ts';
import { PITCH_NOTE, projectCustomPitch } from '../lib/report/custom-workout.ts';
import { orderWithinSlot } from '../lib/report/exercise-order.ts';
import { freezeExercise, freezeProgramExercise, programSwapEntry } from '../lib/workout/session-plan.ts';
import { splitSwapSets, placeExercise } from '../lib/workout/swap.ts';
import { targetView } from '../lib/workout/target-override.ts';

type Exercise = Parameters<typeof freezeExercise>[0] & { difficulty: string | null; hiddenAt: string | null };
const raw: Exercise[] = JSON.parse(readFileSync(process.argv[2] ?? '.sim/library.json', 'utf8')).exerciseVideo;
const library = raw.filter(e => !e.hiddenAt && e.category !== '나중에 촬영');
const byId = new Map(library.map(e => [e.id, e]));
function find(title: string) {
  const value = library.find(e => e.title === title);
  assert.ok(value, title);
  return value;
}
const [bench, dumbbell, incline, hex, press, row] = [
  '벤치 프레스', '덤벨 벤치 프레스', '인클라인 덤벨 프레스', '덤벨 헥스 프레스',
  '덤벨 숄더 프레스', '바벨 로우',
].map(find);

// 원래 수행한 세트와 사용자가 바꾼 반복 목표가 남고, 새 목표와 구분된다.
const source = { ...freezeExercise({ ...bench, sets: 4, reps: 5 }, 'main'),
  userTarget: { sets: 3, reps: 6, at: '2026-12-14T10:00:00Z' } };
const closed = splitSwapSets(source, 2);
assert.equal(closed.progressionSets, 4);
assert.equal(closed.userTarget?.sets, undefined);
assert.equal(closed.userTarget?.reps, 6);
assert.equal(targetView(closed, null, null, []).plannedSets, 2);
assert.match(closed.prescription ?? '', /^2세트/);
const next = splitSwapSets(freezeExercise({ ...dumbbell, sets: 4 }, 'main'), 1);
assert.equal(next.progressionSets, 4);
const response = { ...next, closedSource: closed };
assert.deepEqual(placeExercise<typeof closed>([source], source.id, response, 'add'), [closed, next]);
assert.deepEqual(placeExercise<typeof closed>([source], source.id, next, 'add'), [source, next]);
assert.equal(source.plannedSets, 4);
const program = parseProgram('531');
assert.ok(program);
const rx = itemRx(program, 13, 'squat');
assert.ok(rx);
const original = freezeProgramExercise(find('바벨 백 스쿼트'), rx, { suggestedKg: 65 });
const programPlan = { themeKey: 'lower' as const, themeLabel: '프로그램', goal: null,
  program: { key: '531', day: 13, week: 5 }, exercises: [original] };
const sub = programSwapEntry(programPlan, original, find('덤벨 프론트 스쿼트'), 2, () => ({ suggestedKg: null }));
assert.ok(sub);
assert.equal(sub.entry.plannedSets, rx.sets.length - 2);
assert.equal(splitSwapSets(original, 2).setTargets?.length, 2);

const date = '2026-12-12';
const originalFacts = buildFacts({
  nickname: 'test', age: 24, heightCm: 180, trainingLevel: '중급', today: new Date(date + 'T09:00:00+09:00'),
  logs: [], memos: [], baselineDailyLoad: 100, checkins: [{ date, condition: 8, sleep: '보통', sleepQuality: 3,
    preferredParts: [], shoulder: '정상', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상' }],
});
function power(availableToday: string[], pool = library) {
  const facts = selectionFacts(originalFacts, { sourceKind: 'power', sourceFocus: 'upper' });
  const result = buildDailyPlan({
    user: { ownedEquipment: [], trainingLevel: '중급' }, facts, plan: buildPitchPlan(facts), library: pool,
    availableToday, trainingGoal: '파워 향상', trainingFocus: 'upper', requestedMinutes: 90,
    recentIds: new Set(), rotationSeed: 'review-0', lastLowerKey: null, lastUpperKey: null, sourceKind: 'power',
  });
  assert.ok(!isHalted(result) && !result.unavailable);
  return result;
}
const short = power(['맨몸']);
const more = power(['맨몸', '메디신볼']);
assert.ok(short.estimatedMinutes < 90 * 0.75 && short.partialReason?.includes(short.estimatedMinutes + '분'));
assert.match(short.partialReason ?? '', /메디신볼/);
assert.ok(more.picks.filter(p => p.slot === 'main').length > short.picks.filter(p => p.slot === 'main').length);
const fixedPool = library.filter(ex => short.picks.some(p => p.exerciseId === ex.id));
assert.doesNotMatch(power(['맨몸'], fixedPool).partialReason ?? '', /더 넣을/);

const main = [bench, press, row].map(ex => ({ exerciseId: ex.id, slot: 'main' as const }));
const custom = { ...short, goal: '근력 향상', sourceKind: 'custom' as const, customLoadVersion: 1 as const,
  notes: [], picks: main, volume: { setDelta: -1 as const, intensityStep: 0 as const, exerciseId: press.id, why: '양 조절' } };
const high = projectCustomPitch(custom, true, byId);
assert.ok(high.omitOverhead && high.notes.includes(PITCH_NOTE));
assert.deepEqual(high.picks, main.filter(p => !overheadPress(p.exerciseId)));
assert.ok(!high.volume);
assert.deepEqual(projectCustomPitch(high, true, byId), high);
const normal = projectCustomPitch(JSON.parse(JSON.stringify(high)), false, byId);
assert.deepEqual(normal.picks, main);
assert.deepEqual(normal.volume, custom.volume);
assert.ok(!normal.omitOverhead && !normal.notes.includes(PITCH_NOTE));
const edited = { ...high, picks: high.picks.slice(1) };
assert.deepEqual(projectCustomPitch(edited, false, byId).picks, edited.picks);
assert.deepEqual(projectCustomPitch(custom, true, byId, new Set([press.id])).picks, main);
const manual = { ...custom, picks: main.map(p => ({ ...p, manual: p.exerciseId === press.id })) };
assert.deepEqual(projectCustomPitch(manual, true, byId).picks, manual.picks);
for (const sourceKind of ['weight', 'power', 'recovery'] as const) {
  const direct = { ...custom, sourceKind };
  assert.equal(projectCustomPitch(direct, true, byId), direct);
}

const pref = { repeated: new Set([bench.id]) };
assert.deepEqual(dailyRole(bench.id), dailyRole(dumbbell.id));
assert.equal(preferRetained(bench, [row, dumbbell], undefined, pref), dumbbell);
assert.equal(preferRetained(bench, [row, press], undefined, pref), bench);
assert.equal(preferRetained(bench, [dumbbell], undefined, { ...pref, less: new Set([dumbbell.id]) }), bench);
assert.equal(preferRetained(bench, [dumbbell], undefined, { ...pref, today: new Set([dumbbell.id]) }), bench);

for (const input of [[hex, incline], [incline, hex]]) assert.deepEqual(orderWithinSlot('main', input), [incline, hex]);
const equal = orderWithinSlot('main', [press, incline, dumbbell]);
assert.deepEqual(equal, [dumbbell, incline, press]);
assert.deepEqual(orderWithinSlot('main', equal), equal);
console.log('Passed swap, pitch changes, power estimates, training preferences and bench ordering');
