/**
 * COACH-AUDIT-FIX-DEC11 11 — 코치 카드 실행 나누기(lib/coach/card-ops.ts prepareCardOp → write(tx) → after) 시험.
 * 격리 PGlite(지어낸 계정)에서 실제 준비 · 쓰기 · 뒤일을 돌린다. 운영 DB 에 닿지 않는다(DB 주소가 127.0.0.1 이 아니면 시작하지 않는다).
 * 도구마다:
 *  - prepare: 관련 표가 그대로 · 공유 Prisma 쓰기 없음 · 화면 다시 그리기 없음
 *  - write(tx): 받은 tx 로만 쓴다 — 그 안에서 공유 Prisma 를 부르면 실패(연결 하나뿐이라 빌리면 멈춘다). 되돌린 tx 는 아무것도 안 남긴다
 *  - after 없이도 커밋된 줄이 맞다 · after 는 커밋 뒤의 일(화면 다시 그리기)만
 *  - 오류 글은 예전 서버 동작의 글 그대로
 *  - 오늘 운동 다시 짜기(change_today 의 운동량 · 종류, change_week)는 예전처럼 차례로(저장 → 다시 짜기) 한 것과 같은 일정 · 같은 주 틀
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-card-ops-selftest.mts
 */
import { execSync } from 'node:child_process';
import { register } from 'node:module';
import { AsyncLocalStorage } from 'node:async_hooks';
import { PGlite } from '@electric-sql/pglite';
/* 요청 언어(x-bp-lang)를 흉내 내려면 next 내부가 처음 불리기 전에 있어야 한다 */
(globalThis as Record<string, unknown>).AsyncLocalStorage ??= AsyncLocalStorage;

const FAKE_DB = 'postgresql://none@127.0.0.1:1/none';
process.env.DATABASE_URL = FAKE_DB;
process.env.DIRECT_URL = FAKE_DB;
for (const k of Object.keys(process.env)) if (/SUPABASE|ANTHROPIC/.test(k)) delete process.env[k];

const schema = execSync('npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script', { encoding: 'utf8', env: { ...process.env }, stdio: ['ignore', 'pipe', 'ignore'] });
const pg = await PGlite.create();
await pg.exec(schema);
const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
await server.start();
const port = (server as unknown as { server: { address(): { port: number } } }).server.address().port;
const dbUrl = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
for (const u of [dbUrl, process.env.DATABASE_URL]) if (new URL(u).hostname !== '127.0.0.1') throw new Error(`refusing to run: ${new URL(u).hostname} is not local`);
const { PrismaClient, Prisma } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
/* 연결 하나 — 울타리 tx 가 쥔 채 공유 Prisma 를 부르면 연결을 못 얻어 멈춘다(운영의 연결 8개가 모두 울타리에 있을 때와 같은 꼴) */
const raw = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl, max: 1 }) });

/*
 * 단계 표시 — prepare · write · after 안에서 공유 Prisma(globalThis.prisma)를 지킨다.
 * prepare: 쓰기 · 트랜잭션 금지(읽기는 됨). write: 공유 Prisma 자체 금지(받은 tx 만). after: 제한 없음.
 */
type Phase = 'prepare' | 'write' | 'after';
const phase = new AsyncLocalStorage<Phase>();
const violations: string[] = [];
const WRITES = /^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany|\$executeRaw|\$executeRawUnsafe|\$transaction)$/;
function guarded<T extends object>(client: T): T {
  return new Proxy(client, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      const p = phase.getStore();
      if (!p || p === 'after' || typeof prop !== 'string') return v;
      if (p === 'write' && (typeof v === 'function' || (v && typeof v === 'object'))) {
        violations.push(`write 가 공유 Prisma 를 불렀다: ${prop}`);
        throw new Error(`shared prisma inside write: ${prop}`);
      }
      if (p === 'prepare' && prop.startsWith('$') && WRITES.test(prop)) {
        violations.push(`prepare 가 썼다: ${prop}`);
        throw new Error(`write inside prepare: ${prop}`);
      }
      if (p === 'prepare' && v && typeof v === 'object' && !prop.startsWith('$'))
        return new Proxy(v as object, {
          get(m, op, r) {
            const fn = Reflect.get(m, op, r);
            if (typeof op === 'string' && WRITES.test(op)) {
              violations.push(`prepare 가 썼다: ${prop}.${op}`);
              throw new Error(`write inside prepare: ${prop}.${op}`);
            }
            return fn;
          },
        });
      return v;
    },
  });
}
(globalThis as Record<string, unknown>).prisma = guarded(raw);

/* 화면 다시 그리기 기록 — 어느 단계에서 불렀나(next/cache 흉내를 이 시험 것으로 덮는다) */
const revalidated: [Phase | null, ...unknown[]][] = [];
(globalThis as Record<string, unknown>).__cardOpsLog = (k: string, a: unknown[]) => revalidated.push([phase.getStore() ?? null, k, ...a]);
const cacheStub = `const log = (k, a) => globalThis.__cardOpsLog?.(k, a);
export const revalidatePath = (...a) => log('path', a);
export const revalidateTag = (...a) => log('tag', a);
export const updateTag = (...a) => log('tag', a);
export const refresh = () => {};
export const unstable_noStore = () => {};
export const cacheLife = () => {};
export const cacheTag = () => {};
export const unstable_cache = (fn) => fn;`;
register('./coach-first-reply-loader.mjs', import.meta.url);
register(
  'data:text/javascript,' +
    encodeURIComponent(
      `export async function resolve(s, c, n) { if (s === 'next/cache') return { url: ${JSON.stringify('data:text/javascript,' + encodeURIComponent(cacheStub))}, shortCircuit: true }; return n(s, c); }`
    )
);

const Ops = await import('@/lib/coach/card-ops');
const { cardCopyOf } = await import('@/lib/coach/card-copy');
const { copyOf } = await import('@/lib/coach/server-copy');
const { appNow } = await import('@/lib/clock');
const { shiftDateKey, toDateKey } = await import('@/lib/pitch-stats');
const { dbDate } = await import('@/lib/nutrition/days');
const { weekdayOf } = await import('@/lib/coach/week');
const { COACH_AI_CONSENT_V } = await import('@/lib/coach/ai-consent');
const { HEALTH_CONSENT } = await import('@/lib/health-consent');
const { applyAdjust } = await import('@/lib/coach/adjust');
const { ARMCARE_MUSCLES } = await import('@/lib/armcare/anatomy');
const Coach = await import('@/app/actions/coach');
const Sync = await import('@/lib/coach/today-sync');
const { isRedirectError } = await import('next/dist/client/components/redirect-error');

let passed = 0;
const failures: string[] = [];
const check = (ok: unknown, what: string) => (ok ? (passed += 1) : failures.push(what));
const only = new Set(process.argv.slice(2));
const run = (name: string) => only.size === 0 || only.has(name);

// The week preview needs a later training day in this week, even when CI runs on Sunday.
const fixtureNow = Date.parse('2026-12-16T04:00:00Z');
(globalThis as { __bpNow?: () => number }).__bpNow = () => fixtureNow;
const today = toDateKey(appNow());
const monday = shiftDateKey(today, -weekdayOf(today));
const E = cardCopyOf('ko').errors;
const EN = cardCopyOf('en').errors;

/* ─── 지어낸 운동 라이브러리(모든 계정이 같이 쓴다) ─── */
const lib = (title: string, category: string, extra: Record<string, unknown> = {}) =>
  raw.exerciseVideo.create({ data: { title, category, description: '시험 운동', equipment: [], bodyParts: [], sets: 3, reps: 8, restSeconds: 60, ...extra } });
