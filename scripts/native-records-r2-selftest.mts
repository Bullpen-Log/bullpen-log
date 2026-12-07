/**
 * RECORDS-CHRISTMAS R2 — 기록 탭 전환 시험(실제 store · 실제 기록 탭 부탁 통로 · 화면과 같은 순수 함수, 가짜 서버 · DB 없음).
 * 실행: `node --import ./scripts/native-test-register.mjs --import ./scripts/native-records-fake-rpc.mjs scripts/native-records-r2-selftest.mts`
 * 1. 트레이닝만 있던 날(트레이닝 고른 채)에 투구를 남기고 돌아오면, 줄이 다시 나타나도 방금 남긴 줄이 보이고 가리킬 수 있다.
 * 2. 옛 달 날짜: 그 달 요청이 받는 중 · 실패면 고른 묶음을 지키고, 그 달을 다 받아 없다는 게 확인될 때만 전체로.
 *    옛 달을 받는 동안 최근 창이 끝나도 그날을 확인하지 않는다. 받은 뒤 쓰기가 있으면 다시 받을 때까지 확인하지 않는다.
 * 화면(native/src/records/tab.tsx)은 같은 함수(recordsItemsOf · calendarLoading · calendarDayView · calendarFilterAfterIntent · settleDayFilter · dayReadOf)를 쓴다.
 * 아이폰 그림 · 손가락 · VoiceOver 는 이 시험이 보지 못한다.
 */
import assert from 'node:assert/strict';
import type { RecordItem } from '@/lib/records/day-records';
import type { RecordFilter } from '~/records/model';

type Pending = { action: string; args: unknown[]; resolve: (v: unknown) => void; reject: (e: unknown) => void };
const calls: Pending[] = [];
const fake = { write: 0, call: (action: string, ...args: unknown[]) => new Promise((resolve, reject) => calls.push({ action, args, resolve, reject })) };
(globalThis as unknown as { __recordsRpc: typeof fake }).__recordsRpc = fake;

const store = await import('~/records/store');
const model = await import('~/records/model');
const intents = await import('~/shell/tab-intent');
const { recordsIntent } = await import('~/records/intent');

let n = 0;
const ok = (cond: unknown, m: string) => { assert.ok(cond, m); n++; };
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); n++; };
const tick = () => new Promise((r) => setTimeout(r, 0));
/** 붙잡아 둔 다음 요청 — 범위로 찾는다 */
const take = (from: string) => {
  const i = calls.findIndex((c) => c.args[0] === from);
  assert.ok(i >= 0, `요청 ${from} 이 없어요 (${calls.map((c) => c.args[0]).join(', ')})`);
  return calls.splice(i, 1)[0];
};

const TODAY = '2026-12-07';
const WINDOW_FROM = '2025-11-03'; // 오늘 − 399일(store WINDOW_DAYS)
const training = (date: string, id = `training:s-${date}`): RecordItem => ({
  kind: 'training', id, date, at: `${date}T09:00:00.000Z`, title: '하체', count: 2, minutes: 30, seconds: 1800, active: false,
  exerciseNames: ['스쿼트'], status: 'finished', note: null, intensity: null,
});
const pitch = (date: string, id: string, pitches = 30): RecordItem => ({
  kind: 'pitch', id, date, at: `${date}T10:00:00.000Z`, title: '불펜', pitches, rested: false, maxKmh: null, videos: 0, memo: null,
});
const savedLog = (date: string, id: string, pitchCount = 25) => ({
  id, date: `${date}T00:00:00.000Z`, createdAt: `${date}T11:00:00.000Z`, sessionType: '불펜', pitchCount, maxVelocity: null,
  videoPaths: [], memo: null, effortPct: 80, intensity: 8,
}) as unknown as Parameters<typeof store.applySavedPitchRecord>[0];

/**
 * 기록 탭 캘린더의 상태 흉내 — 화면과 같은 순수 함수만 부르고, 화면이 그리면서 하는 '그날 확인'을 그릴 때마다 되풀이한다.
 * (React 의 그리는 중 상태 바꾸기처럼 바뀌면 한 번 더 그린다)
 */
