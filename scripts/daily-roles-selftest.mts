import assert from 'node:assert/strict';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';

import { buildDailyPlan, isHalted } from '../lib/report/daily-plan.ts';
import {
  dailyExercise,
  dailyTaken,
  dailyRole,
  overheadPress,
} from '../lib/report/daily-roles.ts';
import { dailyAlternatives } from '../lib/report/daily-selection.ts';
import { orderWithinSlot } from '../lib/report/exercise-order.ts';
import { freezePlan } from '../lib/workout/session-plan.ts';
import { DAILY_EQUIPMENT } from '../lib/report/equipment.ts';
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
// prettier-ignore
const exercises = [
  exercise("cc1f99c3-c33b-495c-a0b0-02e1c0387121", "벤치 프레스", "상체 스트렝스", "밀기", ["바벨", "벤치"], ["가슴", "삼두", "어깨"], "높음"),
  exercise("ae14fc46-956e-4568-a70d-78df6d703466", "풀업", "상체 스트렝스", "당기기", ["철봉"], ["견갑", "등", "이두", "손목·전완"], "높음"),
  exercise("99672396-0335-4fb8-beb1-d02d04b0ac00", "덤벨 벤치 프레스", "상체 스트렝스", "밀기", ["덤벨", "벤치"], ["가슴", "삼두", "어깨"], "높음"),
  exercise("bc079210-0481-4f9a-93f4-b1976c13da61", "인클라인 덤벨 프레스", "상체 스트렝스", "밀기", ["덤벨", "벤치"], ["가슴", "어깨", "삼두"], "높음"),
  exercise("d4ce2ed4-2092-4f9c-b321-31741963beff", "싱글암 덤벨 숄더 프레스", "상체 스트렝스", "밀기", ["덤벨"], ["어깨", "삼두", "코어"], "중간"),
  exercise("f9a30be4-1c48-492f-9467-e9731c38ab0f", "바벨 로우", "상체 스트렝스", "당기기", ["바벨"], ["견갑", "등", "이두"], "높음"),
  exercise("fa67d601-0cdd-4695-9792-4521d4d90d4d", "밀리터리 프레스", "상체 스트렝스", "밀기", ["바벨"], ["어깨", "삼두", "코어"], "높음"),
  exercise("f55d1b91-9fde-44a9-a955-88acb699c3cc", "덤벨 숄더 프레스", "상체 스트렝스", "밀기", ["덤벨", "벤치"], ["어깨", "삼두"], "높음"),
  exercise("37b9b6a9-5ef7-48d0-ab08-199c80c2b7b1", "사이드 레터럴 레이즈", "상체 스트렝스", "고립", ["덤벨"], ["어깨", "견갑"], "중간"),
  exercise("b5e3f111-4689-41fd-b7be-427fda40fdfd", "덤벨 리버스 런지", "하체 스트렝스", "런지", ["덤벨"], ["고관절", "햄스트링·둔근"], "중간"),
  exercise("7c6c8872-8e17-4a08-a5d9-bfbcc9e7644e", "베어 플랭크 숄더 탭", "코어", null, ["맨몸"], ["코어", "어깨"], "낮음"),
  exercise("321fafe4-e14e-41fe-b552-9fc5c0ab1e57", "스탠딩 밴드 팔로프 프레스", "코어", null, ["밴드"], ["코어"], "낮음"),
  exercise("753b3531-f21e-4342-985f-6cb9718fbf08", "덤벨 플로어 프레스", "상체 스트렝스", "밀기", ["덤벨"], ["가슴", "삼두", "어깨"], "중간"),
  exercise("042e00b3-2f64-449a-af63-e6cf75244653", "파이크 푸시업", "상체 스트렝스", "밀기", ["맨몸"], ["어깨", "삼두", "견갑"], "중간"),
  exercise("222cc849-e3de-4562-8174-26b856384093", "덤벨 푸시 프레스", "상체 스트렝스", "밀기", ["덤벨"], ["어깨", "삼두", "전신"], "높음"),
  exercise("ad50e37b-9ff8-4266-9b2a-af03b19c249b", "하프닐링 랜드마인 프레스", "상체 스트렝스", "밀기", ["바벨"], ["어깨", "견갑", "삼두", "코어"], "중간"),
  exercise("02f4256a-ce06-4728-8c5c-78651bd3156c", "바텀업 케틀벨 프레스", "상체 스트렝스", "밀기", ["케틀벨"], ["어깨", "견갑", "손목·전완", "코어"], "중간"),
  exercise("324ae715-2f02-4b31-ba40-525fe1ea48b2", "클로즈그립 벤치 프레스", "상체 스트렝스", "밀기", ["바벨", "벤치"], ["삼두", "가슴", "어깨"], "높음"),
  exercise("392a9d7e-c945-40dd-b529-9d0246a6150d", "바벨 런지", "하체 스트렝스", "런지", ["바벨"], ["고관절", "햄스트링·둔근", "코어"], "높음"),
  exercise("c702021c-f319-4a32-85d5-86e666bd7be1", "바벨 푸시 프레스", "파워", "밀기", ["바벨"], ["어깨", "고관절", "전신"], "높음"),
  exercise("45e00f5d-2857-4cb7-8079-7feb9f4a17ae", "시티드 덤벨 오버헤드 익스텐션", "상체 스트렝스", "고립", ["덤벨", "벤치"], ["삼두", "팔꿈치", "어깨"], "중간"),
  exercise("85c334b4-50b3-45ba-830c-93b3308c2dc5", "케이블 트라이셉스 푸시다운", "상체 스트렝스", "고립", ["케이블"], ["삼두", "팔꿈치"], "중간"),
  exercise("f1b81b21-b64a-4f53-8d2c-8d588361d347", "푸시업", "상체 스트렝스", "밀기", ["맨몸"], ["가슴", "삼두", "코어"], "중간"),
  exercise("fc480738-044d-48eb-bb61-51089cd8abc7", "랫 풀다운", "상체 스트렝스", "당기기", ["머신"], ["견갑", "등", "이두"], "중간"),
  exercise("c128a50e-a1fb-4687-875c-44c15093b3dd", "친업", "상체 스트렝스", "당기기", ["철봉"], ["등", "견갑", "이두", "손목·전완"], "높음"),
  exercise("8a1aa457-756b-4169-9a35-4c4bf0f15623", "45° 백 익스텐션", "하체 스트렝스", "힌지", ["머신"], ["햄스트링·둔근", "코어"], "중간"),
  exercise("d4ac893f-c252-4da3-9512-917e7fc561ed", "스탠딩 로우 투 하이 케이블 로우", "상체 스트렝스", "당기기", ["케이블"], ["등", "견갑", "이두"], "중간"),
  exercise("d8451540-fd85-42b2-9cf8-867f4a59b086", "바벨 시티드 박스 스쿼트 점프", "파워", "스쿼트", ["바벨", "박스"], ["고관절", "햄스트링·둔근", "전신"], "높음"),
  exercise("6b204b36-d854-4b21-9619-da8a3dda0a52", "인클라인 플라이오 푸시업", "파워", "밀기", ["벤치"], ["어깨", "가슴", "삼두"], "중간"),
  exercise("5b19a6d2-a9e0-4e08-9a97-4044952fba8e", "박스 점프", "파워", "스쿼트", ["박스"], ["고관절", "햄스트링·둔근", "전신"], "높음"),
  exercise("e905e93a-9e7c-46fc-bc14-e67f38f78d35", "덤벨 워킹 런지", "하체 스트렝스", "런지", ["덤벨"], ["고관절", "햄스트링·둔근"], "중간"),
];

