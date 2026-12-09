/**
 * RECORDS-HOME-QUICK-ENTRY-STATS — 기록 탭 '기록하기' · 지난 운동 체크 시트 · 통계 비교 시험(실제 store · 순수 함수, 가짜 서버 · DB 없음).
 * 실행: `node --import ./scripts/native-test-register.mjs --import ./scripts/native-records-fake-rpc.mjs scripts/native-records-quick-stats-selftest.mts`
 * 1. 날짜의 기록하기 고르기(투구 · 운동, 오늘 · 어제~7일 전 · 8일 전 · 미래), 저장 뒤 묶음
 * 2. 지난 운동 시트의 줄(기록됨 · 일정 · 찾기 · 고른 것 유지)
 * 3. 저장한 체크를 기록 탭에 바로(점 · 줄 · 통계 목록, 운동 시간은 안 만듦), 늦게 온 옛 요청이 지우지 않음
 * 4. 비교 — 바로 앞 같은 날 수 기간, 칸을 날 수만큼 민 이전 칸, 같은 값 짝(그래프 = 표), 늦게 온 옛 기간 · 다른 계정 응답 버림
 * 아이폰 그림 · 손가락 · VoiceOver 는 이 시험이 보지 못한다.
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import type { PastWorkout } from '@/lib/workout/past-checks';
import { shiftDateKey } from '@/lib/pitch-stats';

type Pending = { action: string; args: unknown[]; resolve: (v: unknown) => void; reject: (e: unknown) => void };
const calls: Pending[] = [];
const fake = { write: 0, call: (action: string, ...args: unknown[]) => new Promise((resolve, reject) => calls.push({ action, args, resolve, reject })) };
(globalThis as unknown as { __recordsRpc: typeof fake }).__recordsRpc = fake;

const store = await import('~/records/store');
const model = await import('~/records/model');
const quick = await import('~/records/quick-entry');
const { cacheClear } = await import('~/lib/store');

let n = 0;
const ok = (cond: unknown, m: string) => { assert.ok(cond, m); n++; };
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); n++; };
const tick = () => new Promise((r) => setTimeout(r, 0));
const take = (from: string) => {
  const i = calls.findIndex((c) => c.action === 'app.loadAppRecords' && c.args[0] === from);
  assert.ok(i >= 0, `request ${from} missing (${calls.map((c) => `${c.action}:${c.args[0]}`).join(', ')})`);
  return calls.splice(i, 1)[0];
};

const TODAY = '2026-12-08';
const WINDOW_FROM = '2025-11-04'; // today − 399
const pitch = (date: string, id: string, pitches = 30): RecordItem => ({
  kind: 'pitch', id, date, at: `${date}T10:00:00.000Z`, title: '불펜', pitches, rested: false, maxKmh: null, videos: 0, memo: null,
});
const session = (date: string, seconds = 1800, names = ['스쿼트']): RecordItem => ({
  kind: 'training', id: `training:s-${date}`, date, at: `${date}T09:00:00.000Z`, title: '하체', count: names.length, minutes: Math.round(seconds / 60), seconds, active: false,
  exerciseNames: names, setCount: 6, status: 'finished', note: '메모', intensity: 6,
});
const checkin = (date: string, condition: number): RecordItem => ({ kind: 'checkin', id: `checkin:${date}`, date, at: null, condition, sleepQuality: null, note: null });

async function freshStore(windowItems: RecordItem[]) {
  store.resetRecordsStore();
  calls.length = 0;
  fake.write = 0;
  void store.reloadRecords(TODAY);
  take(WINDOW_FROM).resolve({ ok: true, items: windowItems });
  await tick();
}

/* ---------- 1. 기록하기 고르기 ---------- */
{
  const base = { today: TODAY, searching: false, loading: false, pitchOk: true, liveOk: true, pastOk: true };
  eq(quick.workoutRouteOf(TODAY, TODAY), 'live', 'today: live training entry');
  eq(quick.workoutRouteOf('2026-12-07', TODAY), 'past', 'yesterday: past check sheet');
  eq(quick.workoutRouteOf('2026-12-01', TODAY), 'past', 'seven days ago: past check sheet');
  eq(quick.workoutRouteOf('2026-11-30', TODAY), null, 'day eight: no workout route');
  eq(quick.workoutRouteOf('2026-12-09', TODAY), null, 'future: no workout route');
  eq(quick.recordChoicesOf({ ...base, day: '2026-12-07' }), ['pitch', 'workout'], 'past date in window: both');
  eq(quick.recordChoicesOf({ ...base, day: '2026-11-30' }), ['pitch'], 'day eight: pitch only (pitch eligibility independent of workout window)');
  eq(quick.recordChoicesOf({ ...base, day: '2026-12-09' }), [], 'future: none');
  eq(quick.recordChoicesOf({ ...base, day: TODAY, liveOk: false }), ['pitch'], 'today, training entry closed: pitch only');
  eq(quick.recordChoicesOf({ ...base, day: '2026-12-07', pitchOk: false }), ['workout'], 'pitch setup pending: workout only (opens directly)');
  eq(quick.recordChoicesOf({ ...base, day: '2026-12-07', searching: true }), [], 'searching: no action');
  eq(quick.recordChoicesOf({ ...base, day: '2026-12-07', loading: true }), [], 'unsettled load: no action');
  eq(quick.recordChoicesOf({ ...base, day: '2026-12-07', pastOk: false }), ['pitch'], 'training path closed: no past sheet');
  /* 저장 뒤 묶음 — 운동 줄이 보이게 */
  eq(quick.filterAfterWorkoutSave('all', ['pitch', 'training']), 'all', 'all stays all');
  eq(quick.filterAfterWorkoutSave('training', ['training']), 'training', 'training stays training');
  eq(quick.filterAfterWorkoutSave('pitch', ['pitch', 'training']), 'training', 'pitch would hide it: choose training');
  eq(quick.filterAfterWorkoutSave('condition', ['training']), 'all', 'no training chip on a single-category day: all');
  eq(quick.pitchEntryCategory('all'), 'all', 'pitch entry from all keeps all');
  eq(quick.pitchEntryCategory('training'), 'pitch', 'pitch entry from training opens the pitch category so the saved pitch is visible');
}

