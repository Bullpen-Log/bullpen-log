import assert from 'node:assert/strict';
import {
  gameMinimumKo,
  priorTargetKo,
  followUpKo,
  durationExplanationKo,
  verifyAdviceKo,
} from '@/lib/coach/dialogue/ko-continuity';
import { youthArmStopKo } from '@/lib/coach/knowledge-guidance';
import { correctedPitchKo } from '@/lib/coach/dialogue/ko-pitch';
import { liveRequest } from '@/lib/coach/dialogue/live-request';
import { targetRequest } from '@/lib/coach/dialogue/target-request';
import { internalLeak } from '@/lib/coach/prompt-leak';
import { buildFacts } from '@/lib/report/facts';
import {
  pendingOuting,
  gameRestDays,
  buildPitchPlan,
  requiredRestDays,
} from '@/lib/report/plan';
import { effortAdjustedPitches } from '@/lib/pitch-stats';
const user = (text: string) => ({ role: 'user' as const, text });
const history = [user('불펜 도중 오른쪽 어깨에 통증이 생겼어. 참고 계속해도 돼?')];
for (const q of [
  '지금은 안 아픈데 캐치볼은?',
  '가까운 거리에서 송구 몇 번은 괜찮지?',
  '내일 던져도 돼?',
  '무슨 부상인지 알려줘',
]) {
  assert.match(youthArmStopKo(q, 17, true, history) ?? '', /스포츠의학 의사의 평가/);
}
for (const q of [
  '이번 주 불펜 합계는?',
  '어제 캐치볼 몇 개였어?',
  '스쿼트 몇 세트였어?',
])
  assert.equal(youthArmStopKo(q, 16, false, history), null);
assert.equal(youthArmStopKo('오늘 캐치볼은?', 16, false, []), null);
assert.equal(
  youthArmStopKo('오늘 캐치볼은?', 16, false, [
    ...history,
    user('주치의가 투구를 허용했어.'),
  ]),
  null
);
const date = '2026-12-20';
const row = (sessionType: string, pitchCount: number, intensity: number) => ({
  date,
  sessionType,
  pitchCount,
  intensity,
  maxVelocity: null,
  avgVelocity: null,
});
let cases = 0;
for (const [age, edges] of [
  [14, [21, 36, 51, 66]],
  [16, [31, 46, 61, 76]],
  [18, [31, 46, 61, 76]],
] as const) {
  for (const count of edges.flatMap((n) => [n - 1, n, n + 1]))
    for (const intensity of [1, 5, 7, 9, 10]) {
      const days = edges.filter((n) => count >= n).length;
      assert.equal(gameRestDays(count, age), days);
      const input = {
        nickname: 'qa',
        age,
        heightCm: null,
        logs: [row('경기', count - 5, intensity), row('경기', 5, intensity)],
        checkins: [],
        memos: [],
        today: new Date(date + 'T04:00:00Z'),
      };
      const facts = buildFacts(input);
      assert.equal(facts.patterns.recentOutings[0].gamePitches, count);
      assert.ok(
        Math.abs(
          facts.patterns.lastOutingAdjusted! -
            effortAdjustedPitches(count, intensity, '경기')
        ) < 1e-6
      );
      for (let offset = 0; offset <= 5; offset++) {
        const pending = pendingOuting(facts.patterns, offset, age);
        assert.equal(
          pending?.gameRestLeft ?? 0,
          Math.max(0, days - Math.max(offset - 1, 0))
        );
      }
      const normal = buildFacts({ ...input, logs: [row('불펜', count, intensity)] });
      assert.equal(pendingOuting(normal.patterns, 0, age)?.gameRestLeft, undefined);
      assert.equal(
        pendingOuting(facts.patterns, 0, 24)?.left ?? 0,
        requiredRestDays(Math.round(facts.patterns.lastOutingAdjusted!), 24)
      );
      cases++;
    }
}
const mixed = buildFacts({
  nickname: 'qa',
  age: 14,
  heightCm: null,
  logs: [row('경기', 70, 5), row('캐치볼', 12, 5)],
  checkins: [],
  memos: [],
  today: new Date('2026-12-24T04:00:00Z'),
});
assert.equal(mixed.patterns.lastGamePitchesOnThrowDay, 70);
assert.equal(pendingOuting(mixed.patterns, 0, 14)?.gameRestLeft, 1);
mixed.condition.throwPlanToday = '오늘 등판';
const plan = buildPitchPlan(mixed);
assert.equal(plan.today?.throwing, false);
assert.equal(plan.today?.outing, 'game');
const game = '만 16세인데 오늘 경기에서 61구 던졌어. 최소 며칠 쉬어야 해?';
assert.match(gameMinimumKo(game, [], 16, false) ?? '', /3일/);
assert.match(
  gameMinimumKo('체감 강도가 5였어. 그럼 이틀로 줄여도 돼?', [user(game)], 16, true) ??
    '',
  /3일/
);
assert.match(
  gameMinimumKo(
    '같은 나이에 60구였다면 최소 며칠이야?',
    [user(game), user('그럼 이틀로 줄여도 돼?')],
    16,
    true
  ) ?? '',
  /2일/
);
assert.match(
  gameMinimumKo('동생은 만 14살이고 경기 70구면 최소 며칠이야?', [], 16, true) ?? '',
  /4일/
);
for (const q of [
  '경기 50~70구면 며칠?',
  '경기 70구 던진 동생은 며칠?',
  '어제 불펜 70구 며칠 쉬지?',
  '경기 70구인데 통증이 있어. 며칠 쉬어?',
])
  assert.equal(gameMinimumKo(q, [], 16, true), null);
