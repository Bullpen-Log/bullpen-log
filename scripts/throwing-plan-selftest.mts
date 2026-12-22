/**
 * 실행하는 스로잉 프로그램(lib/mechanics/throwing.ts, THROWING-CATALOG-R2 2026-12-22)의 순수 상태 전이 검사 — DB · 서버 없음.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-plan-selftest.mts
 * 일곱 프로그램의 시작 → 세션 시작 → 완료 기록 → 이어 하기, 선발 순환 날짜(5 · 6 · 7일 · 지난 등판일 여럿), 불펜 하루 한 번,
 * 단계는 직접 끝내야 다음, 바꾸기 확인 · 지난 기록 보존, 중복 · 늦은 화면 · 미래 · 잘못된 입력, 접는 날 막기 · 기록만 남기기, 나이 관문.
 */
import assert from 'node:assert/strict';
import {
  advancePhase,
  completeSession,
  emptyThrowingState,
  openSession,
  readThrowingState,
  setAnchor,
  startPlan,
  throwingView,
  THROWING_HISTORY_KEEP,
  type ThrowingFold,
  type ThrowingState,
} from '@/lib/mechanics/throwing';
import { THROWING_PROGRAMS } from '@/lib/mechanics/throwing-catalog';
import { freshState, keepAcrossLevel, programStateJson, readProgramState } from '@/lib/mechanics/program';

let n = 0;
const t = (name: string, fn: () => void) => {
  try {
    fn();
    n++;
  } catch (e) {
    console.error('FAIL', name);
    throw e;
  }
};
const D = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString().slice(0, 10);
const NOW = (day: number) => `${D(day)}T03:00:00.000Z`;
const ADULT = 25;
const PAIN: ThrowingFold = { because: 'pain', reason: '오늘 어깨 통증' };
const SPENT: ThrowingFold = { because: 'armSpent', reason: '오늘 등판이라 쉬어요.' };
let seq = 0;
const id = (p = 'tok') => `${p}-${String(++seq).padStart(6, '0')}`;

type Ok<T> = Exclude<T, { error: string }>;
function ok<T>(r: T): Ok<T> {
  if (r && typeof r === 'object' && 'error' in (r as object)) throw new Error(`unexpected error: ${(r as unknown as { error: string }).error}`);
  return r as Ok<T>;
}
function err(r: unknown, match?: RegExp | string) {
  assert.ok(r && typeof r === 'object' && 'error' in r, 'expected error');
  if (match) assert.match((r as { error: string }).error, typeof match === 'string' ? new RegExp(match) : match);
  return r as { error: string; code?: string };
}
/** JSON 으로 저장했다 다시 읽은 것 — 서버가 매번 그렇게 한다 */
const save = (s: ThrowingState) => readThrowingState(JSON.parse(JSON.stringify(s)));

const start = (s: ThrowingState, programId: string, o: Partial<Parameters<typeof startPlan>[1]> = {}) =>
  save(
    ok(
      startPlan(s, {
        runId: o.runId ?? id('run'),
        programId,
        variant: null,
        anchor: null,
        confirmations: [],
        expectedRunId: s.run?.id ?? null,
        today: D(1),
        age: ADULT,
        ...o,
      })
    ).state
  );
/** 오늘 할 칸을 열고 완료까지 — 기록한 칸 열쇠를 돌려준다 */
function doToday(s: ThrowingState, day: number, o: { stepKey?: string; age?: number | null; fold?: ThrowingFold } = {}) {
  const v = throwingView(s, { today: D(day), age: o.age ?? ADULT, fold: o.fold ?? null });
  const stepKey = o.stepKey ?? v.active!.today!.stepKey;
  const token = id();
  const opened = save(
    ok(openSession(s, { runId: s.run!.id, stepKey, token, today: D(day), now: NOW(day), age: o.age ?? ADULT, fold: o.fold ?? null })).state
  );
  const done = ok(completeSession(opened, { runId: s.run!.id, token, today: D(day), now: NOW(day) }));
  return { state: save(done.state), entry: done.entry, token };
}

