/**
 * 기록 탭 목록(2026-12-18 시안 6 · 7) 시험 — `node --import ./scripts/native-test-register.mjs scripts/native-records-feed-selftest.mts`.
 * 회귀 위험이 큰 곳만: 날짜 카드 묶기(묶음 · 달 끝 · 빈 날 세우기 · 체크인은 머리로), 달력 점, 한 줄 글(핵심 숫자 하나 · 모르는 값은 비움),
 * 펼침이 접힌 줄의 숫자를 다시 싣지 않음, 운동 표 칸, 부탁 뒤 묶음. 그림 · 손가락 · 굴리기는 이 시험이 보지 못한다(폰에서 확인).
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import type { RecordExercise } from '@/lib/workout/record-model';
import { amountHead, dayHead, dayMarks, dayOf, detailStats, detailTitle, exerciseCols, extraOf, feedDays, feedFilterAfterIntent, feedKindOf, monthLabel, monthLast, rowView, sameDayIn, setLine, tileView, type FeedRecord } from '~/records/feed-model';

let n = 0;
const eq = (a: unknown, b: unknown, name: string) => { assert.deepEqual(a, b, name); n++; };

const pitch = (date: string, over: Partial<Extract<RecordItem, { kind: 'pitch' }>> = {}): RecordItem =>
  ({ kind: 'pitch', id: `pitch:${date}${over.title ?? ''}`, date, at: `${date}T09:00:00.000Z`, title: '불펜', pitches: 45, rested: false, maxKmh: 132, videos: 0, memo: null, effortPct: 80, ...over });
const work = (date: string, over: Partial<Extract<RecordItem, { kind: 'training' }>> = {}): RecordItem =>
  ({ kind: 'training', id: `training:${date}`, date, at: `${date}T10:00:00.000Z`, title: '하체 스트렝스 데이', count: 6, minutes: 52, active: false, setCount: 18, status: 'finished', ...over });
const care = (date: string): RecordItem => ({ kind: 'armcare', id: `armcare:${date}`, date, at: null, count: 8, tier: 'light', areas: ['a', 'b', 'c', 'd', 'e', 'f'] as never });
const drill = (date: string): RecordItem => ({ kind: 'drill', id: `drill:${date}`, date, at: null, count: 3, exerciseNames: ['스텝백 스로우', '힌지 토스', '롤인'] });
const check = (date: string, over: Partial<Extract<RecordItem, { kind: 'checkin' }>> = {}): RecordItem =>
  ({ kind: 'checkin', id: `checkin:${date}`, date, at: `${date}T07:00:00.000Z`, condition: 8, sleepQuality: 4, note: null, ...over });

const items = [pitch('2026-12-18'), care('2026-12-18'), check('2026-12-18'), work('2026-12-17'), check('2026-12-16'), drill('2026-11-30'), pitch('2026-11-30', { rested: true, pitches: 0, title: '휴식' })];

{
  const days = feedDays(items, 'all');
  eq(days.map((d) => d.date), ['2026-12-18', '2026-12-17', '2026-12-16', '2026-11-30'], '최신 날이 위');
  eq(days[0].rows.map((r) => r.kind), ['pitch', 'armcare'], '체크인은 줄이 아니다');
  eq(days[0].checkin?.condition, 8, '체크인은 카드 머리로');
  eq(days[2].rows.length, 0, '전체면 체크인만 있는 날도 카드가 선다');
  eq(feedDays(items, 'workout').map((d) => d.date), ['2026-12-17'], '묶음을 고르면 그 줄이 있는 날만');
  eq(feedDays(items, 'workout')[0].checkin, null, '그날 체크인이 없으면 머리도 비움');
  eq(feedDays(items, 'pitch').map((d) => [d.date, d.rows.map((r) => r.kind)]), [['2026-12-18', ['pitch']], ['2026-11-30', ['pitch', 'drill']]], '투구 묶음에는 투구 레슨도');
  eq(feedDays(items, 'pitch')[0].checkin?.condition, 8, '묶음을 골라도 머리의 컨디션은 남는다');
  eq(feedDays(items, 'all', { upto: monthLast('2026-11') }).map((d) => d.date), ['2026-11-30'], '고른 달의 끝부터');
  eq(feedDays(items, 'all', { keep: ['2026-12-19', '2026-12-10'] }).map((d) => d.date), ['2026-12-19', '2026-12-18', '2026-12-17', '2026-12-16', '2026-12-10', '2026-11-30'], '오늘 · 고른 날은 기록이 없어도');
  eq(feedDays(items, 'armcare', { keep: ['2026-12-10'] }).map((d) => d.date), ['2026-12-18', '2026-12-10'], '고른 날은 묶음을 골라도 남는다');
  eq(feedDays(items, 'all', { upto: '2026-11-30', keep: ['2026-12-19'] }).map((d) => d.date), ['2026-11-30'], '달 끝 뒤의 날은 세우지 않는다');
  eq(feedDays([], 'all'), [], '빈 목록');
}

{
  const m = dayMarks(items);
  eq(m.get('2026-12-18'), { pitch: true, workout: false, armcare: true }, '달력 점 — 그날 한 묶음');
  eq(m.get('2026-12-16'), undefined, '체크인만 한 날은 점이 없다');
  eq(m.get('2026-11-30'), { pitch: true, workout: false, armcare: false }, '쉰 날은 점이 없고 레슨은 투구 점');
  eq(dayMarks([pitch('2026-11-29', { rested: true })]).size, 0, '쉬기만 한 날은 점이 없다');
  eq([pitch('x'), drill('x'), work('x'), care('x'), check('x')].map(feedKindOf), ['pitch', 'pitch', 'workout', 'armcare', null], '묶음 나눔');
}

{
  const row = (r: RecordItem, speed: 'kmh' | 'mph' | null = 'kmh') => rowView(r as FeedRecord, speed);
  eq(row(pitch('d')), { icon: 'pitch', title: '불펜', sub: '최고 132km/h · 체감 80%', value: { n: '45', unit: '구' } }, '투구 한 줄');
  eq(row(pitch('d'), null).sub, '체감 80%', '구속을 볼 수 없으면 뺀다');
  eq(row(pitch('d', { maxKmh: null, effortPct: null })).sub, null, '모르는 값은 비운다');
  eq(row(pitch('d', { rested: true, pitches: 0 })), { icon: 'rest', title: '휴식', sub: null, value: null }, '쉰 날');
  eq(row(work('d')), { icon: 'workout', title: '하체 스트렝스 데이', sub: '18세트 · 6종목', value: { n: '52', unit: '분' } }, '운동 한 줄');
  eq(row(work('d', { minutes: null, setCount: undefined, count: 0, programLabel: '3번 세션' })), { icon: 'workout', title: '하체 스트렝스 데이', sub: '3번 세션', value: null }, '시간 · 세트를 모르면 0 으로 채우지 않는다');
  eq(row(work('d', { minutes: null, count: 0, setCount: 0, status: 'note', note: '가볍게' })).title, '운동 메모', '메모만 남은 운동');
  eq(row(care('d')), { icon: 'armcare', title: '암케어', sub: '보통 루틴 · 부위 6곳', value: { n: '8', unit: '개' } }, '암케어 한 줄');
  eq(row(drill('d')), { icon: 'drill', title: '투구 레슨', sub: '스텝백 스로우 외 2개', value: { n: '3', unit: '개' } }, '레슨 한 줄');
}

{
  eq(extraOf(pitch('d', { videos: 2, memo: '손끝 좋음' })), { facts: [{ label: '영상', value: '2개' }], note: '손끝 좋음' }, '투구 펼침 — 구속 · 체감은 접힌 줄에 있어 다시 안 싣는다');
  eq(extraOf(work('d', { intensity: 7, programLabel: '3번 세션', status: 'partial' })).facts.map((f) => f.label), ['프로그램', '강도', '상태'], '운동 펼침');
  eq(extraOf(check('d', { note: '어깨 뻐근' })), { facts: [{ label: '수면', value: extraOf(check('d')).facts[0].value }], note: '어깨 뻐근' }, '체크인 펼침');
  eq(extraOf(care('d')), { facts: [], note: null }, '암케어는 표만');
}

{
  const ex = (sets: Partial<NonNullable<RecordExercise['sets']>[number]>[] | null): RecordExercise =>
    ({ id: 'e', title: '운동', category: '', planned: null, done: true, setsDone: null, repsDone: null, holdSecondsDone: null, weightKg: null, sets: sets as never, meta: { perHand: false, perSide: false, inMinutes: false }, method: 'exercise', canToggle: false });
  eq(exerciseCols(ex([{ weightKg: 90, reps: 5 }, { weightKg: 100, reps: 5 }]), 'kg'), { sets: '2', amount: '100kg' }, '무게를 남기면 최고 무게');
  eq(exerciseCols(ex([{ reps: 12 }, { reps: 15 }]), 'kg'), { sets: '2', amount: '12–15회' }, '무게가 없으면 횟수');
  eq(exerciseCols(ex([{ holdSeconds: 30 }, { holdSeconds: 30 }]), 'kg'), { sets: '2', amount: '30초' }, '버티기는 시간');
  eq(exerciseCols(ex(null), 'kg').sets, '', '세트를 모르면 비운다');
  eq([amountHead([ex([{ weightKg: 40, reps: 8 }])]), amountHead([ex([{ reps: 8 }])])], ['최고', '횟수'], '셋째 칸 이름');
}

{
  eq(feedFilterAfterIntent('all', 'pitch', null), 'all', '전체는 그대로');
  eq(feedFilterAfterIntent('pitch', 'pitch', null), 'pitch', '보이는 묶음이면 그대로');
  eq(feedFilterAfterIntent('workout', 'pitch', null), 'all', '가려지면 전체로');
  eq(feedFilterAfterIntent('workout', 'training', null), 'all', '트레이닝은 어느 기록인지 모르면 전체로');
  eq(feedFilterAfterIntent('workout', 'training', work('d')), 'workout', '가리킨 기록이 보이면 그대로');
  eq(feedFilterAfterIntent('workout', 'training', care('d')), 'all', '가리킨 기록이 가려지면 전체로');
  eq(feedFilterAfterIntent('armcare', 'all', null), 'armcare', '묶음 없는 부탁은 건드리지 않는다');
  eq(feedFilterAfterIntent('pitch', 'condition', check('d')), 'all', '체크인을 가리키면 전체로');
}

{
  eq([monthLast('2026-12'), monthLast('2026-02'), monthLast('2028-02')], ['2026-12-31', '2026-02-28', '2028-02-29'], '달 끝');
  eq([monthLabel('2026-12', '2026-12-18'), monthLabel('2025-12', '2026-12-18')], ['12월', '2025년 12월'], '올해가 아니면 해도');
  eq([dayHead('2026-12-18'), dayHead('2026-12-13')], [{ day: '18일', weekday: '금요일' }, { day: '13일', weekday: '일요일' }], '날짜 머리');
}

/* 캘린더 메인(2026-12-19 시안 8 · 9 · 14) — 고른 날 하루, 타일, 상세 수치, 세트 줄, 달 넘기기 */
{
  const list = [pitch('2026-12-18'), care('2026-12-18'), check('2026-12-18'), work('2026-12-17')];
  const d = dayOf(list, '2026-12-18', 'all');
  eq([d.date, d.rows.map((r) => r.kind), d.checkin?.kind], ['2026-12-18', ['pitch', 'armcare'], 'checkin'], '고른 날의 줄과 체크인');
  eq(dayOf(list, '2026-12-18', 'workout').rows.length, 0, '묶음에 없는 줄은 뺀다');
  eq([dayOf(list, '2026-12-10', 'all').rows.length, dayOf(list, '2026-12-10', 'all').checkin], [0, null], '기록 없는 날도 선다');

  const t = tileView(pitch('2026-12-18') as FeedRecord, 'kmh');
  eq([t.hero, t.sub, t.meter], [{ n: '45', unit: '구' }, '최고 132km/h', { label: '체감 강도', text: '80%', fill: 0.8 }], '투구 타일');
  eq(tileView(pitch('2026-12-18', { maxKmh: null, effortPct: null }) as FeedRecord, 'kmh').meter, null, '없는 값은 게이지도 없다');
  const w = tileView(work('2026-12-17', { intensity: 7 }) as FeedRecord, null);
  eq([w.hero, w.sub, w.meter], [{ n: '52', unit: '분' }, '18세트 · 6종목', { label: '강도', text: '7/10', fill: 0.7, steps: 10 }], '운동 타일');
  const a = tileView(care('2026-12-18') as FeedRecord, null);
  eq([a.hero, a.sub, a.meter?.text, a.meter?.steps], [{ n: '8', unit: '개' }, '보통 루틴', '6/8', 8], '암케어 타일 — 부위는 여덟 칸');
  eq(tileView(drill('2026-12-16') as FeedRecord, null).lines, ['스텝백 스로우', '힌지 토스', '롤인'], '레슨 타일은 이름 세 줄');
  eq(tileView(pitch('2026-12-14', { rested: true, pitches: 0 }) as FeedRecord, 'kmh').icon, 'rest', '쉰 날');

  eq(detailStats(pitch('2026-12-18') as FeedRecord, 'kmh'), [{ label: '투구수', value: '45구' }, { label: '최고 구속', value: '132km/h' }, { label: '체감 강도', value: '80%' }], '투구 상세 수치');
  eq(detailStats(work('2026-12-17', { intensity: 7 }) as FeedRecord, null), [{ label: '시간', value: '52분' }, { label: '세트', value: '18세트' }, { label: '강도', value: '7/10' }], '운동 상세 수치');
  eq(detailStats(care('2026-12-18') as FeedRecord, null, 16), [{ label: '루틴', value: '보통' }, { label: '동작', value: '8개' }, { label: '세트', value: '16세트' }], '암케어 상세 수치 — 세트는 받은 뒤에');
  eq(detailStats(care('2026-12-18') as FeedRecord, null).length, 2, '세트를 모르면 칸을 비운다');

  eq([setLine({ weightKg: 90, reps: 5, holdSeconds: null }, 'kg'), setLine({ weightKg: null, reps: 15, holdSeconds: null }, 'kg'), setLine({ weightKg: null, reps: null, holdSeconds: 30 }, 'kg'), setLine({ weightKg: null, reps: null, holdSeconds: null }, 'kg')],
    ['90kg × 5', '15회', '30초', '–'], '세트 줄');
  eq(detailTitle('2026-12-18'), '12월 18일 금요일', '상세 제목');
  eq([sameDayIn('2026-11', '2026-12-18', '2026-12-18'), sameDayIn('2026-02', '2026-03-31', '2026-12-18'), sameDayIn('2026-12', '2026-11-30', '2026-12-18')],
    ['2026-11-18', '2026-02-28', '2026-12-18'], '달을 넘기면 같은 날짜 · 말일 · 오늘까지만');
}

console.log(`native-records-feed: ${n}개 통과`);
