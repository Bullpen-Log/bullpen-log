import assert from 'node:assert/strict';
import { revisedGoalKo } from '@/lib/coach/dialogue/ko-pitch';
import {
  targetReferenceKo,
  verifyAdviceKo,
  followUpKo,
} from '@/lib/coach/dialogue/ko-continuity';
import { targetRequest } from '@/lib/coach/dialogue/target-request';
import { liveRequest } from '@/lib/coach/dialogue/live-request';

const user = (text: string) => ({ role: 'user' as const, text });
const coach = (text: string) => ({ role: 'coach' as const, text });
const ask = '내가 정한 것만 다시 말해줘.';
const first = user('이번 불펜 목표는 투심 바깥쪽, 강도 75%야.');
let permutations = 0;
const edits = ['구종만 포심으로.', '코스만 몸쪽으로 할래.', '힘은 55%로 할게.'];
for (const i of edits)
  for (const j of edits)
    if (i !== j) {
      const k = edits.find((x) => x !== i && x !== j)!;
      for (const casual of [true, false]) {
        const history = [
          first,
          user(i),
          coach('90%로 해 봐.'),
          user('만약에 커브로 하면 어때?'),
          user(j),
          user('그럼 제구에는 뭐가 좋아?'),
          user(k),
        ];
        const result = revisedGoalKo(ask, history, casual);
        assert.match(result ?? '', /포심.*몸쪽.*55%/);
        assert.doesNotMatch(result!, /90%|75%|커브/);
        permutations++;
      }
    }
const noNumber = [
  user('이번 피칭에서 커브로 가운데를 노릴 거야. 80%는 어때?'),
  coach('60%를 추천해.'),
];
assert.match(revisedGoalKo(ask, noNumber, true) ?? '', /커브.*가운데.*아직/);
assert.match(
  revisedGoalKo('퍼센트는 정하지 않을게.', [first], false) ?? '',
  /투심.*바깥쪽.*아직/
);
assert.match(
  revisedGoalKo(ask, [first, user('강도는 보류.'), user('구종만 커터로.')], false) ??
    '',
  /커터.*바깥쪽.*아직/
);
assert.match(revisedGoalKo('75% 말고 65%로.', [first], false) ?? '', /65%/);
for (const q of [
  '목표로 저장해줘',
  '목표를 등록해줘',
  '코스만 정정할까?',
  '이번 투구 구속도 알려줘',
  '지금 어깨가 아파. 목표 정리해줘',
  '강도 추천해줘',
  '내가 정한 운동 알려줘.',
  '몸쪽 말고 안쪽으로 할게.',
  '코스만 안쪽이나 가운데로 할래.',
  '강도는 50~60%로 할래.',
  '힘은 150%로 할게.',
  '구종만 슬라이더로 바꿔 줘',
])
  assert.equal(revisedGoalKo(q, [first], true), null, q);
for (const t of [
  '친구가 투심 안쪽으로 할 거야.',
  '이제 다른 얘기야.',
  '어제는 슬라이더를 던졌어.',
  '어깨가 아파.',
  '오늘 스쿼트 몇 세트야?',
  '다음 훈련 목표는 포심 몸쪽이랑 커브 가운데야.',
])
  assert.equal(revisedGoalKo(ask, [first, user(t)], true), null, t);
assert.equal(revisedGoalKo(ask, [coach(first.text)], true), null);

const rows = [
  { id: 'a', title: '덤벨 벤치 프레스' },
  { id: 'b', title: '덤벨 로우' },
  { id: 'c', title: '바벨 백 스쿼트' },
];
const lookup = user('오늘 덤벨 벤치 프레스 몇 회씩이야?');
const resolve = (s: string, prev = lookup) => targetReferenceKo(s, [prev], rows);
for (const [q, values] of [
  ['그 종목은 반복 수 놔두고 세트만 3개로 줄여 줘.', { sets: 3 }],
  ['그 동작만 세트 사이 쉬는 시간을 90초로 해줘.', { restSeconds: 90 }],
  ['그 운동은 세트는 유지하고 8회로 바꿔줘.', { reps: 8 }],
  ['무게만 12.5kg으로 맞춰 줘.', { kg: 12.5 }],
] as const) {
  const text = resolve(q)?.text;
  assert.ok(text, q);
  const parsed = targetRequest(text, rows, 'ko');
  assert.equal(parsed?.id, 'a');
  assert.deepEqual(parsed?.values, values);
  assert.equal(parsed?.relative, undefined);
}
assert.ok(
  resolve('그거 2세트로 줄여줘.', user('덤벨 로우랑 덤벨 벤치 프레스 둘 다 있지?'))
    ?.ambiguous
);
for (const q of [
  '그 운동 3세트로 줄여줘?',
  '그거 3세트로 바꾸지 마',
  '그거 2~3세트로 줄여줘',
  '세트 유지하고 2세트로 줄여줘',
  '반복 수 3세트로 바꿔줘',
  '그거 2.5세트로 줄여줘',
  '어깨 아파 2세트로 줄여줘',
  '그거 3으로 바꿔줘',
  '그거 2세트랑 휴식 5초로 바꿔줘',
])
  assert.equal(resolve(q)?.text, undefined, q);
