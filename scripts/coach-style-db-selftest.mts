/**
 * 계정 코치 · 메인 대화 DB 시험 — 격리된 PGlite 에서만(공유 DB 에 붙지 않는다).
 * 발주: docs/work-orders/coach-account-style-2026-12-09.md 3 · 4 · 5-3.
 * 1) 마이그레이션 20261209120000_coach_account_style — 옛 줄 모양 그대로 두고 칸만 더한다 · 메인은 사람마다 하나
 * 2) 메인 고르기 · 만들기 · 주제 대화 분리 · 지우기 범위 · 옛 앱 · 30일 정리
 * 3) 코치 설정 저장 — 기본값 · 바꾼 칸만 · 사람마다 따로
 * 4) 코치가 먼저 거는 말은 메인으로
 * 실행: npm run coach-style:db-test
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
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
const BASE = '74168182';

// ── 1) 마이그레이션 — 바로 앞 스키마(가장 오래 지원하는 줄 모양)에서 ─────────────────────
{
  const dir = mkdtempSync(join(tmpdir(), 'coach-style-'));
  const prev = join(dir, 'schema-prev.prisma');
  writeFileSync(prev, execSync(`git show ${BASE}:prisma/schema.prisma`, { encoding: 'utf8' }));
  const sql = readFileSync(MIGRATION, 'utf8');
  check(!/DROP|RENAME|ALTER COLUMN|NOT NULL(?! DEFAULT)/i.test(sql.replace(/--.*$/gm, '')), 'migration is additive only (no drop, rename, retype or required column)');
  const pg = await PGlite.create();
  try {
    await pg.exec(schemaSql(prev));
    await pg.exec(`INSERT INTO "User" ("id","email","password","nickname") VALUES ('u1','u1@test.invalid','x','U1'),('u2','u2@test.invalid','x','U2')`);
    await pg.exec(`INSERT INTO "CoachProfile" ("id","userId","answers","status","updatedAt") VALUES ('p1','u1','{}','active',now())`);
    await pg.exec(`INSERT INTO "CoachThread" ("id","userId","title","kind","lastActiveAt") VALUES ('t1','u1','옛 제목','chat','2026-12-01T00:00:00Z'),('t2','u2','다른 사람','chat','2026-12-02T00:00:00Z')`);
    await pg.exec(`INSERT INTO "CoachMessage" ("id","userId","role","text","threadId") VALUES ('m1','u1','user','안녕','t1')`);
    await pg.exec(sql);
    const prof = (await pg.query<{ style: unknown; nudges: boolean }>(`SELECT "style","nudges" FROM "CoachProfile" WHERE "id"='p1'`)).rows[0];
    check(prof.style === null && prof.nudges === true, 'old profile row keeps its values, style starts empty (= AI 코치 polite)');
    const t1 = (await pg.query<{ title: string; mainOf: string | null }>(`SELECT "title","mainOf" FROM "CoachThread" WHERE "id"='t1'`)).rows[0];
    check(t1.title === '옛 제목' && t1.mainOf === null, 'old thread keeps title, no main chosen by migration (chosen lazily under the user lock)');
    check((await pg.query(`SELECT 1 FROM "CoachMessage" WHERE "id"='m1' AND "threadId"='t1'`)).rows.length === 1, 'old message untouched');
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

console.log(`coach style DB: ${passed} checks passed (isolated PGlite only)`);
