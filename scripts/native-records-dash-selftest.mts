/**
 * 기록 › 통계 시안 18(2026-12-17) — 숫자 계산 시험(격리 자료, DB · 서버 안 씀).
 * 실행: `node --import ./scripts/native-test-register.mjs scripts/native-records-dash-selftest.mts`
 * - 칸: 일~토 주 · 달, 이번 칸은 채우는 중, 직접 고른 기간의 잘린 끝 칸
 * - 주인공: 고른 칸 하나의 숫자 · 앞 4주(3달) 평균 비교, 채우는 중 · 첫 기록 앞이면 비교 없음
 * - 투구: 쉰 날 · 측정만 한 공은 안 셈, 만족도 2회부터, 구성 · 리듬 · 드릴
 * - 운동: 개인 기록(첫 기록 ≠ 경신, 같은 견줌 열쇠만), 구성 분류, 강도 빈 주
 * - 암케어: 같은 날만, 수행 달력 4일부터, 부위(옛 서버면 없음)
 * 실제 아이폰 그림 · 손가락 · VoiceOver 는 이 시험이 보지 못한다.
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import type { ExerciseRange } from '@/lib/workout/exercise-range';
import {
  addDays, analysisSpan, areaDays, bucketTitle, careCalendar, compositionOf, effortTrend, gridOf, heroOf, loadSpan, mixOf, notesOf, periodBests,
  personalRecords, pitchDayCare, rhythmOf, satisfactionOf, sundayOf, velocityOf, weekDays, weekdayOf,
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

ok('칸 — 1년은 달 13칸(이번 달 채우는 중), 비교는 앞 3달', () => {
  const g = gridOf('1y', TODAY);
  assert.equal(g.unit, 'month');
  assert.equal(g.buckets.length, 13);
  assert.equal(g.buckets[0].from, '2025-12-01');
  assert.equal(g.buckets[12].from, '2026-12-01');
  assert.equal(g.buckets[12].partial, true);
  assert.equal(g.buckets[11].to, '2026-11-30');
  assert.equal(g.compareN, 3);
  assert.deepEqual(loadSpan(g), { from: '2025-09-01', to: TODAY });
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

ok('주인공 — 처음은 지난주, 숫자 · 비교 · 칸이 모두 그 주', () => {
  const g = gridOf('12w', TODAY);
  const items = [
    pitch('2026-11-10', 40), pitch('2026-11-17', 40), pitch('2026-11-24', 40), pitch('2026-12-01', 40), // 앞 4주 40씩
    pitch('2026-12-08', 50), pitch('2026-12-10', 60), // 지난주 110
    pitch('2026-12-09', 30, { rested: true }), pitch('2026-12-09', 20, { measurement: true, title: '구속 측정' }), // 안 셈
    pitch('2026-12-15', 70), // 이번 주
  ];
  const h = heroOf('pitch', items, g, null);
  assert.equal(h.index, 11);
  assert.equal(h.value, 110);
  assert.equal(h.average, 40);
  assert.equal(h.delta, 70);
  assert.deepEqual(h.cells.map((c) => c.value), ['2', '60', '+70']);
  assert.equal(h.cells[2].label, '4주 평균보다');
  assert.deepEqual(bucketTitle(g, 11, TODAY), { lead: '지난주', dates: '12.6 – 12' });
});

ok('주인공 — 이번 주(채우는 중)를 고르면 비교 없이 회당 평균', () => {
  const g = gridOf('12w', TODAY);
  const items = [pitch('2026-11-10', 40), pitch('2026-12-15', 70), pitch('2026-12-16', 30)];
  const h = heroOf('pitch', items, g, 12);
  assert.equal(h.average, null);
  assert.equal(h.cells[2].label, '회당 평균');
  assert.equal(h.cells[2].value, '50');
  assert.equal(bucketTitle(g, 12, TODAY).lead, '이번 주');
});

ok('주인공 — 앞 4주가 첫 기록보다 앞이면 비교하지 않는다(기록 시작 2주)', () => {
  const g = gridOf('12w', TODAY);
  const items = [pitch('2026-12-01', 40), pitch('2026-12-08', 60)];
  assert.equal(heroOf('pitch', items, g, null).average, null);
});

ok('주인공 — 운동은 세트 · 체감 강도, 암케어는 투구일 · 부위', () => {
  const g = gridOf('12w', TODAY);
  const w = heroOf('workout', [work('2026-12-07', 12, { intensity: 7 }), work('2026-12-09', 10, { intensity: 8 })], g, null);
  assert.equal(w.value, 22);
  assert.deepEqual(w.cells.map((c) => c.value), ['2', '7.5', '50']);
  const a = heroOf('armcare', [
    pitch('2026-12-08', 40), pitch('2026-12-10', 40), care('2026-12-08', { areas: ['scapula', 'elbow-inner'] }), care('2026-12-11', { areas: ['scapula'] }),
  ], g, null);
  assert.equal(a.value, 2);
  assert.equal(a.cells[0].value, '1');
  assert.equal(a.cells[0].of, '/ 2');
  assert.equal(a.cells[1].value, '2');
  assert.equal(a.cells[1].of, '/ 8');
});

ok('주인공 — 암케어: 부위를 모르는 옛 서버 · 비교 없음이면 셋째는 회당 운동(같은 칸 두 번 없음)', () => {
  const g = gridOf('1y', TODAY);
  const h = heroOf('armcare', [care('2026-11-26', { count: 4 }), care('2026-11-30', { count: 6 })], g, null);
  assert.deepEqual(h.cells.map((c) => c.label), ['투구일 암케어', '한 운동', '회당 운동']);
  assert.deepEqual(h.cells.map((c) => c.value), ['–', '10', '5']);
});

ok('주인공 — 고른 주 일~토 한 줄(투구 수, 범위 밖 · 미래는 흐림)', () => {
  const g = gridOf('12w', TODAY);
  const days = weekDays('pitch', [pitch('2026-12-15', 70), pitch('2026-12-15', 10)], g.buckets[12], TODAY);
  assert.equal(days.length, 7);
  assert.equal(days[0].weekday, '일');
  assert.equal(days[2].text, '80');
  assert.equal(days[5].future, true);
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
  assert.deepEqual(sat.bad, [['몸이 일찍 열림', 1]]);
});

ok('투구 — 구성: 종류 차례 고정, 강도 모름은 따로', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  const items = [pitch('2026-12-01', 30, { title: '캐치볼', effortPct: 50 }), pitch('2026-12-02', 60, { effortPct: 95 }), pitch('2026-12-03', 20, { title: '라이브', effortPct: null })];
  assert.deepEqual(mixOf(items, span, 'type')!.rows.map((r) => r.key), ['불펜', '라이브', '캐치볼']);
  const eff = mixOf(items, span, 'effort')!;
  assert.equal(eff.total, 110);
  assert.deepEqual(eff.rows.map((r) => [r.key, r.pitches]), [['high', 60], ['low', 30], ['unknown', 20]]);
});

ok('투구 — 리듬(던진 날 3일부터) · 구속(2일부터, 그날 최고)', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  assert.equal(rhythmOf([pitch('2026-12-01', 1), pitch('2026-12-03', 1)], span, TODAY), null);
  const r = rhythmOf([pitch('2026-12-01', 1), pitch('2026-12-03', 1), pitch('2026-12-08', 1)], span, TODAY)!;
  assert.equal(r.between, 2.5);
  assert.equal(r.longest, 4);
  assert.equal(r.weeks.length, 12);
  assert.equal(r.weeks[10].days[2], 'on');
  assert.equal(r.weeks[11].days[5], 'future');
  assert.equal(velocityOf([pitch('2026-12-01', 30, { maxKmh: 120 })], span), null);
  const v = velocityOf([pitch('2026-12-01', 30, { maxKmh: 120 }), pitch('2026-12-01', 10, { maxKmh: 124 }), pitch('2026-12-05', 30, { maxKmh: 125 })], span)!;
  assert.deepEqual(v.map((x) => x.kmh), [124, 125]);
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

ok('운동 — 체감 강도: 기록 없는 주는 빈칸, 3주부터', () => {
  const g = gridOf('4w', TODAY);
  assert.equal(effortTrend([work('2026-12-01', 5, { intensity: 7 })], g), null);
  const t = effortTrend([work('2026-11-20', 5, { intensity: 6 }), work('2026-12-01', 5, { intensity: 8 }), work('2026-12-09', 5, { intensity: 7 })], g)!;
  assert.equal(t.values.length, 5);
  assert.equal(t.values.filter((v) => v == null).length, 2);
  assert.equal(t.average, 7);
});

ok('암케어 — 같은 날만 투구일 암케어로 센다', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  const p = pitchDayCare([pitch('2026-12-01', 40), pitch('2026-12-03', 40), care('2026-12-01'), care('2026-12-04')], span)!;
  assert.equal(p.pitched, 2);
  assert.equal(p.both, 1);
  assert.deepEqual(p.days.map((d) => d.done), [true, false]);
});

ok('암케어 — 수행 달력: 4일부터, 단계 모름은 done, 미래 · 던진 날', () => {
  assert.equal(careCalendar([care('2026-12-01'), care('2026-12-02'), care('2026-12-03')], TODAY), null);
  const weeks = careCalendar([care('2026-12-01', { tier: 'strength' }), care('2026-12-02'), care('2026-12-03', { tier: 'recovery' }), care('2026-12-16', { tier: 'light' }), pitch('2026-12-16', 30)], TODAY)!;
  assert.equal(weeks.length, 12);
  assert.equal(weeks[11].from, sundayOf(TODAY));
  const cells = weeks.flatMap((w) => w.cells);
  const at = (d: string) => cells.find((c) => c.date === d)!;
  assert.equal(at('2026-12-01').state, 'strength');
  assert.equal(at('2026-12-02').state, 'done');
  assert.equal(at('2026-12-16').state, 'light');
  assert.equal(at('2026-12-16').pitched, true);
  assert.equal(at(TODAY).today, true);
  assert.equal(at(addDays(TODAY, 1)).state, 'future');
});

ok('암케어 — 부위: 옛 서버(부위 칸 없음)면 숨김, 같은 날 두 번은 한 번', () => {
  const span = analysisSpan(gridOf('12w', TODAY));
  assert.equal(areaDays([care('2026-12-01')], span), null);
  const a = areaDays([care('2026-12-01', { areas: ['scapula', 'scapula', 'elbow-inner'] }), care('2026-12-02', { areas: [] })], span)!;
  assert.equal(a.scapula, 1);
  assert.equal(a['elbow-inner'], 1);
  assert.equal(a['shoulder-top'], 0);
});

ok('저장된 고르기 — 모르는 값 · 틀린 날짜는 기본으로, 미래 끝은 오늘까지', () => {
  assert.deepEqual(restoreDashPrefs(null, TODAY), { segment: 'pitch', period: '12w' });
  assert.deepEqual(restoreDashPrefs({ segment: 'armcare', period: '1y' }, TODAY), { segment: 'armcare', period: '1y' });
  assert.deepEqual(restoreDashPrefs({ segment: 'x', period: { from: '2026-12-10', to: '2027-01-01' } }, TODAY), { segment: 'pitch', period: { from: '2026-12-10', to: TODAY } });
  assert.deepEqual(restoreDashPrefs({ period: { from: '2026-12-20', to: '2026-12-01' } }, TODAY).period, '12w');
});

console.log(`\n${n}개 통과`);
