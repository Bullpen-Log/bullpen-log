/**
 * 기록 › 통계 시안 22(2026-12-19) — 숫자 계산 시험(격리 자료, DB · 서버 안 씀).
 * 실행: `node --import ./scripts/native-test-register.mjs scripts/native-records-dash-selftest.mts`
 * - 칸: 일~토 주 · 달, 이번 칸은 채우는 중, 직접 고른 기간의 잘린 끝 칸. 견줄 앞 기간은 받는 창(400일) 안일 때만
 * - 투구: 쉰 날 · 측정만 한 공은 안 셈, 최고 구속(그날 최고 · 앞 기간 평균), 부하(투구수 × 체감 강도, 강도 모름은 뺌), 만족도 2회부터
 * - 운동: 요약, 개인 기록(첫 기록 ≠ 경신, 같은 견줌 열쇠만), 구성 분류
 * - 암케어: 같은 날만 · 빠뜨린 날 · 세게 던진 날, 루틴 단계(던진 날 / 쉰 날), 부위(부족 · 오래 안 한 부위, 옛 서버면 없음)
 * 실제 아이폰 그림 · 손가락 · VoiceOver 는 이 시험이 보지 못한다.
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import type { ExerciseRange } from '@/lib/workout/exercise-range';
import {
  analysisSpan, areaDays, areaStats, compositionOf, gridOf, loadSpan, notesOf, periodBests, personalRecords, pitchDayCare, pitchLoad, priorSpan,
  satisfactionOf, tierSplit, velocityStats, weekdayOf, workoutSummary,
} from '~/records/dash/model';
import { restoreDashPrefs } from '~/records/dash/prefs';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('✓', name); };
const TODAY = '2026-12-17'; // 수요일

const pitch = (date: string, pitches: number, extra: Partial<Extract<RecordItem, { kind: 'pitch' }>> = {}): RecordItem => ({
  kind: 'pitch', id: `pitch:${date}:${pitches}:${extra.title ?? '불펜'}`, date, at: `${date}T09:00:00.000Z`, title: '불펜', pitches, rested: false,
  maxKmh: null, videos: 0, memo: null, effortPct: 80, ...extra,
});
const work = (date: string, setCount: number, extra: Partial<Extract<RecordItem, { kind: 'training' }>> = {}): RecordItem => ({
  kind: 'training', id: `training:${date}`, date, at: null, title: '운동', count: 3, minutes: 50, active: false, setCount, status: 'finished', ...extra,
});
const care = (date: string, extra: Partial<Extract<RecordItem, { kind: 'armcare' }>> = {}): RecordItem => ({
  kind: 'armcare', id: `armcare:${date}`, date, at: null, count: 4, exerciseNames: ['밴드 외회전'], ...extra,
});

ok('칸 — 12주는 일~토 13칸, 마지막은 오늘까지 채우는 중', () => {
  const g = gridOf('12w', TODAY);
  assert.equal(g.buckets.length, 13);
  assert.equal(g.unit, 'week');
  assert.ok(g.buckets.every((b) => weekdayOf(b.from) === 0));
  assert.equal(g.buckets[12].from, '2026-12-13');
  assert.equal(g.buckets[12].to, TODAY);
  assert.equal(g.buckets[12].partial, true);
  assert.equal(g.buckets[11].partial, false);
  assert.equal(g.buckets[11].to, '2026-12-12');
  assert.equal(gridOf('4w', TODAY).buckets.length, 5);
  assert.equal(gridOf('6m', TODAY).buckets.length, 27);
});

ok('칸 — 1년은 달 13칸(이번 달 채우는 중), 앞 기간은 창 밖이라 견주지 않는다', () => {
  const g = gridOf('1y', TODAY);
  assert.equal(g.unit, 'month');
  assert.equal(g.buckets.length, 13);
  assert.equal(g.buckets[0].from, '2025-12-01');
  assert.equal(g.buckets[12].from, '2026-12-01');
  assert.equal(g.buckets[12].partial, true);
  assert.equal(g.buckets[11].to, '2026-11-30');
  assert.equal(priorSpan(analysisSpan(g), TODAY), null);
  assert.deepEqual(loadSpan(g, TODAY), { from: '2025-12-01', to: TODAY });
  /* 12주 — 9.20 ~ 12.17(89일)의 바로 앞 89일까지 받는다 */
  const w = gridOf('12w', TODAY);
  assert.deepEqual(analysisSpan(w), { from: '2026-09-20', to: TODAY });
  assert.deepEqual(priorSpan(analysisSpan(w), TODAY), { from: '2026-06-23', to: '2026-09-19' });
  assert.equal(loadSpan(w, TODAY).from, '2026-06-23');
  assert.ok(priorSpan(analysisSpan(gridOf('6m', TODAY)), TODAY));
});

