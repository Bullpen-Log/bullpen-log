/**
 * 코치 알림 감사 보완(2026-12-11, COACH-AUDIT-FIX-DEC11 — docs/work-orders/coach-postrelease-audit-dec11.md 10 · 15 · 17 · 18 · 20 · 21 · 22 · 23 · 24 · 28) — 격리 DB 시험.
 * PGlite(메모리) + PGLiteSocketServer(127.0.0.1:0) + PrismaPg(max 1). 운영 DB · 푸시 제공자 · AI 에 닿지 않는다(fetch 는 막고 센다 — 끝에 0, 가짜 Expo 응답 시험만
 * 잠깐 바꿔 끼우고 따로 센다). 장벽(barrier)은 특정 모델 · 동작만 감싸고(나머지는 그대로 — 묶음 findUnique 를 깨지 않게) 바깥 · 트랜잭션 안 둘 다에 건다.
 * 트랜잭션 안의 장벽은 같은 트랜잭션으로 쓴다(연결 하나라 바깥으로 쓰면 막힌다) — 그 뒤의 읽기가 '다른 연결이 그사이 커밋한 것'처럼 본다.
 *  15 — 사실 · 권리 · 거친 문구 동의 · 시계는 집기 직전 잠금 안에서, 그리고 제공자를 부르기 바로 전에 다시 본다. 줄마다 다른 보낸 시각 · 실행 마감
 *  22 — 다시 정해 보낼 때가 뒤로 간 줄을 옛 일꾼이 보내지 않는다(줄은 그대로)
 *  23 — 제공자 답이 비었거나 · 모자라거나 · 섞였거나 · 모르는 상태 · 남는 답이면 다시 보내지 않는다. 토큰 지우기는 자리가 맞는 DeviceNotRegistered 만
 *  24 — 집기 전에 던지는 줄이 있어도 건강한 줄은 한 실행 안에 다 나가고, 요약이 오류 수 · 남은 줄 · 가장 오래 기다린 분을 알린다
 *  28 — 기존 일요일 주간 리뷰: 잠금 안에서 우산 · 권리 · 길(개인 / 기존)을 다시 보고, 같은 주는 알림함 한 줄 · 시도 기록을 이어받는다(양쪽 방향)
 *  20 — 껐다 켠 같은 창의 아직 안 보낸 줄은 다시 연다(보냈거나 · 모르거나 · 건너뛰기는 그대로)
 *  17 — 습관 제안 확인은 보인 제안 열쇠로(바뀌었으면 refresh) · 직접 정한 시각을 덮지 않는다
 *  18 — 최분석 요약은 운동한 날 단위 · 비교 날짜를 실은 주소 · 다음 주의 같은 숫자는 새 사건
 *  10 — 김강단 '이미 했음 · 오늘 건너뛰기'는 알림의 계정 · 그 현지 날짜에만(옛 탭은 아무것도 안 바꿈 · 운동을 지어내지 않음)
 *  21 — 어제 날짜의 김강단 시작 알림은 자정이 지나면 보내지 않는다
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-audit-notify-db-selftest.mts
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { execSync } from 'node:child_process';
import { register } from 'node:module';
import { PGlite } from '@electric-sql/pglite';

(globalThis as Record<string, unknown>).AsyncLocalStorage = AsyncLocalStorage;
const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
for (const k of Object.keys(process.env)) if (/SUPABASE|ANTHROPIC|CRON_SECRET|COACH_NUDGE_SHADOW|EXPO/.test(k)) delete process.env[k];

const netCalls: string[] = [];
const blockedFetch = (async (input: RequestInfo | URL) => {
  netCalls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  throw new TypeError('network disabled in this test');
}) as typeof fetch;
globalThis.fetch = blockedFetch;

const failures: string[] = [];
let passed = 0;
const check = (ok: unknown, what: string) => {
  if (ok) passed += 1;
  else {
    failures.push(what);
    console.log(`  ✗ ${what}`);
  }
};

/* ─────────── 시험 DB(지금 스키마) + 시험 로더 ─────────── */
const prismaEnv = { ...process.env, DATABASE_URL: FAKE_DB, DIRECT_URL: FAKE_DB };
const CURRENT_SQL = execSync('npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script', { encoding: 'utf8', env: prismaEnv, stdio: ['ignore', 'pipe', 'ignore'] });
const pg = await PGlite.create();
await pg.exec(CURRENT_SQL);
const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
await server.start();
const port = (server as unknown as { server: { address(): { port: number } } }).server.address().port;
const dbUrl = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
for (const u of [dbUrl, process.env.DATABASE_URL!]) if (new URL(u).hostname !== '127.0.0.1') throw new Error(`refusing to run: ${new URL(u).hostname} is not local`);
const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl, max: 1 }) });
(globalThis as Record<string, unknown>).prisma = db;

const STUBS: Record<string, string> = {
  'server-only': 'export {};',
  'next/cache':
    'export const revalidatePath = () => {}; export const revalidateTag = () => {}; export const updateTag = () => {}; export const refresh = () => {}; export const unstable_noStore = () => {}; export const cacheLife = () => {}; export const cacheTag = () => {}; export const unstable_cache = (fn) => fn;',
  'next/headers':
    'export async function cookies() { return { get: () => undefined, getAll: () => [], has: () => false, set: () => {}, delete: () => {} }; } export async function headers() { return new Headers(); } export async function draftMode() { return { isEnabled: false }; }',
  '@/lib/dal': `const u = () => { const x = globalThis.__notifyTestUser; if (!x) throw new Error('test user not set'); return x; };
export async function getCurrentUser() { return globalThis.__notifyTestUser ?? null; }
export async function requireUser() { return u(); }
export const loadSessionUserUnchecked = async () => globalThis.__notifyTestUser ?? null;
export async function betaPanelHidden() { return false; }
export async function requireAdmin() { throw new Error('not used'); }
export async function requirePermission() { throw new Error('not used'); }
export async function requireMaster() { throw new Error('not used'); }
export function isMasterUser(u) { return u.role === 'ADMIN' || u.accountType === 'MASTER'; }`,
  '@/lib/storage': `export const LIBRARY_PREFIX = 'library';
export function isLibraryPath(p) { return typeof p === 'string' && p.startsWith('library/') && !p.includes('..'); }
export async function deleteVideos() {}
export async function deleteUserFiles() {}
export function clearPlaybackUrlCache() {}
export async function createPlaybackUrls() { return {}; }
export function storageBucket() { throw new Error('storage disabled in this test'); }
export function videoBucket() { throw new Error('storage disabled in this test'); }`,
};
const HOOK = `
const STUBS = ${JSON.stringify(STUBS)};
export async function resolve(specifier, context, next) {
  if (Object.prototype.hasOwnProperty.call(STUBS, specifier)) return { url: 'data:text/javascript,' + encodeURIComponent(STUBS[specifier]), shortCircuit: true };
  if (specifier === '@anthropic-ai/sdk' || specifier === '@/lib/coach/ai') throw new Error('generative AI module imported by the notification test graph: ' + specifier);
  if (specifier.startsWith('next/') && !/\\.[cm]?js$/.test(specifier)) return next(specifier + '.js', context);
  return next(specifier, context);
}`;
register('data:text/javascript,' + encodeURIComponent(HOOK));

const L = await import('@/lib/coach/nudge-ledger');
const PL = await import('@/lib/coach/proactive-plan');
const SD = await import('@/lib/coach/proactive-send');
const CR = await import('@/lib/coach/proactive-cron');
const NO = await import('@/lib/coach/notices');
const A = await import('@/app/actions/coach-notify');
const S = await import('@/lib/coach/style');
const NP = await import('@/lib/coach/notify-prefs');
const T = await import('@/lib/coach/proactive-time');
const { dbDate } = await import('@/lib/nutrition/days');
const { shiftDateKey } = await import('@/lib/pitch-stats');
const { workUnitAsyncStorage } = await import('next/dist/server/app-render/work-unit-async-storage.external');

