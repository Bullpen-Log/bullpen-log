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
  GLOW,
  chatTopic,
  composerGlow,
  emptyHeadlineType,
  followStart,
  followStep,
  isNearBottom,
  overflowMenu,
  readingParagraphs,
  sendButtonState,
  threadTitle,
} from '~/coach/chat-follow';
import { closeDrawer, drawerClosed, drawerDone, drawerReveal, drawerRowFocus, drawerFocusTarget, drawerOpened, growProgressAt, interceptsClose, openDrawer } from '~/coach/drawer-model';
import { drawerVeilFor, hostDimFor, sheetDragOwner } from '~/coach/surface-model';
import { readFileSync } from 'node:fs';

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

// 따라가기 상태 — 바닥에 있는지는 손으로 굴린 것만 정한다(길이가 줄어 iOS 가 끝으로 끌어당긴 것은 '돌아옴'이 아님)
{
  const reading = { y: 200, viewport: 600, content: 2400 };
  const bottom = { y: 1780, viewport: 600, content: 2400 };
  let s = followStart(10);
  check(s.following && !s.unseen && s.seen === 10, 'start: following the end, nothing unseen');
  let r = followStep(s, { type: 'user', metrics: reading });
  s = r.state;
  check(!s.following && !r.scroll, 'user scrolled up to older replies: stop following');
  // 보내는 중 줄이 빠지며 잠깐 짧아진다(내용 -1) — 그때 iOS 가 끝으로 당긴 자리는 사용자 굴림이 아니다
  r = followStep(s, { type: 'content', count: 9 });
  s = r.state;
  check(!s.following && !r.scroll && !s.unseen, 'shrink while the sending line is replaced: no jump, still reading');
  r = followStep(s, { type: 'content', count: 11 });
  s = r.state;
  check(!r.scroll && s.unseen, 'reply lands while reading older replies: keep position, show 최신 답변');
  r = followStep(s, { type: 'user', metrics: bottom });
  s = r.state;
  check(s.following && !s.unseen, 'user scrolled back to the bottom: follow again, 최신 답변 gone');
  r = followStep(s, { type: 'content', count: 12 });
  check(r.scroll && !r.state.unseen, 'new reply while at the bottom: follow it');
  let t = followStep(followStart(5), { type: 'user', metrics: reading }).state;
  r = followStep(t, { type: 'send' });
  check(r.scroll && r.state.following && !r.state.unseen, 'intentional send from older content: go to the end');
  t = followStep(followStart(5), { type: 'user', metrics: reading }).state;
  t = followStep(t, { type: 'content', count: 6 }).state;
  r = followStep(t, { type: 'latest' });
  check(r.scroll && r.state.following && !r.state.unseen, '최신 답변 tapped: go to the end');
  r = followStep(followStart(5), { type: 'content', count: 5 });
  check(r.scroll && !r.state.unseen, 'layout growth at the bottom (failed row, card opened): stay at the end');
  t = followStep(followStart(5), { type: 'user', metrics: reading }).state;
  r = followStep(t, { type: 'content', count: 5 });
  check(!r.scroll && !r.state.unseen, 'layout growth while reading (card opened): no jump, no 최신 답변');
  check(!followStart(5, false).following, 'start anchored on an unread reply in the middle: not following');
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
  // 12-09: 알약 두 개 → 넓은 주제 카드 한 장(아이콘 · 제목 · 한 줄 설명). 누르면 초안만 채운다
  const base = chatTopic(null, null);
  check(base.title === base.draft && base.title.endsWith('?') && base.sub === '훈련 돌아보기', 'topic: one default Sinker card with title and summary line');
  check(base.icon === 'dumbbell' && base.draft.trim().length > 0 && base.draft.length <= 500, 'topic: training icon and a sendable draft under 500');
  const rec = chatTopic({ kind: 'velocity', id: 'v' }, { ok: true, label: '10월 19일 구속 측정 · 2구' });
  check(rec.title === rec.draft && rec.sub === '10월 19일 구속 측정 · 2구' && rec.draft.includes('구속') && rec.icon === 'gauge', 'topic: a verified record shows its own prompt card instead');
  check(chatTopic({ kind: 'velocity', id: 'v' }, { ok: false }).title === base.title, 'topic: an unavailable record falls back to the default card');
  check(chatTopic({ kind: 'velocity', id: 'v' }, null).title === base.title, 'topic: an unchecked record shows the default card until verified');
}

