/**
 * 투구 레슨 서버 동작(PITCH-FOUR-02-R1 6절) — app/actions/pitch-lesson.ts 를 그대로 부른다. 격리된 PGlite DB(지어낸 계정) + 127.0.0.1 가짜 제공자.
 * 실행: node --import ./scripts/alias-register.mjs scripts/pitch-lesson-server-selftest.mts
 * 운영 DB · 실제(유료) AI 에 닿지 않는다: DB · 제공자 주소가 127.0.0.1 이 아니면 시작하지 않는다. 가짜 제공자의 답은 모델 검증이 아니다.
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { register } from 'node:module';
import { PGlite } from '@electric-sql/pglite';
import { routeSdkToMock, startMockProvider } from './coach-first-reply-mock-provider.mts';

const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
process.env.RELEASE_STAGE = 'released';
delete process.env.COACH_AI_MONTHLY_USD;
for (const k of Object.keys(process.env)) if (/SUPABASE/.test(k)) delete process.env[k];
const provider = await startMockProvider();
routeSdkToMock(provider);

const schema = execSync('npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script', { encoding: 'utf8', env: { ...process.env }, stdio: ['ignore', 'pipe', 'ignore'] });
const pg = await PGlite.create();
await pg.exec(schema);
const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
await server.start();
const port = (server as unknown as { server: { address(): { port: number } } }).server.address().port;
const dbUrl = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
for (const u of [dbUrl, FAKE_DB, provider.url]) if (new URL(u).hostname !== '127.0.0.1') throw new Error('refusing to run: not local');
const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl, max: 1 }) });
(globalThis as Record<string, unknown>).prisma = db;
register('./coach-first-reply-loader.mjs', import.meta.url);

const A = await import('@/app/actions/pitch-lesson');
const { COACH_AI_CONSENT } = await import('@/lib/coach/ai-consent');
const { SELECTOR_DRILLS } = await import('@/lib/mechanics/drill-selector-data');
const { isHeldDrill } = await import('@/lib/mechanics/hold');
const { EMPTY_CONDITIONS, matchLesson } = await import('@/lib/mechanics/lesson-match');
const { EMPTY_READING, LESSON_PAIN_TEXT, LESSON_SCOPE_TEXT } = await import('@/lib/mechanics/lesson-turn');
const { appNow } = await import('@/lib/clock');
const { dbDate } = await import('@/lib/nutrition/days');
const { toDateKey } = await import('@/lib/pitch-stats');

let passed = 0;
const test = async (name: string, run: () => Promise<void>) => {
  provider.reset();
  try {
    await run();
    passed += 1;
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
};

/* ─── 지어낸 드릴 목록 — 승인된 분류 표의 실제 번호 ─── */
const visible = SELECTOR_DRILLS.filter((d) => d.drill && !d.powerOnly && !d.deferred && !d.provisional && !isHeldDrill(d.id));
const NO_VIDEO = visible.find((d) => d.title === '막대 스플릿 스탠스 분리 회전')!.id;
await db.mechanicsGuide.createMany({
  data: visible.map((d, i) => ({
    id: d.id,
    title: d.title,
    category: '무브먼트 패턴 드릴',
    description: `${d.title} 설명\n■ 수행 방법\n1. 두 발을 투구 자세로 둔다.\n2. 천천히 돌린다.`,
    focusPoints: ['상하체 분리'],
    equipment: [],
    stage: d.stage,
    videoPath: d.id === NO_VIDEO ? null : `library/${d.id}.mp4`,
    source: 'OWN',
    sortOrder: i,
  })) as never,
});

let seq = 0;
type Seed = { paid?: boolean; consent?: boolean; birth?: string };
async function seed({ paid = true, consent = true, birth = '2000-03-01' }: Seed = {}): Promise<string> {
  seq += 1;
  const id = `lesson-${seq}`;
  await db.user.create({ data: { id, email: `${id}@test.invalid`, password: 'x', nickname: '비밀별명', birthDate: new Date(`${birth}T00:00:00Z`), trainingSetupAt: new Date() } });
  if (paid) await db.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(Date.now() - 86_400_000) } });
  if (consent) await db.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: COACH_AI_CONSENT.version, source: 'test' } });
  await login(id);
  return id;
}
async function login(id: string | null) {
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = id ? await db.user.findUnique({ where: { id } }) : null;
}
const said = (reading: Partial<typeof EMPTY_READING>) => ({ kind: 'text' as const, text: JSON.stringify({ ...EMPTY_READING, issue: 'none', element: 'none', drill: 'none', ...reading }) });
type Ask = { text: string; state?: unknown; history?: unknown[]; requestId?: string };
const ask = (a: Ask) => A.askPitchLesson({ requestId: randomUUID(), state: { target: null, conditions: EMPTY_CONDITIONS }, history: [], ...a });
type Reply = Awaited<ReturnType<typeof A.askPitchLesson>>;
const answered = (r: Reply) => {
  assert.ok(r.ok && 'answer' in r, JSON.stringify(r));
  return r.answer;
};
const blocked = (r: Reply) => {
  assert.ok(r.ok && 'blocked' in r, JSON.stringify(r));
  return r;
};
const logs = (userId: string) => db.coachLog.findMany({ where: { userId } });
const OPENS = { kind: 'issue', id: 'opens-early' } as const;

