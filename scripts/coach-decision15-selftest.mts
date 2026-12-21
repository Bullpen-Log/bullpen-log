import assert from 'node:assert/strict';
import { liveRequest } from '@/lib/coach/dialogue/live-request';
const rows = [
  { id: 'a', title: '바벨 백 스쿼트' },
  { id: 'b', title: '덤벨 로우' },
];
function parse(s: string, n = 2) {
  return liveRequest(
    s,
    { sessionId: 'run', exerciseId: 'a', setCount: n + 2, ready: true },
    rows,
    rows,
    new Map([['a', n]]),
    60
  );
}
let checked = 0;
for (const v of [
  '끝났는데',
  '끝났어요.',
  '완료됐으니',
  '했어.',
  '끝냈는데',
  '마쳤고',
  '수행했습니다.',
  '완료했어.',
  '진행했는데',
]) {
  for (const number of ['2', '두', '２']) {
    const q = '스쿼트는 ' + number + '세트 ' + v + ' 남은 세트만 60kg으로 맞춰줘.';
    const x = parse(q);
    assert.ok('request' in x, q);
    assert.deepEqual(x.request.targets, [{ id: 'a', values: { kg: 60 } }], q);
    for (const n of [0, 1, 3]) assert.ok('refuse' in parse(q, n), q);
    checked += 4;
  }
}
for (const q of [
  '스쿼트 2세트 끗났는데 남은 세트만 60kg으로 맞춰줘',
  '스쿼트 2세트 끝났어. 60kg으로 바꿔줘',
  '로우 두 세트 끝났어. 남은 세트만 60kg으로 맞춰줘',
  '무릎 통증 있어. 스쿼트는 2세트 끝났는데 남은 세트만 60kg으로 맞춰줘',
  '스쿼트는 2세트 끝났는데 남은 세트만 60kg으로 맞춰줘. 아직 적용하지 마',
]) {
  assert.ok('refuse' in parse(q), q);
  checked++;
}
console.log('PASS live', checked);
import { followUpKo, verifyAdviceKo } from '@/lib/coach/dialogue/ko-continuity';
const user = (text: string) => ({ role: 'user' as const, text });
const prev = [user('투심 안쪽에 힘은 65%로 이번 불펜 목표를 정했어.')];
for (const q of [
  '만약 80%로 던진다면 어떨까?',
  '그럼 80퍼센트면 어때?',
  '80%면 몇 점이야?',
]) {
  const f = followUpKo(q, prev);
  assert.equal(f.practiceQuestion?.practice?.effort, 65);
  const reply = verifyAdviceKo(
    f,
    q,
    '80%는 5~7점 범위를 넘어요. 내일은 쉬어요.',
    false
  );
  assert.match(reply, /체감 강도.*알 수 없/);
  assert.match(reply, /투심 안쪽/);
  assert.doesNotMatch(reply, /내일|5~7/);
}
for (const q of [
  '스쿼트 중량 80%면 어때?',
  '제구율 80%면 어때?',
  '팔이 찌릿한데 80%로 던져도 될까?',
  '동생이 80%로 던진다면?',
]) {
  assert.equal(followUpKo(q, prev).practiceQuestion, undefined, q);
}
const compareQ = '강도만 다르게 해보면 뭐가 좋아? 아직 바꾸지 마.';
assert.match(
  verifyAdviceKo(
    followUpKo(compareQ, prev),
    compareQ,
    '기록이 없어 구속을 알기 어려워요.',
    false
  ),
  /빗나간 방향/
);
import { durationExplanationKo } from '@/lib/coach/dialogue/ko-continuity';
for (const q of [
  '오늘 60분 운동을 25분으로 줄이면 뭐가 빠져? 아직 바꾸지는 마.',
  '오늘 운동 25분으로 줄이면 어떤 게 빠져?',
  '오늘 운동을 25분으로 줄인 구성 미리보기만 해 줘',
  '운동 25분으로 단축하면 뭐가 남아?',
]) {
  assert.equal(durationExplanationKo(q, 60), 25, q);
}
for (const q of [
  '오늘 운동 25분으로 줄여줘',
  '내일 운동을 25분으로 줄이면 뭐 빠져?',
  '오늘 운동을 2.5분으로 줄이면 뭐가 빠져?',
  '오늘 운동 20분이나 25분으로 줄이면 뭐가 남아?',
  '오늘 운동 세트 사이 휴식 2분으로 줄이면 뭐가 남아?',
  '오늘 운동 25분으로 줄이면 뭐 남아? 통증도 있어.',
]) {
  assert.equal(durationExplanationKo(q, 60), null, q);
}
import { planTurn } from '@/lib/coach/decision/policy';
import { signalsKo } from '@/lib/coach/decision/ko';
for (const [q, route, effort] of [
  ['어제 운동 기록과 오늘 계획을 비교해 줘.', 'none', 'medium'],
  ['어제 운동 기록과 오늘 계획을 비교해서 한 가지 추천해 줘.', 'none', 'low'],
  ['스쿼트 2세트 끝났어. 남은 세트만 60kg으로 맞춰줘.', 'live', 'low'],
  ['오늘 운동이랑 어제 운동을 비교해서 25분으로 바꿔 줘.', 'compound', 'low'],
  ['통증이 있어. 어제 운동 기록과 오늘 계획을 비교할래.', 'none', 'low'],
  ['오늘은 그냥 들어만 줘.', 'none', 'low'],
] as const) {
  const signal = signalsKo(q, route, route === 'live');
  const p = planTurn(signal, 'selective');
  assert.equal(p.effort, effort, q);
  assert.equal(p.access, planTurn(signal, 'read').access);
  assert.equal(p.preload, planTurn(signal, 'read').preload);
}
console.log('PASS units, goals, hypothetical previews and selective effort');
const threshold =
  '같은 코스를 보고 강도만 바꿨을 때 제구 차이는 어떻게 비교해? 꼭 70%는 넘어야 해?';
