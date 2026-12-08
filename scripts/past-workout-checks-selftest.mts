/**
 * RECORDS-HOME-QUICK-ENTRY-STATS — past workout completion checks (lib/workout/past-checks.ts).
 * Pure date window / gate / grouping checks, then the write path against an isolated PGlite database (never the shared DB).
 * Run: npm run past-workout-checks:test
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PAST_CHECK_DAYS,
  PAST_CHECK_MAX,
  pastCheckDate,
  pastCheckGate,
  pastWorkoutOf,
  savePastChecks,
} from '@/lib/workout/past-checks';

let passed = 0;
const ok = (condition: unknown, message: string) => {
  assert.ok(condition, message);
  passed++;
};

/* ---------- pastCheckDate ---------- */
ok(PAST_CHECK_DAYS === 7 && PAST_CHECK_MAX === 30, 'constants 7 days / 30 ids');
const today = '2026-11-02';
ok(pastCheckDate('2026-11-01', today), 'yesterday allowed');
ok(pastCheckDate('2026-10-26', today), '7 days ago allowed');
ok(!pastCheckDate('2026-10-25', today), '8 days ago rejected');
ok(!pastCheckDate(today, today), 'today rejected');
ok(!pastCheckDate('2026-11-03', today), 'future rejected');
for (const bad of ['2026-02-30', '2026-13-01', '2026-1-01', 'invalid', '', null, undefined, 20261101, {}])
  ok(!pastCheckDate(bad, today), `malformed rejected: ${String(bad)}`);
ok(!pastCheckDate('2026-11-01', 'not-a-date'), 'invalid today rejects everything');
ok(pastCheckDate('2026-12-27', '2027-01-03'), 'year boundary: 7 days back allowed');
ok(!pastCheckDate('2026-12-26', '2027-01-03'), 'year boundary: 8 days back rejected');
ok(pastCheckDate('2028-02-29', '2028-03-01'), 'leap day yesterday allowed');
ok(pastCheckDate('2028-02-23', '2028-03-01'), 'leap year: 7 days back allowed');
ok(!pastCheckDate('2028-02-22', '2028-03-01'), 'leap year: 8 days back rejected');
ok(pastCheckDate('2026-10-31', '2026-11-01'), 'month boundary yesterday allowed');

/* ---------- pastCheckGate ---------- */
const g1 = pastCheckGate(null, '2026-11-01', today);
ok(g1?.code === 'auth' && g1.to === '/login' && g1.error, 'null user -> auth to /login');
const g2 = pastCheckGate({ trainingSetupAt: null }, '2026-11-01', today);
ok(g2?.code === 'locked' && g2.to === '/training/setup', 'no training setup -> locked to /training/setup');
const g3 = pastCheckGate({ trainingSetupAt: new Date() }, '2026-10-25', today);
ok(g3?.code === 'window' && g3.to === undefined && /7일/.test(g3.error), 'outside window -> window error');
ok(pastCheckGate({ trainingSetupAt: new Date() }, '2026-11-01', today) === null, 'eligible -> null');
for (const g of [g1, g2, g3]) ok(!/—/.test(g?.error ?? ''), 'gate message has no em dash');

/* ---------- pastWorkoutOf ---------- */
const w = pastWorkoutOf({
  date: '2026-10-30',
  active: false,
  record: [
    { id: 'a', title: '스쿼트', category: '하체', done: false, sets: [], method: 'exercise' },
    { id: 'arm', title: '밴드 외회전', category: '암케어', done: false, sets: [] },
    { id: 'drill', title: '드릴', category: '스로잉', done: false, sets: null, method: 'drill' },
    { id: 'b', title: '벤치', category: '상체', done: false, sets: [{ setNo: 1 }], method: 'exercise' },
    { id: 'c', title: '런지', category: '하체', done: true, sets: [], method: 'exercise' },
    { id: 'd', title: '로우', category: '상체', done: false, sets: null, method: 'exercise' },
    { id: 'a', title: '스쿼트', category: '하체', done: false, sets: [], method: 'exercise' },
  ],
  catalog: [
    { id: 'x', title: '플랭크', category: '코어', },
    { id: 'arm2', title: '손목 강화', category: '암케어' },
    { id: 'x', title: '플랭크', category: '코어' },
    { id: 'a', title: '스쿼트', category: '하체' },
  ],
});
ok(w.date === '2026-10-30' && w.active === false, 'date and active passed through');
ok(JSON.stringify(w.recorded.map((e) => e.id)) === '["b","c"]', 'recorded = set-backed and completed, record order');
ok(JSON.stringify(w.plan.map((e) => e.id)) === '["a","d"]', 'plan = not yet recorded, record order, deduped');
ok(JSON.stringify(w.catalog.map((e) => e.id)) === '["x","a"]', 'catalog filters armcare, dedupes, keeps input order');
ok(w.plan[0].title === '스쿼트' && !('category' in w.plan[0]), 'plan rows carry id and title only');
ok(w.catalog[0].category === '코어', 'catalog rows keep category');
ok(!w.allowed.has('arm') && !w.allowed.has('arm2') && !w.allowed.has('drill'), 'armcare and drills not allowed');
ok(['a', 'b', 'c', 'd', 'x'].every((id) => w.allowed.has(id)) && w.allowed.size === 5, 'allowed = recorded + plan + catalog');
const merged = pastWorkoutOf({
  date: '2026-10-30',
  active: true,
  record: [
    { id: 'p', title: '스쿼트', category: '하체', done: false, sets: [] },
    { id: 'p', title: '스쿼트', category: '하체', done: true, sets: [] },
  ],
  catalog: [],
});
ok(merged.recorded.length === 1 && merged.plan.length === 0, 'duplicate id with any recorded occurrence counts as recorded');