/* ─── 열기 ─── */
await test('열기 — 드릴 · 몸 상태 · AI 사용 가능', async () => {
  await seed();
  const r = await A.loadPitchLesson();
  assert.ok(r.ok);
  assert.equal(r.drills.length, visible.length);
  assert.equal(r.hold, null);
  assert.equal(r.ai.ready, true);
  assert.equal(provider.requests.length, 0);
});
await test('열기 — 이용권 · 동의 · 나이가 없어도 직접 고르기 자료는 준다', async () => {
  for (const [s, why] of [[{ paid: false }, 'paid'], [{ consent: false }, 'consent'], [{ birth: '2014-06-01' }, 'age']] as const) {
    await seed(s);
    const r = await A.loadPitchLesson();
    assert.ok(r.ok);
    assert.equal(r.drills.length, visible.length);
    assert.ok(!r.ai.ready && r.ai.why === why, JSON.stringify(r.ai));
  }
});
await test('열기 — 수준은 메커니즘 프로그램에서, 로그아웃이면 로그인으로', async () => {
  const id = await seed();
  await db.mechanicsProgram.create({ data: { userId: id, progress: { v: 2, level: 'intro', index: 0 } } });
  const r = await A.loadPitchLesson();
  assert.ok(r.ok);
  assert.equal(r.cap, 0);
  await login(null);
  assert.deepEqual(await A.loadPitchLesson(), { ok: false, to: '/login' });
  assert.deepEqual(await ask({ text: '몸이 일찍 열려요' }), { ok: false, to: '/login' });
});