/* ---------------- 읽기 · 빈 상태 ---------------- */
t('empty / garbage reads as empty', () => {
  for (const raw of [null, undefined, 3, 'x', [], { v: 2 }, { v: 1, run: { id: 'x' }, history: 'no' }])
    assert.deepEqual(readThrowingState(raw), emptyThrowingState());
  const v = throwingView(emptyThrowingState(), { today: D(1), age: null, fold: null });
  assert.equal(v.active, null);
  assert.equal(v.history.length, 0);
  assert.equal(Object.keys(v.gates).length, 7);
});

/* ---------------- 시작 입력 검사 ---------------- */
t('invalid start inputs rejected', () => {
  const s = emptyThrowingState();
  const base = { runId: id('run'), variant: null, anchor: null, confirmations: [], expectedRunId: null, today: D(1), age: ADULT };
  err(startPlan(s, { ...base, programId: 'nope' }), '알 수 없는');
  err(startPlan(s, { ...base, programId: 'in-season-reliever', runId: 'x' }));
  err(startPlan(s, { ...base, programId: 'in-season-starter', anchor: D(1) }), '등판 간격');
  err(startPlan(s, { ...base, programId: 'in-season-starter', variant: '9', anchor: D(1) }), '등판 간격');
  err(startPlan(s, { ...base, programId: 'in-season-starter', variant: '5', anchor: D(2) }), '지난 등판일');
  err(startPlan(s, { ...base, programId: 'in-season-starter', variant: '5', anchor: '2026-11-17' }), '지난 등판일');
  err(startPlan(s, { ...base, programId: 'in-season-starter', variant: '5', anchor: '2026-12-1' }), '지난 등판일');
  err(startPlan(s, { ...base, programId: 'in-season-starter', variant: '5', anchor: null }), '지난 등판일');
  err(startPlan(s, { ...base, programId: 'youth-preseason', variant: null, age: 12 }), '나이 구간');
  err(startPlan(s, { ...base, programId: 'in-season-reliever', variant: '5' }), '선택 항목');
  ok(startPlan(s, { ...base, programId: 'in-season-starter', variant: '5', anchor: '2026-11-18' }));
});

/* ---------------- 나이 · 확인 관문 ---------------- */
t('gates: adult verified from profile, youth band, first outing 15+, confirmations', () => {
  const s = emptyThrowingState();
  const base = { runId: id('run'), anchor: null, expectedRunId: null, today: D(1) };
  for (const programId of ['offseason-velocity', 'weighted-ball-intro']) {
    err(startPlan(s, { ...base, programId, variant: null, confirmations: ['coach', 'equipment'], age: null }), '생년월일');
    err(startPlan(s, { ...base, programId, variant: null, confirmations: ['coach', 'equipment'], age: 17 }), '18세');
    err(startPlan(s, { ...base, programId, variant: null, confirmations: ['coach'], age: ADULT }), '확인');
    err(startPlan(s, { ...base, programId, variant: null, confirmations: [], age: ADULT }), '확인');
    ok(startPlan(s, { ...base, runId: id('run'), programId, variant: null, confirmations: ['equipment', 'coach'], age: ADULT }));
  }
  err(startPlan(s, { ...base, programId: 'youth-preseason', variant: '15-18', confirmations: [], age: 12 }), '만 12세');
  err(startPlan(s, { ...base, programId: 'youth-preseason', variant: '9-10', confirmations: [], age: 25 }), /9~18세|만 25세/);
  ok(startPlan(s, { ...base, runId: id('run'), programId: 'youth-preseason', variant: '11-12', confirmations: [], age: 12 }));
  ok(startPlan(s, { ...base, runId: id('run'), programId: 'youth-preseason', variant: '11-12', confirmations: [], age: null }));
  err(startPlan(s, { ...base, programId: 'first-outing-ramp', variant: null, confirmations: [], age: 14 }), '15세');
  ok(startPlan(s, { ...base, runId: id('run'), programId: 'first-outing-ramp', variant: null, confirmations: [], age: null }));
  const v = throwingView(s, { today: D(1), age: null, fold: null });
  assert.match(v.gates['offseason-velocity']!, /생년월일/);
  assert.equal(v.gates['in-season-reliever'], null);
  assert.match(throwingView(s, { today: D(1), age: 30, fold: null }).gates['youth-preseason']!, /9~18세/);
});