const [squat, bench] = [await lib('시험 스쿼트', '하체 스트렝스', { movementPattern: '스쿼트', bodyParts: ['하체'] }), await lib('시험 푸시업', '상체 스트렝스', { movementPattern: '밀기', bodyParts: ['가슴'] })];
await lib('시험 런지', '하체 스트렝스', { movementPattern: '런지', bodyParts: ['하체'] });
await lib('시험 힙힌지', '하체 스트렝스', { movementPattern: '힌지', bodyParts: ['하체'] });
await lib('시험 로우', '상체 스트렝스', { movementPattern: '당기기', bodyParts: ['등'] });
await lib('시험 플랭크', '코어', { holdSeconds: 30, reps: null });
await lib('시험 데드버그', '코어');
await lib('시험 고관절 열기', '모빌리티', { intensity: '낮음' });
await lib('시험 점프', '파워', { movementPattern: '점프' });
await lib('시험 팔 돌리기', '워밍업', { intensity: '낮음' });
const muscle = ARMCARE_MUSCLES[0].name;
await lib('시험 외회전', '암케어', { intensity: '낮음', targetMuscles: [muscle] });
await lib('시험 Y 레이즈', '암케어', { intensity: '낮음', targetMuscles: [ARMCARE_MUSCLES[1]?.name ?? muscle] });

/* ─── 지어낸 계정 ─── */
let seq = 0;
type SeedOpt = { checkin?: boolean; role?: 'ADMIN' | 'USER'; birth?: string; owned?: string[]; coachDays?: boolean };
async function seedUser(o: SeedOpt = {}) {
  seq += 1;
  const id = `card-ops-${seq}`;
  await raw.user.create({
    data: {
      id,
      email: `card-ops-${seq}@test.invalid`,
      password: 'x',
      nickname: `OPS-${seq}`,
      role: o.role ?? 'ADMIN',
      birthDate: new Date(o.birth ?? '2000-03-01T00:00:00Z'),
      trainingSetupAt: new Date(),
      throwingHand: '오른손',
      trainingLevel: '중급',
      ownedEquipment: o.owned ?? [],
    },
  });
  await raw.entitlement.create({ data: { userId: id, product: 'coach', source: 'test', startsAt: new Date(fixtureNow - 86_400_000) } });
  await raw.analysisConsent.create({ data: { userId: id, purpose: 'coachAi', version: `${COACH_AI_CONSENT_V}/ko`, source: 'test' } });
  await raw.analysisConsent.create({ data: { userId: id, purpose: 'health', version: HEALTH_CONSENT.version, source: 'test' } });
  await raw.coachProfile.create({
    data: { userId: id, status: 'active', answers: { priority: 'velocity', role: 'starter', ...(o.coachDays ? { days: [0, 1, 2, 3, 4, 5], minutes: 60 } : {}) } },
  });
  const slots = Array.from({ length: 7 }, (_, i) => ({
    date: shiftDateKey(monday, i),
    items: [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }],
    reasons: [],
    owner: 'coach',
    rule: 'none',
    rank: 'none',
  }));
  await raw.coachWeek.create({ data: { userId: id, weekStart: dbDate(monday), slots, fingerprint: 'test' } });
  if (o.checkin !== false)
    await raw.dailyCheckin.create({ data: { userId: id, date: dbDate(today), shoulder: '정상', elbow: '정상', condition: 7, sleep: '보통', sleepQuality: 4, preferredParts: [] } });
  /* 로그인 사용자 모양(lib/dal.ts) — 시험은 DB 줄에 빠진 칸만 채운다 */
  const user = { ...(await raw.user.findUniqueOrThrow({ where: { id } })), pilot: false, nutritionProfile: null } as unknown as Parameters<typeof Ops.prepareCardOp>[0];
  (globalThis as Record<string, unknown>).__coachFirstReplyUser = user;
  return user;
}
type User = Awaited<ReturnType<typeof seedUser>>;

/** 한 계정의 관련 줄 전부(쓰기가 있었는지 견준다) */
async function snap(userId: string): Promise<string> {
  const where = { where: { userId } };
  const rows = {
    user: await raw.user.findUnique({ where: { id: userId } }),
    setup: await raw.dailyTrainingSetup.findMany(where),
    checkin: await raw.dailyCheckin.findMany(where),
    events: await raw.calendarEvent.findMany({ ...where, orderBy: { id: 'asc' } }),
    week: await raw.coachWeek.findMany(where),
    armcare: await raw.dailyArmcare.findMany(where),
    programs: await raw.userTrainingProgram.findMany(where),
    logs: await raw.userExerciseLog.findMany({ ...where, orderBy: [{ exerciseId: 'asc' }, { date: 'asc' }] }),
    sessions: await raw.trainingSession.findMany(where),
  };
  return JSON.stringify(rows);
}

class Rollback extends Error {
  out: unknown;
  constructor(out: unknown) {
    super('rollback');
    this.out = out;
  }
}
type Op = Awaited<ReturnType<typeof Ops.prepareCardOp>>;
type Written = { ok: true } | { error: string };
const prepare = (user: User, tool: string, args: Record<string, unknown>, locale: 'ko' | 'en' = 'ko'): Promise<Op> =>
  phase.run('prepare', () => Ops.prepareCardOp(user, tool, args, locale));
/** write 를 돌린 뒤 tx 안에서 inside 를 보고 되돌린다 */
async function writeRolledBack(op: Exclude<Op, { error: string }>, inside?: (tx: Parameters<Parameters<typeof raw.$transaction>[0]>[0]) => Promise<unknown>) {
  let seen: unknown = null;
  const out = await raw
    .$transaction(async (tx) => {
      const r = await phase.run('write', () => op.write(tx));
      seen = inside ? await inside(tx) : null;
      throw new Rollback(r);
    })
    .catch((e: unknown) => {
      if (e instanceof Rollback) return e.out as Written;
      throw e;
    });
  return { out, seen };
}

type Case = {
  label: string;
  user: User;
  tool: string;
  args: Record<string, unknown>;
  locale?: 'ko' | 'en';
  prepareError?: string;
  writeError?: string;
  /** 커밋된 줄(또는 tx 안)이 기대대로인가 */
  verify?: (db: Pick<typeof raw, 'calendarEvent' | 'dailyCheckin' | 'user' | 'dailyArmcare' | 'userTrainingProgram' | 'dailyTrainingSetup' | 'userExerciseLog' | 'coachWeek'>) => Promise<boolean>;
  /** after 가 다시 그려야 할 화면 */
  paths?: string[];
};
async function exercise(c: Case) {
  const before = await snap(c.user.id);
  const v0 = violations.length;
  revalidated.length = 0;
  const op = await prepare(c.user, c.tool, c.args, c.locale);
  check((await snap(c.user.id)) === before, `${c.label}: prepare 는 DB 를 바꾸지 않음`);
  check(revalidated.length === 0, `${c.label}: prepare 는 화면을 다시 그리지 않음 ${JSON.stringify(revalidated)}`);
  if ('error' in op) {
    check(op.error === c.prepareError, `${c.label}: 준비 오류 글 — ${op.error} (기대 ${c.prepareError})`);
    check(violations.length === v0, `${c.label}: 공유 Prisma 위반 없음 ${violations.slice(v0).join(' · ')}`);
    return;
  }
  check(c.prepareError === undefined, `${c.label}: 준비 오류가 와야 함(${c.prepareError}) — 준비됨`);
  const { out, seen } = await writeRolledBack(op, c.verify);
  check((await snap(c.user.id)) === before, `${c.label}: 되돌린 write 는 아무것도 안 남김`);
  check(revalidated.length === 0, `${c.label}: write 는 화면을 다시 그리지 않음 ${JSON.stringify(revalidated)}`);
  if (c.writeError !== undefined) {
    check('error' in out && out.error === c.writeError, `${c.label}: 쓰기 오류 글 — ${JSON.stringify(out)} (기대 ${c.writeError})`);
    check(violations.length === v0, `${c.label}: 공유 Prisma 위반 없음 ${violations.slice(v0).join(' · ')}`);
    return;
  }
  check('ok' in out, `${c.label}: write 결과 ok — ${JSON.stringify(out)}`);
  if (c.verify) check(seen === true, `${c.label}: tx 안에서 바뀐 줄이 보임`);
  /* 다시 준비해 커밋 — after 없이도 줄이 맞아야 한다 */
  const op2 = await prepare(c.user, c.tool, c.args, c.locale);
  if ('error' in op2) {
    check(false, `${c.label}: 다시 준비 실패 ${op2.error}`);
    return;
  }
  const committed = await raw.$transaction((tx) => phase.run('write', () => op2.write(tx)));
  check('ok' in committed, `${c.label}: 커밋된 write ok — ${JSON.stringify(committed)}`);
  if (c.verify) check((await c.verify(raw)) === true, `${c.label}: after 없이 커밋된 줄이 맞음`);
  check(revalidated.length === 0, `${c.label}: 커밋까지 화면 다시 그리기 없음`);
  await phase.run('after', () => op2.after());
  for (const p of c.paths ?? []) check(revalidated.some(([ph, k, path]) => ph === 'after' && k === 'path' && path === p), `${c.label}: after 가 ${p} 를 다시 그림 ${JSON.stringify(revalidated)}`);
  check(violations.length === v0, `${c.label}: 공유 Prisma 위반 없음 ${violations.slice(v0).join(' · ')}`);
}

