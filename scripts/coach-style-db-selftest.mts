/**
 * 계정 코치 · 메인 대화 DB 시험 — 격리된 PGlite 에서만(공유 DB 에 붙지 않는다).
 * 발주: docs/work-orders/coach-account-style-2026-12-09.md 3 · 4 · 5-3.
 * 1) 마이그레이션 20261209120000_coach_account_style — 옛 줄 모양 그대로 두고 칸만 더한다 · 메인은 사람마다 하나
 * 2) 메인 고르기 · 만들기 · 주제 대화 분리 · 지우기 범위 · 옛 앱 · 30일 정리
 * 3) 코치 설정 저장 — 기본값 · 바꾼 칸만 · 사람마다 따로
 * 4) 코치가 먼저 거는 말은 메인으로
 * 5) R2 — 지운 뒤 늦게 끝난 답 · 같은 번호로 다시 보낸 것은 저장하지 않는다(보내기가 실제로 쓰는 자리 잡기 · 저장 함수 그대로)
 * 6) R2 — 오래된 메인 + 더 새 주제 대화 200개가 넘어도 목록에 메인이 늘 들어간다
 * 8) 보안 — 코치 표 다섯은 서버만(기본 거부 RLS · PUBLIC · anon · authenticated 권한 없음). 실서비스 모양의 기본 권한에서 R1 → R2 차례로 · 역할 없는 DB 도
 * 7) R2 — 실제 올리기 길(R2 바로 앞 스키마 + 넣어 둔 R2 마이그레이션 SQL 그대로)이 스키마와 같고, 앱이 계정을 지우면(prisma.user.delete) 그 사람의 지운 보내기 번호도 사라진다(다른 사람 것은 남는다)
 * 실행: npm run coach-style:db-test
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

let passed = 0;
const check = (v: unknown, label: string) => {
  assert.ok(v, label);
  passed++;
};
const env = { ...process.env, DIRECT_URL: 'postgresql://none@127.0.0.1:1/none' };
const schemaSql = (schemaPath: string) =>
  execSync(`npx prisma migrate diff --from-empty --to-schema ${schemaPath} --script`, { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] });
const MIGRATION = 'prisma/migrations/20261209120000_coach_account_style/migration.sql';
const MIGRATION_R2 = 'prisma/migrations/20261209180000_coach_clear_generation/migration.sql';
/* 2026-12-11 알림(COACH-FINAL-DEC11) — CoachProfile.notify 칸을 더한다. R2 올리기 길 시험은 R2 뒤 이것까지 차례대로 건다(바뀐 표 대조가 지금 스키마와 맞게) */
const MIGRATION_NOTIFY = 'prisma/migrations/20261211120000_coach_proactive_nudges/migration.sql';
const BASE = '74168182';

// ── 1) 마이그레이션 — 바로 앞 스키마(가장 오래 지원하는 줄 모양)에서 ─────────────────────
{
  const dir = mkdtempSync(join(tmpdir(), 'coach-style-'));
  const prev = join(dir, 'schema-prev.prisma');
  writeFileSync(prev, execSync(`git show ${BASE}:prisma/schema.prisma`, { encoding: 'utf8' }));
  const sql = readFileSync(MIGRATION, 'utf8');
  const sqlR2 = readFileSync(MIGRATION_R2, 'utf8');
  for (const [name, q] of [['account style', sql], ['clear generation', sqlR2]] as const) {
    const body = q.replace(/--.*$/gm, '');
    const alters = body.split(';').filter((st) => /ALTER TABLE/i.test(st));
    check(!/DROP|RENAME|ALTER COLUMN/i.test(body) && !alters.some((st) => /NOT NULL(?! DEFAULT)/i.test(st)), `${name} migration is additive only (no drop, rename, retype or required column on an existing table)`);
  }
  const pg = await PGlite.create();
  try {
    await pg.exec(schemaSql(prev));
    await pg.exec(`INSERT INTO "User" ("id","email","password","nickname") VALUES ('u1','u1@test.invalid','x','U1'),('u2','u2@test.invalid','x','U2')`);
    await pg.exec(`INSERT INTO "CoachProfile" ("id","userId","answers","status","updatedAt") VALUES ('p1','u1','{}','active',now())`);
    await pg.exec(`INSERT INTO "CoachThread" ("id","userId","title","kind","lastActiveAt") VALUES ('t1','u1','옛 제목','chat','2026-12-01T00:00:00Z'),('t2','u2','다른 사람','chat','2026-12-02T00:00:00Z')`);
    await pg.exec(`INSERT INTO "CoachMessage" ("id","userId","role","text","threadId") VALUES ('m1','u1','user','안녕','t1')`);
    await pg.exec(`INSERT INTO "CoachLog" ("id","userId","kind","model","ok","ms","requestId") VALUES ('l1','u1','chat','m',true,10,'old-req')`);
    await pg.exec(sql);
    await pg.exec(sqlR2);
    const prof = (await pg.query<{ style: unknown; nudges: boolean; chatGen: number }>(`SELECT "style","nudges","chatGen" FROM "CoachProfile" WHERE "id"='p1'`)).rows[0];
    check(prof.style === null && prof.nudges === true, 'old profile row keeps its values, style starts empty (= AI 코치 polite)');
    check(prof.chatGen === 0, 'old profile row starts at clear generation 0');
    const log = (await pg.query<{ threadId: string | null; chatGen: number | null; ok: boolean }>(`SELECT "threadId","chatGen","ok" FROM "CoachLog" WHERE "id"='l1'`)).rows[0];
    check(log.ok === true && log.threadId === null && log.chatGen === null, 'old send log keeps its values, generation columns empty (old seats are never treated as cleared)');
    const t1 = (await pg.query<{ title: string; mainOf: string | null }>(`SELECT "title","mainOf" FROM "CoachThread" WHERE "id"='t1'`)).rows[0];
    check(t1.title === '옛 제목' && t1.mainOf === null, 'old thread keeps title, no main chosen by migration (chosen lazily under the user lock)');
    check((await pg.query(`SELECT 1 FROM "CoachMessage" WHERE "id"='m1' AND "threadId"='t1'`)).rows.length === 1, 'old message untouched');
    check((await pg.query<{ clearGen: number }>(`SELECT "clearGen" FROM "CoachThread" WHERE "id"='t1'`)).rows[0].clearGen === 0, 'old thread starts at clear generation 0');
    await pg.exec(`UPDATE "CoachThread" SET "mainOf"='u1' WHERE "id"='t1'`);
    let dup = false;
    try {
      await pg.exec(`INSERT INTO "CoachThread" ("id","userId","title","mainOf") VALUES ('t3','u1','둘째 메인','u1')`);
    } catch {
      dup = true;
    }
    check(dup, 'persistence boundary: a second main for the same user is rejected');
    await pg.exec(`UPDATE "CoachThread" SET "mainOf"='u2' WHERE "id"='t2'`);
    check(true, 'one main each for different users is allowed');
    // 되돌리기 — 옛 코드는 새 칸을 모른다: 옛 스키마의 칸만으로 읽고 쓴다
    await pg.exec(`INSERT INTO "CoachThread" ("id","userId","title","kind") VALUES ('t4','u1','옛 앱이 만든 대화','chat')`);
    check((await pg.query(`SELECT "id","title","kind","source" FROM "CoachThread" WHERE "userId"='u1'`)).rows.length === 2, 'rollback: old column set still reads and inserts');
    await pg.exec(`INSERT INTO "CoachLog" ("id","userId","kind","model","ok","ms","requestId") VALUES ('l2','u1','chat','m',false,0,'old-app-req')`);
    await pg.exec(`INSERT INTO "CoachProfile" ("id","userId","answers","status","updatedAt") VALUES ('p2','u2','{}','active',now())`);
    check(true, 'rollback: old code inserts send logs and profiles without the generation columns');
  } finally {
    await pg.close();
  }
}