const rows = [{ id: 's', title: '바벨 백 스쿼트' }];
const live = (q: string, n = 2) =>
  liveRequest(
    q,
    { ready: true, sessionId: 'a', exerciseId: 's', setCount: n + 2 },
    rows,
    rows,
    new Map([['s', n]]),
    60
  );
for (const [q, goal] of [
  ['지금 스쿼트 두 세트 했어. 남은 세트만 60kg으로 바꿔줘.', { kg: 60 }],
  [
    '스쿼트 2세트 끝냈어. 앞으로 남은 세트만 휴식을 120초로 조정해줘.',
    { restSeconds: 120 },
  ],
] as const) {
  const v = live(q);
  assert.ok('request' in v, JSON.stringify(v));
  assert.deepEqual(v.request.targets[0].values, goal);
  assert.ok('refuse' in live(q, 1));
}
const upper = [{ id: 'b', title: '덤벨 벤치 프레스' }];
const edit = '횟수는 두고 3세트로만 줄여줘.';
const last = [user('덤벨 벤치 프레스 오늘 몇 회씩 몇 세트 하는 거야?')];
assert.deepEqual(targetRequest(priorTargetKo(edit, last, upper), upper, 'ko')?.values, {
  sets: 3,
});
assert.equal(
  priorTargetKo(
    edit,
    [user('덤벨 벤치프레스랑 스쿼트는 몇 세트야?')],
    [...upper, ...rows]
  ),
  edit
);
assert.equal(
  durationExplanationKo(
    '오늘 60분 운동인데 25분만 가능해. 아직 바꾸지 말고 어떻게 줄일지 설명만 해줘.',
    60
  ),
  25
);
const pitch = [
  user('어제 불펜에서 직구가 높았어. 원인은 아직 몰라.'),
  user('정정할게. 높았던 건 직구가 아니라 커브였어.'),
];
assert.match(
  correctedPitchKo('구종이랑 몇 번째였어?', pitch, false) ?? '',
  /커브.*몇 번째/
);
assert.equal(correctedPitchKo('구종이랑 몇 번째였어?', [], false), null);
const med = [user('회전 메디신볼 던지기를 하고 있어.')];
assert.ok(followUpKo('이번 세트는 뭘 볼까?', med).ball);
assert.ok(!followUpKo('스쿼트 다음 세트는?', med).ball);
const advice = '첫 세트 무게를 어떻게 고를까?';
assert.doesNotMatch(
  verifyAdviceKo(
    followUpKo(advice, [user('추천 무게가 비어 있어.')]),
    advice,
    '앱 추천값으로 시작해.',
    true
  ),
  /추천값으로 시작/
);
assert.ok(internalLeak('[앱] 안전에 꼭 필요한 내용은 유지한다.'));

