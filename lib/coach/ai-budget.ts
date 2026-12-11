/**
 * 코치 AI 월 상한을 반드시 지키는 값 셈(2026-12-11 COACH-AUDIT-FIX 5 · 결정 D5). 순수 파일.
 * - 자리를 잡을 때 한 마디가 부를 수 있는 모든 호출 몫을 조심 쪽으로 예약하고(값을 아직 모르므로), 끝나면 실제로 쓴 값(되돌기마다 그 응답의 모델 값)으로 바꾼다.
 * - 결과를 모르는 시도(시간 초과 · 연결 끊김 · 5xx — 제공자가 처리했을 수 있다)는 한 번 몫을 더해 센다. 처리되지 않은 것이 분명한 4xx · 529 는 세지 않는다.
 * - 들이기: 이번 달 쓴 값(끝난 값 + 아직 끝나지 않은 예약) + 이번 예약 ≤ 상한일 때만. 상한 근처에서는 막는다(넘지 않게). 상한을 올리지 않는다.
 */
import { AI_PRICE, AI_PRICE_MOST, costMicroOf, type AiUsage } from '@/lib/coach/ai-price';

/**
 * 한 마디의 보내기(시도) 상한 — 다시 보내기를 모두 더해서(되돌기를 넘어). 예약은 이 수를 전제로 하고, lib/coach/ai.ts 가 보내기 전마다 지킨다.
 * 답 받기 8(도구 되돌기 3 + 맺는 답 + 빈 답 다시 · 카드 말 고쳐 쓰기 · 욕 고쳐 쓰기 · 언어 고쳐 쓰기) + 결과 모르는 다시 보내기 2.
 * 결과를 모르는 시도는 값이 났을 수 있어 하나하나 센다(GPT 검수: 예약 7 에 12번 보냈다).
 */
export const RESERVE_CALLS = 10;
/**
 * 한 보내기의 글 크기 상한(직렬화한 요청 바이트) — 토큰은 바이트보다 많을 수 없어 입력 토큰의 위 끝이 된다. 넘으면 보내지 않는다(ai.ts)
 */
export const RESERVE_INPUT_BYTES = 200_000;
export const RESERVE_INPUT_TOKENS = RESERVE_INPUT_BYTES;
/** 출력 위 끝(max_tokens — 생각 포함) */
export const RESERVE_OUTPUT_TOKENS = 4_000;

/** 한 호출 몫 — 모델이 Haiku 가 아니면 대체 모델이 섞일 수 있어 가장 비싼 값, 입력은 캐시 쓰기 값까지 */
export function callReserveMicro(model = 'claude-haiku-5-5'): number {
  const p = model.includes('haiku') ? (AI_PRICE[model] ?? AI_PRICE_MOST) : AI_PRICE_MOST;
  return Math.ceil(Math.max(p.input, p.cacheWrite) * RESERVE_INPUT_TOKENS + p.output * RESERVE_OUTPUT_TOKENS);
}
export const turnReserveMicro = (model?: string) => RESERVE_CALLS * callReserveMicro(model);

/** 끝난 값 — 되돌기마다 그 응답의 모델 값 + 결과 모르는 시도는 한 번 몫씩 */
export function settleMicro(spend: readonly { model: string; usage: AiUsage }[], unknownCalls: number, model?: string): number {
  return spend.reduce((sum, s) => sum + costMicroOf(s.model, s.usage), 0) + Math.max(0, unknownCalls) * callReserveMicro(model);
}

/** 들여도 되나 — 쓴 값 + 이번 예약이 상한 안. 상한 0(끔)이면 늘 막는다 */
export const admitBudget = (monthMicro: number, reserveMicro: number, capUsd: number) => capUsd > 0 && monthMicro + reserveMicro <= capUsd * 1_000_000;