/* ---------------- 선발 순환 날짜 ---------------- */
t('starter 5/6/7-day dates anchored to the chosen last start', () => {
  for (const [variant, len] of [['5', 5], ['6', 6], ['7', 7]] as const) {
    for (const anchorDay of [1, 3]) {
      const s = start(emptyThrowingState(), 'in-season-starter', { variant, anchor: D(anchorDay), today: D(anchorDay + 1) });
      const v = throwingView(s, { today: D(anchorDay + 1), age: ADULT, fold: null }).active!;
      assert.equal(v.schedule.length, len);
      assert.deepEqual(
        v.schedule.map((x) => x.date),
        Array.from({ length: len }, (_, i) => D(anchorDay + 1 + i))
      );
      assert.equal(v.schedule.at(-1)!.key, 'start');
      assert.equal(v.today!.stepKey, 'recover');
      assert.equal(v.schedule[0].status, 'today');
      assert.equal(v.anchor, D(anchorDay));
    }
  }
});

t('starter recurring cycle, missed days are not fabricated, start completion re-anchors', () => {
  let s = start(emptyThrowingState(), 'in-season-starter', { variant: '5', anchor: D(1), today: D(1) });
  let v = throwingView(s, { today: D(1), age: ADULT, fold: null }).active!;
  assert.equal(v.today, null, 'anchor day itself is the last start');
  assert.match(v.note!, /지난 등판일/);
  /* 2~3일을 건너뛰고 4일(등판 후 3일째 = 제구 불펜) */
  v = throwingView(s, { today: D(4), age: ADULT, fold: null }).active!;
  assert.equal(v.today!.stepKey, 'bullpen-3');
  assert.deepEqual(
    v.schedule.map((x) => x.status),
    ['missed', 'missed', 'today', 'upcoming', 'upcoming']
  );
  assert.match(v.note!, /지나간/);
  err(openSession(s, { runId: s.run!.id, stepKey: 'recover', token: id(), today: D(4), now: NOW(4), age: ADULT, fold: null }), '일정');
  s = doToday(s, 4).state;
  v = throwingView(s, { today: D(4), age: ADULT, fold: null }).active!;
  assert.equal(v.schedule[2].status, 'done');
  assert.equal(v.doneToday!.stepKey, 'bullpen-3');
  /* 순환 — 다음 순환 첫 칸(7일 = 1 + 5 + 1) */
  v = throwingView(s, { today: D(7), age: ADULT, fold: null }).active!;
  assert.equal(v.today!.stepKey, 'recover');
  assert.equal(v.schedule[0].date, D(7));
  /* 등판(6일) 기록 — 원래 차례 그대로 */
  s = doToday(s, 6, { stepKey: 'start' }).state;
  assert.equal(s.run!.anchor, D(6));
  /* 실제 등판이 늦어졌으면 지난 등판일을 다시 정한다 */
  err(setAnchor(s, { runId: s.run!.id, anchor: D(9), today: D(8) }), '지난 등판일');
  s = save(ok(setAnchor(s, { runId: s.run!.id, anchor: D(8), today: D(8) })).state);
  assert.equal(throwingView(s, { today: D(9), age: ADULT, fold: null }).active!.today!.stepKey, 'recover');
  err(setAnchor(s, { runId: 'other-run-0001', anchor: D(8), today: D(8) }));
});

t('dated throwing phases do not open early', () => {
  for (const [programId, advancedPhase, waitingDay, readyDay] of [
    ['offseason-velocity', 1, 3, 29],
    ['weighted-ball-intro', 2, 16, 22],
  ] as const) {
    const s = start(emptyThrowingState(), programId, { confirmations: ['coach', 'equipment'] });
    const run = { ...s.run!, phase: advancedPhase };
    const state = { ...s, run };
    const now = throwingView(state, { today: D(waitingDay), age: ADULT, fold: null }).active!;
    assert.match(now.blocked!, /시작할 수 있습니다/);
    err(openSession(state, { runId: run.id, stepKey: now.today!.stepKey, token: id(), today: D(waitingDay), now: NOW(waitingDay), age: ADULT, fold: null }), /시작할 수 있습니다/);
    const later = throwingView(state, { today: D(readyDay), age: ADULT, fold: null }).active!;
    assert.equal(later.blocked, null);
  }
});

