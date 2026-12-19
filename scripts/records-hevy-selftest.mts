/**
 * 기록 탭 운동 상세 · 부위별 세트 시험(2026-12-17). DB 없이 순수 계산만.
 *   node --import ./scripts/alias-register.mjs scripts/records-hevy-selftest.mts
 */
import assert from 'node:assert/strict';
import { buildExerciseHistory, type HistorySetRow } from '@/lib/workout/history';
import { resolveRecordingContract } from '@/lib/workout/load/contract';
import { bodyPartScale, bodyPartSets, bodyPartShade } from '@/lib/records/body-part-sets';
import { careRow, compactText, dayRow, daySeries, dayTopSegs, daySegs, detailMetrics, growthOf, segsText, setCells, summaryCells, topSetSegs } from '@/lib/records/exercise-detail';
import type { ExerciseRange } from '@/lib/workout/exercise-range';

let n = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`✓ ${name}`);
};

const DB = resolveRecordingContract({ equipment: ['덤벨'] });
const NONE = resolveRecordingContract({ equipment: ['맨몸'] });
const row = (date: string, setNo: number, kg: number | null, reps: number | null, key = 'db'): HistorySetRow => ({
  date, setNo, weightKg: kg, reps, holdSeconds: null, metricKg: kg, e1rmKg: kg, key: kg != null ? key : null,
});
/* 시안과 같은 자료 — 12월 4 · 8 · 11 · 15일 덤벨 벤치 프레스(한 손) */
const bench = [
  row('2026-12-04', 1, 27.5, 10), row('2026-12-04', 2, 27.5, 10), row('2026-12-04', 3, 27.5, 9),
  row('2026-12-08', 1, 27.5, 10), row('2026-12-08', 2, 30, 8), row('2026-12-08', 3, 30, 7),
  row('2026-12-11', 1, 30, 10), row('2026-12-11', 2, 30, 9), row('2026-12-11', 3, 30, 8),
  row('2026-12-15', 1, 30, 10), row('2026-12-15', 2, 32.5, 8), row('2026-12-15', 3, 32.5, 7),
];
const h = buildExerciseHistory(bench, [], '2026-12-17', DB);

ok('하루 총중량은 그날 세트의 무게 × 횟수 합(12월 11일 810 · 15일 787.5)', () => {
  assert.equal(h.days.find((d) => d.date === '2026-12-11')?.volume, 810);
  assert.equal(h.days.find((d) => d.date === '2026-12-15')?.volume, 787.5);
  assert.equal(h.days.find((d) => d.date === '2026-12-08')?.volume, 725);
});

ok('최고 중량은 그 무게로 한 세트 중 횟수가 가장 많은 세트와 그날', () => {
  assert.deepEqual(h.heaviestSet, { kg: 32.5, reps: 8, date: '2026-12-15' });
  assert.equal(h.bestWeight?.kg, 32.5);
});

ok('최고 중량과 추정 1RM 최고 세트를 섞지 않는다(40×1 과 35×8)', () => {
  const x = buildExerciseHistory([row('2026-11-01', 1, 40, 1), row('2026-11-02', 1, 35, 8)], [], '2026-12-17', DB);
  assert.deepEqual(x.heaviestSet, { kg: 40, reps: 1, date: '2026-11-01' });
  assert.equal(x.bestSet?.weightKg, 35);
});

ok('신기록 날 — 첫 날 · 같은 무게는 아니고, 더 무거우면 맞다', () => {
  assert.deepEqual(h.recordDates, ['2026-12-08', '2026-12-15']);
});

ok('같은 무게에 횟수만 늘면 무게 운동은 신기록이 아니다', () => {
  const x = buildExerciseHistory([row('2026-11-01', 1, 30, 8), row('2026-11-03', 1, 30, 12)], [], '2026-12-17', DB);
  assert.deepEqual(x.recordDates, []);
});

ok('맨몸 운동은 한 세트 최다 횟수로 가른다', () => {
  const pu = buildExerciseHistory(
    [row('2026-12-05', 1, null, 21), row('2026-12-09', 1, null, 22), row('2026-12-12', 1, null, 25), row('2026-12-15', 1, null, 20)],
    [], '2026-12-17', NONE,
  );
  assert.equal(pu.kind, 'reps');
  assert.deepEqual(pu.recordDates, ['2026-12-09', '2026-12-12']);
  assert.deepEqual(summaryCells(pu, 'kg'), [
    { label: '한 세트 최다', value: '25회', sub: '12.12' },
    { label: '하루 최다', value: '25회', sub: '12.12' },
    { label: '운동한 날', value: '4일', sub: '최근 4주 4일' },
  ]);
  assert.deepEqual(detailMetrics(pu), ['maxReps', 'reps']);
  assert.equal(pu.repBests, undefined);
});

