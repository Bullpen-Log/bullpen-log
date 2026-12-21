import * as H from './coach-v2-harness.mts';
import { measuredMinutes } from '@/lib/report/custom-workout';
import { planPrescription } from '@/lib/report/volume';
import assert from 'node:assert/strict';
import { readDailyPlan } from '@/lib/report/daily-plan';
const { appNow } = await import('@/lib/clock');
const { dailyStartPlan } = await import('@/lib/workout/daily-start-plan');
const { loadTodayCore } = await import('@/lib/report/today-data');
type Entry = [string, string, string, string, string?, number?, number?, number?];
const date = H.dbDate(H.today);
export async function prepare(userId: string, mode?: string) {
  const upper = mode === 'upper';
  const entries: Entry[] = [
    ['폼롤러 등 회전', '모빌리티', '등', '회전', 'mobility', 1, 6, 10],
    ['고관절 스트레칭', '모빌리티', '고관절', '기타', 'mobility', 1, 6, 10],
    ...((upper
      ? [
          ['덤벨 벤치 프레스', '상체 스트렝스', '가슴', '밀기'],
          ['덤벨 로우', '상체 스트렝스', '등', '당기기'],
          ['덤벨 숄더 프레스', '상체 스트렝스', '어깨', '밀기'],
          ['덤벨 컬', '상체 스트렝스', '팔', '당기기'],
        ]
      : [
          ['바벨 백 스쿼트', '하체 스트렝스', '하체', '스쿼트'],
          ['루마니안 데드리프트', '하체 스트렝스', '하체', '힌지'],
          ['덤벨 리버스 런지', '하체 스트렝스', '하체', '런지'],
          ['카프 레이즈', '하체 스트렝스', '종아리', '기타'],
        ]) as Entry[]),
    ['데드 버그', '코어', '복부', '코어', 'core', 3, 10, 45],
  ];
  const list = entries.map(
    ([title, category, part, movementPattern, slot = 'main', sets = 3, reps = 5, restSeconds = 90], i) => ({
      slot,
      id: '99672396-0335-4fb8-beb1-d02d04b0ac' + (i + (upper ? 20 : 10)),
      title,
      category,
      bodyParts: [part],
      movementPattern,
      description: 'test',
      intensity: i === 2 ? '높음' : slot === 'main' ? '중간' : '낮음',
      equipment: slot === 'main' ? [upper || i === 4 ? '덤벨' : '바벨'] : [],
      sets: i === 4 || i === 5 ? 2 : sets,
      reps,
      restSeconds,
    })
  );
  for (const { slot, ...data } of list) {
    assert.ok(slot);
    await H.raw.exerciseVideo.upsert({ where: { id: data.id }, create: data, update: {} });
  }
  await H.raw.user.update({ where: { id: userId }, data: { trainingLevel: '중급' } });
  await H.raw.dailyCheckin.create({
    data: { userId, date, shoulder: '정상', elbow: '정상', sleep: '보통', condition: 8, preferredParts: [] },
  });
  if (mode === 'empty') return;
  const plan = {
    version: 1,
    goal: '근력 향상',
    sourceKind: 'weight',
    sourceMinutes: 60,
    requestedMinutes: 60,
    minutes: 60,
    estimatedMinutes: 60,
    theme: { key: upper ? 'upper' : 'lower', label: upper ? '상체' : '하체', reason: 'test' },
    basis: [],
    excluded: [],
    notes: [],
    picks: list.map((x) => ({ slot: x.slot, exerciseId: x.id })),
  };
  plan.estimatedMinutes = measuredMinutes(readDailyPlan(plan)!, new Map(list.map((x) => [x.id, x])));
  await H.raw.dailyTrainingSetup.create({
    data: { userId, date, availableEquipment: ['바벨', '덤벨'], plan, generatedAt: new Date() },
  });
  if (mode === 'started')
    await H.raw.userExerciseLog.create({ data: { userId, date, exerciseId: list[2].id, completed: true } });
  return plan.estimatedMinutes;
}
try {
  for (const mode of [
    'normal',
    'tight',
    'stale',
    'started',
    'check',
    'equipment',
    'longer',
    'wrong',
    'negated',
    'tooShort',
    'empty',
  ]) {
    const uid = await H.seedAthlete();
    await prepare(uid, mode === 'started' ? undefined : mode);
    const thread = await H.mainOf();
    const where = { userId_date: { userId: uid, date } };
    const read = async () => readDailyPlan((await H.raw.dailyTrainingSetup.findUnique({ where }))?.plan);
    const original = await read();
    const minutes = mode === 'tight' ? 21 : mode === 'longer' ? 70 : mode === 'tooShort' ? 2 : 25;
    const q = '오늘 운동을 ' + minutes + '분으로 ' + (mode === 'negated' ? '바꾸지 마.' : '바꿔줘.');
    H.provider.reset();
    H.provider.queue(
      H.tool('change_today', {
        kind: 'duration',
        minutes: mode === 'wrong' ? 45 : minutes,
        exercise: null,
        with: null,
        focus: null,
        workout: null,
      }),
      H.say('카드를 확인해 주세요.')
    );
    const r = await H.sendTo(thread, q);
    assert.deepEqual(await read(), original);
    const card = H.cardsOf(r)[0];
    if (['wrong', 'negated', 'tooShort', 'empty'].includes(mode)) {
      assert.ok(!card, mode);
      continue;
    }
    assert.ok(card, mode + JSON.stringify(r).slice(0, 240) + H.sentToModel().slice(-450));
    if (mode === 'started')
      await H.raw.trainingSession.create({ data: { userId: uid, date, themeKey: 'lower', plan: {} } });
    if (mode === 'stale')
      await H.raw.dailyTrainingSetup.update({ where, data: { generatedAt: new Date('2025-01-01') } });
    if (mode === 'equipment')
      await H.raw.dailyTrainingSetup.update({ where, data: { availableEquipment: ['덤벨'] } });
    if (mode === 'check') await H.raw.dailyCheckin.update({ where, data: { condition: 5 } });
    const out = await H.tap(H.idOf(r), card.id);
    const plan = await read();
    if (!['normal', 'tight', 'longer'].includes(mode)) {
      assert.ok('error' in out, mode);
      assert.deepEqual(plan, original);
      continue;
    }
    assert.ok('ok' in out, JSON.stringify(out));
    assert.equal(plan?.minutes, minutes);
    const core = await loadTodayCore(await H.raw.user.findUniqueOrThrow({ where: { id: uid } }), appNow());
    assert.equal(core.shownMinutes, plan?.estimatedMinutes);
    const frozen = await dailyStartPlan(uid, core, null);
    assert.ok(frozen);
    assert.ok(out.receipt?.undo);
    assert.equal(frozen.exercises.length, plan?.picks.length);
    for (const ex of frozen.exercises) {
      const expected: { sets?: number | null; restSeconds?: number | null } = planPrescription(
        core.library.find((e) => e.id === ex.id)!,
        plan
      );
      assert.equal(ex.plannedSets, expected.sets);
      assert.equal(ex.restSeconds, expected.restSeconds);
    }
    assert.ok(core.shownMinutes <= minutes);
    if (mode === 'tight') assert.ok(plan?.picks.some((p) => p.timeSetCap));
    H.provider.reset();
    H.provider.queue(H.tool('undo_change', {}), H.say('되돌리는 카드예요.'));
    const undo = await H.sendTo(thread, '방금 바꾼 오늘 운동 되돌려 줘.');
    const undoCard = H.cardsOf(undo).find((c) => c.tool === 'undo_change');
    assert.ok(undoCard, JSON.stringify(undo).slice(0, 200));
    const undone = await H.tap(H.idOf(undo), undoCard.id);
    assert.ok('ok' in undone, JSON.stringify(undone));
    assert.deepEqual(await read(), original);
    console.log(mode, minutes, core.shownMinutes, 'start and undo OK');
  }
  console.log('duration DB OK');
} finally {
  await H.closeDb();
}
process.exit(0);
