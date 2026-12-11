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
type Barrier = { model: string; op: string; when?: (args: unknown) => boolean; run: () => Promise<void>; after?: boolean };
const barriers: Barrier[] = [];
/** 트랜잭션 장벽 — 콜백 원문에 match 가 든 트랜잭션이 시작하기 전(잠금을 잡기 전)에 멈춘다 */
type TxBarrier = { match: string; run: () => Promise<void> };
const txBarriers: TxBarrier[] = [];
function wrap<T extends object>(client: T): T {
  return new Proxy(client, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === '$transaction' && typeof v === 'function')
        return async (arg: unknown, opts?: unknown) => {
          if (typeof arg === 'function') {
            const i = txBarriers.findIndex((b) => String(arg).includes(b.match));
            if (i >= 0) {
              const [b] = txBarriers.splice(i, 1);
              await b.run();
            }
          }
          return typeof arg === 'function' && barriers.length
            ? (v as (f: unknown, o?: unknown) => unknown).call(target, (tx: object) => (arg as (t: object) => unknown)(wrap(tx)), opts)
            : (v as (a: unknown, o?: unknown) => unknown).call(target, arg, opts);
        };
      if (typeof prop !== 'string' || !barriers.some((b) => b.model === prop) || !v || typeof v !== 'object') return v;
      return new Proxy(v as object, {
        get(m, op, r) {
          const fn = Reflect.get(m, op, r);
          if (typeof fn !== 'function' || typeof op !== 'string' || !barriers.some((b) => b.model === prop && b.op === op)) return fn;
          return async (...args: unknown[]) => {
            const i = barriers.findIndex((b) => b.model === prop && b.op === op && (!b.when || b.when(args[0])));
            const b = i >= 0 ? barriers.splice(i, 1)[0] : null;
            if (b && !b.after) await b.run();
            const out = await (fn as (...a: unknown[]) => unknown).apply(m, args);
            if (b?.after) await b.run();
            return out;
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
const blockedOf = (r: SendResult) => ('blocked' in r ? r.blocked : null);
const cardsOf = (r: SendResult) => ('cards' in r ? r.cards : []);
const FINE = { shoulder: '정상', elbow: '정상', condition: 7, sleepQuality: 4, throwPlan: null };
const { CALENDAR_KINDS } = await import('@/lib/coach/tool-defs');
const CAL_KIND = (CALENDAR_KINDS as readonly string[])[0];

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
  /* 3D 다시 재기 — 날짜 · 출처를 먼저 거르고 나서 센다(1년 밖 다시 재기 · 옛 선택 · 1년 밖 기준과의 비교는 없음) */
  {
    const { recheckOf } = await import('@/lib/coach/progress');
    const T = toDateKey(appNow());
    const iso = (d: number) => `${shiftDateKey(T, -d)}T03:00:00Z`;
    const snap = (name: string, saved: number, recorded?: number) => ({
      source: 'verified' as const, v: 1 as const, reportId: `report-${name}`, jobId: `job-${name}`, savedAt: iso(saved), resultDigest: name.repeat(64).slice(0, 64),
      engine: 'fake', criteria: 'fake', metricsVersion: 'fake', youth: false, hasRx: true, rows: [],
      context: recorded == null ? null : { v: 1 as const, jobId: `job-${name}`, requestedAt: iso(saved), engine: 'fake', hand: 'R' as const, ground: 'mound' as const, heightCm: null, synced: true, screenRecorded: false, slowmoFps: null, files: [{ view: 'side' as const, fp: 'x', at: iso(recorded), timeSource: 'apple' as const }] },
    });
    const review = (baseline: ReturnType<typeof snap>, followups: { s: ReturnType<typeof snap>; linked: number }[], decided: { s: ReturnType<typeof snap>; on: number } | null) => ({
      v: 1 as const, id: 'r', baseline, origin: 'start' as const, baselinePractice: 0,
      followups: followups.map((f) => ({ snapshot: f.s, conditions: 'different' as const, practice: 1, linkedAt: iso(f.linked) })),
      decisions: decided ? [{ jobId: decided.s.jobId, reportId: decided.s.reportId, choice: 'maintain' as const, on: iso(decided.on) }] : [],
    });
    const re = recheckOf as unknown as (r: unknown, today?: string) => unknown;
    const recentBase = snap('base', 30);
    const old = snap('old', 400);
    const fresh = snap('fresh', 3);
    const r1 = re(review(recentBase, [{ s: old, linked: 400 }, { s: fresh, linked: 3 }], { s: old, on: 400 }), T) as { followups: number; choice: string | null } | 'none';
    check(r1 !== 'none' && r1.followups === 1 && r1.choice === null, `3D 다시 재기: 1년 밖 다시 재기 · 옛 선택은 세지 않음 — ${JSON.stringify(r1)}`);
    check(re(review(snap('ancient', 420), [{ s: fresh, linked: 3 }], null), T) === 'none', '3D 다시 재기: 기준이 1년 밖이면 비교 없이 없음과 같은 모양');
    const reanalyzed = snap('reanalyzed', 2, 500);
    const r3 = re(review(recentBase, [{ s: reanalyzed, linked: 2 }], { s: reanalyzed, on: 2 }), T) as { followups: number; choice: string | null } | 'none';
    check(r3 !== 'none' && r3.followups === 0 && r3.choice === null, `3D 다시 재기: 최근 다시 분석해도 찍은 날(원본)이 1년 밖이면 안 셈 — ${JSON.stringify(r3)}`);
    check(re(null, T) === re(review(snap('ancient', 420), [], null), T), '3D 다시 재기: 빠진 것 · 없는 것이 같은 모양');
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

/* ─── 4 · 12) 같은 보내기 번호는 AI 를 한 번만 · 30일 지난 답은 다시 주지 않음 · 지우기 중 되살아난 대화는 남김 ─── */
if (run('replay')) {
  const { SEAT_HOLD_MS, pruneThreads } = await import('@/lib/coach/threads');
  /* 4a) 앞 보내기가 값을 적고 저장하기 전에 같은 번호가 오면 두 번째 AI 부르기가 없어야 한다 */
  {
    const id = await seedAthlete();
    const main = await mainOf('ko');
    provider.reset();
    provider.queue({ kind: 'text', text: '첫 답.' });
    const R = randomUUID();
    let second: SendResult | null = null;
    txBarriers.push({ match: 'saveTurnChecked', run: async () => void (second = await send('ko', '같은 말', main, R)) });
    const first = await send('ko', '같은 말', main, R);
    check(provider.requests.length === 1, `4a: 같은 번호 두 번 — AI 부르기 ${provider.requests.length}번(기대 1)`);
    check(replyOf(first) === '첫 답.', `4a: 앞 보내기는 답을 저장 '${replyOf(first)}'`);
    check(!!second && (blockedOf(second!) != null || replyOf(second!) === '첫 답.'), `4a: 뒤 보내기는 기다림 또는 같은 답 — ${JSON.stringify(second)}`);
    check((await db.coachMessage.count({ where: { userId: id } })) === 2, '4a: 저장된 마디는 한 번(내 말 + 답)');
    check((await db.coachLog.count({ where: { userId: id, requestId: R } })) === 1, '4a: 자리(비용 기록)도 하나');
  }
  /* 4b) 뒤 보내기가 앞에서 저장된 답을 놓친 채 자리를 잡으러 오면 그 답을 돌려줘야 한다 */
  {
    const id = await seedAthlete();
    const main = await mainOf('ko');
    provider.reset();
    provider.queue({ kind: 'text', text: '앞 답.' });
    const R = randomUUID();
    let first: SendResult | null = null;
    barriers.push({ model: 'coachLog', op: 'aggregate', run: async () => void (first = await send('ko', '같은 말', main, R)) });
    const second = await send('ko', '같은 말', main, R);
    check(provider.requests.length === 1, `4b: 같은 번호 두 번 — AI 부르기 ${provider.requests.length}번(기대 1)`);
    check(replyOf(first!) === '앞 답.' && replyOf(second) === '앞 답.', `4b: 둘 다 같은 답 — ${replyOf(first!)} / ${replyOf(second)}`);
    check((await db.coachLog.count({ where: { userId: id, requestId: R } })) === 1, '4b: 자리(비용 기록)는 하나');
  }
  /* 4c) 멈춘 자리(2분 넘게 답 없음)는 같은 번호로 다시 보낼 수 있다 */
  {
    const id = await seedAthlete();
    const main = await mainOf('ko');
    const R = randomUUID();
    await db.coachLog.create({ data: { userId: id, kind: 'chat', model: 'x', ok: false, ms: 0, inTok: 0, outTok: 0, cacheTok: 0, costMicro: 0, requestId: R, threadId: main, chatGen: 0, threadGen: 0, createdAt: new Date(Date.now() - SEAT_HOLD_MS - 60_000) } });
    provider.reset();
    provider.queue({ kind: 'text', text: '다시 보낸 답.' });
    const r = await send('ko', '다시', main, R);
    check(replyOf(r) === '다시 보낸 답.' && provider.requests.length === 1, `4c: 멈춘 자리 뒤 같은 번호는 다시 보냄 — ${JSON.stringify(r).slice(0, 200)}`);
  }
  /* 4d) 다른 계정의 같은 번호는 서로 막지 않는다 */
  {
    const R = randomUUID();
    await seedAthlete();
    const m1 = await mainOf('ko');
    provider.reset();
    provider.queue({ kind: 'text', text: '첫 계정 답.' }, { kind: 'text', text: '둘째 계정 답.' });
    const r1 = await send('ko', '안녕', m1, R);
    await seedAthlete();
    const m2 = await mainOf('ko');
    const r2 = await send('ko', '안녕', m2, R);
    check(replyOf(r1) === '첫 계정 답.' && replyOf(r2) === '둘째 계정 답.' && provider.requests.length === 2, `4d: 다른 계정의 같은 번호는 따로 — ${replyOf(r1)} / ${replyOf(r2)}`);
  }
  /* 12a) 30일이 지난 답은 같은 번호로 다시 보내도 돌려주지 않고 AI 도 다시 부르지 않는다 */
  {
    const id = await seedAthlete();
    const main = await mainOf('ko');
    provider.reset();
    provider.queue({ kind: 'text', text: '옛 답.' });
    const R = randomUUID();
    await send('ko', '옛 말', main, R);
    const old = new Date(Date.now() - 31 * 86_400_000);
    await db.coachMessage.updateMany({ where: { userId: id, requestId: R }, data: { createdAt: old } });
    await db.coachLog.updateMany({ where: { userId: id, requestId: R }, data: { createdAt: old } });
    const again = await send('ko', '옛 말', main, R);
    check(replyOf(again) !== '옛 답.', `12a: 30일 지난 답은 다시 주지 않음 — ${JSON.stringify(again).slice(0, 160)}`);
    check(provider.requests.length === 1, `12a: AI 도 다시 부르지 않음 — ${provider.requests.length}`);
  }
  /* 4e) 다시 주기를 만드는 도중 AI 를 끄고 다시 동의하면 옛 답을 주지 않는다(같은 판 동의라도 세대가 바뀐다) */
  {
    const id = await seedAthlete();
    const main = await mainOf('en');
    provider.reset();
    provider.queue({ kind: 'text', text: 'Older reply.' });
    const R = randomUUID();
    await send('en', 'Synthetic', main, R);
    provider.reset();
    barriers.push({
      model: 'coachLog',
      op: 'aggregate',
      run: async () => {
        await inLang('en', () => A.revokeCoachAi());
        await inLang('en', () => A.agreeCoachAi(COACH_AI_CONSENT_V, 'en'));
      },
    });
    const stale = await send('en', 'Synthetic', main, R);
    check(!replyOf(stale) && provider.requests.length === 0 && (await db.coachMessage.count({ where: { userId: id } })) === 0, `4e: 끄고 다시 동의한 뒤 옛 답 없음 — ${JSON.stringify(stale).slice(0, 160)}`);
  }
  /* 12d) 30일이 지나 답이 지워졌어도 끝난 자리가 남은 번호는 다시 보내지 않는다(멈춘 자리만 다시) */
  {
    const id = await seedAthlete();
    const main = await mainOf('ko');
    provider.reset();
    provider.queue({ kind: 'text', text: '지워질 답.' });
    const R = randomUUID();
    await send('ko', '옛 말', main, R);
    await db.coachMessage.deleteMany({ where: { userId: id, requestId: R } });
    provider.reset();
    provider.queue({ kind: 'text', text: '다시 부르면 안 되는 답.' });
    const again = await send('ko', '옛 말', main, R);
    check(!replyOf(again) && provider.requests.length === 0, `12d: 지워진 답의 끝난 번호는 다시 보내지 않음 — ${JSON.stringify(again).slice(0, 160)}`);
  }
  /* 12b) 지우기가 고른 뒤 선수가 그 대화에 답하면 그 대화 · 마디는 남는다 */
  {
    const id = await seedAthlete();
    await mainOf('ko');
    const T = randomUUID();
    const old = new Date(Date.now() - 31 * 86_400_000);
    await db.coachThread.create({ data: { id: T, userId: id, title: '옛 주제', kind: 'chat', createdAt: old, lastActiveAt: old } });
    provider.reset();
    provider.queue({ kind: 'text', text: '되살린 답.' });
    let revived: SendResult | null = null;
    barriers.push({ model: 'coachThread', op: 'findMany', after: true, run: async () => void (revived = await send('ko', '이어서', T)) });
    await pruneThreads(db, new Date());
    check(replyOf(revived!) === '되살린 답.', `12b: 지우기 도중 답 — ${JSON.stringify(revived).slice(0, 160)}`);
    check((await db.coachThread.count({ where: { id: T } })) === 1, '12b: 되살아난 대화는 남음');
    check((await db.coachMessage.count({ where: { userId: id, threadId: T } })) === 2, '12b: 그 마디(내 말 + 답)도 남음');
  }
  /* 12c) 메인이 없을 때 30일 넘게 안 쓴 주제 대화를 메인으로 올리지 않는다(옛 제목이 메인에 남지 않게) */
  {
    const id = await seedAthlete();
    const old = new Date(Date.now() - 31 * 86_400_000);
    await db.coachThread.create({ data: { id: randomUUID(), userId: id, title: '옛 주제 제목', kind: 'chat', createdAt: old, lastActiveAt: old } });
    const main = await mainOf('ko');
    const row = await db.coachThread.findUnique({ where: { id: main }, select: { title: true, lastActiveAt: true } });
    check(row?.title !== '옛 주제 제목', `12c: 지난 주제 제목이 메인에 남지 않음 — '${row?.title}'`);
  }
}

/* ─── 11) 카드 · 목표 실행과 AI 끄기 — 같은 잠금 · 한 번만 · 끈 뒤 되살아나지 않음 ─── */
if (run('cards')) {
  const cardMsg = async (lang: string, step: MockStep) => {
    const main = await mainOf(lang);
    provider.reset();
    provider.queue(step, { kind: 'text', text: '아래 카드를 확인해 주세요.' });
    const r = await send(lang, '카드 만들어 줘', main);
    const m = await db.coachMessage.findFirst({ where: { role: 'coach', requestId: { not: null } }, orderBy: { createdAt: 'desc' }, select: { id: true } });
    return { r, messageId: m?.id ?? '', cardId: cardsOf(r)[0]?.id ?? '' };
  };
  /* 달력 카드는 지금 출시 정책상 대표관리자 계정만 연다 — 지어낸 계정을 그 역할로 */
  const asAdmin = async (id: string) => {
    await db.user.update({ where: { id }, data: { role: 'ADMIN' } });
    await asUser(id);
  };
  const goalStep: MockStep = { kind: 'tool', name: 'goal', input: { kind: 'set', what: '착지 균형', trigger: '불펜', checkOn: shiftDateKey(today, 3) } };
  const calStep: MockStep = { kind: 'tool', name: 'calendar', input: { kind: 'add', date: shiftDateKey(today, 2), eventKind: CAL_KIND, title: '연습경기', time: '18:00', newDate: null } };
  /* 11a) 목표 카드를 누르는 도중 AI 를 끄면 목표가 다시 생기지 않는다 */
  {
    const id = await seedAthlete({ checkin: FINE });
    const { messageId, cardId } = await cardMsg('ko', goalStep);
    check(!!cardId, '11a: 목표 카드가 만들어짐(전제)');
    barriers.push({ model: 'coachMessage', op: 'findFirst', after: true, run: async () => void (await A.revokeCoachAi()) });
    const r = await A.applyCoachCard(messageId, cardId).catch((e: unknown) => ({ error: `throw ${e instanceof Error ? e.name : e}` }));
    check((await db.coachGoal.count({ where: { userId: id } })) === 0, `11a: 끈 뒤 목표가 남지 않음 — ${JSON.stringify(r)}`);
    check('error' in r, `11a: 실행은 막힌 결과 — ${JSON.stringify(r)}`);
  }
  /* 11b) 옛 목표 단추([정하기])도 같다 */
  {
    const id = await seedAthlete({ checkin: FINE });
    const main = await mainOf('ko');
    const m = await db.coachMessage.create({
      data: { userId: id, threadId: main, role: 'coach', text: '목표를 정해 볼까요?', goal: { kind: 'set', what: '착지 균형', trigger: null, checkOn: shiftDateKey(today, 3) } },
      select: { id: true },
    });
    barriers.push({ model: 'coachMessage', op: 'findFirst', after: true, run: async () => void (await A.revokeCoachAi()) });
    const r = await A.applyCoachGoal(m.id).catch((e: unknown) => ({ error: `throw ${e instanceof Error ? e.name : e}` }));
    check((await db.coachGoal.count({ where: { userId: id } })) === 0, `11b: 옛 목표 단추 — 끈 뒤 목표가 남지 않음 ${JSON.stringify(r)}`);
  }
  /* 11c) 같은 카드를 두 번 동시에 눌러도 한 번만 실행 */
  {
    const id = await seedAthlete({ checkin: FINE });
    await asAdmin(id);
    const { messageId, cardId } = await cardMsg('ko', calStep);
    check(!!cardId, `11c: 달력 카드가 만들어짐(전제) ${JSON.stringify(provider.requests[1]?.body.messages.at(-1)?.content).slice(0, 300)}`);
    let other: unknown = null;
    barriers.push({ model: 'coachMessage', op: 'findFirst', after: true, run: async () => void (other = await A.applyCoachCard(messageId, cardId)) });
    const r = await A.applyCoachCard(messageId, cardId).catch((e: unknown) => ({ error: `throw ${e instanceof Error ? e.name : e}` }));
    check((await db.calendarEvent.count({ where: { userId: id } })) === 1, `11c: 일정은 하나 — ${await db.calendarEvent.count({ where: { userId: id } })} · ${JSON.stringify(r)} · ${JSON.stringify(other)}`);
  }
  /* 11d) 실행이 먼저 이기면 선수가 누른 일정은 남고, 그 사이 AI 를 끄면 대화 · 카드 표시는 되살아나지 않는다(던지지 않음) */
  {
    const id = await seedAthlete({ checkin: FINE });
    await asAdmin(id);
    const { messageId, cardId } = await cardMsg('ko', calStep);
    barriers.push({ model: 'calendarEvent', op: 'create', after: true, run: async () => void (await A.revokeCoachAi()) });
    const r = await A.applyCoachCard(messageId, cardId).catch((e: unknown) => ({ error: `throw ${e instanceof Error ? e.name : e}` }));
    check(!('error' in r && /throw/.test(String((r as { error: string }).error))), `11d: 끈 뒤 끝내기가 던지지 않음 — ${JSON.stringify(r)}`);
    check((await db.calendarEvent.count({ where: { userId: id } })) === 1, '11d: 선수가 누른 일정은 남음');
    check((await db.coachMessage.count({ where: { userId: id } })) === 0 && (await db.coachGoal.count({ where: { userId: id } })) === 0, '11d: 대화 · 목표는 되살아나지 않음');
  }
  /* 11e) 끈 뒤에 누르면 실행하지 않는다 */
  {
    const id = await seedAthlete({ checkin: FINE });
    await asAdmin(id);
    const { messageId, cardId } = await cardMsg('ko', calStep);
    await A.revokeCoachAi();
    const r = await A.applyCoachCard(messageId, cardId);
    check('error' in r && (await db.calendarEvent.count({ where: { userId: id } })) === 0, `11e: 끈 뒤 누름은 실행 없음 — ${JSON.stringify(r)}`);
  }
}

await raw.$disconnect();
await server.stop();
await provider.close();
finish('coach audit send', '격리 PGlite + 가짜 제공자(모델 검증 아님)');