type CoachId = import('@/lib/coach/style').CoachId;
type Prefs = import('@/lib/coach/notify-prefs').NotifyPrefs;
type PushMessage = import('@/lib/coach/proactive-send').PushMessage;
type PushSender = import('@/lib/coach/proactive-send').PushSender;
type PushResult = import('@/lib/coach/proactive-send').PushResult;
type Db = typeof db;

/* ─────────── 가짜 푸시 ─────────── */
const pushes: PushMessage[][] = [];
let pushMode: 'ok' | 'fail-certain' = 'ok';
const push: PushSender = async (messages) => {
  for (const m of messages) {
    const note = m.data.notificationId && await db.notification.findUnique({ where: { id: m.data.notificationId } });
    const device = await db.pushDevice.findFirst({ where: { token: m.to } });
    check(note && note.userId === device?.userId && !note.deletedAt && !note.supersededAt, 'Expo 호출 시점에 수신 계정의 알림을 바로 열 수 있다 ' + m.data.link);
  }
  pushes.push(messages);
  if (pushMode === 'fail-certain') return { ok: false, certain: true, why: 'http-400' };
  return { ok: true, tickets: messages.map(() => ({ status: 'ok' as const })) };
};
/** 답을 정해 둔 보내는 길 — 부른 횟수를 센다 */
const scripted = (answer: (m: PushMessage[]) => PushResult) => {
  const calls: PushMessage[][] = [];
  const send: PushSender = async (messages) => {
    calls.push(messages);
    pushes.push(messages);
    return answer(messages);
  };
  return { send, calls };
};
const pushesTo = (userId: string) => pushes.flat().filter((m) => m.to === `ExponentPushToken[${userId}]`);
const rt = (now: string, shadow = false) => ({ db, now: new Date(now), push, shadow });

/* ─────────── 장벽 — 고른 모델 · 동작만 감싼다(바깥 · 트랜잭션 안 모두). run 은 같은 층의 클라이언트로 쓴다 ─────────── */
type Hook = { model: string; op: string; when?: (args: Record<string, unknown> | undefined) => boolean; before?: boolean; run: (client: Db) => Promise<void>; fired?: number; times?: number };
const probe: string[] = [];
function hooked(raw: Db, hooks: Hook[]): Db {
  const level = (client: Db): Db =>
    new Proxy(client as object, {
      get(t, p) {
        const v = Reflect.get(t, p);
        if (p === '$executeRaw' && typeof v === 'function') return (q: TemplateStringsArray, ...args: unknown[]) => {
          if (probe.at(-1) === 'lock' && String(args[0]).startsWith('coach-chat:')) probe.push('coach');
          return v.call(t, q, ...args);
        };
        if (p === '$queryRaw' && typeof v === 'function') return (q: TemplateStringsArray, ...args: unknown[]) => {
          const sql = Array.isArray(q) ? q.join('?') : '';
          if (sql.includes("hashtext('notification-center')")) probe.push('lock');
          if (sql.includes("clock_timestamp() AT TIME ZONE 'UTC'")) probe.push('clock');
          return v.call(t, q, ...args);
        };
        if (p === '$transaction' && typeof v === 'function')
          return (fn: unknown, opts?: unknown) => (typeof fn === 'function' ? v.call(t, (tx: Db) => (fn as (x: Db) => unknown)(level(tx)), opts) : v.call(t, fn, opts));
        const mine = hooks.filter((h) => h.model === p);
        if (!mine.length) return typeof v === 'function' ? v.bind(t) : v;
        return new Proxy(v as object, {
          get(t2, p2) {
            const f = Reflect.get(t2, p2);
            const hs = mine.filter((h) => h.op === p2);
            if (!hs.length || typeof f !== 'function') return f;
            return async (...args: unknown[]) => {
              const due = (h: Hook) => (h.fired ?? 0) < (h.times ?? 1) && (!h.when || h.when(args[0] as Record<string, unknown> | undefined));
              for (const h of hs.filter((x) => x.before && due(x))) {
                h.fired = (h.fired ?? 0) + 1;
                await h.run(client);
              }
              const out = await (f as (...a: unknown[]) => Promise<unknown>).apply(t2, args);
              for (const h of hs.filter((x) => !x.before && due(x))) {
                h.fired = (h.fired ?? 0) + 1;
                await h.run(client);
              }
              return out;
            };
          },
        });
      },
    }) as Db;
  return level(raw);
}
const isClaim = (a: Record<string, unknown> | undefined) => (a?.data as { status?: unknown } | undefined)?.status === 'sending';

/* ─────────── 지어낸 계정 ─────────── */
const NY = 'America/New_York';
const SEOUL = 'Asia/Seoul';
const hm = (h: number, m = 0) => h * 60 + m;
const MON = '2026-12-14';
const WED = '2026-12-16';
let seq = 0;
type Seed = {
  coach?: CoachId;
  on?: boolean;
  tz?: string | null;
  locale?: 'ko' | 'en' | 'ja' | null;
  start?: Record<number, number>;
  pushDevice?: boolean;
  paid?: boolean;
  nudges?: boolean;
  tough?: boolean;
  roughAck?: boolean;
  preview?: 'private' | 'summary';
  weekly?: { day: number; minute: number };
  quiet?: { start: number; end: number };
};
const prefsOf = (o: Seed): Prefs => {
  const p = NP.readNotifyPrefs(null);
  const start = [...p.start];
  for (const [d, m] of Object.entries(o.start ?? {})) start[Number(d)] = m;
  return {
    ...p,
    on: o.on ?? true,
    tz: o.tz === undefined ? NY : o.tz,
    locale: o.locale ?? null,
    start,
    preview: o.preview ?? 'private',
    weekly: o.weekly ?? p.weekly,
    quiet: o.quiet ?? p.quiet,
    roughPush: o.roughAck ? { v: NP.ROUGH_PUSH_V, at: '2026-12-01T00:00:00.000Z' } : null,
  };
};
async function seed(o: Seed = {}): Promise<string> {
  seq += 1;
  const id = `ax-${seq}`;
  await db.user.create({ data: { id, email: `${id}@test.invalid`, password: 'x', nickname: '시험선수', birthDate: new Date('2000-03-01T00:00:00Z') } });
  if (o.paid !== false) await db.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(Date.now() - 86_400_000 * 400) } });
  let style = S.applyStylePatch(S.DEFAULT_STYLE, { coach: o.coach ?? 'ai' });
  if (o.tough) style = S.applyStylePatch(style, { kangTough: true, toughAck: S.TOUGH_WARNING_V }, '2026-12-01T00:00:00.000Z');
  await db.coachProfile.create({ data: { userId: id, status: 'active', nudges: o.nudges ?? true, answers: {}, style: S.styleJson(style), notify: NP.notifyJson(prefsOf(o)) } });
  if (o.pushDevice !== false) await db.pushDevice.create({ data: { userId: id, app: 'sinker', token: `ExponentPushToken[${id}]` } });
  return id;
}
const trainSlot = (date: string, train: boolean) => ({
  date,
  items: train ? [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }] : [],
  reasons: [],
  owner: 'coach',
  rule: 'none',
  rank: 'none',
});
async function week(userId: string, monday: string, trainOffsets: number[]) {
  const slots = Array.from({ length: 7 }, (_, i) => trainSlot(shiftDateKey(monday, i), trainOffsets.includes(i)));
  await db.coachWeek.create({ data: { userId, weekStart: dbDate(monday), slots, fingerprint: 'test' } });
}
async function session(client: Db, userId: string, o: { date: string; startedAt: string; endedAt?: string | null; status?: string }) {
  const s = await client.trainingSession.create({
    data: {
      userId,
      date: dbDate(o.date),
      themeKey: 'strength',
      plan: {},
      status: o.status ?? 'FINISHED',
      startedAt: new Date(o.startedAt),
      endedAt: o.endedAt === undefined ? new Date(new Date(o.startedAt).getTime() + 3_600_000) : o.endedAt === null ? null : new Date(o.endedAt),
      warmupDoneIds: [],
    },
  });
  return s.id;
}
const rowOf = (userId: string, eventKey: string) => db.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey } } });
const notesOf = (userId: string) => db.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
const setPrefs = async (client: Db, userId: string, patch: Partial<Prefs>) => {
  const p = await client.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
  await client.coachProfile.update({ where: { userId }, data: { notify: NP.notifyJson({ ...NP.readNotifyPrefs(p?.notify), ...patch }) } });
};
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const KEY = 'kang-start:2026-12-16';
/** 김강단 — 수요일 19:00(뉴욕) 시작, 수요일 운동 칸 · 오늘 후보(보낼 때 00:20Z · 버릴 때 02:20Z) */
async function kangReady(o: Seed = {}, startMinute = hm(19)): Promise<string> {
  const id = await seed({ coach: 'kang', start: { 3: startMinute }, ...o });
  await week(id, MON, [2]);
  await PL.planUser(db, id, new Date('2026-12-16T13:00:00Z'));
  return id;
}
const R = (r: unknown) => JSON.stringify(r);