const byId = new Map(exercises.map((x) => [x.id, x]));
function get(title: string) {
  const x = exercises.find((a) => a.title === title);
  assert.ok(x, title);
  return x;
}
const db = get('덤벨 벤치 프레스'),
  incline = get('인클라인 덤벨 프레스');
const push = get('덤벨 푸시 프레스'),
  shoulder = get('덤벨 숄더 프레스');
const flat = get('덤벨 플로어 프레스');
const normals = exercises.filter((x) => overheadPress(x.id));
assert.equal(normals.length, 7);
for (const x of normals)
  for (const y of normals) assert.ok(dailyTaken(x.id, new Set([y.id])));
for (const title of [
  '하프닐링 랜드마인 프레스',
  '시티드 덤벨 오버헤드 익스텐션',
  '인클라인 덤벨 프레스',
])
  assert.ok(!overheadPress(get(title).id));
assert.ok(dailyTaken(get('바벨 런지').id, new Set([get('덤벨 워킹 런지').id])));
assert.ok(dailyTaken(get('풀업').id, new Set([get('랫 풀다운').id])));
assert.ok(dailyTaken(get('클로즈그립 벤치 프레스').id, new Set([flat.id])));
assert.ok(
  dailyTaken(
    get('클로즈그립 벤치 프레스').id,
    new Set([get('케이블 트라이셉스 푸시다운').id])
  )
);
assert.equal(dailyExercise(push).category, '파워');
assert.equal(push.category, '상체 스트렝스');
const ordered = orderWithinSlot('main', [shoulder, incline, db, push]);
assert.deepEqual(ordered, [push, db, incline, shoulder]);
assert.deepEqual(orderWithinSlot('main', ordered), ordered);

