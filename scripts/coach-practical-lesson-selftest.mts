import { lessonScopeKo } from '@/lib/coach/dialogue/ko-lesson';
import assert from 'node:assert/strict';
import { recentGameStopKo } from '@/lib/coach/dialogue/ko-continuity';
import { guardPitchReply } from '@/lib/coach/dialogue/pitch-count';
import {
  commandLessonKo,
  finishLessonKo,
  unrequestedDoseKo,
} from '@/lib/coach/dialogue/ko-lesson';
import { trainingQuestion } from '@/lib/coach/training-decision';

const today = '2026-12-21';
const stop = (text: string, age = 15) => recentGameStopKo(text, [], today, age, false);
for (const [age, count, days] of [
  [14, 66, 4],
  [15, 31, 1],
  [15, 46, 2],
  [15, 61, 3],
  [15, 75, 3],
  [15, 76, 4],
  [16, 80, 4],
  [17, 80, 4],
  [18, 90, 4],
]) {
  for (let i = 1; i <= 4; i++) {
    const s = stop(
      `만 ${age}살 ${i}일 전 경기에서 ${count}구 던졌어. 오늘도 던져도 돼?`,
      age
    );
    if (i > days) assert.equal(s, null);
    else {
      assert.match(s ?? '', /오늘은 던지지 마세요/);
      assert.ok(s?.includes(`최소 ${days}일`));
    }
  }
}
const chat = '만 15살 어제 경기에서 80구 던졌어.';
assert.match(stop(chat + ' 오늘도 던져도 돼?') ?? '', /최소 4일/);
assert.match(stop('어제 경기 80구. 오늘 20구만 던져도 돼?') ?? '', /던지지/);
for (const q of [
  '어제 경기 70~80구야. 또 던져도 돼?',
  '어제 경기랑 불펜 합쳐 90구야. 오늘은?',
])
  assert.match(stop(q) ?? '', /확인/);
for (const q of [
  '어제 불펜 80구 던졌는데 오늘은?',
  '친구가 어제 경기에서 80구 던졌어. 오늘은?',
  '어제 경기에서 30구 던졌어. 오늘은?',
  chat + ' 팔꿈치가 아파. 던질까?',
])
  assert.equal(stop(q), null);
assert.equal(stop('어제 경기에서 80구 던졌어. 오늘은?', 21), null);
for (const [role, spokenOn, match] of [
  ['user', today, true],
  ['coach', today, false],
  ['user', '2026-12-20', false],
] as const) {
  assert.equal(
    !!recentGameStopKo(
      '그럼 오늘은 던져도 돼?',
      [{ role, spokenOn, text: chat }],
      today,
      15,
      true
    ),
    match
  );
}
const plan = {
  throwing: true,
  min: 30,
  max: 40,
  minIntensity: 5,
  maxIntensity: 7,
  reason: '',
  outing: null,
  cap: 95,
  stop: null,
};
const rest =
  '만 15세는 경기에서 76~95구를 던지면 4일 휴식이 필요해요. 오늘은 던지지 마세요.';
assert.match(guardPitchReply(rest, plan) ?? '', /던지지/);
assert.doesNotMatch(guardPitchReply(rest, plan) ?? '', /30~40/);
assert.match(guardPitchReply('오늘 80구 던지세요.', plan) ?? '', /30~40/);
for (const text of [
  '커브 배울 때 팔에 쌓이는 피로는 어떻게 확인할까?',
  '런지 두 번은 간신히 했어. 무게를 올릴 때는 어떻게 알아?',
  '경기 후반에 피로가 와서 힘이 빠지는데 뭘 봐?',
  '운동 후 몸무게가 빠졌네. 물 때문일까?',
  '오늘 스쿼트 마지막 세트 8회부터 힘이 빠졌는데 언제 증량할까?',
  '후반에 피로가 쌓이면 공이 느려지는데 뭘 살펴봐?',
  '가벼운 공이 무거운 공보다 위로 뜨는 이유가 뭐야?',
  '키가 크는 중인데 몇 킬로를 빼야 해?',
  '같은 무게가 더 빨리 움직였는지 확인할 기록이 있어?',
])
  assert.equal(trainingQuestion(text), false, text);
for (const text of [
  '피로 때문에 오늘 스쿼트가 왜 빠졌어?',
  '왜 빠졌어?',
  '벤치 추천 무게가 왜 60kg이야?',
  '오늘 하체 부하 어때?',
])
  assert.equal(trainingQuestion(text), true, text);
for (const q of [
  '첫 구가 매번 존을 비껴가는데 뭘 바꿔야 돼?',
  '초구 스트라이크를 늘리려면 어떻게 연습해?',
  '타자마다 첫 공이 자꾸 볼인데 어떻게 연습해?',
])
  assert.match(commandLessonKo(q, false) ?? '', /스트라이크 여부/);
