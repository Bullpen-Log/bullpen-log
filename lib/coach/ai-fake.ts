/**
 * 시연 · 시험용 가짜 코치 AI(2026-12-07 대화 여러 개) — 돈이 드는 실제 호출 없이 대화 흐름을 확인한다.
 * 개발 서버에서 COACH_AI_FAKE=1 일 때만 켜진다. 운영(NODE_ENV=production)에서는 깃발이 있어도 늘 꺼진다.
 */
import type { ChatTurn } from '@/lib/coach/ai';

type FakeEnv = { COACH_AI_FAKE?: string; NODE_ENV?: string };

/** 가짜 AI 가 켜졌나 — 개발 서버 + 깃발일 때만. 열쇠 없는 개발 서버에서도 AI 판정(열쇠 있음)을 통과시킨다 */
export const fakeAiOn = (env: FakeEnv): boolean => env.COACH_AI_FAKE === '1' && env.NODE_ENV !== 'production';

export function fakeChatTurn(text: string, env: FakeEnv): ChatTurn | null {
  if (!fakeAiOn(env)) return null;
  return { ok: true, reply: `시험 답이에요. "${Array.from(text).slice(0, 40).join('')}" 잘 받았어요.`, model: 'fake', usage: {}, ms: 0, rounds: 0, spend: [], unknownCalls: 0 };
}
