/**
 * RECORDS-STATS-COMPACT01 — 기록 탭 통계를 기간 요약 한 장 + 추세 카드 하나로(순수 함수 시험, 서버 · DB 없음).
 * 실행: `node --import ./scripts/native-test-register.mjs scripts/native-records-compact-selftest.mts`
 * 1. 예전 통계 줄(기록 하나씩 · 날짜마다 머리)은 기록 수만큼 길어졌다 — 90일 · 체크인 90 · 운동 8 · 투구 6 에서 첫 30줄이 모두 체크인, 날짜 머리 90.
 *    새 요약은 기록 수와 상관없이 줄 수가 정해져 있다.
 * 2. 요약 뜻 — 투구(공 · 횟수, 쉰 날 · 구속 측정 뺌), 운동 일수(한 날 한 번, 체크만 · 진행 중 실제 운동은 셈, 계획 · 빈 판 · 메모만은 안 셈),
 *    실제 세트 · 시간만, 암케어 · 드릴 날, 체크인 날(컨디션 값은 안 읽음), 최근 운동(이름 둘까지 · 기록 번호).
 * 3. 추세 지표 넷(컨디션 대신 운동 일수) · 요약과 같은 값 · 이전 기간 칸 · 표 6줄씩 넘기기.
 * 아이폰 그림 · 손가락 · VoiceOver 는 이 시험이 보지 못한다.
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import { shiftDateKey } from '@/lib/pitch-stats';

const model = await import('~/records/model');
const { recordsIntent } = await import('~/records/intent');

let n = 0;
const ok = (cond: unknown, m: string) => { assert.ok(cond, m); n++; };
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); n++; };

const TODAY = '2026-12-09';
type Training = Extract<RecordItem, { kind: 'training' }>;
const pitch = (date: string, id: string, pitches = 30, extra: Partial<Extract<RecordItem, { kind: 'pitch' }>> = {}): RecordItem => ({
  kind: 'pitch', id, date, at: `${date}T10:00:00.000Z`, title: '불펜', pitches, rested: false, maxKmh: null, videos: 0, memo: null, ...extra,
});
const workout = (date: string, extra: Partial<Training> = {}): RecordItem => ({
  kind: 'training', id: `training:s-${date}`, date, at: `${date}T09:00:00.000Z`, title: '하체', count: 2, minutes: 30, seconds: 1800, active: false,
  exerciseNames: ['스쿼트', '덤벨 로우', '런지'], setCount: 9, status: 'finished', note: null, intensity: null, ...extra,
});
const checkin = (date: string, condition = 7): RecordItem => ({ kind: 'checkin', id: `checkin:${date}`, date, at: null, condition, sleepQuality: 3, note: '메모' });
const armcare = (date: string): RecordItem => ({ kind: 'armcare', id: `armcare:${date}`, date, at: null, count: 3, exerciseNames: ['밴드 외회전'] });
const drill = (date: string): RecordItem => ({ kind: 'drill', id: `drill:${date}`, date, at: null, count: 1 });

/* ---------- 1. 예전 줄 vs 정해진 요약 ---------- */
const range90 = model.recordsRange('90', TODAY);
const dense: RecordItem[] = [];
for (let i = 0; i < 90; i++) dense.push(checkin(shiftDateKey(TODAY, -i)));
for (const d of [35, 42, 49, 56, 63, 70, 77, 84]) dense.push(workout(shiftDateKey(TODAY, -d)));
for (const d of [33, 45, 55, 65, 75, 85]) dense.push(pitch(shiftDateKey(TODAY, -d), `pitch:p${d}`, 40));
{
  /* 예전 통계 목록(stats.tsx 가 그리던 것) — 기간 · 전체 묶음의 저장된 기록을 시간 차례로, 30개씩, 날짜마다 머리 */
  const legacy = model.statsRecords(dense, range90, 'all', 'all');
  const first = legacy.slice(0, 30);
  eq([legacy.length, model.groupByDate(legacy).length], [104, 90], 'legacy timeline: 104 rows and 90 date headings for 90 days');
  eq([first.every((r) => r.kind === 'checkin'), model.groupByDate(first).length], [true, 30], 'legacy first page: 30 check-ins and 30 date headings');
  const o = model.statsOverview(dense, range90);
  eq([o.pitch.balls, o.pitch.sessions, o.workout.days, o.workout.sets, o.checkinDays], [240, 6, 8, 72, 90], 'dense: overview totals');
  const lines = model.overviewLines(o);
  ok(lines.length <= 5, 'overview has a fixed, small number of lines');
  const doubled = model.overviewLines(model.statsOverview([...dense, ...dense.map((r) => ({ ...r, id: `${r.id}x` }))], range90));
  eq(doubled.length, lines.length, 'overview line count does not grow with record volume');
  eq(lines.map((l) => l.key), ['pitch', 'workout', 'checkin', 'latest'], 'order: pitch, workout, check-in, latest workout');
}