const planRow = (db: Pick<typeof raw, 'dailyTrainingSetup'>, userId: string) =>
  db.dailyTrainingSetup.findUnique({ where: { userId_date: { userId, date: dbDate(today) } }, select: { plan: true } });
const weekRow = (db: Pick<typeof raw, 'coachWeek'>, userId: string) =>
  db.coachWeek.findUnique({ where: { userId_weekStart: { userId, weekStart: dbDate(monday) } }, select: { slots: true } });
const seedPlan = async (userId: string, ids: string[]) => {
  await raw.dailyTrainingSetup.upsert({
    where: { userId_date: { userId, date: dbDate(today) } },
    update: {},
    create: {
      userId,
      date: dbDate(today),
      availableEquipment: [],
      plan: { version: 1, theme: { key: 'upper', label: '시험', reason: '시험' }, goal: null, picks: ids.map((exerciseId) => ({ exerciseId, slot: 'main' })), requestedMinutes: 45, minutes: 45, estimatedMinutes: 35 },
    },
  });
  for (const exerciseId of ids) await raw.userExerciseLog.create({ data: { userId, exerciseId, date: dbDate(today), completed: true } });
};

/* ─── 달력 ─── */
if (run('calendar')) {
  const u = await seedUser();
  const add = { kind: 'add', date: shiftDateKey(today, 2), title: '시험 연습경기', time: '18:00' };
  await exercise({
    label: '달력 더하기',
    user: u,
    tool: 'calendar',
    args: add,
    verify: async (db) => (await db.calendarEvent.findMany({ where: { userId: u.id } })).some((e) => e.title === '시험 연습경기' && e.time === '18:00'),
    paths: ['/'],
  });
  await exercise({ label: '달력 지난 날', user: u, tool: 'calendar', args: { ...add, date: shiftDateKey(today, -1) }, prepareError: E.pastDay });
  await exercise({ label: '달력 지난 날(en)', user: u, tool: 'calendar', args: { ...add, date: shiftDateKey(today, -1) }, locale: 'en', prepareError: EN.pastDay });
  const ev = await raw.calendarEvent.create({ data: { userId: u.id, date: dbDate(shiftDateKey(today, 3)), title: '옛 일정', time: '09:00', memo: '메모 그대로', remindMin: 30 } });
  await exercise({
    label: '달력 바꾸기(메모 · 알림 그대로)',
    user: u,
    tool: 'calendar',
    args: { kind: 'edit', id: ev.id, date: shiftDateKey(today, 4), title: '바꾼 일정', time: '10:00' },
    verify: async (db) => {
      const r = await db.calendarEvent.findUnique({ where: { id: ev.id } });
      return r?.title === '바꾼 일정' && r.memo === '메모 그대로' && r.remindMin === 30 && r.time === '10:00';
    },
    paths: ['/'],
  });
  await exercise({ label: '달력 바꾸기 — 없는 일정', user: u, tool: 'calendar', args: { kind: 'edit', id: 'missing', date: shiftDateKey(today, 4), title: 'x', time: null }, prepareError: E.eventMissing });
  await exercise({
    label: '달력 지우기',
    user: u,
    tool: 'calendar',
    args: { kind: 'delete', id: ev.id },
    verify: async (db) => (await db.calendarEvent.count({ where: { id: ev.id } })) === 0,
    paths: ['/'],
  });
  const plain = await seedUser({ role: 'USER' });
  await exercise({ label: '달력 — 쓸 수 없는 계정', user: plain, tool: 'calendar', args: add, prepareError: E.unavailable });
}

/* ─── 등판 답 ─── */
if (run('throw')) {
  const u = await seedUser();
  await exercise({
    label: '등판 답',
    user: u,
    tool: 'throw_plan',
    args: { answer: '오늘 불펜' },
    verify: async (db) => (await db.dailyCheckin.findFirst({ where: { userId: u.id, date: dbDate(today) } }))?.throwPlan === '오늘 불펜',
    paths: ['/videos', '/training', '/today', '/nutrition', '/'],
  });
  const none = await seedUser({ checkin: false });
  await exercise({ label: '등판 답 — 체크인 없음', user: none, tool: 'throw_plan', args: { answer: '오늘 불펜' }, writeError: '오늘 체크인을 먼저 남기면 저장돼요.' });
}

/* ─── 트레이닝 설정 ─── */
if (run('settings')) {
  const u = await seedUser({ owned: ['맨몸', '덤벨'] });
  await exercise({
    label: '경력',
    user: u,
    tool: 'training_settings',
    args: { kind: 'level', value: '상급' },
    verify: async (db) => (await db.user.findUnique({ where: { id: u.id } }))?.trainingLevel === '상급',
    paths: ['/today', '/training'],
  });
  await exercise({ label: '경력 — 목록 밖', user: u, tool: 'training_settings', args: { kind: 'level', value: '전설' }, prepareError: '경력을 골라 주세요.' });
  await exercise({
    label: '장비 더하기',
    user: u,
    tool: 'training_settings',
    args: { kind: 'add_equipment', value: '바벨' },
    verify: async (db) => {
      const owned = (await db.user.findUnique({ where: { id: u.id } }))?.ownedEquipment ?? [];
      return owned.includes('바벨') && owned.includes('덤벨');
    },
    paths: ['/today', '/training'],
  });
  await exercise({
    label: '장비 빼기',
    user: u,
    tool: 'training_settings',
    args: { kind: 'remove_equipment', value: '덤벨' },
    verify: async (db) => !((await db.user.findUnique({ where: { id: u.id } }))?.ownedEquipment ?? []).includes('덤벨'),
  });
  const bare = await seedUser({ owned: [] });
  await exercise({ label: '장비 — 고른 적 없음', user: bare, tool: 'training_settings', args: { kind: 'add_equipment', value: '바벨' }, prepareError: E.pickEquipment });
}