class CalendarScreen {
  day: string;
  filter: RecordFilter = 'all';
  linkSeq = 0;
  settledFor: string | null = null;
  focus: string | null = null;
  private off: () => void;
  constructor(day: string) {
    this.day = day;
    this.off = intents.subscribeRecordsIntent((i, { fromSave }) => {
      this.focus = i.recordId;
      if (fromSave) {
        this.filter = model.calendarFilterAfterIntent(this.filter, i);
        return;
      }
      this.linkSeq++;
      if (i.view === 'stats') return;
      this.filter = model.calendarFilterAfterIntent(this.filter, i);
      if (i.date) this.moveTo(i.date);
    });
  }
  /* 화면의 날짜 바꿈 효과(tab.tsx: useEffect → loadOlderMonth(month), 날짜 · 창이 바뀔 때)와 같게 */
  private moveTo(day: string) {
    this.day = day;
    void store.loadOlderMonth(day.slice(0, 7));
  }
  close() { this.off(); }
  pick(day: string) { this.moveTo(day); this.focus = null; }
  choose(f: RecordFilter) { this.filter = f; }
  render() {
    for (let guard = 0; guard < 4; guard++) {
      const s = store.recordsSnapshot();
      const items = model.recordsItemsOf(s, true);
      const view = model.calendarDayView(items, this.day, this.filter);
      const loading = model.calendarLoading(s, this.day, false, false);
      const next = model.settleDayFilter({ filter: this.filter, present: view.present, read: loading ? 'pending' : store.dayReadOf(this.day), key: `${this.day}|${this.linkSeq}`, settledFor: this.settledFor });
      if (next.filter === this.filter && next.settledFor === this.settledFor) {
        const canAddPitch = !loading && (view.dayFilter === 'all' || view.dayFilter === 'pitch') && this.day <= TODAY;
        return { ...view, loading, canAddPitch, ids: view.list.map((r) => r.id), focusVisible: !!this.focus && view.list.some((r) => r.id === this.focus) };
      }
      this.filter = next.filter;
      this.settledFor = next.settledFor;
    }
    throw new Error('그리기가 멈추지 않아요');
  }
}

async function freshStore(windowItems: RecordItem[]) {
  store.resetRecordsStore();
  intents.clearTabIntents();
  calls.length = 0;
  fake.write = 0;
  void store.reloadRecords(TODAY);
  take(WINDOW_FROM).resolve({ ok: true, items: windowItems });
  await tick();
}

/* ---------- 1. 저장 뒤 돌아오기 ---------- */
{
  const MIXED = '2026-12-04';
  const ONLY = '2026-12-05';
  await freshStore([pitch(MIXED, 'pitch:a'), training(MIXED), training(ONLY)]);
  const screen = new CalendarScreen(MIXED);
  screen.render();
  screen.choose('training');                                   // 섞인 날에 트레이닝을 고르고
  screen.pick(ONLY);                                           // 트레이닝만 있는 날로
  let r = screen.render();
  eq([r.present, r.strip, r.dayFilter, screen.filter], [['training'], null, 'all', 'training'], '줄은 숨고 그날 전체로 보지만 고른 묶음은 남음');
  ok(r.canAddPitch, '+ 투구 기록이 보임');

  /* 취소 — 아무것도 안 바뀐다 */
  r = screen.render();
  eq([r.ids, screen.filter], [['training:s-2026-12-05'], 'training'], '입력을 닫으면 그대로');

  /* 실제 저장 흐름(app/pitch/[date].tsx): applySavedPitchRecord → openRecordsAt(입력을 연 묶음 = dayFilter, fromSave) */
  const entryCat = r.dayFilter;
  store.applySavedPitchRecord(savedLog(ONLY, 'p-new'));
  intents.openRecordsAt(recordsIntent({ date: ONLY, category: entryCat, recordId: 'pitch:p-new' }), { fromSave: true });
  r = screen.render();
  eq(r.present, ['pitch', 'training'], '저장으로 그날 묶음이 둘이 됨(줄이 다시 나타남)');
  ok(r.strip != null, '줄이 다시 보임');
  ok(r.ids.includes('pitch:p-new'), '방금 남긴 투구가 목록에 보임');
  ok(r.focusVisible, '방금 남긴 줄을 가리킬 수 있음(굴리기 · 칠하기)');
  eq(screen.day, ONLY, '날짜는 그대로');
  /* R1 의 동작(저장 부탁이 묶음을 안 바꿈)이었다면 숨는다 — 회귀 기록 */
  eq(model.calendarDayView(model.recordsItemsOf(store.recordsSnapshot(), true), ONLY, 'training').list.some((r) => r.id === 'pitch:p-new'), false, '(R1) 트레이닝 묶음 그대로면 숨었음');

  /* 이미 남긴 줄 고치기 — 같은 번호로 한 줄만, 그대로 보임 */
  store.applySavedPitchRecord(savedLog(ONLY, 'p-new', 40));
  intents.openRecordsAt(recordsIntent({ date: ONLY, category: 'all', recordId: 'pitch:p-new' }), { fromSave: true });
  r = screen.render();
  eq(r.ids.filter((id) => id === 'pitch:p-new').length, 1, '고친 줄은 한 번만');
  ok(r.focusVisible, '고친 줄도 보임');

  /* 투구 묶음으로 연 입력(섞인 날, 투구 고름) — 투구 묶음 그대로, 남긴 줄 보임 */
  screen.pick(MIXED);
  screen.choose('pitch');
  r = screen.render();
  store.applySavedPitchRecord(savedLog(MIXED, 'p-mixed'));
  intents.openRecordsAt(recordsIntent({ date: MIXED, category: r.dayFilter, recordId: 'pitch:p-mixed' }), { fromSave: true });
  r = screen.render();
  eq([screen.filter, r.focusVisible], ['pitch', true], '투구 묶음으로 열었으면 투구 묶음에서 보임');
  screen.close();
}

