import type { CoachLocale } from '@/lib/coach/locale';
import { coachName } from '@/lib/coach/names';
import { shortDay, typeName } from '@/lib/coach/pitch-ref';
import type { ThreadSource } from '@/lib/coach/thread-rules';
import { coachCopy } from '~/coach/i18n';
import { uxCopy } from '~/coach/i18n-ux';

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

/** 대화를 세울 자리 — 마디가 있으면 마지막 답, 빈 대화면 맨 위(첨부 미리보기로 추천이 창보다 길어지면 끝으로 굴러 제목이 머리 뒤에 가려졌다) */
export const restPlace = (empty: boolean): 'top' | 'end' => (empty ? 'top' : 'end');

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
 * 첫 화면 추천 카드(UX-135 6) — 확인된 기록으로 연 대화면 그 기록 질문이 먼저, 그다음 서버가 확인한 사실로 고른 열쇠(starters). 최대 2장.
 * 서버 열쇠가 없으면(옛 서버 · 아직 못 받음) 예전처럼 한 장. 없는 기록을 약속하지 않는다(열쇠는 서버가 실제 기록을 보고 준다)
 */
export const TOPIC_MAX = 2;
export function chatTopics(
  source: ThreadSource | null,
  record: { ok: true; label: string } | { ok: false } | null,
  locale: CoachLocale,
  starters: { keys: readonly string[]; lastThrow: { date: string; type: string } | null } | null
): Topic[] {
  const first = chatTopic(source, record, locale);
  if (!starters?.keys.length) return [first];
  const u = uxCopy(locale);
  const out: Topic[] = source && record?.ok ? [first] : [];
  for (const k of starters.keys) {
    if (out.length >= TOPIC_MAX) break;
    if (k === 'pain') out.push({ icon: 'log', title: u.starterPainTitle, sub: u.starterPainSub, draft: u.starterPainDraft });
    else if (k === 'throw' && starters.lastThrow) {
      /* 날 · 종류를 그 언어의 말로 — 서버는 저장된 값(2026-12-15 · 캐치볼)을 준다 */
      const date = shortDay(starters.lastThrow.date, locale);
      const type = typeName(starters.lastThrow.type, locale);
      out.push({ icon: 'gauge', title: u.starterThrowTitle, sub: u.starterThrowSub(date, type), draft: u.starterThrowDraft(date, type) });
    } else if (k === 'week') out.push({ icon: 'log', title: u.starterWeekTitle, sub: u.starterWeekSub, draft: u.starterWeekDraft });
    else if (k === 'base' && !out.some((t) => t.draft === first.draft)) out.push(first);
  }
  return out.length ? out : [first];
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

/** 입력 한도(서버도 500자에서 막는다) — 450자부터 남은 양을 보이고, 500자면 더 붙인 글이 들어가지 않았다고 알린다(C34) */
export const COMPOSER_MAX = 500;
export const COMPOSER_NEAR = 450;
export function composerLimitOf(len: number): { kind: 'near' | 'full'; len: number } | null {
  if (len >= COMPOSER_MAX) return { kind: 'full', len: COMPOSER_MAX };
  return len >= COMPOSER_NEAR ? { kind: 'near', len } : null;
}

/* 글자 묶음(grapheme)이 이어지는 코드 — ZWJ · 이음 뒤 · 이체 선택자 · 결합 부호 · 피부색 · 태그 · 한글 가운뎃 · 끝소리 자모 */
function joinsPrevious(cp: number, prev: number): boolean {
  return (
    prev === 0x200d ||
    cp === 0x200d ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x1dc0 && cp <= 0x1dff) ||
    (cp >= 0x20d0 && cp <= 0x20ff) ||
    (cp >= 0xfe20 && cp <= 0xfe2f) ||
    (cp >= 0x1f3fb && cp <= 0x1f3ff) ||
    (cp >= 0xe0020 && cp <= 0xe007f) ||
    (cp >= 0x1160 && cp <= 0x11ff) ||
    (cp >= 0xd7b0 && cp <= 0xd7ff)
  );
}

type Segmenter = new (locale?: string, opts?: { granularity: 'grapheme' }) => { segment(s: string): Iterable<{ segment: string }> };