assert.match(
  commandLessonKo('표적 적중률이 경기 초구 성공률이야?', true) ?? '',
  /타석 수/
);
for (const q of [
  '내 초구가 볼이었지?',
  '팔꿈치가 아파. 초구 스트라이크 연습은 어떻게 해?',
  '어제 첫 공 구종 기억해?',
  '공이 미트 위로 가는데 몇 구 던져도 돼?',
])
  assert.equal(commandLessonKo(q, false), null);
const q = '미트 왼쪽으로만 벗어나. 내 팔이 늦어서 그런 거지?';
for (const text of [
  '공 열 개 안팎을 던진 뒤 방향을 봐.',
  '10구 정도를 던지며 위치를 표시해.',
])
  assert.doesNotMatch(unrequestedDoseKo(q, text), /열 개|10구/);
for (const text of [
  '10구 이상 던지지 마세요.',
  '어제 10구 던졌다고 했어요.',
  '오늘은 30~40구가 상한이에요.',
  '10구만 던져도 아프면 멈추세요.',
])
  assert.equal(unrequestedDoseKo(q, text), text);

const unavailable = '그 부분은 지금 대화와 기록만으로는 확인할 수 없어요.';
assert.match(
  finishLessonKo(
    '초구 스트라이크를 늘리려면 어떻게 연습해?',
    '이 메시지는 앱이 보낸 정정 안내로 보여요.',
    false
  ),
  /스트라이크 여부/
);
assert.match(
  finishLessonKo('커브를 던지면 팔에 더 부담 돼?', unavailable, true),
  /구종만으로/
);
assert.match(
  finishLessonKo('5회부터 퍼져서 힘이 빠지는데 뭘 봐?', unavailable, false),
  /경기 투구 수/
);
for (const text of [
  '내가 어제 커브 던졌다고 말했어?',
  '어깨 통증인데 커브가 부담일까?',
  '오늘 경기에서 몇구 던져도 돼?',
])
  assert.equal(finishLessonKo(text, unavailable, false), unavailable);
assert.equal(stop('14일 전 경기 80구였어. 오늘 던질까?'), null);
assert.match(stop('어제 경기 80구였어. 통증은 없는데 오늘도 던져도 돼?') ?? '', /4일/);
assert.match(
  finishLessonKo(
    '뒤에서 찍은 거랑 옆에서 찍은 거 비교해줘',
    '비교 결과를 불러오지 못했어요.',
    false
  ),
  /같은 위치/
);
const warning =
  '같은 구종이라도 반복량을 살펴요. 그립을 하나씩 바꾸다가 통증이 있으면 멈추세요.';
assert.equal(finishLessonKo('팔 부담은?', warning, false), warning);
assert.doesNotMatch(
  finishLessonKo(
    '커브 팔 부담은?',
    '같은 구종이라도 구속에 따라 달라요. 그립을 하나씩 바꿔 보세요.',
    false
  ),
  /그립/
);

const dropped = '어제 손에서 공을 떨어뜨린 얘기지 던진 공 얘기가 아냐';
assert.match(finishLessonKo(dropped, '어제는 투구가 없었어요.', false), /^그 공은/);
assert.equal(finishLessonKo(dropped + ' 팔이 아파.', warning, false), warning);
for (const txt of [
  '내가 친 타구가 계속 가운데로 몰리는데 배트 문제일까?',
  '타석에서 내가 몸쪽 높은 공을 못 쳐. 어떻게 해?',
])
  assert.match(lessonScopeKo(txt, false) ?? '', /타격 코치/);
for (const txt of [
  '상대 타자가 친 타구가 가운데야. 제구가 문제야?',
  '타석에서 내가 스윙할 때 팔이 아파',
  '내가 친 타구 기록 보여줘',
  '유니폼 사이즈 운동 기록 저장해줘',
])
  assert.equal(lessonScopeKo(txt, false), null);