/* ---------- 2. 요약 뜻 ---------- */
{
  const R = { from: '2026-12-01', to: TODAY };
  /* 빈 기간 */
  const empty = model.statsOverview([], R);
  eq([empty.state, model.overviewLines(empty).map((l) => l.key)], ['empty', []], 'empty period: one period-empty state, no rows');
  /* 체크인만 */
  const only = model.statsOverview([checkin('2026-12-02', 2), checkin('2026-12-03', 9)], R);
  eq([only.state, only.checkinDays, model.overviewLines(only).map((l) => l.key)], ['checkinOnly', 2, ['checkin']], 'check-in only: one count, compact no-pitch/workout state');
  /* 같은 번호 · 같은 날 여러 기록 */
  const dup = model.statsOverview([
    workout('2026-12-02'), workout('2026-12-02'), { ...workout('2026-12-02'), id: 'training:2026-12-02', minutes: null, seconds: undefined, setCount: undefined, count: 1, status: 'logged' } as RecordItem,
    checkin('2026-12-02'), checkin('2026-12-02'),
  ], R);
  eq([dup.workout.days, dup.checkinDays], [1, 1], 'duplicate id and same date count once');
  eq(dup.workout.sets, 9, 'sets are taken once per date (date-level producer), not per duplicate');
  /* 쉰 날 · 구속 측정 · 실제 0 */
  const p = model.statsOverview([
    pitch('2026-12-02', 'pitch:a', 25), pitch('2026-12-03', 'pitch:rest', 0, { rested: true, title: '휴식' }),
    pitch('2026-12-04', 'pitch:measure-1', 12, { measurement: true }), pitch('2026-12-05', 'pitch:zero', 0),
  ], R);
  eq([p.pitch.balls, p.pitch.sessions], [25, 2], 'rest and standalone measurement excluded; recorded zero session kept');
  /* 검토 반영 — 휴식 · 측정 · 메모만 저장된 기간은 비어 있지 않다(캘린더에 점이 있다): '투구·운동 기록 없음' */
  const quiet = model.statsOverview([pitch('2026-12-03', 'pitch:r', 0, { rested: true }), pitch('2026-12-04', 'pitch:measure-2', 9, { measurement: true })], R);
  eq([quiet.state, model.overviewLines(quiet).map((l) => l.key)], ['noActivity', []], 'rest/measurement-only period is not the empty period');
  eq(model.statsOverview([workout('2026-12-02', { count: 0, setCount: undefined, seconds: undefined, minutes: null, note: '메모' })], R).state, 'noActivity', 'note-only period is not the empty period');
  /* 메모만 · 빈 진행 중 · 계획 */
  const nothing = model.statsOverview([
    workout('2026-12-02', { count: 0, setCount: undefined, seconds: undefined, minutes: null, note: '메모만', status: 'note' }),
    workout('2026-12-03', { count: 0, setCount: undefined, seconds: undefined, minutes: null, active: true, status: 'active' }),
    workout('2026-12-04', { count: 0, setCount: 0, seconds: 0, minutes: 0, intensity: 6 }),
  ], R);
  eq([nothing.workout.days, nothing.latestWorkout], [0, null], 'note-only, empty active and effort-only rows never count as workouts');
  /* 진행 중 실제 운동 · 체크만 */
  const real = model.statsOverview([
    workout('2026-12-03', { active: true, status: 'active', seconds: undefined, minutes: null, setCount: 4, count: 1, exerciseNames: ['데드리프트'] }),
    { kind: 'training', id: 'training:2026-12-05', date: '2026-12-05', at: null, title: '운동', count: 2, minutes: null, active: false, exerciseNames: ['플랭크', '푸시업'], status: 'logged' },
  ], R);
  eq([real.workout.days, real.workout.sets, real.workout.minutes], [2, 4, null], 'active real work and a check-only day count as days; a check adds no sets or minutes');
  eq(real.latestWorkout, { id: 'training:2026-12-05', date: '2026-12-05', names: ['플랭크', '푸시업'] }, 'latest workout: latest date, up to two names, its own record id');
  /* 시간 — 저장된 초, 옛 분, 진행 중 시간은 안 셈 */
  const time = model.statsOverview([
    workout('2026-12-02', { seconds: 1830 }), workout('2026-12-03', { seconds: undefined, minutes: 20 }),
    workout('2026-12-04', { active: true, status: 'active', seconds: 600, minutes: 10 }),
  ], R);
  eq(time.workout.minutes, 1830 / 60 + 20, 'minutes from saved seconds and legacy minutes, unfinished session excluded');
  /* 암케어 · 드릴 날(운동 일수에 안 섞임) */
  const extra = model.statsOverview([armcare('2026-12-02'), armcare('2026-12-02'), drill('2026-12-03'), workout('2026-12-04')], R);
  eq([extra.armcareDays, extra.drillDays, extra.workout.days], [1, 1, 1], 'arm care and drill are separate distinct-date counts');
  eq(model.overviewLines(extra).map((l) => l.key), ['pitch', 'workout', 'extra', 'latest'], 'optional arm care / drill on one secondary line');
  /* 기간 밖 · 이름 없는 운동 */
  const out = model.statsOverview([workout('2026-11-30'), workout('2026-12-02', { exerciseNames: undefined })], R);
  eq([out.workout.days, out.latestWorkout], [1, { id: 'training:s-2026-12-02', date: '2026-12-02', names: [] }], 'other dates are out; a performed workout without names still links by date');
  /* 컨디션 값은 읽지 않는다 */
  ok(!('condition' in model.statsOverview(dense, range90)), 'no condition/sleep metric in the overview');
  /* 최근 운동 링크는 기록 탭 캘린더의 그날 · 그 기록으로 */
  const intent = recordsIntent({ date: '2026-12-05', category: 'training', recordId: 'training:2026-12-05' });
  eq([intent.date, intent.category, intent.recordId, intent.view], ['2026-12-05', 'training', 'training:2026-12-05', undefined], 'latest-workout link is a Calendar date + record intent');
}

