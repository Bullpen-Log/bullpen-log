/**
 * 180일 자유 운동 회귀 시험. 매번 추천을 수행한 뒤 다음 운동의 입력으로 되돌린다.
 * 가상 선수의 날짜별 여유·실패는 규칙을 시험하는 입력이다. 근력 변화 예측 모델이 아니다.
 * node --import ./scripts/alias-register.mjs scripts/weight-progression-sim.mts
 * 이전 코드에서 같은 입력을 기록할 때만 --observe 를 사용한다.
 */
import assert from 'node:assert/strict';
import { liftCautious, suggestFreeWeight, type FreeLast } from '../lib/workout/free-weight.ts';

type Athlete = {
  id: string;
  start: number;
  frequency: number;
  age?: number;
  level?: string;
  bar?: boolean;
  gap?: number;
  behavior?: 'blank' | 'miss' | 'short' | 'hard' | 'low' | 'change' | 'hold' | 'power';
};
const profiles: Athlete[] = [
  { id: 'teen4', age: 14, start: 4, frequency: 5 },
  { id: 'teen8', age: 15, start: 8, frequency: 5 },
  { id: 'entry', level: '입문', start: 60, frequency: 4, bar: true },
  { id: 'rec', level: '초급', start: 8, frequency: 5 },
  { id: 'advanced', start: 100, frequency: 4, bar: true },
  { id: 'rotate8', start: 16, frequency: 8, behavior: 'blank' },
  { id: 'rotate17', start: 16, frequency: 17, behavior: 'blank' },
  { id: 'rotate27', start: 60, frequency: 27, bar: true },
  { id: 'noRir', start: 8, frequency: 6, behavior: 'blank' },
  { id: 'noMargin', start: 8, frequency: 4, behavior: 'hard' },
  { id: 'oneLeft', start: 60, frequency: 5, bar: true, behavior: 'low' },
  { id: 'missingSets', start: 8, frequency: 3, behavior: 'short' },
  { id: 'underFloor', start: 60, frequency: 5, bar: true, behavior: 'miss' },
  { id: 'switchGoals', start: 8, frequency: 4, behavior: 'change' },
  { id: 'hold', start: 8, frequency: 5, behavior: 'hold' },
  { id: 'power', start: 8, frequency: 6, behavior: 'power' },
  ...[8, 14, 15, 28, 29, 42].map(gap => ({
    id: 'break' + gap, start: 60, frequency: 4, bar: true, gap,
  })),
];
const dateKey = (i: number) => new Date(Date.UTC(2026, 5, 18 + i)).toISOString().slice(0, 10);
const observe = process.argv.includes('--observe');
function simulate(p: Athlete) {
  const cautious = liftCautious({ age: p.age ?? 23, trainingLevel: p.level ?? '상급' });
  const trainingDays: string[] = [];
  const records: (FreeLast & { kg: number; goal: number; day: number; done: boolean })[] = [];
  const issues: string[] = [];
  const stats = { suggestions: 0, raises: 0, repsUp: 0, drops: 0, restDrops: 0, resets: 0, maxJump: 0 };
  const check = (test: boolean, i: number, reason: string) => {
    if (!test) issues.push(`${i + 1} ${reason}`);
  };
  for (let i = 0; i < 180; i++) {
    // 60일째 인덱스를 기준으로 모든 훈련 중단. 나머지 선수는 3일마다 다른 종목도 훈련한다.
    const since = i > 60 && p.gap ? i - 60 : 0;
    if (p.gap && since > 0 && since < p.gap) continue;
    const todayKey = dateKey(i);
    if ((since ? since - (p.gap ?? 0) : i) % p.frequency !== 0) {
      if (i % 3 === 0) trainingDays.push(todayKey);
      continue;
    }
    const n = records.length;
    const last = records.at(-1) ?? null;
    const prev = records.at(-2);
    const plannedReps = p.behavior === 'change' && n % 4 < 2 ? 7 : 5;
    const hold = p.behavior === 'hold' && n % 5 === 2;
    const holdProgress = p.behavior === 'hold' && n % 5 === 4 ? '이번 주는 그대로 해요.' : undefined;
    const s = suggestFreeWeight({
      last, prev, trainingDays, todayKey, cautious, hold, holdProgress,
      bigLower: true, equipment: [p.bar ? '바벨' : '덤벨'],
      plannedSets: 3, plannedReps, repProgression: p.behavior !== 'power',
    });
    // 추천을 끊는 장기 공백에는 테스터가 직접 첫 무게를 다시 정한다.
    const kg = s?.kg ?? p.start;
    const goal = s?.reps ?? plannedReps;
    if (last) {
      const returning = p.gap != null && since === p.gap;
      const reset = returning && since >= 29;
      check((s == null) === reset, i, 'stale');
      if (!s) stats.resets++;
      else stats.suggestions++;
      if (returning && !reset) {
        check(kg === Math.round(last.kg * (since >= 15 ? 0.85 : 0.9) / 2.5) * 2.5, i, 'break');
      }
      if (s && kg < last.kg) {
        stats.drops++;
        if (returning) stats.restDrops++;
        else check(!last.done && last.sets.some(x => x.reps === 2), i, 'rotationDrop');
      }
      const raised = !!s && kg > last.kg;
      const repsUp = !!s && kg === last.kg && goal > (last.progressionBaseReps === plannedReps ? last.goal : plannedReps);
      if (raised) {
        stats.raises++;
        stats.maxJump = Math.max(stats.maxJump, Math.round((kg / last.kg - 1) * 1000) / 10);
        check(kg <= last.kg * 1.25 + 1e-8, i, 'largeJump');
        if (kg > last.kg * 1.1 + 1e-8) {
          check(last.rir != null && last.goal === plannedReps + 2 && prev?.goal === last.goal &&
            prev.kg === last.kg && prev.done && prev.progressionBaseReps === plannedReps &&
            last.progressionBaseReps === plannedReps, i, 'ceiling');
        }
      }
      if (repsUp) stats.repsUp++;
      if (raised || repsUp) {
        check(!hold && !holdProgress && !returning && last.done, i, 'notReady');
        check(last.rir == null || last.rir >= (cautious ? 3 : 2), i, 'effort');
        if (cautious || last.rir == null) {
          check(prev?.kg === last.kg && prev.done, i, 'streak');
        }
      }
      if (last.progressionBaseReps === plannedReps && !hold && !holdProgress && kg === last.kg) {
        check(goal >= last.goal, i, 'repsLost');
      }
      check(goal <= plannedReps + 2 && (!repsUp || p.behavior !== 'power'), i, 'range');
    } else check(s == null, i, 'first');
    const short = p.behavior === 'short' && n % 6 === 2;
    const miss = p.behavior === 'miss' && n % 9 === 3;
    const near = p.behavior === 'short' && n % 6 === 4;
    // 테스트용 한계 중량에 도달하면 여유 0. 무한 증량을 수행 능력으로 간주하지 않는다.
    const limit = p.start + Math.floor(i / 45) * (p.bar ? 5 : 2);
    const rir = short || p.behavior === 'blank' ? null : p.behavior === 'low' ? 1
      : p.behavior === 'hard' || kg > limit || miss ? 0 : 3;
    records.push({
      date: todayKey, day: i + 1, kg, goal, rir, done: !miss && !near && !short,
      plannedReps: goal, plannedSets: 3, progressionBaseReps: s?.reps ? plannedReps : null,
      sets: Array.from({ length: short ? 2 : 3 }, (_, j) => ({
        weightKg: kg, reps: j !== 2 ? goal : miss ? 2 : near ? goal - 1 : goal,
      })),
    });
    trainingDays.push(todayKey);
  }
  const { id } = p;
  if (!observe) {
    assert.deepEqual(issues, [], id);
    if (['teen4','rotate8','rotate17','noRir'].includes(id)) {
      assert.ok(stats.repsUp >= 2 && stats.raises === 0 && stats.drops === 0, id);
    }
    if (['advanced','rec','teen8','entry','rotate27'].includes(id)) assert.ok(stats.raises > 0, id);
    if (p.gap) assert.equal(stats.restDrops + stats.resets, 1);
    if (p.behavior === 'miss') assert.ok(stats.drops > 0);
  }
  return { id, trainingDays: trainingDays.length, sessions: records.length, ...stats, issues,
    trajectory: records.map(r => [r.day, r.kg, r.goal, r.rir, r.done]) };
}
const results = profiles.map(simulate);
console.log(JSON.stringify({ days: 180, start: dateKey(0), end: dateKey(179), athletes: results.length, results }, null, 1));