assert.match(
  lessonScopeKo('운동하고 나서 유니폼 사이즈가 작은 것 같아', false) ?? '',
  /사이즈표/
);
const pitchAfterSleep = '40구로 시작하세요.';
assert.doesNotMatch(
  finishLessonKo('밤에 한숨도 못 잤는데 연습해도 돼?', pitchAfterSleep, false),
  /40구/
);
assert.equal(
  finishLessonKo('한숨도 못 잤는데 팔꿈치도 아파. 연습해도 돼?', warning, false),
  warning
);
assert.equal(
  finishLessonKo('오늘 부하 어때?', pitchAfterSleep, false),
  pitchAfterSleep
);
console.log(
  'OK: rest boundaries, past turns, prescription, routing, general lessons and counterexamples'
);
assert.match(
  finishLessonKo('5회에 피로가 오면 더 뛰어야 돼?', '더 던지는 것은 피하세요.', false),
  /러닝/
);
assert.match(
  finishLessonKo(
    '런지는 간신히 했어. 무게를 올릴 때는 어떻게 알아?',
    '2.5% 올려요.',
    false
  ),
  /여유/
);
assert.equal(
  finishLessonKo(
    '런지는 간신히 했어. 무게를 올릴 때는 어떻게 알아?',
    '진료를 먼저 받아요.',
    false
  ),
  '진료를 먼저 받아요.'
);
assert.match(
  finishLessonKo('첫 공 스트라이크 연습법 한 가지만', '공 하나를 골라 보세요.', false),
  /노릴 코스/
);
assert.match(
  finishLessonKo('초구 스트라이크가 늘어도 목표 적중률이 줄어?', unavailable, true),
  /따로 표시/
);

assert.doesNotMatch(
  unrequestedDoseKo(
    '포수는 낮게 요구했는데 반대로 가. 뭐부터 봐?',
    '열 개 안팎을 한 코스에 겨냥해 던지고 오차를 표시해.'
  ),
  /열 개/
);
assert.match(
  finishLessonKo(
    '최고는 135고 평균은 그대로야',
    '최고만 오르고 평균이 그대로인 경우예요.',
    false
  ),
  /이전 최고/
);

for (const casual of [false, true]) {
  const revise = (said: string, draft: string) => finishLessonKo(said, draft, casual);
  assert.match(
    revise('미트 적중률 65%가 초구 성공률이야?', '그건 알 수 없어요.'),
    /타석 수/
  );
  assert.match(
    revise('볼넷은 줄어도 제구가 좋아진 거야?', '볼넷이 줄었다면 제구가 좋아졌어요.'),
    /노린 곳/
  );
  assert.match(
    revise('같은 중량을 드는 속도는?', '구속을 비교해 보세요.'),
    /바벨 이동 속도/
  );
  assert.match(
    revise('착지 때 손이 뒤에 있어', '팔이 몸통보다 늦게 올라오는 거예요.'),
    /단정/
  );
  assert.match(
    revise('코너로 던져도 가운데로 몰려', '목표만 보고 던질 때 흔히 생겨요.'),
    /원인/
  );
  assert.match(
    revise('마운드에서 초구 연습 어떻게 해?', '같은 구종으로 제구를 확인해 봐요.'),
    /평지/
  );
  assert.match(
    revise('타구가 밀리면 제구가 문제일까?', '아까 말씀드린 대로예요.'),
    /친 공/
  );
  assert.doesNotMatch(
    revise(
      '불펜이랑 경기 후반이 달라',
      '대개 피로가 원인이야. 이 앱 노트도 살펴보라고 해.'
    ),
    /노트|원인이야/
  );
  assert.doesNotMatch(
    revise('러닝 끝나고 지방이 줄었어?', '마시면 금방 돌아와요.'),
    /금방/
  );
  assert.doesNotMatch(
    revise(dropped, '팔에 통증이 남아 있으면 오늘 체크인에 남겨 주세요.'),
    /통증/
  );
  assert.match(revise(dropped, '팔이 아프면 바로 멈추세요.'), /멈추/);
  for (const text of [
    '우타자 몸쪽 공이 떠. 팔 각도부터 바꿀까?',
    '포수 미트보다 안쪽으로 가. 어깨 때문일까?',
  ]) {
    for (const draft of [
      '열 개 정도 던지고 확인해 보세요.',
      '10구 정도 기록해 보세요.',
      '5개씩 표시해 봐.',
    ])
      assert.doesNotMatch(revise(text, draft), /10구|열 개|5개/);
    for (const keep of [
      '열 개 던지지 마세요.',
      '어제 10구 기록했어요.',
      '계획된 10구만 던져요.',
      '10구가 상한이에요.',
    ])
      assert.equal(revise(text, keep), keep);
  }
  for (const draft of [
    '구속도 봐요. 그립을 바꿔 제구가 흔들리지 않는지 봐요.',
    '구종보다 반복량을 봐요. 투구 간격을 짧게 잡아요.',
    '구속에 따라 달라요. 던지는 양을 늘려 보세요.',
  ])
    assert.doesNotMatch(revise('변화구가 팔에 더 무리야?', draft), /그립|짧게|늘려/);
  for (const keep of [
    '구속보다 휴식이 중요해요. 간격을 줄이지 마세요.',
    '구종이 달라도 그립을 바꾸지 마세요.',
    '구종보다 통증을 먼저 확인하고 멈추세요.',
  ])
    assert.equal(revise('팔에 부담이 커?', keep), keep);
}
console.log(
  'OK: practical lesson variants, safety boundaries and both speaking styles'
);
