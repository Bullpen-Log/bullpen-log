// node --import ./scripts/alias-register.mjs scripts/isometric-generation-audit.mts [library.json]
// 로컬 스냅샷만 읽는다. 551종 스냅샷은 등록 스크립트의 공개 데이터 12종으로 보완한다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exercises } from './library-isometric-2026-12-14.mjs';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { buildDailyPlan, isHalted } from '../lib/report/daily-plan.ts';
import { selectionFacts } from '../lib/report/daily-intent.ts';
import { dailyRole, dailyTaken } from '../lib/report/daily-roles.ts';
import { coreProfiles } from '../lib/report/core-roles.ts';
import { HOLD, isHold, directOnly, WALL, HIGH_ANCHOR, CHEST_ANCHOR } from '../lib/report/isometric.ts';
import { DAILY_EQUIPMENT, SELECTABLE_EQUIPMENT, dailyEquipmentPool } from '../lib/report/equipment.ts';
import { dailyEligibility } from '../lib/report/daily-selection.ts';
import { plannedLoads } from '../lib/report/workout-load-check.ts';
import { fatigueGroups } from '../lib/report/fatigue-groups.ts';
import { measuredMinutes } from '../lib/report/custom-workout.ts';
import { freezeExercise } from '../lib/workout/session-plan.ts';

type Exercise = Parameters<typeof freezeExercise>[0] & { difficulty: string | null; hiddenAt: string | null };
const raw: Exercise[] = JSON.parse(readFileSync(process.argv[2] ?? '.sim/library.json', 'utf8')).exerciseVideo;
if (!raw.some(e => isHold(e.id))) raw.push(...exercises as Exercise[]);
const library = raw.filter(e => !e.hiddenAt && e.category !== '나중에 촬영');
const original = library.filter(e => !isHold(e.id));
const byId = new Map(library.map(e => [e.id, e]));
const title = (id: string) => byId.get(id)!.title;
const holds = library.filter(e => isHold(e.id));
assert.equal(holds.length, 12);
for (const ex of holds) {
  const f = freezeExercise(ex, ex.category === '코어' ? 'core' : 'main');
  assert(f.isHold && !f.plannedReps && f.plannedHoldSeconds === ex.holdSeconds && f.perSide === ex.perSide);
  assert.equal(f.needsWeight, ex.id === HOLD.suitcase, ex.title);
  assert(fatigueGroups(ex.id).length && (dailyRole(ex.id) || coreProfiles.has(ex.id)));
}

const pairs: [string, string[]][] = [
  [HOLD.wall, ['밴드 사이드 스텝', '밴드 클램쉘', '고관절 외전 사이드 플랭크']],
  [HOLD.heel, ['레그 컬', '짐볼 햄스트링 컬', '노르딕 햄스트링 컬', '양발 글루트 브리지', title(HOLD.bridge)]],
  [HOLD.calf, ['싱글렉 카프 레이즈', '덤벨 싱글렉 카프 레이즈', '오버커밍 한 발 카프 레이즈']],
  [HOLD.lat, ['튜빙 스트레이트암 풀다운', '덤벨 풀오버']],
  [HOLD.pallof, ['스탠딩 밴드 팔로프 프레스', '케이블 안티 로테이션 홀드']],
  [HOLD.push, ['푸시업', '벤치 프레스', '플라이오 푸시업']],
  [HOLD.split, ['불가리안 스플릿 스쿼트 아이소 홀드', '바벨 런지', '스케이터 스쿼트', title(HOLD.lateral)]],
  [HOLD.lateral, ['레터럴 런지', '덤벨 레터럴 런지', '밴드 저항 폭발적 레터럴 런지']],
  [HOLD.bridge, ['힙 쓰러스트', '양발 글루트 브리지', '레그 컬']],
  [HOLD.side, ['밴드 사이드 플랭크', '고관절 외전 사이드 플랭크', title(HOLD.suitcase)]],
  [HOLD.suitcase, ['수트케이스 캐리 마치', '덤벨 파머스 캐리']],
];
let pairChecks = 0;
for (const [a, names] of pairs) for (const name of names) {
  const b = library.find(x => x.title === name)?.id;
  assert(b, name);
  assert(dailyTaken(a, new Set([b])) && dailyTaken(b, new Set([a])), title(a) + ' / ' + name);
  pairChecks += 2;
}
for (const gear of [WALL, HIGH_ANCHOR, CHEST_ANCHOR]) {
  assert(!SELECTABLE_EQUIPMENT.some(x => x === String(gear)));
  assert(!DAILY_EQUIPMENT.includes(gear));
}
const bandOnly = dailyEquipmentPool(library, ['맨몸', '밴드']).pool;
for (const id of [HOLD.lat, HOLD.pallof, HOLD.fly, HOLD.wall, HOLD.calf]) assert(!bandOnly.some(e => e.id === id));