/* ─── 암케어 ─── */
if (run('armcare')) {
  const u = await seedUser();
  for (const [suffix, m] of [['외회전', '극하근'], ['견갑', '하부 승모근'], ['전완', '손목 굴곡근'], ['내회전', '견갑하근']]) {
    for (const tier of ['강화', '보통', '회복']) {
      await lib(tier + ' 시험 ' + suffix, '암케어', {
        targetMuscles: [m], armcareTier: tier,
        intensity: tier === '회복' ? '낮음' : '중간', equipment: tier === '강화' ? ['케이블'] : ['밴드'],
      });
    }
  }
  await exercise({
    label: '옛 암케어 생성 카드 차단',
    user: u, tool: 'armcare_today', args: {}, prepareError: E.cannotRun,
  });
  const slow = await lib('긴 회복 시험', '암케어', {
    targetMuscles: ['극하근'], armcareTier: '회복', intensity: '낮음', equipment: ['밴드'], reps: null, holdSeconds: 1080,
  });
  const { prepareArmcareRoutine } = await import('@/lib/armcare/routine-op');
  const { loadArmcareToday } = await import('@/lib/armcare/today');
  const { loadArmcarePlay } = await import('@/lib/armcare/play-load');
  const { runTxOp } = await import('@/lib/tx-op');
  const gear = ['밴드', '덤벨', '케이블', '벤치'];
  const build = (choice: 'strength' | 'light' | 'recovery', equipment = gear) =>
    prepareArmcareRoutine(u, { choice, equipment, dateKey: today });
  check('error' in await prepareArmcareRoutine(u, null), '코치나 옛 앱이 단계를 생략할 수 없음');
  check('error' in await build('light', []), '장비 미등록 차단');
  check('error' in await build('strength', gear.slice(0, 3)), '벤치 누락 차단');
  check('error' in await build('strength', gear.filter((g) => g !== '케이블')), '케이블 누락 차단');
  check('error' in await build('recovery', ['밴드']), '회복 덤벨 누락 차단');
  check('error' in await prepareArmcareRoutine(u, { choice: 'light', equipment: gear, dateKey: '2000-01-01' }), '지난 날짜의 요청 차단');
  const checkinKey = { userId: u.id, date: dbDate(today) };
  const updateCondition = (condition: number) => raw.dailyCheckin.updateMany({ where: checkinKey, data: { condition } });
  const addPitch = (pitchCount: number, intensity: number) =>
    raw.pitchLog.create({ data: { ...checkinKey, pitchCount, intensity, effortPct: intensity * 10, sessionType: '캐치볼' } });
  await updateCondition(3);
  check('error' in await build('strength') && !('error' in await build('light')) && !('error' in await build('recovery')), '3점은 강화 제외, 보통·회복 허용');
  await updateCondition(4);
  const lightThrow = await addPitch(25, 6);
  check(!('error' in await build('strength')) && !('error' in await build('light', gear.slice(0, 2))), '4점부터 중간 투구 후 강화와 보통 허용');
  await updateCondition(5);
  check(!('error' in await build('strength')), '5점은 중간 투구 후에도 강화 가능');
  const hardThrow = await addPitch(3, 8);
  check('error' in await build('strength') && !('error' in await build('light')) && !('error' in await build('recovery')), '최고 강도 80%면 강화 차단, 보통·회복 허용');
  await raw.pitchLog.deleteMany({ where: { id: { in: [lightThrow.id, hardThrow.id] } } });
  await updateCondition(7);
  const first35 = await addPitch(35, 7);
  const at35 = await loadArmcareToday(u, appNow());
  check(at35.creation.kind === 'strength' && !('error' in await build('strength')) &&
    !('error' in await build('light')) && !('error' in await build('recovery')), '성인 7점·강도 7·35구는 세 단계 모두 허용');
  const prepared = async (kind: 'strength' | 'light' | 'recovery') => {
    const op = await build(kind);
    if ('error' in op) throw new Error(op.error);
    return op;
  };
  const delayedPitch = await prepared('strength');
  const oneMore = await addPitch(1, 7);
  check('error' in await runTxOp(delayedPitch), '투구량이 바뀌면 단계 상한이 같아도 늦은 저장 차단');
  const at36 = await loadArmcareToday(u, appNow());
  check(at36.creation.kind === 'strength' && !('error' in await build('strength')) &&
    !('error' in await build('light')) && !('error' in await build('recovery')), '성인 강도 70%에서는 36구가 돼도 투구량만으로 선택을 제한하지 않음');
  await raw.pitchLog.deleteMany({ where: { id: { in: [first35.id, oneMore.id] } } });
  const early = await prepared('strength');
  const later = await prepared('light');
  check('ok' in await runTxOp(later) && 'error' in await runTxOp(early) &&
    (await loadArmcareToday(u, appNow())).routine?.kind === 'light', '첫 생성이 겹쳐도 늦은 저장은 실패');
  const oldRevision = (await loadArmcareToday(u, appNow())).revision;
  const delayed = await prepared('strength');
  check('ok' in await runTxOp(await prepared('recovery')) && 'error' in await runTxOp(delayed) &&
    (await loadArmcareToday(u, appNow())).routine?.kind === 'recovery', '기존 루틴 늦은 저장은 최신 회복 선택 보존');
  check('error' in await prepareArmcareRoutine(u, { choice: 'light', equipment: gear, dateKey: today, revision: oldRevision }),
    '이전 화면에서 보낸 재생성 거절');
  const { cancelArmcareRoutine } = await import('@/app/actions/armcare');
  check('error' in await cancelArmcareRoutine({ dateKey: today, revision: oldRevision }), '오래된 취소 요청 차단');
  for (const choice of ['light', 'recovery', 'strength'] as const) {
    const op = await build(choice, choice === 'strength' ? gear : gear.slice(0, 2));
    if ('error' in op) throw new Error(choice + ' ' + op.error);
    await runTxOp(op);
    const saved = await loadArmcareToday(u, appNow());
    if (choice === 'recovery' && saved.routine) {
      const planIds = saved.routine.items.map(it => it.exerciseId);
      check(saved.routine.estimatedMinutes <= 18 && !planIds.includes(slow.id), '남은 시간보다 긴 운동 제외');
      const { armcareSwapOptions, replaceArmcareExercise } = await import('@/app/actions/armcare');
      const input = { dateKey: today, planIds, fromId: planIds[0] };
      const options = await armcareSwapOptions(input);
      check('picks' in options && options.picks.length > 0 && !options.picks.some(p => p.id === slow.id), '회복 시간 초과 교체 후보 제외');
      check('error' in await replaceArmcareExercise({ ...input, toId: slow.id }), '교체 직접 요청도 시간 초과 차단');
      if ('picks' in options && options.picks.length) {
        const swap = { ...input, toId: options.picks[0].id };
        check('item' in await replaceArmcareExercise(swap) && 'item' in await replaceArmcareExercise(swap), '시간 안에 드는 운동 교체와 재전송');
      }
    }
    check(saved.routine?.kind === choice && saved.equipment.length === (choice === 'strength' ? 4 : 2), choice + ' 선택과 장비 저장');
  }
  const before = await loadArmcarePlay(u, 'today', today);
  if (!before.ok || !before.items.length) throw new Error('강화 루틴 첫 재생 실패');
  const priorExercise = before.items.find(it => it.exercise.title === '강화 시험 외회전')!.exercise.id;
  // 강화 수행일은 해당 날짜 계획의 목표 세트 중 절반 이상을 마친 날만 센다.
  const priorLoad = async (offset: number, sets = 2) => {
    const date = dbDate(shiftDateKey(today, -offset));
    const plan = { version: 2, kind: 'strength', generation: 'test', items: [{ exerciseId: priorExercise, sets: 4 }],
      strengthTarget: 4, strengthProgress: { [priorExercise]: sets } };
    await raw.dailyArmcare.upsert({ where: { userId_date: { userId: u.id, date } }, create: { userId: u.id, date, plan }, update: { plan } });
    await raw.userExerciseLog.create({ data: { userId: u.id, exerciseId: priorExercise, date, completed: true, setsDone: sets } });
  };
  await priorLoad(1);
  const secondDay = await loadArmcareToday(u, appNow());
  check(secondDay.creation.kind === 'strength' && 'ok' in await runTxOp(await prepared('strength')) &&
    (await loadArmcarePlay(u, 'today', today)).ok, '7점이면 전날 강화 후에도 강화 저장과 재생 허용');
  const pendingSecond = await prepared('strength');
  await priorLoad(2, 1);
  check((await loadArmcareToday(u, appNow())).creation.kind === 'strength', '목표 4세트 중 1세트만 한 날은 강화일에서 제외');
  await raw.userExerciseLog.deleteMany({ where: { userId: u.id, exerciseId: priorExercise, date: dbDate(shiftDateKey(today, -2)) } });
  await priorLoad(2);
  const thirdDay = await loadArmcareToday(u, appNow());
  check(thirdDay.creation.kind === 'light' && !thirdDay.candidates.some(ex => ex.armcareTier === '강화') &&
    'error' in await build('strength') && 'error' in await runTxOp(pendingSecond) &&
    !(await loadArmcarePlay(u, 'today', today)).ok, '이틀 연속 기록이 들어오면 강화 생성·지연 저장·재생 차단');
  check('ok' in await runTxOp(await prepared('light')), '이틀 연속 강화 후 보통 저장 가능');
  const normalPlay = await loadArmcarePlay(u, 'today', today);
  check(normalPlay.ok && normalPlay.items.length > 0 && normalPlay.items.every(it => !it.exercise.title.startsWith('강화 시험')),
    '이력이 상한인 날 보통 루틴에서 강화 동작 제외');
  await raw.userExerciseLog.deleteMany({ where: { userId: u.id, exerciseId: priorExercise, date: { lt: dbDate(today) } } });
  // 7일 전은 한도에서 빠지고 직전 6일만 오늘과 합산한다. 어제와 그제의 연속 제한과 분리해 검증한다.
  for (const offset of [7, 6, 4, 2, 1]) await priorLoad(offset);
  const atLimit = await loadArmcareToday(u, appNow());
  check(atLimit.creation.kind === 'light' && atLimit.creation.excludeStrength && atLimit.creation.reason.includes('4회') &&
    'error' in await build('strength') && !('error' in await build('light')) && !('error' in await build('recovery')),
    '직전 6일 중 부하 4일이면 보통·회복만 허용');
  await raw.userExerciseLog.deleteMany({ where: { userId: u.id, exerciseId: priorExercise, date: dbDate(shiftDateKey(today, -1)) } });
  check('ok' in await runTxOp(await prepared('strength')), '7일 전을 제외한 3일에 오늘 네 번째 강화 저장');
  const delayedCheckin = await prepared('strength');
  await updateCondition(3);
  check('error' in await runTxOp(delayedCheckin), '저장 전에 컨디션이 바뀌면 이전 강화 요청 거절');
  check(!(await loadArmcarePlay(u, 'today', today)).ok, '3점으로 변경 후 기존 강화 재생 차단');
  const { armcareSwapOptions } = await import('@/app/actions/armcare');
  check('error' in await armcareSwapOptions({ dateKey: today, planIds: before.items.map(it => it.exercise.id), fromId: before.items[0].exercise.id }),
    '단계 상한을 넘는 루틴의 교체도 차단');
  await updateCondition(7);
  const newPitch = await addPitch(36, 8);
  check(!(await loadArmcarePlay(u, 'today', today)).ok, '고부하 투구 후 강화 루틴 일부만 재생하지 않음');
  await raw.pitchLog.deleteMany({ where: { id: newPitch.id } });
  const delayedDone = await prepared('light');
  const key = { userId: u.id, date: dbDate(today) };
  const done = before.items.find((it) => it.exercise.title === '강화 시험 외회전');
  if (!done) throw new Error('강화 후보 미선정');
  const { markExerciseDone } = await import('@/app/actions/exercise-log');
  check('error' in await markExerciseDone(done.exercise.id, today, -1), '잘못된 세트 거부');
  await markExerciseDone(done.exercise.id, today);
  await markExerciseDone(done.exercise.id, today, 2);
  await markExerciseDone(done.exercise.id, today, 1);
  check('error' in await runTxOp(delayedDone), '완료 기록이 들어오면 이전 저장 요청 거절');
  const recorded = await raw.userExerciseLog.findMany({ where: { ...key, exerciseId: done.exercise.id } });
  check(recorded.length === 1 && recorded[0].setsDone === 2 && recorded[0].repsDone == null && recorded[0].weightKg == null,
    '세트 없는 체크만 보완하고 중복 전송은 기존 수치 보존. 횟수와 중량은 추정하지 않음');
  const { loadAppArmcareTab } = await import('@/lib/armcare/today-load');
  const tab = await loadAppArmcareTab(u, 'today', appNow());
  check(tab.tab === 'today' && tab.custom.kind === 'routine' && tab.custom.decision.kind === 'strength' &&
    tab.creation?.kind === 'strength' && !tab.custom.routine?.items.some((i) => i.unsafe), '미완료 강화 루틴은 현재 진행분을 빼고 상한 계산');
  const again = await loadArmcarePlay(u, 'today', today);
  check(again.ok && again.items.some((it) => it.doneBefore) && again.items.length === before.items.length && !again.notice,
    '최근 7일 중 네 번째 강화에서 일부 완료 후 재입장해도 남은 목록 유지');
  check(!('error' in await build('strength')), '강화 일부 수행 후 진행 중인 루틴의 단계 유지 가능');
  const recovery = await build('recovery');
  if ('error' in recovery) throw new Error(recovery.error);
  await runTxOp(recovery);
  const rebuilt = await loadArmcareToday(u, appNow());
  check(rebuilt.routine?.carriedIds?.includes(done.exercise.id) && rebuilt.routine.kind === 'recovery' && !rebuilt.routine.progress?.[done.exercise.id],
    '이전 운동은 새 루틴 진행분으로 다시 세지 않음');
  check(rebuilt.routine?.items.find((it) => it.exerciseId === done.exercise.id)?.sets === 2, '회복으로 변경해도 완료 세트 유지');
  await raw.dailyCheckin.updateMany({ where: key, data: { elbow: '통증', condition: 2 } });
  check(!(await loadArmcarePlay(u, 'today', today)).ok && 'error' in await build('recovery'), '새 통증은 재생과 생성 모두 중단');
  const none = await seedUser({ checkin: false });
  check('error' in await prepareArmcareRoutine(none, { choice: 'light', equipment: gear }), '체크인 없는 날 생성 차단');
  {
    // 같은 날에도 프로그램 세트와 별도 체크를 분리한다. 운동 배정만으로는 제외하지 않는다.
    const member = await seedUser();
    const key = { userId: member.id, date: dbDate(today) };
    const { loadArmcareHistory } = await import('@/lib/armcare/history');
    const exercises = [priorExercise, slow.id].map((id) => ({ id, programSlot: { variant: 'scap' } }));
    const session = await raw.trainingSession.create({ data: {
      ...key, themeKey: 'upper', status: 'FINISHED',
      plan: { themeKey: 'upper', exercises, program: { key: '531', day: 2, week: 1 } },
    } });
    await raw.userExerciseSet.create({ data: { ...key, sessionId: session.id, exerciseId: priorExercise, setNo: 1 } });
    await raw.userExerciseLog.createMany({ data: exercises.map(({ id }) => ({
      ...key, exerciseId: id, completed: true, setsDone: 1,
    })) });
    const isolated = await loadArmcareToday(member, appNow());
    const history = await loadArmcareHistory(member.id, today);
    check(!isolated.doneToday.has(priorExercise) && !isolated.lastDone.has(priorExercise) &&
      !isolated.setsToday.has(priorExercise) && isolated.doneToday.has(slow.id) &&
      history.length === 1 && history[0].title === slow.title, '프로그램 세트는 암케어 이력과 부하에서 제외하고 별도 운동은 보존');
  }
}

