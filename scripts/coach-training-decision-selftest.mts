import assert from 'node:assert/strict';
import { decisionTrace, recordedFilters } from '../lib/training/decision-trace.ts';
import { decisionLine, trainingQuestion, weightQuery } from '../lib/coach/training-decision.ts';
import { buildDailyPlan, isHalted, type DailyPlan } from '../lib/report/daily-plan.ts';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { acceptedPlan, workoutOffer, offerMessage } from '../lib/coach/workout-offer.ts';
import { finishCustom } from '../lib/report/custom-workout.ts';
import { planPrescription } from '../lib/report/volume.ts';
const bench = '99672396-0335-4fb8-beb1-d02d04b0ac00',
  press = 'f55d1b91-9fde-44a9-a955-88acb699c3cc',
  row = 'f9a30be4-1c48-492f-9467-e9731c38ab0f';
const lift = (id: string, movementPattern = '밀기') => ({
  id,
  title:
    id === bench ? '덤벨 벤치 프레스' : id === press ? '덤벨 숄더 프레스' : '바벨 로우',
  thumbPath: null,
  category: '상체 스트렝스',
  bodyParts: ['가슴'],
  intensity: '높음',
  difficulty: null,
  movementPattern,
  equipment: ['덤벨'],
  sets: 4,
  reps: 6,
  restSeconds: 90,
  holdSeconds: null,
  perSide: false,
});
const pool = [lift(bench), lift(press), lift(row, '당기기')];
const byId = new Map(pool.map((x) => [x.id, x]));
const plan: DailyPlan = {
  version: 1,
  sourceKind: 'custom',
  goal: '근력 향상',
  theme: { key: 'upper', label: '상체', reason: '' },
  minutes: 90,
  estimatedMinutes: 60,
  requestedMinutes: 90,
  picks: pool.map((x) => ({ exerciseId: x.id, slot: 'main' })),
  basis: [],
  notes: [],
  excluded: [],
  levelExcludedCount: 0,
  equipment: {
    available: ['덤벨'],
    excludedCount: 0,
    narrowed: false,
    bestAddition: null,
  },
};
const facts = buildFacts({
  nickname: 'QA',
  age: 24,
  heightCm: 180,
  trainingLevel: '중급',
  today: new Date('2026-12-13'),
  logs: [],
  memos: [],
  checkins: [],
  baselineDailyLoad: 100,
});
const meta = { sets: 6, daysAgo: 1, rir: 1, at: 1 };
const evidence = {
  scores: new Map([['가슴', 29]]),
  primary: new Map([['가슴', meta]]),
};
const explain = (p: DailyPlan, text: string) => {
  assert.ok(trainingQuestion(text), text);
  return decisionLine(
    text,
    p,
    pool,
    p.picks.map((x) => x.exerciseId),
    0
  );
};
const signals = { evidence, highPitch: true };
const custom = finishCustom(structuredClone(plan), pool, signals, facts);
assert.match(explain(custom, '덤벨 숄더프레스 왜 빠졌어?'), /투구 부하/);
assert.match(explain(custom, '어제 많이 던졌는데 왜 바뀌었어?'), /머리 위/);
assert.match(
  explain(custom, '덤벨 벤치프레스 왜 세트가 줄었어?'),
  /가슴.*4세트에서 3세트/
);
assert.match(explain(custom, '바벨 로우는 왜 세트가 줄었어?'), /다른 운동/);
const direct: DailyPlan = { ...plan, sourceKind: 'weight' };
const offer = workoutOffer(direct, byId, signals)!;
assert.ok(offer && offer.reason === 'pitch');
for (const coach of ['ai','park','kang','choi'] as const) {
  for (const speech of ['polite','casual'] as const) {
    for (const reason of ['pitch','local'] as const) {
      const msg = offerMessage({...offer,reason},'ko','today','draft',{coach,speech});
      assert.match(msg.text, reason === 'pitch' ? /투구량/ : /부위/);
      assert.match(msg.text, /원래대로/);
      if (speech==='casual') assert.doesNotMatch(msg.text,/요[.?!]/);
      else assert.match(msg.text,/요\.$/);
      assert.ok(msg.act.cards[0].lines[0].includes(offer.before+'세트 → '+offer.after+'세트'));
    }
  }
}
assert.match(explain(direct, '왜 운동 강도가 약해?'), /조정한 기록은 없/);
const accepted = acceptedPlan(direct, byId, offer, 'ko')!;
assert.match(
  explain(accepted, '왜 세트가 줄었어?'),
  /투구 부하.*동의한 뒤에.*4세트에서 3세트/
);
assert.match(explain(direct, '덤벨 숄더프레스는 왜 빠졌어?'), /포함돼/);
assert.match(
  explain({ ...direct, picks: [] }, '바벨 로우 왜 빠졌어?'),
  /근거가 남아 있지 않아/
);
assert.match(
  explain(
    {
      ...direct,
      picks: [],
      swaps: [
        {
          from: row,
          to: bench,
          where: 'plan',
          kind: 'replace',
          at: new Date().toISOString(),
        },
      ],
    },
    '바벨 로우 왜 빠졌어?'
  ),
  /교체/
);
assert.match(explain(direct, '어제 운동 강도 왜 낮았어?'), /오늘 만든/);
for (const text of [
  '운동 강도 낮춰줘',
  '훈련 부하 화면 열어줘',
  '내 운동을 다시 만들어줘',
  '하체 부하가 높으니 스쿼트 빼줘',
  '세트 수를 바꿔줘',
  '통증이 있는데 운동해도 돼?',
  '왜 투구 기록이 없어?',
])
  assert.ok(!trainingQuestion(text), text);