/* ---------- 2. 지난 운동 시트 ---------- */
{
  const past: PastWorkout = {
    date: '2026-12-06', active: false,
    recorded: [{ id: 'sq', title: '스쿼트' }],
    plan: [{ id: 'row', title: '덤벨 로우' }, { id: 'press', title: '벤치 프레스' }],
    catalog: [
      { id: 'sq', title: '스쿼트', category: '하체 스트렝스' },
      { id: 'row', title: '덤벨 로우', category: '상체 스트렝스' },
      { id: 'lunge', title: '런지', category: '하체 스트렝스' },
      { id: 'sqj', title: '스쿼트 점프', category: '파워' },
      { id: 'plank', title: '플랭크', category: '코어' },
    ],
  };
  let v = quick.pastRows(past, new Set(), '', 30);
  eq(v.recorded.map((e) => e.id), ['sq'], 'recorded names shown read-only');
  eq(v.plan.map((e) => e.id), ['row', 'press'], 'dated plan first, in order');
  eq(v.results.map((e) => e.id), [], 'with a plan and no query, catalog stays behind search');
  v = quick.pastRows(past, new Set(['lunge']), '스쿼', 30);
  eq(v.results.map((e) => e.id), ['sqj'], 'search excludes recorded and planned ids');
  eq(v.picked.map((e) => e.id), ['lunge'], 'a catalog pick stays visible while searching something else');
  v = quick.pastRows(past, new Set(), 'zzz', 30);
  ok(v.noMatch, 'no-match flagged');
  const noPlan = { ...past, plan: [] };
  v = quick.pastRows(noPlan, new Set(), '', 2);
  eq(v.results.map((e) => e.id), ['row', 'lunge'], 'no plan: catalog browsable without a query, paged');
  ok(v.more, 'more flag when paged');
  let sel = quick.toggleChoice(new Set<string>(), 'row');
  sel = quick.toggleChoice(sel, 'lunge');
  eq([...sel], ['row', 'lunge'], 'toggle adds');
  sel = quick.toggleChoice(sel, 'row');
  eq([...sel], ['lunge'], 'toggle removes');
  eq([...quick.toggleChoice(new Set<string>(), 'sq', new Set(['sq']))], [], 'recorded ids are not selectable');
  /* 검토 반영 — 찾는 말이 이미 보이는 줄(일정 · 기록됨)에 맞으면 '없어요'가 아니다 */
  v = quick.pastRows(past, new Set(), '벤치', 30);
  ok(!v.noMatch, 'no-match is not shown when the query matches a visible plan row');
  v = quick.pastRows(past, new Set(), '스쿼트', 30);
  ok(!v.noMatch && v.results.map((e) => e.id).join() === 'sqj', 'query matching a recorded row is not no-match');
  /* 고른 것은 30개까지 */
  let many = new Set<string>();
  for (let i = 0; i < 31; i++) many = quick.toggleChoice(many, `x${i}`);
  eq(many.size, 30, 'selection capped at the server batch limit');
  ok(many.has('x29') && !many.has('x30'), 'the 31st pick is ignored');
  /* 그새 고를 수 없게 된 운동 — 다시 받은 목록에 없거나 서버가 돌려준 번호는 뺀다 */
  const reloaded = { ...past, catalog: past.catalog.filter((e) => e.id !== 'lunge') };
  eq([...quick.pruneSelection(reloaded, new Set(['row', 'lunge', 'plank']), [])], ['row', 'plank'], 'selection no longer in plan or catalog is dropped');
  eq([...quick.pruneSelection(past, new Set(['row', 'plank']), ['plank'])], ['row'], 'server-rejected ids are dropped');
  eq([...quick.pruneSelection(past, new Set(['row', 'sq']), [])], ['row'], 'recorded ids never stay selected');
  eq(quick.saveLabel(0), '저장', 'save label without count');
  eq(quick.saveLabel(2), '저장 (2)', 'save label with count');
  eq(quick.titlesOf(past, ['row', 'lunge', 'nope']), ['덤벨 로우', '런지'], 'titles from plan and catalog');
}

