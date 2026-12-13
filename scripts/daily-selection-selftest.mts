// 오프라인 회귀 검사. 회원·서버·DB 없이 생성부터 표시, 운동 시작, 교체 추천까지 같은 라이브러리 ID로 확인한다.
import assert from 'node:assert/strict';
import { buildDailyPlan, isHalted, planReasonLines } from '../lib/report/daily-plan.ts';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { movement, variantTaken } from '../lib/report/daily-movements.ts';
import {
  armOptions,
  armCandidates,
  dailyEligibility,
  dailyAlternatives,
} from '../lib/report/daily-selection.ts';
import {
  DAILY_EQUIPMENT,
  SELECTABLE_EQUIPMENT,
  normalizeDailyEquipment,
  dailyEquipmentPool,
} from '../lib/report/equipment.ts';
import { orderWithinSlot } from '../lib/report/exercise-order.ts';
import { freezePlan } from '../lib/workout/session-plan.ts';

function exercise(
  id: string,
  title: string,
  category: string,
  movementPattern: string | null,
  equipment: string[],
  bodyParts: string[],
  intensity: string
) {
  return {
    id,
    title,
    category,
    movementPattern,
    equipment,
    bodyParts,
    intensity,
    sets: 2,
    reps: 8,
    holdSeconds: null,
    perSide: false,
    restSeconds: 60,
    difficulty: '중급',
    thumbPath: null,
  };
}
// prettier-ignore
const moves = {
  dbRow:exercise('0968eec9-5c6d-4d90-8b63-01b3f6384f62','덤벨 벤트오버 로우','상체 스트렝스','당기기',['덤벨'],['등', '견갑', '이두', '코어'],'중간'),
  row:exercise('f9a30be4-1c48-492f-9467-e9731c38ab0f','바벨 로우','상체 스트렝스','당기기',['바벨'],['견갑', '등', '이두'],'높음'),
  pullUp:exercise('ae14fc46-956e-4568-a70d-78df6d703466','풀업','상체 스트렝스','당기기',['철봉'],['견갑', '등', '이두', '손목·전완'],'높음'),
  curl:exercise('91d762a0-bfd1-4013-85d1-f605065c2aa2','덤벨 컬','상체 스트렝스','고립',['덤벨'],['이두', '팔꿈치'],'중간'),
  hammer:exercise('5fbf7e4f-28f4-472c-93e7-706377b1e5ca','덤벨 해머 컬','상체 스트렝스','고립',['덤벨'],['이두', '손목·전완', '팔꿈치'],'중간'),
  pushdown:exercise('85c334b4-50b3-45ba-830c-93b3308c2dc5','케이블 트라이셉스 푸시다운','상체 스트렝스','고립',['케이블'],['삼두', '팔꿈치'],'중간'),
  bench:exercise('cc1f99c3-c33b-495c-a0b0-02e1c0387121','벤치 프레스','상체 스트렝스','밀기',['바벨', '벤치'],['가슴', '삼두', '어깨'],'높음'),
  closePress:exercise('324ae715-2f02-4b31-ba40-525fe1ea48b2','클로즈그립 벤치 프레스','상체 스트렝스','밀기',['바벨', '벤치'],['삼두', '가슴', '어깨'],'높음'),
  press:exercise('d4ce2ed4-2092-4f9c-b321-31741963beff','싱글암 덤벨 숄더 프레스','상체 스트렝스','밀기',['덤벨'],['어깨', '삼두', '코어'],'중간'),
  deadBug:exercise('402d7bab-a25f-40cf-be66-46999ea41b9f','데드버그','코어',null,['맨몸'],['코어'],'낮음'),
  plank:exercise('c875882f-fae9-4a20-9bb3-5ba8ba1ccc5f','고관절 외전 사이드 플랭크','코어',null,['맨몸'],['코어', '고관절', '햄스트링·둔근'],'낮음'),
  clap:exercise('f60ca4bb-9189-4034-aee8-1d4ac954351f','박수 푸시업','파워','밀기',['맨몸'],['어깨', '가슴', '삼두'],'높음'),
  plyo:exercise('4a63d7ac-ffe5-46bf-821c-e680b36b06ff','플라이오 푸시업','파워','밀기',['맨몸'],['어깨', '가슴', '삼두'],'높음'),
  slam:exercise('5a2480cc-db5b-4b65-ad0c-d1d8f5317d9e','메디신볼 머리 위 내리치기 (오버헤드 슬램)','파워','당기기',['메디신볼'],['등', '코어', '전신'],'높음'),
  snatch:exercise('222ebb46-f2c0-4e58-bf8e-72e813e3746b','덤벨 스내치 (한 팔)','파워','힌지',['덤벨'],['고관절', '햄스트링·둔근', '어깨', '전신'],'높음'),
  pinPress:exercise('3477de25-20c4-41ea-852b-cfd72a46732d','오버커밍 벤치 핀 프레스','파워','밀기',['바벨', '벤치'],['가슴', '삼두', '어깨'],'높음'),
  trap:exercise('89813fa8-d852-46c3-9f09-1481f19b6a78','트랩바 데드리프트','하체 스트렝스','힌지',['바벨'],['햄스트링·둔근', '고관절', '등', '손목·전완'],'높음'),
  bosu:exercise('e4329d32-7532-4708-914b-6e2182fe8107','보수볼 싱글렉 RDL','하체 스트렝스','힌지',['맨몸'],['햄스트링·둔근', '고관절'],'중간'),
  back:exercise('868d711f-84fb-42f3-8693-a1e02ac725e9','바벨 백 스쿼트','하체 스트렝스','스쿼트',['바벨'],['고관절', '햄스트링·둔근', '코어'],'높음'),
  step:exercise('3d7e1569-7ff4-4869-8da4-cf61a1566ed4','덤벨 스텝업','하체 스트렝스','런지',['덤벨'],['고관절', '햄스트링·둔근'],'중간'),
  bandCurl:exercise('4d9e09d9-5d9e-43a0-850d-cd916c1a4764','에센트릭 밴드 바이셉스 컬','암케어',null,['밴드'],['이두', '팔꿈치'],'중간'),
  bandPushdown:exercise('f554831b-75fc-4507-afa7-8fd35c181f9f','밴드 트라이셉스 푸시다운','암케어',null,['밴드'],['삼두', '팔꿈치'],'낮음'),
  barLunge:exercise('392a9d7e-c945-40dd-b529-9d0246a6150d','바벨 런지','하체 스트렝스','런지',['바벨'],['고관절', '햄스트링·둔근', '코어'],'높음'),
  dbLunge:exercise('b5e3f111-4689-41fd-b7be-427fda40fdfd','덤벨 리버스 런지','하체 스트렝스','런지',['덤벨'],['고관절', '햄스트링·둔근'],'중간'),
  landmine:exercise('ad50e37b-9ff8-4266-9b2a-af03b19c249b','하프닐링 랜드마인 프레스','상체 스트렝스','밀기',['바벨'],['어깨', '견갑', '삼두', '코어'],'중간'),
  dbBench:exercise('99672396-0335-4fb8-beb1-d02d04b0ac00','덤벨 벤치 프레스','상체 스트렝스','밀기',['덤벨', '벤치'],['가슴', '삼두', '어깨'],'높음'),
  triceps:exercise('9c3e9e11-ac5c-4fd5-803e-36c6aed65f83','덤벨 라잉 트라이셉스 익스텐션','상체 스트렝스','고립',['덤벨', '벤치'],['삼두', '팔꿈치'],'중간'),
};
const {
  dbRow,
  row,
  pullUp,
  curl,
  hammer,
  pushdown,
  bench,
  closePress,
  press,
  deadBug,
  plank,
  clap,
  plyo,
  slam,
  snatch,
  pinPress,
  trap,
  bosu,
  back,
  step,
  bandCurl,
  bandPushdown,
  barLunge,
  dbLunge,
  landmine,
  dbBench,
  triceps,
} = moves;
const date = '2026-12-12';
const facts = buildFacts({
  nickname: 'QA',
  age: 24,
  heightCm: 180,
  trainingLevel: '중급',
  today: new Date(date + 'T09:00:00+09:00'),
  logs: [],
  memos: [],
  baselineDailyLoad: 100,
  checkins: [
    {
      date,
      condition: 8,
      sleep: '보통',
      sleepQuality: 3,
      throwPlan: '없음',
      preferredWorkout: '웨이트',
      preferredParts: [],
      shoulder: '정상',
      elbow: '정상',
      wrist: '정상',
      lowerBack: '정상',
      lowerBody: '정상',
    },
  ],
});
const plan = buildPitchPlan(facts);
const emptyUse = { planned: [], completed: [] };
type Move = typeof row;
const all = Object.values(moves);
const gear = [...DAILY_EQUIPMENT];
assert.deepEqual(dailyEquipmentPool([trap, bench], ['트랩바']).pool, [trap]);
for (const old of ['랙', '안전핀', '각도 조절 벤치']) assert.ok(!gear.includes(old));
assert.deepEqual(normalizeDailyEquipment(['바벨', '랙', '벤치', '각도 조절 벤치', '안전핀']), ['바벨', '벤치']);
assert.deepEqual(normalizeDailyEquipment(['각도 조절 벤치']), ['벤치']);
assert.deepEqual(dailyEquipmentPool([trap, bench], ['바벨', '벤치']).pool, [bench]);
assert.deepEqual(dailyEquipmentPool([back, bench], ['바벨']).pool, [back]);
assert.deepEqual(dailyEquipmentPool([back, bench], ['랙']).pool, []);
assert.deepEqual(dailyEquipmentPool([back, bench], ['벤치']).pool, []);
assert.deepEqual(dailyEquipmentPool([pinPress], [...gear, '안전핀']).pool, []);
assert.equal(dailyEquipmentPool([pinPress], gear).bestAddition, null);
assert.deepEqual(dailyEquipmentPool([step], ['덤벨', '박스']).pool, [step]);
assert.deepEqual(dailyEquipmentPool([bench, trap, bosu], []).pool, [bench]);
const basic = dailyEligibility(facts, '입문', SELECTABLE_EQUIPMENT);
for (const x of [back, barLunge, closePress]) assert.ok(basic(x), x.title);
for (const x of [trap, bosu, snatch, pinPress, landmine])
  assert.ok(!basic(x), x.title);