ok('칸 — 직접 고른 기간: 끝 칸은 잘리고 채우는 중으로, 미래는 오늘까지', () => {
  const g = gridOf({ from: '2026-11-04', to: '2027-01-10' }, TODAY);
  assert.equal(g.buckets[0].from, '2026-11-04');
  assert.equal(g.buckets[0].partial, true);
  assert.equal(g.buckets[g.buckets.length - 1].to, TODAY);
  const long = gridOf({ from: '2025-01-01', to: '2026-06-30' }, TODAY);
  assert.equal(long.unit, 'month');
  assert.equal(long.buckets[0].from, '2025-01-01');
});

ok('투구 — 만족도 2회부터, 감각은 많이 나온 차례', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  const one = [pitch('2026-12-01', 40, { satisfaction: 4, cuesGood: ['하체'] })];
  assert.equal(satisfactionOf(notesOf(one, span)), null);
  const items = [
    ...one, pitch('2026-12-08', 50, { satisfaction: 3, cuesGood: ['릴리스'], cuesBad: ['몸이 일찍 열림'] }),
    pitch('2026-12-10', 60, { satisfaction: 5, cuesGood: ['하체', '릴리스'] }), pitch('2026-12-12', 30, { title: '캐치볼' }),
  ];
  const notes = notesOf(items, span);
  assert.equal(notes.length, 3);
  assert.equal(notes[0].date, '2026-12-10');
  const sat = satisfactionOf(notes)!;
  assert.equal(sat.average, 4);
  assert.deepEqual(sat.series, [4, 3, 5]);
  assert.deepEqual(sat.good, [['릴리스', 2], ['하체', 2]]);
  assert.equal(notes[0].date, '2026-12-10');
  assert.deepEqual(sat.bad, [['몸이 일찍 열림', 1]]);
});

ok('투구 — 최고 구속: 그날 가장 빠른 공, 평균은 날마다 최고의 평균, 앞 기간 평균과 견준다', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  const prior = priorSpan(span, TODAY);
  assert.equal(velocityStats([pitch('2026-12-01', 30)], span, prior), null);
  const items = [
    pitch('2026-12-01', 30, { maxKmh: 120 }), pitch('2026-12-01', 10, { maxKmh: 124, title: '라이브' }), pitch('2026-12-05', 30, { maxKmh: 130, title: '경기' }),
    pitch('2026-12-06', 0, { rested: true, maxKmh: 150 }), pitch('2026-12-07', 12, { measurement: true, title: '구속 측정', maxKmh: 128 }),
    pitch('2026-08-01', 30, { maxKmh: 121 }), pitch('2026-08-10', 30, { maxKmh: 123 }),
  ];
  const v = velocityStats(items, span, prior)!;
  assert.deepEqual(v.series.map((x) => x.kmh), [124, 130, 128]);
  assert.deepEqual(v.best, { date: '2026-12-05', kmh: 130, type: '경기' });
  assert.equal(Math.round(v.average * 10) / 10, 127.3);
  assert.equal(v.prior, 122);
  assert.equal(velocityStats(items, span, null)!.prior, null);
  assert.equal(velocityStats(items.slice(0, 5), span, prior)!.prior, null);
});

ok('투구 — 부하: 투구수 × 체감 강도를 강도 구간으로, 강도 모름은 막대에서 빼고 공 수만', () => {
  const g = gridOf('4w', TODAY);
  assert.equal(pitchLoad([], g), null);
  const load = pitchLoad([
    pitch('2026-12-08', 50, { effortPct: 80 }), pitch('2026-12-08', 20, { effortPct: 95 }), pitch('2026-12-10', 40, { effortPct: 60 }),
    pitch('2026-12-15', 30, { effortPct: null }), pitch('2026-12-16', 10, { effortPct: 90 }),
    pitch('2026-12-09', 99, { rested: true }), pitch('2026-12-09', 20, { measurement: true, title: '구속 측정' }),
  ], g)!;
  assert.deepEqual(load.pitches, { high: 30, mid: 50, low: 40, unknown: 30 });
  assert.equal(load.effort, Math.round((50 * 80 + 20 * 95 + 40 * 60 + 10 * 90) / 120));
  assert.equal(load.hardDays, 2);
  /* 던진 날 12.8 · 12.10 · 12.15 · 12.16 — 사이 쉰 날 1 · 4 · 0 */
  assert.equal(load.rest, 1.7);
  assert.equal(load.weeks.length, 5);
  assert.deepEqual(load.weeks[3], { partial: false, high: 19, mid: 40, low: 24 });
  assert.deepEqual(load.weeks[4], { partial: true, high: 9, mid: 0, low: 0 });
  const blind = pitchLoad([pitch('2026-12-08', 50, { effortPct: null })], g)!;
  assert.equal(blind.effort, null);
  assert.equal(blind.rest, null);
});