t('completion token is scoped to the original run and completed starts cannot reopen it', () => {
  const runId = id('run');
  const s = start(emptyThrowingState(), 'count-command-bullpen', { runId });
  const { state, token } = doToday(s, 1);
  err(completeSession(state, { runId: 'wrong-run-0000', token, today: D(1), now: NOW(1) }));
  const retry = ok(startPlan(state, { programId: 'count-command-bullpen', runId, variant: null, anchor: null, expectedRunId: null, confirmations: [], age: ADULT, today: D(1) }));
  assert.equal(retry.state.run, null);
});

/* ---------------- 불펜 — 하루 한 번 ---------------- */
t('reliever chooses a situation once per date, again next day, never finishes', () => {
  let s = start(emptyThrowingState(), 'in-season-reliever');
  const v = throwingView(s, { today: D(1), age: ADULT, fold: null }).active!;
  assert.equal(v.situations.length, 5);
  assert.equal(v.today, null);
  err(openSession(s, { runId: s.run!.id, stepKey: 'nope', token: id(), today: D(1), now: NOW(1), age: ADULT, fold: null }));
  s = doToday(s, 1, { stepKey: 'command' }).state;
  err(openSession(s, { runId: s.run!.id, stepKey: 'available', token: id(), today: D(1), now: NOW(1), age: ADULT, fold: null }), '오늘');
  assert.equal(throwingView(s, { today: D(1), age: ADULT, fold: null }).active!.doneToday!.stepKey, 'command');
  s = doToday(s, 2, { stepKey: 'recover' }).state;
  s = doToday(s, 3, { stepKey: 'game' }).state;
  assert.ok(s.run, 'still active');
  assert.deepEqual(
    s.history.map((e) => [e.on, e.stepKey]),
    [
      [D(1), 'command'],
      [D(2), 'recover'],
      [D(3), 'game'],
    ]
  );
});

/* ---------------- 카운트별 제구 — 세션 한 번 ---------------- */
t('count command: one session with four instructions finishes the run; can start again', () => {
  let s = start(emptyThrowingState(), 'count-command-bullpen');
  const v = throwingView(s, { today: D(1), age: ADULT, fold: null }).active!;
  assert.equal(v.today!.stepKey, 'session');
  assert.equal(v.today!.instructions.length, 4);
  const { state, entry } = doToday(s, 1);
  s = state;
  assert.equal(s.run, null);
  assert.equal(entry.stepKey, 'session');
  assert.equal(s.runs.at(-1)!.reason, 'finished');
  assert.equal(s.runs.at(-1)!.sessions, 1);
  s = start(s, 'count-command-bullpen', { today: D(2) });
  assert.ok(s.run);
  assert.equal(s.history.length, 1, 'earlier completion kept');
});

/* ---------------- 단계 — 직접 끝내야 다음 ---------------- */
t('phases: sessions recorded per date, explicit finish needs a session, last phase finishes', () => {
  for (const [programId, variant, conf, age] of [
    ['youth-preseason', '15-18', [], 16],
    ['youth-preseason', '13-14', [], 13],
    ['first-outing-ramp', null, [], ADULT],
    ['weighted-ball-intro', null, ['coach', 'equipment'], ADULT],
    ['offseason-velocity', null, ['coach', 'equipment'], ADULT],
  ] as const) {
    let s = start(emptyThrowingState(), programId, { variant, confirmations: [...conf], age });
    const total = throwingView(s, { today: D(1), age, fold: null }).active!.schedule.length;
    let day = 1;
    for (let phase = 0; phase < total; phase++) {
      err(advancePhase(s, { runId: s.run!.id, phase, today: D(day) }), '하나 이상');
      err(advancePhase(s, { runId: s.run!.id, phase: phase + 1, today: D(day) }), '바뀌었습니다');
      s = doToday(s, day, { age }).state;
      const v = throwingView(s, { today: D(day), age, fold: null }).active!;
      assert.equal(v.phase!.index, phase);
      assert.equal(v.phase!.sessions, 1);
      assert.equal(v.phase!.canFinish, true);
      assert.equal(v.schedule[phase].status, 'current', 'not claimed finished by a single workout');
      const nextPhase = v.schedule[phase + 1]?.range?.from;
      day += 2;
      if (nextPhase) day = Math.max(day, 1 + Math.round((Date.parse(nextPhase) - Date.parse(D(1))) / 86_400_000));
      s = save(ok(advancePhase(s, { runId: s.run?.id ?? 'x', phase, today: D(day) })).state);
    }
    assert.equal(s.run, null, `${programId} finished`);
    assert.equal(s.runs.at(-1)!.reason, 'finished');
    assert.equal(s.history.length, total);
  }
});

