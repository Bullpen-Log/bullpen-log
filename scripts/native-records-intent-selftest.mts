/**
 * 기록 탭 한곳 보기(PITCH-RECORDS-MINIMAL01 R2) 시험 — `node --import ./scripts/native-test-register.mjs scripts/native-records-intent-selftest.mts`.
 * 회귀 위험이 큰 곳만: 다른 탭이 기록 탭을 여는 약속(날짜 · 묶음 · 기록 하나 · 최근)의 거르기와 주소 왕복, 옛 주소(투구 기록 달력 ?view=log ·
 * 그날 투구 읽기 /pitch-log/<날짜>)의 옮김과 입력 채우기 주소는 안 옮김, '최근' 입구의 날, 기록 탭 부탁 통로(판이 붙기 전 · 붙은 뒤 · 두 번 · 로그아웃),
 * 한 줄 글('불펜 · 35구', '근력 · 42분'), 하단 탭 차례(홈 · 코치 · 기록 · 투구 · 트레이닝 · 덕아웃)와 판 15 사이트 탭.
 * 실제 아이폰의 그림 · 손가락 · 판 넘기기는 이 시험이 보지 못한다(폰에서 확인).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RecordItem } from '@/lib/records/day-records';
import { calendarDayTone, koreanHolidayOf } from '@/lib/korean-holidays';
import { weekStartKey } from '@/lib/pitch-stats';
import { APP_RECORDS_LEVEL, APP_TABS, APP_TABS_V15, RECORDS_HREF } from '@/lib/nav';
import {
  categoryOfRecordId,
  dateOfRecord,
  isDateKey,
  pitchLogIdOf,
  RECORDS_PATH,
  recordsHref,
  recordsIntent,
  recordsIntentOfHref,
  resolveRecentDate,
} from '~/records/intent';
import { detailOf, groupByDate, monthWeeks, recordsRange, recordsRangeChunks, recordsStats, rowOf, searchRecords, statsRecords } from '~/records/model';
import { clearTabIntents, openRecordsAt, openTabAt, subscribeRecordsIntent } from '~/shell/tab-intent';

let n = 0;
const ok = (cond: unknown, m: string) => {
  assert.ok(cond, m);
  n++;
};
const eq = (a: unknown, b: unknown, m: string) => {
  assert.deepEqual(a, b, m);
  n++;
};
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UUID = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';

/* ── 1. 약속 거르기 — 모르는 값은 버리고 화면이 죽지 않게 ── */
{
  eq(recordsIntent(), { date: null, category: 'all', recordId: null, recent: false }, '빈 부탁 = 오늘 · 전체');
  ok(isDateKey('2028-02-29') && !isDateKey('2026-02-30') && !isDateKey('2026-1-05') && !isDateKey(20261105), '날짜 키는 실제 있는 날만');
  eq(recordsIntent({ date: '2026-02-30' }).date, null, '없는 날은 버림(오늘로)');
  eq(recordsIntent({ category: 'nutrition' }).category, 'all', '모르는 묶음은 전체');
  eq(recordsIntent({ recordId: 'pitch:../x' }).recordId, null, '꼴이 틀린 기록 번호는 버림');
  eq(recordsIntent({ recordId: `pitch:${UUID}`, category: 'training' }).recordId, null, '묶음과 다른 종류의 기록은 버림(묶음을 몰래 안 바꿈)');
  eq(recordsIntent({ recordId: 'armcare:2026-11-20', category: 'training' }).recordId, 'armcare:2026-11-20', '암케어는 트레이닝 묶음');
  eq(recordsIntent({ recordId: 'checkin:abc', category: 'all' }).recordId, 'checkin:abc', '전체 묶음은 어느 기록이든');
  eq(recordsIntent({ date: '2026-11-20', recent: true }).recent, false, '날짜를 주면 최근이 아님');
  eq(recordsIntent({ recent: 'yes' }).recent, false, '최근은 true 만');
  eq([categoryOfRecordId(`pitch:${UUID}`), categoryOfRecordId('drill:2026-11-20'), categoryOfRecordId('checkin:x'), categoryOfRecordId('nope:1')], ['pitch', 'training', 'condition', null], '기록 번호 → 묶음');
}