ok('다른 기구(견줌 열쇠)끼리는 최고에 섞지 않는다', () => {
  const x = buildExerciseHistory([row('2026-11-01', 1, 100, 5, 'a'), row('2026-11-05', 1, 20, 10, 'b')], [], '2026-12-17', DB);
  assert.equal(x.heaviestSet?.kg, 20);
});

ok('머리 수치 칸 — 한 손 최고(횟수 · 그날) · 1RM 을 안 내는 운동은 하루 최다 볼륨 · 운동한 날', () => {
  assert.deepEqual(summaryCells(h, 'kg'), [
    { label: '한 손 최고', value: '32.5kg', sub: '8회 · 12.15' },
    { label: '하루 최다 볼륨', value: '810kg', sub: '12.11' },
    { label: '운동한 날', value: '4일', sub: '최근 4주 4일' },
  ]);
});

ok('lb 는 셈한 뒤 한 번만 바꾼다', () => {
  assert.equal(summaryCells(h, 'lb')[0].value, '71.7lb');
});

ok('횟수별 최고 — 횟수가 적은 것부터, 더 많은 횟수로 같은 무게 이상을 들었으면 뺀다', () => {
  /* 7회 32.5 는 8회 32.5 에, 9회 30 은 10회 30 에 가린다 */
  assert.deepEqual(h.repBests, [
    { reps: 8, kg: 32.5, date: '2026-12-15' },
    { reps: 10, kg: 30, date: '2026-12-11' },
  ]);
  const x = buildExerciseHistory([row('2026-11-01', 1, 100, 5, 'a'), row('2026-11-05', 1, 20, 10, 'b'), row('2026-11-06', 1, 25, 3, 'b')], [], '2026-12-17', DB);
  assert.deepEqual(x.repBests, [{ reps: 3, kg: 25, date: '2026-11-06' }, { reps: 10, kg: 20, date: '2026-11-05' }]);
});

ok('이전 운동 한 줄 — 같은 무게는 한 번만, 바뀌면 다시', () => {
  const d11 = h.days.find((d) => d.date === '2026-12-11')!;
  const d08 = h.days.find((d) => d.date === '2026-12-08')!;
  assert.equal(segsText(daySegs(d11, h.kind, 'kg')), '30kg × 10회 · 9회 · 8회');
  assert.equal(segsText(daySegs(d08, h.kind, 'kg')), '27.5kg × 10회 · 30kg × 8회 · 7회');
});

ok('세트 줄 — 맨몸에 남은 kg · 0kg 은 쓰지 않는다', () => {
  assert.equal(setCells({ weightKg: 0, reps: 10, holdSeconds: null }, 'weight', 'kg').kg, null);
  assert.equal(setCells({ weightKg: 20, reps: 10, holdSeconds: null }, 'reps', 'kg').kg, null);
  assert.equal(segsText(setCells({ weightKg: null, reps: null, holdSeconds: 65 }, 'hold', 'kg').amount), '1분 05초');
});

ok('추이는 운동한 날마다 한 점 — 오래된 날부터, 값이 없는 날은 뺀다', () => {
  assert.deepEqual(daySeries(h, 'top'), [
    { date: '2026-12-04', value: 27.5 }, { date: '2026-12-08', value: 30 }, { date: '2026-12-11', value: 30 }, { date: '2026-12-15', value: 32.5 },
  ]);
  assert.deepEqual(daySeries(h, 'volume').map((p) => p.value), [797.5, 725, 810, 787.5]);
});

ok('처음 → 최고 — 오른 적이 없거나 한 번뿐이면 없다', () => {
  assert.deepEqual(growthOf(daySeries(h, 'top')), { first: 27.5, best: 32.5, bestDate: '2026-12-15' });
  assert.equal(growthOf([{ date: '2026-12-01', value: 30 }, { date: '2026-12-05', value: 27.5 }]), null);
  assert.equal(growthOf([{ date: '2026-12-01', value: 30 }]), null);
});

