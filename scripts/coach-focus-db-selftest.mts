import assert from 'node:assert/strict';
import * as H from './coach-v2-harness.mts';
process.env.COACH_MEMORY = 'on';
const M = await import('@/app/actions/coach-memory');
const db = await import('@/lib/coach/memory-db');
const { raw, provider, sendTo, cardsOf, idOf, replyOf, tap } = H;
try {
  const userId = await H.seedAthlete();
  const main = await H.mainOf();
  const workout = async () =>
    JSON.stringify(
      await Promise.all([
        raw.coachWeek.findMany({ where: { userId } }),
        raw.dailyTrainingSetup.findMany({ where: { userId } }),
        raw.coachGoal.findMany({ where: { userId } }),
        raw.userExerciseLog.findMany({ where: { userId } }),
      ])
    );
  const start = await workout();
  const say = async (q: string, first = false) => {
    provider.reset();
    provider.queue(H.say('일반 대화예요.'));
    const result = await sendTo(main, q, {
      caps: first ? [...H.CAPS, 'first-session'] : H.CAPS,
    });
    console.log(
      q,
      replyOf(result),
      cardsOf(result).map((x) => x.title)
    );
    return result;
  };
  const preview = async (q: string) => {
    const old = await db.memoriesOf(raw, userId);
    const r = await say(q);
    assert.deepEqual(await db.memoriesOf(raw, userId), old);
    assert.equal(cardsOf(r).length, 1, q);
    assert.equal(cardsOf(r)[0].tool, 'memory');
    return () => tap(idOf(r), cardsOf(r)[0].id);
  };
  const save = async (q: string) => {
    const out = await (await preview(q))();
    assert.ok('ok' in out, JSON.stringify(out));
  };
  assert.ok((await M.setCoachMemoryOn(true)).ok);
  assert.match(replyOf(await say('경기 초구가 높아요', true)) ?? '', /구종/);
  await say('직구', true);
  await save(
    '내 첫 목표는 ‘제구 (경기 초구, 직구, 위쪽으로 벗어남)’. 이 목표를 기억해 줘.'
  );
  const ask = await say('이제 제구보다 구속을 올리는 데 집중하고 싶어');
  assert.match(replyOf(ask) ?? '', /기존 목표/);
  await save('제구는 유지하고 구속 위주로');
  const show = async () => replyOf(await say('지금 내 코칭 목표가 뭐야?')) ?? '';
  assert.match(await show(), /구속 → 제구 .*직구/);
  const stale = await preview('체력도 목표에 추가해줘');
  await save('변화구도 목표에 추가해줘');
  assert.ok('error' in (await stale()));
  assert.match(await show(), /구속 → 제구 .*직구.* → 구종/);
  await save('제구 대신 체력으로 바꿔줘');
  assert.match(await show(), /구속 → 체력 → 구종/);
  await save('기존 목표를 제구로 바꿔줘');
  assert.doesNotMatch(await show(), /구속/);
  await say('구속에 집중하고 싶어');
  await save('둘 다');
  const applyTemp = await preview('이번 주만 체력 위주로');
  const receipt = async () => replyOf(await say('방금 목표 저장됐어?')) ?? '';
  assert.match(await receipt(), /아직.*구속/);
  assert.ok('ok' in (await applyTemp()));
  assert.match(await receipt(), /체력.*까지/);
  const advice = await say('이번 주 내 목표를 기준으로 확인할 점 하나만 알려줘.');
  assert.match(replyOf(advice) ?? '', /체력.*비교/);
  assert.match(H.sentToModel(), /현재 코칭 우선순위.*체력/);
  assert.doesNotMatch(H.sentToModel(), /우선순위: 구속|정한 목표: 없음/);
  assert.match(await show(), /체력 → 구속 → 제구/);
  const records = await db.memoriesOf(raw, userId);
  assert.equal(records.length, 2);
  const temp = records.find((x) => x.until)!;
  await raw.$executeRaw`UPDATE "CoachMemory" SET "untilDate" = ${H.day(1)}::date WHERE "id" = ${temp.id}`;
  assert.match(await show(), /구속 → 제구/);
  await say('오늘 던질 때 주의할 점 알려줘');
  assert.match(H.sentToModel(), /코칭 목표 순서 · 구속 → 제구/);
  assert.doesNotMatch(H.sentToModel(), /기간 한정 목표 순서 · 체력/);
  for (const q of [
    '운동은 그대로 두고 구속 얘기만 해줘',
    '제구 목표로 바꾸지 마',
    '팔꿈치가 아픈데 구속 위주로 할까?',
  ])
    assert.equal(cardsOf(await say(q)).length, 0);
  const blocked = await preview('구종도 목표에 추가해줘');
  await M.setCoachMemoryOn(false);
  assert.ok('error' in (await blocked()));
  assert.match(await receipt(), /꺼져/);
  assert.match(replyOf(await say('내 목표에 구속도 추가해줘')) ?? '', /기억/);
  assert.equal(start, await workout());
  await H.seedAthlete();
  assert.ok((await M.setCoachMemoryOn(true)).ok);
  assert.match(
    replyOf(await sendTo(await H.mainOf(), '내 코칭 목표 알려줘')) ?? '',
    /없/
  );
  console.log(
    'PASS: conversation, preview, stale/off, expiry, prompt, isolation and workout invariants'
  );
} finally {
  await H.closeDb();
}
process.exit(0);