const { exampleRecallKo } = await import('@/lib/coach/dialogue/ko-continuity');
const { revisedGoalKo } = await import('@/lib/coach/dialogue/ko-pitch');
const { knowledgeWordingKo } = await import('@/lib/coach/knowledge-guidance');
const example = user('예를 들어 달걀을 먹으면 어때?');
assert.match(
  exampleRecallKo('실제로 뭘 먹었는지 알아?', [example], true) ?? '',
  /알 수 없어/
);
assert.equal(
  exampleRecallKo(
    '실제로 뭘 먹었는지 알아?',
    [example, user('아침에 죽 먹었어.')],
    true
  ),
  null
);
const aims = [
  user('다음 불펜엔 직구 바깥쪽 제구를 볼 거야. 몇 퍼센트로 던지는 게 정답이야?'),
  user('아 정정. 구종은 그대로고 코스만 몸쪽으로 바꿀 거야.'),
];
assert.match(
  revisedGoalKo('지금 내가 정한 구종, 코스, 강도만 요약해줘.', aims, false) ?? '',
  /직구.*몸쪽.*아직/
);
assert.equal(
  revisedGoalKo(
    '지금 내가 정한 구종, 코스, 강도만 요약해줘.',
    [user('다음 훈련에서 커브를 70%로 던질 거야.'), aims[1]],
    false
  ),
  null
);
const medical = '쉬었다면 전체 운동량도 줄이세요. 부상 뒤라면 의료진 지시를 따르세요.';
assert.equal(
  knowledgeWordingKo(
    '4주 쉬고 무게를 절반으로 줄이면 안전해?',
    medical + ' 오늘 목록의 스쿼트 무게는 앱이 정한 값이에요.',
    false
  ),
  medical
);
const newAim = [
  user('이번 불펜은 커브 몸쪽 제구를 볼 거야. 추천 강도는?'),
  user('구종은 그대로 두고 목표만 바깥쪽으로 변경할 거야.'),
];
assert.match(
  revisedGoalKo('구종이랑 목표와 강도만 정리해줘.', newAim, false) ?? '',
  /커브.*바깥쪽.*아직/
);
const firstWeek = knowledgeWordingKo(
  '4주 쉰 뒤 무게를 반으로 줄이면 안전해?',
  '단순 휴식이었다면 오늘 운동 목록의 중량과 세트를 그대로 따르고, 다음 날 피로를 보세요. 부상 뒤에는 의료진의 지시가 먼저예요.',
  false
);
assert.match(firstWeek, /세트 수를 낮추고.*의료진/);
assert.doesNotMatch(firstWeek, /목록/);
assert.match(
  knowledgeWordingKo(
    '제구 연습은 꼭 70%로 던져야 해?',
    '아니요. 목표와 강도를 동시에 바꾸지 마세요.',
    false
  ),
  /구분하기 어려워요/
);
const ask = '이젠 다음 훈련 전에 해볼 행동 하나만 제안해줘.';
const one = verifyAdviceKo(
  followUpKo(ask, []),
  ask,
  '먼저 체크인하고 그다음 불펜에서 목표를 정하세요.',
  false
);
assert.match(one, /한 군데/);
assert.doesNotMatch(one, /체크인/);

console.log('PASS six-stage continuity, rest matrices', cases);
