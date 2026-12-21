// 실제 chatTurn 경로에 로컬 응답을 주입해 희귀한 재작성 분기도 매번 검증한다.
import assert from 'node:assert/strict';
import { startMockProvider, routeSdkToMock } from './coach-first-reply-mock-provider.mts';

const provider = await startMockProvider();
routeSdkToMock(provider);
const { chatTurn } = await import('@/lib/coach/ai');
const { cleanCoachDraftKo } = await import('@/lib/coach/ai-prompt');
const control = '강도와 목표를 같이 바꾸면 원인을 구분하기 어려워요. 같은 코스에서 강도만 바꿨을 때 빗나간 방향을 비교해 보세요.';
const weight = '중량을 절반으로 줄였다고 안전한 건 아니에요. 한 번 드는 무게와 누적 운동량이 달라요. 세트 수도 살펴보세요.';
const intro = '죄송해요, 앞 답에는 카드를 말한 부분이 없었어요.';
const correction = '제 앞 답에는 카드나 바뀐 내용을 말한 부분이 없어요.';
const q = '제구 연습은 꼭 70% 이상으로 던져야 해?';
const history = [{ role: 'coach' as const, text: control }];
async function run(said: string, answers: string[], prior: typeof history = []) {
  provider.reset();
  provider.queue(...answers.map((text) => ({ kind: 'text' as const, text })));
  const turn = await chatTurn(prior, '', said, { async run() { throw Error('unexpected tool'); } });
  assert.equal(provider.requests.length, answers.length);
  assert.ok(turn.ok);
  return turn.reply;
}
try {
  assert.equal(await run(q, [control]), control);
  assert.equal(await run('첫 주 무게를 반으로 줄일까?', [weight]), weight);
  assert.equal(await run(q, [intro + ' ' + control]), control);
  assert.equal(await run(q, [correction + ' 다시 정리하면, ' + weight]), weight);
  assert.equal(await run(q, ['앞서 말씀드린 대로 ' + control]), control);
  assert.equal(await run(q, ['앞서 말씀드린 대로 ' + control], history), '앞서 말씀드린 대로 ' + control);
  assert.equal(await run('앞 답에 카드가 있었어?', [correction], history), correction);
  assert.equal(await run(q, [intro, control]), control);
  assert.equal(await run(q, [control + ' 아래 카드를 눌러 주세요.', intro + ' ' + control]), control);
  const retry = provider.requests[1].body;
  assert.equal(retry.tool_choice?.type, 'none');
  assert.match(String(retry.messages.at(-1)?.content), /판단과 이유.*확인 방법.*안전/);
  assert.equal(await run('오늘 운동 25분으로 바꿔줘', ['오늘 운동을 25분으로 줄였어요.', '아직 바꾸지 않았어요.']), '아직 바꾸지 않았어요.');
  assert.equal(provider.requests[1].body.tool_choice?.type, 'auto');
  const warning = '앞 답에는 카드가 없었지만 통증이 있으면 멈추세요.';
  assert.equal(cleanCoachDraftKo(warning, true, true), warning);
  assert.equal(cleanCoachDraftKo(control + '\n' + intro, true, true), control);
  assert.equal(cleanCoachDraftKo('앞 답이 틀렸어요. ' + weight, true, true), weight);
  assert.equal(cleanCoachDraftKo('카드를 누르면 적용돼요.', true, false), '카드를 누르면 적용돼요.');
  console.log('coach rewrite OK');
} finally {
  await provider.close();
}
