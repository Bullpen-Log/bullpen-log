import assert from 'node:assert/strict';
import * as H from './coach-v2-harness.mts';
import { prepare } from './coach-workout-fixture.mts';
import { WRITE_NAMES } from '@/lib/coach/tool-defs';
import type { Mode } from '@/lib/coach/decision/policy';
type Body = {
  output_config: { effort: string };
  tools?: { name: string }[];
  tool_choice?: { type: string };
  messages: unknown[];
};
const question = '어제 운동 기록과 오늘 계획을 비교하고 남은 운동 중 하나만 골라줘.';
async function ask(mode: Mode, message = question, logged = true, blocked = false) {
  process.env.COACH_DECISION_MODE = mode;
  const userId = await H.seedAthlete();
  await prepare(userId);
  if (logged)
    await H.raw.userExerciseLog.create({
      data: {
        userId,
        date: H.dbDate(H.day(1)),
        exerciseId: '99672396-0335-4fb8-beb1-d02d04b0ac12',
        completed: true,
        setsDone: 2,
        repsDone: 5,
        weightKg: 65,
      },
    });
  const before = await H.raw.dailyTrainingSetup.findFirst({ where: { userId } });
  const thread = await H.mainOf();
  H.provider.reset();
  if (blocked)
    H.provider.queue(
      H.tool('change_today', {
        kind: 'workout',
        workout: '회복',
        minutes: null,
        focus: null,
        exercise: null,
        with: null,
      })
    );
  H.provider.queue(H.say('오늘은 힘든 하루였군요.'));
  const result = await H.sendTo(thread, message);
  assert.ok('ok' in result && result.ok && !('blocked' in result));
  assert.equal(H.cardsOf(result)?.length ?? 0, 0);
  assert.deepEqual(
    await H.raw.dailyTrainingSetup.findFirst({ where: { userId } }),
    before
  );
  const b = H.provider.requests[0]?.body as unknown as Body;
  assert.ok(b, 'expected provider request, got ' + H.replyOf(result));
  const tools = b.tools?.map((x) => x.name) ?? [];
  return {
    effort: b.output_config.effort,
    tools,
    choice: b.tool_choice?.type,
    history: JSON.stringify(b.messages),
    count: H.provider.requests.length,
  };
}
try {
  for (const mode of ['legacy', 'observe', 'effort', 'read', 'adaptive'] as const) {
    const result = await ask(mode);
    const withEvidence = mode === 'read' || mode === 'adaptive';
    assert.equal(
      result.effort,
      mode === 'adaptive' || mode === 'effort' ? 'high' : 'low',
      mode
    );
    assert.equal(result.history.includes('어제 운동 조회 결과'), withEvidence, mode);
    if (withEvidence) {
      assert.match(result.history, /2세트 × 5회 × 65kg/);
      assert.ok(result.tools.includes('read_workouts'));
      assert.equal(result.choice, 'auto');
      assert.ok(result.tools.every((x) => !WRITE_NAMES.has(x)));
    }
  }
  const short = await ask('adaptive', '어제 한 운동 보고 한 줄로 알려줘.');
  assert.ok(short.history.includes('2세트 × 5회 × 65kg'));
  const excluded = await ask('adaptive', '기록은 보지 마. 운동 원리만 알려줘.');
  assert.deepEqual(excluded.tools, []);
  assert.doesNotMatch(excluded.history, /바벨 백 스쿼트|65kg|어제 운동 조회 결과/);
  assert.match(excluded.history, /일반적인 질문/);
  const empty = await ask('adaptive', '어제 운동 기록 보고 딱 한 줄로 알려줘.', false);
  assert.ok(empty.history.includes('운동 기록 없음(안 했다는 뜻은 아님)'));
  const privateReply = await ask(
    'adaptive',
    '어제 운동 기록은 보지 마. 그냥 들어만 줘.'
  );
  assert.deepEqual(privateReply.tools, []);
  assert.doesNotMatch(privateReply.history, /바벨 백 스쿼트|65kg|어제 운동 조회 결과/);
  const id = await H.seedAthlete();
  await prepare(id);
  const { loadTodayCore } = await import('@/lib/report/today-data');
  const { dailyStartPlan } = await import('@/lib/workout/daily-start-plan');
  const { weightEvidence } = await import('@/lib/coach/weight-decision');
  const { appNow } = await import('@/lib/clock');
  const user = await H.raw.user.findUniqueOrThrow({ where: { id } });
  const frozen = await H.inLang('ko', async () =>
    dailyStartPlan(id, await loadTodayCore(user, appNow()), null)
  );
  const squat = frozen?.exercises.find((e) => e.title === '바벨 백 스쿼트');
  assert.ok(squat);
  const exercise = {
    ...squat,
    suggestedKg: 65,
    suggestNote: null,
    userTarget: { kg: 70, at: '' },
  };
  const estimate = weightEvidence(exercise, true, false).facts;
  assert.equal(estimate?.source, 'preview');
  assert.equal(estimate?.suggestedKg, 65);
  assert.equal(estimate?.targetKg, 70);
  assert.equal(estimate?.hasRationale, false);
  const paused = weightEvidence(exercise, false, true).facts;
  assert.equal(paused?.source, 'frozen');
  assert.equal(paused?.paused, true);
  assert.equal(paused?.targetKg, null);
  const invalid = await ask(
    'adaptive',
    '어제 운동 기록을 확인해 줘. 설명만 부탁해.',
    true,
    true
  );
  assert.ok(invalid.count >= 2);
  console.log(
    'PASS 5 decision modes, empty records, listening, unauthorized tool call, unchanged plans'
  );
} finally {
  await H.closeDb();
}
process.exit(0);