/* ─── 근력 프로그램 ─── */
/*
 * R2 C14: 코치 카드는 제안 때 본 그 프로그램 인스턴스(programId) · 일차(day)에 묶인다 — 묶음 없는 옛 카드 · 바뀐 프로그램 · 넘어간 일차는
 * 아무것도 바꾸지 않고 '그새 바뀜'(programChanged). 트레이닝 화면(손으로 하는 길)은 묶지 않아 예전 글 그대로(coach-ux135-db 'apply' 가 본다)
 */
if (run('program')) {
  const changed = (await import('@/lib/coach/server-copy')).copyOf('programChanged', 'ko');
  const u = await seedUser();
  const row = await raw.userTrainingProgram.create({ data: { userId: u.id, programKey: '531', status: 'active', season: 'off', pinned: {}, nextDay: 2 } });
  await exercise({ label: '프로그램 그만두기 — 묶음 없는 옛 카드', user: u, tool: 'program_day', args: { kind: 'stop' }, prepareError: changed });
  await exercise({ label: '프로그램 건너뛰기 — 묶음 없는 옛 카드', user: u, tool: 'program_day', args: { kind: 'skip', day: 2 }, prepareError: changed });
  await exercise({
    label: '프로그램 건너뛰기',
    user: u,
    tool: 'program_day',
    args: { kind: 'skip', day: 2, programId: row.id },
    verify: async (db) => {
      const r = await db.userTrainingProgram.findUnique({ where: { id: row.id } });
      return r?.nextDay === 3 && r.skippedDays === 1;
    },
    paths: ['/training'],
  });
  await exercise({ label: '프로그램 건너뛰기 — 지난 일차', user: u, tool: 'program_day', args: { kind: 'skip', day: 1, programId: row.id }, prepareError: changed });
  await exercise({ label: '프로그램 그만두기 — 지난 일차', user: u, tool: 'program_day', args: { kind: 'stop', day: 2, programId: row.id }, writeError: changed });
  await exercise({
    label: '프로그램 그만두기',
    user: u,
    tool: 'program_day',
    args: { kind: 'stop', day: 3, programId: row.id },
    verify: async (db) => (await db.userTrainingProgram.findUnique({ where: { id: row.id } }))?.status === 'stopped',
    paths: ['/training'],
  });
  const none = await seedUser();
  await exercise({ label: '프로그램 그만두기 — 없음', user: none, tool: 'program_day', args: { kind: 'stop', day: 1, programId: row.id }, writeError: changed });
  await exercise({ label: '프로그램 건너뛰기 — 없음', user: none, tool: 'program_day', args: { kind: 'skip', day: 1, programId: row.id }, prepareError: changed });
}

