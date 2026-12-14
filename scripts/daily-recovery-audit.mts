// node --import ./scripts/alias-register.mjs scripts/daily-recovery-audit.mts .sim/library.json
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFacts, type HardOuting } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { buildDailyPlan, isHalted, strengthDatesFrom } from '../lib/report/daily-plan.ts';
import { selectionFacts, type DailyIntent } from '../lib/report/daily-intent.ts';
import { decideAutoFence } from '../lib/report/auto-setup.ts';
import { dailyRole } from '../lib/report/daily-roles.ts';
import { coreProfiles } from '../lib/report/core-roles.ts';
import { movement, variantTaken } from '../lib/report/daily-movements.ts';
import { fingerprintOf } from '../lib/report/plan-fingerprint.ts';
import { painEasingParts, painPartsToday, painStateUnknown, rehabEasingParts } from '../lib/report/prescription.ts';
import { isRecoveryLight, dailyAlternatives, customSupportRules } from '../lib/report/daily-selection.ts';
import { DAILY_EQUIPMENT } from '../lib/report/equipment.ts';
import { isPrehab } from '../lib/exercise-meta.ts';
import { freezePlan } from '../lib/workout/session-plan.ts';
import { decideArmcare } from '../lib/armcare/routine.ts';
import { loadSummary } from '../lib/report/training-load-report.ts';
import { heavyPitch } from '../lib/report/custom-workout.ts';
import { workoutRecovery } from '../lib/report/workout-recovery.ts';

type Exercise = Parameters<typeof freezePlan>[3] extends Map<string, infer T>
  ? T & { difficulty: string | null; movementPattern: string | null; hiddenAt: string | null }
  : never;