/* ═════════════ 15 · 사실 · 권리 · 거친 문구 · 시계를 보내기 직전에 다시 ═════════════ */
{
  /* (가) 사실을 처음 읽은 바로 뒤(집기 전)에 운동 시작이 커밋됨 */
  const a = await kangReady();
  const hookA: Hook = { model: 'trainingSession', op: 'findFirst', run: (c) => session(c, a, { date: WED, startedAt: '2026-12-17T00:15:00Z', endedAt: null, status: 'ACTIVE' }).then(() => undefined) };
  const ra = await SD.dispatchRow({ db: hooked(db, [hookA]), now: new Date('2026-12-17T00:21:00Z'), push, shadow: false }, (await rowOf(a, KEY))!);
  const rowA = await rowOf(a, KEY);
  check(hookA.fired === 1, '15 시험 전제(가): 사실을 읽은 뒤 운동 시작이 커밋됨');
  check(pushesTo(a).length === 0 && (await notesOf(a)).length === 0, `15(가) 사실을 읽은 뒤 · 집기 전 운동을 시작했으면 푸시 · 알림함 0 — ${R(ra)}`);
  check(rowA?.status === 'cancelled' && rowA.reason === 'stale' && rowA.attempts === 0 && rowA.sentAt === null, `15(가) 그 줄은 stale 로 끝(보낸 것으로 세지 않음) — ${rowA?.status}:${rowA?.reason}:${rowA?.attempts}`);

  /* (나) 집은 바로 뒤(제공자 부르기 전)에 운동 시작이 커밋됨 */
  const b = await kangReady();
  const hookB: Hook = { model: 'coachNudge', op: 'updateMany', when: isClaim, run: (c) => session(c, b, { date: WED, startedAt: '2026-12-17T00:15:00Z', endedAt: null, status: 'ACTIVE' }).then(() => undefined) };
  await SD.dispatchRow({ db: hooked(db, [hookB]), now: new Date('2026-12-17T00:21:00Z'), push, shadow: false }, (await rowOf(b, KEY))!);
  const rowB = await rowOf(b, KEY);
  check(hookB.fired === 1, '15 시험 전제(나): 집은 뒤 운동 시작이 커밋됨');
  check(pushesTo(b).length === 0 && (await notesOf(b)).length === 0, '15(나) 집은 뒤 · 제공자 전에 운동을 시작했으면 푸시 · 알림함 0');
  check(rowB?.status === 'cancelled' && rowB.reason === 'stale' && rowB.sentAt === null, `15(나) 그 줄은 stale 로 끝 — ${rowB?.status}:${rowB?.reason}`);

  /* (다) 사실을 읽은 뒤 구독이 끝남 · (라) 집은 뒤 구독이 끝남 */
  for (const [what, hookOf] of [
    ['(다) 사실을 읽은 뒤', (id: string): Hook => ({ model: 'trainingSession', op: 'findFirst', run: (c) => c.entitlement.deleteMany({ where: { userId: id } }).then(() => undefined) })],
    ['(라) 집은 뒤', (id: string): Hook => ({ model: 'coachNudge', op: 'updateMany', when: isClaim, run: (c) => c.entitlement.deleteMany({ where: { userId: id } }).then(() => undefined) })],
  ] as const) {
    const u = await kangReady();
    const h = hookOf(u);
    await SD.dispatchRow({ db: hooked(db, [h]), now: new Date('2026-12-17T00:21:00Z'), push, shadow: false }, (await rowOf(u, KEY))!);
    const r = await rowOf(u, KEY);
    check(h.fired === 1 && pushesTo(u).length === 0 && (await notesOf(u)).length === 0, `15${what} 구독이 끝났으면 푸시 · 알림함 0`);
    check(r?.status === 'cancelled' && r.reason === 'no-rights', `15${what} 그 줄은 no-rights 로 끝 — ${r?.status}:${r?.reason}`);
  }

  /* (마) 집은 뒤 잠금 화면 거친 문구 확인을 거둠 — 기본 글로 낮춘다 */
  const c = await kangReady({ tough: true, roughAck: true, locale: 'en' });
  const hookC: Hook = { model: 'coachNudge', op: 'updateMany', when: isClaim, run: (cl) => setPrefs(cl, c, { roughPush: null }) };
  await SD.dispatchRow({ db: hooked(db, [hookC]), now: new Date('2026-12-17T00:21:00Z'), push, shadow: false }, (await rowOf(c, KEY))!);
  const pc = pushesTo(c);
  const nc = await notesOf(c);
  check(hookC.fired === 1 && pc.length === 1 && pc[0].body === 'It’s time to start today’s workout.', `15(마) 거친 문구 확인을 거뒀으면 제공자에게는 기본 글 — ${R(pc.map((m) => m.body))}`);
  check(nc.length === 1 && nc[0].body === 'It’s time to start today’s workout.', `15(마) 알림함도 기본 글 — ${R(nc.map((n) => n.body))}`);

  /* (바) 가상 시계 — 첫 보내기가 둘째 줄의 버릴 때를 넘기면 둘째는 보내지 않는다 */
  const v1 = await kangReady();
  const v2 = await kangReady();
  let vnow = new Date('2026-12-17T00:21:00Z');
  const jump = scripted((m) => {
    vnow = new Date('2026-12-17T02:21:00Z');
    return { ok: true, tickets: m.map(() => ({ status: 'ok' as const })) };
  });
  await SD.dispatchDue({ db, now: new Date('2026-12-17T00:21:00Z'), push: jump.send, shadow: false, clock: () => vnow } as Parameters<typeof SD.dispatchDue>[0]);
  const vr = [await rowOf(v1, KEY), await rowOf(v2, KEY)];
  check(jump.calls.length === 1, `15(바) 시계가 버릴 때를 넘긴 뒤에는 제공자를 다시 부르지 않는다 — 부른 수 ${jump.calls.length}`);
  check(vr.filter((r) => r?.status === 'sent').length === 1 && vr.filter((r) => r?.status === 'expired').length === 1, `15(바) 하나 보냄 · 하나 만료 — ${R(vr.map((r) => `${r?.status}:${r?.reason}`))}`);
  /* (사) 보낸 시각은 줄마다 그때 시계 */
  const w1 = await kangReady();
  const w2 = await kangReady();
  let wnow = new Date('2026-12-17T00:22:00Z');
  const tick = scripted((m) => {
    wnow = new Date(wnow.getTime() + 60_000);
    return { ok: true, tickets: m.map(() => ({ status: 'ok' as const })) };
  });
  await SD.dispatchDue({ db, now: new Date('2026-12-17T00:22:00Z'), push: tick.send, shadow: false, clock: () => wnow } as Parameters<typeof SD.dispatchDue>[0]);
  const ws = [await rowOf(w1, KEY), await rowOf(w2, KEY)];
  check(ws.every((r) => r?.status === 'sent') && iso(ws[0]?.sentAt) !== iso(ws[1]?.sentAt), `15(사) 줄마다 집은 때의 시계로 보낸 시각 — ${R(ws.map((r) => iso(r?.sentAt)))}`);
  /* (아) 실행 마감 — 마감을 넘기면 새로 집지 않는다(줄은 그대로) */
  const d1 = await kangReady();
  const d2 = await kangReady();
  let dnow = new Date('2026-12-17T00:23:00Z');
  const slow = scripted((m) => {
    dnow = new Date('2026-12-17T00:24:00Z');
    return { ok: true, tickets: m.map(() => ({ status: 'ok' as const })) };
  });
  await SD.dispatchDue({ db, now: new Date('2026-12-17T00:23:00Z'), push: slow.send, shadow: false, clock: () => dnow, deadline: new Date('2026-12-17T00:23:30Z') } as Parameters<typeof SD.dispatchDue>[0]);
  const ds = [await rowOf(d1, KEY), await rowOf(d2, KEY)];
  check(slow.calls.length === 1 && ds.filter((r) => r?.status === 'sent').length === 1, `15(아) 마감을 넘긴 뒤에는 제공자를 부르지 않는다 — 부른 수 ${slow.calls.length}`);
  const left = ds.find((r) => r?.status !== 'sent');
  check(left?.status === 'pending' && left.attempts === 0 && left.sentAt === null && left.reason === null, `15(아) 남은 줄은 손대지 않고 다음 실행으로 — ${left?.status}:${left?.attempts}:${left?.reason}`);
}

