import { oneActionKo, enforceOneKo } from '@/lib/coach/decision/advice-ko';
import assert from 'node:assert/strict';
import { interpretation, resolveActivity } from '@/lib/coach/decision/facts';
import { turnFactsKo, verifyFactsKo } from '@/lib/coach/dialogue/ko-facts';
import { coachVoiceKo } from '@/lib/coach/dialogue/ko-load-voice';
import { knowledgeWordingKo } from '@/lib/coach/knowledge-guidance';
const today = '2026-12-21';
const from = (said: string) =>
  turnFactsKo({ said, history: [], pitch: 'empty', today });
const empty = from('지금은 어때?');
assert.equal(empty.pitch.source, 'unknown');
assert.equal(interpretation(empty.pitch), 'unknown');
const user = from('오늘 25구 던졌어. 지금은 어때?');
assert.equal(user.pitch.source, 'reported');
assert.equal(user.pitch.statement?.count, 25);
assert.equal(interpretation(user.pitch), 'inference');
assert.equal(interpretation(user.pitch, empty.pitch), 'unknown');
for (const said of [
  '내일 던질 거야',
  '오늘 20구 던졌어?',
  '오늘 20구 던졌다면 어때?',
  '동생이 오늘 20구 던졌어',
  '오늘은 20구를 던질 예정이야',
  '어제 20구 던졌어',
  '오늘 던졌는지 모르겠어.',
  '오늘 20구 던졌다고 가정해 봐',
  '오늘 20구 던졌다고 코치가 그랬어',
  '오늘 20구 던졌으면 어땠을까?',
])
  assert.equal(from(said).pitch.source, 'unknown', said);
for (const [role, spokenOn] of [
  ['coach', today],
  ['user', '2026-12-20'],
] as const) {
  const f = turnFactsKo({
    today,
    said: '얼마나 했지?',
    history: [{ role, spokenOn, text: '오늘 30구 던졌어.' }],
    pitch: 'empty',
  });
  assert.equal(f.pitch.source, 'unknown');
}
const corrected = turnFactsKo({
  today,
  said: '정정할게. 오늘 30구 던졌어.',
  history: [{ role: 'user', spokenOn: today, text: '오늘 20구 던졌어.' }],
  pitch: 'empty',
});
assert.equal(corrected.pitch.statement?.count, 30);
const clash = turnFactsKo({
  today,
  said: '오늘 30구 던졌어.',
  history: [],
  pitch: 'present',
  count: 24,
});
assert.ok(clash.pitch.conflict);
assert.equal(interpretation(clash.pitch), 'unknown');
assert.match(verifyFactsKo(clash, '오늘 30구 던졌어요.', false), /달라서/);
assert.match(verifyFactsKo(user, '오늘 투구가 없어요.', false), /25구.*말씀/);
assert.match(verifyFactsKo(empty, '오늘 30구 던졌어요.', false), /알 수 없/);
assert.equal(from('오늘은 안 던졌어.').pitch.done, false);
assert.equal(from('어제는 운동 안 했어.').prior.done, false);
assert.equal(from('오늘 아침 먹었어.').meal.done, true);
assert.equal(from('오늘 아침 먹었어?').meal.source, 'unknown');
assert.equal(
  resolveActivity({ activity: 'meal', day: today, status: 'empty' }, [
    { activity: 'workout', day: today, done: true },
  ]).source,
  'unknown'
);
for (const msg of [
  '오늘 투구 기록이 없어요.',
  '오늘 안 던졌다고 단정할 수 없어요.',
  '아직 던지지 않았다면 코치에게 먼저 물어보세요.',
  '오늘은 아프면 던지지 마세요.',
  '어제도 던지지 않았어요.',
])
  assert.equal(verifyFactsKo(empty, msg, false), msg);
assert.match(
  verifyFactsKo(empty, '아직 던지지 않은 상태라 통증이 있다면 멈추세요.', false),
  /^통증이 있다면 멈추세요/
);
const single = from('연습 전에 할 행동 하나만 알려줘.');
assert.equal(
  verifyFactsKo(
    single,
    '표적을 정해 보세요. 아직 던지지 않은 상태라 오늘 투구 계획은 그대로 지키시면 돼요.',
    false
  ),
  '표적을 정해 보세요.'
);
const load = verifyFactsKo(
  empty,
  '누적 부하를 수치로 비교할 수 없고, 오늘 투구도 아직 없어요.',
  false
);
assert.match(load, /오늘 투구 기록도 없어요/);
const game = from('내일 오전 경기인데 바나나 먹으면 돼?');
const raw =
  '앱 노트 기준으로 보면 중요한 건 익숙한 음식이에요. 내일 전에 비슷한 시간대의 연습 날에 시험해 보세요.';
const fixed = verifyFactsKo(
  game,
  coachVoiceKo(knowledgeWordingKo('내일 경기 전 뭘 먹을까?', raw, false), true, false),
  false
);
assert.doesNotMatch(fixed, /노트|보면 중요한|내일 전에/);
assert.match(fixed, /경기 이후/);

