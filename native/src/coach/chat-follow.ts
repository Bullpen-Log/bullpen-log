import type { CoachLocale } from '@/lib/coach/locale';
import { coachName } from '@/lib/coach/names';
import type { ThreadSource } from '@/lib/coach/thread-rules';
import { coachCopy } from '~/coach/i18n';

/**
 * 코치 대화 화면 규칙(2026-12-08 대화 화면 다시 그리기, sinker-coach-chat-design) — 화면 코드에서 뗀 순수 계산.
 * 시험: scripts/native-coach-chat-selftest.mts
 */

/**
 * 초안(저장 전) 대화의 머리 제목 — 기본은 AI 코치의 한국어 이름. 화면은 지금 코치 이름(그 언어)을 넘긴다(2026-12-11 — 코치 바꾼 뒤 옛 이름이 남지 않게)
 */
export const DRAFT_TITLE = coachName('ai', 'ko').full;
export const threadTitle = (saved: boolean, title: string, fallback: string = DRAFT_TITLE): string => (saved && title.trim() ? title : fallback);

/** 바닥에서 이만큼 안이면 '바닥에서 읽는 중' — 새 답을 따라 내려간다 */
export const FOLLOW_SLACK = 80;

export type ScrollMetrics = { y: number; viewport: number; content: number };

export const isNearBottom = ({ y, viewport, content }: ScrollMetrics, slack = FOLLOW_SLACK): boolean => content - (y + viewport) <= slack;

/**
 * 따라가기 상태 — 화면이 끝을 따라가는 중인지(following), 아직 안 본 새 마디가 있는지(unseen), 마지막으로 센 마디 수(seen).
 * 끝에 있는지는 사용자가 손으로 굴린 것('user')만 정한다. 보내는 중 줄이 답으로 바뀌며 잠깐 짧아질 때 iOS 가 굴린 자리를
 * 끝으로 당기는데, 그것을 '끝으로 돌아왔다'로 읽으면 지난 답을 읽던 사람이 끝으로 끌려간다(2026-12-08 시뮬레이터에서 재현).
 */
export type FollowState = { following: boolean; unseen: boolean; seen: number };
export type FollowEvent =
  | { type: 'user'; metrics: ScrollMetrics }
  | { type: 'content'; count: number }
  | { type: 'send' }
  | { type: 'latest' };

/** 대화를 열 때 · 바꿀 때 — 안 읽은 마디에 맞춰 중간에서 열었으면 따라가지 않는다 */
export const followStart = (count: number, atEnd = true): FollowState => ({ following: atEnd, unseen: false, seen: count });

/** 한 사건 뒤의 상태와 끝으로 굴릴지 */
export function followStep(s: FollowState, e: FollowEvent): { state: FollowState; scroll: boolean } {
  switch (e.type) {
    case 'user': {
      const following = isNearBottom(e.metrics);
      return { state: { ...s, following, unseen: following ? false : s.unseen }, scroll: false };
    }
    case 'send':
    case 'latest':
      return { state: { ...s, following: true, unseen: false }, scroll: true };
    case 'content': {
      const added = e.count - s.seen;
      if (s.following) return { state: { ...s, seen: e.count, unseen: false }, scroll: true };
      return { state: { ...s, seen: e.count, unseen: s.unseen || added > 0 }, scroll: false };
    }
  }
}

/** 답 글을 문단으로 — 빈 줄에서 나누고, 한 줄 바꿈(목록 줄 등)은 문단 안에 그대로. 글자는 늘 평문(표시 언어 없음) */
export function readingParagraphs(text: string): string[] {
  return text
    .split(/\n[ \t]*\n+/)
    .map((p) => p.replace(/^\s+|\s+$/g, ''))
    .filter((p) => p.length > 0);
}

/**
 * 새 대화 첫 화면 주제 카드(12-09) — 알약 두 개 대신 넓은 카드 한 장: 아이콘 · 제목 · 한 줄 설명. 누르면 입력 칸의 초안만 채운다(보내지 않는다).
 * 설명은 실제로 채워질 질문의 예고이고, 없는 정보를 약속하지 않는다. 서버가 확인한 기록으로 연 대화면 그 기록 질문 카드가 먼저.
 */
export type TopicIcon = 'dumbbell' | 'gauge' | 'film' | 'log';
export type Topic = { icon: TopicIcon; title: string; sub: string; draft: string };

/* 추천 질문은 선수가 보낼 초안이라 선수 말투 그대로(앱 문구 규칙 밖) — 글은 coach/i18n.ts topic* */
const RECORD_TOPIC: Record<ThreadSource['kind'], { icon: TopicIcon; key: 'topicVelocityDraft' | 'topicReportDraft' | 'topicWeekDraft' }> = {
  velocity: { icon: 'gauge', key: 'topicVelocityDraft' },
  report: { icon: 'film', key: 'topicReportDraft' },
  week: { icon: 'log', key: 'topicWeekDraft' },
};

export function chatTopic(source: ThreadSource | null, record: { ok: true; label: string } | { ok: false } | null, locale: CoachLocale = 'ko'): Topic {
  const t = coachCopy(locale);
  if (source && record?.ok) {
    const r = RECORD_TOPIC[source.kind];
    if (r) return { icon: r.icon, title: t[r.key], sub: record.label, draft: t[r.key] };
  }
  return { icon: 'dumbbell', title: t.topicBaseDraft, sub: t.topicBaseSub, draft: t.topicBaseDraft };
}

/**
 * 입력창 뒤 빛(12-09) — 위쪽 멈춘 빛 대신 입력 캡슐 밑에 기준을 둔 빛. 자판과 함께 입력과 한 몸으로 오르내리고, 대화 중에도 은은하게 남는다.
 * 입력에 초점이 있으면 조금 밝아진다. 값은 첫 시안(파랑 · 보라의 가장 진한 곳 불투명도)
 */
export const GLOW = { below: 16, height: 140 } as const;
export const composerGlow = (focused: boolean): { blue: number; violet: number } => (focused ? { blue: 0.22, violet: 0.1 } : { blue: 0.14, violet: 0.06 });

/** 첫 화면 한 문장 — 낮은 창 24/30, 높은 창 28/34 */
export const emptyHeadlineType = (compact: boolean) => (compact ? { fontSize: 20, lineHeight: 27 } : { fontSize: 22, lineHeight: 29 });

export type OverflowKey = 'new' | 'rename' | 'delete' | 'settings';
export function overflowMenu({ saved, main = false }: { saved: boolean; main?: boolean }): OverflowKey[] {
  /* 메인 대화(2026-12-09)는 이름이 늘 '메인 대화'라 이름 바꾸기가 없다. 지우기는 마디만 비운다 */
  if (main) return ['new', 'settings', 'delete'];
  return saved ? ['new', 'rename', 'settings', 'delete'] : ['new', 'settings'];
}

/** 입력 면 안 보내기 단추 — 보낼 수 있을 때만 행동 색으로 채운다 */
export function sendButtonState({ text, busy, blocked }: { text: string; busy: boolean; blocked: boolean }): 'ready' | 'busy' | 'disabled' {
  if (busy) return 'busy';
  return text.trim() && !blocked ? 'ready' : 'disabled';
}
