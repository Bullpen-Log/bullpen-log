import 'server-only';
import { effectiveMemories, confirmedFocus } from '@/lib/coach/coaching-focus';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { COACH_AI_PURPOSE, coachAiGrantId } from '@/lib/coach/ai-consent';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { coachDay, isDay } from '@/lib/coach/period';
import { MEMORY_MAX, checkMemory, memoryEnd, memoryBlock, type MemoryWhy } from '@/lib/coach/memory';

/**
 * 계정별 선택 기능. 운영 외 환경은 명시적으로 켜야 하며 두 표가 모두 있을 때만 사용합니다.
 * COACH_MEMORY=off 로 새 저장·참조를 중지해도 동의 철회 시에는 기존 기억을 삭제합니다.
 * 모든 읽기 · 쓰기에 userId 가 들어간다. 기억은 확인한 그때의 AI 동의에 묶인다 — 동의를 거두면 함께 지우고, 다시 동의해도 되살아나지 않는다.
 * 쓰기는 부르는 쪽의 사용자 잠금(lockCoachChat) 트랜잭션 안에서 부른다.
 */
type Db = Prisma.TransactionClient;
export type Memory = { until?: string; id: string; text: string; said: 'chat' | 'settings'; revision: number; savedAt: Date; confirmedAt: Date; grantId: string };
export type MemoryOp = 'on' | 'off' | 'add' | 'edit' | 'delete' | 'clear';

let found: boolean | null = null;
/** 표가 실제로 있나 — 서버 스위치와 상관없이. 없는 옛 스키마에서도 오류 없이 false(트랜잭션 안에서도 안전하다) */
async function memoryTables(db: Db): Promise<boolean> {
  if (found) return true;
  const [r] = await db.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public."CoachMemory"') IS NOT NULL AND to_regclass('public."CoachMemoryEvent"') IS NOT NULL AS ok`;
  return (found = r?.ok === true);
}
export const memoryReady = async (db: Db): Promise<boolean> => (process.env.COACH_MEMORY ?? (process.env.VERCEL_ENV === 'production' ? 'on' : 'off')) === 'on' && (await memoryTables(db));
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
  return grant ? rowsForGrant(db, userId, grant) : [];
}
async function rowsForGrant(db: Db, userId: string, grant: string) {
  // Compatible with the original optional table during rollout.
  return db.$queryRaw<Memory[]>`SELECT "id", "text", "said", "revision", "savedAt", "confirmedAt", "grantId", to_jsonb(m)->>'untilDate' AS "until"
    FROM "CoachMemory" m WHERE "userId" = ${userId} AND "grantId" = ${grant}
    AND COALESCE(to_jsonb(m)->>'untilDate', '9999-12-31') >= ${coachDay()} ORDER BY "savedAt", "id"`;
}

// 설정에서만 이전 판의 기억도 확인·삭제한다. 전송은 memoriesOf와 memoryOn만 거친다.
export async function manageableMemories(db: Db, userId: string): Promise<Memory[]> {
  const latest = (await consentRecordsOf(userId, COACH_AI_PURPOSE, db))[0];
  if (!latest || latest.revokedAt) return [];
  return rowsForGrant(db, userId, latest.id);
}

// 재동의 트랜잭션 안에서만 호출. 이전 스위치와 변경 이력은 이전 동의에 남아 있어 기본은 꺼짐이다.
export async function renewMemoryGrant(db: Db, userId: string, previous: string, next: string) {
  if (!(await memoryTables(db))) return;
  await db.$executeRaw`UPDATE "CoachMemory" SET "grantId" = ${next} WHERE "userId" = ${userId} AND "grantId" = ${previous}`;
}

export async function supportsDeadline(db: Db) {
  const [r] = await db.$queryRaw<{ ok: boolean }[]>`SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public."CoachMemory"') AND attname = 'untilDate' AND NOT attisdropped) AS ok`;
  return r?.ok === true;
}
export type MemoryError = 'off' | 'full' | 'same' | 'gone' | MemoryWhy;
const lockAll = (db: Db, userId: string) => db.$queryRaw`SELECT "id" FROM "CoachMemory" WHERE "userId" = ${userId} FOR UPDATE`;
export async function addMemory(db: Db, userId: string, raw: string, said: 'chat' | 'settings', until?: string | null): Promise<{ ok: true; id: string } | { ok: false; why: MemoryError }> {
  const grant = await memoryOn(db, userId);
  if (!grant) return { ok: false, why: 'off' };
  const c = checkMemory(raw);
  if (!c.ok) return c;
  const day = coachDay();
  const parsed = memoryEnd(c.text, day);
  const end = until === undefined ? parsed : until;
  if (parsed === false || (parsed && parsed !== end) || (end !== null && (!isDay(end) || end < day || !(await supportsDeadline(db))))) return { ok: false, why: 'gone' };
  await lockAll(db, userId);
  await db.$executeRaw`DELETE FROM "CoachMemory" m WHERE "userId" = ${userId} AND to_jsonb(m)->>'untilDate' < ${day}`;
  const now = await memoriesOf(db, userId);
  if (now.some((m) => m.text === c.text)) return { ok: false, why: 'same' };
  if (now.length >= MEMORY_MAX) return { ok: false, why: 'full' };
  const id = randomUUID();
  await db.$executeRaw`INSERT INTO "CoachMemory" ("id", "userId", "text", "said", "grantId", "savedAt", "confirmedAt")
    VALUES (${id}, ${userId}, ${c.text}, ${said}, ${grant}, clock_timestamp() AT TIME ZONE 'UTC', clock_timestamp() AT TIME ZONE 'UTC')`;
  if (end) await db.$executeRaw`UPDATE "CoachMemory" SET "untilDate" = ${end}::date WHERE "id" = ${id} AND "userId" = ${userId}`;
  await note(db, userId, 'add', id, grant);
  return { ok: true, id };
}
export async function editMemory(db: Db, userId: string, i: { id: string; revision: number; text: string; source?: 'chat' }): Promise<{ ok: true } | { ok: false; why: MemoryError }> {
  const grant = await memoryOn(db, userId);
  if (!grant) return { ok: false, why: 'off' };
  const c = checkMemory(i.text);
  if (!c.ok) return c;
  const active = await memoriesOf(db, userId);
  const current = active.find(m => m.id === i.id && m.revision === i.revision);
  const end = memoryEnd(c.text, coachDay());
  // Editing the words never renews or removes an approved deadline.
  if (!current || end === false || (end && end !== current.until)) return { ok: false, why: 'gone' };
  if (active.some((m) => m.text === c.text && m.id !== i.id)) return { ok: false, why: 'same' };
  const n = await db.$executeRaw`UPDATE "CoachMemory" SET "text" = ${c.text}, "revision" = "revision" + 1, "confirmedAt" = clock_timestamp() AT TIME ZONE 'UTC', "said" = ${i.source ?? 'settings'} WHERE "id" = ${i.id} AND "userId" = ${userId} AND "revision" = ${i.revision} AND "grantId" = ${grant}`;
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
  return (await coachingMemory(db,userId)).block;
}

export async function coachingMemory(db: Db,userId:string) {
  if (!(await memoryReady(db)) || !(await memoryOn(db,userId))) return {block:null, focus:null, enabled:false};
  const rows=await memoriesOf(db,userId);
  return {block:memoryBlock(effectiveMemories(rows)), focus:confirmedFocus(rows,coachDay()), enabled:true};
}
