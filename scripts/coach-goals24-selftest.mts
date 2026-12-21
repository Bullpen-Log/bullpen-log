import assert from 'node:assert/strict';
import {
  confirmedFocus,
  focusRead,
  receiptLine,
  asksFocusAdvice,
} from '@/lib/coach/coaching-focus';
import { observationReply } from '@/lib/coach/first-conversation';
import {
  finishLessonKo,
  unknownGameCountKo,
  observationHintKo,
} from '@/lib/coach/dialogue/ko-lesson';

const permanent = { id: 'p', text: '제구', revision: 1 };
const weekly = { id: 'w', text: '체력', revision: 1, until: '2026-12-27' };
const saved = confirmedFocus([permanent, weekly], weekly.until);
assert.equal(saved?.primary, '체력');
assert.equal(confirmedFocus([weekly, permanent], '2026-12-28')?.primary, '제구');
assert.equal(confirmedFocus([weekly, { ...weekly, id: 'z' }], weekly.until), null);
assert.equal(focusRead('방금 목표 저장됐어?', ''), 'receipt');
assert.equal(focusRead('목표를 구속으로 바꾸지 마', ''), 'keep');
assert.equal(focusRead('내 목표가 뭐야?', ''), 'show');
assert.equal(focusRead('목표를 제구로 바꿔줘', ''), null);
assert.match(receiptLine('receipt', saved, true, 'pending', false), /아직.*체력/);
assert.doesNotMatch(receiptLine('receipt', saved, false, null, false), /체력/);
assert.match(receiptLine('receipt', saved, true, 'done', true), /체력이야/);
for (const s of [
  '어깨가 아픈데 목표에서 뭐부터 봐?',
  '목표 변경하고 세트 추가해줘',
  '목표 기준으로 몇 구 던져도 돼?',
])
  assert.equal(asksFocusAdvice(s), false);
for (const casual of [true, false]) {
  const missing = '저장된 목표가 없어요.';
  assert.match(observationReply(missing, '제구', casual), /스트라이크.*코스/);
  assert.match(
    observationReply('도착 위치를 표시해요.', '구종', casual, {
      goal: '구종',
      scene: '커브',
      focus: '움직임이 들쭉날쭉해요',
    }),
    /커브.*꺾이/
  );
  assert.match(observationReply(missing, '체력', casual), /체력.*공 수/);
  const good = '제구는 스트라이크 여부와 노린 코스를 구분해서 표시해요.';
  assert.equal(observationReply(good, '제구', casual), good);
  const stop = '투구를 중단하고 진료를 받으세요.';
  assert.equal(observationReply(stop, '체력', casual), stop);
  const tip = '타석마다 첫 공에 스트라이크를 잡는 연습 팁 하나만';
  assert.equal(finishLessonKo(tip, stop, casual), stop);
  assert.match(
    finishLessonKo(tip, '떠올려 봐요.', casual),
    /타자가 바뀌.*스트라이크.*방향/
  );
  assert.match(
    unknownGameCountKo('비로 경기가 중단됐는데 투구 수 알아?', casual) ?? '',
    /알 수 없/
  );
  for (const q of [
    '비로 중단됐는데 내일 몇 구 던져도 돼?',
    '비가 와서 44구 던졌는데 기록해줘',
    '비로 중단됐는데 팔이 아파. 투구 수 알아?',
  ])
    assert.equal(unknownGameCountKo(q, casual), null);
}
assert.match(observationHintKo('체인지업은 팔 부담이 적어?'), /누적/);
assert.match(observationHintKo('볼넷은 줄고 실투가 늘었어'), /추론하지/);
assert.match(observationHintKo('앞발 닿았는데 손이 뒤에 남아'), /판단할 수 없다/);

for (const bad of [
  '목표를 정하지 않았어요.',
  '구속은 최고와 평균을 나눠 비교해 보세요.',
  '체력은 기록이 없어서 확인할 수 없어요.',
]) {
  const answer = observationReply(bad, '체력', false);
  assert.match(answer, /체력.*공 수/);
  assert.doesNotMatch(answer, /구속|없어요/);
}
assert.match(
  observationReply('지난 기록과 평균 구속을 비교하세요.', '구속', false, {
    goal: '구속',
    focus: '측정 전',
  }),
  /다음에.*기록/
);
assert.equal(asksFocusAdvice('슬라이더가 높아. 뭐부터 봐?'), false);
assert.equal(focusRead('방금 저장됐어?', '운동 카드를 확인해 주세요.'), null);
assert.equal(
  asksFocusAdvice('다음 불펜에서 내가 가장 먼저 신경 쓸 것 하나만 알려줘.'),
  true
);
console.log('coach goals, read-only safety and lesson checks OK');
