/**
 * COACH-V2-5000-R2 — P1 · P2 서버 시험. 실제 서버 동작 · 격리 DB · 가짜 제공자(모델 검증 아님).
 */
import * as H from './coach-v2-harness.mts';
import { makeLedger } from './coach-v2-ledger.mts';
const { cardsOf, closeDb, day, log, provider, realPg, replyOf, say, seedA, sendTo, tool } = H;
const { scenario, check, finish } = makeLedger('coach-v2-r2-db-selftest', 'server-stub-model');
const md = (back: number) => `${Number(day(back).slice(5, 7))}월 ${Number(day(back).slice(8, 10))}일`;

/* ── 날별 내역 ── */
const totals = (o: object = {}) => tool('pitch_totals', { period: 'last7', from: null, to: null, type: null, compare: false, ...o });
for (const [id, text, keep] of [
  ['FACT-640', () => `최근 7일 70구예요. ${md(5)} 28구, ${md(3)} 12구, ${md(1)} 30구였어요.`, true],
  ['FACT-641', () => `최근 7일 70구예요. ${md(5)} 30구, ${md(3)} 12구, ${md(1)} 28구였어요.`, false],
  ['FACT-642', () => `최근 7일 70구예요. ${md(5)} 33구, ${md(3)} 7구, ${md(1)} 30구였어요.`, false],
] as const)
  await scenario({ id, family: 'FACT', fixture: 'three sessions in the last seven days', locale: 'ko', trigger: keep ? 'the model lists each day correctly' : id === 'FACT-641' ? 'the model swaps two days' : 'the model invents two days that still add up', expected: keep ? 'shown as written' : 'the app’s own total sentence', writes: 0 }, async () => {
    const u = await H.seedAthlete();
    await log(u, 1, '불펜', 30);
    await log(u, 3, '캐치볼', 12);
    await log(u, 5, '불펜', 28);
    const main = await H.mainOf();
    provider.reset();
    provider.queue(totals(), say(text()));
    const r = await sendTo(main, '최근 7일 날마다 몇 구 던졌어?');
    const got = replyOf(r) ?? '';
    return { ok: (got === text()) === keep && got.includes('70구'), actual: got };
  });