for (const t of [
  '내일 덤벨 벤치 프레스 몇 회야?',
  '오늘 덤벨 로우 말고 덤벨 벤치 프레스 몇 회야?',
  '오늘 어떤 운동이지?',
  '스쿼트 몇 회야?',
])
  assert.equal(resolve('그거 3세트로 줄여줘', user(t))?.text, undefined);
const view = { exerciseId: 'c', sessionId: 'x', ready: true, setCount: 4 };
const live = (s: string, n = 2) =>
  liveRequest(s, view, rows, rows, new Map([['c', n]]), 60);
for (const q of [
  '스쿼트는 벌써 두 세트 끝냈는데 나머지만 60kg으로 맞춰 줘.',
  '이미 스쿼트 2세트 했고 남은 것만 60kg으로 맞춰줘.',
]) {
  const r = live(q);
  assert.ok('request' in r, q);
  assert.deepEqual(r.request.targets[0].values, { kg: 60 });
  assert.ok('refuse' in live(q, 1));
  assert.ok('refuse' in live(q.replace('스쿼트', '덤벨 로우')));
  assert.ok('refuse' in live(q + ' 통증이 있어.'));
}
const single = '이제 다음 연습 들어가기 직전에 내가 해볼 거 하나만 골라줘.';
const focus = followUpKo(single, [user('볼넷 내고 내려왔어.')]);
assert.match(
  verifyAdviceKo(focus, single, '두 가지를 보고 체크인하세요.', false),
  /한 군데/
);
const medical = '통증이 있으면 운동을 중단하세요.';
assert.equal(verifyAdviceKo(focus, single, medical, false), medical);
const load = '예전 무게 50퍼면 해결될까?';
const f = followUpKo(load, [user('한 달 만에 헬스장 왔어. kg 칸이 빈칸이야.')]);
assert.ok(f.explainLoad);
assert.match(verifyAdviceKo(f, load, '응. 안전해.', true), /세트.*반복/);
assert.equal(
  followUpKo('제구 연습에서 50%면 될까?', [user('4주 쉬었어.')]).explainLoad,
  false
);

const { exampleRecallKo } = await import('@/lib/coach/dialogue/ko-continuity');
const declared = '오늘 불펜은 슬라이더 몸쪽, 힘은 55%로 할게.';
assert.match(revisedGoalKo(declared, [], true) ?? '', /슬라이더.*몸쪽.*55%/);
for (const more of [
  '목표로 등록해줘.',
  '던져도 돼?',
  '현재 어깨가 아파.',
  '근데 목이 불편해.',
  '방법을 알려줘.',
  '왜 이렇게 하는 게 좋아?',
])
  assert.equal(revisedGoalKo(declared + more, [], true), null);
const hypothetical = user('만약 떡을 먹으면 어떨까?');
const mealAsk = '오늘 내가 먹은 건 뭐였지?';
assert.match(
  exampleRecallKo(mealAsk, [user('점심으로 국수를 먹었어.'), hypothetical], true) ?? '',
  /국수를/
);
for (const msg of [
  '점심으로 친구가 국수를 먹었어.',
  '점심으로 국수를 먹었어. 사실은 잘못 말했어.',
  '점심으로 국수를 먹었어. 빵도 먹었어.',
])
  assert.equal(exampleRecallKo(mealAsk, [user(msg), hypothetical], true), null, msg);
const threshold = '제구 연습은 꼭 65% 이상으로 던져야 해?';
assert.match(
  verifyAdviceKo(
    followUpKo(threshold, []),
    threshold,
    '두 척도는 환산할 수 없습니다.',
    false
  ),
  /꼭 넘어야 하는 강도는 없/
);
const control = '제구 연습할 때 힘과 구종을 같이 바꾸면 문제가 돼?';
const adjusted = verifyAdviceKo(
  followUpKo(control, []),
  control,
  '목표와 힘을 바꾸면 원인을 구분하기 어려워요. 팔이 지치면 멈추세요.',
  false
);
assert.match(adjusted, /구종과 힘.*지치면 멈추세요/);

console.log('PASS coach adaptability, goal permutations:', permutations);
