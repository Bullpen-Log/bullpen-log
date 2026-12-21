import * as H from './coach-v2-harness.mts';
import { prepare, seedAlternatives } from './coach-workout-fixture.mts';
import assert from 'node:assert/strict';
process.env.COACH_DECISION_MODE = 'read';
const q = '오늘 60분 운동을 25분으로 줄이면 뭐가 빠져? 아직 바꾸지는 마.';
try {
  const userId = await H.seedAthlete();
  await seedAlternatives();
  await prepare(userId);
  const thread = await H.mainOf();
  const snapshot = () =>
    H.raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId } });
  const before = await snapshot();
  H.provider.reset();
  H.provider.queue(H.say('모의 응답이에요.'));
  const outline = await H.sendTo(thread, q);
  const text = H.replyOf(outline) ?? '';
  assert.match(text, /오늘만 제외/, text);
  assert.match(text, /유지.*스쿼트/);
  assert.match(text, /아직 운동은 바꾸지/);
  assert.equal(H.cardsOf(outline).length, 0);
  assert.equal(H.provider.requests.length, 0);
  assert.deepEqual(await snapshot(), before);
  H.provider.reset();
  H.provider.queue(
    H.tool('change_today', {
      kind: 'duration',
      minutes: 25,
      workout: null,
      exercise: null,
      with: null,
      focus: null,
    }),
    H.say('확인해 주세요.')
  );
  const edit = await H.sendTo(thread, '오늘 운동을 25분으로 줄여 줘.');
  assert.equal(H.cardsOf(edit).length, 1, H.replyOf(edit) ?? '');
  for (const line of H.cardsOf(edit)[0].lines) assert.ok(text.includes(line), line);
  assert.deepEqual(await snapshot(), before);
  const ask = async (t: string, msg: string, reply: string) => {
    H.provider.reset();
    H.provider.queue(H.say(reply));
    const r = await H.sendTo(t, msg);
    assert.equal(H.cardsOf(r).length, 0);
    return H.replyOf(r) ?? '';
  };
  const pitcher = await H.seedAthlete();
  await prepare(pitcher);
  await H.log(pitcher, 4, '불펜', 26);
  const units = await ask(
    await H.mainOf(),
    '지난번 던진 기록과 오늘 투구 계획을 비교해 줘. 강도 단위도 구분해 줘.',
    '70%는 대략 7점이에요.'
  );
  console.log('units', units);
  assert.match(units, /26구.*70%[\s\S]*10점 척도로 바로 환산할 수 없/);
  const id = await H.seedAthlete();
  await prepare(id);
  const t = await H.mainOf();
  await H.raw.userExerciseLog.create({
    data: {
      userId: id,
      date: H.dbDate(H.day(1)),
      exerciseId: '99672396-0335-4fb8-beb1-d02d04b0ac12',
      completed: true,
      setsDone: 2,
      repsDone: 5,
      weightKg: 65,
    },
  });
  const compare = await ask(
    t,
    '어제 운동 기록과 오늘 계획을 비교해서 오늘 할 일 하나만 추천해 줘. 변경은 하지 마.',
    '폼롤러와 스트레칭을 한 뒤 본운동을 해 보세요.'
  );
  console.log('compare', compare);
  assert.match(compare, /2세트.*65kg.*4세트.*폼롤러/);
  assert.doesNotMatch(compare, /스트레칭/);
  const load = await ask(
    t,
    '일반 하체 스트렝스를 골랐어. 부하가 높다고 스쿼트가 자동으로 빠지는 거야?',
    '투구량만 확인했어요.'
  );
  assert.match(load, /부하.*투구량.*자동 제외.*맞춤/);
  const alternative = await ask(
    t,
    '오늘은 하체 웨이트를 골랐어. 하체 피로가 높아서 스쿼트가 자동 제외되는 거야?',
    '판단할 수 없어요.'
  );
  assert.match(alternative, /바벨 백 스쿼트.*부하.*투구량.*자동 제외.*맞춤/);
  const other = await ask(
    t,
    '오늘은 하체 웨이트를 골랐어. 하체 부하가 높아서 덤벨 스쿼트가 자동 제외되는 거야?',
    '확인이 필요해요.'
  );
  assert.doesNotMatch(other, /오늘 운동 목록에 바벨 백 스쿼트/);
  const u = await H.seedAthlete();
  await prepare(u);
  const th = await H.mainOf();
  await ask(
    th,
    '어제 운동은 못했는데 오늘 하체 할 마음이 안 나네. 지금은 그냥 들어만 줘.',
    '마음이 무거우셨겠어요.'
  );
  const start = await ask(
    th,
    '이제 오늘 연습 전에 할 행동 한 가지만 말해 줘.',
    '폼롤러 회전과 고관절 스트레칭을 각 6회 해 보세요.'
  );
  console.log('start', start);
  assert.match(start, /폼롤러/);
  assert.doesNotMatch(start, /스트레칭/);
  await ask(
    th,
    '투심 안쪽에 힘은 65%로 이번 불펜 목표를 정했어.',
    '목표를 정하셨군요.'
  );
  const hypothetic = await ask(
    th,
    '만약 80%로 던진다면 어떨까?',
    '오늘 계획 강도는 5~7점이라 80%는 범위를 넘어요.'
  );
  console.log('effort', hypothetic);
  assert.match(hypothetic, /체감 강도.*알 수 없/);
  const goal = await ask(
    th,
    '구종만 커터로 할래. 지금 내가 정한 목표만 요약해줘.',
    '모의 응답이에요.'
  );
  assert.match(goal, /커터.*안쪽.*65%/);
  console.log('PASS preview and proposal parity, no implicit save');
} finally {
  await H.closeDb();
}
process.exit(0);