const range = (over: Partial<ExerciseRange> = {}): ExerciseRange => ({
  from: '2026-09-20', to: TODAY, truncated: false, checks: [],
  exercises: [
    { id: 'dl', title: '데드리프트', category: '하체', perHand: false, perSide: false, inMinutes: false, groups: ['햄스트링·둔근', '코어'], pattern: '힌지' },
    { id: 'bp', title: '벤치 프레스', category: '상체', perHand: false, perSide: false, inMinutes: false, groups: ['가슴', '삼두'], pattern: '수평 밀기' },
    { id: 'pu', title: '풀업', category: '상체', perHand: false, perSide: false, inMinutes: false, groups: ['등'], pattern: '수직 당기기' },
    { id: 'pl', title: '플랭크', category: '코어', perHand: false, perSide: false, inMinutes: false, groups: ['코어'], pattern: null },
    { id: 'bike', title: '자전거', category: '유산소', perHand: false, perSide: false, inMinutes: true, groups: [], pattern: null },
  ],
  sets: [
    { id: 's1', date: '2026-10-01', exerciseId: 'dl', setNo: 1, reps: 5, holdSeconds: null, metricKg: 100, key: 'bar', displayKg: 100, setup: null },
    { id: 's2', date: '2026-11-01', exerciseId: 'dl', setNo: 1, reps: 5, holdSeconds: null, metricKg: 120, key: 'bar', displayKg: 120, setup: null },
    { id: 's3', date: '2026-12-01', exerciseId: 'dl', setNo: 1, reps: 3, holdSeconds: null, metricKg: 130, key: 'trap', displayKg: 130, setup: null },
    { id: 's4', date: '2026-12-05', exerciseId: 'bp', setNo: 1, reps: 5, holdSeconds: null, metricKg: 80, key: 'bar', displayKg: 80, setup: null },
    { id: 's5', date: '2026-12-06', exerciseId: 'pu', setNo: 1, reps: 8, holdSeconds: null, metricKg: null, key: null, displayKg: null, setup: null },
    { id: 's6', date: '2026-12-07', exerciseId: 'pl', setNo: 1, reps: null, holdSeconds: 60, metricKg: null, key: null, displayKg: null, setup: null },
    { id: 's7', date: '2026-12-07', exerciseId: 'bike', setNo: 1, reps: null, holdSeconds: 600, metricKg: null, key: null, displayKg: null, setup: null },
    ...Array.from({ length: 3 }, (_, i) => ({ id: `x${i}`, date: '2026-12-08', exerciseId: 'pu', setNo: i + 2, reps: 6, holdSeconds: null, metricKg: null, key: null, displayKg: null, setup: null })),
  ],
  ...over,
});

ok('운동 — 기간 최고: 무게는 같은 열쇠만 곡선, 맨몸은 횟수, 유산소 뺌', () => {
  const bests = periodBests(range());
  assert.deepEqual(bests.map((b) => [b.id, b.kind, b.best]).sort(), [['bp', 'weight', 80], ['dl', 'weight', 130], ['pl', 'hold', 60], ['pu', 'reps', 8]]);
  const dl = bests.find((b) => b.id === 'dl')!;
  assert.equal(dl.key, 'trap');
  assert.deepEqual(dl.series, [130]);
  assert.equal(dl.growth, null);
});

ok('운동 — 첫 기록은 경신이 아니다, 앞 최고를 넘어야 최고 경신', () => {
  const bests = periodBests(range());
  const prior = { bp: { weightKg: 75, reps: null, holdSeconds: null }, pu: { weightKg: null, reps: 10, holdSeconds: null } };
  const rows = personalRecords(bests, prior);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by.bp.isNew, true);
  assert.equal(by.pu.isNew, false);
  assert.equal(by.dl.first, true);
  assert.equal(by.dl.isNew, false);
  assert.equal(rows[0].id, 'bp');
  const loading = personalRecords(bests, null);
  assert.ok(loading.every((r) => !r.isNew && !r.first));
});

ok('운동 — 구성: 주동 근육으로 하체 · 상체 · 코어, 밀기 · 당기기는 큰 동작만, 6세트부터', () => {
  const comp = compositionOf(range())!;
  assert.deepEqual([comp.lower, comp.upper, comp.core, comp.push, comp.pull], [3, 5, 1, 1, 4]);
  assert.equal(compositionOf(range({ sets: range().sets.slice(0, 3) })), null);
});

