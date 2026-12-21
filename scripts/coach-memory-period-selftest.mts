/** User confirmed preferences and temporary movement exclusions. Isolated DB + mock provider. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { CoachLimit, CoachSaved } from '@/lib/coach/answers';
import type { WeekInput } from '@/lib/coach/week';
import * as H from './coach-v2-harness.mts';
const { raw, provider, today, dbDate } = H;
const { memoryEnd, isPreference } = await import('@/lib/coach/memory');
const { coachDay, periodEnds } = await import('@/lib/coach/period');
const { savedOf, mergeStep } = await import('@/lib/coach/answers');
const { planWeek, weekdayOf } = await import('@/lib/coach/week');
const { shiftDateKey } = await import('@/lib/pitch-stats');
const { loadCoachStart, saveCoachAnswer } = await import('@/app/actions/coach');
const { loadTrainingToday } = await import('@/lib/report/training-today-data');
const { prepareTodayPlan } = await import('@/lib/training/today-plan');
const { peekCoachWeek } = await import('@/lib/coach/refresh');
const M = await import('@/app/actions/coach-memory');
const { memoryContext, supportsDeadline } = await import('@/lib/coach/memory-db');
const { appNow } = await import('@/lib/clock');
const clock = globalThis as { __bpNow?: () => number };
const initial = clock.__bpNow;
const travel = (day: string) => {
  clock.__bpNow = () => Date.parse(day + 'T03:00:00Z');
  assert.equal(coachDay(), day);
};
const ko = <T,>(fn: () => Promise<T>) => H.inLang('ko', fn);
const profile = () => ko(loadCoachStart);
const settings = async () => {
  const result = await ko(M.loadCoachMemory);
  assert.ok(result.ok);
  return result.view.items;
};
const save = (input: object) => ko(() => saveCoachAnswer('limits', input));
const on = () => ko(() => M.setCoachMemoryOn(true));
async function propose(text: string, part: string) {
  const thread = await H.mainOf();
  provider.reset();
  provider.queue(H.tool('memory', { kind: 'add', text: part, pick: null }), H.say('카드에서 확인해 주세요.'));
  const result = await H.sendTo(thread, text);
  const card = H.cardsOf(result)[0];
  return { card, approve: () => H.tap(H.idOf(result), card.id), thread };
}
function virtualCalendar() {
  const limits: CoachLimit[] = ['jump', 'heavyLower', 'overhead', 'throwing'];
  const start = '2027-12-20';
  for (let profile = 0; profile < 24; profile++) {
    const begin = shiftDateKey(start, profile);
    const ends = [...periodEnds(begin), undefined];
    const deadlines = limits.map((_, i) => ends[(i + profile) % ends.length]);
    const stored = { limits, limitUntil: Object.fromEntries(limits.map((k, i) => [k, deadlines[i]])) };
    for (let i = 0; i < 180; i++) {
      const day = shiftDateKey(begin, i);
      const expected = limits.filter((_, j) => {
        const duration = [1, 7 - weekdayOf(begin), 7, Infinity][(j + profile) % 4];
        return i < duration;
      });
      assert.deepEqual(savedOf(stored, day).limits?.sort(), expected.sort());
    }
  }
  const input: WeekInput = {
    weekStart: start,
    today: start,
    answers: { days: [0, 1, 2, 3, 4, 5, 6], minutes: 60, outingDays: [], outingEvery: null, teamDays: [] },
    fixed: [],
    outingDate: null,
    lastOuting: null,
    youth: false,
    painArm: false,
    effortSpike: false,
    level: '중급',
    baselineFreq: 4,
    program: null,
    mechanics: { perWeek: 3 },
  };
  const base = planWeek(input);
  const heavy = (w: typeof base) =>
    w.filter((s) => s.items.some((x) => x.kind === 'train' && x.fence.heavyLower)).map((s) => s.date);
  assert.ok(heavy(base).length >= 2);
  const until = heavy(base)[0];
  const limited = planWeek({ ...input, limits, limitUntil: { heavyLower: until, throwing: until } });
  assert.deepEqual(heavy(limited), heavy(base).slice(1));
  const drills = limited.filter((s) => s.items.some((x) => x.kind === 'mechanics'));
  assert.ok(drills.length && drills.every((s) => s.date > until));
  assert.deepEqual(heavy(planWeek({ ...input, limits })), []);
  assert.deepEqual(heavy(planWeek({ ...input, youth: true, limits, limitUntil: { heavyLower: until } })), []);
  assert.deepEqual(
    savedOf({ limits, limitUntil: { heavyLower: '2026-02-31' } }).limits?.sort(),
    [...limits].sort()
  );
  const prior: CoachSaved = { limits: ['jump'], limitUntil: { jump: today } };
  assert.deepEqual(mergeStep(prior, 'limits', { limits: ['jump'] }, true), prior);
  assert.deepEqual(mergeStep(prior, 'limits', { limits: [] }, true), { limits: [] });
  assert.deepEqual(mergeStep(prior, 'limits', { limits: ['jump'] }, false), { limits: [] });
  console.log('PASS 24 profiles × 180 days, week slots, youth, legacy, consent');
}

async function memoryCases() {
  const id = await H.seedAthlete();
  await on();
  await raw.$executeRawUnsafe('ALTER TABLE "CoachMemory" DROP COLUMN IF EXISTS "untilDate"');
  assert.equal(await supportsDeadline(raw), false);
  const part = '덤벨이 더 좋아';
  const request = '오늘만 ' + part + ' 기억해 줘';
  assert.ok(!(await propose(request, part)).card);
  const migration = readFileSync('prisma/migrations/20261221190000_coach_memory_period/migration.sql', 'utf8');
  await raw.$executeRawUnsafe(migration);
  assert.ok(await supportsDeadline(raw));
  assert.equal(memoryEnd('이번 주만 기억해 줘', '2028-02-29'), '2028-03-05');
  assert.equal(memoryEnd('3일간 기억해 줘', '2028-02-28'), '2028-03-01');
  assert.equal(memoryEnd('7 days', today), H.day(-6));
  assert.equal(memoryEnd('앞으로 7일 동안 기억해', today), H.day(-6));
  assert.equal(memoryEnd('주 3일 운동하는 게 좋아', today), null);
  assert.equal(memoryEnd('일주일에 3일 운동하는 게 좋아', today), null);
  assert.equal(memoryEnd('하루 30분 운동을 선호해', today), null);
  assert.equal(memoryEnd('2.5kg 단위가 편해', today), null);
  assert.equal(memoryEnd('오늘부터 이틀만', today), H.day(-1));
  assert.equal(memoryEnd('일주일 동안', today), H.day(-6));
  assert.equal(memoryEnd('今日だけ', today), today);
  for (const unclear of ['당분간', '다음 주', '이달까지', '오늘만 계속', '2026-02-31까지'])
    assert.equal(memoryEnd(unclear, today), false);
  assert.ok(isPreference(part));
  assert.ok(!(await propose('당분간 ' + part + ' 기억해 줘', part)).card);
  assert.ok(!(await propose(part + ' 기억하지 마', part)).card);
  const a = await propose(request, part);
  assert.ok(a.card && JSON.stringify(a.card).includes(today));
  assert.equal((await settings()).length, 0);
  assert.ok('ok' in (await a.approve()));
  const [one] = await settings();
  assert.equal(one.until, today);
  assert.equal(one.preference, true);
  assert.ok((await ko(() => M.editCoachMemory({ ...one, text: '덤벨을 선호해' }))).ok);
  assert.equal((await settings())[0].until, today);
  const long = '오전 운동을 선호해';
  const b = await propose(long + ' 기억해 줘', long);
  assert.ok('ok' in (await b.approve()));
  assert.equal((await profile()).answers.limits, undefined);
  const pending = await propose('오늘만 밴드가 좋아 기억해 줘', '밴드가 좋아');
  assert.ok(pending.card);
  assert.match((await memoryContext(raw, id)) ?? '', /덤벨을 선호해/);
  travel(H.day(-1));
  assert.ok('error' in (await pending.approve()));
  assert.deepEqual(
    (await settings()).map((m) => m.text),
    [long]
  );
  assert.ok(!(await ko(() => M.editCoachMemory({ ...one, revision: 2, text: '다시 덤벨' }))).ok);
  provider.reset();
  provider.queue(H.say('확인했어요.'));
  await H.sendTo(a.thread, '내 운동 취향 기억나?');
  const body = H.sentToModel();
  assert.ok(body.includes(long) && !body.includes(part) && !body.includes('덤벨을 선호해'));
  travel(H.day(-179));
  assert.match((await memoryContext(raw, id)) ?? '', /오전 운동을 선호해/);
  const other = await H.seedAthlete();
  await on();
  assert.equal(await memoryContext(raw, other), null);
  await H.asUser(id);
  await ko(() => M.setCoachMemoryOn(false));
  assert.equal(await memoryContext(raw, id), null);
  travel(today);
  console.log('PASS migration, explicit tap, excerpt, edit, midnight, history, 180th day, isolation, off');
}

const squat = randomUUID();
async function limitsCases() {
  const id = await H.seedAthlete();
  await raw.coachProfile.update({
    where: { userId: id },
    data: { answers: { days: [0, 1, 2, 3, 4, 5, 6], minutes: 60, limits: ['jump'] } },
  });
  const u = await raw.user.update({ where: { id }, data: { trainingLevel: '중급' } });
  await H.asUser(id);
  const user = { ...u, nutritionProfile: null, pilot: true };
  const draft = {
    previousLimits: ['jump'],
    previousSelection: ['jump'],
    previousLimitUntil: {},
    periodDay: today,
    limits: ['jump', 'heavyLower'],
    limitUntil: { heavyLower: today },
  };
  for (const change of [
    { periodDay: H.day(1) },
    { limitUntil: { heavyLower: H.day(1) } },
    { limitUntil: { bad: today } },
  ]) {
    assert.ok('error' in (await save({ ...draft, ...change })));
  }
  assert.ok('ok' in (await save(draft)));
  const extend = {
    ...draft,
    previousLimits: draft.limits,
    previousSelection: draft.limits,
    previousLimitUntil: draft.limitUntil,
    limitUntil: { heavyLower: H.day(-6) },
  };
  assert.ok('ok' in (await save(extend)));
  assert.ok('error' in (await save(extend)));
  assert.ok(
    'ok' in (await save({ ...extend, previousLimitUntil: extend.limitUntil, limitUntil: draft.limitUntil }))
  );
  assert.equal((await profile()).answers.limitUntil?.heavyLower, today);
  const generate = async (day: string, excluded: boolean) => {
    travel(day);
    await raw.dailyCheckin.create({
      data: {
        userId: id,
        date: dbDate(day),
        shoulder: '정상',
        elbow: '정상',
        condition: 8,
        sleep: '보통',
        sleepQuality: 4,
        preferredParts: [],
      },
    });
    const week = await ko(() => peekCoachWeek(user));
    assert.equal(week.limits.includes('heavyLower'), excluded);
    const { body } = await ko(() => loadTrainingToday(user, appNow(), true));
    assert.ok('make' in body, body.kind);
    assert.equal(body.make.coachLimits?.includes('heavyLower'), excluded);
    assert.equal(body.make.coachLimitUntil?.heavyLower, excluded ? today : undefined);
    const form = new FormData();
    for (const [k, v] of Object.entries({
      mode: 'auto',
      own: '1',
      minutes: '60',
      sourceKind: 'weight',
      sourceFocus: 'lower',
    }))
      form.set(k, v);
    for (const gear of ['바벨', '덤벨', '벤치']) form.append('availableEquipment', gear);
    const op = await ko(() => prepareTodayPlan(user, form));
    assert.equal(op.kind, 'ready', JSON.stringify(op));
    const result = await raw.$transaction(op.write);
    assert.ok('ok' in result, JSON.stringify(result));
    const row = await raw.dailyTrainingSetup.findFirstOrThrow({ where: { userId: id, date: dbDate(day) } });
    const plan = row.plan as unknown as import('@/lib/report/daily-plan').DailyPlan;
    const hasSquat = plan.picks.some((p) => p.exerciseId === squat);
    console.log(day, 'heavyLower excluded', excluded, 'barbell squat', hasSquat);
    assert.equal(hasSquat, !excluded);
    return row;
  };
  const askLimits = async () => {
    provider.reset();
    provider.queue(H.say('예상하지 않은 답변이에요.'));
    const r = await H.sendTo(await H.mainOf(), '무거운 하체 제한 언제까지야?');
    assert.equal(provider.requests.length, 0);
    return H.replyOf(r) ?? '';
  };
  assert.ok((await askLimits()).includes(today));
  const old = await generate(today, true);
  await generate(H.day(-1), false);
  assert.match(await askLimits(), /제외하지 않았/);
  assert.ok('error' in (await save(extend)));
  assert.deepEqual((await profile()).answers.limits, ['jump']);
  assert.deepEqual((await raw.dailyTrainingSetup.findUniqueOrThrow({ where: { id: old.id } })).plan, old.plan);
  travel(today);
  await H.seedAthlete({ health: false });
  assert.ok('error' in (await save({ ...draft, previousSelection: [] })));
  console.log('PASS period-only edits, stale write, week, app, generation, existing plan, consent');
}

try {
  process.env.COACH_MEMORY = 'on';
  virtualCalendar();
  const moves = [
    ['바벨 백 스쿼트', '스쿼트', '바벨'],
    ['덤벨 스텝업', '런지', '덤벨'],
    ['덤벨 루마니안 데드리프트', '힌지', '덤벨'],
    ['글루트 브릿지', '힌지', '맨몸'],
    ['맨몸 스쿼트', '스쿼트', '맨몸'],
    ['카프 레이즈', '고립', '맨몸'],
    ['데드버그', null, '맨몸'],
    ['사이드 플랭크', null, '맨몸'],
  ] as const;
  await raw.exerciseVideo.createMany({
    data: moves.map(([title, movementPattern, gear], i) => ({
      id: i === 0 ? squat : randomUUID(),
      title,
      movementPattern,
      category: i >= 6 ? '코어' : '하체 스트렝스',
      equipment: [gear],
      bodyParts: i >= 6 ? ['코어'] : ['고관절', '햄스트링·둔근'],
      intensity: i === 0 ? '높음' : '중간',
      sets: 4,
      reps: 8,
      perSide: false,
      restSeconds: 60,
      difficulty: '중급',
      description: '테스트',
    })),
  });
  await memoryCases();
  await limitsCases();
} finally {
  clock.__bpNow = initial;
  await H.closeDb();
}
process.exit(0);
