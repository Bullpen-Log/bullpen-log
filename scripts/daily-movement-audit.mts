// Run with node --import ./scripts/alias-register.mjs scripts/daily-movement-audit.mts <library.json>
// The snapshot is read-only. No account, server or training history is needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { buildDailyPlan, isHalted } from '../lib/report/daily-plan.ts';
import { selectionFacts, type DailyIntent } from '../lib/report/daily-intent.ts';
import { dailyRole, dailyTaken, dailyExercise } from '../lib/report/daily-roles.ts';
import { movement, variantTaken } from '../lib/report/daily-movements.ts';
import { coreProfiles } from '../lib/report/core-roles.ts';
import { dailyEligibility, dailyAlternatives, isRecoveryLight } from '../lib/report/daily-selection.ts';
import { DAILY_EQUIPMENT, dailyEquipmentPool } from '../lib/report/equipment.ts';
import { filterByLevel } from '../lib/report/personalize.ts';
import { freezePlan } from '../lib/workout/session-plan.ts';
import { orderWithinSlot } from '../lib/report/exercise-order.ts';
import { similarExercises } from '../lib/workout/swap.ts';
import { intensityLevel } from '../lib/exercise-meta.ts';

type Exercise =
  Parameters<typeof freezePlan>[3] extends Map<string, infer T>
    ? T & { difficulty: string | null; movementPattern: string | null; hiddenAt: string | null }
    : never;
const raw: Exercise[] = JSON.parse(
  readFileSync(process.argv[2] ?? '.sim/library.json', 'utf8')
).exerciseVideo;
const library = raw.filter((e) => !e.hiddenAt && e.category !== '나중에 촬영');
const byId = new Map(library.map((e) => [e.id, e]));
const byTitle = new Map(library.map((e) => [e.title, e]));
const get = (title: string) => {
  const e = byTitle.get(title);
  assert.ok(e, title);
  return e;
};
const lifts = library.filter((e) => e.category.endsWith('스트렝스') || e.category === '파워');
const cores = library.filter((e) => e.category === '코어');
assert.deepEqual(
  lifts.filter((e) => !dailyRole(e.id)).map((e) => e.title),
  []
);
assert.deepEqual(
  cores.filter((e) => !coreProfiles.has(e.id)).map((e) => e.title),
  []
);