t('youth 15-18 keeps the mid-block rest phase and records it without throwing', () => {
  let s = start(emptyThrowingState(), 'youth-preseason', { variant: '15-18', age: 16 });
  const keys = throwingView(s, { today: D(1), age: 16, fold: null }).active!.schedule.map((x) => x.key);
  assert.deepEqual(keys, ['catch', 'flat', 'rest', 'mound']);
  s = doToday(s, 1, { age: 16 }).state;
  s = save(ok(advancePhase(s, { runId: s.run!.id, phase: 0, today: D(2) })).state);
  s = doToday(s, 3, { age: 16 }).state;
  s = save(ok(advancePhase(s, { runId: s.run!.id, phase: 1, today: D(3) })).state);
  const v = throwingView(s, { today: D(4), age: 16, fold: PAIN }).active!;
  assert.equal(v.today!.stepKey, 'rest');
  assert.equal(v.blocked, null, 'rest phase can be recorded on a pain day');
  const r = doToday(s, 4, { age: 16, fold: PAIN });
  assert.equal(r.entry.annotation, true);
});

t('estimated ranges: velocity week spans and youth band length from start date', () => {
  const s = start(emptyThrowingState(), 'offseason-velocity', { confirmations: ['coach', 'equipment'] });
  const v = throwingView(s, { today: D(1), age: ADULT, fold: null }).active!;
  assert.deepEqual(
    v.schedule.map((x) => [x.range?.from, x.range?.to]),
    [
      ['2026-12-01', '2026-12-28'],
      ['2026-12-29', '2027-02-08'],
      ['2027-02-09', '2027-03-08'],
      ['2027-03-09', '2027-03-22'],
    ]
  );
  assert.deepEqual(v.expected, { from: '2027-03-22', to: '2027-03-22' });
  const y = start(emptyThrowingState(), 'youth-preseason', { variant: '13-14', age: 13 });
  assert.deepEqual(throwingView(y, { today: D(1), age: 13, fold: null }).active!.expected, { from: '2026-12-28', to: '2027-01-11' });
  const f = start(emptyThrowingState(), 'first-outing-ramp');
  assert.equal(throwingView(f, { today: D(1), age: ADULT, fold: null }).active!.expected, null);
});

t('switching away and back retains daily completion and rest without phase credit', () => {
  for (const [pid, variant, age] of [
    ['weighted-ball-intro', null, ADULT],
    ['offseason-velocity', null, ADULT],
    ['youth-preseason', '9-10', 10],
    ['in-season-reliever', null, ADULT],
  ] as const) {
    const opts = { variant, age, confirmations: ['coach', 'equipment'] };
    const completed = doToday(start(emptyThrowingState(), pid, opts), 1, { age, stepKey: pid === 'in-season-reliever' ? 'command' : undefined });
    const s = start(start(completed.state, 'count-command-bullpen', { age }), pid, opts);
    const view = (day: number) => throwingView(s, { today: D(day), age, fold: null }).active!;
    const opening = (day: number) => openSession(s, { runId: s.run!.id, stepKey: completed.entry.stepKey, token: id(), today: D(day), now: NOW(day), age, fold: null });
    assert.equal(view(1).doneToday?.id, completed.entry.id);
    err(opening(1), '이미');
    if (pid === 'in-season-reliever') ok(opening(2));
    else {
      assert.equal(view(1).phase?.sessions, 0);
      assert.match(view(2).blocked!, /회복일/);
      err(opening(2), '회복일');
      ok(opening(3));
    }
  }
});

t('blocked current schedule and today never tell a pitcher to throw', () => {
  const pain = { today: D(2), age: ADULT, fold: PAIN };
  const single = throwingView(start(emptyThrowingState(), 'count-command-bullpen'), pain).active!;
  assert.deepEqual(single.today!.instructions, []);
  assert.ok(single.schedule.every((step) => !step.body.includes('던집니다')));
  const recovery = throwingView(start(emptyThrowingState(), 'in-season-starter', { variant: '5', anchor: D(1) }), pain).active!;
  assert.equal(recovery.schedule[0].body, recovery.today!.body);
  const reliever = throwingView(start(emptyThrowingState(), 'in-season-reliever'), pain).active!;
  assert.ok([...reliever.situations, ...reliever.schedule].every((step) => !step.body.includes('캐치볼')));
});