/* ── 2. 주소 왕복 — 탭 콜백 · leaveTo · 푸시가 모두 이 주소를 실어 나른다 ── */
{
  const cases = [
    {},
    { date: '2026-11-25' },
    { date: '2026-11-25', category: 'pitch' as const },
    { date: '2026-11-24', category: 'pitch' as const, recordId: `pitch:${UUID}` },
    { category: 'training' as const, recent: true },
    { date: '2026-11-01', category: 'condition' as const },
  ];
  for (const c of cases) eq(recordsIntentOfHref(recordsHref(c)), recordsIntent(c), `왕복 ${recordsHref(c)}`);
  eq(recordsHref(), RECORDS_PATH, '빈 부탁은 쿼리 없는 /records(탭 누름과 같은 뜻 — 보던 날짜를 안 바꿈)');
  eq(recordsHref({ date: '2026-11-24', category: 'pitch', recordId: `pitch:${UUID}` }), `/records?date=2026-11-24&cat=pitch&id=pitch%3A${UUID}`, '기록 번호는 인코딩');
  eq(recordsIntentOfHref(`/records?id=pitch:${UUID}`)?.recordId, `pitch:${UUID}`, '인코딩 안 한 번호도');
  eq(recordsIntentOfHref('/records?id=%E0%A4%A')?.recordId, null, '깨진 인코딩은 버림');
  eq(recordsIntentOfHref('/records/')?.category, 'all', '끝 / 는 같은 곳');
  eq(recordsIntentOfHref('/records?date=zzz&cat=zzz'), recordsIntent(), '엉터리 쿼리는 오늘 · 전체');
  eq([recordsIntentOfHref('/recordsx'), recordsIntentOfHref('records'), recordsIntentOfHref('https://x.test/records')], [null, null, null], '기록 탭 주소가 아니면 null');
}

/* ── 3. 옛 주소 — 남긴 기록 읽기만 옮기고 입력 · 영상 흐름은 그대로 ── */
{
  eq(recordsIntentOfHref('/videos?view=log'), recordsIntent({ category: 'pitch', recent: true }), '옛 투구 기록 달력 → 최근 투구');
  eq(recordsIntentOfHref('/videos?view=log&date=2026-11-20'), recordsIntent({ category: 'pitch', date: '2026-11-20' }), '날짜를 실은 옛 달력 → 그날 투구');
  eq(recordsIntentOfHref('/pitch-log/2026-11-20'), recordsIntent({ category: 'pitch', date: '2026-11-20' }), '그날 투구 읽기 → 그날 투구');
  eq(recordsIntentOfHref('/pitch-log/2026-02-30'), recordsIntent({ category: 'pitch', recent: true }), '없는 날 투구 읽기 → 최근 투구');
  eq(
    [
      recordsIntentOfHref('/pitch-log/2026-11-20?drill=12&pct=60'),
      recordsIntentOfHref('/videos'),
      recordsIntentOfHref('/videos?view=videos'),
      recordsIntentOfHref('/videos?date=2026-11-20'),
      recordsIntentOfHref('/pitch/2026-11-20'),
      recordsIntentOfHref('/pitch/edit?date=2026-11-20'),
      recordsIntentOfHref('/training/day/2026-11-20'),
    ],
    [null, null, null, null, null, null, null],
    '드릴 공 채우기 · 투구 첫 화면 · 투구 영상 달력 · 그날 투구 화면 · 입력 창 · 운동 기록 화면은 그대로'
  );
}