ok('기록 표 한 줄 — 최고 세트는 회를 빼고, 양은 그날 합(요약으로 어림하면 약)', () => {
  assert.deepEqual(dayRow(h.days.find((d) => d.date === '2026-12-08')!, 'weight', 'kg'), { top: '30kg × 8', amount: '725kg' });
  assert.deepEqual(
    dayRow({ date: '2026-11-01', sets: null, setsDone: 3, repsDone: 10, holdSecondsDone: null, weightKg: 30, volume: 900, approx: true, e1rm: null }, 'weight', 'kg'),
    { top: '30kg × 10', amount: '약 900kg' },
  );
  assert.equal(compactText([{ t: 'num', v: '12' }, { t: 'unit', v: '회' }]), '12회');
});

ok('추정 1RM 은 기록 계약이 허용한 운동에서만 지표로 보인다', () => {
  assert.equal(h.e1rmEligible, false);
  assert.deepEqual(detailMetrics(h), ['top', 'volume']);
  const BAR = resolveRecordingContract({ equipment: ['바벨', '벤치'], exerciseId: 'cc1f99c3-c33b-495c-a0b0-02e1c0387121' });
  const bar = buildExerciseHistory([row('2026-12-01', 1, 60, 5, 'bar'), row('2026-12-08', 1, 62.5, 5, 'bar')], [], '2026-12-17', BAR);
  assert.equal(bar.e1rmEligible, true);
  assert.deepEqual(detailMetrics(bar), ['top', 'e1rm', 'volume']);
  assert.equal(summaryCells(bar, 'kg')[1].label, '추정 1RM');
});

/* ---------------- 부위별 세트 ---------------- */
const range = (sets: [string, string][], truncated = false): ExerciseRange => ({
  from: '2026-12-11',
  to: '2026-12-17',
  exercises: [
    { id: 'bench', title: '덤벨 벤치 프레스', category: '상체', perHand: true, perSide: false, inMinutes: false, groups: ['가슴', '삼두', '어깨'] },
    { id: 'close', title: '클로즈그립 벤치 프레스', category: '상체', perHand: false, perSide: false, inMinutes: false, groups: ['삼두', '가슴', '어깨'] },
    { id: 'squat', title: '고블렛 스쿼트', category: '하체', perHand: false, perSide: false, inMinutes: false, groups: ['앞허벅지', '햄스트링·둔근'] },
    { id: 'mob', title: '90/90 힙 스위치', category: '모빌리티', perHand: false, perSide: false, inMinutes: false, groups: [] },
  ],
  sets: sets.map(([id, ex], i) => ({ id, date: '2026-12-15', exerciseId: ex, setNo: i + 1, reps: 10, holdSeconds: null, metricKg: null, key: null, displayKg: null, setup: null })),
  checks: [{ date: '2026-12-16', exerciseId: 'squat' }],
  truncated,
});

ok('세트 하나는 주동 부위에 1 — 보조는 따로, 전체는 고유 세트 수', () => {
  const r = bodyPartSets(range([['a', 'bench'], ['b', 'bench'], ['c', 'close'], ['d', 'squat'], ['d', 'squat'], ['e', 'mob']]));
  assert.equal(r.total, 5);
  const chest = r.rows.find((x) => x.part === '가슴')!;
  assert.equal(chest.sets, 2);
  assert.equal(chest.assistSets, 1);
  assert.deepEqual(chest.assist, [{ exerciseId: 'close', title: '클로즈그립 벤치 프레스', sets: 1 }]);
  assert.equal(r.rows.find((x) => x.part === '삼두')?.sets, 1);
  assert.equal(r.rows.find((x) => x.part === '앞허벅지')?.sets, 1);
  assert.equal(r.unclassified.sets, 1);
  assert.equal(r.rows.reduce((t, x) => t + x.sets, 0) + r.unclassified.sets, r.total);
  assert.equal(r.rows[0].part, '가슴');
});

ok('완료 체크만 있는 날은 세트로 세지 않고, 0세트 부위는 따로', () => {
  const r = bodyPartSets(range([]));
  assert.equal(r.total, 0);
  assert.equal(r.rows.length, 0);
  assert.ok(r.zero.some((z) => z.part === '앞허벅지'));
});

ok('보조로만 쓴 부위는 0세트 목록에 보조 수와 함께', () => {
  const r = bodyPartSets(range([['a', 'bench']]));
  assert.deepEqual(r.zero.find((z) => z.part === '삼두'), { part: '삼두', assistSets: 1 });
});

ok('잘린 범위는 partial', () => {
  assert.equal(bodyPartSets(range([['a', 'bench']], true)).partial, true);
});

ok('진하기 · 막대 눈금은 기간과 상관없이 같다', () => {
  assert.deepEqual([0, 1, 3, 4, 7, 8, 12, 30].map(bodyPartShade), [0, 0.32, 0.32, 0.55, 0.55, 0.78, 1, 1]);
  assert.equal(bodyPartScale(14, 12), 14);
  assert.equal(bodyPartScale(3), 8);
});

