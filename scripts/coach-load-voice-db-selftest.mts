import assert from 'node:assert/strict';
import * as H from './coach-v2-harness.mts';
import { prepare, seedAlternatives } from './coach-workout-fixture.mts';
const prompt =
  '오늘 훈련 부하와 운동을 고른 이유를 비교해 줘. 기록이 부족하면 어디까지 알 수 있는지 말해 줘.';
const missing =
  '최근 7일 투구 기록과 운동 힘듦 기록이 없어서, 지금까지 쌓인 부하는 기록상 0이에요.';
const advice = '경기 전에는 평소에 먹어 본 음식을 고르세요.';
try {
  await seedAlternatives();
  for (const state of ['missing', 'logged', 'withdrawn']) {
    const id = await H.seedAthlete({ health: state !== 'withdrawn' });
    await prepare(id);
    if (state === 'logged') await H.log(id, 2, '불펜', 26);
    const t = await H.mainOf();
    const snapshot = () =>
      H.raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId: id } });
    const before = await snapshot();
    H.provider.reset();
    H.provider.queue(H.say(state === 'missing' ? missing : '기록을 더 확인해야 해요.'));
    const r = await H.sendTo(t, prompt);
    assert.equal(H.cardsOf(r).length, 0);
    const context = H.sentToModel();
    assert.doesNotMatch(context, /까닭: test/i);
    const detail = /최근 7일의 투구 기록과 운동 힘듦 값이 모두 없다/;
    if (state === 'missing') {
      assert.match(context, detail);
      assert.match(context, /오늘 운동의 선정 이유가 기록되지 않았다/);
      assert.match(H.replyOf(r) ?? '', /부하는 판단하기 어려워요/);
      assert.doesNotMatch(H.replyOf(r) ?? '', /0이에요/);
    } else assert.doesNotMatch(context, detail);
    if (state === 'withdrawn')
      assert.doesNotMatch(context, /오늘 운동의 선정 이유가 기록되지 않았다/);
    assert.deepEqual(await snapshot(), before);
  }
  await H.seedAthlete();
  const th = await H.mainOf();
  H.provider.reset();
  H.provider.queue(H.say('앱 노트 기준으로는 ' + advice));
  const r = await H.sendTo(th, '경기 전 어떤 음식을 먹을까?');
  assert.equal(H.replyOf(r), advice);
  console.log(
    'PASS persisted record, absence, consent, model inputs and on-screen wording'
  );
} finally {
  await H.closeDb();
}
process.exit(0);