/* ---------- 3. 저장한 체크를 기록 탭에 바로 ---------- */
{
  const BLANK = '2026-12-06';
  await freshStore([pitch('2026-12-05', 'pitch:a')]);
  /* 쓰기 직전 시작한 새로 받기 — 저장 전 상태를 들고 늦게 온다 */
  fake.write = 5;
  void store.reloadRecords(TODAY);
  const stale = take(WINDOW_FROM);
  store.applySavedWorkoutChecks(BLANK, ['스쿼트', '덤벨 로우']);
  let items = model.recordsItemsOf(store.recordsSnapshot(), true);
  const row = items.find((r) => r.date === BLANK);
  ok(row && row.kind === 'training' && row.id === `training:${BLANK}`, 'blank date: completion-only training row appears at once');
  ok(row && row.kind === 'training' && row.count === 2 && row.minutes == null && row.seconds == null, 'two names counted, no time invented');
  eq(row && 'exerciseNames' in row ? row.exerciseNames : null, ['스쿼트', '덤벨 로우'], 'both names on the row');
  ok(model.recordedDays(items).has(BLANK), 'calendar dot appears');
  const view = model.calendarDayView(items, BLANK, 'all');
  eq(view.list.map((r) => r.id), [`training:${BLANK}`], 'selected-day list shows the workout');
  /* RECORDS-STATS-COMPACT01 — 통계에는 기록 목록 대신 요약: 체크한 날이 운동 일수 · 최근 운동에 들고, 시간은 만들지 않는다 */
  const statsRange = { from: '2026-11-09', to: TODAY };
  const ov = model.statsOverview(items, statsRange);
  ok(ov.workout.days === 1 && ov.latestWorkout?.id === `training:${BLANK}`, 'Stats overview counts the checked workout day and links it');
  eq(model.statsSeries(items, statsRange, 'day', 'workoutMinutes').buckets.find((b) => b.from === BLANK)?.value ?? null, null, 'workout minutes stay unobserved for that day');
  /* 쓰기 전에 시작한 받기가 늦게 와도 지우지 않는다(버리고 다시 받는다) */
  stale.resolve({ ok: true, items: [pitch('2026-12-05', 'pitch:a')] });
  await tick();
  items = model.recordsItemsOf(store.recordsSnapshot(), true);
  ok(items.some((r) => r.id === `training:${BLANK}`), 'an older pending request does not erase the new evidence');
  const again = take(WINDOW_FROM);
  again.resolve({ ok: true, items: [pitch('2026-12-05', 'pitch:a'), { kind: 'training', id: `training:${BLANK}`, date: BLANK, at: null, title: '운동', count: 2, minutes: null, active: false, exerciseNames: ['덤벨 로우', '스쿼트'], status: 'logged' }] });
  await tick();
  items = model.recordsItemsOf(store.recordsSnapshot(), true);
  eq(items.filter((r) => r.date === BLANK).length, 1, 'server truth replaces it once (no duplicate)');
  eq(store.dayReadOf(BLANK), 'settled', 'day settles after the re-read');

  /* 세션이 있던 날 — 같은 줄을 고친다(시간 · 세트 · 메모는 그대로) */
  const DONE = '2026-12-04';
  await freshStore([session(DONE)]);
  store.applySavedWorkoutChecks(DONE, ['플랭크', '스쿼트']);
  items = model.recordsItemsOf(store.recordsSnapshot(), true);
  const merged = items.filter((r) => r.date === DONE);
  eq(merged.length, 1, 'existing session row is updated, not duplicated');
  const m = merged[0];
  ok(m.kind === 'training' && m.id === `training:s-${DONE}` && m.seconds === 1800 && m.setCount === 6 && m.note === '메모', 'session time, sets and note preserved');
  ok(m.kind === 'training' && m.count === 2 && m.exerciseNames?.join() === '스쿼트,플랭크', 'only the new name is added');
}

