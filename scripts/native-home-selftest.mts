/**
 * 싱커 홈 개편(2026-10-27 시안 1 볼 컨트롤 + 새 하단) 시험 — `npm run native-home:test`.
 * 회귀 위험이 큰 규칙만: 입체 공의 돌림 · 비춤(로고 · 실밥이 구면에 붙어 앞쪽만), 주간 보드(월요일 시작 · 기록한 날 수는 날짜 하나에 한 번 · 휴식도 기록 ·
 * 앞날 안 셈 · 달 · 해 넘김), 지금 할 일 차례와 완료 수(운동 일정 없는 날은 분모에서 뺌).
 * 2026-10-29 기록 탭: 시간순(최근 위 · 시각 모름 맨 뒤) · 거르기 + 찾기 · 달 칸(월요일부터 · 윤년) · 달 넘김 날짜, 투구 탭 최근 투구 차례.
 * 실제 아이폰의 그림 · 손가락은 이 시험이 보지 못한다(폰에서 확인).
 */
import assert from 'node:assert/strict';

import { buildHomeBoard, type HomeBoardInput } from '@/lib/report/home-board';
import { nextAction, pitchCard, todayCount, workoutCard } from '~/home/plan-model';
import type { RecordItem } from '@/lib/records/day-records';
import { byTimeDesc, dayRecords, kindsOn, monthCells, sameDayIn, searchRecords, shiftMonth, weekOf } from '~/records/model';
import { recentPitchLogs } from '~/pitch/home-summary';
import { dotStart, keepSelected, railIndex } from '~/dugout/rail-model';

let n = 0;
const ok = (cond: unknown, m: string) => {
  assert.ok(cond, m);
  n++;
};
const eq = (a: unknown, b: unknown, m: string) => {
  assert.deepEqual(a, b, m);
  n++;
};

/* ── 2. 주간 보드 ── */
const base: HomeBoardInput = {
  today: '2026-10-27',
  pitchDays: {},
  olderLastLog: null,
  velocityByDay: {},
  bestBefore: null,
  bestBeforeDate: null,
  conditionByDay: {},
  checkinDays: [],
  workoutDays: [],
  load: { zone: null, ratio: null },
};
{
  const empty = buildHomeBoard(base);
  eq(empty.weekStart, '2026-10-26', '화요일이면 그 주 월요일부터');
  eq(
    empty.week.map((d) => d.date),
    ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'],
    '일곱 칸 · 달 넘김'
  );
  eq([empty.weekDays, empty.lastPitch, empty.bestVelocity, empty.load, empty.condition], [0, null, null, null, null], '기록 없는 새 사용자는 0 · 없음(지어낸 값 없음)');
  const b = buildHomeBoard({
    ...base,
    pitchDays: { '2026-10-26': { pitches: 0, rest: true }, '2026-10-27': { pitches: 42, rest: false }, '2026-10-28': { pitches: 30, rest: false } },
    checkinDays: ['2026-10-27', '2026-10-27', '2026-10-29'],
    workoutDays: ['2026-10-27'],
    conditionByDay: { '2026-10-27': 7 },
    velocityByDay: { '2026-10-20': 121.4, '2026-10-24': 124.2, '2026-10-28': 130 },
  });
  eq(b.weekDays, 2, '오늘 셋을 남겨도 1일 · 쉰 날도 기록 · 앞날(10-28 · 10-29)은 안 셈');
  eq(b.week[0].pitch, 'rest', '쉰 날 줄만 있으면 휴식');
  eq([b.week[2].pitch, b.week[3].checkin], [null, false], '앞날 칸은 비어 있음');
  eq(b.lastPitch, { date: '2026-10-27', pitches: 42, rested: false }, '마지막 투구 기록 = 오늘 42구(앞날 줄은 안 봄)');
  eq(b.bestVelocity, { kmh: 124.2, date: '2026-10-24', scope: 'recent' }, '최근 6주 최고 · 앞날 값은 안 봄');
  eq(b.condition, { value: 7, label: '보통' }, '컨디션 이름은 체크인 흐름과 같은 5단계');
  const all = buildHomeBoard({ ...base, bestBefore: 118, bestBeforeDate: '2026-08-01' });
  eq(all.bestVelocity, { kmh: 118, date: '2026-08-01', scope: 'all' }, '6주 안에 없으면 그 전 최고 · 제목은 전체');
  const old = buildHomeBoard({ ...base, olderLastLog: { date: '2026-07-01', pitches: 0, rest: true } });
  eq(old.lastPitch, { date: '2026-07-01', pitches: 0, rested: true }, '6주 넘게 비면 그 전 마지막 기록');
  const load = buildHomeBoard({ ...base, load: { zone: 'optimal', ratio: 1.05, chronic: 400, acute: 420 } });
  ok(load.load?.ratio === 1.05 && load.load.level === 'safe' && load.load.label.length > 0, '부하는 서버 판정(loadSignalOf)의 이름으로');
  eq(buildHomeBoard({ ...base, today: '2026-11-01' }).weekStart, '2026-10-26', '일요일이면 그 주(지난 월요일부터)');
  const ny = buildHomeBoard({ ...base, today: '2027-01-01' });
  eq([ny.weekStart, ny.week[6].date], ['2026-12-28', '2027-01-03'], '해 넘김');
}

