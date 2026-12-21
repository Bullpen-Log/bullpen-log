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
const { applyCoachCard, cancelCoachCard } = await import('@/app/actions/coach-chat');
const { UNREAD_NUDGE } = await import('@/lib/coach/unread');
const { readCards } = await import('@/lib/coach/card');
const { prepareStateUndo } = await import('@/lib/coach/state-ops');
const { loadSummary, withSchedule } = await import('@/lib/report/training-load-report');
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
  // A pause affects unsolicited messages only, with the same daily allowance as timed notices.
  const paused = await seed('paused-workout');
  const pausePrefs = { v: 1, on: true, tz: 'Asia/Seoul', locale: 'ko' };
  await raw.coachProfile.update({ where: { userId: paused.id }, data: { notify: {
    ...pausePrefs, controls: { 'workout-offer': { revision: 'pause', resumeOn: '2026-12-14' } },
  } } });
  await postWorkoutOffer(paused, stamp);
  assert.equal((await messages(paused.id)).length, 0);
  assert.deepEqual(await current(paused.id), plan);
  await raw.coachProfile.update({ where: { userId: paused.id }, data: { notify: pausePrefs } });
  await postWorkoutOffer(paused, stamp);
  assert.equal((await messages(paused.id)).length, 1);
  const { sentTimes } = await import('@/lib/coach/nudge-ledger');
  assert.equal((await sentTimes(raw, paused.id, date)).length, 1);
  {
    await raw.coachProfile.update({ where: { userId: paused.id }, data: { notify: {
      ...pausePrefs, controls: { 'workout-offer': { revision: 'paused-again', resumeOn: '2026-12-14' } },
    } } });
    await postWorkoutOffer(paused, stamp);
    assert.ok(!readCards((await messages(paused.id))[0].act)![0].end);
    const newer = new Date(+stamp + 60000);
    now = +newer;
    const next = { ...plan, minutes: 75 };
    await raw.dailyTrainingSetup.updateMany({ where: { userId: paused.id }, data: { plan: next, generatedAt: newer } });
    await postWorkoutOffer(paused, newer);
    const history = await messages(paused.id);
    assert.equal(history.length, 1);
    assert.equal(readCards(history[0].act)![0].end, 'expired');
    assert.deepEqual(await current(paused.id), next);
    now = +stamp;
  }
  const u = await seed('accept');
  await raw.coachProfile.update({ where: { userId: u.id }, data: { style: { v: 1, coach: 'park', speech: { park: 'casual' } } } });
  await postWorkoutOffer(u, stamp);
  await postWorkoutOffer(u, stamp);
  const msgs = await messages(u.id);
  assert.equal(msgs.length, 1);
  assert.match(msgs[0].text, /한 세트 줄여 볼까.*원래대로 해도 돼\./);
  assert.deepEqual(msgs[0].adjusts, UNREAD_NUDGE);
  assert.equal(await raw.notification.count(), 0);
  assert.deepEqual(await current(u.id), plan);
  const card = readCards(msgs[0].act)![0];
  const ok = await applyCoachCard(msgs[0].id, card.id);
  assert.ok('ok' in ok && ok.receipt?.op, JSON.stringify(ok));
  assert.match(ok.receipt.line!, /덤벨 벤치 프레스.*4세트 → 3세트/);
  assert.equal(ok.receipt.undo, true);
  assert.deepEqual(ok.receipt.views, ['training']);
  const after = await current(u.id);
  assert.equal(after?.volume?.exerciseId, bench);
  assert.equal(after?.volume?.setDelta, -1);
  assert.deepEqual(after?.picks, plan.picks);
  assert.equal(after?.minutes, 90);
  assert.deepEqual(await applyCoachCard(msgs[0].id, card.id), ok);
  assert.deepEqual(await current(u.id), after);
  const library = await raw.exerciseVideo.findMany();
  const summary = loadSummary(date, [], library, []);
  const report = (p: ReturnType<typeof readDailyPlan>) => withSchedule(summary, { state: 'planned' } as Parameters<typeof withSchedule>[1], p, p?.picks ?? [], library).plan;
  assert.deepEqual(report(after).changes, [{ title: '덤벨 벤치 프레스', before: 4, after: 3 }]);
  assert.equal(report(after).delta, -1);
  const receipt = readCards((await messages(u.id))[0].act)![0].receipt!;
  const undo = prepareStateUndo(u.id, { domain: 'today', ref: receipt.ref, revision: receipt.revision, before: receipt.before! }, 'ko');
  const undone = await raw.$transaction(tx => undo.write(tx));
  assert.ok('ok' in undone && undone.receipt, JSON.stringify(undone));
  assert.match(undone.receipt.line!, /덤벨 벤치 프레스.*3세트 → 4세트/);
  assert.deepEqual(await current(u.id), plan);
  assert.deepEqual(report(await current(u.id)).changes, []);

  // Use real card IDs. A fixed c0 would make a missing-card error look like successful stale protection.
  const day = '2026-12-13';
  for (const id of ['refresh', 'declined', 'retire', 'noCandidate', 'history', 'deleted']) {
    const user = await seed(id);
    await postWorkoutOffer(user, stamp);
    const [old] = await messages(id);
    const first = readCards(old.act)![0];
    if (id === 'declined') assert.deepEqual(await cancelCoachCard(old.id, first.id), { ok: true });
    if (id === 'deleted') await raw.coachMessage.delete({ where: { id: old.id } });
    if (id === 'history') assert.ok('ok' in await applyCoachCard(old.id, first.id));
    const newer = new Date(+stamp + 60000);
    now = +newer;
    const next = { ...plan, minutes: 75, sourceKind: id === 'retire' ? 'custom' : 'weight',
      picks: id === 'noCandidate' ? [] : [...plan.picks].reverse() };
    await raw.dailyTrainingSetup.updateMany({ where: { userId: id }, data: { plan: next, generatedAt: newer } });
    const review = id === 'retire' ? { day, generatedAt: newer } : newer;
    await postWorkoutOffer(user, review);
    await postWorkoutOffer(user, review);
    await postWorkoutOffer(user, stamp);
    await postWorkoutOffer(user, { day, generatedAt: stamp });
    assert.deepEqual(await current(id), next);
    const list = await messages(id);
    assert.equal(await raw.coachNudge.count({ where: { userId: id } }), 1);
    assert.equal(list.length, id === 'history' ? 2 : id === 'deleted' ? 0 : 1, id);
    if (id !== 'deleted') {
      const latest = list.find(m => id !== 'history' || m.id !== old.id)!;
      const fresh = readCards(latest.act)![0];
      if (id === 'retire' || id === 'noCandidate' || id === 'declined') {
        assert.equal(fresh.end, id === 'declined' ? 'cancelled' : 'expired');
        assert.ok('error' in await applyCoachCard(old.id, first.id));
      } else {
        assert.notEqual(first.id, fresh.id);
        assert.match(fresh.lines[0], /바벨 로우/);
        if (id === 'history') {
          assert.equal(latest.adjusts, null);
          assert.ok(readCards(list.find(m => m.id === old.id)!.act)![0].receipt);
        } else {
          const rejected = await applyCoachCard(old.id, first.id);
          assert.ok('error' in rejected && rejected.code === 'stale');
          assert.deepEqual(await current(id), next);
        }
        const saved = await applyCoachCard(latest.id, fresh.id);
        assert.ok('ok' in saved && saved.receipt?.line?.includes('바벨 로우'), JSON.stringify(saved));
        assert.deepEqual(await applyCoachCard(latest.id, fresh.id), saved);
        const final = await current(id);
        assert.equal(final?.volume?.exerciseId, row);
        assert.equal(final?.minutes, 75);
        assert.deepEqual(final?.picks, next.picks);
      }
    }
    now = +stamp;
  }
  assert.equal(await raw.notification.count(), 0);
  for (const id of ['read', 'quietRemake', 'reopened']) {
    const user = await seed(id);
    await postWorkoutOffer(user, stamp);
    const [original] = await messages(id);
    await raw.coachMessage.update({ where: { id: original.id }, data: { adjusts: [] } });
    if (id === 'reopened') {
      const mid = new Date(+stamp + 60000);
      now = +mid;
      await raw.dailyTrainingSetup.updateMany({ where: { userId: id }, data: { plan: { ...plan, sourceKind: 'recovery' }, generatedAt: mid } });
      await postWorkoutOffer(user, { day, generatedAt: mid });
      assert.equal(readCards((await messages(id))[0].act)![0].end, 'expired');
    }
    const newer = new Date(id === 'quietRemake' ? Date.parse('2026-12-13T14:00:00Z') : +stamp + 120000);
    now = +newer;
    await raw.dailyTrainingSetup.updateMany({ where: { userId: id }, data: { plan: { ...plan, minutes: 60 }, generatedAt: newer } });
    await postWorkoutOffer(user, newer);
    const refreshed = await messages(id);
    assert.equal(refreshed.length, 1);
    assert.notDeepEqual(refreshed[0].adjusts, UNREAD_NUDGE);
    const replacement = readCards(refreshed[0].act)![0];
    if (id === 'quietRemake') assert.equal(replacement.end, 'expired');
    else {
      assert.notEqual(replacement.id, readCards(original.act)![0].id);
      assert.equal(replacement.end, undefined);
      assert.ok('ok' in await applyCoachCard(original.id, replacement.id));
    }
    now = +stamp;
  }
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
    const blocked = await applyCoachCard(m.id, readCards(m.act)![0].id);
    assert.ok('error' in blocked, id);
    if (id === 'started') assert.match(blocked.error, /이미 시작/);
    if (id === 'relogged' || id === 'changed') assert.match(blocked.error, /기록이 바뀌/);
    if (id === 'revoked') assert.equal(blocked.code, 'consent');
    assert.equal((await current(id))?.volume, undefined);
    now = stamp.getTime();
  }
  assert.equal(await raw.notification.count(), 0);
  for (const cause of ['habit','timed']) {
    const id = 'capped-' + cause;
    const athlete = await seed(id);
    if (cause === 'habit') {
      await raw.notification.create({ data: {
        userId: id, kind: 'coach', category: 'coach', eventKey: 'habit:training', title: 'test', body: 'test', link: '/training', createdAt: stamp,
      } });
    } else {
      await raw.coachNudge.create({ data: {
        userId: id, kind: 'weekly', eventKey: 'weekly:fixture', coach: 'ai', localDate: date, timeZone: 'Asia/Seoul',
        dueAt: stamp, sentAt: stamp, status: 'sent', expiresAt: new Date(+stamp + 60000),
      } });
    }
    await postWorkoutOffer(athlete, stamp);
    assert.equal((await messages(id)).length, 0, cause);
    assert.deepEqual(await current(id), plan);
  }
  assert.equal(await raw.notification.count(), 1);
  assert.equal(await raw.notification.count({ where: { userId: 'capped-habit' } }), 1);
  assert.equal(await raw.user.count(), 24);
  console.log(
    'PGlite: 24 users, item pause, shared limits, opt-in, entitlement, quiet, stale, revoke, start, expiry, unread, no-push, receipt, load, undo, refresh, decline, history and retry passed'
  );
} catch (e) {
  console.error(
    e instanceof Error
      ? e.message.slice(-650) +
          '\n' +
          e.stack?.split('\n').slice(-4).join('\n').slice(-360)
      : String(e).slice(-650)
  );
  throw e;
} finally {
  await raw.$disconnect();
  await server.stop();
  await pg.close();
}