const raw: Exercise[] = JSON.parse(readFileSync(process.argv[2] ?? '.sim/library.json', 'utf8')).exerciseVideo;
const library = raw.filter(e => !e.hiddenAt && e.category !== '나중에 촬영');
const byId = new Map(library.map(e => [e.id, e]));
const day = '2026-12-12', yesterday = '2026-12-11', earlier = '2026-12-10';
const today = new Date(day + 'T09:00:00+09:00');
const healthy = { condition: 8, sleep: '보통', sleepQuality: 3, preferredParts: [],
  shoulder: '정상', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상' };
const user = { ownedEquipment: [] as string[], trainingLevel: '중급' };
const base = { nickname: 'QA', age: 24, heightCm: 180, today, logs: [], memos: [], baselineDailyLoad: 100 };
const custom = { sourceKind: 'custom', sourceFocus: null } as const;
const gear = [['맨몸'], ['맨몸','덤벨'], ['맨몸','밴드','철봉'], [...DAILY_EQUIPMENT]];
const count = { requests: 0, assist: 0, recovery: 0, unavailable: 0, core: 0, prehab: 0, alternatives: 0, manual: 0, pitch: 0 };
const prior = new Set(library.filter(e => ['데드버그','밴드 몬스터 워크'].includes(e.title)).map(e => e.id));
assert.equal(prior.size, 2);
function verifySupport(es: Exercise[], spareArm: boolean, previous: ReadonlySet<string>) {
  const roles = new Set(), prehab = new Set();
  let loaded = 0;
  for (const e of es) {
    if (e.category !== '코어' && !isPrehab(e)) continue;
    assert.ok(!previous.has(e.id) && !variantTaken(e.id, previous), e.title);
    if (isPrehab(e)) {
      if (spareArm) assert.notEqual(movement(e.id).support, '상지 지지');
      const slot = dailyRole(e.id)?.slot;
      assert.ok(slot && !prehab.has(slot), e.title);
      prehab.add(slot);
    } else {
      const profile = coreProfiles.get(e.id);
      assert.ok(profile, e.title);
      const role = profile.role === '대각선' ? '회전' : profile.role;
      assert.ok(!roles.has(role), e.title);
      roles.add(role);
      if (profile.armLoad || profile.support) loaded++;
    }
  }
  assert.ok(roles.size <= 3 && loaded <= (spareArm ? 0 : 1));
}
const parts = ['shoulder', 'elbow', 'wrist', 'lowerBack', 'lowerBody'] as const;
for (const trainingLevel of ['입문', '초급', '중급', '상급']) {
  for (const part of parts) for (const when of ['today','recent','both']) {
    const upper = part !== 'lowerBack' && part !== 'lowerBody';
    const other = upper ? 'lowerBody' : 'shoulder';
    const rawFacts = buildFacts({ ...base, trainingLevel, checkins: [
      // 오늘 정상인 경우는 아래에서 별도로 검사한다. 여기서는 아직 불편한 부위만 넣는다.
      { ...healthy, date: day, [part]: when === 'recent' ? '뻐근' : '통증',
        ...(when === 'both' ? { [other]: '뻐근' } : {}) },
      { ...healthy, date: earlier, [when === 'both' ? other : part]: '통증' },
    ] });
    const facts = selectionFacts(rawFacts, custom);
    const plan = buildPitchPlan(rawFacts);
    for (const source of ['planned','done'] as const) {
      const last = { lastLowerKey: upper ? yesterday : null, lastUpperKey: upper ? null : yesterday };
      const history = { source: { lower: upper ? source : null, upper: upper ? null : source }, yesterdayIds: prior };
      for (const requestedMinutes of [30,45,60,75,90]) {
        const fence = decideAutoFence({ facts, plan, ...last, workout: null, defaultMinutes: requestedMinutes });
        for (const availableToday of gear) {
          const result = buildDailyPlan({
            user: { ...user, trainingLevel }, facts, plan, ...last, library, availableToday,
            trainingGoal: fence.draft.goal, trainingFocus: fence.draft.focus, requestedMinutes: fence.draft.minutes,
            sourceKind: 'custom', customHistory: history, recentIds: new Set(prior), pin: true,
            rotationSeed: [part,when,trainingLevel,requestedMinutes,source].join('|'),
          });
          assert.ok(!isHalted(result));
          count.requests++;
          assert.equal(result.theme.key, when === 'both' ? 'recovery' : 'assist', result.theme.reason);
          assert.equal(fence.day.key, result.theme.key);
          if (result.theme.key === 'assist') {
            assert.equal(result.theme.reason.includes('어제 일정'),source === 'planned');
            count.assist++;
          } else count.recovery++;
          if (result.unavailable || !result.picks.length) { count.unavailable++; continue; }
          const es = result.picks.map(p => byId.get(p.exerciseId)!);
          assert.ok(!es.some(e => e.category === '파워' || (e.category.endsWith('스트렝스') && !isPrehab(e))));
          if (result.theme.key === 'recovery') assert.ok(es.every(isRecoveryLight));
          verifySupport(es, upper || when === 'both', prior);
          count.core += es.filter(e => e.category === '코어').length;
          count.prehab += es.filter(isPrehab).length;
          if (requestedMinutes !== 60 || source !== 'done' || availableToday.length < 5) continue;
          for (const e of es.filter(x => x.category === '코어' || isPrehab(x))) {
            const alts = dailyAlternatives(library, library, es.map(x => x.id), e.id,
              { ...result, sourceKind: 'custom' }, facts, { planned: [], completed: [] }, new Map(), prior);
            for (const alt of alts) {
              verifySupport(es.map(x => x === e ? alt : x), upper || when === 'both', prior);
              count.alternatives++;
            }
          }
        }
      }
    }
  }
}
assert.ok(count.core && count.prehab && count.alternatives);
// 어제 완료한 파워 운동이 저장만 한 반대편 일정에 묻히지 않아야 한다.
for (const upper of [true, false]) {
  const power = library.find(e => e.category === '파워' && e.movementPattern === (upper ? '당기기' : '스쿼트'));
  assert.ok(power);
  const stored = {
    version: 1, theme: {key: upper ? 'lower' : 'upper', label: '', reason: ''}, goal: '근력 향상',
    requestedMinutes: 60, minutes: 60, estimatedMinutes: 60, picks: [{ exerciseId: 'x', slot: 'main' }],
    basis: [], notes: [], excluded: [], equipment: { available: [], excludedCount: 0, narrowed: false, bestAddition: null },
    levelExcludedCount: 0,
  };
  const planned = [{ date: yesterday, plan: stored }];
  const only = strengthDatesFrom({todayKey:day, done:[], planned});
  assert.equal(only.source[upper ? 'lower' : 'upper'], 'planned');
  const history = strengthDatesFrom({ todayKey: day, done: [
    { date: yesterday, category: '파워', power },
    { date: yesterday, category: '하체 스트렝스', movementPattern: '보강' },
    { date: day, category: '상체 스트렝스' },
    { date: day, category: '하체 스트렝스' },
  ], planned });
  assert.equal(history.upper, upper ? yesterday : null);
  assert.equal(history.lower, upper ? null : yesterday);
}
const original = buildFacts({ ...base, trainingLevel: user.trainingLevel, checkins: [{ ...healthy, date: day }] });
const plan = buildPitchPlan(original);
const intents: DailyIntent[] = [
  { sourceKind: 'weight', sourceFocus: 'upper' }, { sourceKind: 'power', sourceFocus: 'upper' },
  { sourceKind: 'weight', sourceFocus: 'lower' }, { sourceKind: 'power', sourceFocus: 'lower' },
  { sourceKind: 'recovery', sourceFocus: null }
];
for (const intent of intents) for (const minutes of [30,45,60,75,90]) {
  const facts = selectionFacts(original, intent);
  const inputs = {
    user, plan, facts, library, availableToday: [...DAILY_EQUIPMENT], requestedMinutes: minutes,
    recentIds: new Set<string>(), lastLowerKey: yesterday, lastUpperKey: yesterday,
    trainingGoal: intent.sourceKind === 'weight' ? '근력 향상' : intent.sourceKind === 'power' ? '파워 향상' : '컨디셔닝',
    trainingFocus: intent.sourceFocus, sourceKind: intent.sourceKind,
  };
  const a = buildDailyPlan(inputs);
  const b = buildDailyPlan({ ...inputs, customHistory: { yesterdayIds: new Set(byId.keys()), source: { upper:'done',lower:'done' } },
    workoutSignals: { evidence: workoutRecovery(today, [], library), highPitch: true } });
  assert.ok(!isHalted(a) && !a.unavailable);
  assert.deepEqual(a,b);
  assert.equal(a.theme.key, intent.sourceFocus ?? 'recovery');
  count.manual++;
}
const pitchCases: [HardOuting[], string][] = [
  [[], 'unknown'], [[{daysAgo:0,pitches:30,load:1200}], 'normal'],
  [[{daysAgo:0,pitches:30,load:2700}],'elevated'],
  [[{daysAgo:1,pitches:60,load:5399}],'elevated'],
  [[{daysAgo:1,pitches:60,load:5400}],'high'],
  [[{daysAgo:2,pitches:60,load:5400}],'elevated'],
  [[{daysAgo:3,pitches:60,load:5400}],'normal'],
  [[{daysAgo:7,pitches:60,load:5400}],'unknown'],
  [[{daysAgo:0,pitches:40,load:3000},{daysAgo:2,pitches:40,load:3000}],'high'],
  [[{daysAgo:0,pitches:30,load:2550,nearMaxPitches:30},{daysAgo:1,pitches:30,load:2550,nearMaxPitches:30}],'high'],
  [[{daysAgo:0,pitches:30}],'unknown'],
];
for (const [days,level] of pitchCases) {
  const facts = structuredClone(original);
  facts.patterns.hardOutings = days;
  const decision = decideArmcare({ facts, plan, armFatigue: null });
  const pitch = loadSummary(today, [], [], days).pitch;
  assert.equal(pitch?.level ?? 'unknown', level);
  assert.equal(heavyPitch(days), level === 'high');
  if (level === 'high' || level === 'elevated') assert.equal(decision.kind, 'recovery');
  if (level === 'normal') assert.doesNotMatch(decision.reason, /투구 부하|최근 강한 투구/);
  count.pitch++;
}
console.log(count);

// 최근 통증 기록은 보존한다. 정상으로 확인한 부위는 그 체크인부터 운동 제한에서만 해제한다.
const check = (date: string, overrides: Partial<typeof healthy> = {}) => ({ ...healthy, date, ...overrides });
const report = (checkins: ReturnType<typeof check>[]) =>
  buildFacts({ ...base, trainingLevel: user.trainingLevel, checkins });
const priorBack = check(earlier, { lowerBack: '통증' });
const released = report([check(yesterday), priorBack]);
assert.equal(released.condition.painRecently, true);
assert.deepEqual(released.condition.painRecentParts, ['lowerBack']);
assert.equal(painStateUnknown(released), false);
assert.equal(painStateUnknown(report([priorBack])), true);
assert.deepEqual(painEasingParts(report([priorBack, check(yesterday), check(day, {lowerBack:'뻐근'})])), []);
assert.deepEqual(painEasingParts(report([check(day, {lowerBack:'뻐근'}), priorBack])), ['lowerBack']);
assert.deepEqual(painEasingParts(report([check(yesterday, {lowerBack:'통증'}), check(earlier), check(day, {lowerBack:'뻐근'})])), ['lowerBack']);
assert.deepEqual(painEasingParts(report([priorBack, check('2026-12-13')])), ['lowerBack']);
const mixed = report([check(yesterday, {lowerBack:'통증', shoulder:'통증'}), check(day, {shoulder:'뻐근'})]);
assert.deepEqual(painEasingParts(mixed), ['shoulder']);
assert.deepEqual(fingerprintOf(mixed).painRecentParts, ['shoulder']);
assert.equal(customSupportRules(mixed).spareArm, true);
const active = report([priorBack, check(yesterday), check(day, {lowerBack:'통증'})]);
assert.deepEqual(painPartsToday(active), ['lowerBack']);
const rehab = report([check(yesterday,{shoulder:'통증'}), check(day)]);
rehab.condition.rehabParts = ['shoulder'];
assert.deepEqual(rehabEasingParts(rehab), ['shoulder']);
assert.equal(customSupportRules(rehab).spareArm, true);

let clearedCases = 0;
for (const part of parts) {
  const afterPain = report([check(day), check(yesterday, { [part]: '통증' })]);
  const noPain = report([check(day), check(yesterday)]);
  assert.ok(afterPain.condition.painRecently);
  assert.deepEqual(painEasingParts(afterPain), []);
  assert.deepEqual(fingerprintOf(afterPain).painRecentParts, []);
  assert.equal(customSupportRules(afterPain).spareArm, false);
  for (const intent of [custom, ...intents]) for (const minutes of [30,45,60,75,90]) {
    for (const priorSide of ['lower','upper']) {
      const last = {
        lastLowerKey: priorSide === 'lower' ? yesterday : null,
        lastUpperKey: priorSide === 'upper' ? yesterday : null,
      };
      const schedule = (raw: typeof afterPain) => {
        const facts = selectionFacts(raw, intent), pitch = buildPitchPlan(raw);
        const fence = decideAutoFence({ facts, plan:pitch, ...last, workout:null, defaultMinutes: minutes });
        const result = buildDailyPlan({
          user, facts, plan:pitch, library, availableToday:[...DAILY_EQUIPMENT],
          requestedMinutes:fence.draft.minutes, trainingGoal:fence.draft.goal,
          trainingFocus:fence.draft.focus, sourceKind:intent.sourceKind,
          recentIds:new Set(), pin:true, rotationSeed:'normal', ...last,
        });
        assert.ok(!isHalted(result) && !result.unavailable && result.picks.length);
        assert.doesNotMatch(result.theme.reason, /통증/);
        return {theme:result.theme, goal:result.goal, focus:result.focus, picks:result.picks, minutes:result.estimatedMinutes};
      };
      const scheduleAfter = schedule(afterPain);
      assert.deepEqual(scheduleAfter, schedule(noPain), [part,intent.sourceKind,minutes,priorSide].join(' '));
      if (intent.sourceFocus) assert.equal(scheduleAfter.theme.key, intent.sourceFocus);
      clearedCases++;
    }
  }
}
console.log({ clearedCases });
