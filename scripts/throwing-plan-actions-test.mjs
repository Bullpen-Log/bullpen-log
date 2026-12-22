/**
 * 스로잉 프로그램 서버 동작(app/actions/mechanics.ts — THROWING-CATALOG-R2)을 메모리 DB 에서 실제로 부른다. 운영 DB · 계정 접근 없음.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-plan-actions-test.mjs
 * 같은 잠금 · 서버 날짜 · 프로필 나이 · 접기 판정, 수준 · 처방 진행 보존, 투구 기록을 쓰지 않음, 재시도 · 동시 요청.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const test = {
  row: null,
  today: '2026-12-22',
  birthDate: new Date('1995-05-05T00:00:00Z'),
  blocked: null,
  pitchWrites: 0,
  upserts: 0,
};
globalThis.__throwingActionsTest = test;
let lockTail = Promise.resolve();
const programTable = {
  findUnique: async () => (test.row ? structuredClone(test.row) : null),
  update: async ({ data }) => {
    if (!test.row) throw new Error('no row');
    if (data.progress) test.row.progress = structuredClone(data.progress);
    if ('focus' in data) test.row.focus = data.focus;
  },
  upsert: async ({ create, update }) => {
    test.upserts++;
    if (test.row) {
      if (update.progress) test.row.progress = structuredClone(update.progress);
      if ('focus' in update) test.row.focus = update.focus;
    } else test.row = { id: 'program-1', userId: create.userId, focus: create.focus ?? null, sessionsDone: 0, progress: structuredClone(create.progress) };
  },
};
test.prisma = {
  mechanicsProgram: programTable,
  user: { findUnique: async () => ({ birthDate: test.birthDate, ownedEquipment: [] }) },
  pitchLog: new Proxy({}, { get: () => async () => { test.pitchWrites++; return null; } }),
  $transaction: async (work) => {
    let release;
    const tx = {
      ...test.prisma,
      $executeRaw: async (sql, key) => {
        assert.match(sql.join('?'), /pg_advisory_xact_lock/);
        assert.equal(key, 'mechanics:test-user');
        const previous = lockTail;
        lockTail = new Promise((resolve) => (release = resolve));
        await previous;
        return 1;
      },
    };
    try {
      return await work(tx);
    } finally {
      release?.();
    }
  },
};
const mocks = new Map([
  ['/lib/prisma.ts', 'export const prisma = globalThis.__throwingActionsTest.prisma;'],
  ['/lib/dal.ts', "export async function requireUser() { return { id: 'test-user' }; }"],
  ['/lib/clock.ts', "export const appNow = () => new Date(globalThis.__throwingActionsTest.today + 'T03:00:00Z');"],
  ['/lib/library-cache.ts', 'export async function visibleGuides() { return []; } export const trainingGuides = visibleGuides;'],
  ['/lib/mechanics/focus-load.ts', "export async function loadFocusOffer() { return { error: 'test' }; }"],
  ['/lib/pitch-lab.ts', 'export const loadLabJob = async () => null; export const listOwnLabAnalyses = async () => [];'],
  [
    '/lib/mechanics/load.ts',
    `export async function loadCurrentMechanicsFold() { return globalThis.__throwingActionsTest.blocked; }
     export async function loadMechanicsEquipment() { return new Set(); }
     export async function loadMechanicsProgram() { return { program: null, session: [], doneToday: [], painFold: null, throwNote: null }; }
     export async function loadDrillThrowNote() { return null; }`,
  ],
]);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export {};', shortCircuit: true };
    if (specifier === 'next/cache') return { url: 'data:text/javascript,export const revalidatePath = () => {};', shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    for (const [suffix, source] of mocks) if (url.endsWith(suffix)) return { format: 'module', source, shortCircuit: true };
    return nextLoad(url, context);
  },
});

const { freshState, programStateJson, readProgramState } = await import('../lib/mechanics/program.ts');
const A = await import('../app/actions/mechanics.ts');
const state = () => readProgramState(test.row.progress);
let seq = 0;
const id = (p = 'tok') => `${p}-${String(++seq).padStart(6, '0')}`;
const isErr = (r, m) => {
  assert.ok(r && 'error' in r, `expected error, got ${JSON.stringify(r)}`);
  if (m) assert.match(r.error, m);
  return r;
};
const isOk = (r) => {
  assert.ok(r && r.ok === true, `expected ok, got ${JSON.stringify(r)}`);
  return r;
};
const reset = (row = null) => {
  test.row = row;
  test.today = '2026-12-22';
  test.birthDate = new Date('1995-05-05T00:00:00Z');
  test.blocked = null;
  test.pitchWrites = 0;
};

/* 1. 프로그램 줄이 없는 사람 — 읽기 · 시작이 줄을 만든다(수준은 안 고른 채) */
reset();
let v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active, null);
assert.equal(v.today, '2026-12-22', 'server date');
assert.equal(v.age, 31);
assert.equal(test.row, null, 'load does not write');
const run1 = id('run');
isOk(await A.startThrowingPlan({ runId: run1, programId: 'in-season-reliever', today: '2030-01-01' }));
assert.equal(state().level, null, 'mechanics level untouched');
assert.equal(state().throwing.run.startedOn, '2026-12-22', 'client date ignored');
v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active.programId, 'in-season-reliever');