const askMin = followUpKo(threshold, []);
assert.equal(askMin.threshold, true);
assert.equal(askMin.practiceQuestion, undefined);
const incomplete =
  '던지려는 힘의 비율만으로는 앱의 체감 강도가 몇 점인지 알 수 없어요. 구종과 목표 코스는 그대로 두고 힘만 달리하면, 어느 강도에서 공이 더 잘 모이는지 볼 수 있어요. 목표에서 빗나간 방향과 퍼진 범위를 비교해 보세요.';
assert.match(
  verifyAdviceKo(askMin, threshold, incomplete, false),
  /꼭 넘어야 하는 강도는 없.*빗나갔는지.*비교/
);
assert.equal(followUpKo('제구율을 꼭 70%로 맞춰야 해?', []).threshold, false);

import { pitchUnitsComparisonKo } from '@/lib/coach/decision/advice-ko';
const prior = { date: '2026-12-17', pitchCount: 26, effortPct: 70 };
const plan = {
  throwing: true,
  min: 15,
  max: 20,
  minIntensity: 5,
  maxIntensity: 7,
  reason: '',
  outing: null,
  cap: null,
  stop: null,
};
const unitsQ = '지난번 던진 기록과 오늘 투구 계획을 비교해 줘. 강도 단위도 구분해 줘.';
assert.match(
  pitchUnitsComparisonKo(unitsQ, prior, plan, true) ?? '',
  /26구.*70%[\s\S]*5~7\/10[\s\S]*없어\./
);
for (const skip of [
  'no-consent' as const,
  undefined,
  { ...plan, stop: 'hold' },
  { ...plan, throwing: false },
  { ...plan, cap: 12 },
  { ...plan, minIntensity: null },
])
  assert.equal(pitchUnitsComparisonKo(unitsQ, prior, skip, false), null);
for (const raw of [
  undefined,
  { ...prior, effortPct: null },
  { ...prior, pitchCount: 0 },
])
  assert.equal(pitchUnitsComparisonKo(unitsQ, raw, plan, false), null);
for (const prefix of [
  '어깨가 아파.',
  '친구가',
  '지난주',
  '기록은 쓰지 마.',
  '피로하면 던져도 돼?',
])
  assert.equal(pitchUnitsComparisonKo(prefix + unitsQ, prior, plan, false), null);
console.log('PASS raw units and abstention');
