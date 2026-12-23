/**
 * 비시즌 구속 훈련 16주 일정 시험의 공용 바탕 — 메모리 DB · 사람 잠금 흉내 · 고정한 날짜로 app/actions/mechanics.ts 를 실제로 부른다.
 * 운영 DB · 계정 접근 없음. 쓰는 곳: throwing-velo-actions-test.mjs(서버) · throwing-velo-ui-test.mjs(화면).
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const test = {
  row: null,
  today: '2026-12-23',
  birthDate: new Date('1995-05-05T00:00:00Z'),
  hand: '좌투',
  blocked: null,
  logs: new Map(),
  upserts: 0,
};
globalThis.__veloActionsTest = test;
let lockTail = Promise.resolve();
const programTable = {
  findUnique: async () => (test.row ? structuredClone(test.row) : null),
  update: async ({ data }) => {
    if (!test.row) throw new Error('no row');
    if (data.progress) test.row.progress = structuredClone(data.progress);
  },
  upsert: async ({ create, update }) => {
    if (test.row) {
      if (update.progress) test.row.progress = structuredClone(update.progress);
    } else test.row = { id: 'program-1', userId: create.userId, focus: create.focus ?? null, sessionsDone: 0, progress: structuredClone(create.progress) };
  },
};
const key = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));
const pitchLog = {
  upsert: async ({ where, create, update }) => {
    test.upserts++;
    const was = test.logs.get(where.id);
    test.logs.set(where.id, was ? { ...was, ...update } : { ...create, date: key(create.date), createdAt: new Date(test.logs.size) });
    return null;
  },
  findFirst: async ({ where }) => {
    const r = test.logs.get(where.id);
    return r && r.userId === where.userId && r.date === key(where.date) ? { id: where.id, pitchCount: r.pitchCount, sessionType: r.sessionType } : null;
  },
  findMany: async ({ where }) =>
    [...test.logs.entries()]
      .filter(([, r]) => r.userId === where.userId && r.date === key(where.date))
      .map(([id, r]) => ({ id, sessionType: r.sessionType, pitchCount: r.pitchCount })),
};
test.prisma = {
  mechanicsProgram: programTable,
  user: { findUnique: async () => ({ birthDate: test.birthDate, throwingHand: test.hand, ownedEquipment: [] }) },
  pitchLog,
  $transaction: async (work) => {
    let release;
    const tx = {
      ...test.prisma,
      $executeRaw: async (sql, k) => {
        assert.match(sql.join('?'), /pg_advisory_xact_lock/);
        assert.equal(k, 'mechanics:test-user');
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
  ['/lib/prisma.ts', 'export const prisma = globalThis.__veloActionsTest.prisma;'],
  ['/lib/dal.ts', "export async function requireUser() { return { id: 'test-user' }; }"],
  ['/lib/clock.ts', "export const appNow = () => new Date(globalThis.__veloActionsTest.today + 'T03:00:00Z');"],
  [
    '/lib/library-cache.ts',
    `export async function visibleGuides() { return [{ id: 'g-1', title: '리버스 스로우', videoPath: 'library/g1.mp4', referenceVideoId: null, aspectRatio: 0.56 }]; }
     export const trainingGuides = visibleGuides;
     export async function visibleExercises() { return [{ id: 'e-hidden', title: '숨김', videoPath: null, referenceVideoId: null, aspectRatio: null }]; }`,
  ],
  [
    '/lib/mechanics/velocity-reviewed-media.ts',
    `export const VELOCITY_REVIEWED_MEDIA = { '리버스 스로우': { id: 'g-1', kind: 'drill' }, '밴드 풀 어파트': { id: 'e-hidden', kind: 'exercise' } };`,
  ],
  ['/lib/mechanics/focus-load.ts', "export async function loadFocusOffer() { return { error: 'test' }; }"],
  ['/lib/pitch-lab.ts', 'export const loadLabJob = async () => null; export const listOwnLabAnalyses = async () => [];'],
  [
    '/lib/mechanics/load.ts',
    `export async function loadCurrentMechanicsFold() { return globalThis.__veloActionsTest.blocked; }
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
const velo = () => readProgramState(test.row.progress).throwing.run.velo;
let seq = 0;
const id = (p = 'rid') => `${p}-${String(++seq).padStart(6, '0')}`;
const isErr = (r, m) => {
  assert.ok(r && 'error' in r, `expected error, got ${JSON.stringify(r)}`);
  if (m) assert.match(r.error, m);
  return r;
};
const isOk = (r) => {
  assert.ok(r && r.ok === true, `expected ok, got ${JSON.stringify(r)}`);
  return r;
};
const PAIN = { because: 'pain', reason: '오늘 어깨가 아파 던지기 드릴은 쉬어요.', canUnfold: true, joints: [], label: '', cause: '' };
const START = '2026-12-28';
const RUN = 'velo-run-0001';
const stepOf = async (input) => {
  const v = (await A.loadVelocityPlan('')).velo;
  return A.velocityStep({ runId: RUN, rid: id(), rev: v.rev, ...input });
};
const START_INPUT = {
  runId: RUN,
  schedule: 'velo-16w-1',
  role: 'starter',
  startOn: START,
  drills: ['step-back', 'drop-step'],
  confirmations: ['coach', 'equipment'],
  confirms: ['ready', 'rehab', 'drills'],
};

export { test, A, velo, id, isErr, isOk, PAIN, START, RUN, stepOf, START_INPUT };