// Independent cases so removing a family from the table also fails the audit.
const groups = [
  ['펜들레이 로우', '바벨 로우', '덤벨 벤트오버 로우', '벤트오버 원판 로우 아이소 홀드'],
  ['스피드 밴드 로우', '하프닐링 밴드 로우', '싱글암 밴드 로우 아이소 홀드'],
  ['바벨 스피드 벤치 프레스', '밴드 스피드 벤치 프레스', '벤치 프레스', '덤벨 벤치 프레스'],
  ['푸시업', '중량 푸시업', '플라이오 푸시업', '박수 푸시업', '인클라인 플라이오 푸시업'],
  ['덤벨 푸시 프레스', '바벨 푸시 프레스', '덤벨 숄더 프레스', '밀리터리 프레스'],
  ['바벨 런지', '덤벨 리버스 런지', '덤벨 워킹 런지', '싱글암 케틀벨 리버스 런지'],
  ['스피드 불가리안 스플릿 스쿼트', '불가리안 스플릿 스쿼트', '덤벨 스플릿 스쿼트'],
  ['밴드 저항 익스플로시브 레터럴 런지', '레터럴 런지', '덤벨 레터럴 런지', '랜드마인 레터럴 런지'],
  ['바벨 박스 스쿼트', '고블렛 박스 스쿼트', '바벨 백 스쿼트'],
  ['밴드 저항 데드리프트', '밴드 스모 데드리프트', '데드리프트', '트랩바 데드리프트'],
  ['바벨 RDL', '덤벨 RDL', '랜드마인 RDL'],
  ['덤벨 파머스 캐리', '싱글암 파머스 캐리', '수트케이스 캐리 마치', '웨이터 캐리 마치'],
  ['데드버그', '짐볼 데드버그', '밴드 저항 데드버그'],
  ['스탠딩 밴드 팔로프 프레스', '하프닐링 밴드 팔로프 프레스', '케이블 안티 로테이션 홀드'],
  ['케이블 찹', '하프닐링 덤벨 찹', '스플릿 스탠스 워터볼 찹'],
  ['코펜하겐 플랭크', '숏 레버 코펜하겐'],
  ['밴드 스타 스텝', '밴드 사이드 스텝', '밴드 몬스터 워크'],
  ['90/90 힙 스위치', '90/90 힙 스위치 + 익스텐션'],
  ['힙 플렉서 스트레치', '힙 플렉서 스트레치 + 회전', '힙 플렉서 스트레치 (발 잡고)'],
  ['어덕터 록백', '어덕터 록백 + 스레드 더 니들'],
  ['밴드 광배 스트레치', '싱글암 밴드 광배 스트레치'],
];
const testGroup = new Map(groups.flatMap((g, i) => g.map((title) => [get(title).id, i] as const)));
const gear = [
  [],
  ['덤벨'],
  ['바벨'],
  ['케틀벨'],
  ['밴드', '철봉'],
  ['덤벨', '벤치', '밴드'],
  ['바벨', '덤벨', '벤치', '철봉', '케틀벨', '박스'],
  ['메디신볼', '케이블', '머신'],
  [...DAILY_EQUIPMENT],
];
const intents: [DailyIntent['sourceKind'], DailyIntent['sourceFocus'], string][] = [
  ['power', 'upper', '파워 향상'],
  ['power', 'lower', '파워 향상'],
  ['weight', 'upper', '근력 향상'],
  ['weight', 'lower', '근력 향상'],
  ['weight', 'upperPush', '근력 향상'],
  ['weight', 'upperPull', '근력 향상'],
  ['recovery', null, '컨디셔닝'],
  ['custom', null, '근력 향상'],
  ['custom', null, '컨디셔닝'],
];
const counts = { generated: 0, unavailable: 0, power: 0, assists: 0, alternatives: 0, ordered: 0 };
const failures = new Map<string, number>();
const unavailable = new Map<string, number>();
function fail(what: string) {
  failures.set(what, (failures.get(what) ?? 0) + 1);
}
const day = '2026-12-12';
for (const trainingLevel of ['입문', '초급', '중급', '상급']) {
  const original = buildFacts({
    nickname: 'QA',
    age: 24,
    heightCm: 180,
    trainingLevel,
    today: new Date(day + 'T09:00:00+09:00'),
    logs: [],
    memos: [],
    baselineDailyLoad: 100,
    checkins: [
      {
        date: day,
        condition: 8,
        sleep: '보통',
        sleepQuality: 3,
        preferredParts: [],
        shoulder: '정상',
        elbow: '정상',
        wrist: '정상',
        lowerBack: '정상',
        lowerBody: '정상',
      },
    ],
  });
  for (const [sourceKind, sourceFocus, trainingGoal] of intents) {
    const facts = selectionFacts(original, { sourceKind, sourceFocus });
    const assist = sourceKind === 'custom' && trainingGoal === '컨디셔닝';
    // 보조 날을 만드는 조건은 통증 회피·하체 휴식 규칙의 변경 여부와 독립적으로 구성한다.
    if (assist) facts.load.zone = 'caution';
    const plan = buildPitchPlan(facts);
    for (const list of gear) {
      const availableToday = ['맨몸', ...list];
      const pool = filterByLevel(dailyEquipmentPool(library, availableToday).pool, trainingLevel)
        .pool.map(dailyExercise)
        .filter(dailyEligibility(facts, trainingLevel, availableToday));
      const allowed = new Set(pool.map((e) => e.id));
      for (const requestedMinutes of [30, 45, 60, 75, 90])
        for (let seed = 0; seed < 6; seed++) {
          const built = buildDailyPlan({
            user: { ownedEquipment: [], trainingLevel },
            facts,
            plan,
            library,
            availableToday,
            trainingGoal,
            trainingFocus: sourceFocus,
            requestedMinutes,
            pin: seed % 2 === 0,
            recentIds: new Set(),
            rotationSeed: String(seed),
            lastLowerKey: null,
            lastUpperKey: null,
            sourceKind,
          });
          assert.ok(!isHalted(built));
          if (built.unavailable || !built.picks.length) {
            const label = [sourceKind, sourceFocus, list.join('+') || '맨몸'].join(' ');
            unavailable.set(label, (unavailable.get(label) ?? 0) + 1);
            if (built.picks.length || !built.unavailable) fail('제한 안내와 목록 불일치');
            counts.unavailable++;
            continue;
          }
          counts.generated++;
          if (built.theme.key === 'assist') counts.assists++;
          if (sourceKind === 'power') counts.power++;
          const ids = built.picks.map((p) => p.exerciseId);
          const taken = new Set<string>(),
            independent = new Set<number>();
          let pastPower = false,
            pastPrimary = false,
            previousPower = -1;
          for (const pick of built.picks) {
            const id = pick.exerciseId,
              ex = dailyExercise(byId.get(id)!);
            if (!allowed.has(id)) fail('장비·경력 ' + ex.title);
            if (taken.has(id) || variantTaken(id, taken)) fail('변형 ' + ex.title);
            const g = testGroup.get(id);
            if (movement(id).arm && requestedMinutes < 60) fail('짧은 날 팔 운동');
            if (
              sourceKind === 'recovery' &&
              built.theme.key === 'recovery' &&
              intensityLevel(ex.intensity) > intensityLevel('낮음')
            )
              fail('회복 강도');
            if (g != null) {
              if (independent.has(g)) fail('동일 계열 ' + groups[g][0]);
              independent.add(g);
            }
            if (pick.slot === 'main' && dailyRole(id)) {
              if (dailyTaken(id, taken)) fail('역할 ' + ex.title);
              const role = dailyRole(id)!.role;
              if (role === '파워') {
                const level = intensityLevel(ex.intensity);
                if (pastPower || previousPower > level) fail('파워 순서');
                previousPower = level;
              } else {
                pastPower = true;
                if (role === '근력 본운동' && pastPrimary) fail('보조 뒤 본운동 ' + ex.title);
                if (role !== '근력 본운동') pastPrimary = true;
              }
            }
            taken.add(id);
          }
          if (sourceKind === 'power' && previousPower < 0) fail('파워 없는 파워 일정');
          if (sourceKind === 'weight' && previousPower >= 0) fail('웨이트에 파워 포함');
          const main = built.picks
            .filter((p) => p.slot === 'main')
            .map((p) => dailyRole(p.exerciseId)?.role);
          if (sourceKind === 'power' && main.some((x) => x !== '파워') && !main.includes('근력 본운동'))
            fail('복합 운동 없이 보조만 추가');
          counts.ordered++;
          const frozen = freezePlan(
            built.theme.key,
            built.theme.label,
            built.picks,
            byId,
            built.goal,
            built.volume
          );
          if (frozen.exercises.some((e, i) => ids[i] !== e.id) || frozen.exercises.length !== ids.length)
            fail('운동 시작 시 순서 변경');
          if (seed !== 0) continue;
          for (const id of ids) {
            const target = dailyExercise(byId.get(id)!);
            const choices = dailyAlternatives(
              pool,
              library,
              ids,
              id,
              built,
              facts,
              { planned: [], completed: [] },
              new Map()
            );
            const others = new Set(ids.filter((x) => x !== id));
            for (const { exercise: alt } of similarExercises(target, choices, taken)) {
              counts.alternatives++;
              if (!allowed.has(alt.id) || alt.id === target.id || others.has(alt.id))
                fail('교체 불가 후보');
              if (built.theme.key === 'recovery' && !isRecoveryLight(alt)) fail('회복일 교체 강도');
              if (
                (built.theme.key === 'upper' || built.theme.key === 'lower') &&
                built.goal !== '컨디셔닝' &&
                dailyTaken(alt.id, others)
              )
                fail('교체 후 같은 방향');
              const group = testGroup.get(alt.id);
              if (
                variantTaken(alt.id, others) ||
                (group != null && [...others].some((x) => testGroup.get(x) === group))
              )
                fail('교체 후 변형 ' + alt.title);
            }
          }
        }
    }
  }
}
console.log({
  rows: raw.length,
  visible: library.length,
  lifts: lifts.length,
  cores: cores.length,
  ...counts,
});
console.log('Unavailable', Object.fromEntries(unavailable));
console.log('Failures', Object.fromEntries([...failures].sort((a, b) => b[1] - a[1]).slice(0, 30)));
assert.equal(failures.size, 0);
assert.ok(counts.generated > 0 && counts.assists > 0 && counts.power > 0 && counts.alternatives > 0);
// A changed snapshot should never stop providing any of the full-equipment plans silently.
assert.ok(![...unavailable.keys()].some((key) => key.endsWith(DAILY_EQUIPMENT.join('+'))));
assert.equal(counts.generated + counts.unavailable, 4 * 5 * 6 * gear.length * intents.length);
assert.equal(counts.ordered, counts.generated);
for (const row of ['시티드 케이블 로우', '싱글암 덤벨 로우', '체스트 서포티드 덤벨 로우']) {
  assert.ok(dailyTaken(get(row).id, new Set([get('펜들레이 로우').id])));
}