/* ═════════════ 22 · 옛 일꾼이 뒤로 옮긴 줄을 보내지 않는다 ═════════════ */
{
  const k = await kangReady();
  const stale = (await rowOf(k, KEY))!;
  check(iso(stale.dueAt) === '2026-12-17T00:20:00.000Z', '22 시험 전제: 일꾼이 본 줄은 00:20Z');
  /* 사용자가 시작 시각을 20:00 으로 옮김 → 다시 정하기가 같은 줄을 01:20Z 로 */
  await setPrefs(db, k, { start: [null, null, null, hm(20), null, null, null] });
  await PL.planUser(db, k, new Date('2026-12-17T00:20:30Z'), { mode: 'replan' });
  const moved = await rowOf(k, KEY);
  check(iso(moved?.dueAt) === '2026-12-17T01:20:00.000Z' && moved?.status === 'pending', `22 시험 전제: 다시 정해 01:20Z 로 — ${iso(moved?.dueAt)}`);
  const r = await SD.dispatchRow(rt('2026-12-17T00:21:00Z'), stale);
  const after = await rowOf(k, KEY);
  check(pushesTo(k).length === 0 && (await notesOf(k)).length === 0, `22 옛 일꾼은 보내지 않는다(00:21Z) — ${R(r)}`);
  check(after?.status === 'pending' && iso(after.dueAt) === '2026-12-17T01:20:00.000Z' && after.attempts === 0 && after.reason === null && after.sentAt === null, `22 새로 정한 줄은 그대로(pending · 01:20Z · 시도 0) — ${after?.status}:${after?.reason}:${after?.attempts}`);
  /* 새 줄 그대로 · 아직 때가 아니어도 손대지 않는다 */
  const early = await SD.dispatchRow(rt('2026-12-17T00:50:00Z'), after!);
  const still = await rowOf(k, KEY);
  check(still?.status === 'pending' && still.updatedAt.getTime() === after!.updatedAt.getTime() && pushesTo(k).length === 0, `22 보낼 때 전에는 줄을 바꾸지 않는다 — ${R(early)}`);
  await SD.dispatchDue(rt('2026-12-17T01:21:00Z'));
  check(pushesTo(k).length === 1 && (await rowOf(k, KEY))?.status === 'sent', '22 새 보낼 때가 오면 한 번 보낸다');
}

