import assert from 'node:assert/strict';
import * as H from './coach-v2-harness.mts';
const { raw, today, dbDate, provider } = H;
const { prepareTodayPlan } = await import('@/lib/training/today-plan');
const date = dbDate(today);
async function ask(thread: string, text: string, expected: RegExp) {
  provider.reset();
  provider.queue(H.say('예상하지 않은 외부 답변이에요.'));
  const r = await H.sendTo(thread, text);
  console.log(text, H.replyOf(r) ?? r);
  assert.match(H.replyOf(r) ?? '', expected);
  assert.equal(H.cardsOf(r).length, 0);
  assert.equal(provider.requests.length, 0);
  return H.replyOf(r)!;
}
async function generate(id: string, gear: string[]) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    mode: 'auto',
    own: '1',
    minutes: '60',
    sourceKind: 'weight',
    sourceFocus: 'upperPush',
  }))
    form.set(key, value);
  for (const g of gear) form.append('availableEquipment', g);
  const user = await raw.user.findUniqueOrThrow({ where: { id } });
  const op = await H.inLang('ko', () =>
    prepareTodayPlan({ ...user, nutritionProfile: null, pilot: true }, form)
  );
  assert.equal(op.kind, 'ready');
  const saved = await raw.$transaction(op.write);
  assert.ok('ok' in saved, JSON.stringify(saved));
  const row = await raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId: id } });
  const plan = row.plan as unknown as import('@/lib/report/daily-plan').DailyPlan;
  assert.ok(plan.decisionIndex);
  return plan;
}
function exercise(
  id: string,
  title: string,
  category: string,
  movementPattern: string | null,
  equipment: string[],
  bodyParts: string[],
  intensity: string
) {
  return {
    id,
    title,
    category,
    movementPattern,
    equipment,
    bodyParts,
    intensity,
    sets: 4,
    reps: 8,
    holdSeconds: null,
    perSide: false,
    restSeconds: 60,
    difficulty: '중급',
    description: '테스트',
  };
}
// prettier-ignore
const moves = {
  dbRow:exercise('0968eec9-5c6d-4d90-8b63-01b3f6384f62','덤벨 벤트오버 로우','상체 스트렝스','당기기',['덤벨'],['등', '견갑', '이두', '코어'],'중간'),
  row:exercise('f9a30be4-1c48-492f-9467-e9731c38ab0f','바벨 로우','상체 스트렝스','당기기',['바벨'],['견갑', '등', '이두'],'높음'),
  pullUp:exercise('ae14fc46-956e-4568-a70d-78df6d703466','풀업','상체 스트렝스','당기기',['철봉'],['견갑', '등', '이두', '손목·전완'],'높음'),
  curl:exercise('91d762a0-bfd1-4013-85d1-f605065c2aa2','덤벨 컬','상체 스트렝스','고립',['덤벨'],['이두', '팔꿈치'],'중간'),
  hammer:exercise('5fbf7e4f-28f4-472c-93e7-706377b1e5ca','덤벨 해머 컬','상체 스트렝스','고립',['덤벨'],['이두', '손목·전완', '팔꿈치'],'중간'),
  pushdown:exercise('85c334b4-50b3-45ba-830c-93b3308c2dc5','케이블 트라이셉스 푸시다운','상체 스트렝스','고립',['케이블'],['삼두', '팔꿈치'],'중간'),
  bench:exercise('cc1f99c3-c33b-495c-a0b0-02e1c0387121','벤치 프레스','상체 스트렝스','밀기',['바벨', '벤치'],['가슴', '삼두', '어깨'],'높음'),
  closePress:exercise('324ae715-2f02-4b31-ba40-525fe1ea48b2','클로즈그립 벤치 프레스','상체 스트렝스','밀기',['바벨', '벤치'],['삼두', '가슴', '어깨'],'높음'),
  press:exercise('d4ce2ed4-2092-4f9c-b321-31741963beff','싱글암 덤벨 숄더 프레스','상체 스트렝스','밀기',['덤벨'],['어깨', '삼두', '코어'],'중간'),
  deadBug:exercise('402d7bab-a25f-40cf-be66-46999ea41b9f','데드버그','코어',null,['맨몸'],['코어'],'낮음'),
  plank:exercise('c875882f-fae9-4a20-9bb3-5ba8ba1ccc5f','힙 외전 사이드 플랭크','코어',null,['맨몸'],['코어', '고관절', '햄스트링·둔근'],'낮음'),
  back:exercise('868d711f-84fb-42f3-8693-a1e02ac725e9','바벨 백 스쿼트','하체 스트렝스','스쿼트',['바벨'],['고관절', '햄스트링·둔근', '코어'],'높음'),
  step:exercise('3d7e1569-7ff4-4869-8da4-cf61a1566ed4','덤벨 스텝업','하체 스트렝스','런지',['덤벨'],['고관절', '햄스트링·둔근'],'중간'),
  dbBench:exercise('99672396-0335-4fb8-beb1-d02d04b0ac00','덤벨 벤치 프레스','상체 스트렝스','밀기',['덤벨', '벤치'],['가슴', '삼두', '어깨'],'높음'),
  triceps:exercise('9c3e9e11-ac5c-4fd5-803e-36c6aed65f83','덤벨 라잉 트라이셉스 익스텐션','상체 스트렝스','고립',['덤벨', '벤치'],['삼두', '팔꿈치'],'중간'),
};
try {
  await raw.exerciseVideo.createMany({ data: Object.values(moves) });
  const id = await H.seedAthlete();
  const profile = (limits: string[]) =>
    raw.coachProfile.updateMany({
      where: { userId: id },
      data: {
        answers: {
          priority: 'velocity',
          role: 'starter',
          days: [0, 1, 2, 3, 4],
          minutes: 60,
          limits,
        },
      },
    });
  await profile(['heavyLower']);
  await raw.user.update({ where: { id }, data: { trainingLevel: '중급' } });
  await H.asUser(id);
  await raw.dailyCheckin.create({
    data: {
      userId: id,
      date,
      shoulder: '정상',
      elbow: '정상',
      condition: 8,
      sleep: '보통',
      sleepQuality: 4,
      preferredParts: [],
    },
  });
  const thread = await H.mainOf();
  const gear = ['덤벨', '벤치'];
  await generate(id, gear);
  await ask(thread, '왜 무거운 하체가 안 나와?', /무거운 하체 운동/);
  await profile([]);
  await ask(thread, '오늘 바벨 백 스쿼트는 왜 빠졌어?', /무거운 하체 운동을 피/);
  await ask(thread, '바벨 로우가 왜 제외됐어?', /장비/);
  await ask(thread, '그게 제외된 이유가 장비야?', /바벨 로우.*장비/);
  const fresh = await generate(id, gear);
  await ask(thread, '그럼 그건 왜 빠졌어?', /어떤 운동/);
  await ask(thread, '왜 바벨 백 스쿼트가 안 나왔어?', /장비/);
  await ask(thread, '그럼 그건 왜 빠졌어?', /바벨 백 스쿼트.*장비/);
  await ask(thread, '오늘 스쿼트 왜 빠졌어?', /어떤 운동/);
  const before = await raw.dailyTrainingSetup.findFirstOrThrow({
    where: { userId: id },
  });
  const shown = Object.values(moves).find((e) =>
    fresh.picks.some((p) => p.exerciseId === e.id)
  )!;
  await ask(thread, shown.title + ' 왜 빠졌어?', /포함돼/);
  await ask(thread, '오늘 훈련 부하 어때?', /기록이 부족/);
  await ask(thread, '오늘 본운동 선정 기준 알려줘', /본운동을 고른 기준/);
  assert.ok(fresh.pinned?.ids.includes(moves.dbBench.id));
  await ask(thread, '덤벨 벤치 프레스를 왜 골랐어?', /반복하기로 정해/);
  await ask(thread, '그럼 그건 왜 골랐어?', /반복하기로/);
  await ask(thread, '아까 그 운동 추천 무게가 몇 kg이야?', /계산할 수 없/);
  await ask(thread, '왜 벤치 프레스 대신 덤벨 벤치 프레스를 골랐어?', /장비.*비교/);
  await ask(thread, '그럼 그건 왜 골랐어?', /어떤 운동을 고른 이유/);
  await ask(thread, '덤벨 벤치 프레스 추천 무게가 몇 kg이야?', /계산할 수 없/);
  assert.equal(await raw.trainingSession.count({ where: { userId: id, date } }), 0);
  const past = dbDate(H.day(1));
  const session = await raw.trainingSession.create({
    data: {
      userId: id,
      date: past,
      themeKey: 'lower',
      plan: {},
      status: 'DONE',
      endedAt: past,
    },
  });
  await raw.userExerciseSet.createMany({
    data: Array.from({ length: 6 }, (_, i) => ({
      userId: id,
      date: past,
      sessionId: session.id,
      exerciseId: moves.back.id,
      weightKg: 95,
      reps: 7,
      setNo: i + 1,
      rir: 1,
    })),
  });
  await ask(thread, '하체 부하 어때?', /어제 바벨 백 스쿼트/);
  await ask(thread, '하체 부하가 높아', /어제 바벨 백 스쿼트/);
  await H.log(id, 1, '불펜', 92, { intensity: 10, effortPct: 95 });
  const reply = await ask(thread, '투구 부하 알려줘', /92구.*95%/);
  assert.deepEqual(
    await raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId: id } }),
    before
  );
  provider.reset();
  provider.queue(H.say('안녕, 오늘도 반가워.'));
  await H.sendTo(thread, '안녕');
  assert.ok(provider.requests.length > 0);
  assert.ok(
    !H.sentToModel().includes('현재 기록 기준') && !H.sentToModel().includes(reply)
  );
  await raw.dailyCheckin.updateMany({
    where: { userId: id },
    data: { sleep: '부족', sleepQuality: 1, sleepHours: 4 },
  });
  const reduced = await generate(id, gear);
  assert.equal(reduced.volume?.intensityStep, -1);
  await raw.dailyCheckin.updateMany({
    where: { userId: id },
    data: { sleep: '보통', sleepQuality: 4, sleepHours: 8 },
  });
  const volume = await ask(thread, '오늘 운동 강도 왜 낮아?', /수면 부족/);
  assert.match(volume, /덤벨 벤치 프레스 4세트 → 3세트/);
  assert.doesNotMatch(volume, /투구 부하/);
  await raw.analysisConsent.updateMany({
    where: { userId: id, purpose: 'health' },
    data: { revokedAt: new Date() },
  });
  await ask(thread, '오늘 강도가 왜 낮아?', /동의/);
  const second = await H.seedAthlete();
  const thread2 = await H.mainOf();
  await ask(thread2, '바벨 백 스쿼트 왜 빠졌어?', /오늘 만든 운동이 없/);
  await ask(thread2, '투구 부하 확인해줘', /기록이 부족/);
  const third = await H.seedAthlete({ health: false });
  await ask(await H.mainOf(), '오늘 운동 강도 왜 낮아?', /동의/);
  const { dailyStartPlan } = await import('@/lib/workout/daily-start-plan');
  const { loadTodayCore } = await import('@/lib/report/today-data');
  const { appNow } = await import('@/lib/clock');
  const { weightLine } = await import('@/lib/coach/weight-decision');
  const { suggestFreeWeight } = await import('@/lib/workout/free-weight');
  const athlete = await H.seedAthlete();
  await raw.coachProfile.updateMany({
    where: { userId: athlete },
    data: {
      answers: {
        priority: 'velocity',
        role: 'starter',
        days: [0, 1, 2, 3, 4],
        minutes: 60,
      },
    },
  });
  const user = await raw.user.update({
    where: { id: athlete },
    data: { trainingLevel: '중급' },
  });
  await H.asUser(athlete);
  await raw.dailyCheckin.create({
    data: {
      userId: athlete,
      date,
      shoulder: '정상',
      elbow: '정상',
      condition: 8,
      sleep: '보통',
      sleepQuality: 4,
      preferredParts: [],
    },
  });
  await generate(athlete, gear);
  const askWeight = await H.mainOf();
  const preview = () =>
    H.inLang('ko', async () =>
      dailyStartPlan(athlete, await loadTodayCore(user, appNow()), null)
    );
  const first = (await preview())!;
  const bench = first.exercises.find((e) => e.id === moves.dbBench.id)!;
  assert.ok(bench?.needsWeight && bench.plannedSets && bench.plannedReps);
  const prevSession = await raw.trainingSession.create({
    data: {
      userId: athlete,
      date: past,
      themeKey: 'upper',
      plan: JSON.parse(JSON.stringify(first)),
      status: 'DONE',
      endedAt: past,
    },
  });
  await raw.userExerciseSet.createMany({
    data: Array.from({ length: bench.plannedSets }, (_, i) => ({
      userId: athlete,
      date: past,
      sessionId: prevSession.id,
      exerciseId: bench.id,
      weightKg: 20,
      reps: bench.plannedReps,
      setNo: i + 1,
      rir: 3,
    })),
  });
  const weighed = (await preview())!;
  const chosen = weighed.exercises.find((e) => e.id === bench.id)!;
  console.log(
    'bench',
    chosen.plannedSets,
    chosen.plannedReps,
    chosen.suggestedKg,
    chosen.suggestNote
  );
  assert.ok(chosen.suggestedKg && chosen.suggestedKg > 20 && chosen.suggestNote);
  const read = await ask(
    askWeight,
    '덤벨 벤치 프레스 추천 중량은 왜 이렇게 나왔어?',
    /지금 시작하면.*22kg/
  );
  assert.ok(
    read.includes(chosen.suggestedKg + 'kg') && read.includes(chosen.suggestNote)
  );
  assert.equal(
    await raw.trainingSession.count({ where: { userId: athlete, date } }),
    0
  );
  const opened = {
    ...weighed,
    exercises: weighed.exercises.map((e) =>
      e.id === bench.id
        ? { ...e, userTarget: { kg: 17, at: new Date().toISOString() } }
        : e
    ),
  };
  const active = await raw.trainingSession.create({
    data: {
      userId: athlete,
      date,
      themeKey: 'upper',
      plan: JSON.parse(JSON.stringify(opened)),
    },
  });
  await raw.userExerciseSet.updateMany({
    where: { userId: athlete, sessionId: prevSession.id },
    data: { weightKg: 9 },
  });
  await ask(askWeight, '그 운동 추천 무게가 몇 kg이야?', /어떤 운동/);
  const frozen = await ask(
    askWeight,
    '덤벨 벤치 프레스는 왜 17kg이야?',
    /^직접 정한 목표는 한 손에 17kg/
  );
  assert.ok(
    frozen.includes(chosen.suggestedKg + 'kg') && !frozen.includes(chosen.suggestNote)
  );
  assert.equal(
    (
      await raw.trainingSession.findUniqueOrThrow({ where: { id: active.id } })
    ).updatedAt.getTime(),
    active.updatedAt.getTime()
  );
  await ask(askWeight, '그럼 왜 2kg 올린 거야?', /20kg.*2kg 올렸어요.*\n.*22kg/);
  await ask(
    askWeight,
    '그럼 내가 정한 무게는 몇 kg이었지?',
    /^직접 정한 목표는 한 손에 17kg이에요\.$/
  );
  await ask(
    askWeight,
    '그럼 22kg이 내가 고른 무게야?',
    /^직접 정한 목표는 한 손에 17kg.*\n.*22kg/
  );
  await ask(askWeight, '그 운동 얼마로 하라고 했지?', /22kg.*\n.*17kg/);
  await ask(askWeight, '그럼 왜 올렸어?', /20kg.*2kg 올렸어요/);
  await ask(askWeight, '아까 그거 왜 17kg이야?', /^직접 정한 목표는 한 손에 17kg/);
  await ask(askWeight, '그럼 추천 무게는?', /^추천 무게는 한 손에 22kg/);
  await ask(
    askWeight,
    '그럼 내가 정한 무게는?',
    /^직접 정한 목표는 한 손에 17kg이에요\.$/
  );
  const other = await raw.coachThread.create({
    data: {
      id: crypto.randomUUID(),
      userId: athlete,
      title: '다른 대화',
      kind: 'chat',
    },
  });
  await ask(other.id, '그 운동 추천 무게가 몇 kg이야?', /어떤 운동/);
  await ask(askWeight, '그 운동 추천 무게가 몇 kg이야?', /22kg/);
  provider.reset();
  provider.queue(H.say('반가워요.'));
  await H.sendTo(askWeight, '안녕');
  assert.ok(
    provider.requests.length > 0 &&
      !H.sentToModel().includes('trainingFocus') &&
      !H.sentToModel().includes(frozen)
  );
  await ask(askWeight, '그 운동 추천 무게가 몇 kg이야?', /어떤 운동/);

  const previous = await ask(
    askWeight,
    '덤벨 벤치 프레스 추천 무게가 몇 kg이야?',
    /22kg/
  );
  await raw.coachMessage.updateMany({
    where: { threadId: askWeight, role: 'coach' },
    data: { createdAt: new Date(Date.now() - 20 * 60_000) },
  });
  assert.ok(previous);
  await ask(askWeight, '그 운동 추천 무게가 몇 kg이야?', /어떤 운동/);

  const requests = [
    ['덤벨 벤치 프레스 추천 무게가 몇 kg이야?', /22kg.*\n.*17kg/],
    [
      '덤벨 벤치 프레스 내 목표 무게가 몇 kg이야?',
      /^직접 정한 목표는 한 손에 17kg[^.]*\.$/,
    ],
    ['덤벨 벤치 프레스 왜 2kg 올렸어?', /20kg.*2kg 올렸.*\n.*22kg/],
    ['덤벨 벤치 프레스를 왜 골랐어?', /반복하기로/],
  ] as const;
  for (const coach of ['ai', 'kang', 'park', 'choi']) {
    for (const speech of ['polite', 'casual']) {
      await raw.coachProfile.updateMany({
        where: { userId: athlete },
        data: { style: { v: 1, coach, speech: { [coach]: speech } } },
      });
      for (const [q, expected] of requests) {
        const answer = await ask(askWeight, q, expected);
        if (speech === 'casual') assert.doesNotMatch(answer, /요[.!?]/);
        else assert.match(answer, /요\.$/);
      }
    }
  }
  console.log('PASS 32 dialogue variants');
  const changedPlan = {
    ...opened,
    exercises: opened.exercises.filter((e) => e.id !== bench.id),
  };
  await raw.trainingSession.update({
    where: { id: active.id },
    data: { plan: JSON.parse(JSON.stringify(changedPlan)) },
  });
  await ask(askWeight, '그 운동 추천 무게가 몇 kg이야?', /어떤 운동/);
  const pastWorkout = {
    date: H.day(1),
    plannedSets: 3,
    plannedReps: 6,
    rir: 3,
    sets: Array.from({ length: 3 }, () => ({ weightKg: 20, reps: 6 })),
  };
  const base = {
    todayKey: today,
    equipment: ['덤벨'],
    bigLower: false,
    plannedSets: 3,
    plannedReps: 6,
    last: pastWorkout,
  };
  let branches = 0;
  for (const test of [
    base,
    { ...base, hold: true },
    { ...base, cautious: true },
    { ...base, holdProgress: '오늘은 지금 무게를 유지해요.' },
    { ...base, last: { ...pastWorkout, rir: 0 } },
    { ...base, last: { ...pastWorkout, date: H.day(10) } },
    { ...base, last: { ...pastWorkout, sets: [{ weightKg: 20, reps: 2 }] } },
    {
      ...base,
      last: {
        ...pastWorkout,
        sets: pastWorkout.sets.map((s) => ({ ...s, weightKg: 5 })),
      },
    },
    { ...base, prev: { ...pastWorkout, date: H.day(3) } },
  ]) {
    const rec = suggestFreeWeight(test)!;
    assert.ok(rec);
    const line = weightLine(
      { ...bench, suggestedKg: rec.kg, suggestNote: rec.note },
      false,
      false
    );
    assert.ok(line.includes(rec.kg + 'kg') && line.includes(rec.note), line);
    branches++;
  }
  assert.match(
    weightLine({ ...bench, suggestedKg: 20, suggestNote: null }, false, false),
    /근거는 남아 있지/
  );
  assert.match(
    weightLine(
      { ...bench, suggestedKg: 20, userTarget: { kg: 25, at: '' } },
      false,
      true
    ),
    /보류/
  );
  console.log(
    'PASS isolated athletes',
    id,
    second,
    third,
    athlete,
    'weight notes',
    branches
  );
} finally {
  await H.closeDb();
}
// The PGlite WASM runtime sets its own shutdown status after disconnect.
process.exit(0);