/* ─── 묻기 ─── */
await test('"몸이 일찍 열려요" 다음 "공 없이" — 직접 고르기와 같은 추천', async () => {
  const id = await seed();
  provider.queue(said({ issue: 'opens-early' }), said({ ball: 'without' }));
  const lib = visible.map((d) => ({ id: d.id, playable: d.id !== NO_VIDEO }));
  const a = answered(await ask({ text: '던질 때 몸이 일찍 열린대요' }));
  assert.ok(a.kind === 'match');
  assert.deepEqual(a.result, matchLesson(OPENS, EMPTY_CONDITIONS, lib));
  assert.ok(!a.result.picks.some((p) => p.id === NO_VIDEO));
  const b = answered(await ask({ text: '공 없이', state: a.state, history: [{ role: 'user', text: '던질 때 몸이 일찍 열린대요' }] }));
  assert.ok(b.kind === 'match');
  assert.deepEqual(b.result, matchLesson(OPENS, { ...EMPTY_CONDITIONS, noBall: true }, lib));
  const rows = await logs(id);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((x) => x.ok && x.kind === 'chat' && x.ms > 0 && x.costMicro > 0 && x.costMicro < 100));
});
await test('보내는 글 — 레슨 것만(계정 · 기록 · 도구 없음), 구조화 답', async () => {
  const id = await seed();
  await db.pitchLog.create({ data: { userId: id, date: dbDate(toDateKey(appNow())), sessionType: '불펜', pitchCount: 4711, intensity: 7, memo: '비밀메모' } as never });
  provider.queue(said({ issue: 'opens-early' }));
  await ask({ text: '몸이 일찍 열려요' });
  const body = JSON.stringify(provider.requests[0].body);
  for (const secret of ['비밀별명', 'test.invalid', id, '비밀메모', '2000-03', '4711', 'library/']) assert.ok(!body.includes(secret), secret);
  assert.equal(provider.requests[0].body.tools, undefined);
  const config = (provider.requests[0].body as unknown as { output_config: { format: { type: string } } }).output_config;
  assert.equal(config.format.type, 'json_schema');
});
await test('일반 코치 기록 · 기억 · 대화는 만들지 않는다', async () => {
  assert.equal(await db.coachMessage.count(), 0);
  assert.equal(await db.coachThread.count(), 0);
  assert.equal(await db.coachMemory.count(), 0);
  assert.equal(await db.coachProfile.count(), 0);
});
await test('보이는 드릴 질문 — 번호 코드로 읽고, 막힌 글은 드릴 방법으로', async () => {
  await seed();
  const swivel = visible.find((d) => d.title === '힙 스위블')!.id;
  const state = { target: OPENS, conditions: EMPTY_CONDITIONS };
  const codeOf = () => /(d\d+) 힙 스위블/.exec(JSON.stringify(provider.requests.at(-1)!.body))![1];
  provider.queue(said({ intent: 'out_of_scope' }));
  await ask({ text: '오늘 날씨 어때', state });
  const code = codeOf();
  provider.queue(said({ intent: 'drill', drill: code, reply: '발은 두고 골반만 먼저 돌려 보세요.' }), said({ intent: 'drill', drill: code, reply: '라소 드릴이 더 좋아요.' }), said({ intent: 'drill', drill: 'd999' }));
  const a = answered(await ask({ text: '첫 번째는 어떻게 해요?', state }));
  assert.ok(a.kind === 'drill' && a.drill === swivel);
  assert.equal(a.reply, '발은 두고 골반만 먼저 돌려 보세요.');
  const b = answered(await ask({ text: '첫 번째는 어떻게 해요?', state }));
  assert.ok(b.kind === 'drill' && b.reply.length > 0 && !b.reply.includes('라소'));
  const c = answered(await ask({ text: '구백구십구번 드릴', state }));
  assert.equal(c.kind, 'match');
});
await test('드릴 질문 분기 — 화면이 보낸 목록 · 팔을 다 쓴 날 · 던지기 없이를 서버가 다시 본다(QA 회귀)', async () => {
  const id = await seed();
  await db.pitchLog.create({ data: { userId: id, date: dbDate(toDateKey(appNow())), sessionType: '경기', pitchCount: 60, intensity: 10 } as never });
  const thrown = visible.find((d) => d.title === '스플릿 스탠스 스로우')!;
  const state = { target: OPENS, conditions: { ...EMPTY_CONDITIONS, noThrow: true } };
  provider.queue(said({ intent: 'out_of_scope' }));
  await ask({ text: '오늘 날씨 어때', state });
  assert.ok(!JSON.stringify(provider.requests[0].body.messages).includes(thrown.title), '못 하는 드릴은 AI 목록에도 없다');
  for (const code of Array.from({ length: visible.length + 2 }, (_, i) => `d${i + 1}`)) {
    provider.queue(said({ intent: 'drill', drill: code, reply: '천천히 해 보세요.' }));
    const a = answered(await ask({ text: '이건 어떻게 해?', state, ...({ shown: [thrown.id] } as object) }));
    const ids = a.kind === 'drill' ? [a.drill] : a.kind === 'match' ? a.result.picks.map((p) => p.id) : [];
    for (const one of ids) assert.equal(visible.find((d) => d.id === one)!.release, false, code);
    await db.coachLog.deleteMany({ where: { userId: id } });
  }
});
await test('관련 없는 질문 — 정해진 한 줄', async () => {
  await seed();
  provider.queue(said({ intent: 'out_of_scope', reply: '비가 와요.' }));
  const a = answered(await ask({ text: '내일 비 와요?' }));
  assert.equal(a.kind, 'scope');
  assert.equal(a.reply, LESSON_SCOPE_TEXT);
});