/* ---------- 2. 옛 달 날짜 ---------- */
const ARCHIVE_DAY = '2025-06-10';
const MONTH = '2025-06';
const MONTH_FROM = '2025-06-01';
async function cachedArchive() {
  await freshStore([training('2026-12-05')]);
  void store.loadOlderMonth(MONTH);
  take(MONTH_FROM).resolve({ ok: true, items: [training(ARCHIVE_DAY)] }); // 받아 둔 옛 달: 트레이닝만
  await tick();
  const screen = new CalendarScreen(TODAY);
  screen.render();
  intents.openRecordsAt(recordsIntent({ date: ARCHIVE_DAY, category: 'pitch' }));   // 옛 날짜 · 투구 링크
  return screen;
}
/* 다시 받기(포커스 · 당겨서 새로고침)를 붙잡고, 그동안 최근 창이 끝난다 */
async function revalidateWithWindow() {
  void store.loadOlderMonth(MONTH, true);
  const month = take(MONTH_FROM);
  void store.reloadRecords(TODAY);
  take(WINDOW_FROM).resolve({ ok: true, items: [training('2026-12-05')] });
  await tick();
  return month;
}
{
  /* 받아 둔 달로 연 링크 — 받은 뒤 쓰기가 없으면 그 달 읽기가 확인이다(없으니 전체) */
  const screen = await cachedArchive();
  const r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter, r.dayFilter], ['settled', 'all', 'all'], '받아 둔 달을 쓰기 없이 다 받았으면 확인 — 투구 없음 → 전체');
  screen.close();
}
{
  /* 받는 중 → 성공(투구 있음): 내내 투구 */
  const screen = await cachedArchive();
  fake.write = 1;                                    // 받은 뒤 쓰기가 있었다 — 받아 둔 달로는 확인 못 함
  let r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter], ['pending', 'pitch'], '받은 뒤 쓰기가 있으면 다시 받을 때까지 투구 유지');
  ok(r.strip?.includes('pitch') && r.strip.includes('all'), '확인 전에는 투구 칩과 전체가 보여 빠져나갈 수 있음');
  const month = await revalidateWithWindow();
  r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), store.dayReadOf('2026-12-05'), screen.filter], ['pending', 'settled', 'pitch'], '옛 달 받는 동안 최근 창이 끝나도 옛 날은 확인 안 함 — 투구 유지');
  month.resolve({ ok: true, items: [training(ARCHIVE_DAY), pitch(ARCHIVE_DAY, 'pitch:old')] });
  await tick();
  r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter, r.ids], ['settled', 'pitch', ['pitch:old']], '그 달을 다 받았고 투구가 있음 — 투구 그대로');
  screen.close();
}
{
  /* 받는 중 → 성공(투구 없음): 그때만 전체 */
  const screen = await cachedArchive();
  fake.write = 1;
  screen.render();
  const month = await revalidateWithWindow();
  eq(screen.render().dayFilter, 'pitch', '받는 중에는 투구');
  month.resolve({ ok: true, items: [training(ARCHIVE_DAY)] });
  await tick();
  const r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter, r.dayFilter], ['settled', 'all', 'all'], '그 달을 다 받아 투구 없음이 확인됨 — 전체');
  screen.close();
}
{
  /* 실패 → 다시 받기 중 → 성공(없음) */
  const screen = await cachedArchive();
  fake.write = 1;
  screen.render();
  let month = await revalidateWithWindow();
  month.reject(new Error('offline'));
  await tick();
  let r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter], ['failed', 'pitch'], '그 달 요청이 실패하면 투구 유지');
  ok(r.strip?.includes('all'), '실패해도 전체로 빠져나갈 칩');
  void store.loadOlderMonth(MONTH, true);
  month = take(MONTH_FROM);
  r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter], ['pending', 'pitch'], '다시 받는 중에도 투구 유지');
  month.resolve({ ok: true, items: [training(ARCHIVE_DAY)] });
  await tick();
  r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter], ['settled', 'all'], '다시 받아 없음이 확인되면 전체');
  screen.close();
}
{
  /* 실패 → 다시 받기 성공(있음) */
  const screen = await cachedArchive();
  fake.write = 1;
  screen.render();
  const first = await revalidateWithWindow();
  first.reject(new Error('offline'));
  await tick();
  void store.loadOlderMonth(MONTH, true);
  take(MONTH_FROM).resolve({ ok: true, items: [pitch(ARCHIVE_DAY, 'pitch:old')] });
  await tick();
  const r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter, r.ids], ['settled', 'pitch', ['pitch:old']], '실패 뒤 다시 받아 투구가 있으면 투구 묶음 그대로(그날 투구뿐이라 줄은 숨음)');
  screen.close();
}
{
  /* 쓰기 · 다시 받기 경합: 그 달 요청이 쓰기보다 먼저 시작했으면 그 응답으로는 확인 안 함 */
  const screen = await cachedArchive();
  fake.write = 1;
  screen.render();
  const month = await revalidateWithWindow();          // 쓰기 1 뒤에 시작
  fake.write = 2;                                      // 받는 동안 또 쓰기
  month.resolve({ ok: true, items: [training(ARCHIVE_DAY)] });
  await tick();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.render().dayFilter], ['pending', 'pitch'], '받기 시작 뒤 쓰기가 있었으면 확인 안 함');
  void store.loadOlderMonth(MONTH, true);
  take(MONTH_FROM).resolve({ ok: true, items: [training(ARCHIVE_DAY)] });
  await tick();
  screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter], ['settled', 'all'], '쓰기 뒤 다시 받아 확인되면 전체');
  screen.close();
}
{
  /* 처음 받는 옛 달(받아 둔 것 없음) — 받는 동안은 그리지 않고 기다림, 최근 창이 끝나도 투구 유지 */
  await freshStore([training('2026-12-05')]);
  const screen = new CalendarScreen(TODAY);
  screen.render();
  intents.openRecordsAt(recordsIntent({ date: ARCHIVE_DAY, category: 'pitch' }));
  void store.loadOlderMonth(MONTH);
  const month = take(MONTH_FROM);
  void store.reloadRecords(TODAY);
  take(WINDOW_FROM).resolve({ ok: true, items: [] });
  await tick();
  let r = screen.render();
  eq([r.loading, screen.filter], [true, 'pitch'], '처음 받는 옛 달은 기다림 · 투구 유지');
  month.resolve({ ok: true, items: [pitch(ARCHIVE_DAY, 'pitch:first')] });
  await tick();
  r = screen.render();
  eq([r.loading, screen.filter, r.ids], [false, 'pitch', ['pitch:first']], '다 받고 투구 있음');
  screen.close();
}
{
  /* 최근 창 안의 날: 창 요청이 받는 중이면 확인 안 함, 끝나면 확인 */
  await freshStore([training('2026-12-05')]);
  const screen = new CalendarScreen(TODAY);
  intents.openRecordsAt(recordsIntent({ date: '2026-12-05', category: 'condition' }));
  void store.reloadRecords(TODAY);
  const win = take(WINDOW_FROM);
  eq([store.dayReadOf('2026-12-05'), screen.render().dayFilter], ['pending', 'condition'], '최근 창을 다시 받는 중이면 컨디션 유지');
  win.reject(new Error('offline'));
  await tick();
  eq([store.dayReadOf('2026-12-05'), screen.render().dayFilter], ['failed', 'condition'], '창 요청 실패면 유지');
  void store.reloadRecords(TODAY);
  take(WINDOW_FROM).resolve({ ok: true, items: [training('2026-12-05')] });
  await tick();
  screen.render();
  eq([store.dayReadOf('2026-12-05'), screen.filter], ['settled', 'all'], '다시 받아 없음 확인 → 전체');
  screen.close();
}