t('rest between arm sessions: weighted, velocity, youth 9-12', () => {
  for (const [programId, variant, conf, age] of [
    ['weighted-ball-intro', null, ['coach', 'equipment'], ADULT],
    ['offseason-velocity', null, ['coach', 'equipment'], ADULT],
    ['youth-preseason', '9-10', [], 10],
  ] as const) {
    let s = start(emptyThrowingState(), programId, { variant, confirmations: [...conf], age });
    s = doToday(s, 1, { age }).state;
    const v = throwingView(s, { today: D(2), age, fold: null }).active!;
    assert.match(v.blocked!, /회복일/);
    err(openSession(s, { runId: s.run!.id, stepKey: v.today!.stepKey, token: id(), today: D(2), now: NOW(2), age, fold: null }), '회복일');
    doToday(s, 3, { age });
  }
  let s = start(emptyThrowingState(), 'youth-preseason', { variant: '13-14', age: 13 });
  s = doToday(s, 1, { age: 13 }).state;
  doToday(s, 2, { age: 13 });
});

/* ---------------- 접는 날 ---------------- */
t('fold blocks arm steps without override; none steps record as annotation', () => {
  const s = start(emptyThrowingState(), 'in-season-starter', { variant: '5', anchor: D(1), today: D(2) });
  for (const fold of [PAIN, SPENT, { because: 'painUnknown', reason: '체크인 먼저' }] as ThrowingFold[]) {
    const v3 = throwingView(s, { today: D(3), age: ADULT, fold }).active!;
    assert.equal(v3.today!.stepKey, 'catch');
    assert.equal(v3.blocked, fold!.reason);
    err(openSession(s, { runId: s.run!.id, stepKey: 'catch', token: id(), today: D(3), now: NOW(3), age: ADULT, fold }), fold!.reason);
    const v2 = throwingView(s, { today: D(2), age: ADULT, fold }).active!;
    assert.equal(v2.blocked, null);
    assert.match(v2.note!, /기록만/);
    assert.equal(doToday(s, 2, { fold }).entry.annotation, true);
  }
  /* 불펜: 등판 · 회복만 열린다 */
  const r = start(emptyThrowingState(), 'in-season-reliever');
  const v = throwingView(r, { today: D(1), age: ADULT, fold: SPENT }).active!;
  assert.deepEqual(
    v.situations.map((x) => [x.key, x.blocked === null]),
    [
      ['game', true],
      ['available', false],
      ['recover', true],
      ['tomorrow', false],
      ['command', false],
    ]
  );
  assert.equal(doToday(r, 1, { stepKey: 'game', fold: SPENT }).entry.annotation, true);
  const c = start(emptyThrowingState(), 'count-command-bullpen');
  assert.equal(throwingView(c, { today: D(1), age: ADULT, fold: PAIN }).active!.blocked, PAIN!.reason);
});

t('age gate re-checked when opening a session', () => {
  const s = start(emptyThrowingState(), 'weighted-ball-intro', { confirmations: ['coach', 'equipment'] });
  assert.match(throwingView(s, { today: D(1), age: null, fold: null }).active!.blocked!, /생년월일/);
  err(openSession(s, { runId: s.run!.id, stepKey: 'intro', token: id(), today: D(1), now: NOW(1), age: null, fold: null }), '생년월일');
});

