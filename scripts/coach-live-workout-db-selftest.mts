import * as H from './coach-v2-harness.mts';
import { prepare, seedAlternatives } from './coach-workout-fixture.mts';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const { confirmOf } = await import('@/lib/coach/card');
const { loadTodayCore } = await import('@/lib/report/today-data');
const { dailyStartPlan } = await import('@/lib/workout/daily-start-plan');
const { readFrozenPlan } = await import('@/lib/workout/session-plan');
const { appNow } = await import('@/lib/clock');
const { targetView } = await import('@/lib/workout/target-override');
const { runExercises } = await import('@/lib/workout/run-exercises');
type Test = {
  q: string;
  mode?: string;
  edits?: Record<string, Record<string, number>> | null;
  add: number[];
  drop: number[];
  order: number[][];
  budget?: number;
};
const cases: Test[] = [
  {
    q: '지금 운동은 총 3세트로 줄이고 휴식은 90초로 바꿔줘.',
    edits: { '2': { sets: 3, restSeconds: 90 } },
    add: [],
    drop: [],
    order: [],
  },
  { q: '스쿼트 남은 세트는 60kg으로 바꿔 줘.', edits: { '2': { kg: 60 } }, add: [], drop: [], order: [] },
  {
    q: '스쿼트는 앞으로 2세트만 더 할게. 그렇게 바꿔줘.',
    edits: { '2': { sets: 3 } },
    add: [],
    drop: [],
    order: [],
  },
  {
    q: '데드리프트는 2세트 6회, 런지는 빼줘.',
    edits: { '3': { sets: 2, reps: 6 } },
    add: [],
    drop: [4],
    order: [],
  },
  { q: '런지를 덤벨 스텝업으로 교체해 줘.', edits: {}, add: [8], drop: [4], order: [] },
  { q: '사이드 플랭크를 2세트 추가해줘.', edits: { '7': { sets: 2 } }, add: [7], drop: [], order: [] },
  { q: '카프 레이즈를 런지 바로 앞으로 옮겨 줘.', edits: {}, add: [], drop: [], order: [[5, 4]] },
  { q: '카프 레이즈는 빼줘.', edits: {}, add: [], drop: [5], order: [] },
  {
    q: '런지 대신 덤벨 스텝업을 넣고 스쿼트는 총 3세트로 바꿔줘.',
    edits: { '2': { sets: 3 } },
    add: [8],
    drop: [4],
    order: [],
  },
  {
    q: '스쿼트 휴식은 2분, 데드리프트는 70kg으로 맞춰줘.',
    edits: { '2': { restSeconds: 120 }, '3': { kg: 70 } },
    add: [],
    drop: [],
    order: [],
  },
  { q: '남은 운동을 25분 안에 끝나게 줄여줘.', edits: {}, add: [], drop: [], order: [], budget: 25 },
  {
    q: '남은 운동은 35분 안에 맞추고 스쿼트는 3세트로 줄여줘.',
    edits: { '2': { sets: 3 } },
    add: [],
    drop: [],
    order: [],
    budget: 35,
  },
  { q: '스쿼트를 빼고 런지는 2세트로 바꿔줘.', add: [], drop: [], order: [] },
  { q: '스쿼트는 1세트로 줄여줘.', add: [], drop: [], order: [], mode: 'two' },
  { q: '끝낸 스쿼트를 5세트로 바꿔줘.', add: [], drop: [], order: [], mode: 'done' },
  { q: '스쿼트 3세트로 줄이고 레그 프레스 추가해줘.', add: [], drop: [], order: [] },
  { q: '스쿼트 3세트로 줄여줘. 아직 저장하지 마.', add: [], drop: [], order: [] },
  { q: '런지 빼고 스쿼트 3세트로 해줘.', add: [], drop: [], order: [], mode: 'pending' },
  { q: '스쿼트 3세트로 바꿔줘.', add: [], drop: [], order: [], mode: 'finished' },
  { q: '무릎이 아파. 스쿼트 5세트로 늘려줘.', add: [], drop: [], order: [] },
  { q: '스쿼트 3세트로 바꿔줘.', add: [], drop: [], order: [], mode: 'race' },
  { q: '런지 대신 덤벨 스텝업 넣어줘.', add: [], drop: [], order: [], mode: 'endrace' },
  { q: '스쿼트 3세트로 줄이고 데드리프트는 0세트로 바꿔줘.', add: [], drop: [], order: [] },
  { q: '스쿼트랑 카프 레이즈 순서를 바꿔줘.', add: [], drop: [], order: [] },
];
cases.push(
  { q: '남은 세트는 60kg으로 바꿔줘.', edits: { 2: { kg: 60 } }, add: [], drop: [], order: [] },
  { q: '런지를 덤벨 스텝업으로 바꿔줘.', edits: {}, add: [8], drop: [4], order: [] },
  { q: '스쿼트 3세트로 줄여줘.', mode: 'changedSet', add: [], drop: [], order: [] },
  { q: '스쿼트 3세트로 줄여줘.', mode: 'checkin', add: [], drop: [], order: [] },
  { q: '스쿼트 3세트로 줄여줘.', mode: 'gear', add: [], drop: [], order: [] },
  { q: '전체 25분으로 줄여줘.', add: [], drop: [], order: [] }
);
cases.push(
  {
    q: '지금 스쿼트 두 세트 했어. 남은 세트만 60kg으로 바꿔줘.',
    mode: 'two',
    edits: { '2': { kg: 60 } },
    add: [],
    drop: [],
    order: [],
  },
  {
    q: '스쿼트 2세트 끝냈어. 앞으로 남은 세트만 휴식을 120초로 조정해줘.',
    mode: 'two',
    edits: { '2': { restSeconds: 120 } },
    add: [],
    drop: [],
    order: [],
  }
);
const completed = '스쿼트는 2세트 끝났는데 남은 세트만 60kg으로 맞춰줘.';
cases.push(
  { q: completed, mode: 'two', edits: { '2': { kg: 60, sets: 4 } }, add: [], drop: [], order: [] },
  { q: completed, mode: 'one', add: [], drop: [], order: [] }
);
const date = H.dbDate(H.today);
try {
  for (const [i, s] of cases.entries()) {
    const id = await H.seedAthlete();
    await seedAlternatives();
    await prepare(id);
    const user = await (await import('@/lib/dal')).requireUser();
    const plan = await dailyStartPlan(id, await loadTodayCore(user, appNow()), null);
    assert.ok(plan);
    const where = { userId_date: { userId: id, date } };
    const schedule = () => H.raw.dailyTrainingSetup.findUniqueOrThrow({ where });
    const original = await schedule();
    const session = await H.raw.trainingSession.create({
      data: {
        userId: id,
        date,
        themeKey: 'lower',
        plan: plan as never,
        status: s.mode === 'finished' ? 'FINISHED' : 'ACTIVE',
        mainStartedAt: new Date(Date.now() - 600000),
      },
    });
    const sessionId = session.id,
      exerciseId = plan.exercises[2].id;
    const log = (exerciseId: string, setNo: number) =>
      H.raw.userExerciseSet.create({
        data: { userId: id, sessionId, date, exerciseId, setNo, reps: 5, weightKg: 65, rir: 2 },
      });
    for (const e of plan.exercises.slice(0, 2)) await log(e.id, 1);
    const count = s.mode === 'done' ? 4 : s.mode === 'two' ? 2 : 1;
    for (let n = 1; n <= count; n++) await log(exerciseId, n);
    const read = () =>
      H.raw.trainingSession.findUniqueOrThrow({ where, include: { sets: { orderBy: { id: 'asc' } } } });
    const before = await read();
    const liveWorkout = { sessionId, exerciseId, setCount: count + 2, ready: s.mode !== 'pending' };
    const threadId = await H.mainOf();
    H.provider.reset();
    // The model may read the workout but stop before requesting a time edit.
    if (i === 10) H.provider.queue(H.tool('read_today_workout', {}), H.say('운동 화면에서 확인해 주세요.'));
    else H.provider.queue(
      H.tool('change_today', {
        kind: i === 4 ? 'swap' : i === 7 ? 'remove' : 'compound',
        minutes: null,
        exercise: null,
        with: null,
        focus: null,
        workout: null,
      }),
      H.say('아래에서 확인해 주세요.')
    );
    const r = await H.inLang('ko', () =>
      H.A.sendCoachMessage(s.q, null, {
        liveWorkout,
        threadId,
        requestId: randomUUID(),
        newThread: false,
        caps: H.CAPS,
      })
    );
    const cards = H.cardsOf(r);
    assert.deepEqual(before, await read());
    const c = cards[0];
    const race = ['race', 'endrace', 'changedSet', 'checkin', 'gear'].includes(s.mode ?? '');
    assert.equal(cards.length, s.edits || race ? 1 : 0, 'card ' + i);
    if (s.q === completed && count === 1) assert.match(H.replyOf(r) ?? '', /일치|확인/);
    if (!c) continue;
    assert.equal(c.liveSessionId, sessionId);
    if (s.budget) assert.ok(Number(c.lines[0].match(/→ (\d+)분/)?.[1]) <= s.budget);
    const mismatch = await H.inLang('ko', () =>
      H.A.applyCoachCard(H.idOf(r), c.id, {
        ...confirmOf(c),
        liveWorkout: { ...liveWorkout, exerciseId: 'elsewhere' },
      })
    );
    assert.ok('error' in mismatch);
    assert.deepEqual(before, await read());
    const apply = () =>
      H.inLang('ko', () => H.A.applyCoachCard(H.idOf(r), c.id, { ...confirmOf(c), liveWorkout }));
    if (s.mode === 'race') await log(exerciseId, 2);
    if (s.mode === 'endrace') await H.raw.trainingSession.update({ where, data: { status: 'FINISHED' } });
    if (s.mode === 'changedSet')
      await H.raw.userExerciseSet.updateMany({ where: { sessionId, exerciseId }, data: { weightKg: 55 } });
    if (s.mode === 'checkin') await H.raw.dailyCheckin.update({ where, data: { condition: 2 } });
    if (s.mode === 'gear') await H.raw.dailyTrainingSetup.update({ where, data: { availableEquipment: [] } });
    const expectedSchedule = s.mode === 'gear' ? await schedule() : original;
    const prev = await read();
    const result = await apply();
    const after = await read();
    assert.deepEqual(prev.sets, after.sets);
    assert.deepEqual(await schedule(), expectedSchedule);
    if (race) {
      assert.ok('error' in result);
      assert.deepEqual(prev, after);
      continue;
    }
    assert.ok('ok' in result, JSON.stringify(result));
    await apply();
    assert.deepEqual(after, await read());
    const frozen = readFrozenPlan(after.plan)!;
    const shown = await runExercises(id, frozen.exercises, date);
    assert.deepEqual(
      shown.map((x) => x.id),
      frozen.exercises.map((x) => x.id)
    );
    const ids = plan.exercises
      .map((e) => e.id)
      .concat([30, 31, 32, 33].map((i) => '99672396-0335-4fb8-beb1-d02d04b0ac' + i));
    const order = frozen.exercises.map((e) => ids.indexOf(e.id));
    assert.deepEqual(order.slice(0, 3), [0, 1, 2]);
    if (s.add.includes(8) && s.drop.includes(4) && !s.order.length)
      assert.deepEqual(order, [0, 1, 2, 3, 8, 5, 6]);
    for (const x of s.add) assert.ok(order.includes(x));
    for (const x of s.drop) assert.ok(!order.includes(x));
    for (const [a, b] of s.order) assert.equal(order.indexOf(a) + 1, order.indexOf(b));
    for (const [x, fields] of Object.entries(s.edits ?? {})) {
      const e = frozen.exercises.find((e) => e.id === ids[+x])!;
      const target = targetView(e, e.restSeconds ?? null, null, []).view.effective;
      const screen = shown.find((row) => row.id === e.id)?.target?.effective;
      assert.ok(screen);
      for (const [field, value] of Object.entries(fields)) {
        assert.equal(target[field as keyof typeof target], value);
        assert.equal(screen[field as keyof typeof screen], value);
      }
    }
  }
} finally {
  await H.closeDb();
}
console.log('Live workout checks passed', cases.length);
process.exit(0);
