import 'server-only';
import type { Prisma } from '@prisma/client';
import { readCards, readEvidence, readFocus, type CardEnd, type TurnRef } from '@/lib/coach/card';
import { BOUND_TOOLS } from '@/lib/coach/tool-defs';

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

/** 아직 누르지 않은 고치기 · 되돌리기 카드를 모두 무효로 — 부르는 쪽이 사용자 잠금 안에서 부른다 */
export async function endBoundCards(db: Db, userId: string, threadId: string, end: CardEnd): Promise<number> {
  const rows = await db.coachMessage.findMany({ where: { userId, threadId, role: 'coach' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: LOOK, select: { id: true, act: true } });
  let n = 0;
  for (const m of rows) {
    const cards = readCards(m.act);
    if (!cards?.some((c) => BOUND_TOOLS.has(c.tool) && !c.done && !c.end)) continue;
    const next = cards.map((c) => (BOUND_TOOLS.has(c.tool) && !c.done && !c.end ? (n++, { ...c, end }) : c));
    await db.coachMessage.update({ where: { id: m.id }, data: { act: { cards: next, ...(readFocus(m.act) ? { focus: readFocus(m.act) } : {}), ...(readEvidence(m.act).length ? { evidence: readEvidence(m.act) } : {}) } as unknown as Prisma.InputJsonObject } });
  }
  return n;
}