/* ---------------- 바꾸기 · 지난 기록 ---------------- */
t('replacing needs the current run id and keeps completed entries', () => {
  let s = start(emptyThrowingState(), 'in-season-reliever');
  const first = s.run!.id;
  s = doToday(s, 1, { stepKey: 'command' }).state;
  const r = err(
    startPlan(s, {
      runId: id('run'),
      programId: 'count-command-bullpen',
      variant: null,
      anchor: null,
      confirmations: [],
      expectedRunId: null,
      today: D(2),
      age: ADULT,
    })
  );
  assert.equal(r.code, 'replace');
  s = start(s, 'count-command-bullpen', { expectedRunId: first, today: D(2) });
  assert.equal(s.runs.at(-1)!.id, first);
  assert.equal(s.runs.at(-1)!.reason, 'replaced');
  assert.equal(s.runs.at(-1)!.sessions, 1);
  assert.equal(s.history[0].runId, first);
  const v = throwingView(s, { today: D(2), age: ADULT, fold: null });
  assert.equal(v.history[0].name, '불펜 투수 당일 루틴');
  assert.equal(v.runs[0].name, '불펜 투수 당일 루틴');
  /* 바꾼 뒤 옛 화면 — 옛 run 으로 시작 · 완료 · 끝내기 모두 막힌다 */
  err(openSession(s, { runId: first, stepKey: 'command', token: id(), today: D(2), now: NOW(2), age: ADULT, fold: null }), '변경되었습니다');
});

/* ---------------- 중복 · 늦은 화면 · 재시도 ---------------- */
t('idempotent start / open / complete on the same ids; stale and cross-day rejected', () => {
  const s0 = emptyThrowingState();
  const runId = id('run');
  const input = { runId, programId: 'in-season-reliever', variant: null, anchor: null, confirmations: [], expectedRunId: null, today: D(1), age: ADULT };
  const s1 = save(ok(startPlan(s0, input)).state);
  assert.equal(save(ok(startPlan(s1, input)).state).run!.id, runId, 'same start retried');
  err(startPlan(s1, { ...input, programId: 'count-command-bullpen' }));
  const token = id();
  const o = { runId, stepKey: 'command', token, today: D(1), now: NOW(1), age: ADULT, fold: null };
  const s2 = save(ok(openSession(s1, o)).state);
  assert.deepEqual(save(ok(openSession(s2, o)).state), s2, 'same open retried');
  /* 다른 기기에서 같은 칸을 열면 진행 중인 세션을 돌려준다, 다른 칸이면 막는다 */
  assert.equal(ok(openSession(s2, { ...o, token: id() })).open.token, token);
  err(openSession(s2, { ...o, token: id(), stepKey: 'available' }), '시작한 세션');
  /* 이어 하기 — 다시 읽어도 진행 중 */
  assert.equal(throwingView(s2, { today: D(1), age: ADULT, fold: null }).active!.open!.token, token);
  err(completeSession(s2, { runId, token: id(), today: D(1), now: NOW(1) }), '시작한 세션');
  const done = ok(completeSession(s2, { runId, token, today: D(1), now: NOW(1) }));
  const s3 = save(done.state);
  const again = ok(completeSession(s3, { runId, token, today: D(1), now: NOW(1) }));
  assert.equal(again.already, true);
  assert.deepEqual(save(again.state), s3, 'completion retried does not duplicate');
  assert.equal(s3.history.length, 1);
  /* 어제 열고 오늘 완료하려 하면 막는다 — 오늘 다시 연다 */
  const t2 = id();
  const s4 = save(ok(openSession(s3, { ...o, token: t2, today: D(2), now: NOW(2) })).state);
  err(completeSession(s4, { runId, token: t2, today: D(3), now: NOW(3) }), '어제');
  const v = throwingView(s4, { today: D(3), age: ADULT, fold: null }).active!;
  assert.equal(v.open, null, 'yesterday open session is not shown as active');
  assert.match(v.note!, /완료하지 않은/);
  assert.equal(s4.history.length, 1, 'no fabricated completion');
  ok(openSession(s4, { ...o, token: id(), today: D(3), now: NOW(3) }));
});

t('invalid tokens and unknown runs rejected', () => {
  const s = start(emptyThrowingState(), 'in-season-reliever');
  err(openSession(s, { runId: s.run!.id, stepKey: 'command', token: 'bad', today: D(1), now: NOW(1), age: ADULT, fold: null }));
  err(openSession(emptyThrowingState(), { runId: 'missing-run-0001', stepKey: 'command', token: id(), today: D(1), now: NOW(1), age: ADULT, fold: null }));
  err(completeSession(emptyThrowingState(), { runId: 'missing-run-0001', token: id(), today: D(1), now: NOW(1) }));
  err(advancePhase(s, { runId: s.run!.id, phase: 0, today: D(1) }), '단계');
});

