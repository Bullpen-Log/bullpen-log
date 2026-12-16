import { reviseCueOf, withdrawsOf } from '@/lib/coach/intent';
import { closesOnSaid } from '~/coach/withdraw-model';

/**
 * 코치 카드의 지금 상태(COACH-UX-135 3) — 순수 파일(시험: scripts/native-coach-ux135-selftest.mts · native-coach-v2-selftest.mts).
 * 제안(눌러야 바뀜) · 초안(기록 화면을 채워 열 뿐, 저장은 그 화면에서) · 화면 열기(바뀌는 것 없음) · 적용됨(서버가 실행을 확인) · 지금 적용할 수 없음
 * (날짜가 지난 오늘 카드 · 없어진 카드 · 동의 없음 — 단추 없이 까닭만)을 섞지 않는다. 화면을 열거나 초안을 연 뒤에는 '열었다 · 저장은 그 화면에서'만 말한다.
 * COACH-V2-5000-R2: withdrawing(거뒀다 — 단추는 곧바로 닫고, 서버가 확인할 때까지 이렇게 보인다).
 * COACH-V2-1216: ended(새 제안으로 바뀜 · 시간 지남 — 서버에 남은 상태) · unknown(눌렀는데 답을 못 받음 — 저장됐다 · 안 됐다 말하지 않고 확인부터).
 */
export type CardPhase = 'proposed' | 'draft' | 'open' | 'opened' | 'drafted' | 'applied' | 'unavailable' | 'cancelled' | 'ended' | 'unknown' | 'withdrawing';
type CardLike = { open?: { kind: string } | null; done?: boolean; end?: string };
export type ReceiptView = { op: string; line: string | null; undo?: boolean; undone?: boolean; views: string[] };

/** 처음 그릴 때 — 서버가 '함'으로 표시한 카드는 적용됨(투구 초안은 그날 기록이 이미 있다는 뜻) */
export function initialCardPhase(card: CardLike): CardPhase {
  if (card.done) return 'applied';
  if (card.end) return card.end === 'cancelled' ? 'cancelled' : 'ended';
  if (card.open?.kind === 'log') return 'draft';
  if (card.open) return 'open';
  return 'proposed';
}

/** 화면 열기 · 초안 카드를 눌렀다 — 연 것뿐(저장 · 적용 아님) */
export const afterOpen = (card: CardLike): CardPhase => (card.open?.kind === 'log' ? 'drafted' : 'opened');

const TERMINAL = new Set(['stale', 'unavailable', 'consent']);
/** 적용 결과(서버 applyCoachCard · 끊김 null) → 다음 상태 · 보일 까닭. 이미 적용된 카드를 다시 눌러도 서버는 ok(두 번 실행하지 않는다) */
export function afterApply(r: unknown): { phase: CardPhase; error: string | null; retry: boolean } {
  if (!r || typeof r !== 'object') return { phase: 'proposed', error: null, retry: true };
  const o = r as { ok?: unknown; error?: unknown; code?: unknown };
  if (o.ok === true) return { phase: 'applied', error: null, retry: false };
  const error = typeof o.error === 'string' && o.error ? o.error : null;
  if (typeof o.code === 'string' && TERMINAL.has(o.code)) return { phase: 'unavailable', error, retry: false };
  return { phase: 'proposed', error, retry: true };
}

