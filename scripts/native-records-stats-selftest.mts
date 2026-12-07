/**
 * RECORDS-CHRISTMAS R1 — 기록 탭의 '저장된 기록' 규칙과 통계 묶기 시험(격리 자료, DB 안 씀).
 * 실행: `node --import ./scripts/native-test-register.mjs scripts/native-records-stats-selftest.mts`
 * - 시작만 한 빈 운동 · 계획만 있는 날은 줄 · 달력 점 · 묶음 · 합계에 안 든다. 완료 체크 · 세트 · 저장된 시간 · 메모는 남는다.
 * - 그날 묶음 줄: 0~1개면 숨김, 섞인 날은 전체 + 있는 묶음만. 고른 묶음이 없다는 게 확인되면 전체로, 받는 중 · 실패면 그대로.
 * - 통계: 지표 넷이 그래프와 표에 같은 묶기 하나로 들어간다. 양 끝 날 포함, 일~토 주, 잘린 첫 · 끝 칸, 달 경계, 0 과 빈칸 구분.
 * 실제 아이폰 그림 · 손가락 · VoiceOver 는 이 시험이 보지 못한다.
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import {
  bucketSizeOf,
  dailyCategories,
  dailyFilterOf,
  niceMax,
  dailyStrip,
  isSavedRecord,
  recordedDays,
  rowOf,
  savedRecords,
  searchRecords,
  settledFilter,
  statsBuckets,
  statsRecords,
  statsSeries,
  statsView,
  STATS_METRICS,
  titleOf,
} from '~/records/model';

let n = 0;
const ok = (cond: unknown, m: string) => {
  assert.ok(cond, m);
  n++;
};
const eq = (a: unknown, b: unknown, m: string) => {
  assert.deepEqual(a, b, m);
  n++;
};

type Training = Extract<RecordItem, { kind: 'training' }>;
const session = (date: string, over: Partial<Training> = {}): Training => ({
  kind: 'training', id: `training:s-${date}`, date, at: `${date}T09:00:00.000Z`, title: '하체', count: 0, minutes: null, active: false,
  exerciseNames: [], status: 'finished', note: null, intensity: null, ...over,
});
const pitch = (date: string, pitches: number, over: Partial<Extract<RecordItem, { kind: 'pitch' }>> = {}): RecordItem => ({
  kind: 'pitch', id: `pitch:${date}-${pitches}-${over.title ?? '불펜'}`, date, at: `${date}T10:00:00.000Z`, title: '불펜', pitches,
  rested: false, maxKmh: null, videos: 0, memo: null, ...over,
});
const checkin = (date: string, condition: number, id = date): RecordItem => ({
  kind: 'checkin', id: `checkin:${id}`, date, at: `${date}T07:00:00.000Z`, condition, sleepQuality: null, note: null,
});

/* ---------- 1. 저장된 기록 규칙 ---------- */
{
  const emptyActive = session('2026-12-05', { active: true, status: 'active' });
  const emptyFinished = session('2026-12-04', { status: 'finished' });
  const activeWithSets = session('2026-12-03', { active: true, status: 'active', setCount: 3, count: 1, exerciseNames: ['스쿼트'] });
  const finishedTimed = session('2026-12-02', { minutes: 40, seconds: 2400 });
  const standaloneChecks: Training = { ...session('2026-12-01'), id: 'training:2026-12-01', at: null, title: '운동', status: 'logged', count: 2, exerciseNames: ['런지', '플랭크'] };
  const standaloneNote: Training = { ...session('2026-11-30'), id: 'training:2026-11-30', at: null, title: '운동 메모', status: 'note', note: '허벅지 피로', intensity: 7 };
  const mergedSession = session('2026-11-29', { count: 2, exerciseNames: ['데드리프트'], note: '좋았음', intensity: 6, minutes: 30, seconds: 1800 });
  const noteOnSession = session('2026-11-28', { active: true, status: 'active', note: '어깨 뻐근', intensity: null });
  const rest = pitch('2026-11-27', 0, { title: '휴식', rested: true });
  const oldPitch = pitch('2024-03-02', 45, { id: 'pitch:6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b', videos: 2, memo: '첫 불펜' });
  const all = [emptyActive, emptyFinished, activeWithSets, finishedTimed, standaloneChecks, standaloneNote, mergedSession, noteOnSession, rest, oldPitch];

  ok(!isSavedRecord(emptyActive), '시작만 한 빈 운동(오늘 · 진행 중)은 저장된 기록이 아님');
  ok(!isSavedRecord(emptyFinished), '끝냈지만 한 것도 메모도 없는 운동도 아님');
  ok(isSavedRecord(activeWithSets), '진행 중이라도 세트를 남겼으면 저장된 기록');
  ok(isSavedRecord(finishedTimed), '저장된 운동 시간');
  ok(isSavedRecord(standaloneChecks), '판 없이 남긴 완료 체크');
  ok(isSavedRecord(standaloneNote), '판 없이 남긴 운동 메모');
  ok(isSavedRecord(mergedSession), '판에 합쳐진 체크 · 메모');
  ok(isSavedRecord(noteOnSession), '빈 판이라도 메모가 있으면 남긴다');
  ok(isSavedRecord(rest), '일부러 쉰 날은 기록');
  ok(isSavedRecord(oldPitch), '오래된 투구 기록');
  eq(savedRecords(all).map((r) => r.id), all.filter((r) => r !== emptyActive && r !== emptyFinished).map((r) => r.id), '저장된 것만, 차례 그대로');
  ok(!recordedDays(all).has('2026-12-05') && !recordedDays(all).has('2026-12-04'), '빈 운동 날엔 달력 점 없음');
  ok(recordedDays(all).has('2024-03-02') && recordedDays(all).has('2026-11-30'), '오래된 투구 · 메모만 있는 날은 점');
  eq(searchRecords(all, '하체', 'all').some((r) => r.id === emptyActive.id || r.id === emptyFinished.id), false, '찾기에도 빈 운동 없음(거르지 않은 목록을 넣어도)');
  ok(searchRecords(all, '하체', 'all').some((r) => r.id === finishedTimed.id), '같은 제목의 실제 운동은 찾힘');
  eq(statsRecords(all, { from: '2026-11-01', to: '2026-12-06' }, 'all', 'all').some((r) => r.id === emptyFinished.id), false, '통계 목록도 같은 규칙(끝낸 빈 운동 포함)');

  eq(rowOf(standaloneNote), { label: '트레이닝', title: '운동 메모', metric: null }, '메모만 있는 줄은 운동 메모');
  eq(rowOf(noteOnSession), { label: '트레이닝', title: '운동 메모', metric: null }, '빈 판의 메모도 운동 메모(진행 중 아님)');
  eq(titleOf(noteOnSession), '운동 메모', '찾기 제목도 운동 메모');
  eq(rowOf(activeWithSets).metric, '진행 중', '한 것이 있는 진행 중 운동은 그대로');
  eq(rowOf(oldPitch), { label: '투구', title: '불펜', metric: '45구' }, '오래된 투구 줄 그대로');
}

