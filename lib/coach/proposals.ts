import 'server-only';
import { generationOf, sameGeneration } from '@/lib/coach/confirm';
import type { Prisma } from '@prisma/client';
import { keptOf, PROPOSAL_MS, readCards, readChoices, readFocus, type CardEnd, type CoachCard, type ShownChoice, type TurnRef } from '@/lib/coach/card';
import { BOUND_TOOLS, OPEN_TOOLS } from '@/lib/coach/tool-defs';

/**
 * 한 대화 안의 제안과 다룬 기록(COACH-V2-1216 1 · 4단계) — 저장은 마디의 act 칸 그대로(새 표 없음). 대화 · 마디를 지우면 같이 사라진다.
 */
type Db = Pick<Prisma.TransactionClient, 'coachMessage'>;
/** 되짚는 마디 수 — 화면에 보이는 대화(40마디)보다 넉넉히 */
const LOOK = 60;

/** 이 대화에서 마지막으로 다룬 기록 — 다른 대화의 것은 보지 않는다. 지금도 있는 기록인지는 쓰는 쪽이 다시 본다 */
export async function threadFocus(db: Db, userId: string, threadId: string | null): Promise<TurnRef | null> {
  if (!threadId) return null;
  const rows = await db.coachMessage.findMany({ where: { userId, threadId, role: 'coach' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: LOOK, select: { act: true } });
  for (const m of rows) {
    const f = readFocus(m.act);
    if (f) return f;
  }
  return null;
}

/** 바로 앞 답이 고르라고 보여 준 목록 — 그 뒤에 다른 답이 있었으면 없다(무엇의 '두 번째'인지 알 수 없다) */
export async function threadChoices(db: Db, userId: string, threadId: string | null): Promise<ShownChoice[]> {
  if (!threadId) return [];
  const last = await db.coachMessage.findFirst({ where: { userId, threadId, role: 'coach' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { act: true } });
  return readChoices(last?.act);
}

/**
 * 아직 누르지 않은 고치기 · 되돌리기 카드를 모두 무효로 — 부르는 쪽이 사용자 잠금 안에서 부른다. 마디 수가 아니라 카드가 사는 시간으로 찾는다(말이 많이 오간
 * 뒤에도 빠지지 않게). withdrawn — 사용자가 거둔다고 했으면 바로 앞 답의 다른 바꾸기 카드(달력 · 운동 …)도 같이 끝낸다
 */
export async function endBoundCards(db: Db, userId: string, threadId: string, end: CardEnd, withdrawn = false): Promise<number> {
  const order = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
  const where = { userId, threadId, role: 'coach' };
  const rows = await db.coachMessage.findMany({ where: { ...where, createdAt: { gte: new Date(Date.now() - PROPOSAL_MS - 60_000) } }, orderBy: order, select: { id: true, act: true } });
  const last = withdrawn ? await db.coachMessage.findFirst({ where, orderBy: order, select: { id: true, act: true } }) : null;
  if (last && !rows.some((m) => m.id === last.id)) rows.push(last);
  let n = 0;
  for (const m of rows) {
    const cards = readCards(m.act);
    const ends = (c: CoachCard) => !c.done && !c.end && (BOUND_TOOLS.has(c.tool) || (m.id === last?.id && !OPEN_TOOLS.has(c.tool)));
    if (!cards?.some(ends)) continue;
    const next = cards.map((c) => (ends(c) ? (n++, { ...c, end }) : c));
    await db.coachMessage.update({ where: { id: m.id }, data: { act: { ...keptOf(m.act), cards: next } as unknown as Prisma.InputJsonObject } });
  }
  return n;
}

/** 직전 제안의 유효 여부만 보낸다. 이전 요청의 인수나 카드 문구를 모델에 다시 넣지 않는다. */
export async function pendingEdit(db: Db & Parameters<typeof generationOf>[0], userId: string, threadId: string | null, floor: Date | null): Promise<boolean> {
  if (!threadId || !floor) return false;
  const now = Date.now();
  const message = await db.coachMessage.findFirst({
    where: { userId, threadId, role: 'coach', createdAt: { gte: new Date(Math.max(+floor, now - PROPOSAL_MS)) } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { act: true },
  });
  const proposed = readCards(message?.act)?.filter(c => c.tool === 'edit_pitch_log' && c.bind && !c.done && !c.end && !c.receipt &&
    c.changes?.length && c.expiresAt && Date.parse(c.expiresAt) > now);
  if (!proposed?.length) return false;
  const generation = await generationOf(db, userId);
  return !!generation.grant && proposed.some(c => sameGeneration(c, generation));
}
