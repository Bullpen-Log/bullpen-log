/**
 * 코치가 먼저 보내는 알림 — 격리 DB 시험(2026-12-11, docs/work-orders/coach-final-dec11.md 5 · 6 · 7절).
 * PGlite(메모리) + PGLiteSocketServer(127.0.0.1:0) + PrismaPg(max 1). 운영 DB · Supabase · Vercel · 푸시 제공자 · AI 에 닿지 않는다:
 * DB 주소가 127.0.0.1 이 아니면 시작하지 않고, fetch 는 막고 세며(끝에 0 이어야 함), 푸시는 가짜 보내는 길, 생성 AI 모듈을 가져오면 시험 로더가 던진다.
 * 다루는 것:
 *  ① 마이그레이션 — 기준(7d4bc246) 스키마 + 이 마이그레이션 = 지금 스키마, RLS · 익명 역할 거절(42501), 중간 실패면 아무것도 안 바뀜,
 *    되돌리기 SQL 이 기준을 그대로 되살림, 회원 지우기가 장부 줄까지 지움
 *  ② 장부 — 같은 열쇠 한 줄(동시 실행 포함), 한 번만 집기, 보낸 뒤(보냄 · 모름은 다시 안 보냄 · 확실히 안 감만 유효 기간 안에서 두 번),
 *    멈춤 정리 · 만료, '이미 했음 · 오늘 건너뛰기', 운영 지표(자동 모델 호출 0)
 *  ③ 정하기 — 네 코치의 사실(정규 운동만 · 회복 · 조직 · 중단 · 뒤늦게 적은 기록 제외 · 실제 완료 시각 · 건강 동의 문), 다시 정하기, 저장 뒤 훅
 *  ④ 보내기 — 알림함 한 줄 + 푸시 한 번(만료 expiration), 늦은 사건 · 코치 바뀜 · 쉬기 · 끔 · 기기 없음 · 같은 날 일반 알림 · 상한 · 그림자,
 *    잠금 화면 글(언어 · 요약 숫자 · 거친 문구 효력)
 *  ⑤ 기존 먼저 말 걸기 · 주간 리뷰를 장부로 — 같은 사건 한 번 · 동시 실행 · 잠금 안 동의 · 통증 안전 길 · 하루 상한 · 옛 알림 전환 보호
 *  ⑥ 설정 동작(app/actions/coach-notify.ts) ⑦ 크론(401 · 켠 계정만 · 차례)
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-notify-db-selftest.mts
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/* Next 서버가 켜질 때처럼 요청 저장소를 쓸 수 있게(앱 머리글 x-bp-tz · x-bp-lang 을 흉내 낸다) — next 모듈을 불러오기 전에 */
(globalThis as Record<string, unknown>).AsyncLocalStorage = AsyncLocalStorage;
const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
for (const k of Object.keys(process.env)) if (/SUPABASE|ANTHROPIC|CRON_SECRET|COACH_NUDGE_SHADOW|EXPO/.test(k)) delete process.env[k];

/* 바깥으로 나가는 요청은 막고 센다 — 끝에 0 이어야 한다(푸시 · AI · 저장소 모두) */
const netCalls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  netCalls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  throw new TypeError('network disabled in this test');
}) as typeof fetch;

const failures: string[] = [];
let passed = 0;
const check = (ok: unknown, what: string) => {
  if (ok) passed += 1;
  else {
    failures.push(what);
    console.log(`  ✗ ${what}`);
  }
};

/* ─────────── 스키마 SQL ─────────── */
const prismaEnv = { ...process.env, DATABASE_URL: FAKE_DB, DIRECT_URL: FAKE_DB };
const diffSql = (schemaPath: string) =>
  execSync(`npx prisma migrate diff --from-empty --to-schema ${schemaPath} --script`, { encoding: 'utf8', env: prismaEnv, stdio: ['ignore', 'pipe', 'ignore'] });
const work = mkdtempSync(join(tmpdir(), 'coach-notify-db-'));
const baseSchemaPath = join(work, 'base.prisma');
writeFileSync(baseSchemaPath, execSync('git show 7d4bc246:prisma/schema.prisma', { encoding: 'utf8' }));
const BASE_SQL = diffSql(baseSchemaPath);
const CURRENT_SQL = diffSql('prisma/schema.prisma');
const MIGRATION_SQL = readFileSync('prisma/migrations/20261211120000_coach_proactive_nudges/migration.sql', 'utf8');
const ROLLBACK_SQL = readFileSync('prisma/rollbacks/20261211120000_coach_proactive_nudges.sql', 'utf8');
const LATER_MIGRATIONS = readdirSync('prisma/migrations')
  .filter((d) => /^\d{14}_/.test(d) && d > '20261211120000_coach_proactive_nudges')
  .sort();