/* ---------- 3. 추세 · 표 ---------- */
{
  eq(model.STATS_METRICS.map((m) => [m.value, m.label, m.unit]), [
    ['pitches', '투구 수', '구'], ['pitchSessions', '투구 횟수', '회'], ['workoutDays', '운동 일수', '일'], ['workoutMinutes', '운동 시간', '분'],
  ], 'four trend metrics, condition replaced by workout days');
  const R = model.recordsRange('90', TODAY);
  const size = model.bucketSizeOf('90', R);
  const o = model.statsOverview(dense, R);
  const pitches = model.compareSeries(dense, dense, R, size, 'pitches');
  const sessions = model.compareSeries(dense, null, R, size, 'pitchSessions');
  const days = model.compareSeries(dense, dense, R, size, 'workoutDays');
  eq([pitches.series.total, sessions.series.total, days.series.total], [o.pitch.balls, o.pitch.sessions, o.workout.days], 'trend totals equal the overview');
  /* 한 주에 같은 날 두 번이면 1일 */
  const twice = model.compareSeries([workout('2026-12-02'), { ...workout('2026-12-02'), id: 'training:2026-12-02' }, workout('2026-12-03')], null, { from: '2026-11-29', to: '2026-12-05' }, 'week', 'workoutDays');
  eq([twice.series.buckets.map((b) => b.value), twice.series.total], [[2], 2], 'workout days: distinct dates per bucket');
  /* 이전 기간 잘린 주 칸 */
  ok(days.prior != null && days.prior.buckets.every((b, i) => b.from === shiftDateKey(days.series.buckets[i].from, -90)), 'prior workout-day buckets are the shifted primary buckets');
  const priorDays = model.statsOverview(dense, model.priorRange(R)).workout.days;
  eq(days.prior?.total ?? null, priorDays || null, 'prior total uses the same day semantics');

  /* 표 — 6줄씩, 넘기면 바꿔 끼움 */
  const rows = model.statsRows(pitches.series, pitches.prior);
  const daily = model.compareSeries(dense, null, model.recordsRange('30', TODAY), 'day', 'workoutDays');
  const many = model.statsRows(model.compareSeries([...Array(15)].map((_, i) => workout(shiftDateKey(TODAY, -i * 2))), null, model.recordsRange('30', TODAY), 'day', 'workoutDays').series, null);
  eq(many.length, 15, 'fixture: 15 observed daily rows');
  const p1 = model.tablePage(many, 0, 6);
  const p2 = model.tablePage(many, 1, 6);
  const p3 = model.tablePage(many, 2, 6);
  eq([p1.rows.length, p2.rows.length, p3.rows.length, p1.pages], [6, 6, 3, 3], 'paging 6 → 6 → last');
  eq([p1.rows[0].current.from, p3.rows[2].current.from], [many[0].current.from, many[14].current.from], 'pages cover every row in order');
  eq(model.tablePage(many, 9, 6).page, 2, 'page index clamps to the last page');
  eq(model.tablePage(many, -3, 6).page, 0, 'reverse past the first page clamps to the first');
  eq([model.tablePage(many, 1, 6).rows, model.tablePage(many, 1, 6).rows].map((r) => r.length), [6, 6], 'a page never grows when revisited');
  eq(model.tablePage([], 0, 6), { rows: [], page: 0, pages: 1 }, 'empty table: one empty page');
  ok(rows.every((r) => r.prior != null), 'compare rows carry the prior side');
  ok(daily.series.buckets.length === 30, 'daily 30-day buckets');
  /* 한 쪽에 몇 줄 — 큰 글씨 · 짧은 화면은 줄을 줄인다(쪽 넘기기 · 닫기는 남김) */
  eq([model.tableRowsPerPage(844, 1), model.tableRowsPerPage(568, 1), model.tableRowsPerPage(844, 2), model.tableRowsPerPage(400, 3.1)], [6, 4, 4, 1], 'rows per page shrink on short screens and large type, never above six or below one');
  eq([model.tableRowsPerPage(667, 1), model.tableRowsPerPage(667, 1, true), model.tableRowsPerPage(844, 1, true), model.tableRowsPerPage(667, 2.35, true)], [6, 5, 6, 2], 'two-line comparison rows fit fewer per page on a 667pt screen');
}

