/**
 * 스로잉 프로그램 단계 안내 서버 동작(app/actions/mechanics.ts — THROWING-R6)을 메모리 DB 에서 실제로 부른다. 운영 DB · 계정 접근 없음.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-guide-actions-test.mjs
 * guided 세션 열기 · 다음 칸(같은 잠금 · 동시 요청 한 번만) · 건너뛰기 · 이른 완료 · 접는 날 · 나이 · 예전 앱 세션 · 투구 기록 쓰지 않음.
 * 마운트 · 잠금 흉내는 scripts/throwing-plan-actions-test.mjs 와 같다.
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

const { readProgramState } = await import('../lib/mechanics/program.ts');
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
const PAIN = { because: 'pain', reason: '오늘 어깨가 아파 던지기 드릴은 쉬어요.', canUnfold: true, joints: [], label: '', cause: '' };

/* 1. guided 로 연 세션은 첫 칸부터 — 다시 읽어도 그 칸(이어 하기) */
reset();
const run1 = id('run');
isOk(await A.startThrowingPlan({ runId: run1, programId: 'in-season-reliever' }));
const tok = id();
isOk(await A.startThrowingSession({ runId: run1, stepKey: 'available', token: tok, guided: true }));
let v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active.open.guide.cursor, 0);
assert.deepEqual(v.active.open.guide.cues.map((c) => c.key), ['prep', 'available', 'check']);

/* 2. 이른 완료 · 건너뛰기 · 잘못된 입력은 막는다 */
assert.equal(isErr(await A.completeThrowingSession({ runId: run1, token: tok })).code, 'order');
assert.equal(isErr(await A.advanceThrowingStep({ runId: run1, token: tok, to: 2 })).code, 'stale');
for (const bad of [null, 'x', { runId: run1, token: tok }, { runId: run1, token: tok, to: '1' }, { runId: 3, token: tok, to: 1 }])
  isErr(await A.advanceThrowingStep(bad));

/* 3. 다음 — 같은 칸을 동시에 두 번 보내도 한 칸만 */
const [a1, a2] = await Promise.all([
  A.advanceThrowingStep({ runId: run1, token: tok, to: 1 }),
  A.advanceThrowingStep({ runId: run1, token: tok, to: 1 }),
]);
isOk(a1);
isOk(a2);
assert.equal(state().throwing.run.open.cursor, 1, 'concurrent next advances once');
v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active.open.guide.current.key, 'available', 'resume at the same cue after reload');

/* 4. 접는 날이 되면 던지는 칸으로는 못 가지만, 던진 칸을 떠나 확인 칸 · 완료는 된다 */
test.blocked = PAIN;
isOk(await A.advanceThrowingStep({ runId: run1, token: tok, to: 2 }));
isOk(await A.completeThrowingSession({ runId: run1, token: tok, cursor: 2 }));
isOk(await A.completeThrowingSession({ runId: run1, token: tok, cursor: 2 }));
assert.equal(state().throwing.history.length, 1, 'final completion once');
v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.active.next.kind, 'situation');
assert.equal(v.active.next.date, '2026-12-23');

/* 5. 다음 날 — 접는 날에는 첫 던지는 칸으로 못 넘어간다 */
test.today = '2026-12-23';
test.blocked = null;
const tok2 = id();
isOk(await A.startThrowingSession({ runId: run1, stepKey: 'tomorrow', token: tok2, guided: true }));
test.blocked = PAIN;
assert.equal(isErr(await A.advanceThrowingStep({ runId: run1, token: tok2, to: 1 }), /어깨/).code, 'fold');
assert.equal(state().throwing.run.open.cursor, 0);
v = isOk(await A.loadThrowingPlan(''));
assert.match(v.active.open.guide.blocked, /어깨/);

/* 6. 지난날 연 세션은 넘기지 못한다 */
test.blocked = null;
test.today = '2026-12-24';
assert.equal(isErr(await A.advanceThrowingStep({ runId: run1, token: tok2, to: 1 }), /어제/).code, 'stale');

/* 7. 나이는 넘길 때마다 다시 — 프로필 생년월일이 바뀌면 막는다 */
reset();
const run2 = id('run');
isOk(await A.startThrowingPlan({ runId: run2, programId: 'weighted-ball-intro', confirmations: ['coach', 'equipment'] }));
const tok3 = id();
isOk(await A.startThrowingSession({ runId: run2, stepKey: 'intro', token: tok3, guided: true }));
test.birthDate = new Date('2012-01-01T00:00:00Z');
assert.equal(isErr(await A.advanceThrowingStep({ runId: run2, token: tok3, to: 1 }), /18세/).code, 'gate');

/* 8. 예전 앱(안내 없이 연 세션)은 예전처럼 바로 완료 */
reset();
const run3 = id('run');
isOk(await A.startThrowingPlan({ runId: run3, programId: 'count-command-bullpen' }));
const tok4 = id();
isOk(await A.startThrowingSession({ runId: run3, stepKey: 'session', token: tok4 }));
assert.equal(state().throwing.run.open.guided, undefined);
assert.equal(isErr(await A.advanceThrowingStep({ runId: run3, token: tok4, to: 1 })).code, 'stale');
isOk(await A.completeThrowingSession({ runId: run3, token: tok4 }));
assert.equal(state().throwing.run, null, 'single session finished');
v = isOk(await A.loadThrowingPlan(''));
assert.equal(v.runs[0].reason, 'finished');

assert.equal(test.pitchWrites, 0, 'never writes PitchLog');
console.log('throwing-guide actions test passed: guided open, ordered next, retries, premature completion, fold, age, legacy sessions (no production DB)');
