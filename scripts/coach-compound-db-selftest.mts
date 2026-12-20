import * as H from './coach-v2-harness.mts';
import { prepare } from './coach-workout-fixture.mts';
import assert from 'node:assert/strict';
import { readDailyPlan } from '@/lib/report/daily-plan';
const { appNow } = await import('@/lib/clock');
const { dailyStartPlan } = await import('@/lib/workout/daily-start-plan');
const { loadTodayCore } = await import('@/lib/report/today-data');
const { openSession } = await import('@/lib/workout/open-session');
const { runExercises } = await import('@/lib/workout/run-exercises');
const { loadTrainingToday } = await import('@/lib/report/training-today-data');
const date = H.dbDate(H.today);
const sample = '오늘 35분밖에 없으니까 스쿼트는 3세트로 줄이고, 런지는 빼고, 데드리프트는 80kg으로 바꿔줘.';
async function send(thread: string, q: string, kind = 'compound') {
  H.provider.reset();
  H.provider.queue(
    H.tool('change_today', { kind, minutes: null, exercise: null, with: null, focus: null, workout: null }),
    H.say('아래에서 확인해 주세요.')
  );
  return H.sendTo(thread, q);
}
try {
  const bad: Record<string, string> = {
    conflict: '런지는 빼고 런지를 3세트로 바꿔줘.',
    missing: '스쿼트는 3세트로 바꾸고 레그 프레스는 4세트로 해줘.',
    primary: '바벨 백 스쿼트는 빼고 데드리프트 3세트로 맞춰줘.',
    impossible: '오늘 5분으로 줄이고 스쿼트 4세트, 데드리프트 3세트는 꼭 남겨줘.',
    invalid: '스쿼트 3세트로 줄이고 데드리프트 0세트로 바꿔줘.',
    denied: '스쿼트 3세트로 바꾸고 런지 빼면 어때? 아직 바꾸지 마.',
    wrong: sample,
    started: sample,
    volume: '오늘 스쿼트 5세트로 바꾸고 런지는 빼줘.',
  };
  for (const mode of ['undo', 'run', 'gear', 'check', 'start', 'refresh', 'otherEdit', ...Object.keys(bad)]) {
    const id = await H.seedAthlete();
    await prepare(id, mode);
    const thread = await H.mainOf();
    const where = { userId_date: { userId: id, date } };
    const read = async () =>
      readDailyPlan((await H.raw.dailyTrainingSetup.findUniqueOrThrow({ where })).plan)!;
    if (mode === 'volume') await H.raw.dailyCheckin.update({ where, data: { condition: 2 } });
    const orig = await read(),
      week = await H.raw.coachWeek.findFirstOrThrow({ where: { userId: id } });
    const r = await send(thread, bad[mode] ?? sample, mode === 'wrong' ? 'remove' : 'compound');
    assert.deepEqual(await read(), orig);
    const cards = H.cardsOf(r);
    if (mode in bad) {
      assert.equal(cards.length, 0, mode + JSON.stringify(cards));
      continue;
    }
    assert.equal(cards.length, 1, mode + JSON.stringify(r).slice(0, 200) + H.sentToModel().slice(-440));
    const c = cards[0];
    assert.equal(c.tool, 'change_today');
    assert.ok(c.title.includes('35분'));
    assert.match(c.lines.join(' '), /스쿼트.*3세트/);
    assert.match(c.lines.join(' '), /데드리프트.*80kg/);
    assert.match(c.lines.join(' '), /런지/);
    if (mode === 'gear')
      await H.raw.dailyTrainingSetup.update({ where, data: { availableEquipment: ['덤벨'] } });
    if (mode === 'check') await H.raw.dailyCheckin.update({ where, data: { condition: 4 } });
    if (mode === 'refresh')
      await H.raw.dailyTrainingSetup.update({ where, data: { generatedAt: new Date('2025-01-01') } });
    if (mode === 'start')
      await H.raw.trainingSession.create({ data: { userId: id, date, themeKey: 'lower', plan: {} } });
    if (mode === 'otherEdit') {
      const fresh = await send(thread, '바벨 백 스쿼트 2세트로 바꿔줘.', 'targets');
      assert.ok('ok' in (await H.tap(H.idOf(fresh), H.cardsOf(fresh)[0].id)));
    }
    const prev = await read();
    const tap = () => H.tap(H.idOf(r), c.id);
    const applied = await tap();
    assert.deepEqual((await H.raw.coachWeek.findUniqueOrThrow({ where: { id: week.id } })).slots, week.slots);
    if (!['undo', 'run'].includes(mode)) {
      assert.ok('error' in applied, mode);
      assert.deepEqual(await read(), prev);
      continue;
    }
    assert.ok('ok' in applied, JSON.stringify(applied));
    assert.ok(applied.receipt?.undo);
    const next = await read();
    assert.equal(next.minutes, 35);
    assert.equal(next.timeBudget, 35);
    assert.ok(next.estimatedMinutes <= 35);
    const [squat, dead, lunge] = orig.picks.slice(2, 5).map((p) => p.exerciseId);
    assert.deepEqual(
      next.swaps?.map((s) => s.from),
      [lunge]
    );
    assert.ok(!next.picks.some((p) => p.exerciseId === lunge));
    assert.equal(next.picks.find((p) => p.exerciseId === squat)?.coachTarget?.sets, 3);
    assert.equal(next.picks.find((p) => p.exerciseId === dead)?.coachTarget?.kg, 80);
    await tap();
    assert.deepEqual(await read(), next);
    if (mode === 'undo') {
      H.provider.reset();
      H.provider.queue(H.tool('undo_change', {}), H.say('되돌리기 카드예요.'));
      const undo = await H.sendTo(thread, '방금 바꾼 오늘 운동 되돌려 줘.');
      assert.ok('ok' in (await H.tap(H.idOf(undo), H.cardsOf(undo)[0].id)));
      assert.deepEqual(await read(), orig);
    } else {
      const user = await (await import('@/lib/dal')).requireUser();
      const core = await loadTodayCore(user, appNow());
      assert.equal(core.shownMinutes, next.estimatedMinutes);
      const frozen = await dailyStartPlan(id, core, null);
      assert.ok(frozen);
      await openSession(id, date, frozen, null);
      const session = await H.raw.trainingSession.findUniqueOrThrow({ where });
      const stored = (await import('@/lib/workout/session-plan')).readFrozenPlan(session.plan)!;
      const list = await runExercises(id, stored.exercises, date);
      assert.equal(list.find((e) => e.id === squat)?.target?.effective.sets, 3);
      assert.equal(list.find((e) => e.id === squat)?.target?.recommended.sets, 4);
      assert.equal(list.find((e) => e.id === dead)?.targetKg, 80);
      assert.ok(!list.some((e) => e.id === lunge));
      const screen = await loadTrainingToday(user, appNow());
      assert.equal(screen.body.kind, 'plan');
      assert.match(
        screen.body.plan.groups.flatMap((g) => g.items).find((e) => e.id === dead)?.prescription ?? '',
        /80kg/
      );
      console.log('compound session verified', core.shownMinutes, c.lines);
    }
  }
  console.log('compound DB OK');
} finally {
  await H.closeDb();
}
process.exit(0);
