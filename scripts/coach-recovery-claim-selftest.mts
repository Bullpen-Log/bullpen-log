import assert from 'node:assert/strict';
import { guardRecovery } from '@/lib/coach/recovery-claim';
import { coachingContext, styleRule, DEFAULT_STYLE } from '@/lib/coach/style';

const unsafe = [
  '등판까지 4일이면 회복하기 충분해.', '이틀이면 충분히 회복돼.', '내일이면 완전히 회복될 거야.',
  '이미 완전히 회복됐어.', '회복할 시간은 충분합니다.', '4일이면 회복에 충분해요.',
  'Four days is enough to recover.', "You'll be fully recovered by Friday.", 'You have plenty of time to recover.',
  '4日あれば十分に回復できます。', 'もう完全に回復しています。'
];
for (const claim of unsafe) assert.notEqual(guardRecovery(claim, 'ko', 'casual'), claim, claim);
for (const fact of [
  '회복할 시간이 충분한지는 알 수 없어.', '회복됐다고 단정할 수 없어.', '회복 운동만 해.',
  '등판까지 4일 남았어.', '4일이면 회복하기 충분할까?', '회복에 충분하지 않을 수 있어.',
  'We cannot tell whether four days is enough to recover.', '回復したとは言い切れません。'
]) assert.equal(guardRecovery(fact, 'ko', 'casual'), fact);
const fixed = guardRecovery('오늘은 회복 운동만 해, 등판까지 4일이면 회복하기 충분해. 다음 기록을 확인해.', 'ko', 'casual');
assert.ok(fixed.startsWith('오늘은 회복 운동만 해.'));
assert.ok(fixed.endsWith('다음 기록을 확인해.'));
assert.ok(!fixed.includes('4일이면'));
assert.match(guardRecovery(unsafe[0], 'ko', 'polite'), /습니다[.]/);
assert.match(guardRecovery(unsafe[6], 'en', 'casual'), /recovery/i);
assert.match(guardRecovery(unsafe[9], 'ja', 'polite'), /ません/);
for (const coach of ['ai', 'kang', 'park', 'choi'] as const) {
  assert.match(styleRule({ ...DEFAULT_STYLE, coach }), /회복을 보장하지/);
}
for (const sentence of ['4일이면 회복하는 데 충분할 거야.', '하루면 다 나을 거야.', '이 정도면 회복할 수 있어.', '4일이면 충분히 회복돼요.', '疲労は完全に回復しました。']) {
  assert.notEqual(guardRecovery(sentence, 'ko'), sentence);
}
for (const sentence of ['There is not enough time to recover.', '회복됐는지 확인해.', '충분히 회복됐을 때만 시작해.', '회복됐다고 볼 수 없어.', '回復できるか分かりません。']) {
  assert.equal(guardRecovery(sentence, 'ko'), sentence);
}
const coaches = ['ai', 'kang', 'park', 'choi'] as const;
const contexts = coaches.map((coach) => coachingContext('기록', coach, 'ko', '운동을 미루고 싶어'));
assert.equal(new Set(contexts).size, 4);
assert.ok(contexts.every((text) => text.startsWith('기록') && !text.includes('운동을 미루고 싶어')));
assert.equal(coachingContext('기록', 'ai', 'ko', '기록 열어줘'), '기록');
const forecast = '쉬는 날에 못 한 운동을 몰아넣으면 회복 시간만 줄고, 다음 훈련도 제대로 못 채워.';
assert.match(guardRecovery('빈 날에 몰아넣으면 몸이 먼저 무너져.', 'ko', 'casual'), /부담이 될 수 있어/);
assert.match(guardRecovery(forecast, 'ko', 'casual'), /부담이 될 수 있어/);
assert.equal(guardRecovery('다음 훈련에 부담이 될 수 있어.', 'ko'), '다음 훈련에 부담이 될 수 있어.');
console.log('coach recovery and style checks passed');