t('history and run summaries are bounded; corrupt rows dropped on read', () => {
  let s = start(emptyThrowingState(), 'in-season-reliever');
  for (let i = 0; i < THROWING_HISTORY_KEEP + 15; i++) {
    const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const token = id();
    s = save(ok(openSession(s, { runId: s.run!.id, stepKey: 'command', token, today: day, now: `${day}T03:00:00.000Z`, age: ADULT, fold: null })).state);
    s = save(ok(completeSession(s, { runId: s.run!.id, token, today: day, now: `${day}T03:00:00.000Z` })).state);
  }
  assert.equal(s.history.length, THROWING_HISTORY_KEEP);
  const raw = JSON.parse(JSON.stringify(s));
  raw.history.push({ id: 'zz' }, null, { ...raw.history[0], on: 'bad' });
  raw.run.programId = 'nope';
  const back = readThrowingState(raw);
  assert.equal(back.history.length, THROWING_HISTORY_KEEP);
  assert.equal(back.run, null, 'unknown program run dropped');
});

/* ---------------- 일곱 모두 이어 하기(다시 읽어도 같은 상태) ---------------- */
t('all seven enroll, open, survive a reload and complete', () => {
  const setup: Record<string, Partial<Parameters<typeof startPlan>[1]>> = {
    'youth-preseason': { variant: '13-14', age: 13 },
    'offseason-velocity': { confirmations: ['coach', 'equipment'] },
    'weighted-ball-intro': { confirmations: ['coach', 'equipment'] },
    'in-season-starter': { variant: '6', anchor: D(1), today: D(3) },
    'in-season-reliever': {},
    'count-command-bullpen': {},
    'first-outing-ramp': {},
  };
  for (const p of THROWING_PROGRAMS) {
    const o = setup[p.id];
    const age = o.age ?? ADULT;
    const s = start(emptyThrowingState(), p.id, o);
    const day = Number((o.today ?? D(1)).slice(-2));
    const v = throwingView(s, { today: D(day), age, fold: null }).active!;
    assert.equal(v.programId, p.id);
    const stepKey = v.today?.stepKey ?? v.situations[0].key;
    const token = id();
    const opened = save(ok(openSession(s, { runId: s.run!.id, stepKey, token, today: D(day), now: NOW(day), age, fold: null })).state);
    const reopened = throwingView(save(opened), { today: D(day), age, fold: null }).active!;
    assert.equal(reopened.open!.token, token, `${p.id} resume`);
    assert.ok(reopened.open!.title.length > 0);
    const done = save(ok(completeSession(opened, { runId: s.run!.id, token, today: D(day), now: NOW(day) })).state);
    assert.equal(done.history.at(-1)!.on, D(day));
    assert.equal(done.history.at(-1)!.programId, p.id);
  }
});

/* ---------------- MechanicsProgram.progress 안의 칸 — 수준 · 처방과 따로 지킨다 ---------------- */
t('progress namespace round-trips and survives level start / reset shapes', () => {
  const plan = doToday(start(emptyThrowingState(), 'in-season-reliever'), 1, { stepKey: 'command' }).state;
  const base = { ...freshState('beginner'), index: 4, throwing: plan };
  const back = readProgramState(JSON.parse(JSON.stringify(programStateJson(base))));
  assert.deepEqual(back.throwing, plan);
  assert.equal(back.level, 'beginner');
  assert.equal(back.index, 4);
  /* 칸이 없던 옛 줄 · 모양이 아닌 칸 */
  assert.equal(readProgramState(programStateJson(freshState('intro'))).throwing, undefined);
  assert.equal(readProgramState({ ...programStateJson(freshState('intro')), throwing: { v: 9 } }).throwing, undefined);
  assert.equal('throwing' in programStateJson(freshState('intro')), false);
  /* 수준 시작 · 처방 시작이 이어 붙이는 칸 */
  const kept = keepAcrossLevel(back);
  assert.deepEqual(kept.throwing, plan);
  assert.deepEqual(readProgramState(programStateJson({ ...freshState('advanced'), ...kept })).throwing, plan);
  assert.equal(readProgramState(programStateJson({ ...freshState('advanced'), ...kept })).level, 'advanced');
  assert.deepEqual(keepAcrossLevel(null), { focusHistory: [], films: [], practice: [], finishedRuns: [], throwLog: null, focus: null });
});

console.log(`throwing-plan selftest: ${n} groups passed`);