// ── 2~4) 지금 스키마 + lib/coach/threads.ts · style-db.ts ───────────────────────
{
  const T = await import('@/lib/coach/threads');
  const S = await import('@/lib/coach/style-db');
  const { UNREAD_NUDGE } = await import('@/lib/coach/unread');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const { PrismaClient } = await import('@prisma/client');
  const { PrismaPg } = await import('@prisma/adapter-pg');
  const pg = await PGlite.create();
  await pg.exec(schemaSql('prisma/schema.prisma'));
  const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' });
  await server.start();
  const port = (server as unknown as { server: { address(): { port: number } } }).server.address().port;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`, max: 1 }) });
  const DAY = 86_400_000;
  const now = new Date('2026-12-09T03:00:00Z');
  const ago = (d: number) => new Date(now.getTime() - d * DAY);
  const uid = () => crypto.randomUUID();
  const locked = <R,>(userId: string, fn: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<R>) =>
    db.$transaction(async (tx) => {
      await T.lockCoachChat(tx, userId);
      return fn(tx);
    });
  try {
    const mk = async (email: string) => (await db.user.create({ data: { email, nickname: email, password: 'x', coachProfile: { create: { answers: {}, status: 'active' } } } })).id;
    const U = await mk('u@test.invalid');
    const V = await mk('v@test.invalid');
    const W = await mk('w@test.invalid');

    // 메인 고르기 — 가장 최근 그냥 대화(기록 · 먼저 말 건 대화는 아님)
    const older = uid(), newer = uid(), linked = uid(), nudge = uid();
    await db.coachThread.createMany({
      data: [
        { id: older, userId: U, title: '예전 이야기', kind: 'chat', lastActiveAt: ago(5) },
        { id: newer, userId: U, title: '어제 이야기', titleByUser: true, kind: 'chat', lastActiveAt: ago(1) },
        { id: linked, userId: U, title: '구속 기록', kind: 'chat', source: { kind: 'velocity', id: 'v1' }, lastActiveAt: ago(0.5) },
        { id: nudge, userId: U, title: '코치가 먼저 · 통증', kind: 'nudge', lastActiveAt: ago(0.1) },
      ],
    });
    await db.coachMessage.createMany({
      data: [
        { id: 'keep-1', userId: U, threadId: newer, role: 'user', text: '어제 질문', createdAt: ago(1) },
        { id: 'keep-2', userId: U, threadId: newer, role: 'coach', text: '어제 답', createdAt: new Date(ago(1).getTime() + 1) },
        { id: 'keep-3', userId: U, threadId: nudge, role: 'coach', text: '옛 알림 말', adjusts: UNREAD_NUDGE, createdAt: ago(0.1) },
      ],
    });
    const m1 = await locked(U, (tx) => T.ensureMain(tx, U, now));
    check(m1 === newer, 'adoption: most recently active ordinary unlinked conversation becomes main');
    const m2 = await locked(U, (tx) => T.ensureMain(tx, U, now));
    check(m2 === m1, 'adoption is idempotent');
    const th = await db.coachThread.findUnique({ where: { id: newer } });
    check(th?.title === '어제 이야기' && th.titleByUser && th.mainOf === U, 'adoption keeps the stored title and id');
    check((await db.coachMessage.count({ where: { id: { in: ['keep-1', 'keep-2', 'keep-3'] } } })) === 3, 'adoption keeps every message');
    check((await db.coachMessage.findUnique({ where: { id: 'keep-3' } }))?.threadId === nudge, 'legacy notification conversation keeps its messages');

    // 같은 시각이면 번호 순(결정적)
    const tieA = '00000000-0000-4000-8000-00000000000a', tieB = '00000000-0000-4000-8000-00000000000b';
    await db.coachThread.createMany({ data: [{ id: tieB, userId: W, title: 'b', lastActiveAt: ago(2) }, { id: tieA, userId: W, title: 'a', lastActiveAt: ago(2) }] });
    check((await locked(W, (tx) => T.ensureMain(tx, W, now))) === tieA, 'tie-breaker: same last activity → smallest id');

    // 후보가 없으면 빈 메인 — 동시에 여러 번 열어도 하나
    const results = await Promise.all(Array.from({ length: 6 }, () => locked(V, (tx) => T.ensureMain(tx, V, now))));
    check(new Set(results).size === 1, 'no candidate: concurrent opens select or create exactly one main');
    check((await db.coachThread.count({ where: { userId: V } })) === 1 && (await db.coachThread.count({ where: { mainOf: V } })) === 1, 'no candidate: one empty main row');
    // 잠금 없이 부딪혀도 유일 열쇠가 막고 같은 메인을 돌려준다
    const raw = await Promise.all([T.ensureMain(db, V, now), T.ensureMain(db, V, now)]);
    check(raw[0] === results[0] && raw[1] === results[0], 'unlocked race still resolves to the single main');

    // 목록 — 메인 표시 · 이름표 · 30일이 지나도 메인은 남는다
    const list = await T.listThreads(db, U, now);
    const main = list.find((t) => t.id === newer);
    check(main?.main && main.title === T.MAIN_TITLE, 'list: main flagged and labelled 메인 대화 (stored title preserved in DB)');
    check(list.filter((t) => t.main).length === 1, 'list: exactly one main');
    check(!(await T.listThreads(db, V, now)).some((t) => t.id === newer), 'user isolation: another user never sees this main');

    // 주제 대화 — 메인과 기억이 섞이지 않는다
    const topic = uid();
    const tReq = uid();
    await locked(U, (tx) => T.persistTurn(tx, U, { threadId: topic, newThread: true, requestId: tReq, said: '주제 질문', reply: '주제 답', source: null, now }));
    await locked(U, (tx) => T.persistTurn(tx, U, { threadId: newer, newThread: false, requestId: uid(), said: '메인 질문', reply: '메인 답', source: null, now: new Date(now.getTime() + 10) }));
    const histMain = await T.threadHistory(db, U, newer, ago(30));
    const histTopic = await T.threadHistory(db, U, topic, ago(30));
    check(histMain.some((l) => l.text === '메인 질문') && !histMain.some((l) => l.text.startsWith('주제')), 'main history excludes the topic');
    check(histTopic.length === 2 && !histTopic.some((l) => l.text.startsWith('메인')), 'topic history excludes main');
    check((await locked(U, (tx) => T.ensureMain(tx, U, now))) === newer, 'a newer topic never replaces the main');
    check((await T.findReplay(db, U, tReq))?.threadId === topic, 'replay of a topic send returns the topic thread');

    // 이름 바꾸기 — 메인은 안 된다, 주제는 된다
    check(!(await T.renameThread(db, U, newer, '바꾼 이름')), 'rename: main cannot be renamed');
    check(await T.renameThread(db, U, topic, '새 주제'), 'rename: topic can be renamed');

    // 메인 지우기 — 마디만 비우고 같은 번호로 남는다 · 다음 보내기가 그 메인으로
    check(await locked(U, (tx) => T.deleteThread(tx, U, newer)), 'delete main: allowed');
    const after = await db.coachThread.findUnique({ where: { id: newer } });
    check(after?.mainOf === U && after.title === T.MAIN_TITLE && !after.titleByUser, 'delete main: same id stays main, title reset');
    check((await db.coachMessage.count({ where: { threadId: newer } })) === 0, 'delete main: its messages removed');
    check((await db.coachMessage.count({ where: { threadId: topic } })) === 2, 'delete main: topic untouched');
    const next = await locked(U, (tx) => T.persistTurn(tx, U, { threadId: newer, newThread: false, requestId: uid(), said: '지운 뒤 첫 말', reply: '답', source: null, now }));
    check(next.ok && (await db.coachMessage.count({ where: { threadId: newer } })) === 2, 'first send after deleting main lands in main');
    // 주제 지우기 — 그 주제만
    check(await locked(U, (tx) => T.deleteThread(tx, U, topic)), 'delete topic');
    check(!(await db.coachThread.findUnique({ where: { id: topic } })) && !!(await db.coachThread.findUnique({ where: { id: newer } })), 'delete topic: only the topic is removed');

    // 모두 지우기 — 주제는 사라지고 빈 메인이 같은 번호로 남는다
    const topic2 = uid();
    await locked(U, (tx) => T.persistTurn(tx, U, { threadId: topic2, newThread: true, requestId: uid(), said: '또 다른 주제', reply: '답', source: null, now }));
    await locked(U, (tx) => T.clearThreads(tx, U));
    check((await db.coachMessage.count({ where: { userId: U } })) === 0, 'clear all: every message removed');
    check((await db.coachThread.count({ where: { userId: U } })) === 1 && (await db.coachThread.findFirst({ where: { userId: U } }))?.id === newer, 'clear all: only the empty main remains with the same id');
    const afterClear = await locked(U, (tx) => T.persistTurn(tx, U, { threadId: newer, newThread: false, requestId: uid(), said: '모두 지운 뒤 첫 말', reply: '답', source: null, now }));
    check(afterClear.ok, 'first send after clear-all lands in main');
    check((await db.coachThread.count({ where: { userId: V } })) === 1, 'clear all: other user untouched');

    // 옛 앱 — 번호 없는 보내기 · 보기는 메인으로
    const topic3 = uid();
    await locked(U, (tx) => T.persistTurn(tx, U, { threadId: topic3, newThread: true, requestId: uid(), said: '가장 최근 주제', reply: '답', source: null, now: new Date(now.getTime() + 60_000) }));
    check((await T.findPlainThread(db, U, now)) === newer, 'old client: plain-thread routing prefers main over a newer topic');
    check((await T.legacyView(db, U, now)).some((m) => m.text === '모두 지운 뒤 첫 말'), 'old client view shows main');

    // 30일 정리 — 오래된 메인 줄은 남고(빈 메인) 다른 대화는 지운다
    await db.coachThread.updateMany({ where: { userId: U }, data: { lastActiveAt: ago(40) } });
    await T.pruneThreads(db, now);
    check(!!(await db.coachThread.findUnique({ where: { id: newer } })) && !(await db.coachThread.findUnique({ where: { id: topic3 } })), 'prune: inactive topic removed, main row kept for a stable route');
    check((await T.listThreads(db, U, now)).some((t) => t.id === newer && t.main), 'list still shows an old main');

    // 3) 코치 설정 저장 ─────────────────────────────────────────────
    const { DEFAULT_STYLE } = await import('@/lib/coach/style');
    check(JSON.stringify(await S.loadStyle(db, U)) === JSON.stringify(DEFAULT_STYLE), 'style: new or historical account resolves to default');
    const s1 = await locked(U, (tx) => S.saveStylePatch(tx, U, { coach: 'kang', speech: { coach: 'kang', value: 'casual' } }));
    check(s1.coach === 'kang' && s1.speech.kang === 'casual', 'style: patch saved');
    await locked(U, (tx) => S.saveStylePatch(tx, U, { speech: { coach: 'park', value: 'casual' } }));
    await locked(U, (tx) => S.saveStylePatch(tx, U, { kangStrong: true }));
    const s2 = await S.loadStyle(db, U);
    check(s2.coach === 'kang' && s2.speech.kang === 'casual' && s2.speech.park === 'casual' && s2.kangStrong, 'style: later patches keep earlier unrelated values (no lost update)');
    // 동시 바꾸기(두 기기) — 잠금 아래 차례로, 둘 다 남는다
    await Promise.all([
      locked(U, (tx) => S.saveStylePatch(tx, U, { speech: { coach: 'choi', value: 'casual' } })),
      locked(U, (tx) => S.saveStylePatch(tx, U, { coach: 'park' })),
    ]);
    const s3 = await S.loadStyle(db, U);
    check(s3.coach === 'park' && s3.speech.choi === 'casual' && s3.speech.kang === 'casual', 'style: concurrent device changes both persist');
    check(JSON.stringify(await S.loadStyle(db, V)) === JSON.stringify(DEFAULT_STYLE), 'style: another user keeps their own (default) settings');
    await db.coachProfile.update({ where: { userId: W }, data: { style: { v: 1, coach: 'unknown-coach' } } });
    check((await S.loadStyle(db, W)).coach === 'ai', 'style: unsupported stored id resolves to AI 코치');
    let rejected = false;
    try {
      await locked(W, (tx) => S.saveStylePatch(tx, 'no-such-user', { coach: 'kang' }));
    } catch {
      rejected = true;
    }
    check(rejected, 'style: saving for an account without a coach profile fails instead of creating one');

    // 5) R2 — 지운 뒤 늦게 끝난 답(보내기가 실제로 쓰는 자리 잡기 · 저장 함수 그대로: seatBlock → openSeat → (AI) → saveTurnChecked)
    {
      const fresh = async (tag: string) => {
        const u = await mk(`${tag}@test.invalid`);
        const main = await locked(u, (tx) => T.ensureMain(tx, u, now));
        return { u, main };
      };
      type Start = Awaited<ReturnType<typeof T.clearMarkOf>>;
      const begin = async (u: string, threadId: string | null) => T.clearMarkOf(db, u, threadId);
      const seat = (u: string, requestId: string | null, start: Start) =>
        locked(u, async (tx) => {
          const b = await T.seatBlock(tx, u, { requestId, start, now, grantId: 'grant-test' });
          if (b) return b;
          await T.openSeat(tx, u, { requestId, start, model: 'test', grantId: 'grant-test' });
          return 'seat' as const;
        });
      const save = (u: string, a: { start: Start; requestId: string | null; threadId: string | null; newThread?: boolean; said?: string }) =>
        locked(u, (tx) => T.saveTurnChecked(tx, u, { start: a.start, requestId: a.requestId, threadId: a.threadId, newThread: a.newThread ?? false, said: a.said ?? '질문', reply: '답', source: null, now }));
      const count = (u: string, threadId?: string) => db.coachMessage.count({ where: { userId: u, ...(threadId ? { threadId } : {}) } });

      // 모두 지우기 — 그 앞에 시작한 보내기는 저장하지 않는다(PGlite 에서 재현한 '두 마디가 되살아남')
      {
        const { u, main } = await fresh('race-all');
        const r = uid();
        const start = await begin(u, main);
        check((await seat(u, r, start)) === 'seat', 'clear-all race: seat taken before the clear');
        await locked(u, (tx) => T.clearThreads(tx, u));
        check((await save(u, { start, requestId: r, threadId: main })).kind === 'cleared', 'clear-all race: late completion is rejected at persistence');
        check((await count(u)) === 0, 'clear-all race: no message reappears after clear-all');
        check((await T.findMain(db, u)) === main, 'clear-all race: main keeps its id');
        const retry = await begin(u, main);
        check((await T.requestCleared(db, u, r, retry)) && (await seat(u, r, retry)) === 'cleared', 'clear-all race: retry with the same request id is rejected before the AI call');
        check((await db.coachLog.count({ where: { userId: u, requestId: r } })) === 1, 'clear-all race: the rejected retry opens no second seat');
        // 지운 뒤 새 보내기는 된다(대조군)
        const fr = uid();
        const fs = await begin(u, main);
        check((await seat(u, fr, fs)) === 'seat', 'fresh send after clear-all: seat');
        const ok = await save(u, { start: fs, requestId: fr, threadId: main });
        check(ok.kind === 'saved' && ok.threadId === main && (await count(u, main)) === 2, 'fresh send after clear-all lands in the same main');
      }
      // 지우기가 자리 잡기 전에 끝났어도(시작 → 지움 → 자리) AI 를 부르기 전에 막는다
      {
        const { u, main } = await fresh('race-early');
        const start = await begin(u, main);
        await locked(u, (tx) => T.clearThreads(tx, u));
        check((await seat(u, uid(), start)) === 'cleared', 'clear between request start and seat: rejected at the seat (no AI call)');
      }
      // 메인 비우기 — 메인으로 가던 늦은 답만 막고, 주제 대화는 그대로
      {
        const { u, main } = await fresh('race-main');
        const topic = uid();
        await db.coachThread.create({ data: { id: topic, userId: u, title: '주제', kind: 'chat', lastActiveAt: now } });
        const [rm, rt, rn] = [uid(), uid(), uid()];
        const newTopic = uid();
        const sm = await begin(u, main);
        const st = await begin(u, topic);
        const sn = await begin(u, newTopic);
        check(sn.threadGen === null, 'unsaved topic has no thread generation yet');
        for (const [r, s] of [[rm, sm], [rt, st], [rn, sn]] as const) await seat(u, r, s);
        await locked(u, (tx) => T.deleteThread(tx, u, main));
        check((await save(u, { start: sm, requestId: rm, threadId: main })).kind === 'cleared', 'main clear race: late completion into main is rejected');
        check((await count(u, main)) === 0 && (await T.findMain(db, u)) === main, 'main clear race: main stays empty with the same id');
        check((await save(u, { start: st, requestId: rt, threadId: topic })).kind === 'saved', 'main clear does not touch an in-flight send in another topic');
        check((await save(u, { start: sn, requestId: rn, threadId: newTopic, newThread: true })).kind === 'saved', 'main clear does not block the first send of an unsaved topic');
        const retry = await begin(u, main);
        check((await seat(u, rm, retry)) === 'cleared', 'main clear: retry of the cleared main request is rejected');
        check((await seat(u, rt, await begin(u, topic))) !== 'cleared', 'main clear: a retry in the untouched topic is not treated as cleared');
        const fr = uid();
        const fs = await begin(u, main);
        await seat(u, fr, fs);
        check((await save(u, { start: fs, requestId: fr, threadId: main })).kind === 'saved' && (await count(u, main)) === 2, 'fresh send after main clear lands in main');
      }
      // 모두 지우는 동안의 저장 안 된 주제 대화 첫 보내기 — 대화를 만들지 않는다
      {
        const { u } = await fresh('race-new');
        const newTopic = uid();
        const r = uid();
        const start = await begin(u, newTopic);
        await seat(u, r, start);
        await locked(u, (tx) => T.clearThreads(tx, u));
        check((await save(u, { start, requestId: r, threadId: newTopic, newThread: true })).kind === 'cleared', 'clear-all race: first send of an unsaved topic is rejected');
        check(!(await db.coachThread.findUnique({ where: { id: newTopic } })), 'clear-all race: the unsaved topic is not created');
      }
      // 같은 번호 다시 받기 — 지우지 않았으면 저장된 답을 돌려준다 · 아직 쓰는 중이면 기다리게
      {
        const { u, main } = await fresh('replay');
        const r = uid();
        const s1 = await begin(u, main);
        await seat(u, r, s1);
        const first = await save(u, { start: s1, requestId: r, threadId: main });
        check(first.kind === 'saved', 'replay: first completion saved');
        const again = await save(u, { start: s1, requestId: r, threadId: main });
        check(again.kind === 'replay' && again.replay.coachId === (first.kind === 'saved' ? first.coachId : ''), 'replay: the same request returns the saved reply (no second pair)');
        check((await count(u, main)) === 2, 'replay: still exactly one pair');
        check(!(await T.requestCleared(db, u, r, await begin(u, main))), 'replay: a completed request is not cleared without a clear');
        const busy = uid();
        await seat(u, busy, await begin(u, main));
        check((await seat(u, busy, await begin(u, main))) === 'busy', 'pending request: a concurrent retry still waits (busy)');
      }
      // AI 끄기 — 모든 대화를 지우고 세대를 올린다. 늦은 답 · 다시 보내기 거절, 새 메인은 새 번호, 첫 보내기는 새 메인으로
      {
        const { u, main } = await fresh('revoke');
        const r = uid();
        const start = await begin(u, main);
        await seat(u, r, start);
        await locked(u, (tx) => T.dropAllThreads(tx, u));
        check((await db.coachThread.count({ where: { userId: u } })) === 0, 'revoke: every thread removed, main included');
        check((await save(u, { start, requestId: r, threadId: main })).kind === 'cleared', 'revoke: late completion is rejected');
        const main2 = await locked(u, (tx) => T.ensureMain(tx, u, now));
        check(main2 !== main, 'revoke: the next main is a new conversation id');
        check((await seat(u, r, await begin(u, main2))) === 'cleared', 'revoke: retry of the old request is rejected');
        const fr = uid();
        const fs = await begin(u, main2);
        await seat(u, fr, fs);
        check((await save(u, { start: fs, requestId: fr, threadId: main2 })).kind === 'saved' && (await count(u, main2)) === 2, 'revoke: first send after re-consent lands in the new main');
      }
      // 옛 앱(번호 없는 보내기) — 그냥 대화(메인)로 가는 늦은 답도 막는다
      {
        const { u, main } = await fresh('legacy');
        const start = await begin(u, await T.findPlainThread(db, u, now));
        check(start.threadId === main, 'old client: start mark is taken on the plain thread (main)');
        await seat(u, null, start);
        await locked(u, (tx) => T.deleteThread(tx, u, main));
        check((await save(u, { start, requestId: null, threadId: null })).kind === 'cleared', 'old client: late completion after main clear is rejected');
        const fs = await begin(u, await T.findPlainThread(db, u, now));
        check((await save(u, { start: fs, requestId: null, threadId: null })).kind === 'saved', 'old client: fresh send after clear is saved');
      }
      // R2 추가(독립 검수 재현 둘) — 지운 대화의 보내기 번호는 다시 자리를 잡지 않는다
      {
        const { u } = await fresh('addendum');
        // (1) 주제 대화 첫 보내기가 저장됐는데 앱은 답을 못 받음 → 다른 기기가 그 주제를 지움 → 같은 번호(newThread)로 다시 보냄
        const topic = uid();
        const r = uid();
        const st = await begin(u, topic);
        await seat(u, r, st);
        check((await save(u, { start: st, requestId: r, threadId: topic, newThread: true })).kind === 'saved', 'addendum 1: first topic send saved (reply lost on the client)');
        await locked(u, (tx) => T.deleteThread(tx, u, topic));
        const rs = await begin(u, topic);
        check(await T.requestCleared(db, u, r, rs), 'addendum 1: the deleted topic’s request id is cleared before any seat');
        check((await seat(u, r, rs)) === 'cleared', 'addendum 1: retry with the same newThread request id opens no seat');
        check((await save(u, { start: rs, requestId: r, threadId: topic, newThread: true })).kind === 'cleared', 'addendum 1: even a direct save of that request is refused');
        check(!(await db.coachThread.findUnique({ where: { id: topic } })) && (await count(u)) === 0, 'addendum 1: the topic and both messages do not reappear');
        check((await db.coachLog.count({ where: { userId: u, requestId: r } })) === 1, 'addendum 1: cost accounting unchanged (no extra seat row)');
        // 다른 주제 · 새 번호는 그대로
        const other = uid();
        await db.coachThread.create({ data: { id: other, userId: u, title: '다른 주제', kind: 'chat', lastActiveAt: now } });
        const ro = uid();
        const so = await begin(u, other);
        await seat(u, ro, so);
        const another = uid();
        await db.coachThread.create({ data: { id: another, userId: u, title: '지울 주제', kind: 'chat', lastActiveAt: now } });
        await locked(u, (tx) => T.deleteThread(tx, u, another));
        check(!(await T.requestCleared(db, u, ro, await begin(u, other))), 'addendum 1: deleting a different topic leaves an untouched topic’s request alone');
        check((await save(u, { start: so, requestId: ro, threadId: other })).kind === 'saved', 'addendum 1: the untouched topic still saves');
        // (2) 시작 → 모두 지우기 → 자리(막힘) → 같은 번호로 다시 보내기
        const main = await T.findMain(db, u);
        const r2 = uid();
        const s2 = await begin(u, main);
        await locked(u, (tx) => T.clearThreads(tx, u));
        check((await seat(u, r2, s2)) === 'cleared', 'addendum 2: clear between start and seat rejects the request');
        const logsBefore = await db.coachLog.count({ where: { userId: u } });
        check((await seat(u, r2, await begin(u, main))) === 'cleared', 'addendum 2: a later retry with the same id is still rejected');
        check((await db.coachLog.count({ where: { userId: u } })) === logsBefore, 'addendum 2: the rejected retry opens no seat (cost accounting unchanged)');
        const fresh2 = uid();
        const fs2 = await begin(u, main);
        check((await seat(u, fresh2, fs2)) === 'seat' && (await save(u, { start: fs2, requestId: fresh2, threadId: main })).kind === 'saved', 'addendum 2: a new request id after the clear works');
        // 정리 — 30일 넘은 기록만 지운다
        await db.coachClearedRequest.create({ data: { userId: u, requestId: 'old-cleared', createdAt: ago(31) } });
        await T.pruneThreads(db, now);
        check(!(await db.coachClearedRequest.findUnique({ where: { userId_requestId: { userId: u, requestId: 'old-cleared' } } })), 'cleared request ids older than 30 days are pruned');
        check(await T.requestCleared(db, u, r, await begin(u, null)), 'recent cleared request ids survive pruning');
      }
      // 다른 사람의 지우기는 내 보내기와 상관없다
      {
        const a = await fresh('iso-a');
        const b = await fresh('iso-b');
        const start = await begin(a.u, a.main);
        await seat(a.u, uid(), start);
        await locked(b.u, (tx) => T.clearThreads(tx, b.u));
        check((await save(a.u, { start, requestId: uid(), threadId: a.main })).kind === 'saved', 'user isolation: another account clearing does not reject my send');
      }
    }

    // 6) R2 — 오래된 메인 + 더 새 주제 대화 205개: 메인 자리를 따로 남긴다(200개 상한 안)
    {
      const u = await mk('many@test.invalid');
      const other = await mk('many-other@test.invalid');
      const main = await locked(u, (tx) => T.ensureMain(tx, u, ago(40)));
      await db.coachThread.update({ where: { id: main }, data: { lastActiveAt: ago(40) } });
      const topics = Array.from({ length: 205 }, (_, i) => ({ id: uid(), userId: u, title: `주제 ${String(i).padStart(3, '0')}`, kind: 'chat', lastActiveAt: new Date(now.getTime() - Math.floor(i / 2) * 60_000) }));
      await db.coachThread.createMany({ data: topics });
      await locked(other, (tx) => T.ensureMain(tx, other, now));
      await db.coachMessage.create({ data: { userId: u, threadId: main, role: 'coach', text: '안 읽은 말', adjusts: UNREAD_NUDGE, createdAt: ago(1) } });
      const list = await T.listThreads(db, u, now);
      check(list.length === 200, 'many topics: list stays within the 200 cap');
      check(list.filter((t) => t.main).length === 1 && list.find((t) => t.main)?.id === main, 'many topics: the old main is always included exactly once');
      check(list.find((t) => t.main)?.title === T.MAIN_TITLE && list.find((t) => t.main)?.unread === 1, 'many topics: main keeps its label and unread count');
      const expected = [...topics].sort((a, b) => b.lastActiveAt.getTime() - a.lastActiveAt.getTime() || (a.id < b.id ? -1 : 1)).slice(0, 199).map((t) => t.id);
      check(JSON.stringify(list.filter((t) => !t.main).map((t) => t.id)) === JSON.stringify(expected), 'many topics: the newest 199 topics in deterministic order (last active, then id)');
      check(list.at(-1)?.id === main, 'many topics: list order stays chronological (the old main sits after newer topics)');
      check(list.every((t) => t.id === main || topics.some((x) => x.id === t.id)), "many topics: no other account's main leaks in");
      const again = await T.listThreads(db, u, now);
      check(JSON.stringify(again.map((t) => t.id)) === JSON.stringify(list.map((t) => t.id)), 'many topics: repeated reads return the same order');
      const few = await mk('few@test.invalid');
      const fewMain = await locked(few, (tx) => T.ensureMain(tx, few, now));
      await db.coachThread.createMany({ data: Array.from({ length: 3 }, (_, i) => ({ id: uid(), userId: few, title: `f${i}`, kind: 'chat', lastActiveAt: ago(i + 1) })) });
      const fl = await T.listThreads(db, few, now);
      check(fl.length === 4 && fl[0].id === fewMain, 'few topics: unchanged behaviour (all rows, newest first)');
      const stale = await mk('stale@test.invalid');
      const sMain = await locked(stale, (tx) => T.ensureMain(tx, stale, now));
      await db.coachThread.createMany({ data: [{ id: uid(), userId: stale, title: '오래된 주제', kind: 'chat', lastActiveAt: ago(45) }] });
      check((await T.listThreads(db, stale, now)).map((t) => t.id).join() === sMain, 'retention: topics older than 30 days stay out of the list');
    }

    // 4) 코치가 먼저 거는 말 — 메인으로, 안 읽음 표시
    const posted = await locked(V, (tx) => T.postToMain(tx, V, { text: '3D 다시 찍어 볼 때예요.', act: null, now }));
    const vMain = (await db.coachThread.findFirst({ where: { mainOf: V } }))!.id;
    check(posted.threadId === vMain, 'coach-initiated message goes to main');
    const pm = await db.coachMessage.findUnique({ where: { id: posted.messageId } });
    check(pm?.role === 'coach' && JSON.stringify(pm.adjusts) === JSON.stringify(UNREAD_NUDGE), 'coach-initiated message is unread');
    check((await T.listThreads(db, V, now)).find((t) => t.id === vMain)?.unread === 1, 'unread count routes to main');
  } finally {
    await db.$disconnect();
    await server.stop();
    await pg.close();
  }
}

// ── 7) R2 실제 올리기 길 — 331af51e 스키마(R2 바로 앞) + 넣어 둔 R2 SQL 그대로, 앱이 계정을 지우는 길(prisma.user.delete) ─────────────
// 이 저장소는 relationMode = "prisma" 라 DB 외래키를 두지 않는다(docs/qa/2026-10-16-integration-qa.md 1-3) — 이어 지우기는 Prisma 가 한다.
{
  const R2_BASE = '331af51e';
  const sqlR2 = readFileSync(MIGRATION_R2, 'utf8');
  check(sqlR2.endsWith(';\n') && !/\n\s*\n$/.test(sqlR2), 'R2 migration file ends with exactly one newline (git diff --check clean)');
  check(!/FOREIGN KEY|REFERENCES/i.test(sqlR2.replace(/--.*$/gm, '')), 'R2 migration adds no physical foreign key (relationMode prisma convention)');
  const dir = mkdtempSync(join(tmpdir(), 'coach-r2-upgrade-'));
  const pre = join(dir, 'schema-pre-r2.prisma');
  writeFileSync(pre, execSync(`git show ${R2_BASE}:prisma/schema.prisma`, { encoding: 'utf8' }));
  const g = await PGlite.create();
  const want = await PGlite.create();
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const { PrismaClient } = await import('@prisma/client');
  const { PrismaPg } = await import('@prisma/adapter-pg');
  await g.exec(schemaSql(pre));
  await g.exec(sqlR2);
  /* 표준 올리기 차례: R2 다음 마이그레이션을 이름 차례대로 모두 건다(운영이 거는 차례 그대로 — 20261210130000_user_item_guide 뒤 알림). 네 표 중 바뀌는 것은 알림의 CoachProfile.notify 하나 */
  const after = readdirSync('prisma/migrations').filter((d) => /^\d{14}_/.test(d) && d > MIGRATION_R2.split('/')[2]).sort();
  check(after.includes(MIGRATION_NOTIFY.split('/')[2]), 'upgrade chain includes the notification migration');
  for (const d of after) await g.exec(readFileSync(`prisma/migrations/${d}/migration.sql`, 'utf8'));
  await want.exec(schemaSql('prisma/schema.prisma'));
  const server = new PGLiteSocketServer({ db: g, port: 0, host: '127.0.0.1' });
  await server.start();
  const port = (server as unknown as { server: { address(): { port: number } } }).server.address().port;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`, max: 1 }) });
  try {
    // 올린 DB 가 스키마가 만드는 DB 와 같다 — 바뀐 네 표의 제약 · 칸 · 색인
    const tables = `('CoachClearedRequest','CoachProfile','CoachLog','CoachThread')`;
    const inspect = [
      `SELECT c.relname AS tbl, k.conname AS name, pg_get_constraintdef(k.oid) AS def FROM pg_constraint k JOIN pg_class c ON k.conrelid = c.oid WHERE c.relname IN ${tables} ORDER BY tbl, name`,
      `SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name IN ${tables} ORDER BY table_name, column_name`,
      `SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname='public' AND tablename IN ${tables} ORDER BY tablename, indexname`,
    ];
    let same = true;
    for (const q of inspect) same &&= JSON.stringify((await g.query(q)).rows) === JSON.stringify((await want.query(q)).rows);
    check(same, 'exact upgrade path: the four changed tables match the schema (constraints, columns, indexes)');
    await db.user.createMany({ data: [{ id: 'u1', email: 'u1@test.invalid', password: 'x', nickname: 'U1' }, { id: 'u2', email: 'u2@test.invalid', password: 'x', nickname: 'U2' }] });
    await db.coachClearedRequest.createMany({ data: [{ userId: 'u1', requestId: 'r1' }, { userId: 'u1', requestId: 'r2' }, { userId: 'u2', requestId: 'r1' }] });
    // 앱이 계정을 지우는 길(lib/delete-user.ts 끝의 prisma.user.delete) — Prisma 가 onDelete: Cascade 로 이어 지운다
    await db.user.delete({ where: { id: 'u1' } });
    const left = (await db.coachClearedRequest.findMany({ orderBy: [{ userId: 'asc' }, { requestId: 'asc' }] })).map((r) => `${r.userId}:${r.requestId}`).join(',');
    check(left === 'u2:r1', "exact upgrade path: the product's Prisma account deletion removes that account's cleared request ids and keeps the other account's");
  } finally {
    await db.$disconnect();
    await server.stop();
    await g.close();
    await want.close();
  }
}