ok('기구를 바꿔도 지난 신기록 날은 그대로 — 열쇠마다 따로 견준다(코덱스 검토 1)', () => {
  const a = [row('2026-12-04', 1, 20, 8, 'A'), row('2026-12-08', 1, 22.5, 8, 'A')];
  assert.deepEqual(buildExerciseHistory(a, [], '2026-12-17', DB).recordDates, ['2026-12-08']);
  const ab = [...a, row('2026-12-15', 1, 25, 8, 'B')];
  /* B 는 처음 쓴 기구라 첫 날 — 신기록 아님. A 의 12월 8일은 남는다 */
  assert.deepEqual(buildExerciseHistory(ab, [], '2026-12-17', DB).recordDates, ['2026-12-08']);
  const abb = [...ab, row('2026-12-16', 1, 27.5, 6, 'B')];
  assert.deepEqual(buildExerciseHistory(abb, [], '2026-12-17', DB).recordDates, ['2026-12-08', '2026-12-16']);
});

ok('신기록 세트 차례 — 그날 몇 번째 세트에서 냈나(세트 줄 트로피)', () => {
  assert.deepEqual(h.recordSets, { '2026-12-08': 2, '2026-12-15': 2 });
});

ok('대표 세트 — 가장 무거운 무게, 같으면 횟수가 많은 세트. 모두 같으면 same', () => {
  const day = h.days.find((d) => d.date === '2026-12-08')!;
  assert.equal(segsText(dayTopSegs(day, 'weight', 'kg')), '30kg × 8회');
  const same = topSetSegs([{ weightKg: 30, reps: 10, holdSeconds: null }, { weightKg: 30, reps: 10, holdSeconds: null }], 'weight', 'kg');
  assert.equal(same?.same, true);
  assert.equal(segsText(same!.segs), '30kg × 10회');
  const mixed = topSetSegs([{ weightKg: null, reps: 12, holdSeconds: null }, { weightKg: null, reps: 15, holdSeconds: null }], 'reps', 'kg');
  assert.equal(mixed?.same, false);
  assert.equal(segsText(mixed!.segs), '15회');
  assert.equal(topSetSegs([], 'weight', 'kg'), null);
});

ok('요약만 남은 날의 대표 한 줄 — 세트 수 없이 무게 × 횟수', () => {
  assert.equal(segsText(dayTopSegs({ date: '2026-11-01', sets: null, setsDone: 3, repsDone: 10, holdSecondsDone: null, weightKg: 30, volume: 900, approx: true, e1rm: null }, 'weight', 'kg')), '30kg × 10회');
  assert.equal(segsText(dayTopSegs({ date: '2026-11-01', sets: null, setsDone: null, repsDone: null, holdSecondsDone: null, weightKg: null, volume: null, approx: false, e1rm: null }, 'reps', 'kg')), '완료');
});

ok('암케어 기록 한 줄 — 같은 양이면 세트 × 양, 다르면 늘어놓고, 무게는 그날 가장 무거운 것', () => {
  const day = (sets: [number | null, number | null, number | null][]) => ({ date: '2026-12-01', sets: sets.map(([weightKg, reps, holdSeconds]) => ({ weightKg, reps, holdSeconds })), setsDone: sets.length, repsDone: null, holdSecondsDone: null, weightKg: null, volume: null, approx: false, e1rm: null });
  assert.deepEqual(careRow(day([[null, 15, null], [null, 15, null]]), 'kg'), { amount: '2 × 15회', kg: null });
  assert.deepEqual(careRow(day([[1.5, 15, null], [2, 12, null]]), 'kg'), { amount: '15 · 12회', kg: '2kg' });
  assert.deepEqual(careRow(day([[null, null, 30], [null, null, 30]]), 'kg'), { amount: '2 × 30초', kg: null });
  assert.deepEqual(careRow({ date: '2026-12-01', sets: null, setsDone: 2, repsDone: 15, holdSecondsDone: null, weightKg: 2, volume: null, approx: false, e1rm: null }, 'kg'), { amount: '2 × 15회', kg: '2kg' });
  assert.deepEqual(careRow({ date: '2026-12-01', sets: null, setsDone: null, repsDone: null, holdSecondsDone: null, weightKg: null, volume: null, approx: false, e1rm: null }, 'kg'), { amount: '완료', kg: null });
});

console.log(`\n${n}개 통과`);
