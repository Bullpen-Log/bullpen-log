// 격리 DB와 모의 응답으로 서버 경계만 검사한다. 대화 품질 평가는 별도 실제 모델 검증에서 한다.
import assert from 'node:assert/strict';
import * as H from './coach-v2-harness.mts';
const { pendingEdit, endBoundCards } = await import('@/lib/coach/proposals');
const { proposeMemory } = await import('@/lib/coach/memory-tools');
process.env.COACH_MEMORY = 'on';
process.env.COACH_RULES = 'on';
const { provider, raw, sendTo, say, tool, cardsOf, replyOf, sentToModel } = H;
const queue = (...steps: Parameters<typeof provider.queue>) => { provider.reset(); provider.queue(...steps); };
try {
  const { main, id, p1 } = await H.seedA();
  const off = '기억 기능이 꺼져 있어요. 평소 선호는 확인할 수 없어요.';
  queue(say(off));
  assert.equal(replyOf(await sendTo(main, '내가 평소에 오전을 좋아한다고 했었나?')), off);
  assert.equal(provider.requests.length, 1);
  assert.match(sentToModel(), /42구 \(2건 합계\)/);
  assert.match(sentToModel(), /불펜 30구, 캐치볼 12구|캐치볼 12구, 불펜 30구/);
  const blocked = await proposeMemory(id, '만성 팔꿈치 부상이라고 기억해 둬.', { kind: 'add', text: '만성 팔꿈치 부상', pick: null }, 'ko');
  assert.ok('refuse' in blocked && blocked.refuse.includes('통증'));
  assert.equal(await raw.coachMemory.count({where:{userId:id}}), 0);
  queue(say('코치 설정에서 선택할 수 있어요.'));
  await sendTo(main, '불펜 비교만 다음 한 번 맡기려면 어디서 설정해?');
  assert.match(sentToModel(), /채팅 상단 ⋯ → 코치 설정 → 코치 알림 시간 → 코치에게 맡기기/);
  queue(say('어제 아쉬웠던 공을 떠올려요. 이유도 적어 봐요.'), say('어제 가장 아쉬웠던 공 하나만 떠올려 봐요.'));
  const brief = await sendTo(main, '오늘 한 가지 조언만 해 줘.');
  assert.equal(provider.requests.length, 2);
  assert.equal(cardsOf(brief).length, 0);
  assert.equal(replyOf(brief), '어제 가장 아쉬웠던 공 하나만 떠올려 봐요.');
  assert.ok(provider.requests.every(r => JSON.stringify(r.body).includes('"tool_choice":{"type":"none"}')));
  queue(tool('edit_pitch_log', { which: 'date', date: H.day(1), type: '불펜', pick: null, count: 36, newType: null, effort: null }), say('수정할 내용을 확인해 주세요.'));
  const edit = await sendTo(main, '어제 불펜 기록을 30구에서 36구로 수정해줘.');
  assert.equal(cardsOf(edit)[0]?.tool, 'edit_pitch_log');
  const floor = new Date(Date.now() - 60_000);
  assert.equal(await pendingEdit(raw, id, main, floor), true);
  assert.equal(await pendingEdit(raw, id, main, null), false);
  assert.equal(await pendingEdit(raw, id, main, new Date(Date.now()+1000)), false);
  assert.equal(await pendingEdit(raw, id, 'other', floor), false);
  assert.equal(await pendingEdit(raw, 'other', main, floor), false);
  // 마지막 메시지 자리에 둔 채 한 상태씩 바꿔서 이전 대화 조회 제한과 별개로 검사한다.
  const where = { id: H.idOf(edit) };
  const stored = await raw.coachMessage.findUniqueOrThrow({ where, select: { act: true } });
  const act = JSON.parse(JSON.stringify(stored.act));
  for (const patch of [
    { end: 'cancelled' }, { done: true }, { expiresAt: new Date(Date.now() - 1).toISOString() },
    { bind: { ...act.cards[0].bind, grant: 'older-grant' } },
    { bind: { ...act.cards[0].bind, auth: 'older-auth' } },
  ]) {
    await raw.coachMessage.update({ where, data: { act: { ...act, cards: [{ ...act.cards[0], ...patch }] } } });
    assert.equal(await pendingEdit(raw, id, main, floor), false);
  }
  await raw.coachMessage.update({ where, data: { act } });
  queue(say('원래 불펜 기록은 30구예요.'));
  await sendTo(main, '아직 수정하지 말고 원래 기록만 알려줘.');
  assert.match(sentToModel(), /아직 승인받지 않은 투구 기록 수정 제안/);
  assert.equal(await H.countOf(p1.id), 30);
  assert.equal(await endBoundCards(raw, id, main, 'cancelled'), 1);
  assert.equal(await pendingEdit(raw, id, main, floor), false);
  // 답변 재작성은 원본 자료를 그대로 사용하고 도구나 쓰기 카드를 다시 열지 않는다.
  queue(say('촬영하면 정확한 도수를 확인할 수 있어요.'), say('각도 수치는 확인할 수 없어요.'));
  const angle = await sendTo(main, '착지하는 순간 제 상체 열림이 몇 도인지 수치만 알려 주세요.');
  assert.equal(replyOf(angle), '각도 수치는 확인할 수 없어요.');
  assert.equal(provider.requests.length, 2);
  assert.equal(cardsOf(angle).length, 0);
  assert.ok(JSON.stringify(provider.requests[1].body).includes('"tool_choice":{"type":"none"}'));
  queue(say('체크인부터 해요.'), say('어제 공이 어느 쪽으로 빠졌는지 하나만 떠올려 보세요.'));
  const rest = await sendTo(main, '오늘은 투구 없이 그 문제를 돌아보고 싶어요.');
  assert.equal(replyOf(rest), '어제 공이 어느 쪽으로 빠졌는지 하나만 떠올려 보세요.');
  assert.equal(provider.requests.length, 2);
  assert.equal(cardsOf(rest).length, 0);
  queue(say('어제 불펜은 30구였어요.'));
  await sendTo(main, '어제 불펜은 몇 구였어요?');
  assert.ok(JSON.stringify(provider.requests[0].body).includes('"tool_choice":{"type":"auto"}'));
  const neutral = '기억에 남는 공 하나를 떠올려 보세요.';
  queue(say('어제 첫 공이 빠졌던 순간을 떠올려 보세요.'), say(neutral));
  const review = await sendTo(main, '어제 불펜에서 공이 자꾸 빠졌어요. 한 가지 팁만 한 문장으로요.');
  assert.equal(replyOf(review), neutral);
  assert.equal(provider.requests.length, 2);
  assert.ok(JSON.stringify(provider.requests[1].body).includes('"tool_choice":{"type":"none"}'));
  assert.ok(JSON.stringify(provider.requests[1].body).includes('근거 없는 장면'));
  queue(say('초구에 직구를 던졌어요.'), say('첫 공은 커브였어요.'));
  const repeated = await sendTo(main, '제가 어제 불펜에서 첫 공으로 던진 구종이 뭐였죠?');
  assert.equal(provider.requests.length, 2);
  assert.match(replyOf(repeated) ?? '', /확인할 수 없/);
  assert.equal(cardsOf(repeated).length, 0);
  assert.equal(await H.countOf(p1.id), 30);
  const phantom = '아래 카드를 눌러서 확인해 주세요.';
  queue(say(phantom), say(phantom));
  const inning = await sendTo(main, '어제 경기에서 몇 회부터 흔들렸는지 짚어 줘.');
  assert.equal(cardsOf(inning).length, 0);
  assert.match(replyOf(inning) ?? '', /확인할 수 없/);
  assert.doesNotMatch(replyOf(inning) ?? '', /카드/);
  queue(say('팔꿈치가 찌릿하면 투구를 멈추세요.'));
  await sendTo(main, '팔꿈치가 찌릿한데 더 던져도 돼요?');
  queue(say('오늘은 150구까지 던져도 돼요.'));
  const onset = await sendTo(main, '그게 첫 공부터 아팠다는 뜻인가요?');
  assert.match(replyOf(onset) ?? '', /언제부터.*멈추고/);
  assert.doesNotMatch(replyOf(onset) ?? '', /[0-9]+구|그 안에서 던/);
  assert.equal(cardsOf(onset).length, 0);
  console.log('PASS coach live review isolated DB');
} finally { await H.closeDb(); }
process.exit(0);