/*
 * R2-B · 받아 둔 옛 달 + 관계없는 기록 쓰기 + 최근 창만 다시 받음 → 그 달 날짜를 보통으로 고름(투구 고른 채).
 * 고른 것만으로 그 달을 다시 받아야 한다(그러지 않으면 '받는 중'인데 아무 요청도 없어 투구에 멈춘다 — 손으로 새로고침해야 풀림).
 */
async function staleCachedMonth(monthItems: RecordItem[]) {
  await freshStore([pitch(TODAY, 'pitch:today'), training(TODAY)]);
  void store.loadOlderMonth(MONTH);
  take(MONTH_FROM).resolve({ ok: true, items: monthItems }); // 그 달을 받아 둠
  await tick();
  const screen = new CalendarScreen(TODAY);
  screen.render();
  screen.choose('pitch');                                  // 오늘(섞인 날)에서 투구를 고름
  screen.render();
  fake.write = 1;                                          // 관계없는 기록 쓰기(예: 운동 메모)
  void store.reloadRecords(TODAY);                         // 최근 창만 다시 받음
  take(WINDOW_FROM).resolve({ ok: true, items: [pitch(TODAY, 'pitch:today'), training(TODAY)] });
  await tick();
  eq(store.dayReadOf(TODAY), 'settled', 'R2-B 준비: 최근 창은 쓰기 뒤에 다 받음');
  screen.pick(ARCHIVE_DAY);                                // 보통 날짜 고르기
  return screen;
}
{
  const screen = await staleCachedMonth([training(ARCHIVE_DAY)]);
  ok(calls.some((c) => c.args[0] === MONTH_FROM), 'R2-B: 쓰기 뒤의 받아 둔 옛 달은 날짜를 고르기만 해도 다시 받는다');
  let r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter, r.loading], ['pending', 'pitch', false], 'R2-B: 다시 받는 동안 투구 유지(받아 둔 줄은 보임)');
  ok(r.strip?.includes('pitch') && r.strip.includes('all'), 'R2-B: 받는 동안 전체로 빠져나갈 칩');
  take(MONTH_FROM).resolve({ ok: true, items: [training(ARCHIVE_DAY)] });
  await tick();
  r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter, r.dayFilter], ['settled', 'all', 'all'], 'R2-B: 그 달을 다시 받아 투구 없음 확인 → 손 새로고침 없이 전체');
  screen.close();
}
{
  const screen = await staleCachedMonth([training(ARCHIVE_DAY)]);
  take(MONTH_FROM).resolve({ ok: true, items: [training(ARCHIVE_DAY), pitch(ARCHIVE_DAY, 'pitch:old')] });
  await tick();
  const r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter, r.dayFilter, r.ids], ['settled', 'pitch', 'pitch', ['pitch:old']], 'R2-B: 다시 받아 투구가 있으면 투구 그대로');
  screen.close();
}
{
  const screen = await staleCachedMonth([training(ARCHIVE_DAY)]);
  take(MONTH_FROM).reject(new Error('offline'));
  await tick();
  let r = screen.render();
  eq([store.dayReadOf(ARCHIVE_DAY), screen.filter], ['failed', 'pitch'], 'R2-B: 다시 받기 실패 — 투구 유지');
  ok(r.strip?.includes('all'), 'R2-B: 실패해도 전체 칩');
  screen.pick('2025-06-11');                               // 같은 달 다른 날을 고르면 다시 시도
  ok(calls.some((c) => c.args[0] === MONTH_FROM), 'R2-B: 실패한 달은 날짜를 다시 고르면 다시 받는다');
  eq(screen.render().dayFilter, 'pitch', 'R2-B: 다시 받는 중 투구 유지');
  take(MONTH_FROM).resolve({ ok: true, items: [training('2025-06-11')] });
  await tick();
  r = screen.render();
  eq([store.dayReadOf('2025-06-11'), screen.filter], ['settled', 'all'], 'R2-B: 다시 받아 없음 확인 → 전체');
  screen.close();
}
{
  /* 쓰기가 없으면 받아 둔 달을 다시 받지 않는다(요청을 늘리지 않음) */
  await freshStore([training(TODAY)]);
  void store.loadOlderMonth(MONTH);
  take(MONTH_FROM).resolve({ ok: true, items: [training(ARCHIVE_DAY)] });
  await tick();
  const screen = new CalendarScreen(TODAY);
  screen.pick(ARCHIVE_DAY);
  eq(calls.some((c) => c.args[0] === MONTH_FROM), false, 'R2-B: 받아 둔 뒤 쓰기가 없으면 다시 받지 않음');
  screen.close();
}

store.resetRecordsStore();
console.log(`native-records-r2: ${n}개 통과`);