/* ── 3. 지금 할 일 · 오늘 플랜 ── */
{
  const rings = (training: { value: number; none?: boolean }) => [
    { key: 'checkin' as const, label: '체크인', value: 1, caption: '' },
    { key: 'pitch' as const, label: '투구', value: 1, caption: '' },
    { key: 'training' as const, label: '운동', value: training.value, caption: '', ...(training.none ? { none: true } : {}) },
  ];
  const w = { label: '하체', done: 0, total: 5, minutes: 18, leftMinutes: 18, checkin: 'before' as const };
  const h = { checkinDone: false, pitchDone: false, pitchLocked: false, recovering: false, painWords: null, rings: rings({ value: 0 }), workout: w };
  eq(nextAction({ ...h, painWords: ['아파'] }).key, 'painCheck', '메모에 통증 말이 있으면 확인이 먼저');
  eq(nextAction(h).key, 'checkin', '체크인 전');
  eq(nextAction({ ...h, checkinDone: true }).key, 'pitch', '체크인 뒤 투구');
  eq(nextAction({ ...h, checkinDone: true, pitchLocked: true }).key, 'pitchSetup', '투구가 잠기면 첫 설정');
  const work = nextAction({ ...h, checkinDone: true, pitchDone: true, recovering: true });
  eq([work.key, work.title], ['workout', '오늘 회복 운동'], '회복 날의 운동');
  eq(nextAction({ ...h, checkinDone: true, pitchDone: true, workout: { ...w, done: 5 }, rings: rings({ value: 1 }) }).key, 'done', '다 함');
  const noPlan = nextAction({ ...h, checkinDone: true, pitchDone: true, workout: null, rings: rings({ value: 0, none: true }) });
  eq([noPlan.key, noPlan.sub], ['done', '체크인 · 투구'], '운동 일정 없는 날은 둘만으로 다 함');
  eq(todayCount({ rings: rings({ value: 0, none: true }) }), { done: 2, total: 2 }, '일정 없는 운동은 분모에서 뺌');
  eq(todayCount({ rings: rings({ value: 0.4 }) }), { done: 2, total: 3 }, '반쯤 한 운동은 안 셈');
  eq(workoutCard(null, false).value, '일정 없음', '일정 없으면 가짜 0/5 대신 일정 없음');
  eq(workoutCard(w, false).meta, '저장된 운동 · 체크인 반영 전', '체크인 전에 만든 운동');
  eq(workoutCard({ ...w, checkin: 'applied' }, false).meta, '예상 18분 · 체크인 반영', '체크인을 본 운동만 반영이라 말함');
  ok(workoutCard({ ...w, checkin: 'changed' }, false).meta.includes('바뀌었어요'), '체크인 뒤 상태가 바뀐 운동');
  eq(workoutCard({ ...w, done: 2 }, false).state, 'doing', '하는 중');
  eq(workoutCard(w, true).state, 'locked', '트레이닝이 잠기면 설정으로');
  const board = buildHomeBoard({ ...base, pitchDays: { '2026-10-27': { pitches: 0, rest: true } } });
  eq(pitchCard({ pitchDone: true, pitchLocked: false, board, today: '2026-10-27' }).value, '휴식', '쉰 날은 휴식으로');
  eq(pitchCard({ pitchDone: false, pitchLocked: false, board, today: '2026-10-27' }).value, '기록 전', '기록 전');
}

