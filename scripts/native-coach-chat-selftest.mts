/**
 * 코치 대화 화면 다시 그리기(2026-12-08, sinker-coach-chat-design) — 화면이 따르는 순수 규칙 시험(native/src/coach/chat-follow.ts).
 * 새 답이 와도 지난 답을 읽던 자리는 그대로('최신 답변'만) · 바닥 근처나 직접 보낸 때만 따라 내려감 · 답 글 문단 · 첫 화면 추천 ·
 * 더보기 메뉴 · 보내기 단추 상태.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-chat-selftest.mts
 */
import assert from 'node:assert/strict';
import {
  DRAFT_TITLE,
  FOLLOW_SLACK,
  chatSuggestions,
  emptyHeadlineType,
  followOnGrow,
  isNearBottom,
  overflowMenu,
  readingParagraphs,
  sendButtonState,
  threadTitle,
} from '~/coach/chat-follow';

let passed = 0;
const check = (v: unknown, label: string) => {
  assert.ok(v, label);
  passed++;
};

// 바닥 근처 — 약 80pt 안
{
  check(FOLLOW_SLACK === 80, 'follow slack starts around 80pt');
  check(isNearBottom({ y: 920, viewport: 600, content: 1600 }), 'near bottom: 80pt left counts as the bottom');
  check(!isNearBottom({ y: 919, viewport: 600, content: 1600 }), 'near bottom: 81pt left is reading older content');
  check(isNearBottom({ y: 0, viewport: 600, content: 300 }), 'near bottom: short content is always at the bottom');
}

// 새 답이 와도 지난 답을 읽던 자리는 그대로
{
  const reading = { y: 200, viewport: 600, content: 2400 };
  check(followOnGrow({ before: reading, force: false, added: 1 }) === 'mark', 'reply while reading older answers: keep position, show 최신 답변');
  check(followOnGrow({ before: reading, force: false, added: 0 }) === 'stay', 'layout growth (card opened) while reading: no jump, no 최신 답변');
  const bottom = { y: 1780, viewport: 600, content: 2400 };
  check(followOnGrow({ before: bottom, force: false, added: 1 }) === 'follow', 'reply while at the bottom: follow it');
  check(followOnGrow({ before: bottom, force: false, added: 0 }) === 'follow', 'growth at the bottom (failed row, thinking line): stay at the bottom');
  check(followOnGrow({ before: reading, force: true, added: 1 }) === 'follow', 'intentional send: follow even from older content');
}

// 답 글 — 빈 줄로 문단, 한 줄 바꿈은 문단 안에 그대로
{
  const p = readingParagraphs('첫 문단 첫 줄\n첫 문단 둘째 줄\n\n\n  둘째 문단  \n\n- 하나\n- 둘\n');
  check(p.length === 3, 'paragraphs: blank lines split, repeated blank lines collapse');
  check(p[0] === '첫 문단 첫 줄\n첫 문단 둘째 줄', 'paragraphs: single newlines stay inside a paragraph');
  check(p[1] === '둘째 문단' && p[2] === '- 하나\n- 둘', 'paragraphs: trimmed, list lines kept as plain text');
  check(readingParagraphs('').length === 0 && readingParagraphs(' \n \n').length === 0, 'paragraphs: empty answer draws nothing');
  check(readingParagraphs('<b>굵게</b>')[0] === '<b>굵게</b>', 'paragraphs: markup stays plain text (no HTML)');
}

// 첫 화면 추천 — 두 개(누르면 초안만), 확인된 기록이면 그 기록 질문 하나
{
  const base = chatSuggestions(null, null);
  check(base.length === 2 && base[0].label === '오늘 훈련 점검' && base[1].label === '최근 투구 돌아보기', 'suggestions: the two approved labels');
  check(base.every((s) => s.draft.trim().length > 0 && s.draft.length <= 500), 'suggestions: each fills a sendable draft under 500');
  const rec = chatSuggestions({ kind: 'velocity', id: 'v' }, { ok: true, label: '10월 19일 구속 측정 · 2구' });
  check(rec.length === 1 && rec[0].draft.includes('구속'), 'suggestions: a verified record shows one relevant prompt instead');
  check(chatSuggestions({ kind: 'velocity', id: 'v' }, { ok: false }).length === 2, 'suggestions: an unavailable record shows no record prompt');
  check(chatSuggestions({ kind: 'velocity', id: 'v' }, null).length === 2, 'suggestions: an unchecked record shows no record prompt yet');
}

// 첫 화면 제목 크기 · 머리 제목
{
  check(emptyHeadlineType(true).fontSize === 24 && emptyHeadlineType(true).lineHeight === 30, 'empty headline: compact 24/30');
  check(emptyHeadlineType(false).fontSize === 28 && emptyHeadlineType(false).lineHeight === 34, 'empty headline: full 28/34');
  check(DRAFT_TITLE === 'AI 코치' && threadTitle(false, '아무거나') === 'AI 코치', 'title: an unsaved draft reads AI 코치');
  check(threadTitle(true, '목요일 불펜 이야기') === '목요일 불펜 이야기', 'title: a saved chat shows its real title');
  check(threadTitle(true, '') === 'AI 코치', 'title: a saved chat without a title falls back');
}

// 더보기 — 새 대화 · 설정은 늘, 이름 바꾸기 · 지우기는 저장된 대화만(지우기는 빨강), 취소는 끝
{
  const draft = overflowMenu({ saved: false });
  check(draft.options.join('|') === '새 대화|코치 설정|취소' && draft.destructive === undefined && draft.cancel === 2, 'overflow: a draft has new chat and settings');
  const saved = overflowMenu({ saved: true });
  check(saved.options.join('|') === '새 대화|이름 바꾸기|이 대화 지우기|코치 설정|취소', 'overflow: a saved chat adds rename and delete');
  check(saved.destructive === 2 && saved.cancel === 4 && saved.keys[saved.destructive] === 'delete', 'overflow: delete is destructive, cancel last');
}

// 보내기 단추 — 보낼 수 있을 때만 채움, 보내는 중 · 못 보냄 구분
{
  check(sendButtonState({ text: '안녕', busy: false, blocked: false }) === 'ready', 'send: text and nothing blocking');
  check(sendButtonState({ text: '   ', busy: false, blocked: false }) === 'disabled', 'send: blank text is disabled');
  check(sendButtonState({ text: '안녕', busy: true, blocked: false }) === 'busy', 'send: waiting for a reply is busy');
  check(sendButtonState({ text: '안녕', busy: false, blocked: true }) === 'disabled', 'send: unavailable record blocks sending');
}

console.log(`coach chat screen rules: ${passed} checks passed`);
