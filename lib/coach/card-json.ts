import type { Prisma } from '@prisma/client';
import type { CoachCard } from '@/lib/coach/card';

/** 카드들 · 다룬 기록 · 근거 → act 칸(JSON). keep — 고쳐 쓸 때 그 마디에 있던 다른 칸(focus · evidence)을 그대로 둔다 */
export const cardsJson = (cards: CoachCard[], keep: { focus?: unknown; evidence?: unknown; choices?: unknown } = {}) =>
  ({ cards, ...(keep.focus ? { focus: keep.focus } : {}), ...(Array.isArray(keep.evidence) && keep.evidence.length ? { evidence: keep.evidence } : {}), ...(Array.isArray(keep.choices) && keep.choices.length ? { choices: keep.choices } : {}) }) as unknown as Prisma.InputJsonObject;
