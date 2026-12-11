/**
 * 코치 카드의 지금 상태(COACH-UX-135 3) — 순수 파일(시험: scripts/native-coach-ux135-selftest.mts).
 * 제안(눌러야 바뀜) · 초안(기록 화면을 채워 열 뿐, 저장은 그 화면에서) · 화면 열기(바뀌는 것 없음) · 적용됨(서버가 실행을 확인) · 지금 적용할 수 없음
 * (날짜가 지난 오늘 카드 · 없어진 카드 · 동의 없음 — 단추 없이 까닭만)을 섞지 않는다. 화면을 열거나 초안을 연 뒤에는 '열었다 · 저장은 그 화면에서'만 말한다.
 */
export type CardPhase = 'proposed' | 'draft' | 'open' | 'opened' | 'drafted' | 'applied' | 'unavailable' | 'cancelled';
type CardLike = { open?: { kind: string } | null; done?: boolean };

/** 처음 그릴 때 — 서버가 '함'으로 표시한 카드는 적용됨(투구 초안은 그날 기록이 이미 있다는 뜻) */
export function initialCardPhase(card: CardLike): CardPhase {
  if (card.done) return 'applied';
  if (card.open?.kind === 'log') return 'draft';
  if (card.open?.kind === 'screen') return 'open';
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

/** 단추를 보이나 — 제안 · 초안 · 화면 열기(다시 열 수 있다) · 연 뒤. 적용됨 · 지금 불가 · 취소는 없다 */
export const cardActionable = (p: CardPhase): boolean => p === 'proposed' || p === 'draft' || p === 'open' || p === 'opened' || p === 'drafted';
