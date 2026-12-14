import assert from 'node:assert/strict';
import {
  liftCautious, recentWeightDate, suggestFreeWeight, type FreeLast,
} from '../lib/workout/free-weight.ts';

type Input = Parameters<typeof suggestFreeWeight>[0];
const todayKey = '2026-12-14';
const ago = (n: number) => new Date(Date.UTC(2026, 11, 14 - n)).toISOString().slice(0, 10);
function hit(days: number, kg = 8, reps = 5, rir: number | null = 3, base?: number): FreeLast {
  return {
    date: ago(days), plannedSets: 3, plannedReps: reps, progressionBaseReps: base, rir,
    sets: Array.from({ length: 3 }, () => ({ weightKg: kg, reps })),
  };
}
function ask(last: FreeLast, prev?: FreeLast, overrides?: Partial<Input>) {
  return suggestFreeWeight({
    equipment: ['덤벨'], bigLower: false, todayKey, last, prev,
    plannedSets: 3, plannedReps: 5, repProgression: true, ...overrides,
  });
}
for (const day of [-1, 0, 1, 28, 29, 180]) {
  assert.equal(recentWeightDate(ago(day), todayKey), day > 0 && day < 29);
}
assert.equal(recentWeightDate('invalid', todayKey), false);
const recent = hit(3);
const first = hit(3, 8, 6, 3, 5);
const top = hit(3, 8, 7, 3, 5);
const older = hit(6, 8, 7, 3, 5);
const bar = { equipment: ['바벨'], bigLower: true };
assert.equal(liftCautious({ age: 15, trainingLevel: '상급' }), true);
assert.equal(liftCautious({ age: 24, trainingLevel: '입문' }), true);
assert.equal(liftCautious({ age: 16, trainingLevel: '초급' }), false);

// 같은 종목 두 번 사이, 마지막과 오늘 사이의 공백을 독립적으로 확인한다.
for (let a = 1; a <= 28; a++) {
  for (let b = 1; b <= 28; b++) {
    const last = hit(a, 60, 5, null);
    const prev = hit(a + b, 60, 5, null);
    const contiguous = Array.from({ length: a + b - 1 }, (_, j) => ago(j + 1));
    assert.equal(ask(last, prev, { ...bar, trainingDays: [ago(-1), ...contiguous, ago(0), ago(a)] })?.kg, 62.5);
    assert.equal(ask(last, prev, bar)?.kg, a >= 15 ? 50 : a >= 8 ? 55 : b >= 8 ? 60 : 62.5);
  }
}
assert.equal(ask(hit(30), undefined, { trainingDays: [ago(4), ago(9), ago(15), ago(20), ago(25)] }), null);
assert.equal(ask(hit(0)), null);
assert.equal(ask(hit(-1)), null);
assert.equal(ask(hit(20, 60), undefined, { ...bar, trainingDays: [ago(19), ago(1)] })?.kg, 50);
assert.equal(ask(hit(20, 60), undefined, { ...bar, trainingDays: [ago(19), ago(9), ago(4)] })?.kg, 55);
assert.equal(ask(hit(3, 60), hit(20, 60), { ...bar, cautious: true })?.kg, 60);
assert.equal(ask(hit(3, 60), hit(7, 60), { ...bar, cautious: true })?.kg, 62.5);
assert.equal(ask(hit(3, 60), hit(7, 60, 5, 1), { ...bar, cautious: true })?.kg, 60);
assert.equal(ask(hit(3, 60, 5, 2), undefined, bar)?.kg, 62.5);
assert.equal(ask(hit(3, 60, 5, 2), hit(7, 60), { ...bar, cautious: true })?.kg, 60);
assert.equal(ask(hit(3, 500), hit(6, 500), bar)?.kg, 500);
assert.equal(ask(hit(3, 501), undefined, bar), null);
assert.equal(ask(hit(3, 61.5, 5, 0), undefined, bar)?.kg, 61.5);

assert.equal(ask(recent)?.reps, 6);
assert.equal(ask(first)?.reps, 7);
assert.equal(ask(top)?.reps, 7);
assert.equal(ask(top, older)?.kg, 10);
assert.equal(ask(top, older)?.reps, undefined);
assert.equal(ask(top, { ...older, progressionBaseReps: undefined })?.kg, 8);
assert.equal(ask(hit(3, 8, 7), hit(6, 8, 7))?.reps, 6);
assert.equal(ask(top, older, { plannedReps: 6 })?.kg, 8);
assert.equal(ask(top, older, { plannedSets: 4 })?.reps, undefined);
assert.equal(ask(top, older, { repProgression: false })?.reps, undefined);
assert.equal(ask(top, older, { equipment: ['케틀벨'] })?.kg, 8);
assert.equal(ask(top, older, { equipment: ['밴드'] }), null);
assert.equal(ask(top, older, { equipment: ['맨몸'] }), null);
assert.equal(ask(hit(3, 8, 100), undefined, { plannedReps: 100 })?.reps, undefined);
for (const opt of [{ hold: true }, { holdProgress: '이번 주는 유지해요.' }]) {
  assert.equal(ask(top, older, opt)?.kg, 8);
  assert.equal(ask(top, older, opt)?.reps, undefined);
  assert.equal(ask(hit(16, 60), undefined, { ...bar, ...opt })?.kg, 50);
  assert.equal(ask(hit(3, 60, 2), undefined, { ...bar, ...opt })?.kg, 60);
  const missed = { ...hit(3, 60, 2), plannedReps: 5 };
  assert.equal(ask(missed, undefined, { ...bar, ...opt })?.kg, 57.5);
}
for (const sets of [
  top.sets.slice(0, 2),
  [...top.sets.slice(0, 2), { weightKg: 8, reps: 6 }],
  [...top.sets, { weightKg: 6, reps: 7 }],
  [...top.sets, { weightKg: null, reps: 7 }],
  [...top.sets.slice(0, 2), { weightKg: 8, reps: null }],
]) {
  const s = ask({ ...top, sets }, older);
  assert.equal(s?.kg, 8);
  assert.equal(s?.reps, 7);
}
assert.equal(ask({ ...top, sets: [{ weightKg: 4, reps: 3 }, ...top.sets] }, older)?.kg, 10);

let checks = 0;
for (const cautious of [false, true])
  for (const kg of [2, 4, 6, 8, 10, 12, 14, 16, 18])
    for (const rir of [null, -1, 0, 1, 2, 3, 4, 5, 2.5, NaN])
      for (const previous of [null, 0, 1, 2, 3, 4, 5])
        for (const matching of [false, true]) {
          const result = ask(hit(3, kg, 7, rir, 5), hit(6, matching ? kg : kg + 2, 7, previous, 5), { cautious });
          const min = cautious ? 3 : 2;
          const ready = kg >= 8 && matching && Number.isInteger(rir) && rir != null && rir >= min &&
            rir <= 4 && (previous == null || (previous >= min && previous <= 4));
          assert.equal(result?.kg, ready ? kg + 2 : kg);
          assert.equal(result?.reps, ready ? undefined : 7);
          checks++;
        }
console.log('Passed', checks, 'dumbbell combinations, 784 paired gap scenarios and edge cases');
