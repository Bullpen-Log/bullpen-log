import type { ThreadSource } from '@/lib/coach/thread-rules';

/**
 * 코치 대화 화면 규칙(2026-12-08 대화 화면 다시 그리기, sinker-coach-chat-design) — 화면 코드에서 뗀 순수 계산.
 * 시험: scripts/native-coach-chat-selftest.mts
 */

/** 초안(저장 전) 대화의 머리 제목 */
export const DRAFT_TITLE = 'AI 코치';
export const threadTitle = (saved: boolean, title: string): string => (saved && title.trim() ? title : DRAFT_TITLE);

/** 바닥에서 이만큼 안이면 '바닥에서 읽는 중' — 새 답을 따라 내려간다 */
export const FOLLOW_SLACK = 80;

export type ScrollMetrics = { y: number; viewport: number; content: number };

export const isNearBottom = ({ y, viewport, content }: ScrollMetrics, slack = FOLLOW_SLACK): boolean => content - (y + viewport) <= slack;

/**
 * 대화가 길어졌을 때(새 마디 · 못 보낸 줄 · 카드 펼침) — 직접 보냈거나 바닥 근처였으면 따라 내려가고('follow'),
 * 지난 답을 읽던 중에 새 마디가 왔으면 자리를 두고 '최신 답변'을 보인다('mark'). 마디가 늘지 않은 길이 변화는 그대로('stay').
 * before 는 길어지기 직전의 굴린 자리 · 보이는 높이 · 내용 높이.
 */
export function followOnGrow({ before, force, added }: { before: ScrollMetrics; force: boolean; added: number }): 'follow' | 'mark' | 'stay' {
  if (force || isNearBottom(before)) return 'follow';
  return added > 0 ? 'mark' : 'stay';
}

/** 답 글을 문단으로 — 빈 줄에서 나누고, 한 줄 바꿈(목록 줄 등)은 문단 안에 그대로. 글자는 늘 평문(표시 언어 없음) */
export function readingParagraphs(text: string): string[] {
  return text
    .split(/\n[ \t]*\n+/)
    .map((p) => p.replace(/^\s+|\s+$/g, ''))
    .filter((p) => p.length > 0);
}

export type Suggestion = { label: string; draft: string };

/** 새 대화 첫 화면 추천 — 누르면 입력 칸의 초안만 채운다(보내지 않는다) */
const BASE_SUGGESTIONS: Suggestion[] = [
  { label: '오늘 훈련 점검', draft: '오늘 한 훈련을 같이 점검해 줘.' },
  { label: '최근 투구 돌아보기', draft: '최근 던진 투구를 같이 돌아봐 줘.' },
];
const RECORD_PROMPT: Record<ThreadSource['kind'], string> = {
  velocity: '이 기록에서 최고와 평균 구속은 어떻게 봐야 해?',
  report: '이 리포트에서 먼저 신경 쓸 동작이 뭐야?',
  week: '이번 주에 가장 집중할 훈련이 뭐야?',
};

/** 서버가 확인한 기록으로 연 대화면 그 기록에 맞는 질문 하나, 아니면(확인 전 · 확인 안 됨 · 기록 없음) 기본 두 개 */
export function chatSuggestions(source: ThreadSource | null, record: { ok: true; label: string } | { ok: false } | null): Suggestion[] {
  if (source && record?.ok) {
    const q = RECORD_PROMPT[source.kind];
    if (q) return [{ label: q, draft: q }];
  }
  return BASE_SUGGESTIONS;
}

/** 첫 화면 한 문장 — 낮은 창 24/30, 높은 창 28/34 */
export const emptyHeadlineType = (compact: boolean) => (compact ? { fontSize: 24, lineHeight: 30 } : { fontSize: 28, lineHeight: 34 });

export type OverflowKey = 'new' | 'rename' | 'delete' | 'settings' | 'cancel';

/** 머리 [⋯] — 새 대화 · 코치 설정은 늘, 이름 바꾸기 · 이 대화 지우기는 저장된 대화만. 취소는 끝 */
export function overflowMenu({ saved }: { saved: boolean }): { keys: OverflowKey[]; options: string[]; destructive?: number; cancel: number } {
  const keys: OverflowKey[] = saved ? ['new', 'rename', 'delete', 'settings', 'cancel'] : ['new', 'settings', 'cancel'];
  const LABEL: Record<OverflowKey, string> = { new: '새 대화', rename: '이름 바꾸기', delete: '이 대화 지우기', settings: '코치 설정', cancel: '취소' };
  const del = keys.indexOf('delete');
  return { keys, options: keys.map((k) => LABEL[k]), ...(del >= 0 ? { destructive: del } : {}), cancel: keys.length - 1 };
}

/** 입력 면 안 보내기 단추 — 보낼 수 있을 때만 행동 색으로 채운다 */
export function sendButtonState({ text, busy, blocked }: { text: string; busy: boolean; blocked: boolean }): 'ready' | 'busy' | 'disabled' {
  if (busy) return 'busy';
  return text.trim() && !blocked ? 'ready' : 'disabled';
}