/* ---------- 2. 그날 묶음 줄 ---------- */
{
  const day = '2026-12-02';
  const items = [pitch(day, 30), checkin(day, 7), session(day, { active: true, status: 'active' }), pitch('2026-12-03', 20)];
  eq(dailyCategories(items, day), ['pitch', 'condition'], '빈 운동은 묶음에 안 듦, 차례는 투구 · 트레이닝 · 컨디션');
  eq(dailyStrip(['pitch', 'condition'], 'all'), ['all', 'pitch', 'condition'], '섞인 날은 전체 + 있는 묶음');
  eq(dailyStrip(['pitch'], 'all'), null, '하나뿐이면 숨김');
  eq(dailyStrip([], 'all'), null, '없으면 숨김');
  eq(dailyStrip(['pitch'], 'pitch'), null, '고른 묶음이 그날 하나뿐이면 숨김');
  eq(dailyStrip(['training'], 'pitch'), ['all', 'pitch', 'training'], '아직 확인 전이면 고른 묶음을 보여 빠져나갈 수 있게');
  eq(dailyStrip([], 'condition'), ['all', 'condition'], '빈 날 · 확인 전에도 전체로 돌아갈 단추');
  eq(settledFilter('pitch', ['pitch', 'training'], true), 'pitch', '새 날에도 있으면 그대로');
  eq(settledFilter('pitch', ['training'], true), 'all', '다 받고 없으면 전체로');
  eq(settledFilter('pitch', ['training'], false), 'pitch', '옛 달을 받는 중 · 실패면 그대로');
  eq(settledFilter('all', [], true), 'all', '전체는 그대로');
  eq(dailyFilterOf(['training'], 'training'), 'all', '줄이 숨은 날은 그날 전체(투구 기록 남기기 단추가 사라지지 않게)');
  eq(dailyFilterOf(['pitch'], 'condition'), 'condition', '확인 전 · 고른 묶음이 없으면 그 묶음(빠져나갈 칩이 보임)');
  eq(dailyFilterOf(['pitch', 'training'], 'training'), 'training', '섞인 날은 고른 묶음');
  eq(dailyFilterOf([], 'all'), 'all', '빈 날');
}

