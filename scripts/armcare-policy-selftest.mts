/** node --import ./scripts/alias-register.mjs scripts/armcare-policy-selftest.mts */
import assert from 'node:assert/strict';
import { APP_API_LEVEL, MIN_APP_API, minAppApiForAction } from '@/lib/app-api';
import { armcareGear, fitRemaining, selectable, STRENGTH_GEAR, toggleGear } from '@/lib/armcare/gear';
import { armcareWorkload } from '@/lib/armcare/workload';
import { buildFacts } from '@/lib/report/facts';
import { buildPitchPlan } from '@/lib/report/plan';
import { armcareMinutes, buildArmcareRoutine, decideArmcare, tierIssue, type ArmcareCandidate, type ArmcareRoutine, type RecentStrength } from '@/lib/armcare/routine';

assert.equal(minAppApiForAction('armcare.makeArmcareRoutine'), 9);
assert.ok(APP_API_LEVEL >= minAppApiForAction('armcare.makeArmcareRoutine'));
assert.equal(minAppApiForAction('app-training-parts.loadAppArmcare'), MIN_APP_API);
assert.equal(minAppApiForAction('exercise-log.markExerciseDone'), MIN_APP_API);

const gear = armcareGear(['덤벨', '밴드', '밴드', '없는 장비']);
assert.deepEqual(gear, ['밴드', '덤벨']);
for (const kind of ['strength', 'light', 'recovery'] as const) {
  assert.equal(selectable(kind, 'strength', []), false);
  assert.equal(selectable(kind, 'strength', gear), kind !== 'strength');
  assert.equal(selectable(kind, 'rest', STRENGTH_GEAR), false);
  assert.equal(selectable(kind, 'recovery', STRENGTH_GEAR), kind === 'recovery');
  for (const g of STRENGTH_GEAR) {
    assert.equal(selectable('strength', 'strength', toggleGear(STRENGTH_GEAR, g)), false);
  }
}
assert.equal(selectable('strength', 'strength', STRENGTH_GEAR), true);

function candidate(id: string, tier: string, intensity: string): ArmcareCandidate {
  return { id, title: id, category: '암케어', armcareTier: tier, intensity, equipment: ['밴드'],
    targetMuscles: ['극하근'], sets: 2, reps: 12, holdSeconds: null, restSeconds: 30, perSide: false };
}
const strong = candidate('s', '강화', '낮음');
const normal = candidate('m', '보통', '중간');
const more = candidate('m2', '보통', '낮음');
const rest = candidate('r', '회복', '낮음');
assert.ok(tierIssue('strength', [strong, normal]));
assert.equal(tierIssue('strength', [strong, { ...strong, id: 's2' }]), null);
assert.ok(tierIssue('light', [normal, rest]));
assert.equal(tierIssue('light', [normal, more, rest]), null);
assert.ok(tierIssue('recovery', [rest, strong]));
assert.equal(tierIssue('recovery', [rest]), null);