const configs = [
  [WALL], ['밴드', CHEST_ANCHOR, HIGH_ANCHOR, WALL], ['밴드', '덤벨', '벤치', WALL, CHEST_ANCHOR, HIGH_ANCHOR],
  [...DAILY_EQUIPMENT], [], ['밴드', CHEST_ANCHOR], ['덤벨'],
];
const hits: Record<string, number> = {};
const samples: Record<string, unknown> = {};
let tested = 0, selected = 0, unavailable = 0, exclusions = 0;
for (const gear of configs) for (const focus of ['lower', 'upperPull', 'upper'] as const) {
  const sessionsAgo = new Map<string, number>();
  for (let i = 0; i < 180; i++) {
    const date = new Date(Date.UTC(2026, 5, 18 + i)).toISOString().slice(0, 10);
    const trainingLevel = ['초급', '중급', '상급'][i % 3];
    const facts = selectionFacts(buildFacts({
      nickname: 'test', age: 24, heightCm: 180, trainingLevel, today: new Date(date + 'T09:00:00+09:00'),
      logs: [], memos: [], baselineDailyLoad: 100, checkins: [{ date, condition: 8, sleep: '보통', sleepQuality: 3,
        preferredParts: [], shoulder: '정상', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상' }],
    }), { sourceKind: 'weight', sourceFocus: focus });
    const availableToday = ['맨몸', ...gear];
    const args = {
      user: { ownedEquipment: [], trainingLevel }, facts, plan: buildPitchPlan(facts), library, availableToday,
      trainingGoal: '근력 향상', trainingFocus: focus, requestedMinutes: [60, 75, 90][i % 3],
      recentIds: new Set([...sessionsAgo].filter(([, n]) => n <= 2).map(([id]) => id)),
      rotationSeed: 'review-' + i, sessionsAgo, pin: true, lastLowerKey: null, lastUpperKey: null, sourceKind: 'weight' as const,
    };
    const b = buildDailyPlan(args);
    assert(!isHalted(b));
    tested++;
    if (b.unavailable) { unavailable++; continue; }
    const ids = b.picks.map(p => p.exerciseId);
    const added = ids.filter(isHold);
    if (added.length) {
      selected++;
      const base = buildDailyPlan({ ...args, library: original });
      assert(!isHalted(base));
      assert.deepEqual(b.pinned, base.pinned);
      assert.deepEqual(ids.slice(0,2), base.picks.slice(0,2).map(p => p.exerciseId));
      const before = plannedLoads(base, byId)!;
      const after = plannedLoads(b, byId)!;
      assert(after.coreCount === before.coreCount && after.coreSets <= before.coreSets && after.coreWeight <= before.coreWeight);
      assert.equal(measuredMinutes(b, byId), b.estimatedMinutes);
      assert(b.estimatedMinutes <= Math.max(base.estimatedMinutes, b.minutes));
      assert(added.filter(id => coreProfiles.has(id)).length <= 1);
      assert(added.filter(id => dailyRole(id)).length <= 1);
      for (const id of added) {
        const e = byId.get(id)!;
        assert(!directOnly(id) && !args.recentIds.has(id));
        assert(dailyEligibility(facts, trainingLevel, availableToday)(e));
        assert(!dailyTaken(id, new Set(ids.filter(x => x !== id))));
        assert.equal(b.picks[ids.indexOf(id)].slot, coreProfiles.has(id) ? 'core' : 'main');
        if (dailyRole(id)) assert.equal(b.theme.key, id === HOLD.lat ? 'upper' : 'lower');
        hits[e.title] = (hits[e.title] ?? 0) + 1;
        if (!samples[e.title]) {
          samples[e.title] = { date, focus, gear, minutes:b.minutes, before:base.picks.map(p => title(p.exerciseId)), after:ids.map(title) };
          const banned = buildDailyPlan({ ...args, neverIds: new Set([id]) });
          assert(!isHalted(banned) && !banned.picks.some(p => p.exerciseId === id));
          exclusions++;
        }
      }
    }
    for (const [id,n] of sessionsAgo) sessionsAgo.set(id, n + 1);
    for (const id of ids) sessionsAgo.set(id, 1);
  }
}
const fixedSupport = new Set<string>([HOLD.wall, HOLD.calf, HOLD.lat, HOLD.pallof, HOLD.fly]);
for (const e of holds) assert.equal(!!hits[e.title], !directOnly(e.id) && !fixedSupport.has(e.id), e.title);
console.log(JSON.stringify({tested, selected, unavailable, pairChecks, exclusions, hits, samples}, null, 2));
