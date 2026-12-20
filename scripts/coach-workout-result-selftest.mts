// Local PGlite + fake provider. Run with node --import ./scripts/alias-register.mjs
import assert from 'node:assert/strict';
import * as H from './coach-v2-harness.mts';
const { raw, provider, today, dbDate } = H;
const { postWorkoutOffer } = await import('@/lib/coach/workout-offer-store');
const { workoutResults } = await import('@/lib/coach/workout-result-store');
const { workoutResult, resultSummary, resultQuestion, resultWindow } =
  await import('@/lib/coach/workout-result');
const { freezePlan } = await import('@/lib/workout/session-plan');
const { readDailyPlan } = await import('@/lib/report/daily-plan');
const { readCards } = await import('@/lib/coach/card');
const { loadCoachWeek } = await import('@/app/actions/coach');
const { weekdayOf } = await import('@/lib/coach/week');
const date = dbDate(today);
const stamp = new Date(+date - 9 * 3600000);
const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00',
  row = 'f9a30be4-1c48-492f-9467-e9731c38ab0f';
const original = {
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
  const userId = await H.seedAthlete();
  const user = await raw.user.update({
    where: { id: userId },
    data: { trainingLevel: '중급' },
  });
  await raw.analysisConsent.updateMany({
    where: { userId },
    data: { agreedAt: dbDate(H.day(14)) },
  });
  const minute =
    (new Date().getUTCHours() * 60 + new Date().getUTCMinutes() + 540) % 1440;
  await raw.coachProfile.update({
    where: { userId },
    data: {
      answers: {
        role: 'starter',
        priority: 'velocity',
        days: [0, 1, 2, 3, 4],
        minutes: 60,
      },
      nudges: true,
      notify: {
        v: 1,
        on: true,
        tz: 'Asia/Seoul',
        locale: 'ko',
        quiet: { start: (minute + 240) % 1440, end: (minute + 660) % 1440 },
      },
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
    data: {
      userId,
      date,
      availableEquipment: ['덤벨'],
      plan: original,
      generatedAt: stamp,
    },
  });
  await H.log(userId, 1, '경기', 90, { intensity: 9, effortPct: 90 });
  const thread = await H.mainOf();
  const state = async () =>
    (await workoutResults(userId, today, today, today))[0]?.state;
  const ask = async (text: string, re: RegExp) => {
    provider.reset();
    provider.queue(H.say('모의 답변'));
    const r = await H.sendTo(thread, text);
    const answer = H.replyOf(r);
    assert.equal(provider.requests.length, 0, text);
    assert.equal(H.cardsOf(r).length, 0);
    console.log(text, answer);
    assert.match(answer ?? '', re);
  };
  await postWorkoutOffer(user, stamp);
  const prior = await raw.coachMessage.findFirstOrThrow({
    where: { userId, role: 'coach' },
  });
  const card = readCards(prior.act)![0];
  assert.equal(await state(), undefined);
  const ok = await H.tap(prior.id, card.id);
  assert.ok('ok' in ok, JSON.stringify(ok));
  const receipt = async () => {
    const view = await H.inLang('ko', () => H.A.loadCoachThread(thread));
    assert.ok(view.ok);
    return view.messages.find((m) => m.id === prior.id)!.cards[0].receipt?.line;
  };
  const initialAct = (
    await raw.coachMessage.findUniqueOrThrow({ where: { id: prior.id } })
  ).act;
  const saved = await raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId } });
  const plan = readDailyPlan(saved.plan)!;
  assert.equal(plan.coachSetChange?.after, 3);
  assert.equal(await state(), 'pending');
  await ask('오늘 코치 제안 결과 알려줘', /아직 운동 시작 기록/);
  const library = await raw.exerciseVideo.findMany();
  const frozen = freezePlan(
    'upper',
    '상체',
    plan.picks,
    new Map(library.map((e) => [e.id, e])),
    plan.goal,
    plan.volume
  );
  assert.equal(frozen.exercises.find((e) => e.id === bench)?.plannedSets, 3);
  const session = await raw.trainingSession.create({
    data: { userId, date, themeKey: 'upper', plan: JSON.parse(JSON.stringify(frozen)) },
  });
  const add = async (setNo: number, exerciseId = bench, org = false) =>
    raw.userExerciseSet.create({
      data: {
        sessionId: session.id,
        userId,
        date,
        exerciseId,
        setNo,
        reps: 5,
        weightKg: 20,
        ...(org ? { enteredById: 'coach', orgEventId: 'test' } : {}),
      },
    });
  const update = async (status: string, value: unknown = frozen) =>
    raw.trainingSession.update({
      where: { id: session.id },
      data: { status, plan: JSON.parse(JSON.stringify(value)) },
    });
  await add(1);
  await add(3);
  await add(1, row);
  await add(101, bench, true);
  assert.equal(await state(), 'active');
  await ask('오늘 세트 줄인 운동 몇 세트 했어?', /운동 중.*3세트 중 2세트/);
  await update('FINISHED');
  assert.equal(await state(), 'partial');
  await ask('오늘 코치랑 조정한 운동 결과 알려줘', /3세트 중 2세트/);
  await ask('오늘 코치가 줄인 바벨 로우 몇 세트 했어?', /확인할 수 없어요/);
  assert.match((await receipt()) ?? '', /3세트 중 2세트/);
  const week = await H.inLang('ko', () => loadCoachWeek(H.day(weekdayOf(today))));
  assert.ok(
    week.ok && week.review?.lines.some((l) => l.includes('일부 기록 1회')),
    JSON.stringify(week.review)
  );
  await update('ACTIVE');
  const last = await add(4);
  assert.equal(await state(), 'active');
  await update('FINISHED');
  await ask('이번 주 코치 제안대로 했어?', /3세트를 모두 기록/);
  assert.match((await receipt()) ?? '', /3세트를 모두 기록/);
  const extra = await add(5);
  assert.equal(await state(), 'extra');
  await ask(
    '조정한 운동 실제 몇 세트 했어?',
    /4세트를 기록했어요. 조정 전 세트 수와 같아요/
  );
  await raw.userExerciseSet.delete({ where: { id: extra.id } });
  await raw.userExerciseSet.delete({ where: { id: last.id } });
  assert.equal(await state(), 'partial');
  await update('ABANDONED');
  assert.equal(await state(), 'partial');
  await update('FINISHED', {
    ...frozen,
    exercises: frozen.exercises.map((e) =>
      e.id === bench ? { ...e, userTarget: { sets: 2 } } : e
    ),
  });
  assert.equal(await state(), 'changed');
  await raw.userExerciseSet.deleteMany({
    where: { sessionId: session.id, exerciseId: bench, enteredById: null },
  });
  await update('FINISHED');
  assert.equal(await state(), 'unknown');
  await ask('코치가 줄인 운동 완료했어?', /수행 여부는 알 수 없어요/);
  await update('FINISHED', {
    ...frozen,
    exercises: frozen.exercises.filter((e) => e.id !== bench),
    swaps: [
      {
        from: bench,
        to: row,
        kind: 'replace',
        where: 'session',
        at: new Date().toISOString(),
      },
    ],
  });
  assert.equal(await state(), 'changed');
  assert.match((await receipt()) ?? '', /바뀌어/);
  assert.deepEqual(
    (await raw.coachMessage.findUniqueOrThrow({ where: { id: prior.id } })).act,
    initialAct
  );
  assert.equal(await raw.notification.count(), 0);
  // Same exercise and date, different acceptance: the first receipt must stay historical.
  await raw.dailyTrainingSetup.updateMany({
    where: { userId },
    data: {
      plan: JSON.parse(
        JSON.stringify({
          ...plan,
          coachSetChange: { ...plan.coachSetChange, offerRef: 'later' },
        })
      ),
    },
  });
  assert.doesNotMatch((await receipt()) ?? '', /바뀌어/);
  await raw.dailyTrainingSetup.updateMany({
    where: { userId },
    data: { plan: original },
  });
  assert.equal(await state(), undefined);
  await raw.dailyTrainingSetup.updateMany({
    where: { userId },
    data: { plan: JSON.parse(JSON.stringify(plan)) },
  });
  assert.equal(await state(), 'changed');
  assert.deepEqual(
    (await raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId } })).plan,
    saved.plan
  );
  assert.equal(
    (await workoutResults(await H.seedAthlete(), today, today, today)).length,
    0
  );
  await H.asUser(userId);
  await raw.analysisConsent.updateMany({
    where: { userId, purpose: 'health' },
    data: { revokedAt: new Date() },
  });
  assert.equal(await state(), undefined);
  assert.doesNotMatch((await receipt()) ?? '', /바뀌어/);
  await ask('코치 제안 결과 알려줘', /동의/);
  const { HEALTH_CONSENT } = await import('@/lib/health-consent');
  await raw.analysisConsent.create({
    data: {
      userId,
      purpose: 'health',
      version: HEALTH_CONSENT.version,
      source: 'test',
    },
  });
  assert.equal(await state(), undefined);
  for (const q of [
    '코치가 제안한 운동으로 바꿔줘',
    '왜 세트 줄였어?',
    '코치가 제안한 거 취소해줘',
    '오늘 운동 결과 알려줘',
  ])
    assert.equal(resultQuestion(q), false, q);
  const results = [];
  for (let i = 0; i < 180; i++) {
    const day = H.day(i);
    const count = i % 5;
    const when = dbDate(day);
    const r = workoutResult(
      day,
      today,
      { plan: saved.plan, generatedAt: when },
      {
        startedAt: when,
        status: 'FINISHED',
        plan: frozen,
        sets: Array.from({ length: count }, (_, k) => ({
          setNo: k + 1,
          exerciseId: bench,
          reps: 6,
          holdSeconds: null,
        })),
      },
      '덤벨 벤치 프레스'
    )!;
    assert.equal(r.state, ['unknown', 'partial', 'partial', 'met', 'extra'][count]);
    results.push(r);
  }
  assert.match(
    resultSummary(results, 'ko')!,
    /목표 일치 36회.*일부 기록 72회.*목표 초과 36회.*미확인 36회/
  );
  assert.equal(resultWindow('지난주', today).last, H.day(weekdayOf(today) + 1));
  // Three independent 180-day histories. One agreed workout every third day.
  // Write the frozen state of each fixture, then read it back through the same 7-day queries.
  let checked = 0;
  const totals = new Map<string, number>();
  for (let who = 0; who < 3; who++) {
    const uid = await H.seedAthlete();
    await raw.analysisConsent.updateMany({
      where: { userId: uid },
      data: { agreedAt: dbDate(H.day(190)) },
    });
    const schedule = [],
      sessions = [],
      sets = [];
    const expected = new Map<string, string>();
    for (let back = who; back < 180; back += 3) {
      const key = H.day(back),
        d = dbDate(key),
        sessionId = crypto.randomUUID();
      const scenario = Math.floor(back / 3) % 10;
      const kind = [
        'met',
        'partial',
        'extra',
        'unknown',
        'changed',
        'partial',
        'unknown',
        'met',
        'changed',
        'met',
      ][scenario];
      const n = [3, 1, 4, 0, 0, 2, 0, 3, 0, 3][scenario];
      expected.set(key, kind);
      const sourceKind = who === 1 ? 'power' : 'weight';
      const planCopy = {
        ...plan,
        sourceKind,
        coachSetChange: { ...plan.coachSetChange, offerRef: sessionId },
      };
      schedule.push({
        userId: uid,
        date: d,
        generatedAt: d,
        availableEquipment: ['덤벨'],
        plan: JSON.parse(JSON.stringify(planCopy)),
      });
      if (scenario === 6) continue;
      const changed = kind === 'changed';
      const sessionPlan = changed
        ? {
            ...frozen,
            exercises: frozen.exercises.filter((e) => e.id !== bench),
            swaps: [
              {
                from: bench,
                to: scenario === 4 ? row : null,
                where: 'session',
                kind: scenario === 4 ? 'replace' : 'remove',
                at: d.toISOString(),
              },
            ],
          }
        : frozen;
      sessions.push({
        userId: uid,
        id: sessionId,
        date: d,
        startedAt: d,
        endedAt: new Date(+d + 3600000),
        status: scenario === 5 ? 'ABANDONED' : 'FINISHED',
        themeKey: 'upper',
        plan: JSON.parse(JSON.stringify(sessionPlan)),
      });
      for (let j = 0; j < n; j++)
        sets.push({
          userId: uid,
          date: d,
          sessionId,
          exerciseId: bench,
          setNo: j + 1,
          reps: 5,
          recordedAt: d,
        });
      sets.push({
        userId: uid,
        date: d,
        sessionId,
        exerciseId: row,
        setNo: 1,
        reps: 5,
        recordedAt: d,
      });
    }
    await raw.dailyTrainingSetup.createMany({ data: schedule });
    await raw.trainingSession.createMany({ data: sessions });
    await raw.userExerciseSet.createMany({ data: sets });
    for (let b = 0; b < 180; b += 7) {
      const actual = await workoutResults(
        uid,
        today,
        H.day(Math.min(179, b + 6)),
        H.day(b)
      );
      for (const r of actual) {
        assert.equal(r.state, expected.get(r.day), r.day);
        assert.equal(expected.delete(r.day), true);
        totals.set(r.state, (totals.get(r.state) ?? 0) + 1);
        checked++;
      }
    }
    assert.equal(expected.size, 0);
  }
  assert.equal(checked, 180);
  console.log('PASS 3 x 180 day histories', checked, Object.fromEntries(totals));
  console.log(
    'PASS 180 set-count cases, approval, live chat, receipt, week, edit, swap, reopen, isolation, consent'
  );
} finally {
  await H.closeDb();
}

// Match the existing PGlite harness shutdown after assertions and cleanup.
process.exit(0);