/** 적용 답을 못 받은 뒤 서버에 물은 상태(coachCardStatus) — 그것도 못 받으면 unknown */
export function afterStatus(r: unknown): { phase: CardPhase; receipt: ReceiptView | null } {
  const o = r && typeof r === 'object' ? (r as { state?: unknown; receipt?: unknown }) : null;
  const receipt = receiptOf(o);
  switch (o?.state) {
    case 'applied':
      return { phase: 'applied', receipt };
    case 'pending':
      return { phase: 'proposed', receipt: null };
    case 'cancelled':
      return { phase: 'cancelled', receipt: null };
    case 'superseded':
    case 'expired':
      return { phase: 'ended', receipt: null };
    case 'missing':
      return { phase: 'unavailable', receipt: null };
    default:
      return { phase: 'unknown', receipt: null };
  }
}
/** 서버 답 · 카드에 든 영수증 — 모양이 다르면 없는 것으로 */
export function receiptOf(r: unknown): ReceiptView | null {
  const x = r && typeof r === 'object' ? (r as { receipt?: unknown }).receipt : null;
  if (!x || typeof x !== 'object' || typeof (x as ReceiptView).op !== 'string') return null;
  const v = x as ReceiptView;
  return { op: v.op, line: typeof v.line === 'string' && v.line ? v.line : null, undo: v.undo === true, undone: v.undone === true, views: Array.isArray(v.views) ? v.views.filter((y) => typeof y === 'string') : [] };
}

/** 단추를 보이나 — 제안 · 초안 · 화면 열기(다시 열 수 있다) · 연 뒤. 적용됨 · 지금 불가 · 취소 · 끝난 제안 · 확인 중은 없다 */
export const cardActionable = (p: CardPhase): boolean => p === 'proposed' || p === 'draft' || p === 'open' || p === 'opened' || p === 'drafted';

type Closable = { done?: boolean; end?: string; open?: unknown; changes?: unknown };
/**
 * 서버가 끝낸 제안을 화면에서도 바로 닫는다(서버 lib/coach/proposals.ts endBoundCards 와 같은 규칙) — 새 고치기 제안이 왔거나 고쳐 말했으면 기다리던
 * 고치기 · 되돌리기 카드를, 거두는 말이면 바로 앞 답의 다른 바꾸기 카드(달력 · 운동 …)까지. 바뀐 것이 없으면 같은 배열
 */
export function retireCards<M extends { role: string; cards: readonly Closable[] }>(messages: M[], o: { said: string; proposed?: boolean }): M[] {
  const withdrawn = withdrawsOf(o.said);
  if (!o.proposed && !withdrawn && !reviseCueOf(o.said)) return messages;
  const last = messages.findLast((m) => m.role === 'coach');
  const ends = (m: M, k: Closable) => closesOnSaid(k, withdrawn && m === last);
  return messages.map((m) => (m.cards.some((k) => ends(m, k)) ? { ...m, cards: m.cards.map((k) => (ends(m, k) ? { ...k, end: withdrawn ? ('cancelled' as const) : ('superseded' as const) } : k)) } : m));
}

/**
 * 그릴 상태 — 서버에 저장된 끝이 먼저지만, 이 화면에서 눌러 저장된 것을 확인한 카드는 그대로 '적용됨'이다. 대화 목록의 카드는 다시 읽기 전까지 적용을
 * 모르므로, 다음 말이 앞 제안을 닫을 때 이미 저장한 카드까지 '바뀐 카드'로 보이던 것을 막는다
 */
export const shownPhase = (stored: CardPhase, local: CardPhase | null, held = false): CardPhase =>
  stored === 'applied' || local === 'applied' ? 'applied' : stored === 'ended' || stored === 'cancelled' ? stored : held ? 'withdrawing' : (local ?? stored);

/** 카드 맨 위 한 줄이 무엇을 말하나 — 거둔 · 끝난 제안에 '눌러야 바뀝니다'를 남기지 않는다(COACH-V2-5000-R2, 시뮬레이터에서 봄) */
export type CardHead = 'applied' | 'undone' | 'closed' | 'draft' | 'opened' | 'suggest' | 'needsTap';
export function cardHead(phase: CardPhase, undone: boolean, opens: boolean): CardHead {
  if (phase === 'applied') return undone ? 'undone' : 'applied';
  if (phase === 'unavailable' || phase === 'ended' || phase === 'cancelled' || phase === 'withdrawing') return 'closed';
  if (phase === 'draft' || phase === 'drafted') return 'draft';
  if (phase === 'open' || phase === 'opened') return 'opened';
  return opens ? 'suggest' : 'needsTap';
}
