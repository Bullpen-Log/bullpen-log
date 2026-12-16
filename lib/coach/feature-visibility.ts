import { ACT_LOG_TYPES, OPEN_SCREENS, readAct } from '@/lib/coach/act';
import { mentionsUnavailableFeature } from '@/lib/coach/ai-prompt';
import { readCards, type CoachCard } from '@/lib/coach/card';
import { VIEWS } from '@/lib/coach/views';
import { APPLY_TOOLS } from '@/lib/coach/tool-defs';

/** 저장된 옛 카드도 현재 열 수 있는 화면과 실행 도구만 통과시킨다. */
export function visibleCoachCard(card: CoachCard): boolean {
  /* 일정 카드의 이름 · 겹치는 일정 · 메모는 선수가 적은 말이다 — 낱말이 겹친다고 카드와 답을 숨기지 않는다. 앱이 쓴 제목만 본다 */
  const own = card.tool === 'calendar' || (card.tool === 'undo_change' && (card.args as { domain?: unknown } | undefined)?.domain === 'calendar');
  if (own) return !card.open && !mentionsUnavailableFeature(card.title);
  if ([card.title, ...card.lines, card.cta, card.confirm ?? ''].some(mentionsUnavailableFeature)) return false;
  if (card.open) {
    if (card.open.kind === 'screen') return card.tool === 'open_screen' && OPEN_SCREENS.includes(card.open.screen);
    /* COACH-V2-1216 — 서버가 만든 열기 · 돌아가기 카드. 화면 이름은 표(lib/coach/views.ts)에 있는 것만 */
    if (card.open.kind === 'view') return card.tool === 'open_view' && card.open.view in VIEWS;
    if (card.open.kind === 'back') return card.tool === 'go_back';
    return card.tool === 'draft_pitch_log' && card.open.kind === 'log' && ACT_LOG_TYPES.includes(card.open.type);
  }
  // armcare_today는 이제 open_screen으로만 제안한다. 옛 자동 생성 카드에는 선택한 단계가 없다.
  return card.tool !== 'armcare_today' && APPLY_TOOLS.has(card.tool) && !hiddenCoachData(card.args);
}

export function hiddenCoachData(data: unknown): boolean {
  if (typeof data === 'string') return mentionsUnavailableFeature(data);
  if (!data || typeof data !== 'object') return false;
  return Object.values(data).some(hiddenCoachData);
}

export function unavailableTurn(message: { text: string; act: unknown; goal?: unknown; adjusts?: unknown }) {
  if (mentionsUnavailableFeature(message.text) || hiddenCoachData(message.goal) || hiddenCoachData(message.adjusts)) return true;
  const cards = readCards(message.act);
  if (cards) return cards.some((card) => !visibleCoachCard(card));
  const act = message.act as { kind?: string } | null;
  return act?.kind === 'open' && !readAct(act);
}