/* ─── 오늘 운동: 빼기 · 더하기 · 바꾸기 ─── */
if (run('today-edit')) {
  const u = await seedUser();
  await seedPlan(u.id, [squat.id]);
  const picks = async (db: Pick<typeof raw, 'dailyTrainingSetup'>) => ((await planRow(db, u.id))?.plan as { picks?: { exerciseId: string }[] } | null)?.picks?.map((p) => p.exerciseId) ?? [];
  await exercise({
    label: '오늘 빼기(체크도 함께)',
    user: u,
    tool: 'change_today',
    args: { kind: 'remove', id: squat.id },
    verify: async (db) => (await picks(db)).length === 0 && (await db.userExerciseLog.count({ where: { userId: u.id, exerciseId: squat.id } })) === 0,
    paths: ['/training', '/today'],
  });
  const f = await seedUser();
  await seedPlan(f.id, [squat.id]);
  await exercise({
    label: '오늘 바꾸기 — 없는 운동이면 뺀 것까지 되돌림',
    user: f,
    tool: 'change_today',
    args: { kind: 'swap', out: squat.id, in: 'no-such-exercise' },
    writeError: '없는 운동이에요.',
  });
  const fPlan = (await planRow(raw, f.id))?.plan as { picks?: { exerciseId: string }[] } | null;
  check(
    fPlan?.picks?.length === 1 && (await raw.userExerciseLog.count({ where: { userId: f.id, exerciseId: squat.id } })) === 1,
    '오늘 바꾸기 실패 뒤 목록 · 체크 그대로'
  );
  const v = await seedUser();
  await seedPlan(v.id, [squat.id]);
  const vPicks = async (db: Pick<typeof raw, 'dailyTrainingSetup'>) => ((await planRow(db, v.id))?.plan as { picks?: { exerciseId: string }[] } | null)?.picks?.map((p) => p.exerciseId) ?? [];
  await exercise({
    label: '오늘 바꾸기',
    user: v,
    tool: 'change_today',
    args: { kind: 'swap', out: squat.id, in: bench.id },
    verify: async (db) => {
      const ids = await vPicks(db);
      return ids.includes(bench.id) && !ids.includes(squat.id) && (await db.userExerciseLog.count({ where: { userId: v.id, exerciseId: squat.id } })) === 0;
    },
    paths: ['/training', '/today'],
  });
  await exercise({ label: '오늘 더하기 — 이미 넣음', user: v, tool: 'change_today', args: { kind: 'add', id: bench.id }, writeError: '이미 오늘 목록에 있어요.' });
  const w = await seedUser();
  await exercise({ label: '오늘 빼기 — 일정 없음', user: w, tool: 'change_today', args: { kind: 'remove', id: squat.id }, writeError: '오늘 만들어 둔 일정이 없어요.' });
  /* 운동을 시작한 날은 막는다(예전 글 그대로) */
  await raw.trainingSession.create({ data: { userId: w.id, date: dbDate(today), themeKey: 'upper', plan: {}, status: 'ACTIVE' } });
  await exercise({ label: '오늘 바꾸기 — 운동 시작함', user: w, tool: 'change_today', args: { kind: 'lighter' }, prepareError: copyOf('workoutStarted', 'ko') });
  await exercise({ label: '오늘 바꾸기 — 운동 시작함(en)', user: w, tool: 'change_today', args: { kind: 'add', id: bench.id }, locale: 'en', prepareError: copyOf('workoutStarted', 'en') });
  await exercise({ label: '모르는 오늘 바꾸기', user: v, tool: 'change_today', args: { kind: 'dance' }, prepareError: copyOf('cardCannotRun', 'ko') });
  /* 준비 뒤 · 커밋 전에 운동을 시작했다 — 쓰지 않고, 막는 글은 그 사람 언어로(감사 26) */
  {
    const x = await seedUser();
    await seedPlan(x.id, [squat.id]);
    const op = await prepare(x, 'change_today', { kind: 'add', id: bench.id }, 'en');
    if ('error' in op) check(false, `오늘 바꾸기(경합 en): 준비 실패 ${op.error}`);
    else {
      const s0 = await raw.trainingSession.create({ data: { userId: x.id, date: dbDate(today), themeKey: 'upper', plan: {}, status: 'ACTIVE' } });
      await raw.userExerciseSet.create({ data: { sessionId: s0.id, userId: x.id, exerciseId: squat.id, date: dbDate(today), setNo: 1 } });
      const { out } = await writeRolledBack(op);
      check('error' in out && out.error === copyOf('workoutStarted', 'en'), `오늘 바꾸기(경합 en): 그새 운동을 시작하면 영어로 막음 ${JSON.stringify(out)}`);
    }
  }
  const youth = await seedUser({ birth: '2012-03-01T00:00:00Z' });
  await exercise({ label: '성장기 양 늘리기', user: youth, tool: 'change_today', args: { kind: 'harder' }, prepareError: copyOf('youthNoHarder', 'ko') });
}