/* ── 4. '최근' 입구 · 기록 하나 · 투구 번호 ── */
{
  const R = (kind: RecordItem['kind'], id: string, date: string) => ({ kind, id, date }) as Pick<RecordItem, 'kind' | 'id' | 'date'>;
  const items = [R('pitch', `pitch:${UUID}`, '2026-11-18'), R('armcare', 'armcare:2026-11-21', '2026-11-21'), R('checkin', 'checkin:c1', '2026-11-22'), R('pitch', 'pitch:future', '2026-11-30')];
  eq(resolveRecentDate(items, 'pitch', '2026-11-25'), '2026-11-18', '최근 투구 — 앞날 기록은 안 셈');
  eq(resolveRecentDate(items, 'training', '2026-11-25'), '2026-11-21', '트레이닝 묶음에 암케어');
  eq(resolveRecentDate(items, 'all', '2026-11-25'), '2026-11-22', '전체는 가장 최근 아무 기록');
  eq(resolveRecentDate([], 'pitch', '2026-11-25'), '2026-11-25', '기록이 없으면 오늘');
  eq([dateOfRecord(items, 'checkin:c1'), dateOfRecord(items, 'checkin:none')], ['2026-11-22', null], '가리킨 기록의 날');
  eq([pitchLogIdOf(`pitch:${UUID}`), pitchLogIdOf('training:2026-11-20'), pitchLogIdOf('pitch:')], [UUID, null, null], '투구 줄 번호 → 실제 투구 기록 번호');
}

/* ── 5. 기록 탭 부탁 통로 — 판이 붙기 전(차가운 시작) · 붙은 뒤(이미 기록 탭) · 두 번 · 로그아웃 ── */
{
  clearTabIntents();
  const got: unknown[] = [];
  openRecordsAt(recordsIntent({ date: '2026-11-01' }));
  openRecordsAt(recordsIntent({ date: '2026-11-02', category: 'pitch' }));
  const off = subscribeRecordsIntent((i) => got.push(i));
  eq(got, [recordsIntent({ date: '2026-11-02', category: 'pitch' })], '붙기 전 부탁은 마지막 하나만, 붙을 때 한 번');
  const off2 = subscribeRecordsIntent((i) => got.push(['second', i]));
  eq(got.length, 1, '꺼낸 부탁은 다시 안 줌(두 번째 판에 또 안 감)');
  off2();
  openRecordsAt(recordsIntent({ date: '2026-11-03', category: 'training' }));
  eq(got.at(-1), recordsIntent({ date: '2026-11-03', category: 'training' }), '붙어 있으면 바로');
  openTabAt('records', '2026-11-04');
  eq(got.at(-1), recordsIntent({ date: '2026-11-04' }), '옛 날짜 부탁(openTabAt)도 같은 통로 · 전체');
  off();
  openRecordsAt(recordsIntent({ date: '2026-11-05' }));
  clearTabIntents();
  const late: unknown[] = [];
  const off3 = subscribeRecordsIntent((i) => late.push(i));
  eq(late, [], '로그아웃(계정 바뀜) 뒤에는 앞사람 부탁이 안 옴');
  off3();
}

/* ── 6. 한 줄 글 — 작은 묶음 이름 · 제목 · 실제 값 하나(모르면 비움) ── */
{
  const base = { date: '2026-11-25', at: null } as const;
  eq(rowOf({ ...base, kind: 'pitch', id: 'pitch:a', title: '불펜', pitches: 35, rested: false, maxKmh: null, videos: 0, memo: null }), { label: '투구', title: '불펜', metric: '35구' }, '불펜 · 35구');
  eq(rowOf({ ...base, kind: 'pitch', id: 'pitch:b', title: '휴식', pitches: 0, rested: true, maxKmh: null, videos: 0, memo: null }), { label: '투구', title: '휴식', metric: null }, '휴식은 값 없이(0구 아님)');
  eq(rowOf({ ...base, kind: 'training', id: 'training:1', title: '근력', count: 6, minutes: 42, active: false }).metric, '42분', '근력 · 42분');
  eq(rowOf({ ...base, kind: 'training', id: 'training:2', title: '근력', count: 2, minutes: null, active: true }).metric, '진행 중', '하는 중');
  eq(rowOf({ ...base, kind: 'training', id: 'training:3', title: '운동', count: 4, minutes: null, active: false }).metric, '4종목', '시간을 모르면 종목 수');
  eq(rowOf({ ...base, kind: 'training', id: 'training:4', title: '운동', count: 0, minutes: null, active: false }).metric, null, '값이 없으면 비움');
  eq(rowOf({ ...base, kind: 'armcare', id: 'armcare:x', count: 5 }), { label: '트레이닝', title: '암케어', metric: '5동작' }, '암케어 · 5동작');
  eq(rowOf({ ...base, kind: 'drill', id: 'drill:x', count: 3 }), { label: '트레이닝', title: '투구 레슨', metric: '드릴 3개' }, '메커니즘 · 드릴 3개');
  eq(rowOf({ ...base, kind: 'checkin', id: 'checkin:x', condition: 7, sleepQuality: null, note: null }), { label: '컨디션', title: '체크인', metric: '7/10' }, '체크인 · 7/10');
}