// 첫 화면 제목 크기 · 머리 제목
{
  check(emptyHeadlineType(true).fontSize === 20 && emptyHeadlineType(true).lineHeight === 27, 'empty headline: compact 20/27');
  check(emptyHeadlineType(false).fontSize === 22 && emptyHeadlineType(false).lineHeight === 29, 'empty headline: full 22/29');
  check(DRAFT_TITLE === 'AI 코치' && threadTitle(false, '아무거나') === 'AI 코치', 'title: an unsaved draft reads AI 코치');
  check(threadTitle(true, '목요일 불펜 이야기') === '목요일 불펜 이야기', 'title: a saved chat shows its real title');
  check(threadTitle(true, '') === 'AI 코치', 'title: a saved chat without a title falls back');
}

// 더보기 — 새 대화 · 설정은 늘, 이름 바꾸기 · 지우기는 저장된 대화만(지우기는 빨강), 취소는 끝
{
  const draft = overflowMenu({ saved: false });
  check(draft.join('|') === 'new|settings', 'draft actions: new chat and settings');
  check(overflowMenu({ saved: true }).join('|') === 'new|rename|settings|delete', 'saved chat actions: delete last and rename available');
  check(overflowMenu({ saved: true, main: true }).join('|') === 'new|settings|delete', 'main actions: no rename (label is always 메인 대화), clearing still available');

}

// 보내기 단추 — 보낼 수 있을 때만 채움, 보내는 중 · 못 보냄 구분
{
  check(sendButtonState({ text: '안녕', busy: false, blocked: false }) === 'ready', 'send: text and nothing blocking');
  check(sendButtonState({ text: '   ', busy: false, blocked: false }) === 'disabled', 'send: blank text is disabled');
  check(sendButtonState({ text: '안녕', busy: true, blocked: false }) === 'busy', 'send: waiting for a reply is busy');
  check(sendButtonState({ text: '안녕', busy: false, blocked: true }) === 'disabled', 'send: unavailable record blocks sending');
}

// 입력창 뒤 빛(12-09) — 입력 캡슐 밑 12–24pt 에 기준을 두고 120–160pt 높이, 평상 14/6 · 초점 22/10
{
  check(GLOW.below >= 12 && GLOW.below <= 24 && GLOW.height >= 120 && GLOW.height <= 160, 'glow: anchored 12–24pt below the composer, 120–160pt tall');
  const idle = composerGlow(false);
  const on = composerGlow(true);
  check(idle.blue === 0.14 && idle.violet === 0.06, 'glow: restrained at rest (blue 14% / violet 6%)');
  check(on.blue === 0.22 && on.violet === 0.1, 'glow: brighter while the composer is focused (22% / 10%)');
}

// 대화 목록 서랍(12-09) — 같은 창 안에서. 작은 창은 먼저 커지고(약 260ms) 62% 쯤에 목록이 겹쳐 들어온다
{
  const a = openDrawer(drawerClosed, 0, false);
  check(a.state.phase === 'opening', 'drawer: compact tap starts opening');
  check(a.plan !== null && a.plan.grow && a.plan.growMs >= 260 && a.plan.growMs <= 320, 'drawer: compact grows the same sheet in one 260–320ms move');
  check(a.plan !== null && growProgressAt(a.plan.listDelay / a.plan.growMs) >= 0.6 && growProgressAt(a.plan.listDelay / a.plan.growMs) <= 0.7, 'drawer: list reveal starts when the sheet has really moved 60–70%');
  check(openDrawer(a.state, 0, false).plan === null, 'drawer: a second tap while opening is ignored');
  const full = openDrawer(drawerClosed, 1, false);
  check(full.plan !== null && !full.plan.grow && full.plan.listMs >= 280 && full.plan.listMs <= 360, 'drawer: already full has time for the list to come into focus');
  const rm = openDrawer(drawerClosed, 0, true);
  check(rm.plan !== null && rm.plan.growMs === 0 && rm.plan.listDelay === 0, 'drawer: Reduce Motion skips geometry animation');
  const open = drawerOpened(a.state);
  check(open.phase === 'open' && interceptsClose(open) && !interceptsClose(drawerClosed), 'drawer: while open, close/back/outside close the list first');
  const cancel = closeDrawer(open, false);
  check(cancel.state.phase === 'closing' && cancel.plan != null && cancel.plan.listMs >= 200 && cancel.plan.listMs < full.plan!.listMs, 'closing changes only drawer visibility');
  for (const state of [open, drawerOpened(full.state), a.state]) {
    for (const reduceMotion of [true, false]) {
      assert.deepEqual(Object.keys(closeDrawer(state, reduceMotion).plan ?? {}), ['listMs']);
      passed++;
    }
  }
  check(closeDrawer(cancel.state, false).plan === null && drawerDone(cancel.state).phase === 'closed', 'double close is ignored');

}

