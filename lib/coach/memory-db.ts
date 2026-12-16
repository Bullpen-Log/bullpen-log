import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { COACH_AI_PURPOSE, coachAiGrantId } from '@/lib/coach/ai-consent';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { MEMORY_MAX, checkMemory, memoryBlock, type MemoryWhy } from '@/lib/coach/memory';

/**
 * 코치가 기억하는 것의 저장(COACH-V2-5000-R2 12번). 표는 아직 제안이다(prisma/pending-migrations/20261216210000_coach_memory) — 서버 스위치 COACH_MEMORY 가
 * 켜져 있고 표가 실제로 있을 때만 산다. 그 전에는 도구 · 화면 · 기능 목록 어디에도 없다. schema.prisma 를 바꾸지 않으려고 정해진 SQL 로만 읽고 쓴다.
 * 모든 읽기 · 쓰기에 userId 가 들어간다. 기억은 확인한 그때의 AI 동의에 묶인다 — 동의를 거두면 함께 지우고, 다시 동의해도 되살아나지 않는다.
 * 쓰기는 부르는 쪽의 사용자 잠금(lockCoachChat) 트랜잭션 안에서 부른다.
 */
type Db = Prisma.TransactionClient;
export type Memory = { id: string; text: string; said: 'chat' | 'settings'; revision: number; savedAt: Date; confirmedAt: Date; grantId: string };
export type MemoryOp = 'on' | 'off' | 'add' | 'edit' | 'delete' | 'clear';

let found: boolean | null = null;
/** 표가 실제로 있나 — 서버 스위치와 상관없이. 없는 옛 스키마에서도 오류 없이 false(트랜잭션 안에서도 안전하다) */
async function memoryTables(db: Db): Promise<boolean> {
  if (found) return true;
  const [r] = await db.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public."CoachMemory"') IS NOT NULL AND to_regclass('public."CoachMemoryEvent"') IS NOT NULL AS ok`;
  return (found = r?.ok === true);
}
export const memoryReady = async (db: Db): Promise<boolean> => process.env.COACH_MEMORY === 'on' && (await memoryTables(db));
const grantNow = async (db: Db, userId: string) => coachAiGrantId(await consentRecordsOf(userId, COACH_AI_PURPOSE, db));
/**
 * 기록 한 줄 — 때는 이 사람의 앞 기록보다 늘 뒤다. 같은 천분의 1초에 겹치거나 서버 시계가 뒤로 가도 마지막에 한 일(끔)이 마지막 줄로 남는다(GPT 재검
 * PRIV-MEM-CLOCK). 쓰는 쪽은 모두 이 사람의 잠금 안이라 두 줄이 같은 앞 기록을 보지 않는다.
 */
const note = (db: Db, userId: string, op: MemoryOp, memoryId: string | null, grantId: string | null) =>
  db.$executeRaw`INSERT INTO "CoachMemoryEvent" ("id", "userId", "memoryId", "op", "grantId", "at")
    VALUES (${randomUUID()}, ${userId}, ${memoryId}, ${op}, ${grantId}, GREATEST(clock_timestamp() AT TIME ZONE 'UTC', (SELECT MAX("at") + interval '1 millisecond' FROM "CoachMemoryEvent" WHERE "userId" = ${userId})))`;

/** 켜져 있나 — 마지막 켬 · 끔. 켤 때의 동의가 지금 동의일 때만 */
export async function memoryOn(db: Db, userId: string, grant?: string | null): Promise<string | null> {
  const now = grant === undefined ? await grantNow(db, userId) : grant;
  if (!now) return null;
  const [e] = await db.$queryRaw<{ op: string; grantId: string | null }[]>`SELECT "op", "grantId" FROM "CoachMemoryEvent" WHERE "userId" = ${userId} AND "op" IN ('on', 'off') ORDER BY "at" DESC, "id" DESC LIMIT 1`;
  return e?.op === 'on' && e.grantId === now ? now : null;
}
export async function setMemoryOn(db: Db, userId: string, on: boolean): Promise<boolean> {
  const grant = await grantNow(db, userId);
  if (on && !grant) return false;
  if (!!(await memoryOn(db, userId, grant)) !== on) await note(db, userId, on ? 'on' : 'off', null, grant);
  return true;
}
/** 지금 동의로 확인한 것만 — 오래된 것부터(번호가 바뀌지 않게) */
export async function memoriesOf(db: Db, userId: string): Promise<Memory[]> {
  const grant = await grantNow(db, userId);
  return grant ? db.$queryRaw<Memory[]>`SELECT "id", "text", "said", "revision", "savedAt", "confirmedAt", "grantId" FROM "CoachMemory" WHERE "userId" = ${userId} AND "grantId" = ${grant} ORDER BY "savedAt", "id"` : [];
}