/* ── 7. 하단 탭 — 기록은 하나. 사이트(판 15) · 앱 기본 탭이 같은 차례(2026-12-07 김민: 홈 · 투구 · 트레이닝 · 기록, 코치는 뒤) ── */
{
  const order = ['/today', '/videos', '/training?view=home', RECORDS_HREF, '/coach', '/?dugout=1'];
  eq(APP_TABS_V15.map((t) => t.href), order, '판 15 사이트 탭 차례 — 홈 · 투구 · 트레이닝 · 기록 · 코치 · 덕아웃');
  eq(APP_TABS_V15.map((t) => t.label), ['홈', '투구', '트레이닝', '기록', '코치', '덕아웃'], '이름');
  eq(APP_TABS_V15.filter((t) => t.href === RECORDS_PATH).length, 1, '기록 탭은 하나');
  ok(!APP_TABS.some((t) => t.href === RECORDS_PATH), '판 14 탭은 그대로(기록은 투구 탭 고르개) — 옛 앱 안 바뀜');
  ok(APP_RECORDS_LEVEL === 15, '판 15 부터');
  const shell = readFileSync(path.join(root, 'native/src/shell/tab-bar.tsx'), 'utf8');
  const block = shell.slice(shell.indexOf('export const DEFAULT_TABS'), shell.indexOf('];', shell.indexOf('export const DEFAULT_TABS')));
  /* 싱커 앱은 덕아웃을 뺀다(2026-12-06) */
  eq([...block.matchAll(/href: '([^']+)'/g)].map((m) => m[1]), order.filter((h) => h !== '/?dugout=1'), '앱 기본 탭(꺼진 망 · 사이트 답 전)도 같은 차례');
  const site = readFileSync(path.join(root, 'native/src/lib/site.ts'), 'utf8');
  ok(/BullpenNative\/15\b/.test(site), '앱이 판 15 를 알린다(사이트가 새 탭을 보냄)');
  const layout = readFileSync(path.join(root, 'app/(app)/layout.tsx'), 'utf8');
  ok(/level >= APP_RECORDS_LEVEL \? APP_TABS_V15/.test(layout), '사이트는 판 15 이상에만 새 탭');
}

{
  eq(recordsIntentOfHref('/pitch-log/2026-11-20?view=records'), recordsIntent({ date: '2026-11-20', category: 'pitch' }), '웹의 명시적 투구 기록 읽기');
  eq(recordsIntentOfHref('/pitch-log/2026-11-20?view=records&drill=30&pct=70'), null, '드릴 입력은 조회로 옮기지 않음');
  const deliveries: unknown[] = [];
  const completed = recordsIntent({ date: '2026-11-20', recordId: `pitch:${UUID}` });
  openRecordsAt(completed, { fromSave: true });
  const unsubscribe = subscribeRecordsIntent((intent, delivery) => deliveries.push({ intent, fromSave: delivery.fromSave }));
  openRecordsAt(completed);
  unsubscribe();
  eq(deliveries, [{ intent: completed, fromSave: true }, { intent: completed, fromSave: undefined }], '저장 뒤 같은 날짜·묶음을 보존하는 요청과 일반 이동을 구분');
}

{
  const november = monthWeeks('2026-11');
  ok(november.every((week) => week.length === 7), '월간 기록은 모든 행이 7칸');
  eq(november[0], ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'], '일요일 11월 1일이 첫 열');
  eq(november[3][3], '2026-11-25', '11월 25일은 수요일 열');
  eq(november[4], ['2026-11-29', '2026-11-30', null, null, null, null, null], '마지막 행도 일요일부터 7칸');
  eq(weekStartKey('2026-12-01', 0), '2026-11-29', '달이 바뀌어도 주 시작은 일요일');
  eq(weekStartKey('2026-12-05', 0), '2026-11-29', '토요일은 주 마지막 칸');
  eq(weekStartKey('2026-12-01'), '2026-11-30', '기존 주간 집계는 월요일 유지');
  eq(monthWeeks('2028-02').flat().filter(Boolean).length, 29, '윤년 날짜 보존');

  const day = { date: '2026-11-25', at: null };
  const checkin = { ...day, kind: 'checkin', id: 'checkin:1', condition: 7, sleepQuality: 4, note: '평소보다 일찍 잠' } as const;
  eq(detailOf(checkin).note, '평소보다 일찍 잠', '체크인 메모를 펼친 행 안에 노출');
  ok(detailOf(checkin).facts.some((fact) => fact.label === '수면'), '체크인 수면 정보');
  eq(detailOf({ ...checkin, sleepQuality: null, note: null }), { facts: [], note: null, empty: '추가 기록 없음' }, '없는 수면이나 메모를 채우지 않음');
  const pitch = { ...day, kind: 'pitch', id: 'pitch:1', title: '불펜', pitches: 35, rested: false, maxKmh: 120, videos: 1, memo: null } as const;
  eq(detailOf(pitch).facts, [{ label: '영상', value: '1개' }], '제한 계정에서는 최고 구속을 노출하지 않음');
  ok(detailOf(pitch, 'mph').facts.some((fact) => fact.value.includes('mph')), '투구 구속은 설정 단위로 표시');
  eq(detailOf({ ...day, kind: 'training', id: 'training:1', title: '운동', minutes: 42, count: 5, active: false }).facts,
    [{ label: '완료 종목', value: '5개' }], '운동 요약에 없던 완료 종목을 표시');
}

{
  eq(calendarDayTone('2026-12-04'), 'normal', '평일은 기본색');
  eq(calendarDayTone('2026-12-05'), 'blue', '토요일은 파란색');
  eq(calendarDayTone('2026-12-06'), 'red', '일요일은 빨간색');
  eq(calendarDayTone('2026-08-15'), 'red', '토요일이어도 공휴일이 우선');
  eq(koreanHolidayOf('2025-01-27'), '임시공휴일', '발표 이후 추가 지정된 공휴일');
  eq(koreanHolidayOf('2025-07-17'), undefined, '2025년 제헌절은 공휴일이 아님');
  eq(koreanHolidayOf('2026-07-17'), '제헌절', '2026년부터 제헌절을 공휴일로');
  eq(koreanHolidayOf('2026-05-01'), '노동절', '2026년부터 노동절을 공휴일로');
  eq(koreanHolidayOf('2026-09-26'), '추석 연휴', '추석 연휴 토요일 포함');
  eq(koreanHolidayOf('2027-02-09'), '설 대체공휴일', '다음 해 설 대체공휴일');
  eq(koreanHolidayOf('2027-07-19'), '제헌절 대체공휴일', '2027년 제헌절 대체공휴일');
  eq(koreanHolidayOf('2027-12-27'), '성탄절 대체공휴일', '2027년 성탄절 대체공휴일');
}

{
  const today = '2026-11-30';
  const pitch = { kind: 'pitch', id: 'pitch:a', date: today, at: null, title: '불펜', pitches: 35, rested: false, maxKmh: null, videos: 0, memo: null } as const;
  const checkin = { kind: 'checkin', id: 'checkin:a', date: today, at: null, condition: 8, sleepQuality: null, note: null } as const;
  const rows: RecordItem[] = [
    pitch,
    { ...pitch, id: 'pitch:b', pitches: 20 },
    { ...pitch, id: 'pitch:rest', date: '2026-11-28', title: '휴식', pitches: 0, rested: true },
    { ...pitch, id: 'pitch:previous', date: '2026-11-24', pitches: 40 },
    { ...pitch, id: 'pitch:older', date: '2026-11-23', pitches: 25 },
    { ...pitch, id: 'pitch:future', date: '2026-12-01', pitches: 50 },
    checkin,
    { ...checkin, id: 'checkin:b', date: '2026-11-26', condition: 5 },
    { kind: 'training', id: 'training:a', date: today, at: null, title: '운동', count: 4, minutes: 30, active: false },
    { kind: 'training', id: 'training:b', date: '2026-11-25', at: null, title: '운동', count: 1, minutes: null, active: true },
    { kind: 'armcare', id: 'armcare:a', date: today, at: null, count: 3 },
    { kind: 'drill', id: 'drill:a', date: today, at: null, count: 2 },
  ];
  const week = recordsStats(rows, today, '7', 'all');
  eq(week.from, '2026-11-24', '오늘을 포함한 최근 7일의 첫날');
  eq(week.days.map((day) => day.date), [today, '2026-11-28', '2026-11-26', '2026-11-25', '2026-11-24'], '빈 날, 미래, 범위 이전을 빼고 날짜별 최신순');
  eq(week.days[0], { date: today, count: 6, labels: ['투구', '트레이닝', '암케어', '투구 레슨', '체크인'] }, '한 날의 종류는 중복 없이, 기록 수는 각각 집계');
  eq([week.pitches, week.pitchSessions, week.restDays], [95, 3, 1], '같은 날 투구 세션의 개수와 공 수는 합산하고 휴식은 따로 집계');
  eq([week.trainingDays, week.workoutMinutes, week.armcareDays, week.drillDays], [2, 30, 1, 1], '트레이닝은 날짜별 한 번, 알려진 운동 시간만 합산');
  eq([week.checkins, week.averageCondition], [2, 6.5], '체크인 평균에 기록 없는 날을 넣지 않음');
  eq(recordsStats(rows, today, '30', 'pitch').pitches, 120, '긴 기간은 이전 기록을 포함');
  eq(recordsStats(rows, today, '7', 'pitch').days.map((day) => day.labels), [['투구'], ['휴식'], ['투구']], '필터가 집계와 기록 날짜 목록에 함께 적용');
  eq(recordsStats(rows.filter((r) => r.kind === 'training' && r.active), today, '7', 'training').workoutMinutes, null, '미기록 운동 시간을 0분으로 바꾸지 않음');
  eq(recordsStats([], today, '90', 'condition').days, [], '빈 통계에서 날짜를 합성하지 않음');
}

{
  const today = '2026-11-30';
  const chosen = { from: '2024-02-29', to: '2026-03-02' };
  eq(recordsRange(chosen, today), chosen, '직접 고른 시작과 끝을 오늘로 덮지 않음');
  const chunks = recordsRangeChunks(chosen);
  eq(chunks[0].from, chosen.from, '오래된 기간의 시작, 윤일 포함');
  eq(chunks.at(-1)?.to, chosen.to, '오래된 기간의 종료 포함');
  eq(chunks.map(({ from, to }) => (Date.parse(to) - Date.parse(from)) / 86400000 + 1), [400, 333], '한 번에 400일씩 손실 없이 읽음');
  eq(chunks[1].from, new Date(Date.parse(chunks[0].to) + 86400000).toISOString().slice(0, 10), '기간 요청 경계에서 중복과 누락 없음');
  eq(recordsRangeChunks({ from: today, to: today }), [{ from: today, to: today }], '하루만 선택 가능');

  const row = { kind: 'training', id: 'training:old', date: '2024-02-29', at: null, title: '하체', count: 1, minutes: 20, active: false, status: 'partial', setCount: 3, exerciseNames: ['바벨 스쿼트'] } as const;
  const memo: RecordItem = { ...row, id: 'training:memo', date: '2025-01-02', title: '운동 메모', minutes: null, count: 0, setCount: undefined, exerciseNames: [], status: 'note', intensity: 8, note: '허벅지 피로' };
  const rows: RecordItem[] = [
    { ...row, exerciseNames: [...row.exerciseNames] },
    memo,
    { ...row, exerciseNames: [], id: 'training:empty', date: chosen.to, status: 'active', active: true, minutes: null, count: 0, setCount: undefined },
    { kind: 'drill', id: 'drill:1', date: '2025-01-01', at: null, count: 1, exerciseNames: ['힙 리드'] },
    { kind: 'pitch', measurement: true, id: 'pitch:measure-old', title: '구속 측정', date: '2025-01-01', at: null, pitches: 6, rested: false, maxKmh: 120, videos: 0, memo: null },
  ];
  eq(statsRecords(rows, chosen, 'training', 'training').map((r) => r.id), ['training:memo', 'training:old'], '시작만 한 운동은 통계에서 빼고 운동 메모는 보존');
  eq(statsRecords(rows, chosen, 'training', 'drill').map((r) => r.id), ['drill:1'], '트레이닝 안에서 드릴만 조회');
  eq(searchRecords(rows, '스쿼트', 'training')[0]?.id, row.id, '세션 제목과 다른 실제 운동 이름 검색');
  eq(searchRecords(rows, '리드', 'training')[0]?.id, 'drill:1', '드릴 이름 검색');
  for (const label of ['투구 레슨', '메커니즘', '메카닉']) ok(searchRecords(rows, label, 'training').some((item) => item.id === 'drill:1'), `드릴 기록 이름 검색: ${label}`);
  eq(searchRecords(rows, '허벅지', 'training')[0]?.id, memo.id, '운동 메모 검색');
  const counts = recordsStats(rows, today, chosen, 'all');
  eq([counts.workoutSessions, counts.workoutMinutes, counts.pitches, counts.measurementSessions], [1, 20, 0, 1], '자동 종료의 시간은 포함하고 구속만 잰 공은 투구 통계에서 따로 셈');
  const grouped = groupByDate([
    { ...row, id: 'training:a', date: '2026-01-02' }, { ...row, id: 'training:b', date: '2026-01-02' },
    { ...row, id: 'training:c', date: '2025-12-31' }, { ...row, id: 'training:d', date: '2026-01-02' },
  ]);
  eq(grouped.map((g) => [g.date, g.rows.map((r) => r.id)]), [['2026-01-02', ['training:a', 'training:b']], ['2025-12-31', ['training:c']], ['2026-01-02', ['training:d']]], '날짜 묶음은 순서와 모든 기록을 그대로');
  eq(groupByDate([]), [], '빈 목록');
  eq(recordsHref({ category: 'training', view: 'stats' }), '/records?cat=training&view=stats', '지난 운동 열기 주소');
  eq(recordsIntentOfHref('/records?cat=training&view=stats')?.view, 'stats', '지난 운동은 캘린더 대신 기간 목록으로');
  eq(recordsIntentOfHref('/records?date=2026-11-30&cat=training&id=training%3Aabc&view=stats')?.view, undefined, '특정 운동 링크는 날짜와 개별 기록 우선');
}

{
  const tab = readFileSync(path.join(root, 'native/src/records/tab.tsx'), 'utf8');
  const pitchDay = readFileSync(path.join(root, 'native/src/app/pitch/[date].tsx'), 'utf8');
  ok(tab.includes('?measurement='), '구속 측정 상세 주소는 해당 세션을 넘김');
  ok(pitchDay.includes('entryReady = !measurement') && pitchDay.includes('focusSessionId={measurement}'), '측정 상세는 입력을 자동으로 띄우지 않고 측정 세션을 펼침');
}

console.log(`native-records-intent: ${n}개 통과`);