// The shared progress is reversible. Once settled, the list must be completely sharp.
{
  // A slow response can mount actual rows after the drawer has completely opened.
  check(drawerRowFocus(0) > drawerRowFocus(0.5) && drawerRowFocus(0.5) > 0 && drawerRowFocus(1) === 0,
    'freshly loaded rows independently come into focus and finish sharp');
  const left = drawerReveal(0.45, false);
  const right = drawerReveal(0.45, false, 'right');
  check(right.x > 0 && right.x === -left.x && right.backdrop === left.backdrop && right.ink === left.ink, 'more uses the same curtain from the right');
  const start = drawerReveal(0, false);
  const middle = drawerReveal(0.52, false);
  const end = drawerReveal(1, false);
  check(start.ink === 0 && start.focus === 0 && start.backdrop === 0, 'no veil before the drawer starts');
  check(middle.ink > 0 && middle.ink < 1 && middle.focus > 8 && middle.backdrop > 0, 'text is visible but defocused during the handoff');
  check(end.ink === 1 && end.focus === 0 && end.x === 0 && end.backdrop > middle.backdrop, 'settled titles are sharp over a blurred conversation');
  check(start.x >= -20 && start.x < middle.x && middle.x < 0, 'short leading travel keeps the list in the same surface');
  check([0, .2, .5, .9, 1].every(p => drawerReveal(p, true).x === 0 && drawerReveal(p, true).focus === 0), 'reduced motion uses a stationary fade');
}