/* ---------- savePastChecks against PGlite ---------- */
const pg = await PGlite.create();
await pg.exec(
  execSync('npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
);
const socket = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
await socket.start();
const port = (socket as unknown as { server: { address(): { port: number } } }).server.address().port;
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`,
    max: 1,
  }),
});
try {
  const a = await db.user.create({ data: { email: 'a@test.local', nickname: 'A', password: 'test' } });
  const b = await db.user.create({ data: { email: 'b@test.local', nickname: 'B', password: 'test' } });
  const mk = (title: string) =>
    db.exerciseVideo.create({ data: { title, category: '하체', description: '', equipment: [], bodyParts: [] } });
  const [e1, e2, e3, e4, e5] = await Promise.all([mk('스쿼트'), mk('런지'), mk('데드리프트'), mk('벤치'), mk('로우')]);
  const allowed = new Set([e1.id, e2.id, e3.id, e4.id, e5.id]);
  const at = (d: string) => new Date(`${d}T00:00:00Z`);
  const snapshot = async () =>
    JSON.stringify({
      logs: await db.userExerciseLog.findMany({ orderBy: [{ userId: 'asc' }, { date: 'asc' }, { exerciseId: 'asc' }] }),
      sessions: await db.trainingSession.findMany({ orderBy: { id: 'asc' } }),
      sets: await db.userExerciseSet.findMany({ orderBy: { id: 'asc' } }),
      notes: await db.dailyTrainingNote.findMany({ orderBy: { id: 'asc' } }),
    });

  /* other user's row and other date that must stay untouched */
  await db.userExerciseLog.create({ data: { userId: b.id, exerciseId: e1.id, date: at('2026-10-30'), completed: false, setsDone: 2 } });
  await db.userExerciseLog.create({ data: { userId: a.id, exerciseId: e1.id, date: at('2026-10-31'), completed: false, repsDone: 4 } });

  /* 1) no-session past date: two completion-only logs, no session */
  const r1 = await savePastChecks(db, a.id, '2026-10-30', [e1.id, e2.id], allowed, today);
  ok('ok' in r1 && JSON.stringify(r1.added) === JSON.stringify([e1.id, e2.id]) && r1.already.length === 0, 'no-session date adds two');
  const logs1 = await db.userExerciseLog.findMany({ where: { userId: a.id, date: at('2026-10-30') } });
  ok(logs1.length === 2 && logs1.every((l) => l.completed && l.setsDone == null && l.repsDone == null && l.holdSecondsDone == null && l.weightKg == null), 'completion-only logs with null amounts');
  ok((await db.trainingSession.count()) === 0, 'no TrainingSession created');
  ok((await db.dailyTrainingNote.count()) === 0, 'no DailyTrainingNote created');
  const other = await db.userExerciseLog.findUniqueOrThrow({ where: { userId_exerciseId_date: { userId: b.id, exerciseId: e1.id, date: at('2026-10-30') } } });
  ok(!other.completed && other.setsDone === 2, "other user's row untouched");
  const otherDate = await db.userExerciseLog.findUniqueOrThrow({ where: { userId_exerciseId_date: { userId: a.id, exerciseId: e1.id, date: at('2026-10-31') } } });
  ok(!otherDate.completed && otherDate.repsDone === 4, 'other date row untouched');

  /* 2) duplicate request is idempotent */
  const r2 = await savePastChecks(db, a.id, '2026-10-30', [e1.id, e2.id], allowed, today);
  ok('ok' in r2 && r2.added.length === 0 && JSON.stringify(r2.already) === JSON.stringify([e1.id, e2.id]), 'duplicate request reports all already');
  ok((await db.userExerciseLog.count({ where: { userId: a.id, date: at('2026-10-30') } })) === 2, 'duplicate request wrote nothing new');

  /* 3) FINISHED session date with plan, activeSeconds, note and raw sets */
  const finishedDate = '2026-10-29';
  const plan = { exercises: [{ id: e3.id }, { id: e4.id }], themeKey: 'lower' };
  const session = await db.trainingSession.create({
    data: {
      userId: a.id,
      date: at(finishedDate),
      themeKey: 'lower',
      plan,
      warmupDoneIds: [],
      status: 'FINISHED',
      activeSeconds: 1800,
      endedAt: new Date('2026-10-29T10:00:00Z'),
    },
  });
  await db.dailyTrainingNote.create({ data: { userId: a.id, date: at(finishedDate), intensity: 6, memo: '좋았음' } });
  await db.userExerciseSet.create({ data: { sessionId: session.id, userId: a.id, date: at(finishedDate), exerciseId: e3.id, setNo: 1, weightKg: 60, reps: 5 } });
  await db.userExerciseLog.create({ data: { userId: a.id, exerciseId: e5.id, date: at(finishedDate), completed: false, setsDone: 3, weightKg: 40 } });
  const before3 = await db.trainingSession.findUniqueOrThrow({ where: { id: session.id } });
  const note3 = await db.dailyTrainingNote.findFirstOrThrow({ where: { userId: a.id } });
  const sets3 = JSON.stringify(await db.userExerciseSet.findMany({ orderBy: { id: 'asc' } }));
  const r3 = await savePastChecks(db, a.id, finishedDate, [e3.id, e4.id, e5.id], allowed, today);
  ok('ok' in r3 && JSON.stringify(r3.added) === JSON.stringify([e4.id, e5.id]) && JSON.stringify(r3.already) === JSON.stringify([e3.id]), 'finished date: set-backed already, others added, input order');
  ok((await db.userExerciseLog.count({ where: { userId: a.id, exerciseId: e3.id, date: at(finishedDate) } })) === 0, 'no log created for set-backed exercise');
  const after3 = await db.trainingSession.findUniqueOrThrow({ where: { id: session.id } });
  ok(JSON.stringify(after3) === JSON.stringify(before3), 'session plan/status/activeSeconds/endedAt/timestamps unchanged');
  ok(JSON.stringify(await db.dailyTrainingNote.findFirstOrThrow({ where: { userId: a.id } })) === JSON.stringify(note3), 'training note unchanged');
  ok(JSON.stringify(await db.userExerciseSet.findMany({ orderBy: { id: 'asc' } })) === sets3, 'raw sets unchanged');
  const upgraded = await db.userExerciseLog.findUniqueOrThrow({ where: { userId_exerciseId_date: { userId: a.id, exerciseId: e5.id, date: at(finishedDate) } } });
  ok(upgraded.completed && upgraded.setsDone === 3 && upgraded.weightKg === 40 && upgraded.repsDone == null, 'incomplete log becomes completed, amounts kept');
  const added4 = await db.userExerciseLog.findUniqueOrThrow({ where: { userId_exerciseId_date: { userId: a.id, exerciseId: e4.id, date: at(finishedDate) } } });
  ok(added4.completed && added4.setsDone == null && added4.weightKg == null, 'new id on finished date is completion-only');

  /* 4) already-completed id: no change */
  const snap4 = await snapshot();
  const r4 = await savePastChecks(db, a.id, finishedDate, [e4.id], allowed, today);
  ok('ok' in r4 && r4.added.length === 0 && r4.already[0] === e4.id, 'already-completed id reported already');
  ok((await snapshot()) === snap4, 'already-completed id changed nothing');

  /* 5) ACTIVE session date: refused, zero writes */
  const activeDate = '2026-10-28';
  await db.trainingSession.create({ data: { userId: a.id, date: at(activeDate), themeKey: 'upper', plan: {}, warmupDoneIds: [], status: 'ACTIVE' } });
  const snap5 = await snapshot();
  const r5 = await savePastChecks(db, a.id, activeDate, [e1.id], allowed, today);
  ok('code' in r5 && r5.code === 'active' && /진행 중/.test(r5.error), 'active session refused');
  ok((await snapshot()) === snap5, 'active refusal wrote nothing');

  /* 6) invalid batches: zero writes, no partial write */
  const snap6 = await snapshot();
  const invalids: [unknown, string][] = [
    [[e1.id, 'not-allowed'], 'one id outside allowed set'],
    [[], 'empty array'],
    ['abc', 'non-array'],
    [[e1.id, 7], 'non-string id'],
    [[e1.id, e1.id], 'duplicate ids'],
    [Array.from({ length: 31 }, (_, i) => `id-${i}`), '31 ids'],
    [null, 'null ids'],
  ];
  for (const [ids, label] of invalids) {
    const r = await savePastChecks(db, a.id, '2026-11-01', ids, allowed, today);
    const want = label === '31 ids' ? '한 번에 30개까지 저장할 수 있어요.' : label === 'one id outside allowed set' ? '고를 수 없게 된 운동을 뺐어요. 다시 저장해 주세요.' : '운동을 다시 골라 주세요.';
    ok('code' in r && r.code === 'invalid' && r.error === want, `invalid: ${label}`);
  }
  const rej = await savePastChecks(db, a.id, '2026-11-01', [e1.id, 'not-allowed'], allowed, today);
  ok('code' in rej && rej.code === 'invalid' && JSON.stringify(rej.rejected) === JSON.stringify(['not-allowed']), 'invalid: names the ids that are no longer selectable');
  const big = new Set(Array.from({ length: 31 }, (_, i) => `id-${i}`));
  const r6b = await savePastChecks(db, a.id, '2026-11-01', [...big], big, today);
  ok('code' in r6b && r6b.code === 'invalid' && r6b.error === '한 번에 30개까지 저장할 수 있어요.', 'invalid: 31 ids even when all allowed, with the limit message');
  ok((await snapshot()) === snap6, 'invalid batches wrote nothing');

  /* 7) window: today, day 8, future */
  for (const d of [today, '2026-10-25', '2026-11-05', '2026-02-30']) {
    const r = await savePastChecks(db, a.id, d, [e1.id], allowed, today);
    ok('code' in r && r.code === 'window', `window rejects ${d}`);
  }
  ok((await snapshot()) === snap6, 'window rejections wrote nothing');

  /* 8) retry wrapper */
  const retryErr = (code: string) => Object.assign(new Error(`transaction failed ${code}`), { code });
  const flaky = (failures: number, err: () => Error) => {
    let calls = 0;
    const proxy = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === '$transaction')
          return (...args: unknown[]) => {
            calls++;
            if (calls <= failures) return Promise.reject(err());
            return (target.$transaction as (...a: unknown[]) => unknown).apply(target, args);
          };
        return Reflect.get(target, prop, receiver);
      },
    });
    return { proxy: proxy as PrismaClient, calls: () => calls };
  };
  const once = flaky(1, () => retryErr('P2034'));
  const r8 = await savePastChecks(once.proxy, a.id, '2026-11-01', [e1.id], allowed, today);
  ok('ok' in r8 && r8.added[0] === e1.id && once.calls() === 2, 'P2034 once: retried and saved');
  const unique = flaky(1, () => retryErr('P2002'));
  const r8u = await savePastChecks(unique.proxy, a.id, '2026-11-01', [e2.id], allowed, today);
  ok('ok' in r8u && r8u.added[0] === e2.id && unique.calls() === 2, 'P2002 once: retried and saved');
  const pgSerial = flaky(2, () => Object.assign(new Error('could not serialize access due to read/write dependencies'), { code: '40001' }));
  const r8p = await savePastChecks(pgSerial.proxy, a.id, '2026-11-01', [e3.id], allowed, today);
  ok('ok' in r8p && r8p.added[0] === e3.id && pgSerial.calls() === 3, 'driver 40001 twice: third attempt saves');
  const snap8 = await snapshot();
  const always = flaky(Infinity, () => retryErr('P2034'));
  const r8a = await savePastChecks(always.proxy, a.id, '2026-11-01', [e4.id], allowed, today);
  ok('code' in r8a && r8a.code === 'conflict' && r8a.error === '저장하지 못했어요. 다시 시도해 주세요.' && always.calls() === 3, 'always P2034: conflict after 3 attempts');
  ok((await snapshot()) === snap8, 'conflict wrote nothing');
  const fatal = flaky(Infinity, () => retryErr('P1001'));
  await assert.rejects(() => savePastChecks(fatal.proxy, a.id, '2026-11-01', [e4.id], allowed, today), /P1001/);
  passed++;
  ok(fatal.calls() === 1, 'non-retryable error rethrown without retry');
  ok((await snapshot()) === snap8, 'non-retryable error wrote nothing');

  console.log(`past-workout-checks: ${passed}개 통과 (격리 Prisma/PGlite 포함)`);
} finally {
  await db.$disconnect();
  await socket.stop();
  await pg.close();
}