const back = {
  ...lift('868d711f-84fb-42f3-8693-a1e02ac725e9', '스쿼트'),
  category: '하체 스트렝스',
  title: '바벨 백 스쿼트',
  bodyParts: ['고관절', '햄스트링·둔근'],
  equipment: ['바벨'],
};
const library = [...pool, back];
const hasBack = {
  ...direct,
  picks: [...direct.picks, { exerciseId: back.id, slot: 'main' as const }],
};
assert.match(
  decisionLine('하체 부하가 높은데 왜 스쿼트가 있어?', hasBack, library, [back.id], 0),
  /자동 제외하지/
);
assert.match(
  decisionLine('덤벨 스쿼트는 왜 빠졌어?', hasBack, library, [back.id], 0),
  /어떤 운동/
);
assert.match(
  decisionLine(
    '덤벨 벤치 프레스랑 벤치 프레스 왜 빠졌어?',
    direct,
    [...library, { ...pool[0], id: 'other', title: '벤치 프레스' }],
    [],
    0
  ),
  /어떤 운동/
);
assert.match(
  decisionLine('바벨 로우 왜 빠졌어?', direct, library, [], 0),
  /보이지 않는 이유/
);
assert.match(
  decisionLine(
    '왜 세트가 줄었어?',
    { ...accepted, coachSetChange: { id: row, before: 5, after: 4 } },
    library,
    accepted.picks.map((x) => x.exerciseId),
    0
  ),
  /근거가 남아 있지/
);
for (const text of [
  '오늘 본운동 선정 기준 알려줘',
  '왜 바벨 로우 대신 덤벨 벤치 프레스를 골랐어?',
  '덤벨 벤치 프레스는 왜 22kg이야?',
  '오늘 덤벨 벤치 프레스 추천 무게가 얼마야?',
  '바벨 로우는 왜 추천해줬어?',
]) {
  assert.ok(trainingQuestion(text), text);
}
for (const text of [
  '무게 10kg으로 바꿔줘',
  '왜 첫 번째 운동으로 하는 거야?',
  '하체 운동 추천해줘',
  '몸무게 기록해줘',
  '그 운동 2kg 올려줘',
  '그럼 무게를 17kg으로 바꿔줘',
  '그럼 2kg 더 올려도 돼?',
  '그 운동 왜 빠졌어? 다시 넣어줘',
  '구속이 2km 떨어졌어. 그냥 들어줘',
  '오늘 체중 몇 kg이야?',
]) {
  assert.equal(trainingQuestion(text), false, text);
}
const captured = decisionTrace();
captured.trace.choose({
  id: bench,
  rule: 'flatDumbbell',
  slot: 'main',
  peers: [press],
});
captured.trace.choose({ id: press, rule: 'direction', slot: 'main', peers: [] });
const evidencePlan = { ...direct, decisionIndex: captured.save(library, direct.picks) };
const comparison = '왜 덤벨 숄더 프레스보다 덤벨 벤치 프레스를 우선했어?';
assert.match(
  decisionLine(comparison, evidencePlan, library, [bench, press], 0),
  /평벤치.*[\s\S]*모두 포함/
);
assert.doesNotMatch(
  decisionLine(comparison, evidencePlan, library, [press], 0),
  /평벤치/
);
assert.doesNotMatch(
  decisionLine(
    comparison,
    evidencePlan,
    [...pool, { ...back, sets: 9 }],
    [bench, press],
    0
  ),
  /평벤치/
);
assert.doesNotMatch(
  decisionLine('덤벨 벤치 프레스 왜 골랐어?', direct, library, [bench], 0),
  /평벤치/
);
const summary = new Map<string, number>();
let plans = 0,
  reduced = 0,
  comparisons = 0;
