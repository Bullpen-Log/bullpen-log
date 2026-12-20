'use server';

import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/dal';
import { coachPaid } from '@/lib/coach-access';
import { lockCoachChat } from '@/lib/coach/threads';
import { coachLocaleFor } from '@/lib/coach/locale-server';
import { copyOf } from '@/lib/coach/server-copy';
import { MEMORY_MAX, isPreference } from '@/lib/coach/memory';
import { clearMemory, deleteMemory, editMemory, manageableMemories, memoryEvents, memoryOn, memoryReady, setMemoryOn, type MemoryError } from '@/lib/coach/memory-db';
import type { Prisma } from '@prisma/client';

/**
 * 코치 설정 › 코치가 기억하는 것(COACH-V2-5000-R2 12번) — 켜기 · 항목마다 고치기 · 지우기 · 모두 지우기와 최근 바뀐 때. 기능이 아직 없으면 ready: false
 * (앱은 줄을 그리지 않는다). 모두 사용자 잠금 안에서 — AI 끄기와 겹쳐도 지운 뒤에 되살아나지 않는다.
 */
export type CoachMemoryView = {
  ready: boolean;
  on: boolean;
  max: number;
  items: { id: string; text: string; revision: number; said: 'chat' | 'settings'; confirmedAt: string; until?: string; preference?: boolean }[];
  log: { id: string; op: 'on' | 'off' | 'add' | 'edit' | 'delete' | 'clear'; at: string }[];
};
type Result = { ok: true; view: CoachMemoryView } | { ok: false; error: string; view?: CoachMemoryView };

const NONE: CoachMemoryView = { ready: false, on: false, max: MEMORY_MAX, items: [], log: [] };
async function viewOf(db: Prisma.TransactionClient, userId: string): Promise<CoachMemoryView> {
  if (!(await memoryReady(db))) return NONE;
  const on = !!(await memoryOn(db, userId));
  const items = await manageableMemories(db, userId);
  const log = await memoryEvents(db, userId);
  return { ready: true, on, max: MEMORY_MAX, items: items.map((m) => ({ id: m.id, text: m.text, revision: m.revision, said: m.said, confirmedAt: m.confirmedAt.toISOString(), ...(m.until ? { until: m.until } : {}), preference: isPreference(m.text) })), log: log.map((e) => ({ id: e.id, op: e.op, at: e.at.toISOString() })) };
}
async function who() {
  const user = await requireUser();
  const locale = await coachLocaleFor(user.id);
  const p = (await coachPaid(user)) ? await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { status: true } }) : null;
  return { user, locale, active: p?.status === 'active' };
}
const TEXT: Record<MemoryError, Parameters<typeof copyOf>[0]> = {
  off: 'memoryOff', full: 'memoryFull', same: 'memorySame', gone: 'stateChanged', empty: 'memoryEmpty', long: 'memoryLong', 'not-said': 'memoryEmpty', health: 'memoryHealth', contact: 'memoryContact', order: 'memoryOrder',
};
async function change(run: (tx: Prisma.TransactionClient, userId: string) => Promise<MemoryError | 'needs-ai' | null>): Promise<Result> {
  const { user, locale, active } = await who();
  if (!active) return { ok: false, error: copyOf('notStarted', locale) };
  return prisma.$transaction(async (tx): Promise<Result> => {
    await lockCoachChat(tx, user.id);
    if (!(await memoryReady(tx))) return { ok: false, error: copyOf('cardCannotRun', locale) };
    const why = await run(tx, user.id);
    const view = await viewOf(tx, user.id);
    return why ? { ok: false, error: copyOf(why === 'needs-ai' ? 'memoryNeedsAi' : TEXT[why], locale), view } : { ok: true, view };
  });
}
const idOf = (raw: unknown): { id: string; revision: number } | null => {
  const r = raw as { id?: unknown; revision?: unknown } | null;
  return r && typeof r === 'object' && typeof r.id === 'string' && Number.isInteger(r.revision) ? { id: r.id, revision: r.revision as number } : null;
};

export async function loadCoachMemory(): Promise<Result> {
  const { user, locale, active } = await who();
  return active ? { ok: true, view: await viewOf(prisma, user.id) } : { ok: false, error: copyOf('notStarted', locale) };
}
export async function setCoachMemoryOn(on: unknown): Promise<Result> {
  return change(async (tx, id) => ((await setMemoryOn(tx, id, on === true)) ? null : 'needs-ai'));
}
export async function editCoachMemory(raw: unknown): Promise<Result> {
  return change(async (tx, id) => {
    const at = idOf(raw);
    const r = at ? await editMemory(tx, id, { ...at, text: String((raw as { text?: unknown }).text ?? '') }) : ({ ok: false, why: 'gone' } as const);
    return r.ok ? null : r.why;
  });
}
export async function deleteCoachMemory(raw: unknown): Promise<Result> {
  return change(async (tx, id) => {
    const at = idOf(raw);
    const r = at ? await deleteMemory(tx, id, at) : ({ ok: false, why: 'gone' } as const);
    return r.ok ? null : r.why;
  });
}
export async function clearCoachMemory(): Promise<Result> {
  return change(async (tx, id) => {
    await clearMemory(tx, id);
    return null;
  });
}