const day = '2026-12-13';
function limit(condition: number, sessions: [number, number, number?][] = [], age = 22, shoulder = '정상', recentStrength?: RecentStrength, armFatigue: number | null = null) {
  const facts = buildFacts({
    nickname: '시험', age, heightCm: 180, today: new Date(day + 'T03:00:00Z'), memos: [],
    checkins: [{ date: day, condition, shoulder, elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상',
      sleep: '보통', preferredParts: [], preferredWorkout: null }],
    logs: sessions.map(([pitchCount, intensity, ago = 0]) => ({
      date: '2026-12-' + (13 - ago), pitchCount, intensity, effortPct: intensity * 10,
      sessionType: '캐치볼', maxVelocity: null, avgVelocity: null,
    })),
  });
  return decideArmcare({ facts, plan: buildPitchPlan(facts), armFatigue, recentStrength });
}
for (let score = 1; score <= 10; score++) {
  const expected = score <= 3 ? 'light' : 'strength';
  for (const sessions of [[], [[1, 1]], [[20, 4]], [[30, 7]]] as [number, number][][]) {
    assert.equal(limit(score, sessions).kind, expected);
  }
}
// 성인은 투구량과 무관하게 오늘과 어제의 가장 높은 강도로 상한을 정한다.
for (const count of [1, 35, 36, 50, 100]) {
  for (let effort=1; effort<=10; effort++) {
    for (const ago of [0,1]) assert.equal(limit(7, [[count, effort, ago]]).kind, effort >= 8 ? 'light' : 'strength');
  }
}
assert.equal(limit(4, [[5, 9], [20, 2]]).kind, 'light');
assert.equal(limit(7, [[20, 2], [5, 9]]).kind, 'light');
assert.equal(limit(8, [[5, 2], [95, 9, 3]]).kind, 'strength');
assert.equal(limit(8, [[30, 6]], 13).kind, 'recovery');
assert.equal(limit(8, [[30, 6]], 22).kind, 'strength');
assert.equal(limit(8, [[10, 2]], 22, '통증').kind, 'rest');
const muscles = ['극하근', '하부 승모근', '손목 굴곡근', '견갑하근', '손목 신전근', '극상근', '이두근', '삼두근'];
const candidates = muscles.flatMap((muscle) => [strong, normal, rest].map((ex) => ({
  ...ex, id: ex.id + muscle, targetMuscles: [muscle],
})));
const facts = { condition: { today: null }, patterns: { restDays: null } } as Parameters<typeof buildArmcareRoutine>[0]['facts'];
for (const kind of ['strength', 'light', 'recovery'] as const) {
  const routine = buildArmcareRoutine({ decision: { kind, reason: '' }, candidates, facts, seed: day });
  const picked = routine.items.map((item) => candidates.find((ex) => ex.id === item.exerciseId)!);
  assert.equal(new Set(routine.items.map((item) => item.area)).size, 8);
  assert.equal(tierIssue(kind, picked), null);
  if (kind === 'strength') assert.ok(picked.filter((ex) => ex.armcareTier === '강화').length >= 4);
  if (kind === 'light') {
    assert.ok(picked.filter((ex) => ex.armcareTier === '보통').length > picked.length / 2);
    assert.ok(picked.some((ex) => ex.armcareTier === '회복'));
    assert.ok(!picked.some((ex) => ex.armcareTier === '강화'));
  }
  if (kind === 'recovery') assert.ok(picked.every((ex) => ex.armcareTier === '회복'));
}
// 회복은 시간이 남아도 두 바퀴째를 채우지 않는다. 짝은 두 동작, 스트레칭은 어깨 뒤 한 자리다.
const recoveries = candidates.filter((ex) => ex.armcareTier === '회복').map((ex, i) => ({
  ...ex, title: ['튜빙 외회전 0도', '견갑', '튜빙 리스트 플렉션', '튜빙 내회전 0도', '튜빙 리스트 익스텐션'][i] ?? ex.id,
}));
const full = [...recoveries, ...recoveries.slice(0, 2).map((ex) => ({ ...ex, id: ex.id + '2', title: ex.id + '2' }))];
const recover = (over: Partial<Parameters<typeof buildArmcareRoutine>[0]> = {}) =>
  buildArmcareRoutine({ decision: { kind: 'recovery', reason: '' }, candidates: full, facts, seed: day, ...over });
