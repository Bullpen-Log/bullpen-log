// 독립 PGlite에서 실제 코치 대화와 카드 승인 경로를 확인한다. 사용자 DB·외부 통신은 사용하지 않는다.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { register } from 'node:module';
import { AsyncLocalStorage } from 'node:async_hooks';
import { PGlite } from '@electric-sql/pglite';
/* 요청 언어(x-bp-lang)를 흉내 내려면 next 내부가 처음 불리기 전에 있어야 한다 */
(globalThis as Record<string, unknown>).AsyncLocalStorage ??= AsyncLocalStorage;

const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
for (const k of Object.keys(process.env))
  if (/SUPABASE|ANTHROPIC/.test(k)) delete process.env[k];

const schema = execSync(
  './node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script',
  { encoding: 'utf8', env: { ...process.env }, stdio: ['ignore', 'pipe', 'ignore'] }
);
assert.ok(
  schema.includes('CREATE TABLE') && schema.includes('"ExerciseVideo"'),
  'Prisma schema did not produce test DDL'
);
const pg = await PGlite.create();
await pg.exec(schema);
const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
await server.start();
const port = (
  server as unknown as { server: { address(): { port: number } } }
).server.address().port;
const dbUrl = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
for (const u of [dbUrl, process.env.DATABASE_URL])
  if (new URL(u).hostname !== '127.0.0.1')
    throw new Error(`refusing to run: ${new URL(u).hostname} is not local`);
const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
/* 연결 하나 — 울타리 tx 가 쥔 채 공유 Prisma 를 부르면 연결을 못 얻어 멈춘다(운영의 연결 8개가 모두 울타리에 있을 때와 같은 꼴) */
const raw = new PrismaClient({
  adapter: new PrismaPg({ connectionString: dbUrl, max: 1 }),
});
(globalThis as Record<string, unknown>).prisma = raw;
let now = Date.parse('2026-12-13T04:00:00Z');
(globalThis as Record<string, unknown>).__bpNow = () => now;
register('./coach-first-reply-loader.mjs', import.meta.url);
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const { COACH_AI_CONSENT_V } = await import('@/lib/coach/ai-consent');
const { postWorkoutOffer } = await import('@/lib/coach/workout-offer-store');
const { applyCoachCard } = await import('@/app/actions/coach-chat');
const { UNREAD_NUDGE } = await import('@/lib/coach/unread');
const { readCards } = await import('@/lib/coach/card');
const { readDailyPlan } = await import('@/lib/report/daily-plan');
const date = new Date('2026-12-13'),
  stamp = new Date(now);
const yesterday = new Date('2026-12-12');
const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00',
  row = 'f9a30be4-1c48-492f-9467-e9731c38ab0f';
const plan = {
  version: 1,
  sourceKind: 'weight',
  goal: '근력 향상',
  theme: { key: 'upper', label: '상체', reason: '테스트' },
  requestedMinutes: 90,
  minutes: 90,
  estimatedMinutes: 32,
  notes: [],
  picks: [bench, row].map((exerciseId) => ({ exerciseId, slot: 'main' })),
};
async function seed(id: string) {
  const user = await raw.user.create({
    data: {
      id,
      email: id + '@test.invalid',
      password: 'x',
      nickname: id,
      role: 'USER',
      birthDate: new Date('2000-01-01'),
      trainingLevel: '중급',
    },
  });
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = user;
  const userId = user.id;
  await raw.entitlement.create({
    data: {
      userId,
      product: 'coach',
      source: 'test',
      startsAt: new Date('2020-01-01'),
    },
  });
  await raw.analysisConsent.createMany({
    data: [
      {
        userId,
        purpose: 'coachAi',
        version: COACH_AI_CONSENT_V + '/ko',
        source: 'test',
      },
      { userId, purpose: 'health', version: HEALTH_CONSENT.version, source: 'test' },
    ],
  });
  await raw.coachProfile.create({
    data: {
      userId,
      status: 'active',
      answers: {},
      nudges: true,
      notify: { v: 1, on: true, tz: 'Asia/Seoul', locale: 'ko' },
    },
  });
  await raw.dailyCheckin.create({
    data: {
      userId,
      date,
      shoulder: '정상',
      elbow: '정상',
      sleep: '보통',
      condition: 8,
      preferredParts: [],
    },
  });
  await raw.dailyTrainingSetup.create({
    data: { userId, date, availableEquipment: ['덤벨'], plan, generatedAt: stamp },
  });
  await raw.pitchLog.create({
    data: {
      userId,
      date: yesterday,
      sessionType: '경기',
      pitchCount: 90,
      intensity: 9,
      effortPct: 90,
    },
  });
  return user;
}
const messages = (userId: string) => raw.coachMessage.findMany({ where: { userId } });
const current = async (userId: string) =>
  readDailyPlan(
    (await raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId } })).plan
  );
