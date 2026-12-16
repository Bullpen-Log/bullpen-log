/**
 * COACH-V2-1216 서버 시험 바탕 — 실제 서버 동작(app/actions/coach-chat.ts)을 지어낸 계정 · 격리 DB · 가짜 제공자로 돌린다.
 * DB 는 격리 PGlite(연결 하나) 또는 scripts/coach-v2-pg.sh 가 띄운 임시 PostgreSQL(유닉스 소켓, 연결 여섯 — 겹친 쓰기 시험). 운영 DB · 실제 AI 에 닿지 않는다.
 */
import { execSync } from 'node:child_process';
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { PGlite } from '@electric-sql/pglite';
import { startMockProvider, routeSdkToMock } from './coach-first-reply-mock-provider.mts';

(globalThis as Record<string, unknown>).AsyncLocalStorage = AsyncLocalStorage;
const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
for (const k of Object.keys(process.env)) if (/SUPABASE/.test(k)) delete process.env[k];
export const provider = await startMockProvider();
routeSdkToMock(provider);

const schema = execSync('npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script', { encoding: 'utf8', env: { ...process.env }, stdio: ['ignore', 'pipe', 'ignore'] });
const pgSocket = process.env.AUDIT_PG_SOCKET;
const pgPort = Number(process.env.AUDIT_PG_PORT);
export const realPg = !!pgSocket;
const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
let stop = async () => {};
let adapter: InstanceType<typeof PrismaPg>;
if (pgSocket) {
  if (!pgSocket.startsWith('/') || !/coach-v2-pg\./.test(pgSocket)) throw new Error('refusing to run: AUDIT_PG_SOCKET must come from scripts/coach-v2-pg.sh');
  execSync(`psql -X --no-password --host '${pgSocket}' --port ${pgPort} --username coachaudit -d postgres -v ON_ERROR_STOP=1`, { input: schema, stdio: ['pipe', 'ignore', 'pipe'] });
  adapter = new PrismaPg({ host: pgSocket, port: pgPort, user: 'coachaudit', database: 'postgres', max: 6 });
} else {
  const pg = await PGlite.create();
  await pg.exec(schema);
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
  await server.start();
  const port = (server as unknown as { server: { address(): { port: number } } }).server.address().port;
  adapter = new PrismaPg({ connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`, max: 1 });
  stop = async () => server.stop();
}
export const raw = new PrismaClient({ adapter });
export const closeDb = async () => {
  await raw.$disconnect().catch(() => {});
  await stop().catch(() => {});
  await provider.close().catch(() => {});
};
/** 쓰기 트랜잭션이 시작되기 직전에 한 번 끼어든다 — 준비와 쓰기 사이의 다른 편집 · 철회 */
export const barrier: { beforeTx: (() => Promise<void>) | null } = { beforeTx: null };
(globalThis as Record<string, unknown>).prisma = new Proxy(raw, {
  get(target, prop, receiver) {
    if (prop !== '$transaction') return Reflect.get(target, prop, receiver);
    return async (fn: unknown, opts?: unknown) => {
      const f = barrier.beforeTx;
      barrier.beforeTx = null;
      if (f) await f();
      return (target.$transaction as (...x: unknown[]) => unknown)(fn, opts);
    };
  },
});
register('./coach-first-reply-loader.mjs', import.meta.url);
register('./coach-ux135-lab-loader.mjs', import.meta.url);

export const A = await import('@/app/actions/coach-chat');
const { confirmOf } = await import('@/lib/coach/card');
const { weekdayOf } = await import('@/lib/coach/week');
export const { shiftDateKey, toDateKey } = await import('@/lib/pitch-stats');
export const { dbDate, keyOfDbDate } = await import('@/lib/nutrition/days');
const { appNow } = await import('@/lib/clock');
const { COACH_AI_CONSENT_V } = await import('@/lib/coach/ai-consent');
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const { workUnitAsyncStorage } = await import('next/dist/server/app-render/work-unit-async-storage.external');

export function inLang<T>(lang: string, fn: () => Promise<T>): Promise<T> {
  return workUnitAsyncStorage.run({ type: 'request', headers: new Headers({ 'x-bp-lang': lang }) } as never, fn) as Promise<T>;
}
export const today = toDateKey(appNow());
export const day = (back: number) => shiftDateKey(today, -back);
const monday = shiftDateKey(today, -weekdayOf(today));
let seq = 0;
export async function asUser(id: string) {
  /* lib/dal.ts 와 같은 모양 — 코치 권한이 켜져 있으면 pilot */
  const u = await raw.user.findUnique({ where: { id } });
  const on = await raw.entitlement.count({ where: { userId: id, product: 'coach', revokedAt: null } });
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = u && { ...u, pilot: on > 0 };
}
export async function seedAthlete(o: { health?: boolean; style?: object; birth?: string } = {}): Promise<string> {
  seq += 1;
  const id = `v2-athlete-${seq}`;
  await raw.user.create({ data: { id, email: `v2-${seq}@test.invalid`, password: 'x', nickname: `V2-${seq}`, birthDate: new Date(`${o.birth ?? '2000-03-01'}T00:00:00Z`) } });
  await raw.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(Date.now() - 86_400_000) } });
  await raw.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: `${COACH_AI_CONSENT_V}/ko`, source: 'test' } });
  if (o.health !== false) await raw.analysisConsent.create({ data: { userId: id, purpose: 'health', version: HEALTH_CONSENT.version, source: 'test' } });
  await raw.coachProfile.create({ data: { userId: id, status: 'active', answers: { priority: 'velocity', role: 'starter' }, ...(o.style ? { style: { v: 1, ...o.style } } : {}) } });
  const slots = Array.from({ length: 7 }, (_, i) => ({ date: shiftDateKey(monday, i), items: [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }], reasons: [], owner: 'coach', rule: 'none', rank: 'none' }));
  await raw.coachWeek.create({ data: { userId: id, weekStart: dbDate(monday), slots, fingerprint: 'test' } });
  await asUser(id);
  return id;
}
export const log = (userId: string, back: number, sessionType: string, pitchCount: number, o: object = {}) =>
  raw.pitchLog.create({ data: { userId, date: dbDate(day(back)), sessionType, pitchCount, intensity: 7, effortPct: 70, ...o } });
/** 합성 계정 A — 어제 불펜 P1 30구 · 캐치볼 P2 12구, 여드레 전 불펜 P3 28구 */
export async function seedA(o: Parameters<typeof seedAthlete>[0] = {}) {
  const id = await seedAthlete(o);
  const p1 = await log(id, 1, '불펜', 30);
  const p2 = await log(id, 1, '캐치볼', 12);
  const p3 = await log(id, 8, '불펜', 28);
  const main = await mainOf();
  return { id, p1, p2, p3, main };
}
export async function mainOf(lang = 'ko'): Promise<string> {
  const r = await inLang(lang, () => A.loadCoachThreads());
  if (!r.ok) throw new Error(r.error);
  return r.mainId;
}
export const CAPS = ['view', 'receipt'];
export const sendTo = (threadId: string, text: string, o: { lang?: string; caps?: string[] | null; requestId?: string; newThread?: boolean } = {}) =>
  inLang(o.lang ?? 'ko', () =>
    A.sendCoachMessage(text, null, { threadId, requestId: o.requestId ?? randomUUID(), newThread: o.newThread ?? false, ...(o.caps === null ? {} : { caps: o.caps ?? CAPS }) })
  );
export type Sent = Awaited<ReturnType<typeof A.sendCoachMessage>>;
export const cardsOf = (r: Sent) => ('cards' in r ? r.cards : []);
export const replyOf = (r: Sent) => ('reply' in r ? r.reply : null);
export const idOf = (r: Sent) => ('messageId' in r ? r.messageId : '');
/** 지금 앱처럼 누른다 — 대화를 다시 읽어 받은 확인 표와 그린 앞뒤 값을 함께 보낸다(native/src/app/coach-chat.tsx CardView) */
export async function tap(messageId: string, cardId: string, lang = 'ko') {
  const at = await raw.coachMessage.findUnique({ where: { id: messageId }, select: { threadId: true } });
  const t = (at?.threadId ? await inLang(lang, () => A.loadCoachThread(at.threadId!)) : null) as { ok?: boolean; messages?: { id: string; cards: Parameters<typeof confirmOf>[0][] }[] } | null;
  const card = t?.messages?.find((m) => m.id === messageId)?.cards.find((c) => (c as { id?: string }).id === cardId);
  return inLang(lang, () => A.applyCoachCard(messageId, cardId, card ? confirmOf(card) : undefined));
}
export const tool = (name: string, input: unknown) => ({ kind: 'tool' as const, name, input });
export const say = (text: string) => ({ kind: 'text' as const, text });
export const countOf = async (id: string) => (await raw.pitchLog.findUnique({ where: { id }, select: { pitchCount: true } }))?.pitchCount ?? null;
/** 모델에 간 글 전부(요청 본문) */
export const sentToModel = () => JSON.stringify(provider.requests.map((r) => r.body));
