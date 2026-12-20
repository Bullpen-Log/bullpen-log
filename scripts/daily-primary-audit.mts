// node --import ./scripts/alias-register.mjs scripts/daily-primary-audit.mts .sim/library.json
// DB를 열지 않고 실제 운동 목록으로 운동 역할, 세트 집계, 예전 재활 기록과 교체를 검증한다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { ExerciseVideo } from '@prisma/client';
import { exercises } from './library-isometric-2026-12-14.mjs';
import { isHold } from '../lib/report/isometric.ts';
import { buildFacts } from '../lib/report/facts.ts';
import { buildPitchPlan } from '../lib/report/plan.ts';
import { selectionFacts } from '../lib/report/daily-intent.ts';
import { buildDailyPlan, isHalted } from '../lib/report/daily-plan.ts';
import { dailyExercise, dailyRole } from '../lib/report/daily-roles.ts';
import { dailyAlternatives, primaryLift, primaryPower } from '../lib/report/daily-selection.ts';
import { DAILY_EQUIPMENT } from '../lib/report/equipment.ts';
import { fatigueGroups, intervalRounds } from '../lib/report/fatigue-groups.ts';
import { workoutRecovery } from '../lib/report/workout-recovery.ts';
import { legacyExerciseIds, legacyExerciseIndex, allRehabExerciseNames } from '../lib/armcare/rehab-plan.ts';
import { decisionTrace, choicesOf } from '../lib/training/decision-trace.ts';
import { decisionLine, trainingQuestion } from '../lib/coach/training-decision.ts';
import { explainPriority } from '../lib/coach/priority.ts';
import { raisesLoad } from '../lib/coach/write-hold.ts';

const raw: ExerciseVideo[] = JSON.parse(readFileSync(process.argv[2] ?? '.sim/library.json', 'utf8')).exerciseVideo;
if (!raw.some(ex => isHold(ex.id))) raw.push(...exercises as unknown as ExerciseVideo[]);
const library = raw.filter(ex => !ex.hiddenAt && ex.category !== '나중에 촬영');
const byId = new Map(library.map(e => [e.id, e]));
const get = (name: string) => {
  const ex = library.find(x => x.title === name);
  assert(ex, name);
  return ex;
};
const counts = { mapped: 0, intervals: 0, light: 0, separate: 0, hidden: 0, future: 0 };
for (const ex of raw) {
  if (ex.hiddenAt) { counts.hidden++; continue; }
  if (ex.category === '나중에 촬영') { counts.future++; continue; }
  const groups = fatigueGroups(ex.id);
  assert.equal(new Set(groups).size, groups.length, ex.title);
  assert(!groups.includes('전신'), ex.title);
  if (['상체 스트렝스', '하체 스트렝스', '파워', '코어'].includes(ex.category)) {
    assert(groups[0], ex.title);
    if (ex.category !== '코어') assert(dailyRole(ex.id), ex.title);
    counts.mapped++;
  } else if (ex.category === '유산소') {
    if (['케틀벨 스윙 인터벌', '마운틴 클라이머', '스텝 버피'].includes(ex.title)) {
      assert.equal(intervalRounds(ex.id), ex.sets);
      assert(groups[0]);
      counts.intervals++;
    } else {
      assert.equal(ex.intensity, '낮음', ex.title);
      assert.deepEqual(groups, []);
      counts.light++;
    }
  } else {
    assert(['암케어', '워밍업', '모빌리티'].includes(ex.category), ex.title);
    assert.deepEqual(groups, [], ex.title);
    counts.separate++;
  }
}
assert.equal(counts.intervals, 3);
assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), raw.length);
for (const [title, expected] of [
  ['데드리프트', ['햄스트링·둔근', '코어']],
  ['싱글렉 덤벨 RDL', ['햄스트링·둔근', '코어']],
  ['오버커밍 스플릿 스탠스 랙 프레스', ['앞허벅지', '햄스트링·둔근', '종아리·발목']],
  ['오버커밍 벤치 핀 프레스', ['가슴', '삼두', '어깨']],
  ['메디신볼 푸시 슬램', ['가슴', '삼두', '코어']],
  ['밴드 익스플로시브 힙 로테이션', ['코어', '고관절']],
  ['케틀벨 스윙 인터벌', ['햄스트링·둔근', '코어']],
  ['마운틴 클라이머', ['코어', '고관절']],
  ['스텝 버피', ['앞허벅지', '햄스트링·둔근', '코어']],
] as const) assert.deepEqual(fatigueGroups(get(title).id), expected, title);

