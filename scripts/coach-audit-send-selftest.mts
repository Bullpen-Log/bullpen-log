/**
 * COACH-AUDIT-FIX-DEC11 — 보내기 · 카드 · 지우기 · 비용 · 마감 · 받는 곳(감사 2 · 3 · 4 · 5 · 11 · 12 · 13 · 27번).
 * 실제 서버 동작(app/actions/coach-chat.ts)을 격리된 PGlite DB(지어낸 계정)와 가짜 Anthropic 서버로 돌린다. 경합은 DB 장벽(Proxy)으로 만든다.
 * 운영 DB · 실제 AI 에 닿지 않는다: DB · 제공자 주소가 127.0.0.1 이 아니면 시작하지 않는다. 가짜 제공자의 답은 모델 검증이 아니다.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-audit-send-selftest.mts [구역 …]
 *   구역을 주면 그 구역만(예: claims budget) — 없으면 모두
 */
import { execSync } from 'node:child_process';
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { startMockProvider, routeSdkToMock, type MockStep } from './coach-first-reply-mock-provider.mts';

(globalThis as Record<string, unknown>).AsyncLocalStorage = AsyncLocalStorage;

const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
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
for (const u of [dbUrl, process.env.DATABASE_URL]) if (new URL(u).hostname !== '127.0.0.1') throw new Error(`refusing to run: ${new URL(u).hostname} is not local`);
const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
const raw = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl, max: 1 }) });

/*
 * DB 장벽 — 운영 코드가 부르는 모델 함수(예: coachLog.update) 앞에서 시험이 정한 일을 끝낼 때까지 멈춘다. 트랜잭션 안(tx)도 같은 길로 감싼다.
 * 장벽은 한 번만 걸리고 풀린다.
 */
type Barrier = { model: string; op: string; when?: (args: unknown) => boolean; run: () => Promise<void> };
const barriers: Barrier[] = [];
function wrap<T extends object>(client: T): T {
  return new Proxy(client, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === '$transaction' && typeof v === 'function')
        return (arg: unknown, opts?: unknown) =>
          typeof arg === 'function' && barriers.length
            ? (v as (f: unknown, o?: unknown) => unknown).call(target, (tx: object) => (arg as (t: object) => unknown)(wrap(tx)), opts)
            : (v as (a: unknown, o?: unknown) => unknown).call(target, arg, opts);
      if (typeof prop !== 'string' || !barriers.some((b) => b.model === prop) || !v || typeof v !== 'object') return v;
      return new Proxy(v as object, {
        get(m, op, r) {
          const fn = Reflect.get(m, op, r);
          if (typeof fn !== 'function' || typeof op !== 'string' || !barriers.some((b) => b.model === prop && b.op === op)) return fn;
          return async (...args: unknown[]) => {
            const i = barriers.findIndex((b) => b.model === prop && b.op === op && (!b.when || b.when(args[0])));
            if (i >= 0) {
              const [b] = barriers.splice(i, 1);
              await b.run();
            }
            return (fn as (...a: unknown[]) => unknown).apply(m, args);
          };
        },
      });
    },
  });
}
const db = wrap(raw);
(globalThis as Record<string, unknown>).prisma = db;
register('./coach-first-reply-loader.mjs', import.meta.url);

const A = await import('@/app/actions/coach-chat');
const V = await import('./coach-first-reply-voice.mts');
const P = await import('@/lib/coach/ai-prompt');
const { weekdayOf } = await import('@/lib/coach/week');
const { shiftDateKey, toDateKey } = await import('@/lib/pitch-stats');
const { dbDate } = await import('@/lib/nutrition/days');
const { appNow } = await import('@/lib/clock');
const { COACH_AI_CONSENT_V } = await import('@/lib/coach/ai-consent');
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const { workUnitAsyncStorage } = await import('next/dist/server/app-render/work-unit-async-storage.external');
const { check, finish } = V.makeChecker();

const only = new Set(process.argv.slice(2));
const run = (name: string) => only.size === 0 || only.has(name);

function inLang<T>(lang: string | null, fn: () => Promise<T>): Promise<T> {
  if (lang == null) return fn();
  return workUnitAsyncStorage.run({ type: 'request', headers: new Headers({ 'x-bp-lang': lang }) } as never, fn) as Promise<T>;
}