/**
 * 앞에서부터 UTF-16 max 단위 안에 드는 글자 묶음만 — 이모지 · 결합 글자를 자르지 않는다(네이티브 maxLength 의 rangeOfComposedCharacterSequence 와 같은 뜻).
 * Intl.Segmenter 가 있으면 그것, 없으면 위 규칙(useSegmenter false 는 시험용)
 */
export function cutUnits(s: string, max: number, useSegmenter = true): string {
  if (s.length <= max) return s;
  if (max <= 0) return '';
  const Seg = useSegmenter ? (Intl as unknown as { Segmenter?: Segmenter }).Segmenter : undefined;
  let out = '';
  if (typeof Seg === 'function') {
    for (const { segment } of new Seg(undefined, { granularity: 'grapheme' }).segment(s)) {
      if (out.length + segment.length > max) break;
      out += segment;
    }
    return out;
  }
  let cluster = '';
  let prev = -1;
  /* 국기 = 지역 표시 문자 둘(🇰🇷) — 이어진 것은 1·2, 3·4 … 로 짝짓는다(Hermes 에는 Intl.Segmenter 가 없어 이 길을 탄다 — GPT 기기 확인) */
  let ri = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    const isRi = cp >= 0x1f1e6 && cp <= 0x1f1ff;
    const pairsRi = isRi && ri % 2 === 1;
    ri = isRi ? ri + 1 : 0;
    if (cluster && !pairsRi && !joinsPrevious(cp, prev)) {
      if (out.length + cluster.length > max) return out;
      out += cluster;
      cluster = '';
    }
    cluster += ch;
    prev = cp;
  }
  return out.length + cluster.length > max ? out : out + cluster;
}

/**
 * 입력 한도를 앱 코드에서(C34 재확인) — 네이티브 maxLength 를 쓰면 iOS 여러 줄 입력이 잘라 넣은 글을 기본 글자 속성(검정)으로 다시 넣어
 * 어두운 화면에서 붙인 글이 안 보였다(RCTBackedTextInputDelegateAdapter 의 잘라 넣기 길). 그 길을 타지 않게 한도를 빼고, 바뀐 글에서 새로 들어온
 * 부분만 남은 자리만큼 자른다 — 앞 · 뒤 글과 커서(끝에서의 거리)는 그대로. 한도 밑의 입력 · 한글 조합 · 지우기 · 같은 길이 바꾸기는 손대지 않는다.
 */
export function boundComposerText(prev: string, next: string, max: number, useSegmenter = true): { text: string; clipped: boolean; cursor: number } {
  const room = Math.min(prev.length, next.length);
  let p = 0;
  while (p < room && prev.charCodeAt(p) === next.charCodeAt(p)) p++;
  let s = 0;
  while (s < room - p && prev.charCodeAt(prev.length - 1 - s) === next.charCodeAt(next.length - 1 - s)) s++;
  /* 같은 앞 · 뒤가 짝 글자(서로게이트)를 가르지 않게 */
  if (p > 0 && /[\uD800-\uDBFF]/.test(next.charAt(p - 1))) p--;
  if (s > 0 && /[\uDC00-\uDFFF]/.test(next.charAt(next.length - s))) s--;
  const inserted = next.slice(p, next.length - s);
  if (next.length <= max) return { text: next, clipped: false, cursor: p + inserted.length };
  const allowed = max - (p + s);
  if (allowed <= 0) {
    const kept = prev.length <= max ? prev : cutUnits(prev, max, useSegmenter);
    return { text: kept, clipped: true, cursor: Math.min(p, kept.length) };
  }
  const part = cutUnits(inserted, allowed, useSegmenter);
  return { text: next.slice(0, p) + part + next.slice(next.length - s), clipped: true, cursor: p + part.length };
}

/** 입력 면 안 보내기 단추 — 보낼 수 있을 때만 행동 색으로 채운다. 500자를 넘는 글(옛 초안 등)은 보내지 않는다 */
export function sendButtonState({ text, busy, blocked }: { text: string; busy: boolean; blocked: boolean }): 'ready' | 'busy' | 'disabled' {
  if (busy) return 'busy';
  return text.trim() && !blocked && text.length <= COMPOSER_MAX ? 'ready' : 'disabled';
}