const count = (key: string) => summary.set(key, (summary.get(key) ?? 0) + 1);
for (let i = 0; i < 180; i++) {
  const date = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
  const sourceKind = (['weight', 'power', 'custom', 'recovery'] as const)[i % 4];
  const gear = i % 3 === 0 ? ['덤벨', '벤치'] : ['바벨', '덤벨', '벤치'];
  const trainingLevel = i % 7 === 0 ? '입문' : '중급';
  const todayFacts = buildFacts({
    nickname: 'QA',
    age: 24,
    heightCm: 180,
    trainingLevel,
    today: new Date(date),
    logs: [],
    memos: [],
    baselineDailyLoad: 100,
    checkins: [
      {
        date,
        condition: i % 9 === 0 ? 3 : 8,
        sleep: i % 5 === 0 ? '부족' : '보통',
        sleepQuality: i % 5 === 0 ? 1 : 4,
        throwPlan: '없음',
        preferredWorkout:
          sourceKind === 'power'
            ? '파워'
            : sourceKind === 'recovery'
              ? '회복'
              : '웨이트',
        preferredParts: [],
        shoulder: i % 13 === 0 ? '통증' : '정상',
        elbow: '정상',
        wrist: '정상',
        lowerBack: '정상',
        lowerBody: '정상',
      },
    ],
  });
  const input = {
    user: { ownedEquipment: gear, trainingLevel },
    facts: todayFacts,
    plan: buildPitchPlan(todayFacts),
    library,
    trainingFocus: i % 3 === 1 ? 'lower' : 'upperPush',
    trainingGoal: sourceKind === 'power' ? '파워 향상' : '근력 향상',
    sourceKind,
    availableToday: gear,
    requestedMinutes: [30, 60, 90][i % 3],
    recentIds: new Set<string>(),
    rotationSeed: date,
    lastUpperKey: null,
    lastLowerKey: null,
    armUse: { planned: [], completed: [] },
    neverIds: i % 11 === 0 ? new Set([row]) : undefined,
    ...(sourceKind === 'custom' ? { workoutSignals: signals } : {}),
    coachVolume: i % 17 === 0 ? ('lighter' as const) : null,
  };
  const baseline = buildDailyPlan(input);
  const observer = decisionTrace();
  const actual = buildDailyPlan({ ...input, trace: observer.trace });
  assert.deepEqual(actual, baseline, 'observation changed plan ' + date);
  if (isHalted(actual)) {
    count('halted');
    continue;
  }
  if (actual.unavailable) {
    count('unavailable');
    continue;
  }
  plans++;
  const index = observer.save(library, actual.picks);
  const stored = { ...actual, sourceKind, decisionIndex: index };
  const codes = recordedFilters(index, [...library].reverse());
  assert.equal(
    recordedFilters(index, [...pool, { ...back, title: '이름 변경' }]).size,
    0
  );
  assert.equal(recordedFilters({ ...index, v: 2 as 1 }, library).size, 0);
  const ids = stored.picks.map((p) => p.exerciseId);
  for (const ex of library) {
    const reason = codes.get(ex.id);
    if (!reason) continue;
    count(reason);
    const reply = decisionLine(ex.title + ' 왜 빠졌어?', stored, library, ids, 0);
    if (reason === 'picked') assert.match(reply, /포함돼/);
    if (reason === 'equipment') assert.match(reply, /장비/);
    if (reason === 'level') assert.match(reply, /경력/);
    if (reason === 'never') assert.match(reply, /추천에서 제외/);
    if (reason === 'pain') assert.match(reply, /통증/);
    if (reason === 'posture') assert.match(reply, /자세/);
    if (reason === 'condition') assert.match(reply, /컨디션/);
    if (
      reason === 'eligible' &&
      !stored.omitOverhead &&
      stored.loadChange?.removedId !== ex.id
    )
      assert.match(reply, /기본 조건/);
    comparisons++;
    const before = planPrescription(ex, { goal: stored.goal }).sets;
    const after = planPrescription(ex, stored).sets;
    if (ids.includes(ex.id) && before !== after) {
      reduced++;
      const why = decisionLine(
        ex.title + ' 왜 세트가 줄었어?',
        stored,
        library,
        ids,
        0
      );
      assert.ok(why.includes(before + '세트') && why.includes(after + '세트'), why);
    }
  }
}
assert.ok(
  plans > 0 && reduced > 0 && summary.has('equipment') && summary.has('eligible')
);
console.log('PASS 180 paired runs', {
  plans,
  comparisons,
  reduced,
  distribution: Object.fromEntries(summary),
});

for (const text of [
  '4주 쉰 뒤 첫 스쿼트야. 중량을 1RM의 절반으로 줄였다고 무조건 안전한 건 아니지? 왜 그런 거야?',
  '무게를 반으로 줄였을 때 왜 항상 안전한 건 아니야?',
  '스쿼트 중량을 1RM의 50%로 바꿨다면 왜 무리가 될 수도 있어?',
]) {
  assert.equal(trainingQuestion(text), false, text);
  assert.equal(weightQuery(text), false, text);
}
for (const text of [
  '오늘 스쿼트 추천 중량이 왜 절반으로 나왔어? 안전 때문이야?',
  '내 일정에서 스쿼트 무게를 왜 줄였어? 안전 때문이야?',
  '스쿼트 중량이 왜 40kg으로 설정됐어?',
]) {
  assert.equal(trainingQuestion(text), true, text);
  assert.equal(weightQuery(text), true, text);
}
assert.equal(trainingQuestion('오늘 스쿼트 중량을 절반으로 줄여줘'), false);
assert.equal(weightQuery('내일 스쿼트 중량은 왜 달라?'), false);