assert.match(verifyFactsKo(clash, '오늘 30구 던졌어요.', false), /24구.*30구/);
assert.match(
  verifyFactsKo(from('만약 오늘 35구 던졌다면?'), '오늘 35구 던졌어요.', false),
  /알 수 없/
);
assert.equal(
  verifyFactsKo(empty, '아직 던지지 않은 상태라면 통증을 확인하세요.', false),
  '아직 던지지 않은 상태라면 통증을 확인하세요.'
);
assert.equal(
  turnFactsKo({
    today,
    history: [{ role: 'user', spokenOn: today, text: '오늘 40구 던졌어.' }],
    pitch: 'empty',
    said: '아까 말한 40구는 취소할게.',
  }).pitch.source,
  'unknown'
);
assert.equal(
  turnFactsKo({
    today,
    history: [
      { role: 'user', spokenOn: today, text: '오늘 40구 던졌어.' },
      { role: 'user', spokenOn: today, text: '아까 말한 40구는 취소할게.' },
    ],
    pitch: 'empty',
    said: '오늘 총 몇 구야?',
  }).pitch.source,
  'unknown'
);

const plan = {
  throwing: true,
  min: 40,
  max: 50,
  cap: null,
  stop: null,
  reason: '',
  outing: null,
  minIntensity: 5,
  maxIntensity: 7,
};
for (const n of [32, 40, 46, 50, 57]) {
  const f = turnFactsKo({
    said: `만약 오늘 ${n}구 던졌다면?`,
    today,
    history: [],
    pitch: 'empty',
    plan,
  });
  const wrong = `가정한 ${n}구는 계획 40~50구 범위 ${n < 40 || n > 50 ? '안' : '밖'}이에요.`;
  assert.match(
    verifyFactsKo(f, wrong, false),
    n < 40 ? /보다 적어/ : n > 50 ? /보다 많아/ : /안에 들어/
  );
  assert.equal(
    verifyFactsKo(f, wrong + ' 통증이 있으면 멈추세요.', false).endsWith(
      '통증이 있으면 멈추세요.'
    ),
    true
  );
  assert.equal(
    verifyFactsKo(f, wrong.replace('40~50', '10~20'), false),
    wrong.replace('40~50', '10~20')
  );
}
const brief = from('내일 경기인데 공복에 항상 더 잘 던져? 두 문장으로 알려줘.');
const meal = '빈속이 항상 좋은 건 아니에요. 평소 익숙한 음식을 드세요.';
const testLater = ' 다음 연습일에 비교해 보세요.';
assert.equal(verifyFactsKo(brief, meal + testLater, false), meal);
const clinical = meal + ' 의사와 상의해 연습일에 비교해 보세요.';
assert.equal(verifyFactsKo(brief, clinical, false), clinical);
assert.equal(verifyFactsKo(game, meal + testLater, false), meal + testLater);
assert.equal(
  verifyFactsKo(user, '기록으로 확인된 오늘 투구 수는 0구예요.', false),
  '오늘 투구 기록은 비어 있어요.'
);
assert.equal(
  verifyFactsKo(user, '어제 기록된 구수는 0구예요.', false),
  '어제 기록된 구수는 0구예요.'
);

const warmup = oneActionKo(
  '오늘 훈련을 시작하기 직전에 할 일 하나만 골라줘.',
  [],
  {
    kind: 'plan',
    title: '하체',
    minutes: 60,
    groups: [
      {
        label: '가동성',
        items: [{ name: '폼롤러 등 회전', rx: '1세트 6회', done: false }],
      },
    ],
  },
  undefined,
  false
);
assert.ok(warmup);
const stop = '통증이 느껴지면 바로 멈추세요.';
assert.equal(
  enforceOneKo(
    warmup,
    '시작 전에는 폼롤러 회전을 하세요. 허벅지를 푸는 단계예요. ' + stop
  ),
  warmup.fallback + ' ' + stop
);
const hold = '부상 때문에 시작 전에는 운동을 피하세요. ' + stop;
assert.equal(enforceOneKo(warmup, hold), hold);

for (const [statement, expected] of [
  ['오늘 30구 던졌는데 앱엔 몇 구야?', 30],
  ['오늘 20구 던졌어. 아 정정할게 32구야.', 32],
  ['오늘 20구 던졌어. 정정할게. 오늘 32구 던졌어.', 32],
  ['오늘 20구 던졌어. 동생은 오늘 55구 던졌어.', 20],
] as const)
  assert.equal(from(statement).pitch.statement?.count, expected, statement);
for (const statement of [
  '오늘 선발투수가 70구 던졌어.',
  '오늘 투수는 45구 던졌어.',
  '오늘 60구 던졌어？',
  '오늘 70구 안 던졌어.',
  '오늘 오전에는 안 던졌어.',
  '오늘 불펜은 안 던졌어.',
  '오늘 20구 던졌어. 이건 예시야.',
  '오늘 30구 던졌어. 오늘 30구 던졌다는 말 취소할게.',
])
  assert.equal(from(statement).pitch.source, 'unknown', statement);
for (const statement of [
  '오늘 오전에 20구 던졌고 저녁에 15구 던졌어.',
  '오늘 15구 던졌어. 오늘 25구 던졌어.',
]) {
  const fact = from(statement).pitch;
  assert.equal(fact.done, true);
  assert.equal(fact.statement?.count, undefined);
}

assert.match(verifyFactsKo(corrected, '오늘 20구 던졌다고 하셨어요.', false), /30구/);
assert.equal(
  verifyFactsKo(corrected, '앞서 오늘 20구 던졌다고 하셨어요.', false),
  '앞서 오늘 20구 던졌다고 하셨어요.'
);
console.log(
  'PASS facts, unknown vs empty, dates, roles, provenance, conditional and meal wording'
);