/* 예전 차례(저장 → 다시 짜기)를 손으로 쓰는 길로 — 비교 대상 */
async function legacyRemake(userId: string, opts: Parameters<typeof Sync.remakeToday>[2]) {
  await Sync.remakeToday(userId, today, opts).catch((e: unknown) => {
    if (!isRedirectError(e)) throw e;
  });
}

/* ─── 오늘 운동: 다시 짜기(운동량 · 종류) — 예전 차례와 같은 일정 ─── */
if (run('today-remake')) {
  for (const [label, args, legacy] of [
    ['가볍게', { kind: 'lighter' }, async (u: User) => legacyRemake(u.id, { coachVolume: 'lighter' })],
    [
      '회복으로',
      { kind: 'workout', workout: '회복' },
      async (u: User) => {
        const Cards = await import('@/app/actions/day-cards');
        const saved = await Cards.saveTrainingPrefs({ date: today, workout: '회복', parts: [], focus: null });
        if (!saved.ok) throw new Error(saved.error);
        await legacyRemake(u.id, { auto: true });
      },
    ],
    [
      '하체로',
      { kind: 'focus', focus: '하체' },
      async (u: User) => {
        const Cards = await import('@/app/actions/day-cards');
        const saved = await Cards.saveTrainingPrefs({ date: today, workout: null, parts: [], focus: '하체' });
        if (!saved.ok) throw new Error(saved.error);
        await legacyRemake(u.id, { auto: true });
      },
    ],
  ] as const) {
    const u = await seedUser({ coachDays: true });
    const before = await snap(u.id);
    const op = await prepare(u, 'change_today', args as Record<string, unknown>);
    check((await snap(u.id)) === before, `${label}: prepare 는 DB 를 바꾸지 않음(주 틀 다시 맞춤 포함)`);
    if ('error' in op) {
      check(false, `${label}: 준비 실패 ${op.error}`);
      continue;
    }
    const { out, seen } = await writeRolledBack(op, async (tx) => ({ plan: (await planRow(tx, u.id))?.plan ?? null, week: (await weekRow(tx, u.id))?.slots ?? null, prefs: await tx.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: u.id, date: dbDate(today) } }, select: { preferredWorkout: true, preferredParts: true } }) }));
    check('ok' in out, `${label}: write ok ${JSON.stringify(out)}`);
    check((await snap(u.id)) === before, `${label}: 되돌린 write 는 아무것도 안 남김`);
    const card = seen as { plan: unknown; week: unknown; prefs: unknown };
    check(card.plan != null, `${label}: tx 안에서 오늘 일정이 생김`);
    await legacy(u);
    const legacyPlan = (await planRow(raw, u.id))?.plan ?? null;
    const legacyWeek = (await weekRow(raw, u.id))?.slots ?? null;
    const legacyPrefs = await raw.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: u.id, date: dbDate(today) } }, select: { preferredWorkout: true, preferredParts: true } });
    check(JSON.stringify(card.plan) === JSON.stringify(legacyPlan), `${label}: 카드 일정 = 예전 차례 일정\n  card ${JSON.stringify(card.plan).slice(0, 400)}\n  old  ${JSON.stringify(legacyPlan).slice(0, 400)}`);
    check(JSON.stringify(card.week) === JSON.stringify(legacyWeek), `${label}: 카드 주 틀 = 예전 차례 주 틀`);
    check(JSON.stringify(card.prefs) === JSON.stringify(legacyPrefs), `${label}: 오늘 하고 싶은 운동 = 예전 차례 ${JSON.stringify(card.prefs)} vs ${JSON.stringify(legacyPrefs)}`);
  }
  /* 체크인이 없으면 예전처럼 다시 짜지 않고 지나간다(카드는 됨) */
  const none = await seedUser({ checkin: false });
  await exercise({ label: '가볍게 — 체크인 없음', user: none, tool: 'change_today', args: { kind: 'lighter' } });
  /* 커밋된 다시 짜기 — after 없이 줄이 맞고 after 는 화면만 */
  const u = await seedUser({ coachDays: true });
  await exercise({
    label: '가볍게(커밋)',
    user: u,
    tool: 'change_today',
    args: { kind: 'lighter' },
    verify: async (db) => (await planRow(db, u.id))?.plan != null,
    paths: ['/today', '/training'],
  });
}