try {
  for (const id of [bench, row])
    await raw.exerciseVideo.create({
      data: {
        id,
        title: id === bench ? '덤벨 벤치 프레스' : '바벨 로우',
        category: '상체 스트렝스',
        bodyParts: [id === bench ? '가슴' : '등'],
        equipment: ['덤벨'],
        movementPattern: id === bench ? '밀기' : '당기기',
        intensity: '높음',
        description: 'fixture',
        sets: 4,
        reps: 6,
        restSeconds: 90,
      },
    });
  const u = await seed('accept');
  await postWorkoutOffer(u, stamp);
  await postWorkoutOffer(u, stamp);
  const msgs = await messages(u.id);
  assert.equal(msgs.length, 1);
  assert.deepEqual(msgs[0].adjusts, UNREAD_NUDGE);
  assert.equal(await raw.notification.count(), 0);
  assert.deepEqual(await current(u.id), plan);
  const card = readCards(msgs[0].act)![0];
  const ok = await applyCoachCard(msgs[0].id, card.id);
  assert.deepEqual(ok, { ok: true });
  const after = await current(u.id);
  assert.equal(after?.volume?.exerciseId, bench);
  assert.equal(after?.volume?.setDelta, -1);
  assert.deepEqual(after?.picks, plan.picks);
  assert.equal(after?.minutes, 90);
  assert.deepEqual(await applyCoachCard(msgs[0].id, card.id), { ok: true });
  assert.deepEqual(await current(u.id), after);
  for (const id of ['off', 'noGrant', 'free', 'noLoad', 'custom', 'quiet']) {
    const user = await seed(id);
    if (id === 'off')
      await raw.coachProfile.update({ where: { userId: id }, data: { nudges: false } });
    if (id === 'noGrant')
      await raw.analysisConsent.updateMany({
        where: { userId: id, purpose: 'health' },
        data: { revokedAt: new Date() },
      });
    if (id === 'free') await raw.entitlement.deleteMany({ where: { userId: id } });
    if (id === 'noLoad') await raw.pitchLog.deleteMany({ where: { userId: id } });
    if (id === 'custom')
      await raw.dailyTrainingSetup.updateMany({
        where: { userId: id },
        data: { plan: { ...plan, sourceKind: 'custom' } },
      });
    if (id === 'quiet') now = Date.parse('2026-12-13T14:00:00Z');
    await postWorkoutOffer(user, stamp);
    now = stamp.getTime();
    assert.equal((await messages(id)).length, 0, id);
  }
  for (const id of ['expired', 'changed', 'started', 'revoked', 'relogged']) {
    const user = await seed(id);
    await postWorkoutOffer(user, stamp);
    const [m] = await messages(id);
    if (id === 'expired') now += 86400000;
    if (id === 'changed')
      await raw.dailyTrainingSetup.updateMany({
        where: { userId: id },
        data: { plan: { ...plan, minutes: 75 } },
      });
    if (id === 'started')
      await raw.trainingSession.create({
        data: { userId: id, date, plan: {}, themeKey: 'upper', status: 'ACTIVE' },
      });
    if (id === 'revoked')
      await raw.analysisConsent.updateMany({
        where: { userId: id, purpose: 'health' },
        data: { revokedAt: new Date() },
      });
    if (id === 'relogged')
      await raw.pitchLog.updateMany({
        where: { userId: id },
        data: { pitchCount: 85 },
      });
    assert.ok('error' in (await applyCoachCard(m.id, 'c0')), id);
    assert.equal((await current(id))?.volume, undefined);
    now = stamp.getTime();
  }
  console.log(
    'PGlite: opt-in, entitlement, quiet, stale, revoke, start, expiry, unread, no-push, one-click delta and retry passed'
  );
} catch (e) {
  console.error(
    e instanceof Error
      ? e.message.slice(-650) +
          '\n' +
          e.stack?.split('\n').slice(-4).join('\n').slice(-360)
      : String(e).slice(-650)
  );
  process.exitCode = 1;
} finally {
  await raw.$disconnect();
  await server.stop();
  await pg.close();
}
