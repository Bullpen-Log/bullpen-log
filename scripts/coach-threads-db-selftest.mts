/**
 * 코치 대화 묶음(스레드) DB 시험 — 격리된 PGlite 에서만(공유 DB 에 붙지 않는다).
 * 1) 마이그레이션 20261207200000_coach_threads 의 옛 마디 옮기기
 * 설계: docs/superpowers/specs/2026-12-07-coach-conversations-design.md 6-1 · 7.
 * 실행: npm run coach-threads:db-test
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
// prisma.config.ts 는 주소가 없으면 멈춘다 — 아무 데도 붙지 않는 가짜 주소(만들기 · 비교만 한다).
const env = { ...process.env, DIRECT_URL: 'postgresql://none@127.0.0.1:1/none' };
const schemaSql = (schemaPath: string) =>
  execSync(`npx prisma migrate diff --from-empty --to-schema ${schemaPath} --script`, { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] });

// ── 1) 옛 마디 옮기기(backfill) ──────────────────────────────────────────────
{
  const dir = mkdtempSync(join(tmpdir(), 'coach-threads-'));
  const headSchema = join(dir, 'schema-head.prisma');
  writeFileSync(headSchema, execSync('git show ec4eed64:prisma/schema.prisma', { encoding: 'utf8' }));
  const migration = readFileSync('prisma/migrations/20261207200000_coach_threads/migration.sql', 'utf8');
  const pg = await PGlite.create();
  try {
    await pg.exec(schemaSql(headSchema));
    await pg.exec(`INSERT INTO "User" ("id","email","password","nickname") VALUES ('u1','u1@test.invalid','x','U1'),('u2','u2@test.invalid','x','U2')`);
    await pg.exec(`INSERT INTO "CoachMessage" ("id","userId","role","text","adjusts","createdAt") VALUES
      ('m1','u1','user','안녕',NULL,'2026-12-01T10:00:00Z'),
      ('m2','u1','coach','반가워요',NULL,'2026-12-01T10:00:01Z'),
      ('m3','u1','coach','어깨 어때요?','{"kind":"unread-coach-nudge"}','2026-12-03T09:00:00Z'),
      ('m4','u2','user','오늘 뭐 해요',NULL,'2026-12-02T08:00:00Z')`);
    await pg.exec(migration);
    // 시각은 글로 견준다(PGlite 는 시간대 없는 시각을 이 컴퓨터 시간대로 읽는다 — Prisma 는 UTC 로 읽는다).
    const threads = (await pg.query<{ id: string; userId: string; title: string; titleByUser: boolean; kind: string; last: string; first: string }>(
      `SELECT *, "lastActiveAt"::text AS last, "createdAt"::text AS first FROM "CoachThread" ORDER BY "userId"`,
    )).rows;
    check(threads.length === 2, 'backfill: one thread per user with messages');
    check(threads.every(t => t.title === '이전 대화' && !t.titleByUser && t.kind === 'chat'), 'backfill: titled 이전 대화, kind chat');
    const loose = (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM "CoachMessage" WHERE "threadId" IS NULL`)).rows[0].n;
    check(loose === 0, 'backfill: every message has a threadId');
    const u1 = threads.find(t => t.userId === 'u1')!;
    check(u1.last === '2026-12-03 09:00:00', 'backfill: lastActiveAt = last message time');
    check(u1.first === '2026-12-01 10:00:00', 'backfill: createdAt = first message time');
    const u1Msgs = (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM "CoachMessage" WHERE "threadId" = $1`, [u1.id])).rows[0].n;
    check(u1Msgs === 3, 'backfill: u1 thread holds its 3 messages (nudge included)');
    const cross = (await pg.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM "CoachMessage" m JOIN "CoachThread" t ON t."id" = m."threadId" WHERE t."userId" <> m."userId"`,
    )).rows[0].n;
    check(cross === 0, 'backfill: no message lands in another user thread');
    // 같은 번호로 다시 오면(재요청) 막히는 열쇠 — 내 말 · 답 두 마디가 같은 번호를 쓸 수 있어야 한다
    await pg.exec(`INSERT INTO "CoachMessage" ("id","userId","role","text","requestId","threadId") VALUES ('r1','u2','user','a','req-1',NULL),('r2','u2','coach','b','req-1',NULL)`);
    let dup = false;
    try {
      await pg.exec(`INSERT INTO "CoachMessage" ("id","userId","role","text","requestId") VALUES ('r3','u2','coach','c','req-1')`);
    } catch {
      dup = true;
    }
    check(dup, 'unique: same user + requestId + role rejected, user and coach rows share requestId');
  } finally {
    await pg.close();
  }
}

// ── 2) 대화 저장(lib/coach/threads.ts) — 지금 스키마 그대로 ─────────────────
{
  const T = await import('@/lib/coach/threads');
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
  const now = new Date('2026-12-07T03:00:00Z');
  const uid = () => crypto.randomUUID();
  try {
    const U = (await db.user.create({ data: { email: 'u@test.invalid', nickname: 'U', password: 'x' } })).id;
    const V = (await db.user.create({ data: { email: 'v@test.invalid', nickname: 'V', password: 'x' } })).id;
    const A = uid(), B = uid();
    const turn = (threadId: string, said: string, reply: string, extra: Partial<Parameters<typeof T.persistTurn>[2]> = {}) =>
      ({ threadId, newThread: true, requestId: uid(), said, reply, source: null, now, ...extra });

    // B history excludes A
    const a1 = await T.persistTurn(db, U, turn(A, 'A 의 질문', 'A 의 답'));
    const b1 = await T.persistTurn(db, U, turn(B, 'B 의 질문', 'B 의 답', { now: new Date(now.getTime() + 5000) }));
    check(a1.ok && b1.ok, 'persist: new threads A and B created');
    const histB = await T.threadHistory(db, U, B, new Date(now.getTime() - 30 * DAY));
    check(histB.length === 2 && histB.every(l => !l.text.startsWith('A ')), 'B history excludes A');
    check(histB[0].role === 'user' && histB[1].role === 'coach', 'history: oldest first, roles kept');
    const histA = await T.threadHistory(db, U, A, new Date(now.getTime() - 30 * DAY));
    check(histA.every(l => !l.text.startsWith('B ')), 'A history excludes B');
    check((await T.threadHistory(db, V, A, new Date(0))).length === 0, 'history: other user sees nothing of A');

    // turn order — 한 트랜잭션에 만든 두 마디도 내 말이 먼저
    const msgsA = await T.threadMessages(db, U, A, now);
    check(msgsA.length === 2 && msgsA[0].role === 'user' && msgsA[1].role === 'coach', 'turn order');
    check(msgsA.every((m) => typeof m.requestId === 'string'), 'thread rows carry their request id (app clears saved-but-failed sends)');
    const thA = await db.coachThread.findUnique({ where: { id: A } });
    check(thA?.title === 'A 의 질문' && !thA.titleByUser && thA.kind === 'chat', 'persist: auto title from first message');

    // replay returns saved reply
    const r1 = uid();
    const p1 = await T.persistTurn(db, U, turn(A, '다시 보낼 말', '저장된 답', { newThread: false, requestId: r1, now: new Date(now.getTime() + 10_000) }));
    const rep = await T.findReplay(db, U, r1);
    check(p1.ok && rep?.text === '저장된 답' && rep.threadId === A && rep.coachId === (p1.ok ? p1.coachId : ''), 'replay returns saved reply');
    check((await T.findReplay(db, V, r1)) === null, 'replay: other user cannot see the reply');
    let dup = false;
    try {
      // 서버 동작처럼 트랜잭션 안에서 — 막히면 앞서 바꾼 lastActiveAt 도 되돌아간다
      await db.$transaction((tx) => T.persistTurn(tx, U, turn(A, '다시 보낼 말', '두번째 답', { newThread: false, requestId: r1 })));
    } catch {
      dup = true;
    }
    check(dup, 'replay: second persist with the same requestId is a unique violation');
    const lastA = await db.coachThread.findUnique({ where: { id: A } });
    check(lastA?.lastActiveAt.getTime() === now.getTime() + 10_000, 'persist: lastActiveAt moves to the turn time');

    // other owner
    const vInA = await T.persistTurn(db, V, turn(A, '남의 대화', 'x', { newThread: true }));
    check(!vInA.ok && vInA.reason === 'not-owner', 'other owner: persist rejected');
    check(!(await T.renameThread(db, V, A, '바꿈')) && !(await T.deleteThread(db, V, A)) && !(await T.clearThreadSource(db, V, A)), 'other owner: rename/delete/clear false');
    check((await db.coachThread.findUnique({ where: { id: A } }))?.title === 'A 의 질문', 'other owner: A unchanged');
    check((await T.threadSource(db, V, A)) === 'missing', 'other owner: source reads as missing');

    // rename
    check(await T.renameThread(db, U, A, '  새 이름  '), 'rename: own thread');
    const renamed = await db.coachThread.findUnique({ where: { id: A } });
    check(renamed?.title === '새 이름' && renamed.titleByUser, 'rename: trimmed and marked as user title');
    check(!(await T.renameThread(db, U, A, '')) && !(await T.renameThread(db, U, A, '가'.repeat(41))), 'rename: invalid titles refused');

    // persist into a deleted existing thread is rejected
    const D = uid();
    await T.persistTurn(db, U, turn(D, '지울 대화', '답'));
    check(await T.deleteThread(db, U, D), 'delete: own thread');
    check((await db.coachMessage.count({ where: { threadId: D } })) === 0, 'delete: its messages go too');
    const late = await T.persistTurn(db, U, turn(D, '늦게 온 답', '답', { newThread: false }));
    check(!late.ok && late.reason === 'gone', 'persist into a deleted existing thread is rejected');
    check((await db.coachThread.findUnique({ where: { id: D } })) === null && (await db.coachMessage.count({ where: { text: '늦게 온 답' } })) === 0, 'deleted thread not recreated, no rows');

    // source match uses jobId · record threads
    const R = uid();
    await T.persistTurn(db, U, turn(R, '리포트 질문', '답', { source: { kind: 'report', id: 'x', jobId: 'j1' }, now: new Date(now.getTime() + 20_000) }));
    check((await T.findSourceThread(db, U, 'report:x:j1', now)) === R, 'source: same record finds its thread');
    check((await T.findSourceThread(db, U, 'report:x:j2', now)) === null, 'source match uses jobId');
    check((await T.findSourceThread(db, V, 'report:x:j1', now)) === null, 'source: other user does not find it');
    const srcR = await T.threadSource(db, U, R);
    check(srcR !== 'missing' && srcR?.kind === 'report' && srcR.jobId === 'j1', 'source: stored on the thread');
    check(await T.clearThreadSource(db, U, R), 'clear source: own thread');
    check((await T.threadSource(db, U, R)) === null, 'clear source: thread keeps going without a record');
    await db.coachThread.update({ where: { id: R }, data: { source: { kind: 'report', id: 'x', jobId: 'j1' } } });

    // legacy send target — 기록 · 먼저 말 건 대화가 더 새로워도 그냥 대화로
    const N = await T.createNudgeThread(db, U, '코치가 먼저 · 어깨', new Date(now.getTime() + 30_000));
    await db.coachMessage.create({ data: { userId: U, threadId: N, role: 'coach', text: '어깨 어때요?', adjusts: UNREAD_NUDGE, createdAt: new Date(now.getTime() + 30_000) } });
    check((await T.plainThreadFor(db, U, now)) === A, 'legacy send target'); // A 가 +10초에 마지막으로 쓰였다(B 는 +5초)
    const nThread = await db.coachThread.findUnique({ where: { id: N } });
    check(nThread?.kind === 'nudge' && nThread.title === '코치가 먼저 · 어깨', 'nudge thread: kind nudge with its title');

    // legacy view includes unread nudges
    const legacy = await T.legacyView(db, U, now);
    check(legacy.some(m => m.text === '어깨 어때요?'), 'legacy view includes unread nudges');
    check(legacy.some(m => m.text === '저장된 답') && !legacy.some(m => m.text === 'B 의 답') && !legacy.some(m => m.text === '리포트 질문'), 'legacy view: newest plain thread rows only');
    check(legacy.every((m, i) => i === 0 || legacy[i - 1].createdAt.getTime() <= m.createdAt.getTime()), 'legacy view: oldest first');

    // list
    const list = await T.listThreads(db, U, now);
    check(list.map(t => t.id).join() === [N, R, A, B].join(), 'list: newest first');
    check(list.find(t => t.id === N)?.unread === 1 && list.find(t => t.id === A)?.unread === 0, 'list: unread counts');
    check(list.find(t => t.id === R)?.source?.jobId === 'j1' && list.find(t => t.id === A)?.source === null, 'list: record marked');
    check((await T.listThreads(db, V, now)).length === 0, 'list: V sees none of U');

    // adopt loose — 옛 앱 · 옛 서버가 번호 없이 쓴 마디
    await db.coachMessage.create({ data: { userId: U, role: 'user', text: '옛 앱에서 보냄', createdAt: new Date(now.getTime() + 40_000) } });
    check((await T.adoptLooseMessages(db, U)) === 1, 'adopt loose: first run moves one row');
    check((await T.adoptLooseMessages(db, U)) === 0, 'adopt loose: second run moves none');
    const adopted = await db.coachMessage.findFirst({ where: { text: '옛 앱에서 보냄' } });
    check(adopted?.threadId === A, 'adopt loose: goes into the plain thread');

    // prune
    const OLD = uid(), FRESH = uid();
    await db.coachThread.create({ data: { id: OLD, userId: U, title: '오래됨', lastActiveAt: new Date(now.getTime() - 31 * DAY), createdAt: new Date(now.getTime() - 40 * DAY) } });
    await db.coachMessage.create({ data: { userId: U, threadId: OLD, role: 'user', text: '오래된 말', createdAt: new Date(now.getTime() - 31 * DAY) } });
    await db.coachThread.create({ data: { id: FRESH, userId: V, title: '아직', lastActiveAt: new Date(now.getTime() - 29 * DAY) } });
    check((await T.pruneThreads(db, now)) === 1, 'prune: one thread older than 30 days');
    check((await db.coachThread.findUnique({ where: { id: OLD } })) === null && (await db.coachMessage.count({ where: { threadId: OLD } })) === 0, 'prune: thread and its rows deleted');
    check((await db.coachThread.findUnique({ where: { id: FRESH } })) !== null, 'prune: 29-day thread stays');
    check((await T.listThreads(db, V, now)).some(t => t.id === FRESH), 'list: 29-day thread still listed');

    // checkCoachRecord data — 기록 이름표는 DB 값으로 만든다
    const L = await import('@/lib/coach/record-label');
    const vs = await db.velocitySession.create({ data: { userId: U, date: new Date('2026-12-06T00:00:00Z'), fovDeg: 60 } });
    for (const seq of [1, 2]) await db.velocityPitch.create({ data: { sessionId: vs.id, userId: U, seq, rawKmh: 100, kmh: 100 } });
    check((await L.velocityRecordLabel(db, U, vs.id)) === '12월 6일 구속 측정 · 2구', 'checkCoachRecord data: velocity label from DB');
    /* 이름표는 요청 언어로(2026-12-11) — 같은 DB 값으로 영어 · 일본어 */
    check((await L.velocityRecordLabel(db, U, vs.id, 'en')) === 'Dec 6 velocity · 2 pitches' && (await L.velocityRecordLabel(db, U, vs.id, 'ja')) === '12月6日の球速測定・2球', 'checkCoachRecord data: velocity label in the request locale');
    check((await L.velocityRecordLabel(db, U, uid())) === null, 'checkCoachRecord data: missing record → null');
    check((await L.velocityRecordLabel(db, V, vs.id)) === null, 'checkCoachRecord data: other user record → null');
    check((await L.velocityRecordLabel(db, U, 'not-a-uuid')) === null, 'checkCoachRecord data: bad id → null');
    check(L.weekRecordLabel('2026-12-07', [{ date: '2026-12-07' }]) === '이번 주 계획', 'checkCoachRecord data: this week');
    check(L.weekRecordLabel('2026-11-30', [{ date: '2026-12-07' }]) === null && L.weekRecordLabel('2026-12-07', []) === null, 'checkCoachRecord data: another week → null');
    check(L.reportRecordLabel('2026-12-05T16:30:00.000Z') === '12월 6일 3D 리포트', 'report label: shooting date in KST');
    check(L.reportRecordLabel('') === '3D 리포트', 'report label: unknown date');

    // 같은 보내기 번호가 아직 AI 답을 쓰는 중이면 두 번째 자리를 잡지 않는다(값 · 하루 80마디 두 번 막기)
    const rq = uid();
    const seat = await db.coachLog.create({ data: { userId: U, kind: 'chat', model: 'm', ok: false, ms: 0, requestId: rq, createdAt: now } });
    check(await T.pendingSeat(db, U, rq, new Date(now.getTime() + 30_000)), 'pending seat: same request still writing → busy');
    check(!(await T.pendingSeat(db, V, rq, new Date(now.getTime() + 30_000))), 'pending seat: other user not blocked');
    check(!(await T.pendingSeat(db, U, rq, new Date(now.getTime() + 3 * 60_000))), 'pending seat: stale after 2 minutes (crashed request)');
    await db.coachLog.update({ where: { id: seat.id }, data: { ms: 1200, ok: true } });
    check(!(await T.pendingSeat(db, U, rq, new Date(now.getTime() + 30_000))), 'pending seat: finished AI call no longer blocks');

    // list cap 200
    const many = Array.from({ length: 205 }, (_, i) => ({ id: uid(), userId: V, title: `t${i}`, lastActiveAt: new Date(now.getTime() - i * 60_000) }));
    await db.coachThread.createMany({ data: many });
    check((await T.listThreads(db, V, now)).length === 200, 'list: capped at 200');
  } finally {
    await db.$disconnect();
    await server.stop();
    await pg.close();
  }
}