ok('운동 — 요약: 운동한 날 · 세트 · 평균 강도(메모만 · 하는 중은 뺌)', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  assert.equal(workoutSummary([], span), null);
  const sum = workoutSummary([
    work('2026-12-07', 12, { intensity: 7 }), work('2026-12-09', 10, { intensity: 8 }), work('2026-12-10', 6),
    work('2026-12-11', 0, { status: 'note', count: 0 }), work('2026-12-12', 5, { active: true }),
  ], span)!;
  assert.deepEqual(sum, { days: 3, sets: 28, effort: 7.5 });
});

ok('암케어 — 같은 날만 투구일 암케어로 센다', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  const p = pitchDayCare([pitch('2026-12-01', 40), pitch('2026-12-03', 40), care('2026-12-01'), care('2026-12-04')], span)!;
  assert.equal(p.pitched, 2);
  assert.equal(p.both, 1);
  assert.deepEqual(p.days.map((d) => d.done), [true, false]);
  assert.deepEqual(p.missed, ['2026-12-03']);
  assert.equal(p.hard, null);
  const hard = pitchDayCare([pitch('2026-12-01', 40, { effortPct: 95 }), pitch('2026-12-03', 40, { effortPct: 90 }), pitch('2026-12-05', 40), care('2026-12-01')], span)!;
  assert.deepEqual(hard.hard, { days: 2, done: 1 });
});

ok('암케어 — 루틴 단계: 던진 날 · 쉰 날로, 단계를 모르는 날은 안 센다', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  assert.equal(tierSplit([care('2026-12-01')], span), null);
  const rows = tierSplit([
    pitch('2026-12-01', 40), pitch('2026-12-03', 40),
    care('2026-12-01', { tier: 'recovery' }), care('2026-12-02', { tier: 'strength' }), care('2026-12-03', { tier: 'light' }),
    care('2026-12-04', { tier: 'strength' }), care('2026-12-05'), care('2026-06-01', { tier: 'strength' }),
  ], span)!;
  assert.deepEqual(rows, [{ tier: 'strength', pitched: 0, rest: 2 }, { tier: 'light', pitched: 1, rest: 0 }, { tier: 'recovery', pitched: 1, rest: 0 }]);
});

ok('암케어 — 부위: 옛 서버(부위 칸 없음)면 숨김, 같은 날 두 번은 한 번', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  assert.equal(areaDays([care('2026-12-01')], span), null);
  const a = areaDays([care('2026-12-01', { areas: ['scapula', 'scapula', 'elbow-inner'] }), care('2026-12-02', { areas: [] })], span)!;
  assert.equal(a.scapula, 1);
  assert.equal(a['elbow-inner'], 1);
  assert.equal(a['shoulder-top'], 0);
  const all = ['shoulder-front', 'shoulder-back', 'shoulder-top', 'scapula', 'elbow-inner', 'elbow-outer', 'elbow-front', 'elbow-back'] as const;
  const st = areaStats([
    care('2026-12-01', { areas: [...all] }), care('2026-12-05', { areas: all.filter((k) => k !== 'shoulder-top') }),
    care('2026-12-10', { areas: ['shoulder-front', 'scapula'] }),
  ], span, TODAY)!;
  assert.equal(st.covered, 8);
  assert.equal(st.max, 3);
  assert.deepEqual(st.columns.map((col) => col.label), ['어깨', '팔꿈치']);
  assert.deepEqual(st.columns[0].rows.map((r) => [r.label, r.days, r.low]), [['앞쪽', 3, false], ['견갑', 3, false], ['뒤쪽', 2, false], ['위쪽', 1, true]]);
  assert.ok(st.columns[1].rows.every((r) => !r.low));
  assert.deepEqual(st.stale, { label: '어깨 위쪽', daysAgo: 16 });
  /* 다 같으면 짚을 부위가 없다 · 받은 기록에 없는 부위는 '기록 없음' */
  const even = areaStats([care('2026-12-01', { areas: ['scapula'] })], span, TODAY)!;
  assert.equal(even.covered, 1);
  assert.ok(even.columns.flatMap((col) => col.rows).every((r) => !r.low));
  assert.equal(even.stale.daysAgo, null);
});

ok('저장된 고르기 — 모르는 값 · 틀린 날짜는 기본으로, 미래 끝은 오늘까지', () => {
  assert.deepEqual(restoreDashPrefs(null, TODAY), { segment: 'pitch', period: '12w' });
  assert.deepEqual(restoreDashPrefs({ segment: 'armcare', period: '1y' }, TODAY), { segment: 'armcare', period: '1y' });
  assert.deepEqual(restoreDashPrefs({ segment: 'x', period: { from: '2026-12-10', to: '2027-01-01' } }, TODAY), { segment: 'pitch', period: { from: '2026-12-10', to: TODAY } });
  assert.deepEqual(restoreDashPrefs({ period: { from: '2026-12-20', to: '2026-12-01' } }, TODAY).period, '12w');
});

console.log(`\n${n}개 통과`);