for (const group of groups) {
  for (const a of group)
    for (const b of group) {
      assert.ok(dailyTaken(get(a).id, new Set([get(b).id])), a + ' / ' + b);
    }
}
for (const [a, b] of [
  ['펜들레이 로우', '풀업'],
  ['덤벨 벤치 프레스', '인클라인 덤벨 프레스'],
  ['덤벨 리버스 런지', '덤벨 RDL'],
  ['케틀벨 스윙', '힙 쓰러스트'],
  ['박스 점프', '바벨 백 스쿼트'],
  ['데드버그', '버드독'],
])
  assert.ok(!dailyTaken(get(a).id, new Set([get(b).id])), a + ' / ' + b);
const press = dailyExercise(get('덤벨 푸시 프레스'));
assert.equal(press.category, '파워');
const alternatePower = dailyAlternatives(
  library,
  library,
  [press.id],
  press.id,
  { goal: '파워 향상', theme: { key: 'upper' }, minutes: 60 },
  buildFacts({
    nickname: 'QA',
    age: 24,
    heightCm: 180,
    trainingLevel: '상급',
    today: new Date(day + 'T09:00:00+09:00'),
    logs: [],
    memos: [],
    checkins: [],
  }),
  { planned: [], completed: [] },
  new Map()
);
assert.ok(similarExercises(press, alternatePower, new Set([press.id])).length > 0);
// 장비와 최근 기록에 따라 드물게 같이 선택되는 조합도 양쪽 순서로 검사한다.
const priorityOf = (e: Exercise) => {
  const role = dailyRole(e.id)?.role;
  return role === '파워' ? 0 : role === '근력 본운동' ? 1 : 2;
};
let pairs = 0;
for (const first of lifts) {
  for (const second of lifts) {
    if (priorityOf(first) >= priorityOf(second)) continue;
    for (const input of [[first, second], [second, first]]) {
      const actual = orderWithinSlot('main', input);
      assert.equal(actual[0].id, first.id, first.title + ' / ' + second.title);
      pairs++;
    }
  }
}
console.log('Ordered pairs', pairs);
const ordered = orderWithinSlot(
  'main',
  ['덤벨 컬', '인클라인 덤벨 프레스', '덤벨 벤치 프레스', '덤벨 숄더 프레스', '펜들레이 로우'].map(get)
);
assert.deepEqual(
  ordered.map((x) => x.title),
  ['펜들레이 로우', '덤벨 벤치 프레스', '인클라인 덤벨 프레스', '덤벨 숄더 프레스', '덤벨 컬']
);
assert.deepEqual(orderWithinSlot('main', ordered), ordered);
