/**
 * 부하 물음 '그대로'(facts.keepLoad, 2026-12-07 김민) — 부하로는 강도를 안 낮추고, 등판 일정은 그대로인지.
 * node --import ./scripts/alias-register.mjs scripts/keep-load-selftest.mts
 */
import assert from 'node:assert/strict';
import { dayKindOf } from '@/lib/engine/microcycle';
import { buildFacts, type CheckinLike } from '@/lib/report/facts';
import { loadAskReasons } from '@/lib/report/load-ask';
import { effortToIntensity, type PitchLogLike } from '@/lib/pitch-stats';
import { decideTheme } from '@/lib/report/theme';
import { buildPitchPlan } from '@/lib/report/plan';

const TODAY = new Date('2026-06-15T09:00:00+09:00');
const day = (n: number) => new Date(TODAY.getTime() - n * 86400000).toISOString();
const checkin = (throwPlan: string | null): CheckinLike => ({
  date: day(0).slice(0, 10),
  condition: 8,
  sleep: '보통',
  shoulder: '정상',
  elbow: '정상',
  wrist: '정상',
  lowerBack: '정상',
  lowerBody: '정상',
  preferredParts: [],
  preferredWorkout: null,
  throwPlan,
});
const log = (daysAgo: number, pitches: number, pct: number): PitchLogLike => ({
  date: day(daysAgo),
  pitchCount: pitches,
  intensity: effortToIntensity(pct),
  effortPct: pct,
  maxVelocity: null,
  avgVelocity: null,
});
const factsOf = (logs: PitchLogLike[], throwPlan: string | null = null) =>
  buildFacts({ nickname: 't', age: 22, heightCm: 180, baselineDailyLoad: 2000, rehab: null, today: TODAY, logs, checkins: [checkin(throwPlan)], memos: [] });
const keep = <T extends object>(f: T) => ({ ...f, keepLoad: true });
const theme = (f: ReturnType<typeof factsOf>) =>
  decideTheme({ facts: f, plan: buildPitchPlan(f), lastLowerKey: null, lastUpperKey: null }).key;

/* 오늘 세게 던짐(40구 × 90% = 3,600) — 묻고, 그대로면 회복날이 아니다 */
const hard = factsOf([log(0, 40, 90)]);
assert.equal(dayKindOf(hard).rule, 'hard');
assert.ok(loadAskReasons(hard, null).includes('오늘 많이 던졌어요'));
assert.notEqual(dayKindOf(keep(hard)).rule, 'hard');
assert.equal(theme(hard), 'recovery');
assert.notEqual(theme(keep(hard)), 'recovery');
assert.deepEqual(loadAskReasons(keep(hard), null), loadAskReasons(hard, null), '물을 까닭은 keepLoad 와 상관없다');

/* 투구 부하 주의 구간 — 보조날 대신 그대로 */
const quiet = factsOf([]);
const caution = { ...quiet, load: { ...quiet.load, zone: 'caution' as const } };
assert.equal(theme(caution), 'assist');
assert.notEqual(theme(keep(caution)), 'assist');
assert.ok(loadAskReasons(caution, null).includes('투구 부하가 주의 구간이에요'));

/* 운동 부하 지수 높음 */
assert.match(loadAskReasons(quiet, { zone: 'danger', ratio: 1.71 })[0], /^운동 부하 지수 1\.71 · /);
assert.deepEqual(loadAskReasons(quiet, null), []);

/* 등판 일정(오늘 등판)은 부하가 아니다 — 그대로여도 회복, 묻지 않음 */
const outing = factsOf([], '오늘 등판');
assert.equal(theme(keep(outing)), 'recovery');
assert.deepEqual(loadAskReasons(outing, null), []);

console.log('keep-load ok');