// ── 3) 보내기 길 약속(코드 읽기) — AI 기억은 그 대화에서만 ─────────────────
{
  const src = readFileSync('app/actions/coach-chat.ts', 'utf8');
  const send = src.slice(src.indexOf('export async function sendCoachMessage'), src.indexOf('/* ─', src.indexOf('export async function sendCoachMessage')));
  check(send.includes('threadHistory('), 'send uses thread history');
  check(!/coachMessage\.findMany\(\{\s*where:\s*\{\s*userId:\s*user\.id,\s*createdAt/.test(send), 'send never reads history by user only');
  // 2026-12-09 R2: 자리 잡기 · 저장은 lib/coach/threads.ts 의 seatBlock · openSeat · saveTurnChecked 로 옮겼다(같은 약속을 거기서 본다)
  const lib = readFileSync('lib/coach/threads.ts', 'utf8');
  const fn = (name: string) => lib.slice(lib.indexOf(`export async function ${name}(`), lib.indexOf('\n}\n', lib.indexOf(`export async function ${name}(`)));
  check(send.indexOf('findReplay(') > 0 && send.indexOf('findReplay(') < send.indexOf('openSeat('), 'send checks replay before taking an AI seat');
  check(/saveTurnChecked\(tx,/.test(send) && fn('saveTurnChecked').includes('persistTurn(db,'), 'send persists the turn inside the lock transaction');
  check(send.indexOf('seatBlock(') > 0 && send.indexOf('seatBlock(') < send.indexOf('openSeat(') && fn('seatBlock').includes('pendingSeat('), 'send checks a running seat for the same request before taking a new one');
  check(/openSeat\(tx, user\.id, \{ requestId:/.test(send) && /coachLog\.create\(\{[\s\S]{0,300}requestId: a\.requestId/.test(fn('openSeat')), 'send records the request id on the AI seat');
  // 앱 rpc 는 빠진 인자를 null 로 보낸다 — 새 대화의 '기록 없음'이 잘못된 기록으로 막히면 안 된다
  check(/source == null \? undefined/.test(send), 'send treats a null record argument as no record');
  const list = src.slice(src.indexOf('export async function loadCoachThreads'), src.indexOf('export async function loadCoachThread('));
  check(list.includes('consent: coachAiConsentCopy(locale)') && list.includes('left:'), 'thread list carries consent (in the request locale, 2026-12-11) and limits so a draft can render');
}

// ── 4) 앱 코치 화면 약속(코드 읽기) ──────────────────────────────────────────
{
  const ui = readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  /* 2026-12-11: 단추 이름은 언어 표(native/src/coach/i18n.ts recheck — '다시 확인' · 'Check again' · 'もう一度確認'). 약속은 그대로 — 누르면 닫지 않고 다시 불러온다 */
  const i18n = readFileSync('native/src/coach/i18n.ts', 'utf8');
  const at = ui.indexOf('label={t.recheck}');
  const retry = ui.slice(at - 400, at + 400);
  check(/recheck: '다시 확인'/.test(i18n) && at > 0 && !retry.includes('router.back()') && /void loadThread\(k\)|openInitial\(\)/.test(retry), "'다시 확인' retries loading instead of closing the coach");
  check(ui.includes('store.settle('), 'reloading a thread clears sends the server already saved');
  check(ui.includes('isBusyDraft('), 'leaving an unsent new conversation is guarded');
}

console.log(`coach threads DB: ${passed} checks passed (isolated PGlite only)`);