/* ═════════════ 23 · 제공자 답이 불확실하면 다시 보내지 않는다 ═════════════ */
{
  const twoPasses = async (id: string, sender: PushSender) => {
    await SD.dispatchDue({ db, now: new Date('2026-12-17T00:21:00Z'), push: sender, shadow: false });
    await SD.dispatchDue({ db, now: new Date('2026-12-17T00:31:00Z'), push: sender, shadow: false });
    return rowOf(id, KEY);
  };
  const addDevice = (id: string, n: number) => db.pushDevice.create({ data: { userId: id, app: 'sinker', token: `ExponentPushToken[${id}-${n}]` } });

  /* 실제 Expo 어댑터 — HTTP 200 · data: [] */
  const e = await kangReady();
  const realFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = (async () => {
    fetches += 1;
    return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const er = await twoPasses(e, SD.expoPushSender);
  globalThis.fetch = realFetch;
  check(fetches === 1, `23 Expo 어댑터: 200 · data: [] 이면 두 실행에 걸쳐 제공자를 한 번만 부른다 — ${fetches}`);
  check(er?.status === 'unknown', `23 Expo 어댑터: 답이 비면 unknown(받았는지 모름) — ${er?.status}:${er?.reason}`);

  /* 실제 Expo 어댑터 — 모르는 상태 · 같은 영수증 번호 둘 · 400(다시 해도 안 됨) · 429(다시 해 볼 수 있음) */
  const adapter = async (what: string, devices: number, reply: () => Response, wantCalls: number, want: string) => {
    const id = await kangReady();
    for (let i = 1; i < devices; i++) await addDevice(id, i);
    let n = 0;
    globalThis.fetch = (async () => {
      n += 1;
      return reply();
    }) as typeof fetch;
    const r = await twoPasses(id, SD.expoPushSender);
    globalThis.fetch = realFetch;
    check(n === wantCalls && r?.status === want, `23 Expo 어댑터 ${what}: 제공자 ${wantCalls}번 · ${want} — ${n} ${r?.status}:${r?.reason}`);
  };
  const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  await adapter('모르는 상태', 1, json({ data: [{ status: 'queued' }] }), 1, 'unknown');
  await adapter('같은 영수증 번호 둘', 2, json({ data: [{ status: 'ok', id: 'r1' }, { status: 'ok', id: 'r1' }] }), 1, 'unknown');
  await adapter('data 가 배열이 아님', 1, json({ data: { status: 'ok' } }), 1, 'unknown');
  await adapter('HTTP 400', 1, json({ errors: [{ code: 'VALIDATION_ERROR' }] }, 400), 1, 'failed');
  await adapter('HTTP 429', 1, json({ errors: [{ code: 'TOO_MANY_REQUESTS' }] }, 429), 2, 'failed');
  await adapter('HTTP 503', 1, json({}, 503), 1, 'unknown');
  await adapter('정상(영수증 번호)', 2, json({ data: [{ status: 'ok', id: 'a1' }, { status: 'ok', id: 'a2' }] }), 1, 'sent');

  const cases: [string, (m: PushMessage[]) => PushResult, number, string][] = [
    ['빈 답(tickets 0)', () => ({ ok: true, tickets: [] }), 1, 'unknown'],
    ['모자란 답(2 기기 · 1 답)', () => ({ ok: true, tickets: [{ status: 'ok' }] }), 2, 'unknown'],
    ['남는 답(1 기기 · 2 답)', () => ({ ok: true, tickets: [{ status: 'error', error: 'MessageRateExceeded' }, { status: 'error', error: 'MessageRateExceeded' }] }), 1, 'unknown'],
    ['모르는 상태', () => ({ ok: true, tickets: [{ status: 'pending' } as never] }), 1, 'unknown'],
    ['섞인 답(받음 + 다시 해 볼 거절)', () => ({ ok: true, tickets: [{ status: 'ok' }, { status: 'error', error: 'MessageRateExceeded' }] }), 2, 'sent'],
    ['다시 해도 안 되는 거절(MessageTooBig)', () => ({ ok: true, tickets: [{ status: 'error', error: 'MessageTooBig' }] }), 1, 'failed'],
    ['까닭 없는 거절', () => ({ ok: true, tickets: [{ status: 'error' }] }), 1, 'failed'],
  ];
  for (const [what, answer, devices, want] of cases) {
    const id = await kangReady();
    for (let i = 1; i < devices; i++) await addDevice(id, i);
    const s = scripted(answer);
    const r = await twoPasses(id, s.send);
    check(s.calls.length === 1, `23 ${what}: 제공자를 한 번만 부른다 — ${s.calls.length}`);
    check(r?.status === want, `23 ${what}: ${want} — ${r?.status}:${r?.reason}`);
  }
  /* 확실히 다시 해 볼 수 있는 거절(MessageRateExceeded)만 다음 실행에서 한 번 더 */
  const rate = await kangReady();
  const rs = scripted(() => ({ ok: true, tickets: [{ status: 'error', error: 'MessageRateExceeded' }] }));
  const rr = await twoPasses(rate, rs.send);
  check(rs.calls.length === 2 && rr?.status === 'failed' && rr.attempts === 2 && (await notesOf(rate)).length === 1, `23 다시 해 볼 거절만 두 번까지(알림함 1) — ${rs.calls.length} ${rr?.status}`);

  /* 토큰 지우기 — 자리가 맞을 때만(모자란 · 남는 답에서는 지우지 않는다) */
  const t1 = await kangReady();
  await addDevice(t1, 1);
  await twoPasses(t1, scripted(() => ({ ok: true, tickets: [{ status: 'error', error: 'DeviceNotRegistered' }] })).send);
  check((await db.pushDevice.count({ where: { userId: t1 } })) === 2, '23 모자란 답의 DeviceNotRegistered 로는 토큰을 지우지 않는다');
  const t2 = await kangReady();
  await twoPasses(t2, scripted(() => ({ ok: true, tickets: [{ status: 'error', error: 'DeviceNotRegistered' }, { status: 'ok' }] })).send);
  check((await db.pushDevice.count({ where: { userId: t2 } })) === 1, '23 남는 답의 DeviceNotRegistered 로는 토큰을 지우지 않는다');
  const t3 = await kangReady();
  await addDevice(t3, 1);
  const ts = scripted(() => ({ ok: true, tickets: [{ status: 'ok' }, { status: 'error', error: 'DeviceNotRegistered' }] }));
  await twoPasses(t3, ts.send);
  const deadTok = ts.calls[0]?.[1]?.to;
  check(!!deadTok && (await db.pushDevice.count({ where: { userId: t3 } })) === 1 && (await db.pushDevice.count({ where: { token: deadTok } })) === 0, '23 자리가 맞는 DeviceNotRegistered 는 그 토큰만 지운다');
}

/* ═════════════ 24 · 집기 전 오류가 있어도 건강한 줄은 한 실행에 다 · 요약 ═════════════ */
{
  /* 보낼 때 차례: 오류 · 건강 · 오류 · 건강 × 5 — 묶음 2개씩 */
  const ids: string[] = [];
  for (let i = 0; i < 8; i++) ids.push(await kangReady({}, hm(19, i)));
  const broken = new Set([ids[0], ids[2]]);
  const boom: Hook = {
    model: 'user',
    op: 'findUnique',
    before: true,
    times: 1_000,
    when: (a) => broken.has(String((a?.where as { id?: unknown } | undefined)?.id)),
    run: async () => {
      throw new Error('isolated pre-claim failure');
    },
  };
  const sum = (await CR.runCoachCron({ db: hooked(db, [boom]), now: () => new Date('2026-12-17T00:40:00Z'), push, shadow: false, batch: 2, users: 0 })) as Awaited<ReturnType<typeof CR.runCoachCron>> & {
    dispatchErrors?: number;
    dueLeft?: number;
    oldestDueMin?: number | null;
  };
  const rows = await Promise.all(ids.map((id) => rowOf(id, KEY)));
  const healthy = rows.filter((_, i) => !broken.has(ids[i]));
  check(healthy.every((r) => r?.status === 'sent'), `24 건강한 줄 6개가 한 실행 안에 모두 나간다 — ${R(rows.map((r) => r?.status))}`);
  check(rows.filter((_, i) => broken.has(ids[i])).every((r) => r?.status === 'pending' && r.attempts === 0), '24 오류 난 줄은 그대로(다음 실행에서 다시)');
  check(sum.dispatchErrors === 2 && sum.errors >= 2, `24 요약: 보내기 오류 2(오류 합계에도) — ${R(sum)}`);
  check(sum.dueLeft === 2 && sum.oldestDueMin === 20, `24 요약: 남은 때가 된 줄 2 · 가장 오래 기다린 20분 — ${sum.dueLeft} ${sum.oldestDueMin}`);
  check(!/[가-힣@]|ExponentPushToken|ax-/.test(JSON.stringify(sum)), '24 요약에는 개인 정보 · 토큰 · 본문이 없다');
}

/* ═════════════ 28 · 기존 일요일 주간 리뷰 — 잠금 안에서 다시 · 알림함 한 줄 ═════════════ */
{
  const NOW = new Date('2026-12-20T09:40:00Z'); // 일요일 18:40 한국 — 기존 크론의 그 주 = 2026-12-14
  const W = 'weekly:2026-12-14';
  /* (가) 고른 뒤 · 집기 전에 우산('코치가 먼저 말 걸기')을 끔 */
  const off = await seed({ coach: 'ai', on: false, tz: null });
  const hOff: Hook = { model: 'coachProfile', op: 'findMany', run: (c) => c.coachProfile.update({ where: { userId: off }, data: { nudges: false } }).then(() => undefined) };
  await NO.sendWeeklyReviewNotices({ db: hooked(db, [hOff]), push, now: NOW, shadow: false });
  check(hOff.fired === 1 && (await notesOf(off)).length === 0 && pushesTo(off).length === 0 && !(await rowOf(off, W)), '28(가) 고른 뒤 우산을 껐으면 알림함 · 푸시 · 장부 0');
  /* (나) 잠금 안에서 구독이 끝났음을 본다 */
  const ent = await seed({ coach: 'ai', on: false, tz: null });
  const hEnt: Hook = { model: 'coachNudge', op: 'findUnique', when: (a) => JSON.stringify(a?.where ?? {}).includes(ent), run: (c) => c.entitlement.deleteMany({ where: { userId: ent } }).then(() => undefined) };
  await NO.sendWeeklyReviewNotices({ db: hooked(db, [hEnt]), push, now: new Date('2026-12-20T09:41:00Z'), shadow: false });
  check(hEnt.fired === 1 && (await notesOf(ent)).length === 0 && pushesTo(ent).length === 0, '28(나) 잠금 안에서 구독이 끝났으면 보내지 않는다');
  /* (다) 고른 뒤 그 계정이 시간 알림을 켬 — 길이 새 길로 바뀌었으니 기존 크론은 건너뛴다 */
  const sw = await seed({ coach: 'ai', on: false, tz: null });
  const hSw: Hook = { model: 'coachProfile', op: 'findMany', run: (c) => setPrefs(c, sw, { on: true, tz: SEOUL }) };
  await NO.sendWeeklyReviewNotices({ db: hooked(db, [hSw]), push, now: new Date('2026-12-20T09:42:00Z'), shadow: false });
  check(hSw.fired === 1 && (await notesOf(sw)).length === 0 && !(await rowOf(sw, W)), '28(다) 잠금 안에서 길(새 길)을 다시 보고 건너뛴다');

  /* (라) 새 길의 첫 시도가 확실히 실패(알림함 1 · 다시 해 볼 pending) → 시간 알림을 끔 → 기존 크론: 알림함은 그대로 1, 시도는 이어서 */
  const r = await seed({ coach: 'ai', tz: SEOUL, weekly: { day: 0, minute: hm(17) } });
  await week(r, MON, []);
  await db.pitchLog.create({ data: { userId: r, date: dbDate('2026-12-16'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  await PL.planUser(db, r, new Date('2026-12-20T07:00:00Z'));
  pushMode = 'fail-certain';
  await SD.dispatchDue(rt('2026-12-20T08:01:00Z'));
  pushMode = 'ok';
  const r1 = await rowOf(r, W);
  check(r1?.status === 'pending' && r1.attempts === 1 && (await notesOf(r)).length === 1 && (await notesOf(r))[0].link === '/coach?review=2026-12-14', `28(라) 시험 전제: 새 길 첫 시도 실패 · 알림함 1(그 주 주소) — ${r1?.status}:${r1?.attempts}`);
  await setPrefs(db, r, { on: false });
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:43:00Z'), shadow: false });
  const rn = await notesOf(r);
  const rp = pushesTo(r);
  const r2 = await rowOf(r, W);
  check(rn.length === 1 && rn[0].link === '/coach?review=2026-12-14', `28(라) 같은 주 알림함은 한 줄(기존 크론이 새로 만들지 않음) — ${R(rn.map((n) => n.link))}`);
  check(rp.length === 2 && rp[1].data.link === '/coach' && r2?.status === 'sent' && r2.attempts === 2, `28(라) 기존 크론이 시도를 이어받아 한 번 더(옛 앱도 여는 '/coach') — ${rp.length} ${r2?.status}:${r2?.attempts}`);
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:50:00Z'), shadow: false });
  await SD.dispatchDue(rt('2026-12-20T09:51:00Z'));
  check((await notesOf(r)).length === 1 && pushesTo(r).length === 2, '28(라) 그 뒤 어느 길도 다시 안 보낸다');
  /* (마) 시도를 다 쓴 실패(failed) 줄은 기존 크론도 다시 밀지 않는다 */
  const f = await seed({ coach: 'ai', tz: SEOUL, weekly: { day: 0, minute: hm(16) } });
  await week(f, MON, []);
  await db.pitchLog.create({ data: { userId: f, date: dbDate('2026-12-16'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  await PL.planUser(db, f, new Date('2026-12-20T06:00:00Z'));
  pushMode = 'fail-certain';
  await SD.dispatchDue(rt('2026-12-20T07:01:00Z'));
  await SD.dispatchDue(rt('2026-12-20T07:11:00Z'));
  pushMode = 'ok';
  check((await rowOf(f, W))?.status === 'failed', '28(마) 시험 전제: 새 길 두 번 실패(failed)');
  await setPrefs(db, f, { on: false });
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:44:00Z'), shadow: false });
  check((await notesOf(f)).length === 1 && pushesTo(f).length === 2, '28(마) 다 쓴 시도는 기존 크론이 다시 밀지 않는다(알림함 1)');
  /* (바) 반대 방향 — 기존 크론이 먼저 보냄 → 시간 알림을 켬 → 새 길도 같은 주를 다시 안 보낸다 */
  const rev = await seed({ coach: 'ai', on: false, tz: null });
  await week(rev, MON, []);
  await db.pitchLog.create({ data: { userId: rev, date: dbDate('2026-12-16'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:45:00Z'), shadow: false });
  check((await notesOf(rev)).length === 1 && (await notesOf(rev))[0].link === '/coach', '28(바) 시험 전제: 기존 크론이 보냄(옛 앱 주소)');
  await setPrefs(db, rev, { on: true, tz: SEOUL, weekly: { day: 0, minute: hm(20) } });
  await PL.planUser(db, rev, new Date('2026-12-20T10:00:00Z'), { mode: 'replan' });
  await SD.dispatchDue(rt('2026-12-20T11:01:00Z'));
  check((await notesOf(rev)).length === 1 && pushesTo(rev).length === 1, '28(바) 새 길도 같은 주를 다시 보내지 않는다(알림함 1 · 푸시 1)');
}

/* ═════════════ 20 · 껐다 켠 같은 창의 아직 안 보낸 줄은 다시 연다 ═════════════ */
{
  const k = await kangReady();
  await setPrefs(db, k, { on: false });
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  const off = await rowOf(k, KEY);
  check(off?.status === 'cancelled' && off.reason === 'off' && off.attempts === 0, '20 시험 전제: 끈 채 보낼 때가 와 cancelled:off');
  await setPrefs(db, k, { on: true });
  const plan = await PL.planUser(db, k, new Date('2026-12-17T00:25:00Z'), { mode: 'replan' });
  const back = await rowOf(k, KEY);
  check(back?.status === 'pending' && back.reason === null && back.attempts === 0 && iso(back.dueAt) === '2026-12-17T00:20:00.000Z', `20 다시 켜면 아직 안 보낸 줄을 지금 설정으로 다시 연다 — ${back?.status}:${back?.reason} ${R(plan)}`);
  await SD.dispatchDue(rt('2026-12-17T00:26:00Z'));
  check(pushesTo(k).length === 1 && (await notesOf(k)).length === 1 && (await rowOf(k, KEY))?.status === 'sent', '20 다시 연 줄은 한 번 보낸다');
  /* 크론(ensure)에서도 */
  const k2 = await kangReady();
  await setPrefs(db, k2, { on: false });
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  await setPrefs(db, k2, { on: true });
  await PL.planUser(db, k2, new Date('2026-12-17T00:30:00Z'));
  check((await rowOf(k2, KEY))?.status === 'pending', '20 크론(ensure)도 다시 연다');
  /* 건너뛰기 · 모름 · 시도한 줄 · 버릴 때 지남은 그대로 */
  const sk = await kangReady();
  await L.recordReply(db, { userId: sk, coach: 'kang', localDate: WED, timeZone: NY, reason: 'skip', now: new Date('2026-12-16T20:00:00Z') });
  await setPrefs(db, sk, { on: false });
  await setPrefs(db, sk, { on: true });
  await PL.planUser(db, sk, new Date('2026-12-17T00:25:00Z'), { mode: 'replan' });
  check((await rowOf(sk, KEY))?.reason === 'replied', '20 오늘 건너뛰기는 다시 열지 않는다');
  const un = await kangReady();
  await db.coachNudge.updateMany({ where: { userId: un, eventKey: KEY }, data: { status: 'unknown', reason: 'http-503', attempts: 1, sentAt: new Date('2026-12-17T00:21:00Z') } });
  await PL.planUser(db, un, new Date('2026-12-17T00:25:00Z'), { mode: 'replan' });
  check((await rowOf(un, KEY))?.status === 'unknown', '20 받았는지 모르는 줄은 다시 열지 않는다');
  const tried = await kangReady();
  await db.coachNudge.updateMany({ where: { userId: tried, eventKey: KEY }, data: { status: 'cancelled', reason: 'off', attempts: 1 } });
  await PL.planUser(db, tried, new Date('2026-12-17T00:25:00Z'), { mode: 'replan' });
  check((await rowOf(tried, KEY))?.status === 'cancelled', '20 한 번이라도 시도한 줄은 다시 열지 않는다');
  const late = await kangReady();
  await setPrefs(db, late, { on: false });
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  await setPrefs(db, late, { on: true });
  await PL.planUser(db, late, new Date('2026-12-17T02:30:00Z'), { mode: 'replan' });
  check((await rowOf(late, KEY))?.status === 'cancelled', '20 버릴 때가 지났으면 다시 열지 않는다');
  check(pushesTo(sk).length + pushesTo(un).length + pushesTo(tried).length + pushesTo(late).length === 0, '20 그대로 둔 줄들은 아무것도 보내지 않는다');
}

/* ═════════════ 21 · 어제 날짜의 김강단 시작 알림은 자정이 지나면 보내지 않는다 ═════════════ */
{
  const k = await seed({ coach: 'kang', start: { 3: hm(23, 35) }, quiet: { start: hm(1), end: hm(6) } });
  await week(k, MON, [2]);
  await db.coachNudge.create({
    data: { userId: k, eventKey: KEY, kind: 'kang-start', coach: 'kang', localDate: dbDate(WED), timeZone: NY, dueAt: new Date('2026-12-17T04:55:00Z'), expiresAt: new Date('2026-12-17T06:00:00Z'), status: 'pending' },
  });
  await SD.dispatchDue(rt('2026-12-17T05:05:00Z'));
  const r = await rowOf(k, KEY);
  check(pushesTo(k).length === 0 && (await notesOf(k)).length === 0 && r?.status === 'expired', `21 자정(뉴욕)이 지난 00:05 에는 어제의 시작 알림을 보내지 않는다 — ${r?.status}:${r?.reason}`);
}

/* ═════════════ 18 · 최분석 — 날 단위 · 비교 날짜 주소 · 다음 주 같은 숫자 ═════════════ */
{
  const c = await seed({ coach: 'choi', locale: 'en', preview: 'summary' });
  for (const d of ['2026-12-07', '2026-12-09', '2026-12-14']) await session(db, c, { date: d, startedAt: `${d}T15:00:00Z` });
  await session(db, c, { date: WED, startedAt: '2026-12-16T15:00:00Z' });
  await PL.planUser(db, c, new Date('2026-12-16T22:00:00Z'));
  await SD.dispatchDue(rt('2026-12-17T01:31:00Z'));
  const n = (await notesOf(c))[0];
  const p = pushesTo(c)[0];
  if (process.env.AX_DEBUG) console.log('DEBUG18', JSON.stringify(await rowOf(c, 'choi-evening:2026-12-16')));
  check(!!n?.body && /\bdays?\b/.test(n.body) && !/session/i.test(n.body), `18 요약: 운동한 날 단위 — ${n?.body}`);
  check(
    n?.link === '/records?cat=training&view=stats&date=2026-12-16&from=2026-12-14&cmpFrom=2026-12-07&cmpTo=2026-12-09&metric=days' && p?.data.link === n.link,
    `18 주소: 비교 날짜 · 단위를 싣는다(알림함 · 푸시 같음) — ${n?.link}`
  );
  /* 다음 주 같은 요일에 같은 숫자(이번 주 2 · 지난주 2) — 새 사건으로 본다 */
  await session(db, c, { date: '2026-12-21', startedAt: '2026-12-21T15:00:00Z' });
  await session(db, c, { date: '2026-12-23', startedAt: '2026-12-23T15:00:00Z' });
  const next = await PL.planUser(db, c, new Date('2026-12-23T22:00:00Z'));
  check(next.find((x) => x.kind === 'choi-evening')?.result === 'inserted', `18 다음 주의 같은 숫자는 새 사건(예전: unchanged) — ${R(next)}`);
}

/* ═════════════ 17 · 습관 제안 확인(동작) ═════════════ */
const asApp = <X,>(fn: () => Promise<X>, tz: string) => workUnitAsyncStorage.run({ type: 'request', headers: new Headers({ 'x-bp-tz': tz, 'x-bp-lang': 'en' }) } as never, fn);
const actAs = async (id: string) => {
  (globalThis as Record<string, unknown>).__notifyTestUser = await db.user.findUnique({ where: { id } });
};
{
  const tz = SEOUL;
  const today = T.localPartsOf(new Date(), tz).date;
  const thisMon = T.mondayOf(today);
  const u = await seed({ coach: 'kang', tz, start: { 2: hm(18) } }); // 화요일은 직접 18:00
  /* 지난 두 주의 월 · 화 07:00 — 평일 묶음 제안(월 · 화 07:00), 화요일은 직접 정한 시각이 있으니 제안에서 뺀다 */
  for (const back of [7, 14]) {
    for (const off of [0, 1]) {
      const d = shiftDateKey(thisMon, -back + off);
      const at = T.zonedToUtc(d, hm(7), tz);
      if (at.ok) await session(db, u, { date: d, startedAt: at.at.toISOString() });
    }
  }
  await actAs(u);
  const loaded = await asApp(() => A.loadCoachNotify(), tz);
  const offer = loaded.ok ? loaded.view.habit : null;
  check(!!offer && JSON.stringify(offer.days) === '[1]' && offer.minute === hm(7) && offer.key.includes(tz), `17 제안: 직접 정한 화요일은 빼고 · 열쇠에 시간대 — ${R(offer)}`);
  /* 보인 제안과 다른 열쇠 → habit-stale(새로 본 화면을 함께) · 아무것도 안 바뀜 */
  const before = (await db.coachProfile.findUnique({ where: { userId: u }, select: { notify: true } }))?.notify;
  const stale = (await asApp(() => A.setCoachNotify({ habit: 'confirm', habitKey: `${offer?.key ?? 'x'}-old` }), tz)) as { ok: boolean; code?: string; view?: unknown };
  check(!stale.ok && stale.code === 'habit-stale' && !!stale.view, `17 다른 열쇠: habit-stale + 새 화면 — ${R({ ok: stale.ok, code: stale.code })}`);
  check(JSON.stringify((await db.coachProfile.findUnique({ where: { userId: u }, select: { notify: true } }))?.notify) === JSON.stringify(before), '17 다른 열쇠: 저장값 그대로');
  /* 새 기록이 들어와 제안이 바뀜(수요일도) → 옛 열쇠는 stale */
  for (const back of [7, 14]) {
    const d = shiftDateKey(thisMon, -back + 2);
    const at = T.zonedToUtc(d, hm(7), tz);
    if (at.ok) await session(db, u, { date: d, startedAt: at.at.toISOString() });
  }
  const afterRecords = (await asApp(() => A.setCoachNotify({ habit: 'confirm', habitKey: offer?.key }), tz)) as { ok: boolean; code?: string };
  check(!afterRecords.ok && afterRecords.code === 'habit-stale', `17 새 기록으로 제안이 바뀌면 보인 열쇠는 stale — ${R(afterRecords)}`);
  /* 새로 본 제안으로 확인 → 직접 정한 화요일 18:00 은 그대로, 습관은 따로 */
  const fresh = await asApp(() => A.loadCoachNotify(), tz);
  const offer2 = fresh.ok ? fresh.view.habit : null;
  const ok = await asApp(() => A.setCoachNotify({ habit: 'confirm', habitKey: offer2?.key }), tz);
  const saved = NP.readNotifyPrefs((await db.coachProfile.findUnique({ where: { userId: u }, select: { notify: true } }))?.notify);
  check(ok.ok && saved.start[2] === hm(18) && saved.start[1] === null && saved.habit.confirmed?.start[1] === hm(7), `17 확인: 직접 정한 시각은 그대로 · 습관은 따로 — ${R(saved.start)} ${R(saved.habit.confirmed)}`);
  check(ok.ok && ok.view.start[1] === hm(7) && ok.view.start[2] === hm(18) && ok.view.habit === null, `17 화면: 시작 시각은 직접 → 습관 순으로 보인다 · 받은 제안은 다시 안 내민다 — ${ok.ok ? R(ok.view.start) : ''}`);
  /* 옛 앱(열쇠 없음) — 확인해도 직접 정한 시각을 덮지 않는다 */
  const old = await seed({ coach: 'kang', tz, start: { 2: hm(18) } });
  for (const back of [7, 14])
    for (const off of [0, 1]) {
      const d = shiftDateKey(thisMon, -back + off);
      const at = T.zonedToUtc(d, hm(7), tz);
      if (at.ok) await session(db, old, { date: d, startedAt: at.at.toISOString() });
    }
  await actAs(old);
  const legacy = await asApp(() => A.setCoachNotify({ habit: 'confirm' }), tz);
  const ls = NP.readNotifyPrefs((await db.coachProfile.findUnique({ where: { userId: old }, select: { notify: true } }))?.notify);
  check(legacy.ok && ls.start[2] === hm(18) && ls.start[1] === null, `17 옛 앱(열쇠 없음): 직접 정한 화요일 18:00 을 덮지 않는다 — ${R(ls.start)}`);
}

/* ═════════════ 10 · 김강단 '이미 했음 · 오늘 건너뛰기' — 알림의 계정 · 그 현지 날짜 ═════════════ */
{
  const tz = SEOUL;
  const now = new Date();
  const today = T.localPartsOf(now, tz).date;
  const yesterday = shiftDateKey(today, -1);
  const k = await seed({ coach: 'kang', tz, start: { 0: hm(19), 1: hm(19), 2: hm(19), 3: hm(19), 4: hm(19), 5: hm(19), 6: hm(19) } });
  const mk = (date: string) =>
    db.coachNudge.create({
      data: { userId: k, eventKey: `kang-start:${date}`, kind: 'kang-start', coach: 'kang', localDate: dbDate(date), timeZone: tz, dueAt: new Date(now.getTime() + 3_600_000), expiresAt: new Date(now.getTime() + 7_200_000), status: 'pending' },
    });
  const todayRow = await mk(today);
  const oldRow = await mk(yesterday);
  await actAs(k);
  const reply = A.replyCoachNudge as (arg: unknown) => Promise<{ ok: boolean; code?: string; error?: string; date?: string }>;
  /* 옛 탭(어제 알림) — 아무것도 바꾸지 않는다 */
  const old = await asApp(() => reply({ kind: 'skip', nudge: oldRow.id }), tz);
  check(!old.ok && old.code === 'expired' && !!old.error, `10 어제 알림의 탭은 expired(아무것도 안 바뀜) — ${R(old)}`);
  check(!(await rowOf(k, `reply:${today}`)) && !(await rowOf(k, `reply:${yesterday}`)) && (await rowOf(k, `kang-start:${today}`))?.status === 'pending', '10 옛 탭: 오늘 답 · 오늘 알림 그대로');
  /* 다른 계정의 알림 — not-found, 아무것도 안 바뀜 */
  const other = await seed({ coach: 'kang', tz });
  await actAs(other);
  const foreign = await asApp(() => reply({ kind: 'done', nudge: todayRow.id }), tz);
  check(!foreign.ok && foreign.code === 'not-found' && !(await rowOf(other, `reply:${today}`)) && !(await rowOf(k, `reply:${today}`)), `10 다른 계정의 알림 번호는 not-found — ${R(foreign)}`);
  /* 그 계정 · 오늘 알림 — 답을 남기고 오늘 시작 알림을 막는다. 운동을 지어내지 않는다 */
  await actAs(k);
  const done = await asApp(() => reply({ kind: 'done', nudge: todayRow.id }), tz);
  check(done.ok && done.date === today && (await rowOf(k, `reply:${today}`))?.reason === 'done' && (await rowOf(k, `kang-start:${today}`))?.reason === 'replied', `10 오늘 알림의 '이미 했음' — 그날 답 · 시작 알림 막음 — ${R(done)}`);
  check((await db.trainingSession.count({ where: { userId: k } })) === 0, "10 '이미 했음'은 운동을 지어내지 않는다");
  /* 날짜만 실은 탭 — 오늘이 아니면 expired */
  const byDate = await asApp(() => reply({ kind: 'skip', date: yesterday }), tz);
  check(!byDate.ok && byDate.code === 'expired', `10 날짜만 실은 옛 탭도 expired — ${R(byDate)}`);
  /* 옛 앱(문자열) 그대로 */
  const legacy = await asApp(() => reply('skip'), tz);
  check(legacy.ok && (await rowOf(k, `reply:${today}`))?.reason === 'skip', '10 옛 앱(문자열)은 오늘 답으로 그대로');
  /* 보내는 김강단 시작 알림은 그 줄 번호 · 날짜를 data 에 싣는다(주소는 옛 앱이 여는 '/training' 그대로) */
  const s = await kangReady();
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  const m = pushesTo(s)[0] as PushMessage & { data: { nudge?: string; date?: string } };
  const row = await rowOf(s, KEY);
  check(m?.data.link === '/training' && m.data.nudge === row?.id && m.data.date === WED, `10 푸시 data: 줄 번호 · 그 현지 날짜(주소는 '/training') — ${R(m?.data)}`);
}

// Legacy check-ins still post inside the Coach transaction. Take the center lock first.
{
  const { nudgeAfterCheckin } = await import('@/lib/coach/nudge-send');
  const k = await seed({ on: false, tz: null });
  const hook: Hook = { model: 'notification', op: 'create', before: true, run: async () => { probe.push('insert'); } };
  probe.length = 0;
  await db.$executeRawUnsafe("SET TIME ZONE 'Asia/Seoul'");
  const before = Date.now();
  try {
    await nudgeAfterCheckin(k, ['어깨'], { db: hooked(db, [hook]), push, now: new Date('2026-12-16T09:30:00Z') });
  } finally {
    await db.$executeRawUnsafe("SET TIME ZONE 'UTC'");
  }
  const notes = await notesOf(k);
  check(probe.join(',').endsWith('lock,coach,clock,insert') && notes.length === 1 &&
    +notes[0].createdAt >= before && +notes[0].createdAt <= Date.now(),
    '기존 체크인도 알림함, 코치 순으로 잠근 뒤 UTC 시각으로 저장한다 ' + probe.join(','));
}

// Two dispatchers race on a single due nudge. The winning insert shares the inbox lock and UTC clock.
{
  const k = await kangReady();
  const nudge = (await rowOf(k, KEY))!;
  const hook: Hook = { model: 'notification', op: 'create', before: true, run: async () => { probe.push('insert'); } };
  const runtime = {db: hooked(db, [hook]), now: new Date('2026-12-17T00:21:00Z'), push, shadow: false};
  probe.length = 0;
  await db.$executeRawUnsafe("SET TIME ZONE 'Asia/Seoul'");
  const before = Date.now();
  await Promise.all([SD.dispatchRow(runtime,nudge), SD.dispatchRow(runtime,nudge)]);
  await db.$executeRawUnsafe("SET TIME ZONE 'UTC'");
  const notes = await notesOf(k);
  check(notes.length === 1 && pushesTo(k).length === 1 && notes[0].id === nudge.id, '동시 코치 알림 하나만 저장하고 전송한다');
  check(probe.join(',') === 'lock,coach,clock,insert' && +notes[0]?.createdAt >= before && +notes[0]?.createdAt <= Date.now(), '센터와 코치를 차례로 잠근 뒤 UTC 시각으로 코치 알림 저장 ' + probe.join(','));
}

// The first pause can arrive after the preflight SELECT but before the inbox transaction.
{
  const k = await kangReady();
  let paused = false;
  const racing = new Proxy(db as object, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (key === '$queryRaw') return async (q: TemplateStringsArray, ...args: unknown[]) => {
        const before = await value.call(target, q, ...args);
        if (!paused && Array.isArray(q) && q.join('?').includes('SELECT p."notify"')) {
          paused = true;
          await setPrefs(db, k, { controls: { 'kang-start': { revision: 'first', resumeOn: '2026-12-17' } } });
        }
        return before;
      };
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as Db;
  const result = await SD.dispatchRow({ ...rt('2026-12-17T00:21:00Z'), db: racing }, (await rowOf(k, KEY))!);
  check(paused && result.result === 'blocked' && !(await notesOf(k)).length && !pushesTo(k).length,
    '저장 직전 처음 쉬기를 선택해도 알림함과 푸시 모두 건너뛴다');
}

// Change the permission, token owner, or read status in the gap before provider dispatch.
for (const action of ['mute', 'read', 'transfer']) {
  const k = await kangReady();
  const hook: Hook = { model: 'notification', op: 'create', run: async (c) => {
    if (action === 'mute') await c.notificationPreference.create({data: {userId: k, value: {modes: {coach: 'off'}}}});
    if (action === 'read') await c.notification.updateMany({where: {userId: k}, data: {readAt: new Date()}});
    if (action === 'transfer') await c.pushDevice.deleteMany({where: {userId: k}});
  } };
  await SD.dispatchRow({db: hooked(db, [hook]), now: new Date('2026-12-17T00:21:00Z'), push, shadow: false}, (await rowOf(k, KEY))!);
  check(hook.fired === 1 && pushesTo(k).length === 0 && (await notesOf(k)).length === 1, '알림 생성 직후 변경을 감지해 푸시를 취소한다 ' + action);
}

check(netCalls.length === 0, `바깥 요청 0 — ${netCalls.join(', ')}`);
await db.$disconnect();
await server.stop();
await pg.close();
console.log(failures.length ? `coach audit notify db: ${passed}개 통과, ${failures.length}개 실패` : `coach audit notify db: ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