// 12-09: 작은 창이 일하는 대화 — 보내도 · 답이 와도 커지지 않는다(원문 검사: 보내기 길에 expand 가 없다)
{
  const src = readFileSync(new URL('../native/src/app/coach-chat.tsx', import.meta.url), 'utf8');
  const sendBody = src.slice(src.indexOf('const send = (said: string)'), src.indexOf('const retry ='));
  check(sendBody.length > 0 && !/expand\(/.test(sendBody), 'compact: send no longer expands the sheet');
  check(!/scrollEnabled=\{expanded\}/.test(src), 'compact: the conversation scrolls inside the compact sheet');
  check(!src.includes("router.push('/coach-chats'"), 'list: the header button no longer pushes a separate list route');
}

// R3(12-09 검수 4건)
{
  // 4. 목록은 시간이 아니라 실제로 움직인 거리 60–70% 에서 — 앞이 빠른 곡선이라 시간 62% 는 거의 다 간 자리였다
  const a = openDrawer(drawerClosed, 0, false);
  const moved = growProgressAt(a.plan!.listDelay / a.plan!.growMs);
  check(moved >= 0.6 && moved <= 0.7, `R3 timing: list starts at 60–70% of the real travel (got ${moved.toFixed(2)})`);
  check(a.plan!.listDelay > 0 && a.plan!.listDelay + a.plan!.listMs <= a.plan!.growMs + 200, 'R3 timing: no gap between growth and list');
  // 3. 낮은 창 본문 끌기는 대화만 굴린다 — 창 높이 · 닫기는 손잡이 · 머리만
  check(!sheetDragOwner({ header: false, detent: 0, scroll: 0, dy: 120 }), 'R3 drag: compact body 120pt down at top only scrolls');
  check(!sheetDragOwner({ header: false, detent: 0, scroll: 0, dy: -40 }), 'R3 drag: compact body up never expands');
  check(sheetDragOwner({ header: true, detent: 0, scroll: 0, dy: 60 }) && sheetDragOwner({ header: true, detent: 0, scroll: 40, dy: -60 }), 'R3 drag: compact header drags the sheet');
  check(sheetDragOwner({ header: false, detent: 1, scroll: 0, dy: 60 }) && !sheetDragOwner({ header: false, detent: 1, scroll: 40, dy: 60 }) && !sheetDragOwner({ header: false, detent: 1, scroll: 0, dy: -20 }), 'R3 drag: full keeps pull-down-at-top');
  // 2. 투명도 줄이기 · 흐림 없음 — 밑의 대화가 비치지 않는 불투명 덮개, 위 띠도 읽히지 않게
  check(drawerVeilFor(true).alpha === 1 && !drawerVeilFor(true).blur, 'R3 veil: fallback veil is fully opaque');
  check(drawerVeilFor(false).blur && drawerVeilFor(false).alpha < 0.5, 'R3 veil: normal veil blurs and dims lightly');
  check(hostDimFor(0.38, 1, false) >= 0.9 && hostDimFor(0.24, 0, false) === 0.24 && hostDimFor(0.38, 1, true) === 0.38, 'R3 host strip: fallback dims the near-full strip until unreadable');
  // 1. 초점 — 취소는 목록 단추로, 고르기 · 새 대화는 보이는 대화 제목으로
  check(drawerFocusTarget('cancel') === 'list-button' && drawerFocusTarget('pick') === 'heading' && drawerFocusTarget('new') === 'heading', 'R3 focus: cancel → list button, pick/new → displayed heading');
  const composer = readFileSync(new URL('../native/src/coach/chat-composer.tsx', import.meta.url), 'utf8');
  check(!composer.includes('이름 · 연락처는 적지 마세요.'), 'composer omits the repeated privacy reminder');
  const header = readFileSync(new URL('../native/src/coach/thread-header.tsx', import.meta.url), 'utf8');
  /* 2026-12-11: 글은 앱 언어(coach/i18n.ts headerMore · close) — 두 단추가 한 덩이인지만 본다 */
  check(/<CoachGlassPair[\s\S]+?label=\{t\.headerMore\}[\s\S]+?label=\{t\.close\}[\s\S]+?<\/CoachGlassPair>/.test(header), 'conversation joins its two right controls');
  const list = readFileSync(new URL('../native/src/coach/thread-list.tsx', import.meta.url), 'utf8');
  check(/label=\{open \? t\.listSearchClose : t\.listClose\}/.test(list), 'R3 close: drawer header has a 목록 닫기 button (localized: listClose)');
}

/* 감사 19 — 받아 둔 대화 글은 서버가 지금 동의를 확인한 뒤에만(처음 그리기 · 대화 옮기기 · 확인 실패 · 앞으로 돌아오기) */
{
  const src = readFileSync(new URL('../native/src/app/coach-chat.tsx', import.meta.url), 'utf8');
  const init = /const \[shown, setShown\] = useState<Shown \| null>\(\(\) => \{([\s\S]*?)\n {2}\}\);/.exec(src)?.[1] ?? '';
  check(!!init && !/cachedCoachThread/.test(init), '19: the first render never draws a cached transcript (no cachedCoachThread in the initial shown state)');
  check(!/setShown\(\(cur\) => \(cur\?\.key === k \? cur : shownOf\(k, cached\)\)\)/.test(src), '19: opening a thread does not seed it from the cache before the server answers');
  check(/if \(!r\) \{\s*setShown\(\(cur\) => \(cur\?\.key === k \? null : cur\)\);\s*return setFailed\(WEAK\);/.test(src), '19: a failed verification clears the shown transcript (no restore from an unverified copy)');
  check(/AppState\.addEventListener\('change'[\s\S]{0,240}loadThread\(k\)/.test(src), '19: returning to the foreground re-verifies the open thread');
}

console.log(`coach chat screen rules: ${passed} checks passed`);