/* ─── 막기 ─── */
await test('이용권 · 동의 · 나이가 없으면 AI 를 부르지 않고 기록도 남기지 않는다', async () => {
  for (const [s, why] of [[{ paid: false }, 'paid'], [{ consent: false }, 'consent'], [{ birth: '2014-06-01' }, 'age']] as const) {
    const id = await seed(s);
    assert.equal(blocked(await ask({ text: '몸이 일찍 열려요' })).why, why);
    assert.equal(provider.requests.length, 0);
    assert.equal((await logs(id)).length, 0);
  }
});
await test('통증을 말하면 AI 없이 추천을 멈춘다', async () => {
  const id = await seed();
  const a = answered(await ask({ text: '팔꿈치가 아픈데 무슨 드릴 해요?' }));
  assert.equal(a.kind, 'pain');
  assert.equal(a.reply, LESSON_PAIN_TEXT);
  assert.equal(provider.requests.length, 0);
  assert.equal((await logs(id)).length, 0);
});
await test('오늘 체크인이 통증이면 AI 없이 멈추고, 열 때도 알린다', async () => {
  const id = await seed();
  await db.dailyCheckin.create({ data: { userId: id, date: dbDate(toDateKey(appNow())), condition: 5, sleep: '보통', shoulder: '통증', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상' } as never });
  const r = await A.loadPitchLesson();
  assert.ok(r.ok && r.hold === 'pain');
  assert.equal(answered(await ask({ text: '몸이 일찍 열려요' })).kind, 'pain');
  assert.equal(provider.requests.length, 0);
});
await test('등판한 날의 통증 · 최근 통증 + 체크인 전 — 팔 예산보다 먼저 멈춘다(QA 2차 회귀)', async () => {
  const fine = { condition: 5, sleep: '보통', shoulder: '정상', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상' };
  const today = dbDate(toDateKey(appNow()));
  const game = (userId: string) => db.pitchLog.create({ data: { userId, date: today, sessionType: '경기', pitchCount: 60, intensity: 10 } as never });
  for (const [ago, part, hold] of [[0, 'shoulder', 'pain'], [0, 'lowerBack', 'pain'], [1, 'elbow', 'painUnknown']] as const) {
    const id = await seed();
    await game(id);
    await db.dailyCheckin.create({ data: { userId: id, date: new Date(today.getTime() - ago * 86_400_000), ...fine, [part]: '통증' } as never });
    const r = await A.loadPitchLesson();
    assert.ok(r.ok && r.hold === hold, `${part} ${ago}`);
    assert.equal(answered(await ask({ text: '몸이 일찍 열려요' })).kind, 'pain');
    assert.equal(provider.requests.length, 0);
    assert.equal((await logs(id)).length, 0);
  }
});
await test('더 어렵게 → 두 번째 드릴 — 입문 수준에서도 보이는 드릴을 코드로 읽는다(QA 2차 회귀)', async () => {
  const id = await seed();
  await db.mechanicsProgram.create({ data: { userId: id, progress: { v: 2, level: 'intro', index: 0 } } });
  let state: unknown = { target: OPENS, conditions: EMPTY_CONDITIONS };
  for (const level of [1, 2]) {
    provider.queue(said({ level: 'harder' }));
    const a = answered(await ask({ text: '더 어려운 걸로', state }));
    assert.ok(a.kind === 'match' && a.state.conditions.level === level);
    state = a.state;
  }
  const second = matchLesson(OPENS, { ...EMPTY_CONDITIONS, level: 2 }, visible.map((d) => ({ id: d.id, playable: d.id !== NO_VIDEO })), { cap: 0 }).picks[1];
  provider.queue(said({ intent: 'out_of_scope' }));
  await ask({ text: '오늘 날씨 어때', state });
  const sent = String((provider.requests.at(-1)!.body as unknown as { messages: { content: string }[] }).messages[0].content);
  assert.ok(!sent.includes('undefined'), sent.slice(0, 400));
  const code = /2번째 (d\d+) /.exec(sent)![1];
  provider.queue(said({ intent: 'drill', drill: code, reply: '골반이 먼저 도는지 보면서 해 보세요.' }));
  const b = answered(await ask({ text: '두 번째는 어떻게 해?', state }));
  assert.ok(b.kind === 'drill' && b.drill === second.id, JSON.stringify(b));
});
await test('열람 권한 — 드릴 목록(/library/mechanics)과 같은 능력, 질문은 코치 능력까지(QA 2차 회귀)', async () => {
  const { rpcAccessOf } = await import('@/lib/release-ops');
  const { capabilityOfPath } = await import('@/lib/release-access');
  assert.equal(rpcAccessOf('pitch-lesson.loadPitchLesson').cap, capabilityOfPath('/library/mechanics', 'native').capability);
  assert.equal(rpcAccessOf('pitch-lesson.askPitchLesson').cap, 'analysis');
  const { lessonOpen } = await import('@/lib/lesson/access');
  const user = { role: 'USER', pilot: false } as never;
  assert.equal(lessonOpen(user), true);
  process.env.RELEASE_STAGE = 'restricted_beta';
  assert.equal(lessonOpen(user), false);
  await seed();
  assert.equal(blocked(await ask({ text: '몸이 일찍 열려요' })).why, 'locked');
  assert.equal(provider.requests.length, 0);
  assert.equal(lessonOpen({ role: 'USER', pilot: true } as never), true);
  process.env.RELEASE_STAGE = 'released';
});
await test('열기 — 트레이닝 첫 설정 전에도 드릴 목록처럼 열리고, 오늘 날짜를 함께 준다', async () => {
  const id = await seed();
  await db.user.update({ where: { id }, data: { trainingSetupAt: null } });
  await login(id);
  const r = await A.loadPitchLesson();
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.drills.length, visible.length);
  const { toDateKey } = await import('@/lib/pitch-stats');
  assert.equal(r.today, toDateKey(new Date()));
  provider.queue(said({ issue: 'opens-early' }));
  assert.equal(answered(await ask({ text: '몸이 일찍 열려요' })).kind, 'match');
});
await test('앞에서 통증을 말한 흐름이면 이어진 질문도 AI 없이 멈춘다(시뮬레이터 검수 R1)', async () => {
  const id = await seed();
  const before = provider.requests.length;
  const a = answered(await ask({ text: '공 없이는요?', state: { target: OPENS, conditions: EMPTY_CONDITIONS }, history: [{ role: 'user', text: '팔꿈치가 아파요' }, { role: 'coach', text: '던지기를 멈추세요.' }] }));
  assert.equal(a.kind, 'pain');
  assert.equal(provider.requests.length, before);
  assert.equal((await logs(id)).length, 0);
});
await test('하루 80마디(일반 코치와 함께 셈) · 월 상한', async () => {
  const id = await seed();
  await db.coachLog.createMany({ data: Array.from({ length: 80 }, () => ({ userId: id, kind: 'chat', model: 'x', ok: true, ms: 1 })) });
  assert.equal(blocked(await ask({ text: '몸이 일찍 열려요' })).why, 'daily');
  await db.coachLog.deleteMany({ where: { userId: id } });
  process.env.COACH_AI_MONTHLY_USD = '0';
  assert.equal(blocked(await ask({ text: '몸이 일찍 열려요' })).why, 'off');
  delete process.env.COACH_AI_MONTHLY_USD;
  assert.equal(provider.requests.length, 0);
});
await test('틀린 요청은 부르지 않는다', async () => {
  await seed();
  assert.equal(blocked(await A.askPitchLesson({ text: 'x' })).why, 'bad');
  assert.equal(blocked(await A.askPitchLesson(null)).why, 'bad');
  assert.equal(provider.requests.length, 0);
});

/* ─── 실패 · 순서 ─── */
await test('거절 · 오류 · 깨진 답 — outage 하나로, 자리는 끝내고 값은 센다', async () => {
  const id = await seed();
  for (const steps of [[{ kind: 'refusal' }], [{ kind: 'status', code: 400 }], [{ kind: 'text', text: '{"intent":' }]] as const) {
    provider.queue(...steps);
    assert.equal(blocked(await ask({ text: '몸이 일찍 열려요' })).why, 'outage');
  }
  const rows = await logs(id);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((x) => !x.ok && x.ms > 0));
});
await test('답을 쓰는 동안 동의를 거두면 답을 주지 않는다', async () => {
  const id = await seed();
  provider.queue({ ...said({ issue: 'opens-early' }), before: async () => void (await db.analysisConsent.updateMany({ where: { userId: id }, data: { revokedAt: new Date() } })) });
  assert.equal(blocked(await ask({ text: '몸이 일찍 열려요' })).why, 'consent');
});
await test('같은 번호가 아직 쓰는 중이면 두 번 부르지 않는다 · 끝난 번호는 다시 들이지 않는다', async () => {
  const id = await seed();
  const requestId = randomUUID();
  await db.coachLog.create({ data: { userId: id, kind: 'chat', model: 'x', ok: false, ms: 0, requestId: `lesson:${requestId}` } });
  assert.equal(blocked(await ask({ text: '몸이 일찍 열려요', requestId })).why, 'busy');
  await db.coachLog.updateMany({ where: { userId: id }, data: { ms: 5, ok: true } });
  assert.equal(blocked(await ask({ text: '몸이 일찍 열려요', requestId })).why, 'bad');
  assert.equal(provider.requests.length, 0);
});
await test('요청 번호는 답에 그대로 돌아온다', async () => {
  await seed();
  provider.queue(said({ issue: 'arm-late' }));
  const requestId = randomUUID();
  const r = await ask({ text: '팔이 늦어요', requestId });
  assert.ok(r.ok && r.requestId === requestId);
});

console.log(`투구 레슨 서버 — ${passed}개 통과`);
await db.$disconnect();
await server.stop();
await provider.close();
process.exit(0);
