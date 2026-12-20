import * as H from './coach-v2-harness.mts';
import { prepare, seedAlternatives } from './coach-workout-fixture.mts';
import assert from 'node:assert/strict';
import { readDailyPlan } from '@/lib/report/daily-plan';
const { appNow } = await import('@/lib/clock');
const { dailyStartPlan } = await import('@/lib/workout/daily-start-plan');
const { loadTodayCore } = await import('@/lib/report/today-data');
const { openSession } = await import('@/lib/workout/open-session');
const { runExercises } = await import('@/lib/workout/run-exercises');
const { loadTrainingToday } = await import('@/lib/report/training-today-data');
const date = H.dbDate(H.today);
const questions = [
  '스쿼트는 3세트로 줄이고 사이드 플랭크를 추가해 줘.',
  '런지를 덤벨 스텝업으로 교체하고 데드리프트는 75kg으로 바꿔줘.',
  '카프 레이즈를 런지 앞으로 옮기고 스쿼트는 3세트로 해줘.',
  '런지는 빼고 사이드 플랭크를 2세트로 추가해 줘.',
  '오늘 50분 안에 맞추고 런지 대신 덤벨 스텝업을 넣고 스쿼트는 3세트로 바꿔줘.',
  '카프 레이즈를 빼고 런지를 데드리프트 바로 앞으로 옮겨 줘.',
  '런지를 덤벨 스텝업으로 바꾸고 사이드 플랭크도 추가해줘.',
  '사이드 플랭크를 추가하고 데드 버그 앞에 사이드 플랭크를 배치해줘.',
  '덤벨 스텝업 추가하고 카프 레이즈 뒤에 덤벨 스텝업을 넣어줘.',
  '런지를 덤벨 스텝업으로 교체하고 덤벨 스텝업은 2세트 8회로 맞춰줘.',
  '런지랑 카프 레이즈 순서를 바꾸고 데드리프트 휴식은 2분 30초로 해줘.',
  '스쿼트 3세트, 런지 대신 덤벨 스텝업, 사이드 플랭크 추가하고 덤벨 스텝업은 카프 레이즈 다음에 배치해줘.',
  '스쿼트는 3세트로 하고 레그 프레스도 추가해줘.',
  '카프 레이즈 빼고 바벨 런지를 추가해줘.',
  '런지를 빼고 런지를 데드리프트 앞으로 옮겨 줘.',
  '카프 레이즈를 스쿼트 앞으로 옮기고 데드리프트 2세트로 해줘.',
  '데드 버그를 런지 앞으로 옮기고 카프 레이즈 빼줘.',
  '스쿼트 3세트로 줄이고 런지를 없는운동으로 교체해줘.',
  '스쿼트 3세트, 사이드 플랭크 추가해줘. 저장하지 마.',
  '스쿼트를 덤벨 스텝업으로 교체하고 런지는 빼줘.',
  '오늘 5분 안에 스쿼트 4세트 유지하고 사이드 플랭크 추가해줘.',
  '카프 레이즈 빼고 데드리프트를 추가해줘.',
  '런지 대신 덤벨 스텝업 넣고 카프 레이즈 빼줘.',
  '스쿼트는 3세트로, 런지는 카프 레이즈 뒤로, 카프 레이즈는 런지 뒤로 옮겨줘.',
];
async function send(thread: string, q: string, kind = 'compound') {
  H.provider.reset();
  H.provider.queue(
    H.tool('change_today', { kind, minutes: null, exercise: null, with: null, focus: null, workout: null }),
    H.say('아래에서 확인해 주세요.')
  );
  return H.sendTo(thread, q);
}
try {
  // IDs are fixture suffixes. Check actual start order, including both warmups.
  const expected = [
    '234567',
    '23586',
    '23546',
    '23567',
    '2386',
    '2436',
    '235867',
    '234576',
    '234586',
    '23586',
    '23546',
    '235867',
  ];
  for (const [i, question] of [
    ...questions,
    questions[11],
    questions[11],
    questions[11],
    '오늘 70분 안에 맞추고 ' + questions[11],
  ].entries()) {
    const id = await H.seedAthlete();
    await seedAlternatives();
    await prepare(id, i === 22 ? 'started' : undefined);
    const thread = await H.mainOf();
    const where = { userId_date: { userId: id, date } };
    const read = async () =>
      readDailyPlan((await H.raw.dailyTrainingSetup.findUniqueOrThrow({ where })).plan)!;
    const prev = await read();
    const reply = await send(thread, question);
    assert.deepEqual(await read(), prev);
    const cards = H.cardsOf(reply);
    assert.equal(cards.length, i >= 12 && i < 24 ? 0 : 1, question + ' ' + H.replyOf(reply));
    if (!cards.length) continue;
    const tap = () => H.tap(H.idOf(reply), cards[0].id);
    if (i === 24) await H.raw.dailyTrainingSetup.update({ where, data: { availableEquipment: ['바벨'] } });
    if (i === 25) await H.raw.dailyCheckin.update({ where, data: { condition: 2 } });
    const applied = await tap();
    if (i === 24 || i === 25) {
      assert.ok(!('ok' in applied));
      assert.deepEqual(await read(), prev);
      continue;
    }
    assert.ok('ok' in applied, question);
    const next = await read();
    const user = await (await import('@/lib/dal')).requireUser();
    const core = await loadTodayCore(user, appNow());
    const frozen = await dailyStartPlan(id, core, null);
    assert.ok(frozen);
    const screen = await loadTrainingToday(user, appNow());
    assert.equal(screen.body.kind, 'plan');
    const ids = frozen.exercises.map((e) => e.id);
    const codes = ids
      .map((id) => {
        const n = Number(id.slice(-2));
        return n >= 30 ? n - 23 : n - 10;
      })
      .join('');
    assert.equal(codes, '01' + expected[i >= 26 ? 11 : i], question);
    assert.deepEqual(
      screen.body.plan.groups.flatMap((g) => g.items.map((e) => e.id)),
      ids
    );
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(core.shownMinutes, next.estimatedMinutes);
    await tap();
    assert.deepEqual(await read(), next);
    if (i === 26) {
      H.provider.reset();
      H.provider.queue(H.tool('undo_change', {}), H.say('되돌리기 카드예요.'));
      const reply = await H.sendTo(thread, '방금 바꾼 오늘 운동 되돌려 줘.');
      assert.ok('ok' in (await H.tap(H.idOf(reply), H.cardsOf(reply)[0].id)));
      assert.deepEqual(await read(), prev);
    }
    if (i === 9) {
      const added = frozen.exercises.find((e) => e.title === '덤벨 스텝업')!;
      assert.equal(added.userTarget?.sets, 2);
      assert.equal(added.plannedReps, 8);
    }
    if (i === 4) assert.ok(core.shownMinutes <= 50 && next.timeBudget === 50);
    if (i === 1) assert.equal(next.swaps?.at(-1)?.kind, 'replace');
    if (i === 27) {
      assert.equal(next.timeBudget, 70);
      assert.ok(core.shownMinutes <= 70);
      assert.equal(frozen.exercises.find((e) => e.title === '바벨 백 스쿼트')?.userTarget?.sets, 3);
      assert.equal(next.swaps?.length, 1);
      assert.equal(next.swaps[0].kind, 'replace');
    }
    if (i === 11) {
      await openSession(id, date, frozen, null);
      const list = await runExercises(id, frozen.exercises, date);
      assert.deepEqual(
        list.map((e) => e.id),
        frozen.exercises.map((e) => e.id)
      );
    }
  }
  console.log('28 structure checks OK');
} finally {
  await H.closeDb();
}
process.exit(0);