export type MemoryError = 'off' | 'full' | 'same' | 'gone' | MemoryWhy;
const lockAll = (db: Db, userId: string) => db.$queryRaw`SELECT "id" FROM "CoachMemory" WHERE "userId" = ${userId} FOR UPDATE`;
export async function addMemory(db: Db, userId: string, raw: string, said: 'chat' | 'settings'): Promise<{ ok: true; id: string } | { ok: false; why: MemoryError }> {
  const grant = await memoryOn(db, userId);
  if (!grant) return { ok: false, why: 'off' };
  const c = checkMemory(raw);
  if (!c.ok) return c;
  await lockAll(db, userId);
  const now = await memoriesOf(db, userId);
  if (now.some((m) => m.text === c.text)) return { ok: false, why: 'same' };
  if (now.length >= MEMORY_MAX) return { ok: false, why: 'full' };
  const id = randomUUID();
  await db.$executeRaw`INSERT INTO "CoachMemory" ("id", "userId", "text", "said", "grantId", "savedAt", "confirmedAt")
    VALUES (${id}, ${userId}, ${c.text}, ${said}, ${grant}, clock_timestamp() AT TIME ZONE 'UTC', clock_timestamp() AT TIME ZONE 'UTC')`;
  await note(db, userId, 'add', id, grant);
  return { ok: true, id };
}
export async function editMemory(db: Db, userId: string, i: { id: string; revision: number; text: string }): Promise<{ ok: true } | { ok: false; why: MemoryError }> {
  const grant = await memoryOn(db, userId);
  if (!grant) return { ok: false, why: 'off' };
  const c = checkMemory(i.text);
  if (!c.ok) return c;
  if ((await memoriesOf(db, userId)).some((m) => m.text === c.text && m.id !== i.id)) return { ok: false, why: 'same' };
  const n = await db.$executeRaw`UPDATE "CoachMemory" SET "text" = ${c.text}, "revision" = "revision" + 1, "confirmedAt" = clock_timestamp() AT TIME ZONE 'UTC', "said" = 'settings' WHERE "id" = ${i.id} AND "userId" = ${userId} AND "revision" = ${i.revision} AND "grantId" = ${grant}`;
  if (!n) return { ok: false, why: 'gone' };
  await note(db, userId, 'edit', i.id, grant);
  return { ok: true };
}
/** 끈 뒤에도 지울 수 있다 */
export async function deleteMemory(db: Db, userId: string, i: { id: string; revision: number }): Promise<{ ok: true } | { ok: false; why: MemoryError }> {
  const n = await db.$executeRaw`DELETE FROM "CoachMemory" WHERE "id" = ${i.id} AND "userId" = ${userId} AND "revision" = ${i.revision}`;
  if (!n) return { ok: false, why: 'gone' };
  await note(db, userId, 'delete', i.id, null);
  return { ok: true };
}
export async function clearMemory(db: Db, userId: string): Promise<number> {
  const n = await db.$executeRaw`DELETE FROM "CoachMemory" WHERE "userId" = ${userId}`;
  if (n) await note(db, userId, 'clear', null, null);
  return n;
}
/**
 * AI 끄기 — 기억을 모두 지우고 꺼 둔다(다시 동의해도 새로 켜야 한다). 기능을 잠시 꺼 둔 서버에서도 표가 있으면 지운다 — 스위치로 거르면 동의를 거둔
 * 글이 남았다가 기능을 다시 켤 때 그대로 남아 있다(GPT 재검 PRIV-420). 표가 없는 옛 스키마에서는 아무 일도 하지 않는다.
 */
export async function dropMemory(db: Db, userId: string): Promise<void> {
  if (!(await memoryTables(db))) return;
  await clearMemory(db, userId);
  await note(db, userId, 'off', null, null);
}
export const memoryEvents = (db: Db, userId: string) => db.$queryRaw<{ id: string; op: MemoryOp; at: Date }[]>`SELECT "id", "op", "at" FROM "CoachMemoryEvent" WHERE "userId" = ${userId} ORDER BY "at" DESC, "id" DESC LIMIT 10`;

/** 대화에 싣는 글 — 켜져 있을 때만 */
export async function memoryContext(db: Db, userId: string): Promise<string | null> {
  if (!(await memoryReady(db)) || !(await memoryOn(db, userId))) return null;
  return memoryBlock(await memoriesOf(db, userId));
}