// ── 8) 보안 — 코치 표 다섯은 서버(DB 소유자)만. 실서비스(Supabase) 모양의 기본 권한에서 R1 → R2 차례로 ───────────────
// 소유자는 슈퍼유저가 아닌 역할(app_owner)로 둔다 — 슈퍼유저는 RLS 를 늘 건너뛰어 '소유자만 된다'를 증명하지 못한다.
{
  const sqlR1 = readFileSync(MIGRATION, 'utf8');
  const sqlR2 = readFileSync(MIGRATION_R2, 'utf8');
  const OLD4 = ['CoachProfile', 'CoachThread', 'CoachLog', 'CoachMessage'];
  const ALL5 = [...OLD4, 'CoachClearedRequest'];
  const PRIVS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
  for (const [name, q] of [['R1', sqlR1], ['R2', sqlR2]] as const) {
    const body = q.replace(/--.*$/gm, '').trim();
    check(/^BEGIN;/.test(body) && /COMMIT;$/.test(body), `${name} migration runs in one explicit transaction`);
  }
  const r2 = sqlR2.replace(/--.*$/gm, '');
  check(
    r2.indexOf('CREATE TABLE "CoachClearedRequest"') > r2.indexOf('BEGIN;') &&
      r2.indexOf('ALTER TABLE "CoachClearedRequest" ENABLE ROW LEVEL SECURITY') > r2.indexOf('CREATE TABLE "CoachClearedRequest"') &&
      r2.lastIndexOf('COMMIT;') > r2.indexOf('ALTER TABLE "CoachClearedRequest" ENABLE ROW LEVEL SECURITY'),
    'R2: the tombstone table is created and closed inside the same transaction',
  );
  const base = join(mkdtempSync(join(tmpdir(), 'coach-rls-')), 'schema-base.prisma');
  writeFileSync(base, execSync(`git show ${BASE}:prisma/schema.prisma`, { encoding: 'utf8' }));
  const baseSql = schemaSql(base);
  /** 실서비스 모양: anon · authenticated · service_role 과 새 표 기본 권한, 서버가 쓰는 소유자 역할. roles=false 면 그 역할이 없는 DB */
  const fresh = async (roles: boolean) => {
    const g = await PGlite.create();
    await g.exec(`CREATE ROLE app_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; GRANT USAGE, CREATE ON SCHEMA public TO app_owner;
      DO $$ BEGIN EXECUTE format('GRANT CREATE ON DATABASE %I TO app_owner', current_database()); END $$;`);
    if (roles)
      await g.exec(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
        GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
        ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;`);
    await g.exec(`SET ROLE app_owner;`);
    await g.exec(baseSql);
    // 옛 표에 PUBLIC 권한이 붙어 있던 경우도 덮는다
    await g.exec(`GRANT SELECT ON TABLE "CoachMessage", "CoachLog" TO PUBLIC;`);
    return g;
  };
  const one = async <T,>(g: PGlite, q: string) => (await g.query<T>(q)).rows[0];
  const can = async (g: PGlite, role: string, table: string, priv: string) =>
    (await one<{ ok: boolean }>(g, `SELECT has_table_privilege('${role}', 'public."${table}"', '${priv}') AS ok`)).ok;
  const rls = async (g: PGlite, table: string) =>
    one<{ on: boolean; forced: boolean; owner: string; policies: number }>(
      g,
      `SELECT c.relrowsecurity AS on, c.relforcerowsecurity AS forced, pg_get_userbyid(c.relowner) AS owner, (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies FROM pg_class c WHERE c.oid = 'public."${table}"'::regclass`,
    );
  const denied = async (g: PGlite, role: string, sql: string) => {
    await g.exec(`SET ROLE ${role};`);
    try {
      await g.exec(sql);
      return false;
    } catch {
      return true;
    } finally {
      await g.exec(`SET ROLE app_owner;`);
    }
  };
  const closed = async (g: PGlite, tables: string[], label: string, roles: string[]) => {
    for (const t of tables) {
      const r = await rls(g, t);
      check(r.on && !r.forced && r.policies === 0 && r.owner === 'app_owner', `${label}: ${t} default-deny RLS on, not forced, no policies, owner unchanged`);
      for (const role of ['public', ...roles]) {
        const any = (await Promise.all(PRIVS.map((p) => can(g, role, t, p)))).some(Boolean);
        check(!any, `${label}: ${role} has no effective privilege on ${t}`);
      }
      for (const role of roles) {
        check((await denied(g, role, `SELECT 1`)) === false, `${label}: sanity — ${role} can still run a query (denials below are privilege denials)`);
        check(await denied(g, role, `SELECT 1 FROM "${t}" LIMIT 1`), `${label}: ${role} cannot read ${t}`);
        check(await denied(g, role, `DELETE FROM "${t}"`), `${label}: ${role} cannot delete from ${t}`);
      }
    }
  };
  // (a) 역할이 있는 DB — 처음에는 열려 있다가 R1 에서 옛 표 넷이 닫히고, R2 에서 새 표가 닫힌 채 생긴다
  {
    const g = await fresh(true);
    try {
      check(await can(g, 'anon', 'CoachProfile', 'SELECT') && await can(g, 'authenticated', 'CoachMessage', 'INSERT') && await can(g, 'public', 'CoachMessage', 'SELECT'), 'before R1: production-shaped grants expose the coach tables (red baseline)');
      await g.exec(sqlR1);
      await closed(g, OLD4, 'after R1', ['anon', 'authenticated']);
      check(!(await one<{ t: string | null }>(g, `SELECT to_regclass('public."CoachClearedRequest"')::text AS t`)).t, 'after R1: the tombstone table does not exist yet');
      await g.exec(sqlR2);
      await closed(g, ALL5, 'after R2', ['anon', 'authenticated']);
      // 소유자(서버)는 그대로 읽고 쓴다
      await g.exec(`INSERT INTO "User" ("id","email","password","nickname") VALUES ('o1','o1@test.invalid','x','O1');
        INSERT INTO "CoachProfile" ("id","userId","answers","updatedAt") VALUES ('p1','o1','{}',now());
        INSERT INTO "CoachThread" ("id","userId","title") VALUES ('t1','o1','메인');
        INSERT INTO "CoachMessage" ("id","userId","role","text","threadId") VALUES ('m1','o1','user','안녕','t1');
        INSERT INTO "CoachLog" ("id","userId","kind","model","ok","ms") VALUES ('l1','o1','chat','m',true,1);
        INSERT INTO "CoachClearedRequest" ("userId","requestId") VALUES ('o1','r1');`);
      const counts = await Promise.all(ALL5.map(async (t) => (await one<{ n: number }>(g, `SELECT count(*)::int AS n FROM "${t}"`)).n));
      check(counts.every((n) => n === 1), 'owner (server, not superuser) still reads and writes all five tables under RLS');
      check((await can(g, 'service_role', 'CoachProfile', 'SELECT')) && (await can(g, 'service_role', 'CoachClearedRequest', 'SELECT')), 'service_role grants left unchanged');
      check((await can(g, 'anon', 'User', 'SELECT')) && !(await rls(g, 'User')).on, 'unrelated table (User): grants and RLS unchanged');
    } finally {
      await g.close();
    }
  }
  // (b) anon · authenticated 역할이 없는 DB(로컬 · 다른 호스팅)에서도 R1 → R2 가 돈다
  {
    const g = await fresh(false);
    try {
      await g.exec(sqlR1);
      await g.exec(sqlR2);
      await closed(g, ALL5, 'no anon/authenticated roles', []);
    } finally {
      await g.close();
    }
  }
  // (c) R2 가 중간에 실패하면 새 표도 남지 않는다(만들기와 닫기가 한 트랜잭션)
  {
    const g = await fresh(true);
    try {
      await g.exec(sqlR1);
      let failed = false;
      try {
        await g.exec(sqlR2.replace(/COMMIT;\s*$/, 'SELECT 1 / 0;\nCOMMIT;\n'));
      } catch {
        failed = true;
      }
      await g.exec('ROLLBACK;').catch(() => undefined);
      check(failed && !(await one<{ t: string | null }>(g, `SELECT to_regclass('public."CoachClearedRequest"')::text AS t`)).t, 'R2 failure leaves no open tombstone table behind');
      await g.exec(sqlR2);
      await closed(g, ['CoachClearedRequest'], 'R2 retried after failure', ['anon', 'authenticated']);
    } finally {
      await g.close();
    }
  }
}

console.log(`coach style DB: ${passed} checks passed (isolated PGlite only)`);