const today = new Date('2026-12-12T00:00:00.000Z');
for (const title of ['케틀벨 스윙 인터벌', '마운틴 클라이머', '스텝 버피']) {
  const ex = get(title);
  const rows = Array.from({ length: ex.sets! }, (_, n) => ({
    id: String(n), exerciseId: ex.id, recordedAt: today, date: today, reps: null, holdSeconds: ex.holdSeconds, rir: 0,
  }));
  const full = workoutRecovery(today, rows, library);
  const partial = workoutRecovery(today, rows.slice(0, 2), library);
  const capped = workoutRecovery(today, [...rows, ...rows, { ...rows[0], id: 'more' }], library);
  const group = fatigueGroups(ex.id)[0];
  assert.equal(full.scores.get(group), ex.intensity === '높음' ? 85 : 90);
  assert(partial.scores.get(group)! > full.scores.get(group)!);
  assert.deepEqual(capped.scores, full.scores);
  assert.equal(full.primary.size, 0);
  assert.equal(full.week?.groups.size, 0);
}

// 이전 이름이 바뀌어도 같은 기록은 한 번만 잡고 동명 영상은 잘못 연결하지 않는다.
const history = raw.filter(ex => !ex.hiddenAt);
const index = legacyExerciseIndex(history);
const all = allRehabExerciseNames().map(n => index.get(n)?.id);
assert.equal(all.length, 64);
assert(!all.includes(undefined));
assert.equal(new Set(all).size, all.length);
const past = (area: 'scapula' | 'shoulder-front', stage: 1 | 4, list = history) =>
  legacyExerciseIds({ area, condition: null, stage, lowered: false, library: list, ownedEquipment: [] });
const thoracic = 'b4cc6903-d731-4fb3-92a5-bc33eea1bb15';
const renamed = library.map(ex => ex.id === thoracic ? { ...ex, title: '바뀐 이름' } : ex);
const matched = past('scapula', 1, renamed);
assert(matched.includes(thoracic));
assert(past('scapula', 1).includes(thoracic));
const pastOnly = index.get('밴드 스캡 핀치')!;
assert.equal(pastOnly.category, '나중에 촬영');
assert(past('scapula', 1).includes(pastOnly.id));
assert(!byId.has(pastOnly.id));
assert(!library.some(x => x.id !== thoracic && x.title === '사이드라잉 윈드밀' && matched.includes(x.id)));
const front = past('shoulder-front', 4);
for (const title of ['닐링 메디신볼 오버헤드 스로우','닐링 메디신볼 체스트 패스']) {
  assert.equal(front.filter(id => id === get(title).id).length, 1);
}
const answers = ['오늘 등판', '오늘 불펜', '내일 등판', '없음', undefined, null, 1];
for (const answer of answers) {
  assert.equal(raisesLoad('throw_plan', { answer }, []), answers.indexOf(answer) < 2);
}

