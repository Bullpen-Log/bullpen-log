import assert from 'node:assert/strict';
import { coachVoiceKo, planReasons } from '@/lib/coach/dialogue/ko-load-voice';
assert.deepEqual(
  planReasons([
    null,
    '',
    '  ＴＥＳＴ  ',
    '"Test"',
    'test.',
    '테스트용',
    'n/a',
    '-',
    '1RM 테스트 다음 날',
    '  어깨 통증  ',
    '기준 유지',
    '넷',
    '다섯',
  ]),
  ['1RM 테스트 다음 날', '어깨 통증', '기준 유지', '넷']
);
const load =
  '최근 7일 투구 기록과 운동 힘듦 기록이 없어서, 지금까지 쌓인 부하는 기록상 0이에요.';
assert.match(coachVoiceKo(load, true, false), /부하는 판단하기 어려워요/);
assert.equal(coachVoiceKo(load, false, false), load);
assert.equal(
  coachVoiceKo('이번 주 부하는 0이야. 팔꿈치가 아프면 멈춰.', true, true),
  '이번 주 부하는 기록이 부족해 판단하기 어려워. 팔꿈치가 아프면 멈춰.'
);
for (const s of [
  '부하가 0이라는 뜻은 아니에요.',
  '통증이 0이에요.',
  '투구 기록은 0건이에요.',
  '오늘 투구 부하는 10이에요.',
  '가령 부하는 0이에요.',
  '지난주 부하는 0이에요.',
  '노트에 기록해 주세요.',
  '제구 테스트를 해요.',
])
  assert.equal(coachVoiceKo(s, true, false), s);
for (const p of [
  '앱 노트 기준으로는 ',
  '지식 노트에 따르면, ',
  '코칭 노트에서는 ',
  '제 노트를 보면 ',
])
  assert.equal(
    coachVoiceKo(p + '통증이 있으면 멈추세요.', false, false),
    '통증이 있으면 멈추세요.'
  );
console.log('PASS missing signals, attribution, reason filtering and safety wording');
const quoted =
  "하체를 고른 까닭은 앱 기록에 'test'로만 남아 있어서 확인할 수 없어요. 통증이 있으면 멈추세요.";
assert.equal(
  coachVoiceKo(quoted, true, false, true),
  '하체를 고른 이유는 기록으로 확인할 수 없어요. 통증이 있으면 멈추세요.'
);
assert.equal(coachVoiceKo(quoted, true, false, false), quoted);
assert.equal(
  coachVoiceKo('선수 노트에 쓴 "test"를 확인해요.', true, false, true),
  '선수 노트에 쓴 "test"를 확인해요.'
);