const today = toDateKey(appNow());
const monday = shiftDateKey(today, -weekdayOf(today));
let seq = 0;
type Seed = { health?: boolean; checkin?: { shoulder: string; elbow: string; condition: number; sleepQuality: number; throwPlan: string | null } | null };
async function seedAthlete(o: Seed = {}): Promise<string> {
  seq += 1;
  const id = `audit-athlete-${seq}`;
  await db.user.create({ data: { id, email: `audit-${seq}@test.invalid`, password: 'x', nickname: `AUDIT-${seq}`, birthDate: new Date('2000-03-01T00:00:00Z') } });
  await db.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(Date.now() - 86_400_000) } });
  await db.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: `${COACH_AI_CONSENT_V}/ko`, source: 'test' } });
  if (o.health !== false) await db.analysisConsent.create({ data: { userId: id, purpose: 'health', version: HEALTH_CONSENT.version, source: 'test' } });
  await db.coachProfile.create({ data: { userId: id, status: 'active', answers: { priority: 'velocity', role: 'starter' } } });
  const slots = Array.from({ length: 7 }, (_, i) => ({
    date: shiftDateKey(monday, i),
    items: [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }],
    reasons: [],
    owner: 'coach',
    rule: 'none',
    rank: 'none',
  }));
  await db.coachWeek.create({ data: { userId: id, weekStart: dbDate(monday), slots, fingerprint: 'test' } });
  if (o.checkin)
    await db.dailyCheckin.create({
      data: { userId: id, date: dbDate(today), shoulder: o.checkin.shoulder, elbow: o.checkin.elbow, condition: o.checkin.condition, sleep: '보통', sleepQuality: o.checkin.sleepQuality, preferredParts: [], throwPlan: o.checkin.throwPlan },
    });
  await asUser(id);
  return id;
}
async function asUser(id: string) {
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = await db.user.findUnique({ where: { id } });
}
async function mainOf(lang: string | null): Promise<string> {
  const r = await inLang(lang, () => A.loadCoachThreads());
  if (!r.ok) throw new Error(r.error);
  return r.mainId;
}
type SendResult = Awaited<ReturnType<typeof A.sendCoachMessage>>;
const send = (lang: string | null, text: string, threadId: string, requestId = randomUUID(), newThread = false) =>
  inLang(lang, () => A.sendCoachMessage(text, null, { threadId, requestId, newThread }));
const replyOf = (r: SendResult) => ('reply' in r ? r.reply : null);
const cardsOf = (r: SendResult) => ('cards' in r ? r.cards : []);
const FINE = { shoulder: '정상', elbow: '정상', condition: 7, sleepQuality: 4, throwPlan: null };