const facts = buildFacts({
  nickname: 'test', age: 24, trainingLevel: '중급', heightCm: 180, today, logs: [], memos: [],
  baselineDailyLoad: 100, checkins: [{ date: '2026-12-12', condition: 8, sleep: '보통', sleepQuality: 3,
    shoulder: '정상', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상', preferredParts: [] }],
});
const lower = selectionFacts(facts, { sourceKind: 'power', sourceFocus: 'lower' });
const jump = get('브로드 점프');
const other = get('레터럴 점프 스틱 랜딩');
const snap = get('더블렉 스냅다운');
const pogo = get('로우 포고 홉');
const exercisesForSwap = [jump, other, snap, pogo];
const swaps = dailyAlternatives(exercisesForSwap, exercisesForSwap, [jump.id], jump.id,
  { goal: '파워 향상', theme: { key: 'lower' }, minutes: 60 }, lower, { planned: [], completed: [] }, new Map());
assert(swaps.some(ex => ex.id === other.id));
assert(!swaps.some(ex => ex.id === snap.id || ex.id === pogo.id));
const make = (pool: ExerciseVideo[]) => {
  const plan = buildDailyPlan({ user: { trainingLevel: '중급', ownedEquipment: [] }, facts: lower, plan: buildPitchPlan(lower),
    library: pool, availableToday: ['맨몸'], requestedMinutes: 30, trainingGoal: '파워 향상', trainingFocus: 'lower',
    lastLowerKey: null, lastUpperKey: null, sourceKind: 'power', recentIds: new Set(), rotationSeed: 'test' });
  assert(!isHalted(plan));
  return plan;
};
assert(make([snap, pogo, jump]).picks.some(x => x.exerciseId === jump.id));
assert.match(make([snap, pogo]).partialReason ?? '', /준비 동작/);
for (const name of ['보수볼 덤벨 포워드 런지', '싱글렉 RDL 3방향 리치', '햄스트링 다이버',
  '싱글렉 보수볼 RDL', '싱글렉 RDL 케틀벨 핸드 패스', '45도 백 익스텐션']) {
  assert(!primaryLift(get(name)), name);
}
let checked = 0, traced = 0, comparisons = 0;
for (const sourceKind of ['power', 'weight'] as const) {
  for (const sourceFocus of ['lower','upper'] as const) {
    const input = selectionFacts(facts, { sourceKind, sourceFocus });
    for (const gear of [[], ['덤벨','벤치'], ['밴드'], [...DAILY_EQUIPMENT]]) {
      for (const requestedMinutes of [30,45,60,75,90]) {
        for (let n = 0; n < 12; n++) {
          const args = {
            user: { trainingLevel: '중급', ownedEquipment: [] }, facts: input, plan: buildPitchPlan(input),
            library, trainingGoal: sourceKind === 'power' ? '파워 향상' : '근력 향상', trainingFocus: sourceFocus,
            availableToday: ['맨몸',...gear], requestedMinutes, recentIds: new Set<string>(), rotationSeed: 'main-' + n,
            pin: n % 2 === 0, lastLowerKey: null, lastUpperKey: null, sourceKind,
          };
          const watcher = decisionTrace();
          const plan = buildDailyPlan({ ...args, trace: watcher.trace });
          assert.deepEqual(plan, buildDailyPlan(args));
          assert(!isHalted(plan) && !plan.unavailable);
          const mains = plan.picks.filter(x => x.slot === 'main').map(p => dailyExercise(byId.get(p.exerciseId)!));
          if (sourceKind === 'power') {
            assert(mains.some(primaryPower));
            assert(mains.some(e => e.category === '파워' &&
              !['착지·감속','반복 탄성 점프','등척성 힘 발휘'].includes(dailyRole(e.id)!.slot)));
          } else {
            assert(primaryLift(mains[0]));
            assert.equal(mains[0].category, sourceFocus === 'lower' ? '하체 스트렝스' : '상체 스트렝스');
            assert(mains.every(e => e.category !== '파워'));
          }
          if (plan.pinned) assert(plan.pinned.ids.every(id => mains.some(x => x.id === id)));
          const idx = watcher.save(library, plan.picks);
          const saved = { ...plan, decisionIndex: JSON.parse(JSON.stringify(idx)) };
          const trace = choicesOf(saved.decisionIndex, library)!;
          const selected = trace.choices.filter(c => c.slot === 'main');
          const shown = new Set(plan.picks.map(p=>p.exerciseId));
          assert.deepEqual(selected.map(c=>trace.sorted[c.at].id).sort(), mains.map(e=>e.id).sort());
          for (const c of selected) {
            const id = trace.sorted[c.at].id;
            const answer = explainPriority(saved, library, shown, [id]);
            assert.ok(answer && answer.includes(byId.get(id)!.title));
            const question = byId.get(id)!.title + ' 왜 골랐어?';
            assert.ok(trainingQuestion(question), question);
            assert.ok(decisionLine(question, saved, library, [...shown], 0).includes(answer), question);
            if (c.rule === 'primaryPower') assert(primaryPower(dailyExercise(byId.get(id)!)));
            if (c.rule === 'pin') assert(plan.pinned?.ids.includes(id));
            if (c.rule === 'holdSwap' || c.rule === 'holdAdd') assert(isHold(id));
            traced++;
          }
          const pair = selected.find(c=>c.peers.length);
          if (pair) {
            const ids=[pair.at,pair.peers[0]].map(n=>trace.sorted[n].id);
            assert.ok(explainPriority(saved,library,shown,ids));
            comparisons++;
          }
          checked++;
        }
      }
    }
  }
}
console.log(JSON.stringify({ library: raw.length, counts, rehab: all.length, historyOnly: all.filter(id => !byId.has(id!)).length, checked, traced, comparisons }));