/* ─── 이번 주 바꾸기(change_week) — 예전 차례(주 틀 저장 → 오늘 다시 짜기)와 같은 결과 ─── */
if (run('week')) {
  /* 주 틀을 지금 상태로 한 번 맞추고(코치 진행 중 — 저장) 오늘 일정을 놓아 둔다(다시 짤 거리) */
  const u = await seedUser({ coachDays: true });
  const { currentCoachWeek } = await import('@/lib/coach/refresh');
  /* 오늘 칸은 조정한 칸으로(계획기가 그대로 둔다) — 오늘이 운동 날이어야 '다시 짜기'를 본다 */
  const seeded = (await weekRow(raw, u.id))?.slots as { date: string }[];
  await raw.coachWeek.update({
    where: { userId_weekStart: { userId: u.id, weekStart: dbDate(monday) } },
    data: { slots: seeded.map((x) => (x.date === today ? { ...x, adjusted: true } : x)) as unknown as object },
  });
  await currentCoachWeek(u as never);
  await seedPlan(u.id, [squat.id]);
  const seededPlan = (await planRow(raw, u.id))?.plan ?? null;
  const base = (await weekRow(raw, u.id))?.slots as { date: string; items: { kind: string; fence?: { minutes: number } }[] }[];
  /* 오늘이 운동 칸으로 남는 바꾸기를 고른다(코치가 짠 주라 오늘이 쉬는 칸일 수 있다) — 시간 바꾸기, 아니면 뒤의 운동 날을 오늘로 */
  const worksAfter = (week: typeof base) => !!week.find((s) => s.date === today)?.items.some((x) => x.kind === 'train' || x.kind === 'program');
  const minutesNow = base.find((s) => s.date === today)?.items.find((x) => x.kind === 'train')?.fence?.minutes ?? 60;
  const candidates: Record<string, unknown>[] = [
    { kind: 'minutes', date: today, minutes: minutesNow === 45 ? 75 : 45 },
    ...base.filter((s) => s.date > today && s.items.some((x) => x.kind === 'train')).map((s) => ({ kind: 'move', from: s.date, to: today })),
  ];
  const usable = candidates.find((c) => {
    const r = applyAdjust(base as never, c as never, (d: string) => d < today, 'ko');
    return !('error' in r) && r.changed.includes(today) && worksAfter(r.week as never);
  });
  check(
    !!usable,
    `주 바꾸기: 오늘이 운동 칸으로 남는 바꾸기(전제) — 주 ${JSON.stringify(base.map((s) => [s.date, s.items.map((x) => x.kind).join('+')]))} 후보 ${JSON.stringify(candidates.map((c) => applyAdjust(base as never, c as never, (d: string) => d < today, 'ko')).map((r) => ('error' in r ? r.error : r.changed)))}`
  );
  const adjust = usable ?? { kind: 'skip', date: today };
  const works = !!usable;
  const preview = await Coach.previewCoachAdjust(adjust);
  check('ok' in preview, `주 바꾸기 미리보기(전제) ${JSON.stringify(preview).slice(0, 200)}`);
  const token = 'token' in preview ? preview.token : null;
  const before = await snap(u.id);
  const op = await prepare(u, 'change_week', { adjust, token });
  check((await snap(u.id)) === before, '주 바꾸기: prepare 는 DB 를 바꾸지 않음');
  if ('error' in op) check(false, `주 바꾸기: 준비 실패 ${op.error}`);
  else {
    const { out, seen } = await writeRolledBack(op, async (tx) => ({ plan: (await planRow(tx, u.id))?.plan ?? null, week: (await weekRow(tx, u.id))?.slots ?? null }));
    check('ok' in out, `주 바꾸기: write ok ${JSON.stringify(out)}`);
    check((await snap(u.id)) === before, '주 바꾸기: 되돌린 write 는 아무것도 안 남김');
    /* 예전 차례 — 주 틀을 먼저 저장(커밋)하고 오늘을 다시 짠다 */
    const r = applyAdjust(base as never, adjust as never, (d: string) => d < today, 'ko');
    if ('error' in r) check(false, `주 바꾸기: 예전 차례 계산 실패 ${r.error}`);
    else {
      await raw.coachWeek.update({ where: { userId_weekStart: { userId: u.id, weekStart: dbDate(monday) } }, data: { slots: r.week as unknown as object } });
      if (r.changed.includes(today)) {
        if (works) await legacyRemake(u.id, {});
        else await raw.dailyTrainingSetup.updateMany({ where: { userId: u.id, date: dbDate(today) }, data: { plan: Prisma.DbNull, generatedAt: null } });
      }
      const card = seen as { plan: unknown; week: unknown };
      const legacyPlan = (await planRow(raw, u.id))?.plan ?? null;
      check(!works || JSON.stringify(card.plan) !== JSON.stringify(seededPlan), '주 바꾸기: 오늘 일정을 실제로 다시 짬(놓아 둔 일정과 다름)');
      check(JSON.stringify(card.week) === JSON.stringify((await weekRow(raw, u.id))?.slots ?? null), '주 바꾸기: 카드 주 틀 = 예전 차례');
      if (works) check(JSON.stringify(card.plan) === JSON.stringify(legacyPlan), `주 바꾸기: 카드 오늘 일정 = 예전 차례\n  card ${JSON.stringify(card.plan).slice(0, 300)}\n  old  ${JSON.stringify(legacyPlan).slice(0, 300)}`);
    }
  }
  /* 쉬기 — 오늘이 운동 없는 칸이 되면 만든 일정을 걷는다(커밋) */
  const s = await seedUser();
  await seedPlan(s.id, [squat.id]);
  const skip = { kind: 'skip', date: today };
  const p2 = await Coach.previewCoachAdjust(skip);
  await exercise({
    label: '주 바꾸기 — 오늘 쉬기',
    user: s,
    tool: 'change_week',
    args: { adjust: skip, token: 'token' in p2 ? p2.token : null },
    verify: async (db) =>
      (await planRow(db, s.id))?.plan === null &&
      ((await weekRow(db, s.id))?.slots as { date: string; items: { kind: string }[] }[]).find((x) => x.date === today)!.items.every((x) => x.kind !== 'train'),
    paths: ['/training', '/coach'],
  });
  /* 감사 26 — 영어 · 일본어 앱의 바꾸기 미리보기 · 오늘 코치 줄에 한국어 낱말이 없다 */
  {
    const { workUnitAsyncStorage } = await import('next/dist/server/app-render/work-unit-async-storage.external');
    const inLang = <T,>(lang: string, fn: () => Promise<T>) => workUnitAsyncStorage.run({ type: 'request', headers: new Headers({ 'x-bp-lang': lang }) } as never, fn) as Promise<T>;
    /* 지금 사용자(s)의 주에서 운동 날 하나를 쉬게 하는 미리보기 — 바뀌는 칸의 전 · 후 글을 본다 */
    const sWeek = ((await weekRow(raw, s.id))?.slots ?? []) as { date: string; items: { kind: string }[] }[];
    const workDay = sWeek.find((x) => x.date > today && x.items.some((i) => i.kind === 'train' || i.kind === 'program'))?.date;
    check(!!workDay, `미리보기 글(전제): 뒤에 운동 날이 있음 ${JSON.stringify(sWeek.map((x) => [x.date, x.items.map((i) => i.kind).join('+')]))}`);
    const rest = { kind: 'skip', date: workDay ?? today };
    for (const lang of ['en', 'ja'] as const) {
      const pv = await inLang(lang, () => Coach.previewCoachAdjust(rest));
      const lines = 'ok' in pv && pv.changed ? pv.changed.flatMap((c) => [c.before, c.after]) : [];
      check(lines.length > 0 && lines.every((l) => !/[가-힣]/.test(l)), `주 바꾸기 미리보기(${lang}): 한국어 낱말 없음 ${JSON.stringify(lines)}`);
      const td = await inLang(lang, () => Coach.loadCoachToday());
      const line = td.ok && td.coach ? td.coach.line : '';
      check(!/[가-힣]/.test(line), `오늘 코치 줄(${lang}): 한국어 낱말 없음 ${JSON.stringify(line)}`);
    }
    const ko = await Coach.previewCoachAdjust(rest);
    check('ok' in ko && !!ko.changed?.some((c) => /[가-힣]/.test(c.before + c.after)), `주 바꾸기 미리보기(ko): 예전 한국어 글 그대로 ${JSON.stringify(ko).slice(0, 300)}`);
  }
  await exercise({ label: '주 바꾸기 — 지난 틀', user: s, tool: 'change_week', args: { adjust: skip, token: 'stale' }, prepareError: copyOf('weekChanged', 'ko') });
  await exercise({ label: '주 바꾸기 — 모양 틀림', user: s, tool: 'change_week', args: { adjust: { kind: 'nope' }, token: null }, prepareError: copyOf('chooseAgain', 'ko') });
  /* 준비와 커밋 사이에 틀이 바뀌면 쓰지 않는다 */
  const t = await seedUser();
  const p3 = await Coach.previewCoachAdjust(skip);
  const op3 = await prepare(t, 'change_week', { adjust: skip, token: 'token' in p3 ? p3.token : null });
  if ('error' in op3) check(false, `주 바꾸기(경합): 준비 실패 ${op3.error}`);
  else {
    await raw.coachWeek.update({ where: { userId_weekStart: { userId: t.id, weekStart: dbDate(monday) } }, data: { slots: [] } });
    const { out } = await writeRolledBack(op3);
    check('error' in out && out.error === copyOf('weekChanged', 'ko'), `주 바꾸기(경합): 그새 바뀐 틀이면 막음 ${JSON.stringify(out)}`);
  }
}

/* ─── 모르는 도구 ─── */
if (run('unknown')) {
  const u = await seedUser();
  await exercise({ label: '모르는 도구', user: u, tool: 'nope', args: {}, prepareError: E.cannotRun });
  await exercise({ label: '모르는 도구(en)', user: u, tool: 'nope', args: {}, locale: 'en', prepareError: EN.cannotRun });
}

check(violations.length === 0, `공유 Prisma 위반 없음 — ${violations.join(' · ')}`);
await raw.$disconnect();
await server.stop();
if (failures.length) {
  console.error(`coach card ops: ${failures.length} failed, ${passed} passed`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`coach card ops: ${passed} checks passed (격리 PGlite · 지어낸 계정)`);
process.exit(0);