/* ── 기록 탭(2026-10-29) ── */
{
  const P = (id: string, date: string, at: string | null, extra: Partial<Extract<RecordItem, { kind: 'pitch' }>> = {}): RecordItem => ({
    kind: 'pitch', id, date, at, title: '불펜', pitches: 40, rested: false, maxKmh: null, videos: 0, memo: null, ...extra,
  });
  const items: RecordItem[] = [
    P('p1', '2026-10-27', '2026-10-27T09:42:00Z', { memo: '앞발 착지 확인' }),
    { kind: 'armcare', id: 'a1', date: '2026-10-27', at: null, count: 5 },
    { kind: 'training', id: 't1', date: '2026-10-27', at: '2026-10-27T08:20:00Z', title: '하체 · 코어', count: 6, minutes: 35, active: false },
    { kind: 'checkin', id: 'c1', date: '2026-10-27', at: '2026-10-27T10:30:00Z', condition: 7, sleepQuality: 4, note: null },
    P('p2', '2026-10-25', '2026-10-25T08:00:00Z', { title: '캐치볼' }),
  ];
  eq(dayRecords(items, '2026-10-27', 'all').map((r) => r.id), ['c1', 'p1', 't1', 'a1'], '최근 시각 위 · 시각 모름(암케어) 맨 뒤 — 투구라고 앞당기지 않음');
  eq(dayRecords(items, '2026-10-27', 'training').map((r) => r.id), ['t1', 'a1'], '트레이닝 거르기에 암케어도');
  eq(dayRecords(items, '2026-10-27', 'condition').map((r) => r.id), ['c1'], '컨디션 = 체크인');
  eq(dayRecords(items, '2026-10-26', 'all'), [], '빈 날');
  eq(searchRecords(items, '착지', 'all').map((r) => r.id), ['p1'], '메모로 찾기');
  eq(searchRecords(items, '캐치볼', 'condition'), [], '찾기 + 거르기가 같이');
  eq(searchRecords(items, '10월 25일', 'all').map((r) => r.id), ['p2'], '날짜 말로 찾기');
  eq(searchRecords(items, '   ', 'all'), [], '빈 찾기는 결과 없음');
  eq(searchRecords(items, '불펜', 'all').map((r) => r.id), ['p1'], '찾기 결과도 최근 날 먼저 · 한 번씩');
  ok(byTimeDesc(items[4], items[0]) > 0, '다른 날이면 최근 날 먼저');
  eq(kindsOn(items, '2026-10-27'), 3, '그날 종류 수 — 투구 · 트레이닝(운동 + 암케어 한 묶음) · 컨디션');
  eq(weekOf('2026-11-01'), ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'], '주는 월요일부터 · 달 넘김');
  const oct = monthCells('2026-10');
  eq([oct.filter((x) => x == null).length, oct.filter(Boolean).length], [3, 31], '2026년 10월 1일은 목요일 — 앞 빈칸 셋');
  eq(monthCells('2028-02').filter(Boolean).length, 29, '윤년 2월');
  eq([shiftMonth('2026-12', 1), shiftMonth('2026-01', -1)], ['2027-01', '2025-12'], '해 넘김');
  eq(sameDayIn('2026-02', '2026-01-31'), '2026-02-28', '달 넘김 때 없는 날은 그 달 끝');
}

/* ── 투구 탭 최근 투구(2026-10-29) ── */
{
  const L = (id: string, date: string, createdAt: string) => ({
    id, date: `${date}T00:00:00.000Z`, sessionType: '불펜', pitchCount: 30, intensity: null, effortPct: null, maxVelocity: null, avgVelocity: null,
    memo: null, videoPaths: [], satisfaction: null, cuesGood: [], cuesBad: [], createdAt,
  });
  const logs = [L('a', '2026-10-20', '1'), L('b', '2026-10-27', '1'), L('c', '2026-10-27', '2'), L('d', '2026-10-30', '1'), L('b', '2026-10-27', '1')];
  eq(recentPitchLogs(logs, '2026-10-28', 3).map((l) => l.id), ['c', 'b', 'a'], '앞날 빼고 최근 날 · 나중에 남긴 것 먼저 · 같은 기록 한 번');
}

/* ── 덕아웃 같이 연습 카드 넘기기(2026-10-29) — 고른 모임은 id 로 ── */
{
  const A = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  eq(keepSelected(A, [{ id: 'x' }, ...A], 'b'), 'b', '앞에 모임이 더해져도 같은 모임');
  eq(keepSelected(A, [{ id: 'a' }, { id: 'c' }], 'b'), 'c', '고른 모임이 사라지면 그 자리 근처');
  eq(keepSelected(A, [{ id: 'a' }], 'c'), 'a', '목록이 줄면 끝 카드');
  eq(keepSelected(null, A, null), 'a', '처음은 첫 모임');
  eq(keepSelected(A, [], 'a'), null, '모임이 없으면 고른 것 없음');
  eq(railIndex(0, 300, 3), 0, '처음 자리');
  eq(railIndex(290, 300, 3), 1, '끝 카드 여백만큼 덜 가도 그 카드(카드 폭 − 22)');
  eq(railIndex(5000, 300, 3), 2, '넘쳐도 마지막 카드');
  eq(railIndex(100, 0, 3), 0, '폭을 모르면 0');
  eq([dotStart(0, 3, 5), dotStart(0, 20, 5), dotStart(10, 20, 5), dotStart(19, 20, 5)], [0, 0, 8, 15], '점은 다섯 개까지 · 지금 자리 둘레 · 양끝에 붙음');
}

console.log(`native-home: ${n}개 통과`);