/* ---------- R2-1. 선택 기간이 비어도 비교를 켜면 이전 기간 그래프 · 표 ---------- */
{
  const R = { from: '2026-11-10', to: TODAY };
  const P = model.priorRange(R);
  eq(P, { from: '2026-10-11', to: '2026-11-09' }, 'R2-1: equal-length prior of Nov 10–Dec 9 is Oct 11–Nov 9');
  const cur: RecordItem[] = [];
  for (let i = 0; i < 30; i++) cur.push(checkin(shiftDateKey(TODAY, -i)));
  const priorPitches = [15, 18, 20, 19, 21, 22, 22];
  const priorDays = ['2026-10-12', '2026-10-15', '2026-10-19', '2026-10-24', '2026-10-28', '2026-11-02', '2026-11-07'];
  const prior = priorDays.map((d, i) => pitch(d, `pitch:prior-${i}`, priorPitches[i]));
  eq(priorPitches.reduce((a, b) => a + b, 0), 137, 'fixture: seven prior sessions total 137 pitches');
  const size = model.bucketSizeOf('30', R);
  const o = model.statsOverview(cur, R);
  eq(o.state, 'checkinOnly', 'R2-1: current period is check-in only');
  /* 그리는 차례(stats.tsx 가 이 결과로 그린다) — 비교를 끄면 요약 한 장 + 비교 한 줄, 켜면 추세 카드 */
  eq(model.statsLayout('checkinOnly', false), { trend: false, compareEntry: true }, 'R2-1: compare off: compact state with a compare entry, no trend card');
  eq(model.statsLayout('checkinOnly', true), { trend: true, compareEntry: false }, 'R2-1: compare on: trend card replaces the entry (one compare control)');
  eq(model.statsLayout('empty', true), { trend: true, compareEntry: false }, 'R2-1: completely empty current period still shows the trend card with compare on');
  eq(model.statsLayout('empty', false), { trend: false, compareEntry: true }, 'R2-1: completely empty, compare off: compact');
  eq(model.statsLayout('noActivity', true).trend, true, 'R2-1: rest/measurement-only period with compare on shows the trend card');
  eq(model.statsLayout('active', false), { trend: true, compareEntry: false }, 'R1 active path unchanged');
  /* 이전 기간이 실제로 그려지는 값 — 칸 · 날짜 · 표 */
  const cmp = model.compareSeries(cur, [...cur, ...prior], R, size, 'pitches');
  eq(cmp.series.total, null, 'R2-1: current metric is a real null (no zero bars)');
  eq(cmp.prior?.total, 137, 'R2-1: prior total 137');
  eq(cmp.priorRange, P, 'R2-1: actual prior dates in the legend');
  const observed = cmp.prior!.buckets.filter((b) => b.value != null);
  eq(observed.length, 7, 'R2-1: seven observed prior buckets');
  const rows = model.statsRows(cmp.series, cmp.prior);
  eq(rows.length, 7, 'R2-1: table has the seven prior-only rows');
  ok(rows.every((r) => r.current.value == null && r.prior?.value != null), 'R2-1: rows keep current null and prior value');
  eq(rows.map((r) => r.prior!.value).reduce((a, b) => a! + b!, 0), 137, 'R2-1: chart/table parity (rows sum to the prior total)');
  eq(model.tablePage(rows, 1, 6).rows.length, 1, 'R2-1: prior-only rows page 6 → last');
  /* 이전 기간을 아직 못 받았거나 실패 — 그래프 대신 받는 중 · 다시 시도(카드 자체는 그대로) */
  const pending = model.compareSeries(cur, null, R, size, 'pitches');
  eq([pending.prior, model.statsRows(pending.series, pending.prior).length], [null, 0], 'R2-1: prior not loaded: no rows yet (loading/retry state)');
  /* 이전 기간에도 운동이 없으면 그 지표는 빈 칸 */
  eq(model.compareSeries(cur, [...cur, ...prior], R, size, 'workoutDays').prior?.total ?? null, null, 'R2-1: metric switch keeps a real empty prior');
}