/* 2. 세션 시작 → 다시 읽어도 진행 중 → 완료(재시도 · 동시) */
const tok = id();
const opened = isOk(await A.startThrowingSession({ runId: run1, stepKey: 'command', token: tok }));
assert.equal(opened.token, tok);
v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active.open.token, tok, 'resume after reload');
const [c1, c2] = await Promise.all([A.completeThrowingSession({ runId: run1, token: tok }), A.completeThrowingSession({ runId: run1, token: tok })]);
isOk(c1);
isOk(c2);
assert.equal(state().throwing.history.length, 1, 'concurrent completes record once');
assert.equal(state().throwing.history[0].on, '2026-12-22');
isErr(await A.startThrowingSession({ runId: run1, stepKey: 'available', token: id() }), /오늘 기록은 이미/);
test.today = '2026-12-23';
isOk(await A.startThrowingSession({ runId: run1, stepKey: 'recover', token: id() }));

/* 3. 잘못된 입력 */
for (const bad of [null, 'x', { runId: 3 }, { runId: run1, stepKey: ['a'], token: id() }]) isErr(await A.startThrowingSession(bad));
isErr(await A.startThrowingPlan({ runId: id('run'), programId: 'nope', expectedRunId: run1 }), /알 수 없는/);
isErr(await A.completeThrowingSession({ runId: run1, token: 'short' }));
isErr(await A.advanceThrowingPhase({ runId: run1, phase: 'x' }));
isErr(await A.setThrowingAnchor({ runId: run1, anchor: '2026-12-01' }), /등판일을 쓰지/);

/* 4. 바꾸기 — 확인 없이 막고, 확인하면 지난 기록은 남는다 */
const conflict = isErr(await A.startThrowingPlan({ runId: id('run'), programId: 'count-command-bullpen' }), /바꿀지 확인/);
assert.equal(conflict.code, 'replace');
const run2 = id('run');
isOk(await A.startThrowingPlan({ runId: run2, programId: 'count-command-bullpen', expectedRunId: run1 }));
assert.equal(state().throwing.runs.at(-1).reason, 'replaced');
assert.equal(state().throwing.history.length, 1);