/* ─────────── ① 마이그레이션 증거(따로 띄운 PGlite) ─────────── */
type Snap = { columns: string; indexes: string; constraints: string; rls: string };
async function snapshot(pg: PGlite): Promise<Snap> {
  const j = async (sql: string) => JSON.stringify((await pg.query(sql)).rows);
  return {
    columns: await j(
      `SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, column_name`
    ),
    indexes: await j(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname`),
    constraints: await j(
      `SELECT conname, contype, conrelid::regclass::text AS tbl, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY conname`
    ),
    rls: await j(`SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY relname`),
  };
}
{
  const base = await PGlite.create();
  await base.exec(BASE_SQL);
  const s0 = await snapshot(base);
  check(!s0.columns.includes('"CoachNudge"') && !s0.columns.includes('"notify"'), '마이그레이션: 기준 스키마에는 장부 표 · notify 칸이 없다');

  /* 지금 스키마로 처음부터 만든 DB 와 견준다(칸 · 색인 · 제약). Supabase 처럼 새 표에 익명 · 로그인 역할 권한이 붙는 기본 권한을 먼저 깐다 */
  const migrated = await PGlite.create();
  await migrated.exec(BASE_SQL);
  await migrated.exec(
    `CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; GRANT USAGE ON SCHEMA public TO anon, authenticated;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;`
  );
  await migrated.exec(MIGRATION_SQL);
  /* 이 마이그레이션 뒤에 온 것(2026-12-11 감사 고침 등)도 차례로 — 운영에 걸리는 차례 그대로 지금 스키마와 견준다 */
  for (const dir of LATER_MIGRATIONS) await migrated.exec(readFileSync(join('prisma/migrations', dir, 'migration.sql'), 'utf8'));
  const s1 = await snapshot(migrated);
  const fresh = await PGlite.create();
  await fresh.exec(CURRENT_SQL);
  // relationMode=prisma does not emit the DB-only constraints in the approved
  // memory migration. Check their exact definitions alongside Prisma's output.
  await fresh.exec(`
    ALTER TABLE "CoachMemory"
      ADD CONSTRAINT "CoachMemory_text_len" CHECK (char_length("text") BETWEEN 1 AND 120),
      ADD CONSTRAINT "CoachMemory_said_kind" CHECK ("said" IN ('chat', 'settings')),
      ADD CONSTRAINT "CoachMemory_user_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
    ALTER TABLE "CoachMemoryEvent"
      ADD CONSTRAINT "CoachMemoryEvent_op" CHECK ("op" IN ('on', 'off', 'add', 'edit', 'delete', 'clear')),
      ADD CONSTRAINT "CoachMemoryEvent_user_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
  `);
  const s2 = await snapshot(fresh);
  check(s1.columns === s2.columns, '마이그레이션: 기준 + 이 마이그레이션의 칸 = 지금 스키마의 칸(이름 · 형 · 비움 · 기본값)');
  check(s1.indexes === s2.indexes, '마이그레이션: 색인 = 지금 스키마(사용자 · 사건 열쇠 유일 · 상태+보낼 때 · 사용자+보낸 때)');
  check(s1.constraints === s2.constraints, '마이그레이션: 제약 = 지금 스키마');
  check(/"CoachNudge","relrowsecurity":true/.test(s1.rls), '마이그레이션: 장부 표는 RLS 켬');
  const denied = async (role: string) => {
    try {
      await migrated.exec(`SET ROLE ${role}`);
      await migrated.query(`SELECT count(*) FROM "CoachNudge"`);
      return 'allowed';
    } catch (e) {
      return (e as { code?: string }).code ?? 'error';
    } finally {
      await migrated.exec('RESET ROLE');
    }
  };
  check((await denied('anon')) === '42501', '마이그레이션: 익명 역할은 장부 표를 못 읽는다(42501 — 권한을 거둠)');
  check((await denied('authenticated')) === '42501', '마이그레이션: 로그인 역할도 못 읽는다(42501)');

  /* 중간에 실패하면 아무것도 바뀌지 않는다(한 트랜잭션) */
  const broken = await PGlite.create();
  await broken.exec(BASE_SQL);
  const failingSql = MIGRATION_SQL.replace(/COMMIT;\s*$/, 'SELECT 1 / 0;\nCOMMIT;');
  check(failingSql !== MIGRATION_SQL, '마이그레이션 실패 시험: 끝에 실패할 문장을 끼움');
  let threw = false;
  try {
    await broken.exec(failingSql);
  } catch {
    threw = true;
  }
  await broken.exec('ROLLBACK').catch(() => undefined);
  const left = (await broken.query<{ t: string | null; c: number }>(`SELECT to_regclass('"CoachNudge"')::text AS t, (SELECT count(*)::int FROM information_schema.columns WHERE table_name = 'CoachProfile' AND column_name = 'notify') AS c`)).rows[0];
  check(threw && left.t === null && left.c === 0, `마이그레이션: 중간 실패면 표 · 칸이 하나도 남지 않는다 — ${JSON.stringify(left)}`);
  check(JSON.stringify(await snapshot(broken)) === JSON.stringify(s0), '마이그레이션: 실패한 뒤의 DB = 기준 그대로');

  /* 되돌리기 — 기준을 그대로 되살린다(RLS 포함) */
  /* 이 마이그레이션만 건 DB 에서(뒤에 온 마이그레이션은 제 되돌리기가 따로다) */
  const rolled = await PGlite.create();
  await rolled.exec(BASE_SQL);
  await rolled.exec(
    `CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; GRANT USAGE ON SCHEMA public TO anon, authenticated;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;`
  );
  await rolled.exec(MIGRATION_SQL);
  await rolled.exec(ROLLBACK_SQL);
  const s3 = await snapshot(rolled);
  check(s3.columns === s0.columns && s3.indexes === s0.indexes && s3.constraints === s0.constraints && s3.rls === s0.rls, '되돌리기 SQL: 기준 스키마와 같다(칸 · 색인 · 제약 · RLS)');
  await Promise.all([base.close(), migrated.close(), fresh.close(), broken.close()]);
}

/* ─────────── 시험 DB(지금 스키마) + 시험 로더 ─────────── */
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
const NS = await import('@/lib/coach/nudge-send');
const NO = await import('@/lib/coach/notices');
const A = await import('@/app/actions/coach-notify');
const DEL = await import('@/lib/delete-user');
const S = await import('@/lib/coach/style');
const NP = await import('@/lib/coach/notify-prefs');
const C = await import('@/lib/coach/proactive-copy');
const T = await import('@/lib/coach/proactive-time');
const { COACH_AI_CONSENT } = await import('@/lib/coach/ai-consent');
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const { dbDate } = await import('@/lib/nutrition/days');
const { shiftDateKey } = await import('@/lib/pitch-stats');
const { workUnitAsyncStorage } = await import('next/dist/server/app-render/work-unit-async-storage.external');
check(true, '생성 AI 모듈을 가져오지 않고 알림 길 전체를 불러옴(가져오면 시험 로더가 던진다)');

type CoachId = import('@/lib/coach/style').CoachId;
type Prefs = import('@/lib/coach/notify-prefs').NotifyPrefs;
type PushMessage = import('@/lib/coach/proactive-send').PushMessage;
type PushSender = import('@/lib/coach/proactive-send').PushSender;

/* ─────────── 가짜 푸시 ─────────── */
const pushes: PushMessage[][] = [];
let pushMode: 'ok' | 'fail-certain' | 'fail-unknown' | 'throw' | 'dead' = 'ok';
const push: PushSender = async (messages) => {
  pushes.push(messages);
  if (pushMode === 'throw') throw new Error('sender crashed');
  if (pushMode === 'fail-certain') return { ok: false, certain: true, why: 'http-400' };
  if (pushMode === 'fail-unknown') return { ok: false, certain: false, why: 'http-503' };
  if (pushMode === 'dead') return { ok: true, tickets: messages.map(() => ({ status: 'error' as const, error: 'DeviceNotRegistered' })) };
  return { ok: true, tickets: messages.map(() => ({ status: 'ok' as const })) };
};
const pushesTo = (userId: string) => pushes.flat().filter((m) => m.to === `ExponentPushToken[${userId}]`);
const rt = (now: string, shadow = false) => ({ db, now: new Date(now), push, shadow });

/* ─────────── 지어낸 계정 ─────────── */
const NY = 'America/New_York';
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
  ai?: boolean;
  health?: boolean;
  tough?: boolean;
  roughAck?: boolean;
  preview?: 'private' | 'summary';
  mode?: 'normal' | 'brief';
  weekly?: { day: number; minute: number };
  quiet?: { start: number; end: number };
  pausedUntil?: string | null;
  status?: string;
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
    mode: o.mode ?? 'normal',
    weekly: o.weekly ?? p.weekly,
    quiet: o.quiet ?? p.quiet,
    pausedUntil: o.pausedUntil ?? null,
    roughPush: o.roughAck ? { v: NP.ROUGH_PUSH_V, at: '2026-12-01T00:00:00.000Z' } : null,
  };
};
async function seed(o: Seed = {}): Promise<string> {
  seq += 1;
  const id = `nt-${seq}`;
  await db.user.create({ data: { id, email: `${id}@test.invalid`, password: 'x', nickname: '시험선수', birthDate: new Date('2000-03-01T00:00:00Z') } });
  if (o.paid !== false) await db.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(Date.now() - 86_400_000 * 400) } });
  if (o.ai) await db.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: COACH_AI_CONSENT.version, source: 'test' } });
  if (o.health) await db.analysisConsent.create({ data: { userId: id, purpose: 'health', version: HEALTH_CONSENT.version, source: 'test' } });
  let style = S.applyStylePatch(S.DEFAULT_STYLE, { coach: o.coach ?? 'ai' });
  if (o.tough) style = S.applyStylePatch(style, { kangTough: true, toughAck: S.TOUGH_WARNING_V }, '2026-12-01T00:00:00.000Z');
  await db.coachProfile.create({
    data: { userId: id, status: o.status ?? 'active', nudges: o.nudges ?? true, answers: {}, style: S.styleJson(style), notify: NP.notifyJson(prefsOf(o)) },
  });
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
async function session(userId: string, o: { date: string; startedAt: string; endedAt?: string | null; status?: string; themeKey?: string }) {
  const s = await db.trainingSession.create({
    data: {
      userId,
      date: dbDate(o.date),
      themeKey: o.themeKey ?? 'strength',
      plan: {},
      status: o.status ?? 'FINISHED',
      startedAt: new Date(o.startedAt),
      endedAt: o.endedAt === undefined ? new Date(new Date(o.startedAt).getTime() + 3_600_000) : o.endedAt === null ? null : new Date(o.endedAt),
      warmupDoneIds: [],
    },
  });
  return s.id;
}
const rowsOf = (userId: string) => db.coachNudge.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
const rowOf = (userId: string, eventKey: string) => db.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey } } });
const notesOf = (userId: string) => db.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
const setPrefs = async (userId: string, patch: Partial<Prefs>) => {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
  await db.coachProfile.update({ where: { userId }, data: { notify: NP.notifyJson({ ...NP.readNotifyPrefs(p?.notify), ...patch }) } });
};
const setCoach = async (userId: string, coach: CoachId) => {
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { style: true } });
  await db.coachProfile.update({ where: { userId }, data: { style: S.styleJson(S.applyStylePatch(S.readCoachStyle(p?.style), { coach })) } });
};
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const resultOf = (r: Awaited<ReturnType<typeof PL.planUser>>, kind: string) => r.find((x) => x.kind === kind)?.result;

/* ─────────── ② · ③ · ④ 김강단 시작 알림 ─────────── */
{
  const k = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(k, MON, [0, 2, 4]);
  const plan = await PL.planUser(db, k, new Date('2026-12-16T13:00:00Z'));
  check(resultOf(plan, 'kang-start') === 'inserted', `김강단 정하기: 운동하기로 한 날 아침 → 장부에 한 줄 — ${JSON.stringify(plan)}`);
  const row = await rowOf(k, 'kang-start:2026-12-16');
  check(
    row?.status === 'pending' && iso(row.dueAt) === '2026-12-17T00:20:00.000Z' && iso(row.expiresAt) === '2026-12-17T02:20:00.000Z' && row.coach === 'kang' && row.timeZone === NY,
    `김강단 장부 줄: 19:00(뉴욕) + 20분 · 버릴 때 · 코치 · 시간대 — ${JSON.stringify(row)}`
  );
  check(!JSON.stringify(row).includes('김강단') && !JSON.stringify(row).includes('운동을 시작'), '장부 줄에는 표시 이름 · 본문이 없다(열쇠는 안정된 값)');
  const again = await Promise.all([PL.planUser(db, k, new Date('2026-12-16T13:10:00Z')), PL.planUser(db, k, new Date('2026-12-16T13:10:00Z'))]);
  check(again.every((r) => resultOf(r, 'kang-start') === 'exists') && (await rowsOf(k)).length === 1, '김강단: 다시 · 동시에 정해도 줄은 하나');
  const early = await SD.dispatchDue(rt('2026-12-17T00:10:00Z'));
  check(!early.some((x) => x.id === row!.id), '보내기: 보낼 때 전에는 집지 않는다');
  const sent = await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  check(sent.find((x) => x.id === row!.id)?.result === 'sent', `보내기: 보낼 때가 오면 보낸다 — ${JSON.stringify(sent)}`);
  const notes = await notesOf(k);
  check(
    notes.length === 1 && notes[0].title === '김강단 코치' && notes[0].body === '오늘 운동을 시작할 시간입니다.' && notes[0].link === '/training' && notes[0].kind === 'coach',
    `보내기: 알림함 한 줄 — 지금 코치 이름 · 격식체 기본 글 · 오늘 운동 — ${JSON.stringify(notes.map((n) => [n.title, n.body, n.link]))}`
  );
  const msgs = pushesTo(k);
  check(
    msgs.length === 1 && msgs[0].title === '김강단 코치' && msgs[0].body === '오늘 운동을 시작할 시간입니다.' && msgs[0].data.link === '/training' && msgs[0].expiration === Math.floor(row!.expiresAt.getTime() / 1000),
    `보내기: 푸시 한 번 · 제공자 만료(expiration) = 버릴 때 — ${JSON.stringify(msgs)}`
  );
  const after = await rowOf(k, 'kang-start:2026-12-16');
  check(after?.status === 'sent' && iso(after.sentAt) === '2026-12-17T00:21:00.000Z' && after.attempts === 1, '장부: 보냄 · 보낸 때 · 시도 1');
  const re = await SD.dispatchRow(rt('2026-12-17T00:30:00Z'), after!);
  check(re.result === 'skipped' && (await notesOf(k)).length === 1 && pushesTo(k).length === 1, '보내기: 같은 줄을 다시 보내지 않는다(알림함 · 푸시 그대로)');
  const sameDay = await PL.planUser(db, k, new Date('2026-12-17T01:00:00Z'));
  check(resultOf(sameDay, 'kang-start') === 'exists', '김강단: 같은 날 다시 정해도 이미 보낸 사건은 다시 안 만든다');
}

/* 동시에 두 번 보내기 — 'pending → sending' 은 하나만 이긴다 */
{
  const k = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(k, MON, [2]);
  await PL.planUser(db, k, new Date('2026-12-16T13:00:00Z'));
  const row = (await rowOf(k, 'kang-start:2026-12-16'))!;
  const both = await Promise.all([SD.dispatchRow(rt('2026-12-17T00:21:00Z'), row), SD.dispatchRow(rt('2026-12-17T00:21:00Z'), row)]);
  check(both.filter((x) => x.result === 'sent').length === 1 && (await notesOf(k)).length === 1 && pushesTo(k).length === 1, `동시 보내기: 알림함 한 줄 · 푸시 한 번 — ${JSON.stringify(both)}`);
}

/* 정할 때 막힘 — 시작함 · 답함 · 통증(건강 동의가 있을 때만 읽음) · 계획 없음 */
{
  const started = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(started, MON, [2]);
  await session(started, { date: WED, startedAt: '2026-12-16T12:30:00Z', endedAt: null, status: 'ACTIVE' });
  check(resultOf(await PL.planUser(db, started, new Date('2026-12-16T13:00:00Z')), 'kang-start') === 'started', '김강단: 그날 이미 연 운동이 있으면 정하지 않는다');

  const replied = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(replied, MON, [2]);
  await L.recordReply(db, { userId: replied, coach: 'kang', localDate: WED, timeZone: NY, reason: 'skip', now: new Date('2026-12-16T12:00:00Z') });
  check(resultOf(await PL.planUser(db, replied, new Date('2026-12-16T13:00:00Z')), 'kang-start') === 'replied', "김강단: '오늘 건너뛰기'를 눌렀으면 정하지 않는다");

  const painNoConsent = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(painNoConsent, MON, [2]);
  const painConsent = await seed({ coach: 'kang', start: { 3: hm(19) }, health: true });
  await week(painConsent, MON, [2]);
  for (const id of [painNoConsent, painConsent])
    await db.dailyCheckin.create({ data: { userId: id, date: dbDate(WED), shoulder: '통증', elbow: '정상', condition: 5, sleep: '보통', preferredParts: [] } });
  check(resultOf(await PL.planUser(db, painConsent, new Date('2026-12-16T13:00:00Z')), 'kang-start') === 'rest-signal', '김강단: 건강 동의가 있으면 그날 체크인 통증은 쉬는 신호');
  check(resultOf(await PL.planUser(db, painNoConsent, new Date('2026-12-16T13:00:00Z')), 'kang-start') === 'inserted', '김강단: 건강 동의가 없으면 체크인 건강 칸을 읽지 않는다(그날 일정만 본다)');

  const noPlan = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(noPlan, MON, [0]);
  check(resultOf(await PL.planUser(db, noPlan, new Date('2026-12-16T13:00:00Z')), 'kang-start') === 'not-planned', '김강단: 그날 운동 칸이 없으면 보낼 근거가 없다');
  const noWeek = await seed({ coach: 'kang', start: { 3: hm(19) } });
  check(resultOf(await PL.planUser(db, noWeek, new Date('2026-12-16T13:00:00Z')), 'kang-start') === 'not-planned', '김강단: 일정 자체가 없으면 보내지 않는다');
}

/* 보내기 직전 다시 보기 — 늦게 온 기록 · 코치 바뀜 · 쉬기 · 끔 · 기기 없음 · 권리 · 같은 날 일반 알림 · 상한 */
{
  const blockedAt = async (setup: (id: string) => Promise<void>, o: Seed = {}, at = '2026-12-17T00:21:00Z') => {
    const id = await seed({ coach: 'kang', start: { 3: hm(19) }, ...o });
    await week(id, MON, [2]);
    await PL.planUser(db, id, new Date('2026-12-16T13:00:00Z'));
    const row = (await rowOf(id, 'kang-start:2026-12-16'))!;
    await setup(id);
    const r = await SD.dispatchRow(rt(at), row);
    const after = await rowOf(id, 'kang-start:2026-12-16');
    return { r, after, notes: (await notesOf(id)).length, pushes: pushesTo(id).length };
  };
  const stale = await blockedAt((id) => session(id, { date: WED, startedAt: '2026-12-17T00:05:00Z' }).then(() => undefined));
  check(stale.r.result === 'blocked' && stale.after?.status === 'cancelled' && stale.after.reason === 'stale' && stale.notes === 0 && stale.pushes === 0, `늦게 온 시작 기록 → 취소(stale) · 아무것도 안 보냄 — ${JSON.stringify(stale.after)}`);
  const coach = await blockedAt((id) => setCoach(id, 'park'));
  check(coach.after?.reason === 'coach-changed' && coach.notes === 0, '코치를 바꿨으면 옛 코치의 미발송 후보는 버린다(coach-changed)');
  const paused = await blockedAt((id) => setPrefs(id, { pausedUntil: '2026-12-22' }));
  check(paused.after?.reason === 'paused' && paused.notes === 0, '일주일 쉬기 → paused');
  const off = await blockedAt((id) => setPrefs(id, { on: false }));
  check(off.after?.reason === 'off' && off.notes === 0, '끄기 → off');
  const tz = await blockedAt((id) => setPrefs(id, { tz: 'Asia/Seoul' }));
  check(tz.after?.reason === 'tz-changed' && tz.notes === 0, '계정 시간대를 바꿨으면 그 줄은 버린다(tz-changed)');
  const noPush = await blockedAt(async () => undefined, { pushDevice: false });
  check(noPush.after?.reason === 'no-push' && noPush.notes === 0 && noPush.pushes === 0, '싱커 푸시 기기가 없으면 행동 알림은 알림함에도 쌓지 않는다(no-push)');
  const rights = await blockedAt((id) => db.entitlement.deleteMany({ where: { userId: id } }).then(() => undefined));
  check(rights.after?.reason === 'no-rights' && rights.notes === 0, '구독이 끝났으면 → no-rights');
  const umbrella = await blockedAt((id) => db.coachProfile.update({ where: { userId: id }, data: { nudges: false } }).then(() => undefined));
  check(umbrella.after?.reason === 'no-rights' && umbrella.notes === 0, "기존 '코치가 먼저 말 걸기'를 끄면 모두 멈춘다");
  const general = await blockedAt((id) =>
    db.coachNudge
      .create({ data: { userId: id, eventKey: 'pain:2026-12-16', kind: 'pain', coach: 'kang', localDate: dbDate(WED), timeZone: 'Asia/Seoul', dueAt: new Date('2026-12-16T15:00:00Z'), expiresAt: new Date('2026-12-16T21:00:00Z'), status: 'sent', sentAt: new Date('2026-12-16T15:00:00Z'), attempts: 1 } })
      .then(() => undefined)
  );
  check(general.after?.reason === 'general-push-today', '같은 현지 날짜에 일반 코치 푸시가 이미 갔으면 행동 알림을 더 밀어 넣지 않는다');
  const sentRow = (id: string, key: string, at: string) =>
    db.coachNudge.create({ data: { userId: id, eventKey: key, kind: 'weekly', coach: 'kang', localDate: dbDate(at.slice(0, 10)), timeZone: NY, dueAt: new Date(at), expiresAt: new Date(new Date(at).getTime() + 3_600_000), status: 'sent', sentAt: new Date(at), attempts: 1 } });
  const day = await blockedAt((id) => sentRow(id, 'weekly:x1', '2026-12-16T15:00:00Z').then(() => undefined));
  check(day.after?.reason === 'cap', '상한: 현지 날짜 1회(앞서 보낸 개인화 알림이 있음)');
  const weekCap = await blockedAt(async (id) => {
    for (const [k, at] of [['weekly:x2', '2026-12-11T15:00:00Z'], ['weekly:x3', '2026-12-13T15:00:00Z'], ['weekly:x4', '2026-12-15T15:00:00Z']]) await sentRow(id, k, at);
  });
  check(weekCap.after?.reason === 'cap', '상한: 최근 7일 3회');
  const brief = await blockedAt((id) => sentRow(id, 'weekly:x5', '2026-12-12T15:00:00Z').then(() => undefined), { mode: 'brief' });
  check(brief.after?.reason === 'cap', "상한: '간단히'는 최근 7일 1회");
  const unknownCounts = await blockedAt((id) => sentRow(id, 'weekly:x6', '2026-12-16T14:00:00Z').then((r) => db.coachNudge.update({ where: { id: r.id }, data: { status: 'unknown' } })).then(() => undefined));
  check(unknownCounts.after?.reason === 'cap', "상한: 받았는지 모르는 것('unknown')도 보낸 것으로 센다");
  const quiet = await blockedAt(async () => undefined, {}, '2026-12-17T02:35:00Z');
  check(quiet.after?.status === 'expired' || quiet.after?.reason === 'quiet', `조용한 시간 · 버릴 때 지남이면 보내지 않는다 — ${quiet.after?.status}:${quiet.after?.reason}`);
}

/* 푸시 결과 — 확실히 안 감만 유효 기간 안에서 두 번, 모름은 다시 안 보냄, 더는 안 받는 기기는 지움 */
{
  const prep = async () => {
    const id = await seed({ coach: 'kang', start: { 3: hm(19) } });
    await week(id, MON, [2]);
    await PL.planUser(db, id, new Date('2026-12-16T13:00:00Z'));
    return id;
  };
  const a = await prep();
  pushMode = 'fail-certain';
  const r1 = await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  const a1 = await rowOf(a, 'kang-start:2026-12-16');
  check(r1.find((x) => x.id === a1!.id)?.result === 'retry' && a1?.status === 'pending' && a1.sentAt === null && a1.attempts === 1 && a1.reason === 'retry', '확실히 안 감(4xx): 유효 기간 안이면 pending 으로 돌려 한 번 더');
  pushMode = 'ok';
  const r2 = await SD.dispatchDue(rt('2026-12-17T00:31:00Z'));
  const a2 = await rowOf(a, 'kang-start:2026-12-16');
  check(r2.find((x) => x.id === a2!.id)?.result === 'sent' && a2?.attempts === 2 && (await notesOf(a)).length === 1 && pushesTo(a).length === 2, '다시 해 볼 때 알림함 줄은 다시 만들지 않는다(알림함 1 · 푸시 시도 2)');

  const b = await prep();
  pushMode = 'fail-certain';
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  await SD.dispatchDue(rt('2026-12-17T00:31:00Z'));
  pushMode = 'ok';
  const b2 = await rowOf(b, 'kang-start:2026-12-16');
  check(b2?.status === 'failed' && b2.attempts === 2 && b2.reason === 'http-400', '확실히 안 감이 두 번이면 failed(더 안 함)');
  await SD.dispatchDue(rt('2026-12-17T00:41:00Z'));
  check(pushesTo(b).length === 2, 'failed 줄은 다시 보내지 않는다');

  const c = await prep();
  pushMode = 'fail-unknown';
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  pushMode = 'ok';
  const c1 = await rowOf(c, 'kang-start:2026-12-16');
  await SD.dispatchDue(rt('2026-12-17T00:31:00Z'));
  check(c1?.status === 'unknown' && c1.reason === 'http-503' && pushesTo(c).length === 1, '받았는지 모름(5xx): unknown · 다시 밀어 넣지 않는다');

  const d = await prep();
  pushMode = 'throw';
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  pushMode = 'ok';
  check((await rowOf(d, 'kang-start:2026-12-16'))?.status === 'unknown', '보내는 길이 던지면 unknown(보냈는지 모름)');

  const e = await prep();
  pushMode = 'dead';
  await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
  pushMode = 'ok';
  check((await db.pushDevice.count({ where: { userId: e } })) === 0, '더는 안 받는 기기(DeviceNotRegistered)는 지운다');
  await SD.dispatchDue(rt('2026-12-17T00:31:00Z'));
  /* 2026-12-11 감사 23: DeviceNotRegistered 는 다시 해 볼 거절이 아니다 — 그 토큰을 지우고 그 줄은 failed 로 끝(다시 부르지 않는다) */
  const e1 = await rowOf(e, 'kang-start:2026-12-16');
  check(e1?.status === 'failed' && e1.reason === 'ticket-DeviceNotRegistered' && e1.attempts === 1 && pushesTo(e).length === 1, `기기가 더는 안 받으면 다시 해 보지 않고 끝(failed · 제공자 한 번) — ${e1?.status}:${e1?.reason}`);

  /*
   * 토큰 주인 바뀜(2026-12-11 독립 검토) — 보내기가 기기를 읽은 뒤(잠금 · 집기 전에) 같은 토큰이 다른 계정으로 넘어가면(app/actions/push.ts registerPushDevice 의 upsert)
   * 옛 계정의 알림이 새 주인 폰으로 가면 안 된다. Expo 를 부르기 직전 경계에서 주인을 다시 읽는다.
   */
  const moved = await prep();
  const heir = await seed({ coach: 'ai', pushDevice: false });
  const token = `ExponentPushToken[${moved}]`;
  let transferred = false;
  const racy = new Proxy(db, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop !== 'pushDevice') return v;
      return new Proxy(v as object, {
        get(t2, p2, r2) {
          const f = Reflect.get(t2, p2, r2);
          if (p2 !== 'findMany' || typeof f !== 'function') return f;
          return async (...args: unknown[]) => {
            const out = await (f as (...a: unknown[]) => Promise<unknown>).apply(t2, args);
            /* 보내기가 기기 목록을 처음 읽은 바로 뒤 — 다른 계정이 같은 기기로 로그인해 토큰을 가져간다 */
            if (!transferred) {
              transferred = true;
              await db.pushDevice.update({ where: { token }, data: { userId: heir } });
            }
            return out;
          };
        },
      });
    },
  }) as typeof db;
  const sentBefore = pushes.flat().length;
  const tr = await SD.dispatchDue({ db: racy, now: new Date('2026-12-17T00:21:00Z'), push, shadow: false });
  const movedRow = await rowOf(moved, 'kang-start:2026-12-16');
  check(transferred, '토큰 주인 바뀜: 시험 전제 — 보내기가 기기를 읽은 뒤 토큰이 넘어감');
  check(pushes.flat().slice(sentBefore).every((m) => m.to !== token), `토큰 주인 바뀜: 넘어간 토큰으로는 옛 계정 알림을 보내지 않는다 — ${JSON.stringify(tr)}`);
  check(movedRow?.status !== 'sending' && movedRow?.status !== 'pending', `토큰 주인 바뀜: 그 줄은 끝난 상태(${movedRow?.status}:${movedRow?.reason})`);
  check((await db.pushDevice.count({ where: { token, userId: heir } })) === 1, '토큰 주인 바뀜: 새 주인의 기기 줄은 그대로');

  /* 더는 안 받는 토큰 지우기도 보낸 계정 · 앱의 줄만 — 그새 다른 계정으로 넘어간 같은 토큰은 지우지 않는다 */
  const owner = await seed({ coach: 'ai' });
  const other = await seed({ coach: 'ai', pushDevice: false });
  const tok = `ExponentPushToken[${owner}]`;
  const msgBefore = pushes.flat().length;
  pushMode = 'dead';
  await db.pushDevice.update({ where: { token: tok }, data: { userId: other } });
  const r0 = await SD.pushOnce(db, push, { userId: owner, devices: [{ token: tok, app: 'sinker' }] }, { title: 't', body: 'b', link: '/coach' });
  pushMode = 'ok';
  check(r0.outcome === 'inbox-only' && pushes.flat().length === msgBefore, `지우기 범위: 이미 넘어간 토큰은 보내지도 않는다(${r0.outcome})`);
  check((await db.pushDevice.count({ where: { token: tok, userId: other } })) === 1, '지우기 범위: 다른 계정의 줄은 지우지 않는다');
  await db.pushDevice.update({ where: { token: tok }, data: { userId: owner } });
  pushMode = 'dead';
  const r1d = await SD.pushOnce(db, push, { userId: owner, devices: [{ token: tok, app: 'sinker' }] }, { title: 't', body: 'b', link: '/coach' });
  pushMode = 'ok';
  check(r1d.outcome === 'failed' && (await db.pushDevice.count({ where: { token: tok } })) === 0, '지우기 범위: 아직 그 계정 것이면 더는 안 받는 토큰을 지운다');

  /* 10분 넘게 'sending' 에 멈춘 줄 → unknown, 버릴 때가 지난 pending → expired */
  const f = await prep();
  const fr = (await rowOf(f, 'kang-start:2026-12-16'))!;
  await db.coachNudge.update({ where: { id: fr.id }, data: { status: 'sending', sentAt: new Date('2026-12-17T00:20:00Z') } });
  check((await L.sweepStuck(db, new Date('2026-12-17T00:29:00Z'))) === 0 || (await rowOf(f, 'kang-start:2026-12-16'))?.status === 'sending', '멈춤 정리: 10분 전까지는 그대로');
  await L.sweepStuck(db, new Date('2026-12-17T00:31:00Z'));
  check((await rowOf(f, 'kang-start:2026-12-16'))?.status === 'unknown' && (await rowOf(f, 'kang-start:2026-12-16'))?.reason === 'stuck', '멈춤 정리: 10분 넘게 sending 이면 unknown(stuck)');
  const g = await prep();
  await L.expirePending(db, new Date('2026-12-17T02:20:00Z'));
  check((await rowOf(g, 'kang-start:2026-12-16'))?.status === 'expired', '만료: 버릴 때가 지난 pending 은 expired');
}

/* 저장 뒤 훅 — 운동 마침 · 쉬는 신호 · 답 */
{
  const k = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(k, MON, [2]);
  await PL.planUser(db, k, new Date('2026-12-16T13:00:00Z'));
  const sid = await session(k, { date: WED, startedAt: '2026-12-16T22:00:00Z', endedAt: '2026-12-16T23:00:00Z' });
  await PL.afterWorkoutNudges(k, sid, { db, now: new Date('2026-12-16T23:01:00Z') });
  const r = await rowOf(k, 'kang-start:2026-12-16');
  check(r?.status === 'cancelled' && r.reason === 'started', '운동을 마치면 그날 시작 재촉은 거둔다(started)');

  const k2 = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(k2, MON, [2]);
  await PL.planUser(db, k2, new Date('2026-12-16T13:00:00Z'));
  await PL.afterRestSignalNudges(k2, { db, now: new Date('2026-12-16T14:00:00Z') });
  check((await rowOf(k2, 'kang-start:2026-12-16'))?.reason === 'rest-signal', '체크인 쉬는 신호 → 그날 시작 알림 취소(rest-signal)');

  const k3 = await seed({ coach: 'kang', start: { 3: hm(19) } });
  await week(k3, MON, [2]);
  await PL.planUser(db, k3, new Date('2026-12-16T13:00:00Z'));
  await L.recordReply(db, { userId: k3, coach: 'kang', localDate: WED, timeZone: NY, reason: 'done', now: new Date('2026-12-16T15:00:00Z') });
  await L.recordReply(db, { userId: k3, coach: 'kang', localDate: WED, timeZone: NY, reason: 'skip', now: new Date('2026-12-16T15:01:00Z') });
  const reply = await rowOf(k3, 'reply:2026-12-16');
  check((await rowOf(k3, 'kang-start:2026-12-16'))?.reason === 'replied' && reply?.status === 'suppressed' && reply.reason === 'skip', "'이미 했음 · 오늘 건너뛰기': 그날 시작 알림을 막고 답만 바꾼다(줄 하나)");
  check((await db.trainingSession.count({ where: { userId: k3 } })) === 0, "'이미 했음'은 운동 완료를 써 넣지 않는다");
}

/* 최근 두 번 시작 · 응답이 없었으면 김강단 시작 알림은 7일 쉰다 */
{
  const k = await seed({ coach: 'kang', start: { 1: hm(19), 2: hm(19), 3: hm(19) } });
  await week(k, MON, [0, 1, 2]);
  for (const d of ['2026-12-14', '2026-12-15'])
    await db.coachNudge.create({ data: { userId: k, eventKey: `kang-start:${d}`, kind: 'kang-start', coach: 'kang', localDate: dbDate(d), timeZone: NY, dueAt: new Date(`${d}T23:59:00Z`), expiresAt: new Date(`${shiftDateKey(d, 1)}T02:00:00Z`), status: 'sent', sentAt: new Date(`${shiftDateKey(d, 1)}T00:20:00Z`), attempts: 1 } });
  check(resultOf(await PL.planUser(db, k, new Date('2026-12-16T13:00:00Z')), 'kang-start') === 'kang-rest', '김강단: 두 번 연속 시작 · 응답 없음 → 7일 쉼');
  await session(k, { date: '2026-12-15', startedAt: '2026-12-15T23:00:00Z' });
  check(resultOf(await PL.planUser(db, k, new Date('2026-12-16T13:10:00Z')), 'kang-start') === 'inserted', '김강단: 그중 하루라도 시작 기록이 있으면 다시 보낸다');
}

/* ─────────── 박응원 — 정규 운동 표본 · 실제 완료 시각 · 다시 시작 · 이번 주 목표 · 합치기 ─────────── */
{
  const p = await seed({ coach: 'park', locale: 'en' });
  await session(p, { date: '2026-12-03', startedAt: '2026-12-03T23:00:00Z' });
  const sid = await session(p, { date: WED, startedAt: '2026-12-16T22:00:00Z', endedAt: '2026-12-16T23:00:00Z' });
  const plan = await PL.planUser(db, p, new Date('2026-12-16T23:05:00Z'), { sessionIds: [sid] });
  const r = await rowOf(p, `park-return:${sid}`);
  check(resultOf(plan, 'park-return') === 'inserted' && iso(r?.dueAt) === '2026-12-16T23:30:00.000Z', `박응원 다시 시작: 공백 12일 뒤 마친 정규 운동 → 기록의 완료 + 30분 — ${JSON.stringify(plan)}`);
  const sent = await SD.dispatchDue(rt('2026-12-16T23:31:00Z'));
  check(sent.find((x) => x.id === r!.id)?.result === 'sent', '박응원 다시 시작: 보냄');
  const n = (await notesOf(p))[0];
  check(
    n?.title === 'Hope Miller' && n.body === 'Your first workout back is on the record.' && n.link === `/records?date=${WED}&cat=training&id=${encodeURIComponent(`training:${sid}`)}`,
    `박응원(영어): 그 언어의 코치 이름 · 글 · 그 운동 기록으로 — ${JSON.stringify([n?.title, n?.body, n?.link])}`
  );
  const first = await seed({ coach: 'park' });
  const only = await session(first, { date: WED, startedAt: '2026-12-16T22:00:00Z' });
  check(resultOf(await PL.planUser(db, first, new Date('2026-12-16T23:05:00Z'), { sessionIds: [only] }), 'park-return') === 'no-gap', '박응원: 첫 운동은 다시 시작이 아니다');
  /* 축하할 운동은 마친 정규 운동만 — 회복 · 조직 · 중단 · 뒤늦게 적은 기록은 사건이 아니다 */
  for (const [what, o] of [
    ['회복', { themeKey: 'recovery' }],
    ['조직(코치가 적은 판)', { themeKey: 'org' }],
    ['중단(저절로 닫힘)', { status: 'ABANDONED' }],
  ] as const) {
    const u = await seed({ coach: 'park' });
    await session(u, { date: '2026-12-01', startedAt: '2026-12-01T23:00:00Z' });
    const x = await session(u, { date: WED, startedAt: '2026-12-16T22:00:00Z', ...o });
    const r2 = await PL.planUser(db, u, new Date('2026-12-16T23:05:00Z'), { sessionIds: [x] });
    check(resultOf(r2, 'park-return') === undefined && !(await rowOf(u, `park-return:${x}`)), `박응원: ${what} 운동은 다시 시작으로 축하하지 않는다`);
  }
  const back = await seed({ coach: 'park' });
  await session(back, { date: '2026-12-01', startedAt: '2026-12-01T23:00:00Z' });
  const bx = await session(back, { date: '2026-12-13', startedAt: '2026-12-16T22:00:00Z' });
  check(resultOf(await PL.planUser(db, back, new Date('2026-12-16T23:05:00Z'), { sessionIds: [bx] }), 'park-return') === undefined, '박응원: 뒤늦게 적은 기록(판 날짜 12-13 · 연 것 12-16)은 사건이 아니다');
  /* 공백은 넉넉하게 — 그 사이 회복 · 조직 · 중단 · 뒤늦게 적은 · 투구 기록이 있으면 다시 시작이 아니다(잘못 말하지 않게) */
  for (const [what, add] of [
    ['회복 운동', (u: string) => session(u, { date: '2026-12-12', startedAt: '2026-12-12T23:00:00Z', themeKey: 'recovery' })],
    ['조직 판', (u: string) => session(u, { date: '2026-12-12', startedAt: '2026-12-12T23:00:00Z', themeKey: 'org' })],
    ['중단한 판', (u: string) => session(u, { date: '2026-12-12', startedAt: '2026-12-12T23:00:00Z', status: 'ABANDONED' })],
    ['뒤늦게 적은 기록', (u: string) => session(u, { date: '2026-12-12', startedAt: '2026-12-15T23:00:00Z' })],
    ['투구 기록', (u: string) => db.pitchLog.create({ data: { userId: u, date: dbDate('2026-12-12'), sessionType: '불펜', pitchCount: 25, intensity: 6, videoPaths: [] } })],
  ] as const) {
    const u = await seed({ coach: 'park' });
    await session(u, { date: '2026-12-01', startedAt: '2026-12-01T23:00:00Z' });
    await add(u);
    const x = await session(u, { date: WED, startedAt: '2026-12-16T22:00:00Z' });
    check(resultOf(await PL.planUser(db, u, new Date('2026-12-16T23:05:00Z'), { sessionIds: [x] }), 'park-return') === 'no-gap', `박응원: 그 사이 ${what}이 있으면 공백이 아니다(no-gap)`);
  }
  const near = await seed({ coach: 'park' });
  await session(near, { date: '2026-12-10', startedAt: '2026-12-10T23:00:00Z' });
  const nid = await session(near, { date: WED, startedAt: '2026-12-16T22:00:00Z' });
  check(resultOf(await PL.planUser(db, near, new Date('2026-12-16T23:05:00Z'), { sessionIds: [nid] }), 'park-return') === 'no-gap', '박응원: 공백 5일은 다시 시작이 아니다');

  /* 이번 주 목표 — 코치 칸의 운동 날 수만큼 서로 다른 날에 마침 → 채운 운동의 완료 + 30분 */
  const w = await seed({ coach: 'park' });
  await week(w, MON, [0, 2]);
  await session(w, { date: '2026-12-12', startedAt: '2026-12-12T15:00:00Z' });
  await session(w, { date: MON, startedAt: '2026-12-14T22:00:00Z', endedAt: '2026-12-14T23:00:00Z' });
  const half = await PL.planUser(db, w, new Date('2026-12-15T12:00:00Z'));
  check(resultOf(half, 'park-week') === 'not-achieved', '박응원: 계획 2일 중 1일이면 아직');
  const wid = await session(w, { date: WED, startedAt: '2026-12-16T21:00:00Z', endedAt: '2026-12-16T22:10:00Z' });
  await PL.afterWorkoutNudges(w, wid, { db, now: new Date('2026-12-16T22:15:00Z') });
  const wr = await rowOf(w, 'park-week:2026-12-14');
  check(wr?.status === 'pending' && iso(wr.dueAt) === '2026-12-16T22:40:00.000Z', `박응원 이번 주 목표: 운동을 마친 뒤 정함 · 채운 운동의 완료 + 30분 — ${iso(wr?.dueAt)}`);

  /* 같은 운동이 다시 시작 + 이번 주 목표면 하나만(다시 시작) */
  const m = await seed({ coach: 'park' });
  await week(m, MON, [2]);
  await session(m, { date: '2026-12-01', startedAt: '2026-12-01T23:00:00Z' });
  const mid = await session(m, { date: WED, startedAt: '2026-12-16T21:00:00Z', endedAt: '2026-12-16T22:00:00Z' });
  const merged = await PL.planUser(db, m, new Date('2026-12-16T22:05:00Z'), { sessionIds: [mid] });
  check(resultOf(merged, 'park-return') === 'inserted' && resultOf(merged, 'park-week') === 'merged' && !(await rowOf(m, 'park-week:2026-12-14')), `박응원: 같은 성취는 하나로 합친다 — ${JSON.stringify(merged)}`);
  const merged2 = await PL.planUser(db, m, new Date('2026-12-16T22:15:00Z'));
  check(resultOf(merged2, 'park-week') === 'merged' && !(await rowOf(m, 'park-week:2026-12-14')), '박응원: 나중 실행에서도 합친 것을 다시 만들지 않는다');
}

/* ─────────── 최분석 — 저녁 요약(요약 숫자는 고른 때만 · 일본어) · 같은 숫자는 다시 안 보냄 ─────────── */
{
  const c = await seed({ coach: 'choi', locale: 'ja', preview: 'summary' });
  for (const d of ['2026-12-07', '2026-12-09', '2026-12-14']) await session(c, { date: d, startedAt: `${d}T15:00:00Z` });
  await session(c, { date: WED, startedAt: '2026-12-16T15:00:00Z' });
  const plan = await PL.planUser(db, c, new Date('2026-12-16T22:00:00Z'));
  const r = await rowOf(c, 'choi-evening:2026-12-16');
  check(resultOf(plan, 'choi-evening') === 'inserted' && iso(r?.dueAt) === '2026-12-17T01:30:00.000Z' && r?.fingerprint === 'train:2026-12-14:3:2:2', `최분석: 20:30 · 지문(그 주 · 이번 주 2 · 지난주 2) — ${JSON.stringify(r)}`);
  await SD.dispatchDue(rt('2026-12-17T01:31:00Z'));
  const n = (await notesOf(c))[0];
  /* 2026-12-11 감사 18: 요약은 센 단위(운동한 날)로, 주소는 그 날짜 · 비교 기간 · 단위를 싣는다 */
  check(
    n?.title === '山本 考太' && n.body === '水曜日まで: 今週のトレーニング日数2日 · 先週2日' && n.link === '/records?cat=training&view=stats&date=2026-12-16&from=2026-12-14&cmpFrom=2026-12-07&cmpTo=2026-12-09&metric=days',
    `최분석(일본어 · 요약 고름): 이름 · 운동한 날 요약 · 비교 날짜를 실은 기록 통계로 — ${JSON.stringify([n?.title, n?.body, n?.link])}`
  );
  const priv = await seed({ coach: 'choi' });
  for (const d of ['2026-12-09', WED]) await session(priv, { date: d, startedAt: `${d}T15:00:00Z` });
  await PL.planUser(db, priv, new Date('2026-12-16T22:00:00Z'));
  await SD.dispatchDue(rt('2026-12-17T01:31:00Z'));
  check((await notesOf(priv))[0]?.body === '새 기록 요약이 준비되었습니다.', '최분석(기본 · 잠금 화면 비공개): 숫자 없는 기본 글');
  const next = await PL.planUser(db, priv, new Date('2026-12-17T22:00:00Z'));
  check(resultOf(next, 'choi-evening') === 'not-comparable', '최분석: 다음 날 새 기록이 없으면 조용히');
  const none = await seed({ coach: 'choi' });
  await session(none, { date: WED, startedAt: '2026-12-16T15:00:00Z' });
  check(resultOf(await PL.planUser(db, none, new Date('2026-12-16T22:00:00Z')), 'choi-evening') === 'not-comparable', '최분석: 지난주 같은 요일까지 표본이 없으면 비교하지 않는다');
}

/* ─────────── 김강단 잠금 화면 거친 문구 — 따로 확인 + 지금 거친 코칭일 때만(보내기 직전에 다시) ─────────── */
{
  const send = async (o: Seed, before?: (id: string) => Promise<void>) => {
    const id = await seed({ coach: 'kang', start: { 3: hm(19) }, ...o });
    await week(id, MON, [2]);
    await PL.planUser(db, id, new Date('2026-12-16T13:00:00Z'));
    if (before) await before(id);
    await SD.dispatchDue(rt('2026-12-17T00:21:00Z'));
    return (await notesOf(id))[0];
  };
  const rough = await send({ tough: true, roughAck: true, locale: 'en' });
  check(rough?.title === 'Frank Davis' && rough.body === C.ROUGH_START.en, `거친 문구(영어): 거친 코칭 + 잠금 화면 거친 문구 확인 → ROUGH_START — ${rough?.body}`);
  const ackOnly = await send({ roughAck: true });
  check(ackOnly?.body === '오늘 운동을 시작할 시간입니다.', '거친 문구: 거친 코칭이 꺼져 있으면 확인이 있어도 기본 글');
  const toughOnly = await send({ tough: true });
  check(toughOnly?.body === '오늘 운동을 시작할 시간입니다.', '거친 문구: 강한 표현 동의만으로는 켜지지 않는다(따로 확인)');
  const turnedOff = await send({ tough: true, roughAck: true }, async (id) => {
    const p = await db.coachProfile.findUnique({ where: { userId: id }, select: { style: true } });
    await db.coachProfile.update({ where: { userId: id }, data: { style: S.styleJson(S.applyStylePatch(S.readCoachStyle(p?.style), { kangStrong: false })) } });
  });
  check(turnedOff?.body === '오늘 운동을 시작할 시간입니다.', '거친 문구: 보내기 직전에 거친 코칭을 껐으면 기본 글');
}

/* ─────────── 주간 리뷰 — 새 길(켠 계정) · 기존 일요일 크론(나머지) · 한 주 한 번 ─────────── */
{
  const w = await seed({ coach: 'ai' });
  await week(w, MON, []);
  await session(w, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  const plan = await PL.planUser(db, w, new Date('2026-12-20T15:00:00Z'));
  const r = await rowOf(w, 'weekly:2026-12-14');
  check(resultOf(plan, 'weekly') === 'inserted' && iso(r?.dueAt) === '2026-12-20T23:00:00.000Z', '주간(새 길): 고른 요일 · 시각(일 18:00 뉴욕) · 그 주');
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:00:00Z') });
  check((await notesOf(w)).length === 0 && (await rowOf(w, 'weekly:2026-12-14'))?.status === 'pending', '주간: 시간 알림을 켠 계정은 기존 일요일 크론이 건너뛴다(새 길의 줄 그대로)');
  await SD.dispatchDue(rt('2026-12-20T23:01:00Z'));
  const n = await notesOf(w);
  check(n.length === 1 && n[0].title === 'AI 코치' && n[0].body === '한 주 훈련 리뷰가 준비되었습니다.' && n[0].link === '/coach?review=2026-12-14', '주간(새 길): AI 코치 · 격식체 · 돌아보는 그 주를 여는 코치 탭 주소');
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:30:00Z'), shadow: true });
  check((await notesOf(w)).length === 1 && pushesTo(w).length === 1, '주간: 같은 주 열쇠가 있으면 그림자 모드의 기존 크론도 다시 안 보낸다');

  const inbox = await seed({ coach: 'park', pushDevice: false });
  await week(inbox, MON, []);
  await session(inbox, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  await PL.planUser(db, inbox, new Date('2026-12-20T15:00:00Z'));
  await SD.dispatchDue(rt('2026-12-20T23:01:00Z'));
  const ir = await rowOf(inbox, 'weekly:2026-12-14');
  check(ir?.status === 'sent' && ir.reason === 'inbox-only' && (await notesOf(inbox)).length === 1 && pushesTo(inbox).length === 0, '주간: 푸시 기기가 없어도 알림함에는 남는다(inbox-only) · 박응원이어도 하나');

  /* 덕아웃 앱만 있는 계정 — 주간 리뷰는 기존처럼 덕아웃 앱으로도 간다(행동 알림은 싱커 기기로만) */
  const dg = await seed({ coach: 'kang', pushDevice: false, start: { 0: hm(19) } });
  await db.pushDevice.create({ data: { userId: dg, app: 'dugout', token: `ExponentPushToken[${dg}-dugout]` } });
  await session(dg, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  await week(dg, MON, [6]);
  await PL.planUser(db, dg, new Date('2026-12-20T15:00:00Z'));
  await SD.dispatchDue(rt('2026-12-20T23:01:00Z'));
  await SD.dispatchDue(rt('2026-12-21T00:21:00Z'));
  const dgPush = pushes.flat().filter((x) => x.to === `ExponentPushToken[${dg}-dugout]`);
  check(dgPush.length === 1 && dgPush[0].body === '한 주 훈련 리뷰가 준비되었습니다.' && (await rowOf(dg, 'kang-start:2026-12-20'))?.reason === 'no-push', `덕아웃 앱만: 주간 리뷰는 덕아웃 앱으로, 김강단 시작 알림은 싱커 기기가 없어 no-push — ${JSON.stringify(dgPush.map((x) => x.body))}`);

  const empty = await seed({ coach: 'ai' });
  await week(empty, MON, []);
  check(resultOf(await PL.planUser(db, empty, new Date('2026-12-20T15:00:00Z')), 'weekly') === 'no-records', '주간: 기록 · 목표가 없는 주는 보내지 않는다');
  await db.pitchLog.create({ data: { userId: empty, date: dbDate('2026-12-19'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  await PL.afterRecordNudges(empty, { db, now: new Date('2026-12-20T16:00:00Z'), shadow: false });
  check(!!(await rowOf(empty, 'weekly:2026-12-14')), '주간: 투구 기록을 남긴 뒤 다시 보고 정한다(저장 뒤 훅)');

  /* 다시 정하기 — 요일을 바꾸면 이번 주 줄의 때를 옮긴다(같은 열쇠) */
  const mv = await seed({ coach: 'ai' });
  await week(mv, MON, []);
  await session(mv, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  await PL.planUser(db, mv, new Date('2026-12-20T15:00:00Z'));
  await setPrefs(mv, { weekly: { day: 1, minute: hm(9) } });
  const moved = await PL.planUser(db, mv, new Date('2026-12-20T16:00:00Z'), { mode: 'replan' });
  const mr = await rowOf(mv, 'weekly:2026-12-14');
  check(resultOf(moved, 'weekly') === 'updated' && iso(mr?.dueAt) === '2026-12-21T14:00:00.000Z' && mr?.status === 'pending', `다시 정하기: 요일을 월 09:00 으로 → 같은 사건의 때를 옮김 — ${iso(mr?.dueAt)}`);
  /*
   * 2026-12-11 최종 검수: 고른 요일 · 시각에 간 주간 알림이 코치 탭의 옛 창(한국 일요일 저녁 ~ 월요일) 밖이면 약속한 리뷰가 안 보였다.
   * 알림은 돌아보는 그 주(월요일 날짜)를 주소에 싣는다 — 월요일에 가면 지난주, 수요일에 가면 그 주. 본문은 어느 주인지 말하지 않는 중립 글.
   */
  await SD.dispatchDue(rt('2026-12-21T14:01:00Z'));
  const mn = await notesOf(mv);
  check(mn.length === 1 && mn[0].link === '/coach?review=2026-12-14' && mn[0].body === '한 주 훈련 리뷰가 준비되었습니다.' && !mn[0].body.includes('이번 주'), `주간(월요일 09:00 뉴욕): 지난주 리뷰 주소 · 주를 잘못 말하지 않는 글 — ${JSON.stringify(mn.map((x) => [x.body, x.link]))}`);
  const wed = await seed({ coach: 'choi', weekly: { day: 3, minute: hm(18) }, locale: 'en' });
  await week(wed, MON, []);
  await session(wed, { date: '2026-12-14', startedAt: '2026-12-14T15:00:00Z' });
  const wedPlan = await PL.planUser(db, wed, new Date('2026-12-16T15:00:00Z'));
  check(resultOf(wedPlan, 'weekly') === 'inserted' && iso((await rowOf(wed, 'weekly:2026-12-14'))?.dueAt) === '2026-12-16T23:00:00.000Z', `주간(수요일 18:00 뉴욕): 그 주(12-14) 줄 — ${JSON.stringify(wedPlan)}`);
  await SD.dispatchDue(rt('2026-12-16T23:01:00Z'));
  const wn = await notesOf(wed);
  const wp = pushesTo(wed);
  check(
    wn.length === 1 && wn[0].link === '/coach?review=2026-12-14' && wp.length === 1 && wp[0].data.link === '/coach?review=2026-12-14' && wp[0].body === 'Your weekly training review is ready.' && !/this week/i.test(wp[0].body),
    `주간(수요일): 알림함 · 푸시 모두 그 주 리뷰 주소 · 영어 중립 글 — ${JSON.stringify(wp.map((x) => [x.body, x.data.link]))}`
  );

  /* 그림자 모드 — 새 길은 주간을 정하지 않고, 기존 크론이 모두에게 */
  const sh = await seed({ coach: 'ai' });
  await session(sh, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  const shPlan = await PL.planUser(db, sh, new Date('2026-12-20T15:00:00Z'), { shadow: true });
  check(resultOf(shPlan, 'weekly') === undefined && !(await rowOf(sh, 'weekly:2026-12-14')), '그림자: 새 길은 주간 리뷰를 정하지 않는다(실제 리뷰를 잃지 않게)');

  /* 기존 일요일 크론(시간 알림을 안 켠 계정) — 한 주 한 번, 옛 제목의 알림이 20시간 안에 있으면 건너뜀 */
  const legacy = await seed({ coach: 'kang', on: false, tz: null, locale: 'ja' });
  const old = await seed({ coach: 'ai', on: false, tz: null });
  await db.notification.create({ data: { userId: old, kind: 'coach', title: '이번 주 돌아보기가 왔어요', body: '한 주를 확인하고 다음 주를 맞춰요.', link: '/coach', createdAt: new Date('2026-12-20T05:00:00Z') } });
  const sentCount = await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:00:00Z'), shadow: true });
  const ln = await notesOf(legacy);
  check(sentCount >= 1 && ln.length === 1 && ln[0].title === '佐藤 毅' && ln[0].body === '1週間のトレーニングの振り返りができました。' && ln[0].link === '/coach' && !!(await rowOf(legacy, `weekly:${MON}`)), `기존 주간 크론: 그 언어의 코치 이름 · 글 · 같은 주 열쇠 — ${JSON.stringify(ln.map((x) => [x.title, x.body]))}`);
  check((await notesOf(old)).length === 1 && !(await rowOf(old, `weekly:${MON}`)), '전환 보호: 옛 제목의 주간 알림이 20시간 안에 있으면 다시 안 보낸다');
  const umbrellaOff = await seed({ coach: 'ai', on: false, tz: null, nudges: false });
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:10:00Z') });
  check((await notesOf(umbrellaOff)).length === 0 && !(await rowOf(umbrellaOff, `weekly:${MON}`)), "기존 주간 크론: '코치가 먼저 말 걸기'를 끈 사람에게는 보내지 않는다");
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:30:00Z'), shadow: true });
  check((await notesOf(legacy)).length === 1 && (await rowsOf(legacy)).length === 1, '기존 주간 크론: 두 번 돌아도 한 주 한 번(알림함 · 장부)');
  check(pushesTo(legacy).length === 1 && pushesTo(legacy)[0].title === '佐藤 毅' && typeof pushesTo(legacy)[0].expiration === 'number', '기존 주간 크론: 푸시 한 번 · 만료');

  /* 검수 지적: 시간 알림을 켰다 끈 계정 — 새 길이 미리 만든 아직 안 보낸 줄이 있어도 기존 일요일 크론이 그 주 리뷰를 보낸다(한 번만) */
  const SEOUL = 'Asia/Seoul';
  const offAfter = await seed({ coach: 'ai', tz: SEOUL, weekly: { day: 0, minute: hm(20) } });
  await week(offAfter, MON, []);
  await db.pitchLog.create({ data: { userId: offAfter, date: dbDate('2026-12-16'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  const offPlan = await PL.planUser(db, offAfter, new Date('2026-12-16T03:00:00Z'), { mode: 'replan' });
  check(resultOf(offPlan, 'weekly') === 'inserted' && (await rowOf(offAfter, 'weekly:2026-12-14'))?.status === 'pending', `켰다 끈 계정: 다시 정할 때 이번 주 리뷰 줄이 미리 생김 — ${JSON.stringify(offPlan)}`);
  await setPrefs(offAfter, { on: false });
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:40:00Z') });
  const offRow = await rowOf(offAfter, 'weekly:2026-12-14');
  check(
    (await notesOf(offAfter)).length === 1 && pushesTo(offAfter).length === 1 && offRow?.status === 'sent' && offRow.timeZone === 'Asia/Seoul',
    `켰다 끈 계정: 아직 안 보낸 새 길 줄을 기존 일요일 크론이 이어받아 보낸다 — ${offRow?.status} ${offRow?.reason}`
  );
  await SD.dispatchDue(rt('2026-12-20T11:05:00Z'));
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:50:00Z') });
  check((await notesOf(offAfter)).length === 1 && pushesTo(offAfter).length === 1, '켰다 끈 계정: 이어받은 뒤 새 길 · 기존 크론 어느 쪽도 다시 안 보낸다');

  /* 검수 지적: 배포 날 전환 — 옛 제목의 주간 리뷰가 이미 간 날, 새 길(켠 계정)도 다시 보내지 않는다(정하기 · 보내기 직전 둘 다) */
  const dupPlan = await seed({ coach: 'ai', tz: SEOUL, weekly: { day: 0, minute: hm(21) } });
  await week(dupPlan, MON, []);
  await db.pitchLog.create({ data: { userId: dupPlan, date: dbDate('2026-12-16'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  await db.notification.create({ data: { userId: dupPlan, kind: 'coach', title: '이번 주 돌아보기가 왔어요', body: '한 주를 확인하고 다음 주를 맞춰요.', link: '/coach', createdAt: new Date('2026-12-20T09:00:00Z') } });
  const dupR = await PL.planUser(db, dupPlan, new Date('2026-12-20T10:30:00Z'), { mode: 'replan' });
  check(resultOf(dupR, 'weekly') === 'already-sent' && !(await rowOf(dupPlan, 'weekly:2026-12-14')), `전환 보호(새 길 정하기): 옛 제목의 리뷰가 20시간 안에 있으면 줄을 만들지 않는다 — ${JSON.stringify(dupR)}`);
  const dupSend = await seed({ coach: 'ai', tz: SEOUL, weekly: { day: 0, minute: hm(21) } });
  await week(dupSend, MON, []);
  await db.pitchLog.create({ data: { userId: dupSend, date: dbDate('2026-12-16'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  await PL.planUser(db, dupSend, new Date('2026-12-19T10:30:00Z'), { mode: 'replan' });
  check((await rowOf(dupSend, 'weekly:2026-12-14'))?.status === 'pending', '전환 보호(새 길 보내기): 옛 크론보다 먼저 정한 줄');
  await db.notification.create({ data: { userId: dupSend, kind: 'coach', title: '이번 주 돌아보기가 왔어요', body: '한 주를 확인하고 다음 주를 맞춰요.', link: '/coach', createdAt: new Date('2026-12-20T09:00:00Z') } });
  const dupRes = await SD.dispatchDue(rt('2026-12-20T12:05:00Z'));
  const dupRow = await rowOf(dupSend, 'weekly:2026-12-14');
  check(
    dupRow?.status === 'cancelled' && dupRow.reason === 'already-sent' && (await notesOf(dupSend)).length === 1 && pushesTo(dupSend).length === 0,
    `전환 보호(새 길 보내기): 보내기 직전 잠금 안에서 옛 제목의 리뷰를 보면 취소(already-sent) — ${dupRow?.status} ${dupRow?.reason} ${JSON.stringify(dupRes.filter((x) => x.id === dupRow?.id))}`
  );

  /* 검수 지적: 월요일이 아닌 요일의 리뷰는 본문(「이번 주」)과 같은 이번 주를 본다 — 지난주 기록만 있으면 보내지 않고, 이번 주 기록이 있으면 이번 주 열쇠로 */
  const thuLast = await seed({ coach: 'ai', weekly: { day: 4, minute: hm(18) } });
  await week(thuLast, MON, []);
  await db.pitchLog.create({ data: { userId: thuLast, date: dbDate('2026-12-09'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  const thuThis = await seed({ coach: 'ai', weekly: { day: 4, minute: hm(18) } });
  await week(thuThis, MON, []);
  await db.pitchLog.create({ data: { userId: thuThis, date: dbDate('2026-12-15'), sessionType: '불펜', pitchCount: 30, intensity: 6, videoPaths: [] } });
  const tl = await PL.planUser(db, thuLast, new Date('2026-12-17T13:00:00Z'));
  const tt = await PL.planUser(db, thuThis, new Date('2026-12-17T13:00:00Z'));
  check(resultOf(tl, 'weekly') === 'no-records' && !(await rowOf(thuLast, 'weekly:2026-12-07')), `목요일 리뷰: 지난주 기록만 있으면 보내지 않는다(본문은 이번 주) — ${JSON.stringify(tl)}`);
  check(resultOf(tt, 'weekly') === 'inserted' && (await rowOf(thuThis, 'weekly:2026-12-14'))?.status === 'pending', `목요일 리뷰: 이번 주 기록이 있으면 이번 주 열쇠(weekly:2026-12-14) — ${JSON.stringify(tt)}`);

  /*
   * 2026-12-11 최종 검수: 새 길의 주간 알림은 코치 탭에서 그 주 리뷰를 여는데, 리뷰는 그 계정의 그 주 코치 틀(CoachWeek)에서 만든다. 틀이 없는 주는
   * 기록 · 목표가 있어도 새 길로 보내지 않는다(열면 빈 리뷰). 시간 알림을 안 켠 계정의 기존 일요일 크론은 예전처럼 보낸다.
   */
  const noWeek = await seed({ coach: 'ai' });
  await session(noWeek, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  await db.coachGoal.create({ data: { userId: noWeek, what: '시험 목표', checkOn: dbDate('2026-12-22'), watchFrom: dbDate('2026-12-15'), status: 'open' } });
  const nwPlan = await PL.planUser(db, noWeek, new Date('2026-12-20T15:00:00Z'));
  check(resultOf(nwPlan, 'weekly') === 'no-records' && !(await rowOf(noWeek, 'weekly:2026-12-14')), `주간(새 길): 그 주 코치 틀이 없으면 기록 · 목표가 있어도 정하지 않는다 — ${JSON.stringify(nwPlan)}`);
  const gone = await seed({ coach: 'ai' });
  await week(gone, MON, []);
  await session(gone, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  await PL.planUser(db, gone, new Date('2026-12-20T15:00:00Z'));
  check((await rowOf(gone, 'weekly:2026-12-14'))?.status === 'pending', '주간(새 길): 틀이 있으면 정한다');
  await db.coachWeek.delete({ where: { userId_weekStart: { userId: gone, weekStart: dbDate(MON) } } });
  await SD.dispatchDue(rt('2026-12-20T23:01:00Z'));
  const goneRow = await rowOf(gone, 'weekly:2026-12-14');
  check(goneRow?.status === 'cancelled' && (await notesOf(gone)).length === 0 && pushesTo(gone).length === 0, `주간(새 길): 보내기 직전 그 주 틀이 사라졌으면 보내지 않는다 — ${goneRow?.status}:${goneRow?.reason}`);
  const legacyNoWeek = await seed({ coach: 'ai', on: false, tz: null });
  await session(legacyNoWeek, { date: '2026-12-15', startedAt: '2026-12-15T15:00:00Z' });
  await NO.sendWeeklyReviewNotices({ db, push, now: new Date('2026-12-20T09:55:00Z') });
  const lnw = await notesOf(legacyNoWeek);
  check(lnw.length === 1 && lnw[0].link === '/coach' && !(await db.coachWeek.findFirst({ where: { userId: legacyNoWeek } })), `기존 일요일 크론: 코치 틀이 없는 계정도 예전처럼 보낸다(주소 '/coach') — ${JSON.stringify(lnw.map((x) => x.link))}`);
}

/* ─────────── ⑤ 기존 먼저 말 걸기를 장부로 — 통증 안전 길 · 같은 사건 한 번 · 동시 · 잠금 안 동의 · 상한 · 전환 보호 ─────────── */
{
  const NOW = new Date('2026-12-16T09:00:00Z'); // 18:00 한국
  const DAY = '2026-12-16';
  const msgCount = (id: string) => db.coachMessage.count({ where: { userId: id, role: 'coach' } });

  const full = await seed({ ai: true, health: true, on: false, tz: null });
  await NS.nudgeAfterCheckin(full, ['어깨'], { push, now: NOW, db });
  const fr = await rowOf(full, `pain:${DAY}`);
  const fn = await notesOf(full);
  check(fr?.status === 'sent' && fr.kind === 'pain' && fn.length === 1 && fn[0].title === 'AI 코치' && fn[0].body === '오늘 체크인을 보고 코치가 메시지를 남겼습니다.' && fn[0].link === '/coach-chat', `통증(동의 있음): 대화에 남기고 그 말을 알림 — ${JSON.stringify(fn.map((n) => [n.title, n.body, n.link]))}`);
  check((await msgCount(full)) === 1 && pushesTo(full).length === 1, '통증(동의 있음): 메인 대화 한 마디 · 푸시 한 번');
  await NS.nudgeAfterCheckin(full, ['어깨'], { push, now: new Date('2026-12-16T09:30:00Z'), db });
  check((await notesOf(full)).length === 1 && (await msgCount(full)) === 1 && pushesTo(full).length === 1, '통증: 같은 날 다시 저장해도 같은 말을 두 번 남기지 않는다');

  const conc = await seed({ ai: true, health: true, on: false, tz: null });
  await Promise.all([NS.nudgeAfterCheckin(conc, ['팔꿈치'], { push, now: NOW, db }), NS.nudgeAfterCheckin(conc, ['팔꿈치'], { push, now: NOW, db })]);
  check((await rowsOf(conc)).length === 1 && (await notesOf(conc)).length === 1 && (await msgCount(conc)) === 1 && pushesTo(conc).length === 1, '통증: 동시에 두 번 와도 장부 · 알림함 · 대화 · 푸시 하나씩');

  const noAi = await seed({ on: false, tz: null });
  await NS.nudgeAfterCheckin(noAi, ['어깨'], { push, now: NOW, db });
  const nn = await notesOf(noAi);
  check(
    nn.length === 1 && nn[0].body === '오늘 운동 계획을 다시 확인하십시오.' && nn[0].link === '/training' && (await msgCount(noAi)) === 0 && (await rowOf(noAi, `pain:${DAY}`))?.reason === 'no-chat-consent',
    `통증(AI 동의 없음): 안전 알림은 가되 대화 말 없이 일반 문장 · 오늘 운동 — ${JSON.stringify(nn.map((n) => [n.body, n.link]))}`
  );
  check(!/통증|아프|어깨|팔꿈치/.test(nn[0].body ?? '') && !/통증|어깨/.test(fn[0].body ?? ''), '통증: 잠금 화면 글에 몸 상태 낱말 없음');

  const revoked = await seed({ ai: true, health: true, on: false, tz: null });
  await db.analysisConsent.updateMany({ where: { userId: revoked, purpose: 'coachAi' }, data: { revokedAt: new Date('2026-12-16T08:00:00Z') } });
  await NS.nudgeAfterCheckin(revoked, ['어깨'], { push, now: NOW, db });
  check((await msgCount(revoked)) === 0 && (await notesOf(revoked))[0]?.link === '/training', '통증: AI 동의를 거뒀으면(잠금 안에서 다시 읽음) 대화에 남기지 않는다');
  const healthOnlyMissing = await seed({ ai: true, on: false, tz: null });
  await NS.nudgeAfterCheckin(healthOnlyMissing, ['어깨'], { push, now: NOW, db });
  check((await msgCount(healthOnlyMissing)) === 0, '통증: 건강 동의가 없으면 건강정보가 든 대화 말은 남기지 않는다');

  const en = await seed({ coach: 'park', ai: true, health: true, on: false, tz: null, locale: 'en' });
  await NS.nudgeAfterCheckin(en, ['어깨', '팔꿈치'], { push, now: NOW, db });
  const em = await db.coachMessage.findFirst({ where: { userId: en, role: 'coach' } });
  const enote = (await notesOf(en))[0];
  check(enote?.title === 'Hope Miller' && enote.body === 'Your coach left a message about today’s check-in.', `통증(영어 계정): 그 언어의 코치 이름 · 글 — ${JSON.stringify([enote?.title, enote?.body])}`);
  check(!!em?.text.includes('shoulder and elbow pain') && /rest comes first/.test(em.text), `통증(영어 계정): 대화 말도 그 언어 — ${em?.text}`);

  /* 통증 → 그날 김강단 시작 알림 취소(시간 알림을 켠 계정) */
  const k = await seed({ coach: 'kang', start: { 3: hm(19) }, ai: true, health: true });
  await week(k, MON, [2]);
  await PL.planUser(db, k, new Date('2026-12-16T13:00:00Z'));
  await NS.nudgeAfterCheckin(k, ['어깨'], { push, now: new Date('2026-12-16T14:00:00Z'), db });
  check((await rowOf(k, 'kang-start:2026-12-16'))?.reason === 'rest-signal', '통증 체크인 → 그날 시작 재촉 취소(안전 신호가 이긴다)');

  /* 목표 확인 날 · 하루 상한(통증은 밖) · 같은 사건 한 번 */
  const g = await seed({ on: false, tz: null });
  const goal = await db.coachGoal.create({ data: { userId: g, what: '착지 균형', trigger: '불펜', checkOn: dbDate(DAY), watchFrom: dbDate('2026-12-14'), status: 'open', setAt: new Date('2026-12-14T03:00:00Z') } });
  check((await NS.sendGoalDayNudges(DAY, { push, now: NOW, db })) === 1, '목표 확인 날: 미리 한 번');
  const gn = (await notesOf(g))[0];
  check(!!(await rowOf(g, `goal-day:${goal.id}:${DAY}`)) && gn?.body === '오늘은 정한 목표를 해 보는 날입니다.' && gn.link === '/coach' && !gn.body.includes('착지'), `목표: 잠금 화면에 목표 내용 없이 격식체 · 코치 탭 — ${gn?.body}`);
  check((await NS.sendGoalDayNudges(DAY, { push, now: new Date('2026-12-16T09:05:00Z'), db })) === 0, '목표: 크론이 다시 돌아도 한 번');
  const capped = await seed({ on: false, tz: null });
  const cg = await db.coachGoal.create({ data: { userId: capped, what: '팔 스윙', trigger: '불펜', checkOn: dbDate(DAY), watchFrom: dbDate('2026-12-14'), status: 'open' } });
  for (const key of ['recheck:x1', 'goal-log:x2'])
    await db.coachNudge.create({ data: { userId: capped, eventKey: key, kind: key.split(':')[0], coach: 'ai', localDate: dbDate(DAY), timeZone: 'Asia/Seoul', dueAt: new Date('2026-12-16T02:00:00Z'), expiresAt: new Date('2026-12-16T08:00:00Z'), status: 'sent', sentAt: new Date('2026-12-16T02:00:00Z'), attempts: 1 } });
  await NS.sendGoalDayNudges(DAY, { push, now: NOW, db });
  check(!(await rowOf(capped, `goal-day:${cg.id}:${DAY}`)), '하루 상한: 오늘 이미 두 번 보냈으면 목표 알림은 안 간다');
  await NS.nudgeAfterCheckin(capped, ['어깨'], { push, now: NOW, db });
  check((await rowOf(capped, `pain:${DAY}`))?.status === 'sent', '하루 상한: 통증 안전 알림은 상한 밖');

  /* 전환 보호 — 이 장부가 생기기 전에 오늘 보낸 옛 알림(옛 제목 · 옛 본문) */
  const t1 = await seed({ ai: true, health: true, on: false, tz: null });
  await db.notification.create({ data: { userId: t1, kind: 'coach', title: '코치', body: '오늘 체크인을 보고 코치가 한마디 남겼어요.', link: '/coach-chat', createdAt: new Date('2026-12-16T01:00:00Z') } });
  await NS.nudgeAfterCheckin(t1, ['어깨'], { push, now: NOW, db });
  check(!(await rowOf(t1, `pain:${DAY}`)) && (await notesOf(t1)).length === 1 && (await msgCount(t1)) === 0, '전환 보호: 옛 본문의 통증 알림을 오늘 이미 보냈으면 다시 안 보낸다');
  const t2 = await seed({ on: false, tz: null });
  const t2g = await db.coachGoal.create({ data: { userId: t2, what: '하체 리드', trigger: '불펜', checkOn: dbDate(DAY), watchFrom: dbDate('2026-12-14'), status: 'open' } });
  for (const body of ['3D 동작 분석을 다시 찍어 볼 때예요.', '오늘 경기에서 하체 리드를 해 보기로 했어요.'])
    await db.notification.create({ data: { userId: t2, kind: 'coach', title: '김강단 코치', body, link: '/coach-chat', createdAt: new Date('2026-12-16T02:00:00Z') } });
  await NS.sendGoalDayNudges(DAY, { push, now: NOW, db });
  check(!(await rowOf(t2, `goal-day:${t2g.id}:${DAY}`)), '전환 보호: 옛 알림 수(옛 RECHECK_PUSH 포함)도 오늘 상한에 센다');
}

/* ─────────── ⑥ 설정 동작(app/actions/coach-notify.ts) ─────────── */
{
  /* 지금(실제 시계) 낮인 시간대를 고른다 — 동작은 실제 시각을 쓴다 */
  const zones = ['Asia/Seoul', 'Asia/Tokyo', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu', 'Australia/Sydney', 'Pacific/Auckland', 'Asia/Kolkata', 'Europe/Berlin'];
  const real = new Date();
  const zone = zones.find((z) => {
    const m = T.localPartsOf(real, z).minutes;
    return m >= hm(8, 30) && m <= hm(17);
  });
  check(!!zone, `동작 시험용 낮 시간대 — ${zone}`);
  const tz = zone ?? 'Asia/Seoul';
  const local = T.localPartsOf(real, tz);
  const a = await seed({ coach: 'kang', on: false, tz: null });
  await week(a, T.mondayOf(local.date), [0, 1, 2, 3, 4, 5, 6]);
  (globalThis as Record<string, unknown>).__notifyTestUser = await db.user.findUnique({ where: { id: a } });
  const asApp = <R,>(fn: () => Promise<R>, headers: Record<string, string> = { 'x-bp-tz': tz, 'x-bp-lang': 'en' }) =>
    workUnitAsyncStorage.run({ type: 'request', headers: new Headers(headers) } as never, fn);

  const load = await asApp(() => A.loadCoachNotify());
  check(load.ok && load.view.on === false && load.view.tz === null && load.view.deviceTz === tz && load.view.locale === 'en' && load.view.coach === 'kang', `불러오기: 꺼짐 · 기기 시간대 · 앱 언어 — ${JSON.stringify(load.ok ? load.view : load)}`);
  check(load.ok && JSON.stringify(load.view.kinds) === '["weekly","kang-start"]' && load.view.hasPush && !load.view.roughAvailable && load.view.roughSample === C.ROUGH_START.en && load.view.roughAckV === NP.ROUGH_PUSH_V, '불러오기: 지금 코치가 보내는 종류 · 기기 · 거친 문구 예시');
  check(NP.readNotifyPrefs((await db.coachProfile.findUnique({ where: { userId: a } }))?.notify).locale === 'en', '불러오기: 앱 언어를 계정에 남긴다(앱 밖 알림 글의 언어)');
  const needTz = await asApp(() => A.setCoachNotify({ on: true }));
  check(!needTz.ok && needTz.code === 'needs-tz' && /time zone/.test(needTz.error), `켜기: 시간대 확인 없이는 안 됨(needs-tz) — ${JSON.stringify(needTz)}`);
  const bad = await asApp(() => A.setCoachNotify({ on: true, tz, extra: 1 }));
  check(!bad.ok && bad.code === 'invalid', '바꾸기: 모르는 칸이 있으면 아무것도 바꾸지 않는다(invalid)');
  const bad2 = await asApp(() => A.setCoachNotify({ quiet: { start: 99999, end: 0 } }));
  check(!bad2.ok && bad2.code === 'invalid', '바꾸기: 값이 범위 밖이면 invalid');
  const on = await asApp(() => A.setCoachNotify({ on: true, tz }));
  check(on.ok && on.view.on && on.view.tz === tz, '켜기: 확인한 시간대와 함께 켠다');
  const startMin = Math.floor((local.minutes + 90) / 15) * 15;
  const quiet = { start: (startMin + 300) % 1440, end: (startMin + 360) % 1440 };
  await asApp(() => A.setCoachNotify({ quiet }));
  const set = await asApp(() => A.setCoachNotify({ start: { day: local.weekday, minute: startMin } }));
  const kr = await rowOf(a, `kang-start:${local.date}`);
  const want = T.zonedToUtc(local.date, startMin, tz);
  check(set.ok && set.view.start[local.weekday] === startMin && kr?.status === 'pending' && want.ok && kr.dueAt.getTime() === want.at.getTime() + 20 * 60_000, `시작 시각을 정하면 그 사람의 오늘 후보를 바로 정한다 — ${JSON.stringify(kr)}`);
  await asApp(() => A.setCoachNotify({ start: { day: local.weekday, minute: startMin + 15 } }));
  const kr2 = await rowOf(a, `kang-start:${local.date}`);
  check(kr2?.status === 'pending' && want.ok && kr2.dueAt.getTime() === want.at.getTime() + 35 * 60_000, '시작 시각을 바꾸면 아직 안 집힌 후보의 때를 옮긴다(같은 줄)');
  await asApp(() => A.setCoachNotify({ start: { day: local.weekday, minute: null } }));
  check((await rowOf(a, `kang-start:${local.date}`))?.reason === 'no-start-time', '시작 시각을 지우면 그날 후보를 취소한다(no-start-time)');
  const needTough = await asApp(() => A.setCoachNotify({ roughPush: true, roughAck: NP.ROUGH_PUSH_V }));
  check(!needTough.ok && needTough.code === 'needs-tough' && needTough.error.includes('Frank Davis'), `거친 문구: 거친 코칭이 꺼져 있으면 needs-tough — ${JSON.stringify(needTough)}`);
  const noAck = await asApp(() => A.setCoachNotify({ roughPush: true }));
  check(!noAck.ok && noAck.code === 'invalid', '거친 문구: 지금 판 문구 확인 없이는 켤 수 없다');
  const p = await db.coachProfile.findUnique({ where: { userId: a }, select: { style: true } });
  await db.coachProfile.update({ where: { userId: a }, data: { style: S.styleJson(S.applyStylePatch(S.readCoachStyle(p?.style), { kangTough: true, toughAck: S.TOUGH_WARNING_V })) } });
  const rough = await asApp(() => A.setCoachNotify({ roughPush: true, roughAck: NP.ROUGH_PUSH_V }));
  check(rough.ok && rough.view.roughPush && rough.view.roughAvailable, '거친 문구: 거친 코칭 + 지금 판 확인이면 켠다');
  const noSuggestion = await asApp(() => A.setCoachNotify({ habit: 'confirm' }));
  check(!noSuggestion.ok && noSuggestion.code === 'no-suggestion', '습관 제안: 기록이 모자라면 no-suggestion');
  /* 최근 4주 같은 요일 같은 시각(현지 07:00) 4번 — 제안이 생기고 받으면 그 요일의 시작 시각이 된다 */
  for (const back of [7, 14, 21, 28]) {
    const d = shiftDateKey(local.date, -back);
    const st = T.zonedToUtc(d, hm(7), tz);
    if (st.ok) await session(a, { date: d, startedAt: st.at.toISOString() });
  }
  const withHabit = await asApp(() => A.loadCoachNotify());
  const habit = withHabit.ok ? withHabit.view.habit : null;
  check(!!habit && habit.minute === hm(7) && habit.days.length >= 1, `습관 제안: 같은 시각에 모인 운동 → 제안 — ${JSON.stringify(habit)}`);
  if (habit) {
    const confirm = await asApp(() => A.setCoachNotify({ habit: 'confirm' }));
    check(confirm.ok && habit.days.every((d) => confirm.view.start[d] === hm(7)) && confirm.view.habit === null, '습관 제안: 받으면 그 요일들의 시작 시각이 되고 같은 제안은 다시 안 내민다');
  }
  const reply = await asApp(() => A.replyCoachNudge('done'));
  const view = await asApp(() => A.loadCoachNotify());
  check(reply.ok && view.ok && view.view.todayReply === 'done', "'이미 했음': 오늘 답으로 보인다");
  const badReply = await asApp(() => A.replyCoachNudge('later'));
  check(!badReply.ok, '답: done · skip 밖이면 거절');
  const notKang = await seed({ coach: 'park' });
  (globalThis as Record<string, unknown>).__notifyTestUser = await db.user.findUnique({ where: { id: notKang } });
  const parkReply = await asApp(() => A.replyCoachNudge('skip'));
  check(!parkReply.ok && parkReply.error.includes('Frank Davis') && !(await rowOf(notKang, `reply:${local.date}`)), "'오늘 건너뛰기'는 김강단 시작 알림에만(다른 코치면 거절 · 줄 없음)");
  (globalThis as Record<string, unknown>).__notifyTestUser = await db.user.findUnique({ where: { id: a } });
  const pause = await asApp(() => A.setCoachNotify({ pause: 'week' }));
  check(pause.ok && pause.view.pausedUntil === shiftDateKey(local.date, 6), '일주일 쉬기: 계정 시간대의 오늘부터 7일');
  const ko = await asApp(() => A.setCoachNotify({ pause: 'off' }), { 'x-bp-tz': tz, 'x-bp-lang': 'ko-KR' });
  check(ko.ok && ko.view.locale === 'ko' && NP.readNotifyPrefs((await db.coachProfile.findUnique({ where: { userId: a } }))?.notify).locale === 'ko', '앱 언어를 바꾸면 계정 언어도 따라간다(나라 · 시간대로 짐작하지 않음)');
  const inactive = await seed({ coach: 'kang', paid: false });
  (globalThis as Record<string, unknown>).__notifyTestUser = await db.user.findUnique({ where: { id: inactive } });
  const il = await asApp(() => A.loadCoachNotify());
  const is = await asApp(() => A.setCoachNotify({ on: true, tz }));
  check(!il.ok && !is.ok && is.code === 'inactive', '코치를 쓰지 않는(구독 없음) 계정은 inactive');
}

/* ─────────── ⑦ 크론 — 401 · 켠 계정만 정함 · 차례 ─────────── */
{
  const route = readFileSync('app/api/cron/coach/route.ts', 'utf8');
  check(/handleCoachCron\(req, process\.env\.CRON_SECRET\)/.test(route) && /export function GET/.test(route), '크론 경로: GET 이 CRON_SECRET 으로 처리기를 부른다');
  check(CR.coachCronAuthorized('Bearer s3cret', 's3cret') && !CR.coachCronAuthorized('Bearer nope', 's3cret') && !CR.coachCronAuthorized(null, 's3cret') && !CR.coachCronAuthorized('Bearer undefined', undefined), '크론: 비밀이 없거나 다르면 거절');
  const req = (h?: string) => new Request('http://127.0.0.1/api/cron/coach', { headers: h ? { authorization: h } : {} });
  check((await CR.handleCoachCron(req(), 's3cret')).status === 401 && (await CR.handleCoachCron(req('Bearer nope'), 's3cret')).status === 401 && (await CR.handleCoachCron(req('Bearer x'), undefined)).status === 401, '크론: 401(머리 없음 · 다름 · 비밀 없음)');
  const onUser = await seed({ coach: 'kang', start: { 5: hm(19) } });
  await week(onUser, '2026-12-14', [4]);
  const offUser = await seed({ coach: 'kang', on: false, start: { 5: hm(19) } });
  await week(offUser, '2026-12-14', [4]);
  const stuck = await seed({ coach: 'kang' });
  await db.coachNudge.create({ data: { userId: stuck, eventKey: 'kang-start:2026-12-17', kind: 'kang-start', coach: 'kang', localDate: dbDate('2026-12-17'), timeZone: NY, dueAt: new Date('2026-12-18T00:20:00Z'), expiresAt: new Date('2026-12-18T02:20:00Z'), status: 'sending', sentAt: new Date('2026-12-18T00:20:00Z'), attempts: 1 } });
  const res = await CR.handleCoachCron(req('Bearer s3cret'), 's3cret', { db, now: () => new Date('2026-12-18T13:00:00Z'), push, shadow: false, batch: 50, users: 1000 });
  const body = (await res.json()) as { ok: boolean; stuck: number; users: number; planned: number };
  check(res.status === 200 && body.ok && body.stuck >= 1 && body.users >= 1, `크론: 멈춤 정리 → 정하기 → 보내기 차례로 — ${JSON.stringify(body)}`);
  check(!!(await rowOf(onUser, 'kang-start:2026-12-18')) && !(await rowOf(offUser, 'kang-start:2026-12-18')), '크론: 알림을 켠 계정만 정한다(전 회원을 훑지 않는다)');
  check((await rowOf(stuck, 'kang-start:2026-12-17'))?.status === 'unknown', '크론: 10분 넘게 멈춘 보내기는 unknown');
  const res2 = await CR.handleCoachCron(req('Bearer s3cret'), 's3cret', { db, now: () => new Date('2026-12-19T00:21:00Z'), push, shadow: false, batch: 50, users: 1000 });
  check(res2.status === 200 && (await notesOf(onUser)).length === 1 && pushesTo(onUser).length === 1, '크론: 보낼 때가 오면 그 줄을 보낸다(알림함 1 · 푸시 1)');
  /* 확실히 안 간 푸시는 같은 실행에서 곧바로 다시 집지 않는다 — 다음 실행(10분 뒤)에 */
  const rtU = await seed({ coach: 'kang', start: { 5: hm(19) } });
  await week(rtU, '2026-12-14', [4]);
  await CR.handleCoachCron(req('Bearer s3cret'), 's3cret', { db, now: () => new Date('2026-12-18T13:05:00Z'), push, shadow: false, batch: 1, users: 1000 });
  pushMode = 'fail-certain';
  await CR.handleCoachCron(req('Bearer s3cret'), 's3cret', { db, now: () => new Date('2026-12-19T00:22:00Z'), push, shadow: false, batch: 1, users: 1000 });
  pushMode = 'ok';
  const rr = await rowOf(rtU, 'kang-start:2026-12-18');
  check(pushesTo(rtU).length === 1 && rr?.status === 'pending' && rr.reason === 'retry', `크론: 한 실행에서 한 번만 해 보고(묶음 1개씩이어도) 다음 실행으로 — ${pushesTo(rtU).length} ${rr?.status}`);
  await CR.handleCoachCron(req('Bearer s3cret'), 's3cret', { db, now: () => new Date('2026-12-19T00:32:00Z'), push, shadow: false, batch: 1, users: 1000 });
  check(pushesTo(rtU).length === 2 && (await rowOf(rtU, 'kang-start:2026-12-18'))?.status === 'sent' && (await notesOf(rtU)).length === 1, '크론: 다음 실행에서 다시 해 보고 보냄(알림함 1)');
  /* 정할 계정이 많으면 실행마다 시작 자리를 옮겨 모두 차례가 온다 */
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const seenIds = new Set<string>();
  for (let i = 0; i < 6; i++) for (const x of CR.plannedSlice(ids, 2, new Date(Date.UTC(2026, 11, 18, 0, i * 10)))) seenIds.add(x);
  check(seenIds.size === 5 && CR.plannedSlice(ids, 10, new Date()).length === 5 && CR.plannedSlice(ids, 2, new Date()).length === 2, `크론: 계정이 한도보다 많으면 돌아가며 모두 정한다 — ${[...seenIds].join('')}`);
  /* 검수 지적: 한도 안이어도 시간 예산이 앞에서 끊으면 늘 같은 앞 계정만 정하던 것 — 실행마다 시작 자리를 옮겨, 한 실행에 k 명만 정해도 2·⌈n/k⌉ 실행 안에 모두 */
  const BASE_SLOT = Math.floor(Date.UTC(2026, 11, 18) / 600_000);
  const starved: string[] = [];
  for (const n of [3, 6, 7, 50, 1000]) {
    const all = Array.from({ length: n }, (_, i) => `u${i}`);
    for (const k of [1, 2, 3, Math.max(1, Math.ceil(n / 3))]) {
      for (let off = 0; off < 40; off += 13) {
        const got = new Set<string>();
        const runs = 2 * Math.ceil(n / k);
        for (let r = 0; r < runs; r++) for (const x of CR.plannedSlice(all, 1000, new Date((BASE_SLOT + off + r) * 600_000)).slice(0, k)) got.add(x);
        if (got.size !== n) starved.push(`n${n}k${k}@${off}:${got.size}`);
      }
    }
  }
  check(starved.length === 0, `크론(예산 끊김): 앞 k 명만 정하는 실행이 이어져도 모두 차례가 온다 — ${starved.join(' ')}`);
  check(CR.plannedSlice(['a', 'b', 'c'], 1000, new Date(0))[0] !== CR.plannedSlice(['a', 'b', 'c'], 1000, new Date(600_000))[0], '크론: 한도 안이어도 실행마다 시작 계정이 바뀐다');
  /* 실제 크론 — 한 실행에 정하기 예산이 계정 하나 몫뿐이어도(느린 DB 흉내) 이어지는 실행에서 켠 계정 모두 정한다 */
  const slowIds: string[] = [];
  for (let i = 0; i < 4; i++) {
    const id = await seed({ coach: 'kang', start: { 1: hm(19) } });
    await week(id, '2026-12-21', [0]);
    slowIds.push(id);
  }
  const slowDb = new Proxy(db, {
    get(t, prop, recv) {
      if (prop !== 'user') return Reflect.get(t, prop, recv);
      const u = t.user;
      return new Proxy(u, { get: (ut, up, ur) => (up === 'findUnique' ? async (...a: unknown[]) => { await new Promise((r) => setTimeout(r, 40)); return (ut.findUnique as (...x: unknown[]) => unknown)(...a); } : Reflect.get(ut, up, ur)) });
    },
  }) as typeof db;
  /* 한 실행에 한 계정씩(예산 1ms) — 켠 계정 n 명이면 2n 실행 안에(그날 뉴욕 00:10 부터 10분마다, 시작 19:00 전에) */
  const optedN = await db.coachProfile.count({ where: { status: 'active', nudges: true, notify: { path: ['on'], equals: true } } });
  let slowRuns = 0;
  const slowPlanned: number[] = [];
  for (; slowRuns < 2 * optedN + 2 && !(await Promise.all(slowIds.map((id) => rowOf(id, 'kang-start:2026-12-21')))).every(Boolean); slowRuns++) {
    const sum = await CR.runCoachCron({ db: slowDb, now: () => new Date(Date.UTC(2026, 11, 21, 5, 10) + slowRuns * 600_000), push, shadow: false, batch: 50, users: 1000, budgetMs: 1 });
    slowPlanned.push(sum.users);
  }
  const slowRows = await Promise.all(slowIds.map((id) => rowOf(id, 'kang-start:2026-12-21')));
  check(
    slowRuns > 0 && slowRows.every(Boolean) && slowPlanned.every((x) => x >= 1),
    `크론(예산 끊김): 한 실행에 한 계정만 정해도 이어지는 실행에서 켠 계정 모두 오늘 후보를 정한다 — ${slowRows.map((x) => (x ? 'o' : 'x')).join('')} · 켠 계정 ${optedN} · 실행 ${slowRuns}`
  );

  const shadowUser = await seed({ coach: 'kang', start: { 0: hm(19) } });
  await week(shadowUser, '2026-12-14', [6]);
  await CR.handleCoachCron(req('Bearer s3cret'), 's3cret', { db, now: () => new Date('2026-12-20T13:00:00Z'), push, shadow: true, batch: 50, users: 1000 });
  await CR.handleCoachCron(req('Bearer s3cret'), 's3cret', { db, now: () => new Date('2026-12-21T00:21:00Z'), push, shadow: true, batch: 50, users: 1000 });
  const sr = await rowOf(shadowUser, 'kang-start:2026-12-20');
  check(sr?.status === 'suppressed' && sr.reason === 'shadow' && (await notesOf(shadowUser)).length === 0 && pushesTo(shadowUser).length === 0, '그림자 모드: 정하고 판정만 장부에 남기고 알림함 · 푸시는 만들지 않는다');
}

/* ─────────── 회원 지우기 · 운영 지표 · 바깥 요청 0 ─────────── */
{
  const victim = await seed({ coach: 'kang', start: { 3: hm(19) } });
  const keep = await seed({ coach: 'kang', start: { 3: hm(19) } });
  for (const id of [victim, keep]) {
    await week(id, MON, [2]);
    await PL.planUser(db, id, new Date('2026-12-16T13:00:00Z'));
  }
  await L.recordReply(db, { userId: victim, coach: 'kang', localDate: WED, timeZone: NY, reason: 'done', now: new Date('2026-12-16T13:30:00Z') });
  check((await db.coachNudge.count({ where: { userId: victim } })) === 2, '회원 지우기 전: 장부 줄 2');
  await DEL.deleteUserCompletely(victim);
  check((await db.coachNudge.count({ where: { userId: victim } })) === 0 && (await db.coachNudge.count({ where: { userId: keep } })) === 1, '회원 지우기: 그 사람의 장부 줄만 함께 지운다');

  const all = await db.coachNudge.findMany({ select: { kind: true, status: true, reason: true, dueAt: true, sentAt: true, expiresAt: true } });
  const sentish = all.filter((r) => (L.SENTISH as readonly string[]).includes(r.status));
  const outside = sentish.filter((r) => !r.sentAt || r.sentAt.getTime() < r.dueAt.getTime() || r.sentAt.getTime() >= r.expiresAt.getTime());
  check(sentish.length > 0 && outside.length === 0, `보낸 줄은 모두 보낼 때 이후 · 버릴 때 전에 집혔다(일찍 · 늦게 보낸 것 0) — ${JSON.stringify(outside)}`);
  const m = L.summarizeLedger(all);
  check(m.rows === all.length && m.modelCalls === 0, `지표: 줄 ${m.rows} · 자동 모델 호출 0`);
  check(['kang-start', 'park-return', 'park-week', 'choi-evening', 'weekly', 'pain', 'goal-day'].every((k) => (m.candidates[k] ?? 0) > 0), `지표: 종류마다 후보 수 — ${JSON.stringify(m.candidates)}`);
  check(['stale', 'coach-changed', 'paused', 'off', 'no-push', 'cap', 'general-push-today', 'stuck', 'no-start-time'].every((k) => (m.blocked[k] ?? 0) > 0), `지표: 막힌 까닭마다 — ${JSON.stringify(m.blocked)}`);
  check(m.latency.n > 0 && m.latency.p50Min !== null && m.latency.p50Min >= 0 && m.latency.p50Min <= 1 && (m.latency.p90Min ?? 0) >= m.latency.p50Min, `지표: 보낼 때 → 보낸 때(분) — ${JSON.stringify(m.latency)}`);
  check(m.off === all.filter((r) => r.reason === 'off').length && m.paused === all.filter((r) => r.reason === 'paused').length && m.off > 0 && m.paused > 0, '지표: 끄기 · 쉬기 수');
  check(m.replies.done >= 1 && m.replies.skip >= 1 && m.shadow >= 1, `지표: 답 · 그림자 — ${JSON.stringify(m.replies)} · ${m.shadow}`);
  const reasons = all.map((r) => r.reason ?? '').join(' ');
  check(!/[가-힣]|pain|shoulder/.test(reasons), '지표: 장부에는 까닭 코드만(본문 · 건강 글 없음)');
  check(netCalls.length === 0, `바깥 요청 0(푸시 제공자 · AI · 저장소) — ${netCalls.join(', ')}`);
}

await db.$disconnect();
await server.stop();
await pg.close();
console.log(failures.length ? `coach notify db: ${passed}개 통과, ${failures.length}개 실패` : `coach notify db: ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