/* ---------- R2-2. 최근 운동 줄은 상세를 열 수 있는 계정에만 ---------- */
{
  const released = { stage: 'released', policyVersion: 'x', restricted: false, allowed: [], adminPerms: [] } as const;
  const betaWithTraining = { stage: 'beta', policyVersion: 'x', restricted: true, allowed: ['records', 'training'], adminPerms: [] };
  const betaNoTraining = { stage: 'beta', policyVersion: 'x', restricted: true, allowed: ['records'], adminPerms: [] };
  const A = (a: unknown) => a as Parameters<typeof model.workoutDetailOpen>[0];
  eq(model.workoutDetailOpen(A(released), false), true, 'R2-2: released + training set up → link');
  eq(model.workoutDetailOpen(A(released), true), false, 'R2-2: training setup locked → no link');
  eq(model.workoutDetailOpen(A(released), null), false, 'R2-2: setup status unresolved → no link');
  eq(model.workoutDetailOpen(A(released), undefined), false, 'R2-2: old server without locks.training → no link');
  eq(model.workoutDetailOpen(A(betaWithTraining), false), true, 'R2-2: beta that allows training → link');
  eq(model.workoutDetailOpen(A(betaNoTraining), false), false, 'R2-2: release gate is separate from setup lock: beta without training → no link');
  eq(model.workoutDetailOpen(null, false), false, 'R2-2: release access unknown → no link');
  /* 감춰도 합계는 그대로 */
  const o = model.statsOverview([workout('2026-11-07', { id: 'training:2026-11-07', exerciseNames: ['스쿼트', '덤벨 로우'], setCount: 3 })], { from: '2026-11-01', to: TODAY });
  eq([o.workout.days, o.workout.sets, o.latestWorkout?.id], [1, 3, 'training:2026-11-07'], 'R2-2: totals do not depend on the link');
  { const it = recordsIntent({ date: '2026-11-07', category: 'training', recordId: 'training:2026-11-07' }); eq([it.date, it.category, it.recordId], ['2026-11-07', 'training', 'training:2026-11-07'], 'R2-2: unlocked link carries the exact date and record'); }
}

/* ---------- R2-3. 날짜 · 숫자 글이 갈리지 않게 ---------- */
{
  const label = model.periodLabel({ from: '2025-01-01', to: TODAY }, TODAY);
  eq(label, '2025년 1월 1일 – 2026년 12월 9일', 'R2-3: period label text');
  const shown = model.unbreakable(label);
  const parts = shown.split(' – ');
  eq(parts.length, 2, 'R2-3: the only break opportunity is around the dash');
  ok(parts.every((p) => !/ /.test(p)), 'R2-3: no plain spaces inside an endpoint');
  eq(parts.map((p) => p.replace(/[⁠ ]/g, (ch) => (ch === ' ' ? ' ' : ''))), ['2025년 1월 1일', '2026년 12월 9일'], 'R2-3: visible text unchanged apart from joiners');
  ok(/12⁠월/.test(shown) && /2026⁠년/.test(shown) && /9⁠일/.test(shown), 'R2-3: number and unit glued in every token');
  eq(model.unbreakable('11,934구'), '11,934⁠구', 'R2-3: number+unit value glued');
  eq(model.unbreakable('—'), '—', 'R2-3: dash cell untouched');
  eq(model.spokenRange({ from: '2025-01-01', to: TODAY }), '2025년 1월 1일부터 2026년 12월 9일까지', 'R2-3: spoken range has both full endpoints');
}

console.log(`native-records-compact: ${n}개 통과`);
