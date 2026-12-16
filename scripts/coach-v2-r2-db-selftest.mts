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
check(typeof cardsOf === 'function' && typeof seedA === 'function', 'harness');
await closeDb();
finish(`${realPg ? 'isolated PostgreSQL' : 'isolated PGlite'} + mock provider — not model verification`);