/* ─── 2) 카드 말은 남은 카드와 맞아야 한다 ─── */
if (run('claims')) {
  const card = { kind: 'tool' as const, name: 'change_today', input: { kind: 'workout', focus: null, workout: '회복', exercise: null, with: null } };
  const open = { kind: 'tool' as const, name: 'open_screen', input: { screen: 'checkin' } };
  const reads = (n: number): MockStep[] => Array.from({ length: n }, () => ({ kind: 'tool' as const, name: 'read_settings', input: {} }));
  type Case = { label: string; lang: 'ko' | 'en' | 'ja'; steps: MockStep[]; expectCards: number; expect: (reply: string) => boolean };
  const applied = (r: string, l: 'ko' | 'en' | 'ja') => (P as unknown as { claimsApplied?: (t: string, l: string) => boolean }).claimsApplied?.(r, l) ?? true;
  const cases: Case[] = [
    {
      label: '근거 없는 카드 말 두 번(고친 뒤에도 또)',
      lang: 'ko',
      steps: [{ kind: 'text', text: '카드를 만들었어요. 아래 카드를 눌러 주세요.' }, { kind: 'text', text: '아래 카드를 눌러 주세요.' }],
      expectCards: 0,
      expect: (r) => !P.claimsCard(r, 'ko'),
    },
    {
      label: '도구가 꺼진 마지막 되돌기의 카드 말',
      lang: 'ko',
      steps: [...reads(3), { kind: 'text', text: '카드를 만들었어요.' }, { kind: 'text', text: '카드를 만들었어요.' }],
      expectCards: 0,
      expect: (r) => !P.claimsCard(r, 'ko'),
    },
    {
      label: '제안 카드인데 이미 바꿨다는 말(한국어)',
      lang: 'ko',
      steps: [card, { kind: 'text', text: '오늘 운동을 회복으로 바꿔 뒀어요.' }, { kind: 'text', text: '오늘 운동을 회복으로 바꿔 뒀어요.' }],
      expectCards: 1,
      expect: (r) => !applied(r, 'ko'),
    },
    {
      label: 'proposal card but text says already updated (en)',
      lang: 'en',
      steps: [card, { kind: 'text', text: "I've updated your workout for today." }, { kind: 'text', text: "I've updated your workout for today." }],
      expectCards: 1,
      expect: (r) => !applied(r, 'en'),
    },
    {
      label: '開くカードなのに変更済みと言う(ja)',
      lang: 'ja',
      steps: [open, { kind: 'text', text: '予定を変更しました。' }, { kind: 'text', text: '予定を変更しました。' }],
      expectCards: 1,
      expect: (r) => !applied(r, 'ja'),
    },
    {
      label: '다른 카드를 말함(체크인 화면 카드인데 일정 카드라고)',
      lang: 'ko',
      steps: [open, { kind: 'text', text: '일정 카드를 만들었어요. 눌러 주세요.' }, { kind: 'text', text: '일정 카드를 만들었어요. 눌러 주세요.' }],
      expectCards: 1,
      expect: (r) => !/일정/.test(r),
    },
    {
      label: '카드 없이 바꿔 두겠다는 인사(한국어)',
      lang: 'ko',
      steps: [{ kind: 'text', text: '알겠어요, 오늘 운동을 줄여 드릴게요.' }, { kind: 'text', text: '네, 바로 줄여 드릴게요.' }],
      expectCards: 0,
      expect: (r) => r === P.claimFallback(false, 'polite', 'ko'),
    },
    {
      label: 'no card but passive completion (en)',
      lang: 'en',
      steps: [{ kind: 'text', text: 'Your workout is now shortened and moved to the afternoon.' }, { kind: 'text', text: 'Done — your workout is now shortened.' }],
      expectCards: 0,
      expect: (r) => r === P.claimFallback(false, 'polite', 'en'),
    },
  ];
  for (const c of cases) {
    await seedAthlete({ checkin: FINE });
    const main = await mainOf(c.lang);
    provider.reset();
    provider.queue(...c.steps);
    const r = await send(c.lang, '오늘 운동 바꿔 줄래?', main);
    const reply = replyOf(r) ?? '';
    check(c.expect(reply), `카드 말 — ${c.label}: 답 '${reply}'`);
    check(cardsOf(r).length === c.expectCards, `카드 말 — ${c.label}: 카드 ${cardsOf(r).length}개(기대 ${c.expectCards})`);
    check(provider.pending() === 0, `카드 말 — ${c.label}: 정해 둔 답을 모두 씀(남은 ${provider.pending()})`);
    if (c.lang !== 'ko') check(!/[가-힣]/.test(reply), `카드 말 — ${c.label}: 그 언어의 글(한글 없음) '${reply}'`);
  }
  /* 맞는 말은 그대로 */
  {
    await seedAthlete({ checkin: FINE });
    const main = await mainOf('ko');
    provider.reset();
    provider.queue(card, { kind: 'text', text: '아래 카드를 확인하고 눌러 주세요.' });
    const r = await send('ko', '오늘 운동 바꿔 줄래?', main);
    check(replyOf(r) === '아래 카드를 확인하고 눌러 주세요.' && cardsOf(r).length === 1 && provider.requests.length === 2, `카드 말 — 남은 카드와 맞는 말은 그대로 '${replyOf(r)}' ${JSON.stringify(provider.requests[1]?.body.messages.at(-1)?.content).slice(0, 300)}`);
  }
}