/* ---------- 3 · 4. 통계 묶기 ---------- */
{
  eq(bucketSizeOf('7', { from: '2026-11-30', to: '2026-12-06' }), 'day', '7일은 날');
  eq(bucketSizeOf('30', { from: '2026-11-07', to: '2026-12-06' }), 'day', '30일은 날');
  eq(bucketSizeOf('90', { from: '2026-09-08', to: '2026-12-06' }), 'week', '90일은 주');
  eq(bucketSizeOf({ from: '2026-12-06', to: '2026-12-06' }, { from: '2026-12-06', to: '2026-12-06' }), 'day', '직접 하루');
  eq(bucketSizeOf({ from: '2026-11-07', to: '2026-12-06' }, { from: '2026-11-07', to: '2026-12-06' }), 'day', '직접 30일은 날');
  eq(bucketSizeOf({ from: '2026-11-06', to: '2026-12-06' }, { from: '2026-11-06', to: '2026-12-06' }), 'week', '직접 31일은 주');
  eq(bucketSizeOf({ from: '2026-09-08', to: '2026-12-06' }, { from: '2026-09-08', to: '2026-12-06' }), 'week', '직접 90일은 주');
  eq(bucketSizeOf({ from: '2026-09-07', to: '2026-12-06' }, { from: '2026-09-07', to: '2026-12-06' }), 'month', '직접 91일은 달');

  /* 2026-11-26(목) – 2026-12-12(토): 첫 주 잘림(목~토), 가운데 온주(일 11-29 ~ 토 12-05), 끝 주(일 12-06 ~ 토 12-12) */
  eq(statsBuckets({ from: '2026-11-26', to: '2026-12-12' }, 'week'), [
    { from: '2026-11-26', to: '2026-11-28' },
    { from: '2026-11-29', to: '2026-12-05' },
    { from: '2026-12-06', to: '2026-12-12' },
  ], '일~토 주, 첫 칸은 고른 첫날부터 잘림');
  eq(statsBuckets({ from: '2026-11-29', to: '2026-12-01' }, 'week'), [{ from: '2026-11-29', to: '2026-12-01' }], '일요일 시작 · 끝 칸 잘림');
  eq(statsBuckets({ from: '2026-12-05', to: '2026-12-06' }, 'week'), [{ from: '2026-12-05', to: '2026-12-05' }, { from: '2026-12-06', to: '2026-12-06' }], '토요일 · 일요일은 다른 주');
  eq(statsBuckets({ from: '2026-10-15', to: '2027-01-10' }, 'month'), [
    { from: '2026-10-15', to: '2026-10-31' },
    { from: '2026-11-01', to: '2026-11-30' },
    { from: '2026-12-01', to: '2026-12-31' },
    { from: '2027-01-01', to: '2027-01-10' },
  ], '달 경계 · 해 넘김, 첫 · 끝 달 잘림');
  eq(statsBuckets({ from: '2026-12-06', to: '2026-12-06' }, 'day'), [{ from: '2026-12-06', to: '2026-12-06' }], '하루');

  const range = { from: '2026-11-26', to: '2026-12-12' };
  const items: RecordItem[] = [
    pitch('2026-11-25', 99),                                  // 범위 밖(하루 전)
    pitch('2026-11-26', 30),                                  // 첫날 포함
    pitch('2026-11-26', 0, { title: '캐치볼' }),               // 실제 0구 — 세션 1회
    pitch('2026-11-28', 0, { title: '휴식', rested: true }),   // 쉰 날 — 안 셈
    pitch('2026-11-28', 12, { id: 'pitch:measure-a', title: '구속 측정', measurement: true }), // 측정만 — 안 셈
    pitch('2026-12-12', 40),                                  // 끝날 포함
    pitch('2026-12-13', 99),                                  // 범위 밖(하루 뒤)
    session('2026-11-27', { minutes: 31, seconds: 1850 }),
    session('2026-11-27', { id: 'training:dup', minutes: 1, seconds: 50 }),
    session('2026-12-01', { status: 'partial', minutes: 20, seconds: 1210 }),
    session('2026-12-02', { active: true, status: 'active', setCount: 2, count: 1 }), // 진행 중 — 시간 모름
    session('2026-12-03', { status: 'finished', count: 2 }),                          // 시간 없는 체크 — 시간 안 지어냄
    { ...session('2026-12-04'), id: 'training:2026-12-04', status: 'note', note: '메모만', intensity: 8 },
    checkin('2026-11-26', 8), checkin('2026-11-27', 6),
    checkin('2026-12-06', 4), checkin('2026-12-07', 5), checkin('2026-12-08', 9),
  ];
  const dup = [...items, items[1]];
  const pitches = statsSeries(dup, range, 'week', 'pitches');
  eq(pitches.buckets.map((b) => [b.from, b.value, b.samples]), [['2026-11-26', 30, 2], ['2026-11-29', null, 0], ['2026-12-06', 40, 1]], '투구 수: 0구 세션은 관측, 빈 주는 빈칸(0 아님), 같은 기록 두 번 안 셈');
  eq([pitches.total, pitches.samples], [70, 3], '투구 수 합계 · 양 끝 날 포함');
  const sessions = statsSeries(items, range, 'week', 'pitchSessions');
  eq(sessions.buckets.map((b) => b.value), [2, null, 1], '투구 세션: 쉰 날 · 측정 빼고 기록마다 하나');
  eq(sessions.total, 3, '투구 세션 합계');
  const minutes = statsSeries(items, range, 'week', 'workoutMinutes');
  eq(minutes.buckets.map((b) => b.value), [(1850 + 50) / 60, 1210 / 60, null], '운동 시간: 저장된 초를 더한 뒤 분(반올림 전), 진행 중 · 체크만 · 메모는 시간 없음');
  eq(minutes.samples, 3, '시간 아는 운동만 관측');
  const condition = statsSeries(items, range, 'week', 'condition');
  eq(condition.buckets.map((b) => [b.value, b.samples]), [[7, 2], [null, 0], [6, 3]], '컨디션: 칸 안 관측의 평균, 잘린 주도 그대로');
  eq(condition.total, (8 + 6 + 4 + 5 + 9) / 5, '전체 평균은 칸 평균의 평균이 아니라 모든 관측의 평균');
  const empty = statsSeries(items, { from: '2026-10-01', to: '2026-10-07' }, 'day', 'pitches');
  eq([empty.total, empty.samples, empty.buckets.every((b) => b.value == null)], [null, 0, true], '관측 없는 기간은 합계도 없음(0 안 지어냄)');
  const daily = statsSeries(items, { from: '2026-11-26', to: '2026-11-28' }, 'day', 'pitches');
  eq(daily.buckets.map((b) => b.value), [30, null, null], '날 칸 — 쉰 날 · 측정만 있는 날은 빈칸');
  const monthly = statsSeries(items, range, 'month', 'pitches');
  eq(monthly.buckets.map((b) => [b.from, b.to, b.value]), [['2026-11-26', '2026-11-30', 30], ['2026-12-01', '2026-12-12', 40]], '달 칸 잘림 — 같은 기록 · 같은 합계');
  /* 지표 · 목록 독립 — 화면(stats.tsx)이 부르는 statsView 그대로 */
  const base = statsView(items, range, 'week', 'pitches', { filter: 'all', training: 'all', query: '' });
  for (const list of [
    { filter: 'condition' as const, training: 'all' as const, query: '' },
    { filter: 'training' as const, training: 'drill' as const, query: '' },
    { filter: 'all' as const, training: 'all' as const, query: '메모만' },
  ]) {
    const v = statsView(items, range, 'week', 'pitches', list);
    eq(v.series, base.series, `목록 거르기(${list.filter}/${list.training}/${list.query || '-'})가 바뀌어도 그래프 · 표는 그대로`);
    ok(v.list.length !== base.list.length, `목록은 거르기를 따른다(${list.filter}/${list.training}/${list.query || '-'})`);
  }
  eq(statsView(items, range, 'week', 'condition', { filter: 'pitch', training: 'all', query: '' }).list.map((r) => r.kind).every((k) => k === 'pitch'), true, '지표를 바꿔도 목록 묶음은 그대로');
  eq([niceMax(0), niceMax(0.4), niceMax(1), niceMax(2), niceMax(3), niceMax(70), niceMax(250)], [1, 1, 1, 2, 5, 100, 500], '막대 위 끝은 정수 단위(2.5 · 0.5 없음)');
  eq(STATS_METRICS.map((m) => [m.value, m.label, m.unit, m.chart]), [
    ['pitches', '투구 수', '구', 'bar'], ['pitchSessions', '투구 세션', '회', 'bar'], ['workoutMinutes', '운동 시간', '분', 'bar'], ['condition', '컨디션', '/10', 'line'],
  ], '지표 넷 · 단위 · 그래프 모양');
  const old = statsSeries([pitch('2024-03-02', 45)], { from: '2024-03-01', to: '2024-03-31' }, 'day', 'pitches');
  eq(old.total, 45, '최근 창 밖 오래된 기록도 셈');
}

console.log(`native-records-stats: ${n}개 통과`);