/* ---------- 4. 비교 ---------- */
{
  /* 바로 앞 같은 날 수 */
  eq(model.priorRange({ from: '2026-11-09', to: TODAY }), { from: '2026-10-10', to: '2026-11-08' }, '30 days: preceding 30 days');
  eq(model.priorRange({ from: TODAY, to: TODAY }), { from: '2026-12-07', to: '2026-12-07' }, 'single day: the day before');
  eq(model.priorRange({ from: '2026-03-01', to: '2026-03-31' }), { from: '2026-01-29', to: '2026-02-28' }, 'month boundary: 31 elapsed days, not a calendar month');
  eq(model.priorRange({ from: '2028-03-01', to: '2028-03-29' }), { from: '2028-02-01', to: '2028-02-29' }, 'leap day kept (29 days back from Mar 1)');
  eq(model.priorRange({ from: '2027-01-01', to: '2027-01-07' }), { from: '2026-12-25', to: '2026-12-31' }, 'year boundary');
  for (const r of [{ from: '2026-09-10', to: TODAY }, { from: '2025-11-15', to: '2026-12-08' }, { from: '2028-02-20', to: '2028-03-05' }]) {
    const p = model.priorRange(r);
    eq(model.rangeDays(p), model.rangeDays(r), `prior has the same inclusive length ${r.from}`);
    eq(p.to, shiftDateKey(r.from, -1), `prior ends the day before ${r.from}`);
  }

  /* 주 칸(90일, 일~토 · 양 끝 잘림) — 이전 칸은 날 수만큼 민 칸 */
  const range = { from: '2026-09-10', to: TODAY }; // Thursday … Tuesday, 90 days
  const size = model.bucketSizeOf('90', range);
  eq(size, 'week', '90 days: weekly');
  const cur = model.statsBuckets(range, size);
  const prev = model.priorBuckets(range, size);
  const days = model.rangeDays(range);
  eq(prev.length, cur.length, 'same bucket count');
  ok(cur.every((b, i) => prev[i].from === shiftDateKey(b.from, -days) && prev[i].to === shiftDateKey(b.to, -days)), 'each prior bucket is the primary bucket shifted by the range length');
  eq([prev[0].from, prev[prev.length - 1].to], [model.priorRange(range).from, model.priorRange(range).to], 'prior buckets cover the prior range exactly');
  ok(prev.every((b, i) => i === 0 || b.from === shiftDateKey(prev[i - 1].to, 1)), 'prior buckets are contiguous and disjoint');
  eq([cur[0].from, cur[0].to], ['2026-09-10', '2026-09-12'], 'primary first week clipped Thu–Sat');
  eq([prev[0].from, prev[0].to], ['2026-06-12', '2026-06-14'], 'prior first bucket keeps the clipped length (not re-bucketed by its own weeks)');

  /* 달 칸 — 이전 칸은 달 경계로 다시 묶지 않는다 */
  const long = { from: '2025-11-15', to: TODAY };
  const longSize = model.bucketSizeOf(long, long);
  eq(longSize, 'month', 'custom 389 days: monthly');
  const lp = model.priorBuckets(long, longSize);
  ok(lp.length === model.statsBuckets(long, longSize).length && lp[1].from !== lp[1].from.slice(0, 8) + '01', 'prior month buckets are shifted spans, not calendar months');

  /* 값 — 같은 관측 규칙, 같은 칸 짝, 빈칸은 null, 0 은 0 */
  const R = { from: '2026-12-02', to: TODAY }; // 7 days
  const P = model.priorRange(R); // 11-25 … 12-01
  eq(P, { from: '2026-11-25', to: '2026-12-01' }, '7-day prior');
  const items: RecordItem[] = [
    pitch('2026-12-08', 'pitch:c1', 30), pitch('2026-12-06', 'pitch:c2', 0), pitch('2026-12-06', 'pitch:c3', 12),
    pitch('2026-11-27', 'pitch:p1', 20), pitch('2026-12-01', 'pitch:p2', 0), pitch('2026-12-01', 'pitch:p2', 0),
    checkin('2026-12-08', 8), checkin('2026-12-07', 6), checkin('2026-11-25', 4), checkin('2026-11-26', 5), checkin('2026-11-27', 9),
  ];
  const cmp = model.compareSeries(items, items, R, 'day', 'pitches');
  ok(cmp.prior != null, 'prior series exists');
  const pr = cmp.prior!;
  eq(cmp.series.buckets.map((b) => b.value), [null, null, null, null, 12, null, 30], 'current values (saved zero + 12 = 12, gaps null)');
  eq(pr.buckets.map((b) => b.value), [null, null, 20, null, null, null, 0], 'prior values, deduped, recorded zero kept as 0');
  eq(pr.buckets.map((b) => b.from), ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01'], 'prior labels are the shifted actual dates');
  eq([cmp.series.total, pr.total], [42, 20], 'totals');
  const rows = model.statsRows(cmp.series, pr);
  eq(rows.map((r) => [r.current.from, r.current.value, r.prior?.from, r.prior?.value]), [
    ['2026-12-08', 30, '2026-12-01', 0],
    ['2026-12-06', 12, '2026-11-29', null],
    ['2026-12-04', null, '2026-11-27', 20],
  ], 'table rows: newest first, kept when either side observed, missing side explicit');
  /* 그래프와 표가 같은 값 짝 */
  for (const r of rows) {
    eq([cmp.series.buckets[r.index].value, pr.buckets[r.index].value], [r.current.value, r.prior?.value ?? null], `chart pair = table pair ${r.current.from}`);
  }
  eq(model.statsRows(cmp.series, null).map((r) => r.current.from), ['2026-12-08', '2026-12-06'], 'without comparison: wholly unobserved rows skipped');
  eq(model.statsPreview(rows).map((r) => r.current.from), ['2026-12-08', '2026-12-06'], 'preview: two recent observed rows');
  /* 검토 반영 — 비교 중에도 미리 보기는 선택 기간 관측 칸 먼저(이전 기간만 있는 칸이 선택 기간 숫자를 가리지 않게) */
  const lateOnly: RecordItem[] = [pitch('2026-12-02', 'pitch:first', 30), pitch('2026-11-30', 'pitch:pa', 10), pitch('2026-12-01', 'pitch:pb', 8)];
  const lc = model.compareSeries(lateOnly, lateOnly, R, 'day', 'pitches');
  const lrows = model.statsRows(lc.series, lc.prior);
  eq(lrows.map((r) => r.current.from), ['2026-12-08', '2026-12-07', '2026-12-02'], 'table keeps prior-only rows');
  eq(model.statsPreview(lrows).map((r) => r.current.from), ['2026-12-08', '2026-12-02'], 'preview keeps the current observed bucket, fills with a prior-only row, newest first');

  /* 주 칸 이전 기간 — 고른 칸을 민 칸(RECORDS-STATS-COMPACT01: 컨디션 추세는 운동 일수로 바뀜) */
  const weekly = model.compareSeries(items, items, R, 'week', 'pitchSessions');
  ok(weekly.prior!.buckets.every((b, i) => b.from === shiftDateKey(weekly.series.buckets[i].from, -7)), 'prior week buckets shifted from primary');

  /* 이전 기간 기록 없음 — 0 줄을 만들지 않는다 */
  const empty = model.compareSeries(items, [], R, 'day', 'pitches');
  ok(empty.prior != null && empty.prior.total == null && empty.prior.buckets.every((b) => b.value == null), 'no prior observations: all null, total null');
  eq(model.compareSeries(items, null, R, 'day', 'pitches').prior, null, 'prior not loaded: no prior series');

  /* 짧은 이름 */
  eq(model.periodLabel('30', TODAY), '최근 30일', 'preset label');
  eq(model.periodLabel({ from: '2026-11-01', to: '2026-11-30' }, TODAY), '11월 1일 – 11월 30일', 'custom label');
  eq(model.periodLabel({ from: '2025-12-20', to: '2026-01-05' }, TODAY), '2025년 12월 20일 – 2026년 1월 5일', 'custom label across years');
  eq(model.periodLabel({ from: '2026-11-03', to: '2026-11-03' }, TODAY), '11월 3일', 'single-day custom label');
}

/* ---------- 5. 이전 기간 받기 — 늦게 온 옛 기간 · 다른 계정은 버린다 ---------- */
{
  await freshStore([pitch('2026-12-05', 'pitch:a')]);
  eq(store.archiveSpan({ from: '2026-10-10', to: '2026-11-08' }, WINDOW_FROM), null, 'prior inside the window: no fetch');
  eq(store.archiveSpan({ from: '2025-09-01', to: '2025-12-31' }, WINDOW_FROM), { from: '2025-09-01', to: '2025-11-03' }, 'only the part older than the window is fetched');
  const got: string[] = [];
  const cancelA = store.loadStatsArchive({ from: '2025-01-01', to: '2025-01-31' }, 'A', (r) => got.push(r.key));
  cancelA(); // period changed
  const cancelB = store.loadStatsArchive({ from: '2025-02-01', to: '2025-02-28' }, 'B', (r) => got.push(r.key));
  take('2025-02-01').resolve({ ok: true, items: [] });
  take('2025-01-01').resolve({ ok: true, items: [pitch('2025-01-02', 'pitch:old')] });
  await tick();
  eq(got, ['B'], 'a slow response for an old period is ignored');
  cancelB();
  const after: string[] = [];
  store.loadStatsArchive({ from: '2025-03-01', to: '2025-03-31' }, 'C', (r) => after.push(r.key));
  await cacheClear(); // logout / account change
  take('2025-03-01').resolve({ ok: true, items: [pitch('2025-03-02', 'pitch:other')] });
  await tick();
  eq(after, [], 'a response after an account reset is ignored');
  const failed: { key: string; error: string | null }[] = [];
  store.loadStatsArchive({ from: '2025-04-01', to: '2025-04-30' }, 'D', (r) => failed.push({ key: r.key, error: r.error }));
  take('2025-04-01').reject(new Error('boom'));
  await tick();
  eq(failed.map((f) => [f.key, !!f.error]), [['D', true]], 'failure reported for retry');
}

console.log(`native-records-quick-stats: ${n}개 통과`);