/* ─── 3) 코치에게 보내는 3D · 프로그램 기록은 최근 1년(365일)까지 — 고른 기록 · 날짜 모름도 ─── */
if (run('lookback')) {
  const L = (await import('@/lib/coach/lookback').catch(() => null)) as null | {
    withinLookback(day: string | null | undefined, today: string): boolean;
    recentReports<T extends { finishedAt: string | null }>(list: T[], today: string): T[];
  };
  check(!!L, '1년: lib/coach/lookback 이 있다');
  if (L) {
    const T = '2026-12-11';
    check(L.withinLookback('2025-12-12', T), '1년: 364일 전은 안');
    check(L.withinLookback('2025-12-11', T), '1년: 365일 전은 안(경계 포함)');
    check(!L.withinLookback('2025-12-10', T), '1년: 366일 전은 밖');
    check(!L.withinLookback(null, T) && !L.withinLookback('모름', T) && !L.withinLookback('2026-13-40', T), '1년: 날짜 모름 · 틀린 날짜는 밖');
    check(!L.withinLookback('2026-12-12', T), '1년: 앞날은 밖');
    const kept = L.recentReports(
      [
        { id: 'a', finishedAt: '2026-12-01T00:00:00Z' },
        { id: 'b', finishedAt: '2025-12-09T00:00:00Z' },
        { id: 'c', finishedAt: null },
      ],
      T
    );
    check(kept.length === 1 && (kept[0] as { id: string }).id === 'a', `1년: 3D 이력은 1년 안 · 날짜 있는 것만 — ${JSON.stringify(kept)}`);
  }
  /* read_program — 실제 도구를 실제 보내기로 부르고 제공자가 받은 도구 결과를 본다 */
  const id = await seedAthlete();
  const day = (n: number) => dbDate(shiftDateKey(today, -n));
  const started = (n: number) => new Date(`${shiftDateKey(today, -n)}T03:00:00Z`);
  await db.userTrainingProgram.createMany({
    data: [
      { userId: id, programKey: 'old-all', status: 'ended', season: 'off', pinned: {}, startedAt: started(500), lastDoneDate: day(400) },
      { userId: id, programKey: 'old-start-recent-use', status: 'active', season: 'off', pinned: {}, startedAt: started(400), lastDoneDate: day(10) },
      { userId: id, programKey: 'edge-364', status: 'done', season: 'off', pinned: {}, startedAt: started(364) },
      { userId: id, programKey: 'edge-366', status: 'done', season: 'off', pinned: {}, startedAt: started(366) },
    ],
  });
  await db.mechanicsProgram.create({ data: { userId: id, progress: {}, sessionsDone: 3, lastSessionOn: day(366), startedAt: started(420) } });
  const main = await mainOf('ko');
  provider.reset();
  provider.queue({ kind: 'tool', name: 'read_program', input: {} }, { kind: 'text', text: '프로그램 기록을 봤어요.' });
  await send('ko', '내 프로그램 어땠어?', main);
  const body = provider.requests[1]?.body;
  const content = JSON.stringify(body?.messages.at(-1)?.content ?? '');
  check(/old-start-recent-use/.test(content) && /edge-364/.test(content), `1년: 1년 안에 쓴 프로그램은 실림 — ${content.slice(0, 400)}`);
  check(!/old-all/.test(content) && !/edge-366/.test(content), '1년: 1년 넘게 안 쓴 프로그램은 안 실림');
  for (const n of [400, 420, 500, 366]) check(!content.includes(shiftDateKey(today, -n)), `1년: ${n}일 전 날짜는 제공자에게 안 감`);
  check(!/세션 3번/.test(content), '1년: 마지막 세션이 1년 넘은 메커니즘 처방은 안 실림');
  const { copyOf } = await import('@/lib/coach/server-copy');
  check(['en', 'ja'].every((l) => !/[가-힣]/.test(copyOf('selectedTooOld', l as 'en'))) && /1년/.test(copyOf('selectedTooOld', 'ko')), '1년: 고른 기록이 1년 밖이면 따로 알리는 글이 세 언어로');
  const src = (await import('node:fs')).readFileSync('lib/coach/selected-record.ts', 'utf8');
  check(/withinLookback\(dayOfIso\(setup\.createdAt\)/.test(src) && /'too-old'/.test(src), '1년: 고른 3D 리포트도 같은 1년 선을 지난다(저장소 기록이라 원문 확인)');
}

await raw.$disconnect();
await server.stop();
await provider.close();
finish('coach audit send', '격리 PGlite + 가짜 제공자(모델 검증 아님)');