/* 5. 원래 수준 · 처방 진행과 따로 — 수준 시작 · 처음부터에도 그대로 */
reset({
  id: 'program-1',
  userId: 'test-user',
  focus: null,
  sessionsDone: 5,
  progress: programStateJson({ ...freshState('beginner'), index: 5, films: [{ session: 3, on: '2026-12-01', verdict: 'better', level: 'beginner', comparable: true, transferred: true, response: 'clear' }] }),
});
const run3 = id('run');
isOk(await A.startThrowingPlan({ runId: run3, programId: 'in-season-starter', variant: '6', anchor: '2026-12-20' }));
assert.equal(state().level, 'beginner');
assert.equal(state().index, 5);
assert.equal(state().films.length, 1);
v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active.today.stepKey, 'catch', 'two days after the chosen start');
isOk(await A.startMechanicsProgram('intermediate'));
assert.equal(state().level, 'intermediate');
assert.equal(state().throwing.run.id, run3, 'level change keeps throwing run');
isOk(await A.resetMechanicsProgram());
assert.equal(state().level, null);
assert.equal(state().throwing.run.id, run3, 'reset keeps throwing run');
isErr(await A.startThrowingPlan({ runId: id('run'), programId: 'in-season-starter', variant: '6', anchor: '2026-12-23', expectedRunId: run3 }), /지난 등판일/);
isOk(await A.setThrowingAnchor({ runId: run3, anchor: '2026-12-21' }));
assert.equal(isOk(await A.loadThrowingPlan('')).active.today.stepKey, 'recover');

/* 6. 접는 날 — 팔을 쓰는 칸은 막고(되돌리기 없음), 회복 · 등판은 기록만 */
test.blocked = { because: 'pain', reason: '오늘 어깨가 아파 던지기 드릴은 쉬어요.', canUnfold: true, joints: [], label: '', cause: '' };
const t6 = id();
const rec = isOk(await A.startThrowingSession({ runId: run3, stepKey: 'recover', token: t6 }));
assert.equal(rec.token, t6);
isOk(await A.completeThrowingSession({ runId: run3, token: t6 }));
assert.equal(state().throwing.history.at(-1).annotation, true);
test.today = '2026-12-23';
v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active.today.stepKey, 'catch');
assert.equal(v.active.blocked, test.blocked.reason);
isErr(await A.startThrowingSession({ runId: run3, stepKey: 'catch', token: id(), anyway: true }), /어깨/);
test.blocked = null;
isOk(await A.startThrowingSession({ runId: run3, stepKey: 'catch', token: id() }));

/* 7. 나이는 프로필에서 — 생년월일이 없으면 가중구 · 구속은 시작하지 않는다 */
reset();
test.birthDate = null;
const r7 = isErr(await A.startThrowingPlan({ runId: id('run'), programId: 'weighted-ball-intro', confirmations: ['coach', 'equipment'], age: 30 }), /생년월일/);
assert.equal(r7.code, 'gate');
test.birthDate = new Date('2010-01-01T00:00:00Z');
isErr(await A.startThrowingPlan({ runId: id('run'), programId: 'offseason-velocity', confirmations: ['coach', 'equipment'] }), /18세/);
isErr(await A.startThrowingPlan({ runId: id('run'), programId: 'youth-preseason', variant: '9-10' }), /만 16세/);
const run7 = id('run');
isOk(await A.startThrowingPlan({ runId: run7, programId: 'youth-preseason', variant: '15-18' }));
const t7 = id();
isOk(await A.startThrowingSession({ runId: run7, stepKey: 'catch', token: t7 }));
isErr(await A.advanceThrowingPhase({ runId: run7, phase: 0 }), /먼저 완료/);
isOk(await A.completeThrowingSession({ runId: run7, token: t7 }));
isOk(await A.advanceThrowingPhase({ runId: run7, phase: 0 }));
isErr(await A.advanceThrowingPhase({ runId: run7, phase: 0 }), /단계가 바뀌었습니다/);
assert.equal(state().throwing.run.phase, 1);

assert.equal(test.pitchWrites, 0, 'never writes PitchLog');
console.log('throwing-plan actions test passed: server date, profile age, fold, lock, retries, mechanics state preserved (no production DB)');