assert.ok(!dailyEligibility(facts, '초급', ['바벨', '랙'])(pinPress));
assert.ok(!dailyEligibility(facts, '입문', gear)(snatch));
assert.ok(!dailyEligibility(facts, '입문', gear)(pinPress));
assert.ok(!dailyEligibility(facts, '중급', gear)(pinPress));
assert.ok(!dailyEligibility(facts, '상급', [...gear, '랙', '안전핀'])(pinPress));
assert.ok(dailyEligibility(facts, '중급', gear)(closePress));
assert.ok(!dailyEligibility(facts, '중급', ['덤벨'])(step));
assert.ok(dailyEligibility(facts, '중급', ['덤벨', '스텝박스'])(step));
const condition = (change: Partial<NonNullable<typeof facts.condition.today>>) => ({
  ...facts,
  condition: { ...facts.condition, today: { ...facts.condition.today!, ...change } },
});
const shoulder = dailyEligibility(condition({ shoulder: '통증' }), '상급', gear);
for (const x of [back, barLunge, press, plank]) assert.ok(!shoulder(x));
assert.ok(!dailyEligibility(condition({ wrist: '통증' }), '상급', gear)(dbRow));
assert.deepEqual(armOptions(condition({ armFatigue: 5 })), []);
assert.deepEqual(armOptions(condition({ elbow: '통증' })), []);
assert.deepEqual(
  armOptions(facts, { planned: [bandCurl.id], completed: [bandPushdown.id] }),
  []
);
assert.deepEqual(armOptions(facts, { planned: [bandCurl.id], completed: [] }), [
  '삼두',
]);
assert.equal(
  armCandidates([curl, pushdown], null, ['이두', '삼두'], new Map([[hammer.id, 0]]))[0]
    .id,
  pushdown.id
);
for (const [a, b] of [
  [barLunge, dbLunge],
  [row, dbRow],
  [bench, closePress],
  [dbBench, closePress],
  [curl, hammer],
  [plyo, clap],
]) {
  assert.ok(variantTaken(a.id, new Set([b.id])));
}
assert.ok(!variantTaken(row.id, new Set([pullUp.id])));
assert.ok(!variantTaken(landmine.id, new Set([bench.id])));
function make(
  library: Move[],
  focus: string,
  min: number,
  planned: string[] = [],
  completed: string[] = [],
  goal = '근력 향상'
) {
  const built = buildDailyPlan({
    user: { ownedEquipment: gear, trainingLevel: '중급' },
    facts,
    plan,
    library,
    trainingFocus: focus,
    trainingGoal: goal,
    availableToday: gear,
    requestedMinutes: min,
    recentIds: new Set(),
    rotationSeed: 'qa',
    lastUpperKey: null,
    lastLowerKey: null,
    armUse: { planned, completed },
  });
  if (isHalted(built)) throw new Error('unexpected halt');
  const frozen = freezePlan(
    built.theme.key,
    built.theme.label,
    built.picks,
    new Map(library.map((x) => [x.id, x])),
    built.goal,
    built.volume
  );
  assert.deepEqual(
    frozen.exercises.map((x) => x.id),
    built.picks.map((x) => x.exerciseId)
  );
  return { built, ids: built.picks.map((p) => p.exerciseId) };
}
const empty = make([clap, slam, press, curl, plank], 'upperPull', 90);
assert.deepEqual(empty.ids, []);
assert.match(empty.built.unavailable ?? '', /당기기.*장비|당기기.*덤벨/);
assert.equal(empty.built.estimatedMinutes, 0);
assert.ok(make([bench, plank], 'upper', 60, [], [], '파워 향상').built.unavailable);
assert.match(planReasonLines(make([press, plank], 'upper', 60).built)[0], /당기기/);
const pulls = [dbRow, hammer, curl, press, plank, deadBug];
for (const min of [45, 60, 75, 90]) {
  const { ids } = make(pulls, 'upperPull', min);
  assert.equal(ids[0], dbRow.id);
  assert.equal(ids.filter((x) => movement(x).arm).length, min === 45 ? 0 : 1);
  assert.ok(!ids.includes(press.id));
  if (min >= 60) assert.equal(movement(ids[1]).arm, '이두');
  if (min >= 75) assert.ok(ids.includes(plank.id) && ids.includes(deadBug.id));
  const p = make([press, closePress, plank], 'upperPush', min);
  assert.equal(p.ids.includes(closePress.id), min >= 60);
  if (min >= 60) assert.ok(p.ids.indexOf(press.id) < p.ids.indexOf(closePress.id));
}
for (const [planned, completed] of [
  [[bandCurl.id], []],
  [[], [bandCurl.id]],
]) {
  assert.ok(
    make(pulls, 'upperPull', 60, planned, completed).ids.every((x) => !movement(x).arm)
  );
}
const push = make(
  [bench, closePress, press, pushdown, triceps, dbBench, curl, deadBug],
  'upperPush',
  90
);
assert.ok(!push.ids.includes(curl.id));
assert.equal(push.ids.filter((x) => movement(x).arm).length, 1);
assert.ok(
  push.ids.filter((x) => [bench, dbBench, closePress].some((b) => b.id === x)).length <=
    1
);
assert.deepEqual(orderWithinSlot('main', [curl, closePress, press, plyo]), [
  plyo,
  press,
  closePress,
  curl,
]);
const alt = (id: string, others: Move[], focus: string, planned: string[] = []) =>
  dailyAlternatives(
    all,
    all,
    [id, ...others.map((x) => x.id)],
    id,
    { theme: { key: 'upper' }, goal: '근력 향상', focus, minutes: 60 },
    facts,
    { ...emptyUse, planned },
    new Map()
  );
assert.deepEqual(
  alt(curl.id, [row], 'upperPull').map((x) => x.id),
  [hammer.id]
);
assert.equal(alt(curl.id, [row], 'upperPull', [bandCurl.id]).length, 0);
assert.ok(!alt(press.id, [bench], 'upperPush').includes(dbBench));
assert.ok(!alt(dbRow.id, [pullUp], 'upperPull').includes(press));
assert.ok(!alt(pushdown.id, [bench], 'upperPush').includes(closePress));
assert.ok(!alt(plank.id, [deadBug], 'upperPull').includes(deadBug));
console.log('Daily training stages 1–4 passed');