function make(gear: string[], minutes: number, seed: number, power = false) {
  const built = buildDailyPlan({
    user: { ownedEquipment: [], trainingLevel: '중급' },
    facts,
    plan: buildPitchPlan(facts),
    library: exercises,
    availableToday: ['맨몸', ...gear],
    trainingGoal: power ? '파워 향상' : '근력 향상',
    trainingFocus: power ? 'upper' : 'upperPush',
    requestedMinutes: minutes,
    recentIds: new Set(),
    rotationSeed: String(seed),
    lastLowerKey: null,
    lastUpperKey: null,
    sourceKind: power ? 'power' : 'weight',
  });
  if (isHalted(built) || built.unavailable) throw new Error('unexpected failure');
  const ids = built.picks.map((x) => x.exerciseId);
  const frozen = freezePlan(
    built.theme.key,
    built.theme.label,
    built.picks,
    byId,
    built.goal,
    built.volume
  );
  assert.deepEqual(
    frozen.exercises.map((x) => x.id),
    ids
  );
  const taken = new Set<string>();
  for (const p of built.picks.filter((x) => x.slot === 'main')) {
    assert.ok(!dailyTaken(p.exerciseId, taken));
    taken.add(p.exerciseId);
  }
  assert.ok(ids.filter(overheadPress).length <= 1);
  if (!power) assert.ok(!ids.some((id) => dailyRole(id)?.role === '파워'));
  return ids;
}
for (let i = 0; i < 32; i++) {
  for (const n of [45, 60, 75, 90]) {
    const dbOnly = make(['덤벨'], n, i);
    assert.ok(dbOnly.includes(flat.id));
    assert.ok(!dbOnly.includes(db.id));
    assert.ok(!make(['덤벨', '벤치'], n, i).includes(incline.id));
    const adjustable = make(['덤벨', '각도 조절 벤치'], n, i);
    if (n === 90) {
      assert.deepEqual(adjustable.slice(0, 2), [db.id, incline.id]);
      assert.ok(adjustable.includes(get('사이드 레터럴 레이즈').id));
    }
    make([...DAILY_EQUIPMENT], n, i);
    make(['덤벨'], n, i, true);
  }
}
const swaps = dailyAlternatives(
  exercises,
  exercises,
  [db.id, shoulder.id],
  db.id,
  { goal: '근력 향상', theme: { key: 'upper' }, focus: 'upperPush', minutes: 90 },
  facts,
  { planned: [], completed: [] },
  new Map()
);
assert.ok(swaps.includes(flat));
assert.ok(!swaps.some((x) => overheadPress(x.id)));
console.log('Daily roles, gear, ordering and alternatives passed');
