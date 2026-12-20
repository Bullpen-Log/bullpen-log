import * as H from './coach-v2-harness.mts';
import { measuredMinutes } from '@/lib/report/custom-workout';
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
const { recommendedOf, targetView } = await import('@/lib/workout/target-override');
async function send(thread: string, q: string, kind = 'targets', minutes: number | null = null) {
  H.provider.reset();
  H.provider.queue(
    H.tool('change_today', { kind, minutes, exercise: null, with: null, focus: null, workout: null }),
    H.say('카드를 확인해 주세요.')
  );
  return H.sendTo(thread, q);
}
try {
  for (const mode of [
    'full',
    'hand',
    'blocked',
    'stale',
    'check',
    'started',
    'weekly',
    'ambiguous',
    'tooShort',
    'budget',
    'pain',
    'wrong',
    'low',
  ]) {
    const uid = await H.seedAthlete();
    await prepare(uid, mode === 'hand' || mode === 'ambiguous' ? 'upper' : undefined);
    const user = await H.raw.user.findUniqueOrThrow({ where: { id: uid } });
    const thread = await H.mainOf();
    const where = { userId_date: { userId: uid, date } };
    const read = async () => readDailyPlan((await H.raw.dailyTrainingSetup.findUnique({ where }))?.plan);
    const view = async () => {
      const core = await loadTodayCore(user, appNow());
      const frozen = await dailyStartPlan(uid, core, null);
      assert.ok(frozen);
      return frozen.exercises.map((ex) => {
        const reco = recommendedOf(ex, ex.restSeconds ?? null);
        const target = targetView(ex, ex.restSeconds ?? null, null, [], {
          painToday: core.facts.condition.painToday,
        });
        return { id: ex.id, reco, actual: target.view.effective };
      });
    };
    if (mode === 'low') await H.raw.dailyCheckin.update({ where, data: { condition: 2 } });
    if (mode === 'budget') {
      const shorter = await send(thread, '오늘 운동 21분으로 바꿔줘.', 'duration', 21);
      const card = H.cardsOf(shorter)[0];
      assert.ok(card);
      assert.ok('ok' in (await H.tap(H.idOf(shorter), card.id)));
    }
    const orig = await read();
    assert.ok(orig);
    const before = await view();
    const q =
      mode === 'hand'
        ? '오늘 덤벨 벤치 프레스 한 손에 12kg으로 바꿔줘.'
        : mode === 'blocked'
          ? '오늘 데드 버그 20kg으로 바꿔줘.'
          : mode === 'weekly'
            ? '바벨 백 스쿼트 3세트로 바꾸지 마.'
            : mode === 'ambiguous'
              ? '덤벨 운동 4세트로 바꿔줘.'
              : mode === 'budget'
                ? '바벨 백 스쿼트 휴식 5분으로 늘려줘.'
                : mode === 'tooShort'
                  ? '바벨 백 스쿼트 0세트로 바꿔줘.'
                  : mode === 'low'
                    ? '바벨 백 스쿼트 5세트로 늘려줘.'
                    : mode === 'pain'
                      ? '지금 무릎이 아파. 바벨 백 스쿼트 5세트로 늘려줘.'
                      : '바벨 백 스쿼트 3세트 4회, 55kg, 휴식 2분 30초로 변경해줘.';
    const r = await send(thread, q, mode === 'wrong' ? 'harder' : 'targets');
    assert.deepEqual(await read(), orig);
    const card = H.cardsOf(r)[0];
    if (!['full', 'hand', 'stale', 'started', 'check'].includes(mode)) {
      assert.ok(!card, mode + JSON.stringify(card));
      continue;
    }
    assert.ok(card, mode + JSON.stringify(r).slice(0, 180) + H.sentToModel().slice(-330));
    if (mode === 'stale')
      await H.raw.dailyTrainingSetup.update({ where, data: { availableEquipment: ['덤벨'] } });
    if (mode === 'check') await H.raw.dailyCheckin.update({ where, data: { condition: 5 } });
    if (mode === 'started')
      await H.raw.trainingSession.create({ data: { userId: uid, date, themeKey: 'lower', plan: {} } });
    const out = await H.tap(H.idOf(r), card.id);
    if (!['full', 'hand'].includes(mode)) {
      assert.ok('error' in out);
      assert.deepEqual(await read(), orig);
      continue;
    }
    assert.ok('ok' in out, JSON.stringify(out));
    assert.ok(out.receipt?.undo);
    const after = await view();
    const updated = await read();
    const hit = orig.picks[2].exerciseId;
    const expected = mode === 'full' ? { sets: 3, reps: 4, kg: 55, restSeconds: 150 } : { kg: 12 };
    assert.deepEqual(
      after,
      before.map((v) => (v.id === hit ? { ...v, actual: { ...v.actual, ...expected } } : v))
    );
    assert.equal((await loadTodayCore(user, appNow())).shownMinutes, updated?.estimatedMinutes);
    H.provider.reset();
    H.provider.queue(H.tool('undo_change', {}), H.say('카드를 확인해 주세요.'));
    const undo = await H.sendTo(thread, '방금 바꾼 오늘 운동 되돌려 줘.');
    assert.ok('ok' in (await H.tap(H.idOf(undo), H.cardsOf(undo)[0].id)));
    assert.deepEqual(await read(), orig);
    if (mode === 'full') {
      const request = async (q: string, minutes?: number) => {
        const reply = await send(thread, q, minutes ? 'duration' : 'targets', minutes ?? null);
        const c = H.cardsOf(reply)[0];
        assert.ok(c, q + JSON.stringify(reply).slice(0, 180));
        assert.ok('ok' in (await H.tap(H.idOf(reply), c.id)));
      };
      await request('바벨 백 스쿼트를 3세트로 줄여줘.');
      await request('바벨 백 스쿼트 60kg으로 맞춰줘.');
      await request('바벨 백 스쿼트 중량을 2.5kg 올려줘.');
      await request('오늘 운동을 25분으로 줄여줘.', 25);
      const now = (await view()).find((e) => e.id === hit);
      assert.equal(now?.actual.kg, 62.5);
      assert.equal(now?.actual.sets, 3);
      assert.deepEqual(now?.reco, before.find((e) => e.id === hit)?.reco);
      assert.ok((await read())!.estimatedMinutes <= 25);
      const { openSession } = await import('@/lib/workout/open-session');
      const { readFrozenPlan } = await import('@/lib/workout/session-plan');
      const { runExercises } = await import('@/lib/workout/run-exercises');
      const { loadTrainingToday } = await import('@/lib/report/training-today-data');
      const checkList = async () => {
        const screen = await loadTrainingToday(await (await import('@/lib/dal')).requireUser(), appNow());
        assert.equal(screen.body.kind, 'plan');
        const item = screen.body.plan.groups.flatMap((g) => g.items).find((i) => i.id === hit);
        assert.match(item?.prescription ?? '', /62\.5kg/);
        assert.match(item?.prescription ?? '', /3세트/);
      };
      await checkList();
      const frozen = await dailyStartPlan(uid, await loadTodayCore(user, appNow()), null);
      assert.ok(frozen);
      await openSession(uid, date, frozen, null);
      const stored = readFrozenPlan((await H.raw.trainingSession.findUniqueOrThrow({ where })).plan);
      assert.ok(stored);
      const runner = (await runExercises(uid, stored.exercises, date)).find((e) => e.id === hit);
      assert.equal(runner?.targetKg, 62.5);
      assert.equal(runner?.target?.effective.sets, 3);
      assert.equal(runner?.target?.recommended.sets, 4);
      await checkList();
      console.log('Training list → persisted session → runner → Training list OK');
    }
    console.log(mode, 'start, isolated and undo OK');
  }
  console.log('target DB OK');
} finally {
  await H.closeDb();
}
process.exit(0);