assert.equal(recover().items.length, 8);
const stretch = { ...rest, id: 'mob', title: '크로스바디 스트레치', category: '모빌리티', targetMuscles: [] };
const throwing = { facts: { ...facts, patterns: { ...facts.patterns, restDays: 1, lastOutingAdjusted: 60 } }, mobility: [stretch] };
const after = recover(throwing);
assert.equal(after.items.length, 8);
assert.equal(new Set(after.items.map((i) => i.area)).size, 8);
assert.equal(after.items.find((i) => i.area === 'shoulder-back')?.exerciseId, stretch.id);
const repeated = recover({ ...throwing, known: [...full, stretch], doneToday: new Set([stretch.id]), previous: after });
assert.equal(repeated.items.filter((i) => i.area === 'shoulder-back').length, 1);
assert.equal(repeated.items.length, 8);
// 오래 쉬어서 우선순위가 높은 견갑 운동도 뒤 일곱 부위가 빠질 정도로 길면 교체한다.
const slow = { ...recoveries[1], id: 'slow', holdSeconds: 480, reps: null };
const balanced = recover({ candidates: [...recoveries, slow], lastDone: new Map([[recoveries[1].id, day]]) });
assert.equal(new Set(balanced.items.map((it) => it.area)).size, 8);
assert.ok(!balanced.items.some((it) => it.exerciseId === slow.id));
const carried = recover({ doneToday: new Set([recoveries[1].id]), setsToday: new Map([[recoveries[1].id, 3]]) });
assert.equal(carried.items.find(it => it.exerciseId === recoveries[1].id)?.sets, 3);
assert.equal(carried.items.reduce((sum, it) => sum + it.sets, 0), 8);
const longPool = recoveries.map((ex) => ({ ...ex, holdSeconds: 120, reps: null, restSeconds: 30 }));
const limited = recover({ candidates: longPool });
assert.equal(armcareMinutes(longPool[0], 1), 3);
assert.equal(limited.estimatedMinutes, 18);
assert.equal(limited.items.length, 6);
const overTime = recover({ candidates: longPool.map((ex) => ({ ...ex, holdSeconds: 121 })) });
assert.equal(overTime.items.length, 5);
assert.ok(overTime.items.every((item) => item.sets === 1));
// 뻐근함으로 보통 후보가 적어도 첫 여덟 부위의 유효한 보통 구성은 유지한다.
const sparse = muscles.map((m, index) => ({
  ...(index === 1 || index === 3 || index === 5 ? rest : more), id: 'one-' + m, targetMuscles: [m],
}));
const limitedLight = buildArmcareRoutine({
  decision: { kind: 'light', reason: '' }, facts, seed: day,
  candidates: [...sparse, ...recoveries.slice(0, 2)],
});
// 보통 5개 + 회복 4개까지 유효하다. 5:5를 만드는 여분만 제외한다.
assert.equal(limitedLight.items.length, 9);
assert.equal(limitedLight.items.filter((item) => sparse.some((ex) => ex.id === item.exerciseId && ex.armcareTier === '보통')).length, 5);
assert.equal(new Set(limitedLight.items.map(i => i.area)).size, 8);
// 팔꿈치 안쪽에 회복을 먼저 넣으면 보통 4·회복 4로 실패한다. 같은 부위 보통 후보로 5·3을 채울 수 있다.
const limitedPool = muscles.map((m, i) => ({
  ...([3, 5, 7].includes(i) ? rest : more), id: 'slot-' + i, targetMuscles: [m], reps: null, holdSeconds: 120,
}));
const alternatePool = [...limitedPool, { ...limitedPool[2], id: 'optional', armcareTier: '회복' }];
const retryLight = buildArmcareRoutine({
  decision: { kind: 'light', reason: '' }, facts, seed: day, candidates: alternatePool,
});
assert.equal(retryLight.items.length, 8);
assert.equal(new Set(retryLight.items.map(it => it.area)).size, 8);
assert.ok(retryLight.items.some(it => it.exerciseId === 'slot-2'));
assert.equal(tierIssue('light', retryLight.items.map(it => alternatePool.find(e => e.id === it.exerciseId)!)), null);
const active: ArmcareRoutine = {
  version: 2, kind: 'strength', reason: '', notes: [], estimatedMinutes: 10,
  items: [{ exerciseId: 's', area: 'shoulder-back', sets: 2 }],
};
const done = (ex: ArmcareCandidate, date = day) => ({
  day: date, exerciseId: ex.id, setsDone: 2, exercise: { ...ex, armcareTier: ex.armcareTier ?? null, bodyParts: ['어깨'] },
});
const progress = (sets: number) => ({ ...active, generation:'qa', strengthTarget: 14, strengthProgress: { s:sets } });
for (const n of [1,6,7,14]) {
  const played = armcareWorkload(day, [{ ...done(strong), setsDone:n }], progress(n));
  assert.equal(played.recent.today, n>=7);
  assert.equal(played.resume.today, false);
  assert.equal(played.setsToday.get('s'), n);
}
assert.equal(armcareWorkload(day, [done(strong)], null).recent.today, false);
assert.equal(armcareWorkload(day, [],progress(7)).recent.today,false);
const prior = ['2026-12-06','2026-12-07','2026-12-09','2026-12-11'].map(d => done(strong,d));
const plans = new Map(prior.map(r => [r.day, active]));
const fourth = armcareWorkload(day,prior,null,plans);
assert.equal(fourth.recent.last7,3);
assert.equal(fourth.recentWork.get('s'),8);
plans.set('2026-12-12',active);
const week = armcareWorkload(day,[...prior,done(strong,'2026-12-12')],null,plans);
assert.equal(week.strengthDays,4);
const lift = armcareWorkload(day,prior.map(r=>({...r,exercise:{...r.exercise,category:'상체 스트렝스'}})),null);
assert.equal(lift.recent.last7,0);
for(let score=1;score<=10;score++) {
  assert.equal(limit(score,[],22,'정상',week.recent).kind,'light');
  assert.equal(limit(score,[],22,'정상',{yesterday:true,last7:3}).kind,score>=4?'strength':'light');
  assert.equal(limit(score,[],22,'정상',{yesterday:true,dayBeforeYesterday:true,last7:2}).kind,'light');
}
assert.equal(limit(9,[],22,'정상',week.recent,4).kind,'recovery');
assert.equal(limit(9,[],22,'통증',week.recent).kind,'rest');
const rebuilt=fitRemaining([{exerciseId:'done',sets:6},{exerciseId:'new',sets:6},{exerciseId:'next',sets:4}],new Set(['done']),14,()=>false);
assert.equal(rebuilt[0].sets,6);
assert.equal(rebuilt.reduce((n,x)=>n+x.sets,0),14);
const historyLoad = armcareWorkload(day, [
  { ...done(normal, '2026-12-11'), repsDone: 12, weightKg: 3 },
  { ...done(normal, '2026-12-09'), repsDone: 10, weightKg: 2 },
], null);
assert.ok((historyLoad.recentWork.get('m') ?? 0) > 4);
assert.equal(historyLoad.strengthDays, 0);
assert.ok(tierIssue('light', [normal, more, strong]));
console.log('armcare policy passed');
