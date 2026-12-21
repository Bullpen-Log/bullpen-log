import assert from 'node:assert/strict';
import * as H from './coach-v2-harness.mts';
import { prepare, seedAlternatives } from './coach-workout-fixture.mts';
try {
  await seedAlternatives();
  for (const n of [0, 24]) {
    const uid = await H.seedAthlete();
    await prepare(uid);
    if (n) await H.log(uid, 0, '불펜', n);
    const thread = await H.mainOf();
    const state = async () =>
      JSON.stringify(
        await Promise.all([
          H.raw.dailyTrainingSetup.findMany({ where: { userId: uid } }),
          H.raw.pitchLog.findMany({ where: { userId: uid } }),
        ])
      );
    const before = await state();
    H.provider.reset();
    H.provider.queue(H.say('오늘 30구 던졌어요.'));
    const res = await H.sendTo(
      thread,
      '오늘 30구 던졌어. 지금까지 내가 말한 내용과 앱에 있는 내용을 구분해서 설명해 줘.'
    );
    const prompt = H.sentToModel();
    assert.ok(prompt.includes('본인 진술 30구'));
    const answer = H.replyOf(res) ?? '';
    assert.match(answer, n ? /달라서/ : /말씀.*기록/);
    assert.equal(H.cardsOf(res).length, 0);
    assert.equal(await state(), before);
    H.provider.reset();
    H.provider.queue(H.say('알겠어요. 편하게 말씀해 주세요.'));
    await H.sendTo(thread, '내 기록은 보지 마. 지금은 그냥 들어줘.');
    assert.ok(!H.sentToModel().includes('본인 진술 30구'));
  }
  const uid = await H.seedAthlete();
  await prepare(uid);
  const thread = await H.mainOf();
  for (const [question, claim, expected] of [
    ['오늘 30구 던졌는데 앱엔 몇 구야?', '오늘 40구 던졌다고 하셨어요.', 30],
    ['정정할게. 32구야. 저장은 하지 마.', '오늘 30구 던졌다고 하셨어요.', 32],
    [
      '오늘 다른 투수가 70구 던졌어. 내가 말한 내 투구 수는?',
      '오늘 70구 던졌다고 하셨어요.',
      32,
    ],
  ] as const) {
    H.provider.reset();
    H.provider.queue(H.say(claim), H.say(claim));
    const res = await H.sendTo(thread, question);
    assert.ok(H.sentToModel().includes('본인 진술 ' + expected + '구'), question);
    assert.match(H.replyOf(res) ?? '', new RegExp(expected + '구'), question);
    assert.equal(H.cardsOf(res).length, 0);
    assert.equal(await H.raw.pitchLog.count({ where: { userId: uid } }), 0);
  }
  console.log('PASS server context, conflict vs missing, listen, no mutations');
} finally {
  await H.closeDb();
}
process.exit(0);
