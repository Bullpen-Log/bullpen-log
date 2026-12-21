import assert from 'node:assert/strict';
import {
  focusIntent,
  planFocus,
  focusParts,
  effectiveMemories,
} from '@/lib/coach/coaching-focus';
const date = '2026-12-21';
const existing = {
  id: 'm',
  revision: 1,
  text: '제구 (경기 초구, 직구, 위쪽으로 벗어남)',
};
const from = (s: string) => focusIntent(s, date);
for (const q of [
  '구속 위주로 운동 만들어줘',
  '제구도 추가하지마',
  '제구를 바꾸지 말아줘',
  '제구 위주로 하면 어때?',
  '구속 올리는 방법 알려줘',
  '팔꿈치가 아픈데 구속에 집중하고 싶어',
  '체력 목표를 바꾸는 방법',
  '구속 목표를 바꿨다고 말했어',
  '친구 목표는 체력이야',
  '제구 말고 구속 위주로 해도 될까',
  '구속 목표로 바꾸고 25분으로 줄여줘',
  '구속 위주로 가면 위험해?',
  '구속은 유지하고 목표를 바꾸지 마',
  '이번엔 운동 목표만 바꿔줘',
  '오늘은 구속 훈련에 집중하자',
  '제구도 목표에 추가하지 말아줘',
  '지금 목표가 뭐야? 정말 구속 위주로 바꿀까?',
])
  assert.equal(from(q), null, q);
for (const casual of [true, false]) {
  const plan = (s: string) => planFocus(from(s)!, [existing], casual);
  assert.match(plan('구속도 목표에 추가해줘').to!, /^제구 .* → 구속$/);
  assert.match(plan('제구는 유지하고 구속 위주로').to!, /^구속 → 제구 .*직구/);
  const said = '이제 제구보다 구속을 올리는 데 집중하고 싶어';
  const question = plan(said);
  assert.equal(question.text, undefined);
  for (const [text, goal] of [
    ['둘 다', '구속 → ' + existing.text],
    ['새 목표만', '구속'],
  ]) {
    const i = focusIntent(text, date, [
      { role: 'user', text: said },
      { role: 'coach', text: question.reply },
    ]);
    assert.equal(planFocus(i!, [existing], casual).to, goal);
    assert.equal(from(text), null);
  }
  assert.equal(plan('체력으로 목표를 바꿔줘').to, '체력');
  assert.equal(plan('이번 주만 체력 위주로').until, '2026-12-27');
  assert.equal(plan('당분간 체력 위주로').text, undefined);
  assert.equal(plan('제구도 목표에 추가해줘').text, undefined);
  assert.equal(plan('근력도 목표에 추가해줘').to, existing.text + ' → 근력과 파워');
  assert.deepEqual(focusParts(plan('체력 위주로').text!), ['체력', existing.text]);
  const temp = {
    id: 't',
    revision: 1,
    text: plan('오늘만 구속 위주로').text!,
    until: date,
  };
  const unrelated = { id: 'u', revision: 1, text: '오전 운동을 선호해' };
  assert.deepEqual(effectiveMemories([temp, existing, unrelated]), [temp, unrelated]);
}
console.log(
  'PASS coaching priorities, replacements, negation, scoped replies, expiry and unrelated memories'
);