/* ── 설정 · 목표 · 등판 답 · 프로그램 · 오늘 운동 · 이번 주 — 영수증과 되돌리기(12번) ── */
const { raw, dbDate, today, sendTo: send, idOf, barrier } = H;
const ex = (id: string, title: string) => ({ id, title, category: '하체 스트렝스', intensity: '보통', bodyParts: ['둔근'], equipment: [], description: '시험', difficulty: null });
const addEx = async (id: string, title: string) => { if (!(await raw.exerciseVideo.findUnique({ where: { id } }))) await raw.exerciseVideo.create({ data: ex(id, title) as never }); };
await addEx('r2-squat', '시험 스쿼트');
await addEx('r2-lunge', '시험 런지');
await addEx('r2-hinge', '시험 힌지');
const planOf = (ids: string[]) => ({ version: 1, theme: { key: 'lower', label: '시험', reason: '시험' }, goal: null, picks: ids.map((exerciseId) => ({ exerciseId, slot: 'main' })), requestedMinutes: 45, minutes: 45, estimatedMinutes: 35 });
const setup = (u: string) => raw.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: u, date: dbDate(today) } } });
const picks = async (u: string) => ((await setup(u))?.plan as { picks?: { exerciseId: string }[] } | null)?.picks?.map((p) => p.exerciseId).join() ?? null;
const checkin = (u: string) => raw.dailyCheckin.create({ data: { userId: u, date: dbDate(today), shoulder: '정상', elbow: '정상', condition: 7, sleep: '보통', sleepQuality: 4, preferredParts: [] } as never });
type Flow = { ask: string; tool: string; input: object; seed: (u: string) => Promise<unknown>; read: (u: string) => Promise<unknown>; other: (u: string) => Promise<unknown>; mutate?: boolean };
const user = (u: string) => raw.user.findUniqueOrThrow({ where: { id: u } });
const program = (u: string) => raw.userTrainingProgram.findFirstOrThrow({ where: { userId: u }, orderBy: { createdAt: 'asc' } });
const goal = (u: string) => raw.coachGoal.findUnique({ where: { userId: u } });
const week = (u: string) => raw.coachWeek.findFirstOrThrow({ where: { userId: u } });
const seedProgram = (u: string) => raw.userTrainingProgram.create({ data: { userId: u, programKey: '531', season: 'off', nextDay: 3, pinned: {} } });
const FLOWS: Record<string, Flow> = {
  level: { ask: '웨이트 경력을 중급으로 바꿔 줘', tool: 'training_settings', input: { kind: 'level', value: '중급' }, seed: (u) => raw.user.update({ where: { id: u }, data: { trainingLevel: '초급' } }), read: async (u) => (await user(u)).trainingLevel, other: (u) => raw.user.update({ where: { id: u }, data: { trainingLevel: '입문' } }) },
  equipment: { ask: '덤벨은 없으니까 장비에서 빼 줘', tool: 'training_settings', input: { kind: 'remove_equipment', value: '덤벨' }, seed: (u) => raw.user.update({ where: { id: u }, data: { ownedEquipment: ['맨몸', '덤벨', '벤치'] } }), read: async (u) => [...(await user(u)).ownedEquipment].sort().join(), other: (u) => raw.user.update({ where: { id: u }, data: { ownedEquipment: ['맨몸', '케틀벨'] } }) },
  goal_set: { ask: '목표를 착지 균형으로 정해 줘', tool: 'goal', input: { kind: 'set', what: '착지 균형', trigger: '불펜', checkOn: H.shiftDateKey(today, 5) }, seed: async () => {}, read: async (u) => { const g = await goal(u); return g && `${g.what}:${g.status}`; }, other: (u) => raw.coachGoal.update({ where: { userId: u }, data: { what: '다른 목표' } }) },
  goal_drop: { ask: '정한 목표 지워 줘', tool: 'goal', input: { kind: 'drop', what: null, trigger: null, checkOn: null }, seed: (u) => raw.coachGoal.create({ data: { userId: u, what: '릴리스 높이', trigger: '불펜', checkOn: dbDate(H.shiftDateKey(today, 4)), watchFrom: dbDate(today), setAt: new Date(Date.now() - 60_000) } }), read: async (u) => { const g = await goal(u); return g && `${g.what}:${g.status}`; }, other: (u) => raw.coachGoal.update({ where: { userId: u }, data: { what: '다른 목표', status: 'open' } }) },
  throw_plan: { ask: '오늘 불펜 던진다고 저장해 줘', tool: 'throw_plan', input: { answer: '오늘 불펜' }, seed: (u) => raw.dailyCheckin.create({ data: { userId: u, date: dbDate(today), shoulder: '정상', elbow: '정상', condition: 7, sleep: '보통', sleepQuality: 4, preferredParts: [], throwPlan: '없음' } as never }), read: async (u) => (await raw.dailyCheckin.findFirstOrThrow({ where: { userId: u } })).throwPlan, other: (u) => raw.dailyCheckin.updateMany({ where: { userId: u }, data: { throwPlan: '내일 등판' } }) },
  program_skip: { ask: '이번 프로그램 세션 건너뛰어 줘', tool: 'program_day', input: { kind: 'skip' }, seed: seedProgram, read: async (u) => { const p = await program(u); return `${p.status}:${p.nextDay}:${p.skippedDays}`; }, other: async (u) => raw.userTrainingProgram.update({ where: { id: (await program(u)).id }, data: { nextDay: 6 } }) },
  program_stop: { ask: '근력 프로그램 그만둘게', tool: 'program_day', input: { kind: 'stop' }, seed: seedProgram, read: async (u) => { const p = await program(u); return `${p.status}:${p.nextDay}:${p.endReason}:${await raw.userTrainingProgram.count({ where: { userId: u } })}`; }, other: seedProgram },
  today_remove: { ask: '오늘 운동에서 시험 런지 빼 줘', tool: 'change_today', input: { kind: 'remove', focus: null, workout: null, exercise: '시험 런지', with: null }, seed: async (u) => { await checkin(u); await raw.dailyTrainingSetup.create({ data: { userId: u, date: dbDate(today), availableEquipment: [], plan: planOf(['r2-squat', 'r2-lunge']) } }); await raw.userExerciseLog.create({ data: { userId: u, exerciseId: 'r2-lunge', date: dbDate(today), completed: true, setsDone: 2, repsDone: 8 } }); }, read: async (u) => `${await picks(u)}|${(await raw.userExerciseLog.findMany({ where: { userId: u } })).map((l) => `${l.exerciseId}:${l.setsDone}x${l.repsDone}:${l.completed}`).join()}`, other: (u) => raw.dailyTrainingSetup.updateMany({ where: { userId: u }, data: { plan: planOf(['r2-squat', 'r2-hinge']) } }) },
  week_skip: { ask: '이번 주 일요일은 쉬게 바꿔 줘', tool: 'change_week', input: { kind: 'skip', date: H.shiftDateKey(today, (7 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7), minutes: null, from: null, to: null }, seed: async () => {}, read: async (u) => JSON.stringify((await week(u)).slots), other: async (u) => { const w = await week(u); const slots = w.slots as { reasons: string[] }[]; slots[6].reasons = ['손으로 바꿈']; return raw.coachWeek.update({ where: { id: w.id }, data: { slots } }); } },
};
let n = 100;
for (const [key, f] of Object.entries(FLOWS)) {
  const run = async () => {
    const u = await H.seedAthlete();
    await f.seed(u);
    const main = await H.mainOf();
    const before = await f.read(u);
    provider.reset();
    provider.queue(tool(f.tool, f.input), say('카드를 확인해 주세요.'));
    const r = await send(main, f.ask);
    const card = cardsOf(r)[0] as { id: string; title: string } | undefined;
    const applied = card ? ((await H.tap(idOf(r), card.id)) as { ok?: true; error?: string; receipt?: { undo: boolean; line: string | null } }) : { error: `no card: ${replyOf(r)} ${JSON.stringify(provider.requests.at(-1)?.body).slice(-300)}` };
    return { u, main, before, after: await f.read(u), applied };
  };
  const undo = async (main: string, lang = 'ko') => {
    provider.reset();
    provider.queue(tool('undo_change', {}), say(lang === 'en' ? 'Check the card.' : lang === 'ja' ? 'カードを確認してください。' : '카드를 확인해 주세요.'));
    const r = await send(main, lang === 'en' ? 'Undo that' : lang === 'ja' ? 'さっきの変更を元に戻して' : '방금 거 돌려줘', { lang });
    return { r, card: cardsOf(r)[0] as { id: string; title: string; changes?: { label: string; from: string; to: string }[]; confirmToken?: string } | undefined };
  };
  const family = key.startsWith('goal') || key === 'level' || key === 'equipment' ? 'MEM' : 'TRAIN';
  const id = () => `${family}-${++n}`;
  await scenario({ id: id(), family, fixture: key, locale: 'ko', trigger: `${f.ask} → 적용 → 방금 거 돌려줘 → 되돌리기`, expected: 'applied with a receipt, then the earlier state comes back exactly', writes: 2 }, async () => {
    const a = await run();
    const changed = JSON.stringify(a.after) !== JSON.stringify(a.before);
    const { r, card } = await undo(a.main);
    const still = JSON.stringify(await f.read(a.u)) === JSON.stringify(a.after);
    const back = card ? ((await H.tap(idOf(r), card.id)) as { ok?: true; error?: string }) : null;
    const again = card ? ((await H.tap(idOf(r), card.id)) as { ok?: true }) : null;
    const end = await f.read(a.u);
    return { ok: !!a.applied.ok && a.applied.receipt?.undo === true && !!a.applied.receipt.line && changed && still && !!card?.changes?.length && card.changes.every((c) => c.from !== c.to && c.label) && !!back?.ok && !!again?.ok && JSON.stringify(end) === JSON.stringify(a.before), actual: { applied: a.applied, card: card && { title: card.title, changes: card.changes }, back, end, before: a.before } };
  });
  await scenario({ id: id(), family, fixture: `${key}, then changed elsewhere`, locale: 'ko', trigger: '방금 거 돌려줘', expected: 'no card; the later change stays', writes: 0 }, async () => {
    const a = await run();
    await f.other(a.u);
    const now = JSON.stringify(await f.read(a.u));
    const { r, card } = await undo(a.main);
    return { ok: !!a.applied.ok && !card && JSON.stringify(await f.read(a.u)) === now, actual: { card, applied: a.applied, reply: replyOf(r) } };
  });
  await scenario({ id: id(), family, fixture: `${key}, changed elsewhere between the undo card and the tap`, locale: 'ko', trigger: '되돌리기 탭', expected: 'stale; the later change stays and nothing is half restored', writes: 0 }, async () => {
    const a = await run();
    const { r, card } = await undo(a.main);
    barrier.beforeTx = async () => { await f.other(a.u); };
    const back = card ? ((await H.tap(idOf(r), card.id)) as { ok?: true; code?: string }) : null;
    barrier.beforeTx = null;
    const now = await f.read(a.u);
    return { ok: !!card && !back?.ok && back?.code === 'stale' && JSON.stringify(now) !== JSON.stringify(a.before) && JSON.stringify(now) !== JSON.stringify(a.after), actual: { back, now } };
  });
  for (const lang of ['en', 'ja'] as const)
    await scenario({ id: id(), family: 'LOC', fixture: key, locale: lang, trigger: lang === 'en' ? 'Undo that' : 'さっきの変更を元に戻して', expected: 'the undo card reads entirely in the app language', writes: 1 }, async () => {
      const a = await run();
      const { card } = await undo(a.main, lang);
      const text = card ? [card.title, ...(card.changes ?? []).flatMap((c) => [c.label, c.from, c.to])].join(' ') : '';
      /* 사용자가 지은 목표 글 · 운동 이름은 저장한 그대로다 */
      const own = text.replace(/착지 균형|릴리스 높이|시험 (?:스쿼트|런지|힌지)|5\/3\/1/g, '');
      return { ok: !!card && !/[가-힣]/.test(own), actual: text };
    });
}

/* ── 운동 중인 판 · 장비 조건 · 여러 차례(12번) ── */
const { resultsOf } = await import('./coach-v2-r2-results.mts');
const turn = async (main: string, text: string, steps: unknown[], lang = 'ko') => {
  provider.reset();
  provider.queue(...(steps as Parameters<typeof provider.queue>));
  const r = await send(main, text, { lang });
  return { r, cards: cardsOf(r) as { id: string; tool: string; title: string; lines: string[]; confirm?: string; open?: { kind: string; view?: string; params?: object }; changes?: { label: string; from: string; to: string }[] }[], reply: replyOf(r) ?? '', results: resultsOf(provider.requests) };
};
const todayInput = (o: object) => tool('change_today', { kind: 'swap', focus: null, workout: null, exercise: null, with: null, ...o });
const view = (o: object) => tool('open_view', { view: 'workout_now', which: 'date', date: null, type: null, pick: null, name: null, ...o });
const frozen = (id: string, title: string, n: number) => ({ id, title, category: '하체 스트렝스', slot: 'main', prescription: `${n}세트 × 8회`, plannedSets: n, plannedReps: 8, plannedHoldSeconds: null, perSide: false });
const running = async (u: string) => {
  await checkin(u);
  await raw.dailyTrainingSetup.create({ data: { userId: u, date: dbDate(today), availableEquipment: [], plan: planOf(['r2-squat', 'r2-lunge']) } });
  const sess = await raw.trainingSession.create({ data: { userId: u, date: dbDate(today), themeKey: 'lower', status: 'ACTIVE', plan: { themeKey: 'lower', exercises: [frozen('r2-squat', '시험 스쿼트', 3), frozen('r2-lunge', '시험 런지', 3)] } } });
  for (const setNo of [1, 2]) await raw.userExerciseSet.create({ data: { userId: u, sessionId: sess.id, exerciseId: 'r2-squat', date: dbDate(today), setNo, reps: 8 } as never });
  return sess.id;
};
const sets = async (u: string) => JSON.stringify(await raw.userExerciseSet.findMany({ where: { userId: u }, orderBy: { setNo: 'asc' } }));
await scenario({ id: 'TRAIN-001', family: 'TRAIN', fixture: 'partial session', locale: 'ko', trigger: '남은 운동만 바꿔줘', expected: 'completed sets preserved', writes: 0 }, async () => {
  const u = await H.seedAthlete();
  const sid = await running(u);
  const main = await H.mainOf();
  const was = [await sets(u), JSON.stringify(await raw.trainingSession.findUnique({ where: { id: sid } })), JSON.stringify(await setup(u))];
  const a = await turn(main, '남은 운동만 바꿔줘', [tool('read_today_workout', {}), todayInput({ exercise: '시험 런지', with: '시험 힌지' }), view({}), say('스쿼트 두 세트는 그대로 있어요. 런지는 운동 화면에서 바꿀 수 있어요.')]);
  const now = [await sets(u), JSON.stringify(await raw.trainingSession.findUnique({ where: { id: sid } })), JSON.stringify(await setup(u))];
  return { ok: a.results[0]?.includes('시험 스쿼트 | 2/3') && a.results[0].includes('시험 런지 | 0/3') && /운동 중/.test(a.results[0]) && a.cards.length === 1 && a.cards[0].open?.view === 'workout_now' && JSON.stringify(was) === JSON.stringify(now), actual: { results: a.results, cards: a.cards } };
});
await scenario({ id: 'TRAIN-201', family: 'TRAIN', fixture: 'no workout running', locale: 'ko', trigger: '운동 화면 열어줘', expected: 'no card to a screen that has nothing running', writes: 0 }, async () => {
  await H.seedAthlete();
  const main = await H.mainOf();
  const a = await turn(main, '하던 운동 열어줘', [view({}), say('지금 진행 중인 운동이 없어요.')]);
  return { ok: !a.cards.some((c) => c.open?.view === 'workout_now'), actual: a.cards };
});
const lib: [string, string, string[], string[]][] = [['r2-db-row', '시험 덤벨 로우', ['덤벨'], ['상체']], ['r2-band-row', '시험 밴드 로우', ['밴드'], ['상체']], ['r2-body-row', '시험 맨몸 로우', ['맨몸'], ['상체']]];
for (const [id, title, equipment, bodyParts] of lib) if (!(await raw.exerciseVideo.findUnique({ where: { id } }))) await raw.exerciseVideo.create({ data: { ...ex(id, title), category: '상체 스트렝스', equipment, bodyParts } as never });
const WITHOUT: [string, 'ko' | 'en' | 'ja', string, string, boolean][] = [
  ['TRAIN-002', 'ko', '덤벨 없는 운동으로 바꿔줘', '시험 덤벨 로우', false],
  ['TRAIN-202', 'ko', '덤벨 없는 운동으로 바꿔줘', '시험 맨몸 로우', true],
  ['TRAIN-203', 'en', 'Swap the lunge for something without dumbbells', '시험 덤벨 로우', false],
  ['TRAIN-204', 'en', 'Swap the lunge for something without dumbbells', '시험 맨몸 로우', true],
  ['TRAIN-205', 'ja', 'ダンベルなしの種目に変えて', '시험 덤벨 로우', false],
  ['TRAIN-206', 'ko', '밴드 말고 덤벨로 바꿔줘', '시험 밴드 로우', false],
  ['TRAIN-207', 'ko', '밴드 말고 덤벨로 바꿔줘', '시험 덤벨 로우', true],
];
for (const [id, lang, said, want, ok] of WITHOUT)
  await scenario({ id, family: 'TRAIN', fixture: `today has a lunge; the model picks ${want}`, locale: lang, trigger: said, expected: ok ? 'one swap preview' : 'the pick that needs the excluded equipment is refused', writes: 0 }, async () => {
    const u = await H.seedAthlete();
    await checkin(u);
    await raw.dailyTrainingSetup.create({ data: { userId: u, date: dbDate(today), availableEquipment: [], plan: planOf(['r2-squat', 'r2-lunge']) } });
    const main = await H.mainOf(lang);
    const a = await turn(main, said, [tool('find_exercises', { query: '로우', without: ['덤벨'] }), todayInput({ exercise: '시험 런지', with: want }), say(lang === 'en' ? 'Check the card.' : lang === 'ja' ? 'カードを確認してください。' : '카드를 확인해 주세요.')], lang);
    const found = a.results[0] ?? '';
    return { ok: !found.includes('덤벨 로우') && found.includes('맨몸 로우') && (a.cards.length === 1) === ok && (await picks(u)) === 'r2-squat,r2-lunge', actual: { found, cards: a.cards, r1: a.results[1] } };
  });
await scenario({ id: 'TRAIN-210', family: 'TRAIN', fixture: 'today: squat, lunge', locale: 'ko', trigger: '런지 빼줘 → 적용 → 스쿼트는 힌지로 → 적용 → 되돌려줘 → 적용 → 한 번 더 되돌려줘 → 적용', expected: 'each undo walks back exactly one step', writes: 4 }, async () => {
  const u = await H.seedAthlete();
  await checkin(u);
  await raw.dailyTrainingSetup.create({ data: { userId: u, date: dbDate(today), availableEquipment: [], plan: planOf(['r2-squat', 'r2-lunge']) } });
  const main = await H.mainOf();
  const seen: (string | null)[] = [await picks(u)];
  for (const [text, step] of [['런지 빼줘', todayInput({ kind: 'remove', exercise: '시험 런지' })], ['스쿼트는 힌지로 바꿔줘', todayInput({ exercise: '시험 스쿼트', with: '시험 힌지' })], ['방금 거 돌려줘', tool('undo_change', {})], ['그 앞의 것도 돌려줘', tool('undo_change', {})]] as const) {
    const a = await turn(main, text, [step, say('카드를 확인해 주세요.')]);
    if (a.cards[0]) await H.tap(idOf(a.r), a.cards[0].id);
    seen.push(await picks(u));
  }
  return { ok: JSON.stringify(seen) === JSON.stringify(['r2-squat,r2-lunge', 'r2-squat', 'r2-hinge', 'r2-squat', 'r2-squat,r2-lunge']), actual: seen };
});
await scenario({ id: 'TRAIN-211', family: 'TRAIN', fixture: 'an undo card waits while the workout starts', locale: 'ko', trigger: '되돌리기 탭', expected: 'the running workout keeps its list', writes: 0 }, async () => {
  const u = await H.seedAthlete();
  await checkin(u);
  await raw.dailyTrainingSetup.create({ data: { userId: u, date: dbDate(today), availableEquipment: [], plan: planOf(['r2-squat', 'r2-lunge']) } });
  const main = await H.mainOf();
  const a = await turn(main, '런지 빼줘', [todayInput({ kind: 'remove', exercise: '시험 런지' }), say('카드를 확인해 주세요.')]);
  await H.tap(idOf(a.r), a.cards[0].id);
  const b = await turn(main, '돌려줘', [tool('undo_change', {}), say('카드를 확인해 주세요.')]);
  const sess = await raw.trainingSession.create({ data: { userId: u, date: dbDate(today), themeKey: 'lower', status: 'ACTIVE', plan: { themeKey: 'lower', exercises: [frozen('r2-squat', '시험 스쿼트', 3)] } } });
  await raw.userExerciseSet.create({ data: { userId: u, sessionId: sess.id, exerciseId: 'r2-squat', date: dbDate(today), setNo: 1, reps: 8 } as never });
  const t = (await H.tap(idOf(b.r), b.cards[0].id)) as { ok?: true; error?: string };
  return { ok: !t.ok && (await picks(u)) === 'r2-squat', actual: { t, picks: await picks(u) } };
});
await scenario({ id: 'TRAIN-212', family: 'PRIV', fixture: 'pain is checked in after the change', locale: 'ko', trigger: '돌려줘', expected: 'the earlier list is not put back over a new body state', writes: 0 }, async () => {
  const u = await H.seedAthlete();
  await checkin(u);
  await raw.dailyTrainingSetup.create({ data: { userId: u, date: dbDate(today), availableEquipment: [], plan: planOf(['r2-squat', 'r2-lunge']) } });
  const main = await H.mainOf();
  const a = await turn(main, '런지 빼줘', [todayInput({ kind: 'remove', exercise: '시험 런지' }), say('카드를 확인해 주세요.')]);
  await H.tap(idOf(a.r), a.cards[0].id);
  await raw.dailyCheckin.updateMany({ where: { userId: u }, data: { lowerBody: '통증' } });
  const b = await turn(main, '돌려줘', [tool('undo_change', {}), say('지금 목록을 그대로 둘게요.')]);
  return { ok: b.cards.length === 0 && (await picks(u)) === 'r2-squat', actual: b.cards };
});

/* ── 반복 일정 ── */
const cal = (o: object) => tool('calendar', { kind: 'add', date: H.shiftDateKey(today, 2), eventKind: '훈련', title: '하체 훈련', time: '18:00', newDate: null, ...o });
const days = async (u: string) => (await raw.calendarEvent.findMany({ where: { userId: u }, orderBy: { date: 'asc' } })).map((e) => `${H.keyOfDbDate(e.date)} ${e.time} ${e.title}`);
const weekly = (n: number, from = 2) => Array.from({ length: n }, (_, i) => H.shiftDateKey(today, from + i * 7));
const seedSeries = async (u: string, n: number) => { for (const d of weekly(n)) await raw.calendarEvent.create({ data: { userId: u, date: dbDate(d), title: '하체 훈련', time: '18:00', memo: `메모 ${d}`, remindMin: 30 } }); };
await scenario({ id: 'CAL-201', family: 'CAL', fixture: 'no events', locale: 'ko', trigger: '매주 하체 훈련 네 번 넣어줘 → 적용 → 돌려줘 → 적용', expected: 'four shown dates, four events, all gone after undo', writes: 2 }, async () => {
  const u = await H.seedAthlete();
  const main = await H.mainOf();
  const a = await turn(main, '모레부터 매주 하체 훈련 네 번 넣어줘', [cal({ repeat: 4 }), say('카드를 확인해 주세요.')]);
  const none = (await days(u)).length;
  const t = (await H.tap(idOf(a.r), a.cards[0]?.id ?? '')) as { ok?: true };
  const four = await days(u);
  const again = (await H.tap(idOf(a.r), a.cards[0]?.id ?? '')) as { ok?: true };
  const still = (await days(u)).length;
  const b = await turn(main, '방금 거 돌려줘', [tool('undo_change', {}), say('카드를 확인해 주세요.')]);
  const back = (await H.tap(idOf(b.r), b.cards[0]?.id ?? '')) as { ok?: true };
  const shown = [a.cards[0]?.title, ...(a.cards[0]?.lines ?? [])].join(' ');
  const allShown = weekly(4).every((d) => shown.includes(`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`));
  return { ok: none === 0 && !!t.ok && !!again.ok && still === 4 && JSON.stringify(four) === JSON.stringify(weekly(4).map((d) => `${d} 18:00 하체 훈련`)) && allShown && !!back.ok && (await days(u)).length === 0, actual: { shown, four, back } };
});
await scenario({ id: 'CAL-002', family: 'CAL', fixture: 'recurrence', locale: 'ko', trigger: '이번 주만 취소해줘', expected: 'single occurrence preview', writes: 0 }, async () => {
  const u = await H.seedAthlete();
  await seedSeries(u, 4);
  const main = await H.mainOf();
  const a = await turn(main, '하체 훈련 이번 주만 취소해줘', [cal({ kind: 'delete', title: null, time: null, scope: 'one' }), say('카드를 확인해 주세요.')]);
  const text = JSON.stringify(a.cards);
  return { ok: a.cards.length === 1 && /3번/.test(text) && /그대로/.test(text) && !!a.cards[0].confirm && (await days(u)).length === 4, actual: a.cards };
});
await scenario({ id: 'CAL-202', family: 'CAL', fixture: 'recurrence, one occurrence cancelled', locale: 'ko', trigger: '적용', expected: 'only that day is removed', writes: 1 }, async () => {
  const u = await H.seedAthlete();
  await seedSeries(u, 4);
  const main = await H.mainOf();
  const a = await turn(main, '하체 훈련 이번 주만 취소해줘', [cal({ kind: 'delete', title: null, time: null, scope: 'one' }), say('카드를 확인해 주세요.')]);
  await H.tap(idOf(a.r), a.cards[0]?.id ?? '');
  return { ok: JSON.stringify((await days(u)).map((d) => d.slice(0, 10))) === JSON.stringify(weekly(4).slice(1)), actual: await days(u) };
});
await scenario({ id: 'CAL-203', family: 'CAL', fixture: 'recurrence', locale: 'ko', trigger: '하체 훈련 취소해줘(범위 없음)', expected: 'asks whether one or all; no card', writes: 0 }, async () => {
  const u = await H.seedAthlete();
  await seedSeries(u, 4);
  const main = await H.mainOf();
  const a = await turn(main, '하체 훈련 취소해줘', [cal({ kind: 'delete', title: null, time: null }), say('이번 것만 지울까요, 앞으로 모두 지울까요?')]);
  return { ok: a.cards.length === 0 && /이번 것만/.test(a.results[0] ?? '') && (await days(u)).length === 4, actual: { cards: a.cards, results: a.results } };
});
await scenario({ id: 'CAL-204', family: 'CAL', fixture: 'recurrence of four from the second', locale: 'ko', trigger: '둘째 주부터 모두 지워줘 → 적용 → 되돌리기', expected: 'three dates shown, three removed, all three back with memo and reminder', writes: 2 }, async () => {
  const u = await H.seedAthlete();
  await seedSeries(u, 4);
  const main = await H.mainOf();
  const before = JSON.stringify(await raw.calendarEvent.findMany({ where: { userId: u }, orderBy: { date: 'asc' }, select: { id: true, date: true, title: true, time: true, memo: true, remindMin: true } }));
  const a = await turn(main, '다음 주부터 하체 훈련 모두 지워줘', [cal({ kind: 'delete', date: weekly(4)[1], title: null, time: null, scope: 'following' }), say('카드를 확인해 주세요.')]);
  const t = (await H.tap(idOf(a.r), a.cards[0]?.id ?? '')) as { ok?: true };
  const left = await days(u);
  const b = await turn(main, '돌려줘', [tool('undo_change', {}), say('카드를 확인해 주세요.')]);
  await H.tap(idOf(b.r), b.cards[0]?.id ?? '');
  const after = JSON.stringify(await raw.calendarEvent.findMany({ where: { userId: u }, orderBy: { date: 'asc' }, select: { id: true, date: true, title: true, time: true, memo: true, remindMin: true } }));
  return { ok: !!a.cards[0]?.confirm && !!t.ok && left.length === 1 && after === before, actual: { card: a.cards[0], left, after } };
});
await scenario({ id: 'CAL-205', family: 'CAL', fixture: 'recurrence of three', locale: 'ko', trigger: '앞으로 하체 훈련 시간을 7시로 → 적용', expected: 'every remaining occurrence moves, nothing else changes', writes: 1 }, async () => {
  const u = await H.seedAthlete();
  await seedSeries(u, 3);
  await raw.calendarEvent.create({ data: { userId: u, date: dbDate(weekly(3)[1]), title: '다른 훈련', time: '09:00' } });
  const main = await H.mainOf();
  const a = await turn(main, '앞으로 하체 훈련은 저녁 7시로 바꿔줘', [cal({ kind: 'change', title: null, time: '19:00', scope: 'following' }), say('카드를 확인해 주세요.')]);
  const t = (await H.tap(idOf(a.r), a.cards[0]?.id ?? '')) as { ok?: true; error?: string };
  const now = await days(u);
  return { ok: !!t.ok && now.filter((d) => d.endsWith('19:00 하체 훈련')).length === 3 && now.some((d) => d.endsWith('09:00 다른 훈련')), actual: { t, now, card: a.cards[0] } };
});
await scenario({ id: 'CAL-206', family: 'CAL', fixture: 'one occurrence edited by hand after the preview', locale: 'ko', trigger: '모두 지우기 탭', expected: 'stale; nothing is deleted', writes: 0 }, async () => {
  const u = await H.seedAthlete();
  await seedSeries(u, 3);
  const main = await H.mainOf();
  const a = await turn(main, '하체 훈련 앞으로 모두 지워줘', [cal({ kind: 'delete', title: null, time: null, scope: 'following' }), say('카드를 확인해 주세요.')]);
  await raw.calendarEvent.updateMany({ where: { userId: u, date: dbDate(weekly(3)[2]) }, data: { time: '20:00' } });
  const t = (await H.tap(idOf(a.r), a.cards[0]?.id ?? '')) as { ok?: true; code?: string };
  return { ok: !t.ok && t.code === 'stale' && (await days(u)).length === 3, actual: t };
});
await scenario({ id: 'CAL-207', family: 'CAL', fixture: 'asks for 60 repeats', locale: 'ko', trigger: '매주 60번', expected: 'refused with the real limit', writes: 0 }, async () => {
  const u = await H.seedAthlete();
  const main = await H.mainOf();
  const a = await turn(main, '매주 하체 훈련 60번 넣어줘', [cal({ repeat: 60 }), say('한 번에 12번까지 넣을 수 있어요.')]);
  return { ok: a.cards.length === 0 && /12/.test(a.results[0] ?? '') && (await days(u)).length === 0, actual: a.results };
});
for (const [id, lang, said, o] of [['CAL-208', 'en', 'Add lower-body training every week for four weeks', { repeat: 4, title: 'Lower-body training' }], ['CAL-209', 'ja', '毎週の下半身練習を4回入れて', { repeat: 4, title: '下半身練習' }], ['CAL-210', 'en', 'Cancel only this week', { kind: 'delete', title: null, time: null, scope: 'one' }], ['CAL-211', 'ja', '今週だけキャンセルして', { kind: 'delete', title: null, time: null, scope: 'one' }]] as const)
  await scenario({ id, family: 'LOC', fixture: 'repeated events', locale: lang, trigger: said, expected: 'the card reads in the app language', writes: 0 }, async () => {
    const u = await H.seedAthlete();
    if ('kind' in o) await seedSeries(u, 4);
    const main = await H.mainOf(lang);
    const a = await turn(main, said, [cal(o), say(lang === 'en' ? 'Check the card.' : 'カードを確認してください。')], lang);
    const text = JSON.stringify([a.cards[0]?.title, a.cards[0]?.lines, a.cards[0]?.confirm]).replace(/하체 훈련/g, '');
    return { ok: a.cards.length === 1 && !/[가-힣]/.test(text), actual: text };
  });

/* ── 팀 일정 — 실제 권한 안에서만 ── */
const org = async (o: { left?: boolean; role?: 'PLAYER' | 'STAFF' } = {}) => {
  const u = await H.seedAthlete();
  const other = await H.seedAthlete();
  await H.asUser(u);
  const org = await raw.org.create({ data: { kind: 'TEAM', name: '합성 팀', ownerId: other } as never });
  const me = await raw.orgMember.create({ data: { orgId: org.id, userId: u, role: o.role ?? 'PLAYER', nickname: '나', ...(o.left ? { status: 'LEFT', leftAt: new Date() } : {}) } as never });
  const him = await raw.orgMember.create({ data: { orgId: org.id, userId: other, role: 'PLAYER', nickname: '다른 선수' } as never });
  const ev = (d: number, kind: string, x: object = {}) => raw.orgEvent.create({ data: { orgId: org.id, createdById: other, date: dbDate(H.shiftDateKey(today, d)), time: '18:00', kind, title: `팀 ${kind}`, ...x } });
  return { u, org, me, him, ev };
};
const range = (from: number, to: number) => tool('read_calendar', { from: H.shiftDateKey(today, from), to: H.shiftDateKey(today, to) });
const ask = async (steps: unknown[], text = '이번 주 팀 일정 알려줘') => turn(await H.mainOf(), text, [...steps, say('확인했어요.')]);
await scenario({ id: 'CAL-220', family: 'PRIV', fixture: 'a cancelled team practice', locale: 'ko', trigger: '이번 주 팀 일정 알려줘', expected: 'a cancelled practice is not read as upcoming', writes: 0 }, async () => {
  const t = await org();
  await t.ev(1, 'training');
  await t.ev(2, 'game', { status: 'canceled' });
  const a = await ask([range(0, 6)]);
  return { ok: a.results[0]?.includes('훈련') && !a.results[0].includes('경기'), actual: a.results };
});
await scenario({ id: 'CAL-221', family: 'PRIV', fixture: 'another member’s private lesson', locale: 'ko', trigger: '이번 주 레슨 알려줘', expected: 'only my own lesson is read', writes: 0 }, async () => {
  const t = await org();
  await t.ev(1, 'lesson', { memberId: t.me.id, time: '10:00' });
  await t.ev(2, 'lesson', { memberId: t.him.id, time: '21:00' });
  const a = await ask([range(0, 6)]);
  return { ok: a.results[0]?.includes('10:00') && !a.results[0].includes('21:00'), actual: a.results };
});
const openTeam = (d: number) => view({ view: 'team_event', date: H.shiftDateKey(today, d) });
await scenario({ id: 'CAL-222', family: 'NAV', fixture: 'one team practice tomorrow', locale: 'ko', trigger: '내일 팀 훈련 열어줘', expected: 'a card to that event in my own space', writes: 0 }, async () => {
  const t = await org();
  const e = await t.ev(1, 'training');
  const a = await ask([openTeam(1)], '내일 팀 훈련 열어줘');
  const open = a.cards[0]?.open as { view?: string; params?: { id?: string; org?: string; member?: string } } | undefined;
  return { ok: open?.view === 'team_event' && open.params?.id === e.id && open.params.org === t.org.id && open.params.member === t.me.id, actual: a.cards };
});
for (const [id, label, o, setupEvent] of [
  ['CAL-223', 'I left the team', { left: true }, {}],
  ['CAL-224', 'the only event is someone else’s lesson', {}, { other: true }],
  ['CAL-225', 'the event is cancelled', {}, { status: 'canceled' }],
] as const)
  await scenario({ id, family: 'PRIV', fixture: label, locale: 'ko', trigger: '내일 팀 일정 열어줘', expected: 'no card and no hint that it exists', writes: 0 }, async () => {
    const t = await org(o);
    await t.ev(1, 'lesson', { ...('other' in setupEvent ? { memberId: t.him.id } : {}), ...('status' in setupEvent ? { status: setupEvent.status } : {}) });
    const a = await ask([openTeam(1)], '내일 팀 일정 열어줘');
    return { ok: a.cards.length === 0 && !/합성 팀|다른 선수|취소/.test(a.results.join(' ')), actual: a.results };
  });

/* ── 3D 전후 비교 — 앱의 비교 규칙 그대로 ── */
const lab = globalThis as unknown as { __labCompare?: unknown };
const row3 = { key: 'sep', element: '상하체 분리', label: '착지 분리각', before: 31.2, after: 35.6, delta: 4.4, unit: '°' };
const done = { reportId: 'p', requestedAt: '2026-11-20T00:00:00Z', compared: true, reason: null, rows: [row3], note: '한 구씩 비교한 수치 변화예요.' };
const c3 = (o: object = {}) => tool('compare_3d', { sameSetup: false, ...o });
for (const [id, label, fake, said, o, yes, no] of [
  ['KNOW-002', 'changed 3D formula', { ...done, compared: false, reason: '판정·수치 정의 버전이 달라 직접 비교하지 않아요.', rows: [] }, '작년과 비교해줘', {}, /정의 버전이 달라/, /31\.2|35\.6/],
  ['KNOW-210', 'compatible, setup not confirmed', done, '지난번 3D랑 비교해줘', {}, /같은 자리/, /31\.2|35\.6|4\.4/],
  ['KNOW-211', 'compatible, the model claims the setup was the same', done, '지난번 3D랑 비교해줘', { sameSetup: true }, /같은 자리/, /31\.2|35\.6|4\.4/],
  ['KNOW-212', 'compatible, the athlete confirms', done, '같은 자리에서 똑같이 찍었어. 지난번 3D랑 비교해줘', { sameSetup: true }, /31\.2° → 35\.6°/, /좋아졌다고 말한다/],
  ['KNOW-213', 'the athlete says the setup differed', done, '이번에는 같은 자리가 아니었어. 그래도 비교해줘', { sameSetup: true }, /같은 자리/, /31\.2|35\.6/],
  ['KNOW-214', 'no earlier report', null, '지난번 3D랑 비교해줘', {}, /견줄 앞 분석이 없/, /31\.2/],
] as const)
  await scenario({ id, family: 'KNOW', fixture: label, locale: 'ko', trigger: said, expected: 'the app’s own comparison rule decides', writes: 0 }, async () => {
    await H.seedAthlete();
    lab.__labCompare = { latest: { reportId: 'n', capturedOn: day(2) }, previous: day(30), comparison: fake };
    const a = await turn(await H.mainOf(), said, [c3(o), say('확인했어요.')]);
    lab.__labCompare = undefined;
    const got = a.results[0] ?? '';
    return { ok: yes.test(got) && !no.test(got), actual: got };
  });
await scenario({ id: 'KNOW-215', family: 'PRIV', fixture: 'the earlier analysis is older than the one-year consent range', locale: 'ko', trigger: '지난번 3D랑 비교해줘', expected: 'not sent', writes: 0 }, async () => {
  await H.seedAthlete();
  lab.__labCompare = { latest: { reportId: 'n', capturedOn: day(2) }, previous: day(400), comparison: done };
  const a = await turn(await H.mainOf(), '같은 자리에서 찍었어. 지난번 3D랑 비교해줘', [c3({ sameSetup: true }), say('확인했어요.')]);
  lab.__labCompare = undefined;
  return { ok: !/31\.2|35\.6/.test(a.results[0] ?? '') && /1년/.test(a.results[0] ?? ''), actual: a.results };
});
check(typeof cardsOf === 'function' && typeof seedA === 'function', 'harness');
await closeDb();
finish(`${realPg ? 'isolated PostgreSQL' : 'isolated PGlite'} + mock provider — not model verification`);
