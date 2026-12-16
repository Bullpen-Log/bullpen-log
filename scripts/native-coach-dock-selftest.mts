/**
 * AI 코치 하단 버튼(native/src/coach/dock-model.ts) 순수 계산 시험 — 어디서 보이고 · 어떤 모양으로 접히고 펴지는지.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-dock-selftest.mts
 */
import assert from 'node:assert/strict';
import {
  DOCK,
  DOCK_BAR_STACK_CLEARANCE,
  DOCK_CLEARANCE,
  DOCK_MOTION,
  dockBarFrames,
  dockFeedback,
  DOCK_RESERVE,
  dockBarClearance,
  dockBarReserve,
  dockBeside,
  DOCK_ABOVE_GAP,
  dockAboveRowBottom,
  dockRowFits,
  dockSlotLeft,
  dockAcceptsInput,
  dockBarTakesTouches,
  dockBase,
  dockCircleRoute,
  dockCircleTop,
  dockRowSlotBottom,
  dockScrollBottom,
  DOCK_ROOM_GAP,
  DOCK_HOLD,
  DOCK_SETTLE,
  dockCellCenter,
  dockDiscRect,
  dockDiscShape,
  dockInnerScale,
  dockTapOpens,
  settleMs,
  dockFrame,
  dockHitFrame,
  dockGeometry,
  dockLabel,
  dockHint,
  dockMorphTarget,
  dockPresentation,
  dockPressTarget,
  isDockHiddenRoute,
  readableLeft,
  seg,
  stackOf,
  type DockInput,
  type DockRoute,
  isCoachSheet,
} from '~/coach/dock-model';
import { ICON_BAR, TAB_MOTION, iconBarPaintedBottom, systemTabLiftOffset } from '~/shell/tab-bar-motion';
import {
  COACH_COMPACT,
  COACH_COMPACT_MIN_WINDOW,
  coachHistoryOf,
  coachSheetDetents,
  coachSheetSize,
  forgetCoachHistory,
  noteCoachHistory,
} from '~/coach/chat-size';
import {
  COACH_SURFACE,
  coachReceived,
  coachSheetRect,
  listPanelWidth,
  sheetBetween,
  coachSourceNow,
  contentOnClose,
  contentOnOpen,
  dimFor,
  dragSheet,
  markOnClose,
  markOnOpen,
  noteCoachLaunch,
  onCoachReceived,
  rectContains,
  releaseSheet,
  setCoachSourceProvider,
  surfaceMarkStyle,
  surfaceRect,
  takeCoachLaunch,
} from '~/coach/surface-model';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  void name;
};

let n = 0;
const r = (name: string, params?: Record<string, unknown>): DockRoute => ({ name, key: `${name}-${(n += 1)}`, params });
const shell = r('index');
const base: DockInput = { stack: [shell], ready: true, coach: true, barShown: true, inOrg: false, onCoachTab: false, shellHidden: false, keyboard: false };
const on = (...names: (string | DockRoute)[]): DockInput => ({ ...base, stack: [shell, ...names.map((x) => (typeof x === 'string' ? r(x) : x))] });

/* 1. 보이는 곳 — 기본은 보인다 */
check('셸 · 하단바 → bar', () => assert.equal(dockPresentation(base), 'bar'));
check('셸 안 하단바 없는 웹 화면 → circle', () => assert.equal(dockPresentation({ ...base, barShown: false }), 'circle'));
check('셸 웹 설정 · 알림 · 체크인 → hidden', () => assert.equal(dockPresentation({ ...base, shellHidden: true }), 'hidden'));
check('코치 탭 → hidden', () => assert.equal(dockPresentation({ ...base, onCoachTab: true }), 'hidden'));
check('자판 → hidden', () => assert.equal(dockPresentation({ ...base, keyboard: true }), 'hidden'));
check('자판 · 상세 → hidden', () => assert.equal(dockPresentation({ ...on('pitch/compare'), keyboard: true }), 'hidden'));
check('팀 공간 → hidden', () => assert.equal(dockPresentation({ ...base, inOrg: true }), 'hidden'));
check('로그인 전 → hidden', () => assert.equal(dockPresentation({ ...base, ready: false }), 'hidden'));
check('출시 정책이 코치를 잠금 → hidden', () => assert.equal(dockPresentation({ ...base, coach: false }), 'hidden'));
check('묶음을 아직 모름 → hidden', () => assert.equal(dockPresentation({ ...base, stack: [] }), 'hidden'));

/* 하단바 없는 보통 화면 — 영상 비교를 포함해 모두 동그라미(새 화면도 저절로) */
const circle = ['pitch/compare', 'analysis', 'calendar', 'lab/index', 'lab/[id]', 'library/training', 'library/exercise/[id]', 'training/programs',
  'training/program/[id]', 'training/day/[date]', 'training-today', 'training-armcare', 'training-mechanics', 'mechanics', 'workout', 'warmup', 'workout-done',
  'my-videos/index', 'my-videos/view', 'nutrition/stats', 'board/wiki', 'support/index', 'account/index', 'setup/pitch', 'rehab', 'swing/index', 'a-new-screen/[id]'];
for (const name of circle) check(`${name} → circle`, () => assert.equal(dockPresentation(on(name)), 'circle'));

/* 예외 — 설정 · 알림 · 코치 자신 · 로그인 · 촬영 · 다른 하단바 공간 */
const hidden = ['settings', 'coach-start', 'login', 'signup', 'intake', 'velocity', 'pitch-reading', 'lab/new',
  'org/index', 'org/member/[id]', 'community/index', 'community/[id]', 'meetup/[id]', 'more', 'checkin', 'pitch/edit'];
for (const name of hidden) check(`${name} → hidden`, () => assert.equal(dockPresentation(on(name)), 'hidden'));
check('예외 이름표', () => {
  assert.equal(isDockHiddenRoute('settings'), true);
  assert.equal(isDockHiddenRoute('pitch/compare'), false);
  assert.equal(isDockHiddenRoute('organizer'), false);
});
check('그날 화면 바로 입력(가운데 카드) → hidden', () => assert.equal(dockPresentation(on(r('pitch/[date]', { fromHome: '1' }))), 'hidden'));

/* 창(시트)이 덮으면 밑 화면 모양 그대로 — 접고 펴지 않는다 */
check('홈 위 프로필 시트 → bar 그대로', () => assert.equal(dockPresentation(on('profile')), 'bar'));
check('비교 위 영상 가져오기 시트 → circle 그대로', () => assert.equal(dockPresentation(on('pitch/compare', 'pitch/import')), 'circle'));
check('홈 위 그날 화면 시트 → bar 그대로', () => assert.equal(dockPresentation(on(r('pitch/[date]'))), 'bar'));
/* R3 — 코치 창이 위에 떠 있어도 밑 화면 모양 · 자리 그대로(창이 덮고 있다). 닫힐 때 바뀌는 것이 없어 창이 비킨 그 장면에 이미 제자리에 있다 */
check('비교 위 코치 대화 → circle 그대로(창 밑)', () => assert.equal(dockPresentation(on('pitch/compare', 'coach-chat')), 'circle'));
check('비교 위 코치 설정 → circle 그대로', () => assert.equal(dockPresentation(on('pitch/compare', 'coach-chat', 'coach-settings')), 'circle'));
check('비교 위 코치 대화 목록 → circle 그대로(창 밑, 2026-12-07)', () => assert.equal(dockPresentation(on('pitch/compare', 'coach-chat', 'coach-chats')), 'circle'));
check('대화 목록도 코치 창으로 본다', () => assert.ok(isCoachSheet('coach-chats') && isCoachSheet('coach-chat') && !isCoachSheet('coach-chatsx')));
check('홈 위 코치 대화 → bar 그대로', () => assert.equal(dockPresentation(on('coach-chat')), 'bar'));
check('코치를 열고 닫아도 모양이 바뀌지 않는다(숨었다 다시 그리지 않음)', () => {
  const compare = r('pitch/compare');
  assert.equal(dockPresentation({ ...base, stack: [shell, compare, r('coach-chat')] }), dockPresentation({ ...base, stack: [shell, compare] }));
  assert.equal(dockPresentation({ ...base, stack: [shell, r('coach-chat')] }), dockPresentation({ ...base, stack: [shell] }));
  assert.equal(dockBase([shell, compare, r('coach-chat')]).base?.key, compare.key);
});
check('코치 시작 화면(쌓인 화면)은 그대로 숨김', () => assert.equal(dockPresentation(on('pitch/compare', 'coach-start')), 'hidden'));
check('코치 창 위에서 자판 → hidden(창 밑 · 자판이 내려가면 바로)', () =>
  assert.equal(dockPresentation({ ...base, stack: [shell, r('coach-chat')], keyboard: true }), 'hidden'));
check('설정은 시트여도 숨김', () => assert.equal(dockPresentation(on('settings')), 'hidden'));
check('알림이 홈을 덮고 닫힐 때 하단바 옆 버튼이 계속 그 자리에 있다', () => {
  const notice = on('notice');
  const before = dockPresentation(base);
  const covered = dockPresentation(notice);
  assert.equal(covered, before);
  assert.equal(dockBase(notice.stack).base, shell);
  assert.equal(dockMorphTarget(before, covered), null);
  assert.equal(dockMorphTarget(covered, before), null);
});
check('같은 버튼을 그려도 알림이 위에 있으면 활성화하지 않는다', () => {
  const notice = on('notice');
  assert.equal(dockAcceptsInput(dockPresentation(notice), notice.stack.at(-1)!), false);
  assert.equal(dockAcceptsInput(dockPresentation(base), shell), true);
  assert.equal(dockAcceptsInput('hidden', shell), false);
  assert.equal(dockAcceptsInput('bar', null), false);
});
check('상세 화면 위 알림도 기존 동그라미가 그대로 있다', () => {
  assert.equal(dockPresentation(on('pitch/compare', 'notice')), 'circle');
});
check('알림이 숨겨진 화면이나 계정에 새 코치 입구를 만들지 않는다', () => {
  const notice = on('notice');
  assert.equal(dockPresentation({ ...notice, stack: [r('notice')] }), 'hidden');
  assert.equal(dockPresentation({ ...notice, coach: false }), 'hidden');
  assert.equal(dockPresentation({ ...notice, keyboard: true }), 'hidden');
  assert.equal(dockPresentation({ ...notice, inOrg: true }), 'hidden');
  assert.equal(dockPresentation({ ...notice, onCoachTab: true }), 'hidden');
  assert.equal(dockPresentation({ ...notice, shellHidden: true }), 'hidden');
  assert.equal(dockPresentation({ ...notice, slotOf: () => 'hidden' }), 'hidden');
  assert.equal(dockPresentation(on('pitch-reading', 'notice')), 'hidden');
});
/* 화면이 정한 자리 */
check('화면이 이 동안 숨김을 정하면 hidden(영상만 보기)', () => {
  const compare = r('pitch/compare');
  assert.equal(dockPresentation({ ...base, stack: [shell, compare], slotOf: (k) => (k === compare.key ? 'hidden' : null) }), 'hidden');
  assert.equal(dockPresentation({ ...base, stack: [shell, compare], slotOf: (k) => (k === compare.key ? { left: 16, bottom: 42 } : null) }), 'circle');
});

/* 영상 비교 오가기 — 양쪽 */
check('홈 → 영상 비교: bar → circle(접힘)', () => assert.equal(dockMorphTarget(dockPresentation(base), dockPresentation(on('pitch/compare'))), 1));
check('영상 비교 → 홈: circle → bar(펼침)', () => assert.equal(dockMorphTarget(dockPresentation(on('pitch/compare')), dockPresentation(base)), 0));
check('세션 목록 → 저장한 비교: 동그라미 그대로', () =>
  assert.equal(dockMorphTarget(dockPresentation(on('pitch/compare')), dockPresentation(on('pitch/compare', 'pitch/compare'))), null));
check('코치 닫음 → 비교: 숨김에서 바로 동그라미(접지 않음)', () => assert.equal(dockMorphTarget('hidden', dockPresentation(on('pitch/compare'))), null));
check('바로 링크로 비교: 처음부터 동그라미', () => {
  const s = [shell, r('pitch/compare', { doc: 'abc' })];
  assert.equal(dockPresentation({ ...base, stack: s, barShown: false }), 'circle');
});

/* 뿌리 상태에서 묶음 꺼내기 */
check('stackOf — 셸이 든 묶음', () => {
  const st = { index: 0, routes: [{ key: 'root', name: '__root', state: { index: 1, routes: [{ key: 'a', name: 'index' }, { key: 'b', name: 'pitch/compare', params: { doc: 'x' } }] } }] };
  assert.deepEqual(stackOf(st).map((x) => x.name), ['index', 'pitch/compare']);
  assert.deepEqual(stackOf({ routes: [{ key: 'a', name: 'index' }] }).map((x) => x.key), ['a']);
  assert.deepEqual(stackOf(undefined), []);
});

/* 2. 자리 — 하단바(tab-bar.tsx)와 같은 식(SINKER-TAB-GLASS r1: painted 62 rail + 8 gap + painted 62 disc, one centerline) */
const notch = { left: 0, right: 0, bottom: 34 };
const se = { left: 0, right: 0, bottom: 0 };
const RAISE = ICON_BAR.raise - TAB_MOTION.bottomRaise;
for (const [win, inset, left, line, base] of [
  [393, notch, 20, 353, 21],
  [402, notch, 20, 362, 21],
  [320, se, 20, 280, 12],
  [375, se, 20, 335, 12],
  [440, notch, 20, 400, 21],
  [1024, notch, 288, 448, 21],
] as const) {
  check(`폭 ${win} — 하단바 + 사이 8 + S 62 가 하단바 줄 하나`, () => {
    const g = dockGeometry(win, inset);
    assert.equal(g.left, left);
    assert.equal(g.line, line);
    assert.equal(g.beside, true);
    assert.equal(g.barWidth, line - DOCK_RESERVE);
    assert.equal(DOCK_RESERVE, ICON_BAR.painted + DOCK.gap);
    /* painted lower edge, counted once: layer offset (bottomRaise) + geometry = iconBarPaintedBottom */
    assert.equal(g.barBottom, base + RAISE);
    assert.equal(g.barBottom + TAB_MOTION.bottomRaise, iconBarPaintedBottom(inset.bottom));
    /* painted S: right end of the line, 8 pt visible gap, same bottom and height as the rail */
    assert.equal(g.barDiscLeft, g.left + g.barWidth + DOCK.gap);
    assert.equal(g.barDiscLeft + DOCK.barHeight, left + line);
    assert.equal(g.barDiscBottom, g.barBottom);
    /* circle presentation and custom slots keep the previous 52 pt cell */
    assert.equal(g.circleLeft, left + line - DOCK.button);
    assert.equal(g.circleBottom, base + (60 - DOCK.button) / 2);
    assert.ok(g.circleLeft + DOCK.button <= win - 20);
    /* 손가락 칸 44pt 이상 — expanded and compact */
    assert.ok((g.barWidth - 8) / 4 >= DOCK.minCell);
    assert.ok(dockBarFrames(g, 1).layout.cell >= DOCK.minCell - 1e-9);
  });
}
check('393 기기 — 펼친 하단바 283 · S 62 · 사이 8 · 바닥 21(참고 영상 63px) · 화면 폭의 약 89%', () => {
  const g = dockGeometry(393, notch, 4);
  const f = dockBarFrames(g, 0);
  assert.equal(f.rail.width, 283);
  assert.equal(f.rail.height, 62);
  assert.equal(f.disc.size, 62);
  assert.equal(f.disc.left - (f.rail.left + f.rail.width), 8);
  assert.equal(f.rail.bottom + TAB_MOTION.bottomRaise, 21);
  const envelope = f.disc.left + f.disc.size - f.rail.left;
  assert.ok(envelope / 393 > 0.88 && envelope / 393 < 0.91, String(envelope / 393));
});
check('칸이 44pt 밑으로 줄면 옆이 아니라 하단바 오른쪽 끝 위(8pt 사이)', () => {
  const g = dockGeometry(320, se, 5);
  assert.equal(g.beside, false);
  assert.equal(g.barWidth, 280);
  assert.equal(g.barDiscLeft + DOCK.barHeight, g.left + g.barWidth);
  assert.equal(g.barDiscBottom, g.barBottom + DOCK.barHeight + DOCK.gap);
  assert.equal(dockBarReserve(320, se, 5), 0);
  assert.equal(dockBarClearance(false), DOCK_BAR_STACK_CLEARANCE);
  assert.equal(DOCK_BAR_STACK_CLEARANCE, DOCK.gap + DOCK.barHeight);
  assert.equal(dockBarClearance(true), 0);
  /* stacked: the rail compacts around its own center, the disc keeps its own center */
  const f0 = dockBarFrames(g, 0);
  const f1 = dockBarFrames(g, 1);
  assert.ok(Math.abs(f0.rail.left + f0.rail.width / 2 - (f1.rail.left + f1.rail.width / 2)) < 1e-9);
  assert.deepEqual(f1.disc, f0.disc);
  assert.ok(Math.abs(f0.disc.left + f0.disc.size / 2 - (f1.disc.left + f1.disc.size / 2)) < 1e-9);
});
check('셸 하단바가 비우는 폭 = 62 + 8(옆에 둘 때)', () => {
  assert.equal(dockBarReserve(402, notch, 4), 70);
  assert.equal(dockBeside(402, notch, 4), true);
});
check('가로 안전 영역이 양쪽 다르면(다이내믹 아일랜드 왼쪽 · 오른쪽) 그 안쪽에서 가운데', () => {
  for (const ins of [{ left: 59, right: 0, bottom: 21 }, { left: 0, right: 59, bottom: 21 }]) {
    const g = dockGeometry(874, ins);
    const padL = Math.max(20, ins.left);
    const padR = Math.max(20, ins.right);
    assert.equal(g.left, padL + (874 - padL - padR - 448) / 2);
    assert.ok(g.circleLeft + DOCK.button <= 874 - padR);
    assert.ok(g.barDiscLeft + DOCK.barHeight <= 874 - padR);
    assert.ok(g.left >= padL);
  }
});
check('본문 여유 = 들어올림 + 버튼(영상 비교 목록 · 동그라미가 줄 위에 설 때)', () => assert.equal(DOCK_CLEARANCE, 62));

/* 축소 중에도 하단바와 코치는 각각의 중심을 유지한다. */
check('compact 0.88 — 하단바가 제자리에서 축소되고 코치는 62pt 원을 유지', () => {
  const g = dockGeometry(393, notch, 4);
  const a = dockBarFrames(g, 0);
  const b = dockBarFrames(g, 1);
  assert.ok(Math.abs(b.rail.width / a.rail.width - 0.88) < 1e-9);
  assert.ok(Math.abs(b.rail.height / a.rail.height - 0.88) < 1e-9);
  assert.deepEqual(b.disc, a.disc, 'scrolling keeps the Coach frame fixed');
  const mid = (r: { bottom: number; height: number }) => r.bottom + r.height / 2;
  for (const k of [0, 0.25, 0.5, 0.75, 1]) {
    const f = dockBarFrames(g, k);
    assert.deepEqual(f.disc, a.disc);
    assert.deepEqual(dockHitFrame(0, g, k), dockHitFrame(0, g, 0));
    assert.ok(Math.abs(mid(f.rail) - (g.barBottom + 31)) < 1e-9, 'rail centerline fixed');
    assert.ok(Math.abs(f.disc.bottom + f.disc.size / 2 - (g.barBottom + 31)) < 1e-9, 'disc centerline fixed');
    assert.ok(Math.abs(f.disc.left + f.disc.size / 2 - (g.barDiscLeft + 31)) < 1e-9, 'disc center x fixed');
    assert.ok(Math.abs(f.rail.left + f.rail.width / 2 - (a.rail.left + a.rail.width / 2)) < 1e-9, 'rail center x fixed');
    assert.ok(f.layout.cell >= DOCK.minCell - 1e-9);
  }
});
check('compact 중 접힘이 시작돼도 유리가 그 자리에서 이어진다(하단바 → 코치 층 넘김)', () => {
  const g = dockGeometry(393, notch, 4);
  for (const k of [0, 0.4, 1]) {
    const f = dockFrame(0, g, k);
    const bar = dockBarFrames(g, k);
    assert.ok(Math.abs(f.capsule.width - bar.rail.width) < 1e-9);
    assert.deepEqual({ ...f.capsule, width: bar.rail.width }, bar.rail);
    assert.deepEqual(f.disc, bar.disc);
    assert.ok(Math.abs(f.cells.left - (bar.rail.left + bar.layout.pad)) < 1e-9);
    assert.ok(Math.abs((f.cells.right - f.cells.left) / 4 - bar.layout.cell) < 1e-9);
    assert.ok(Math.abs(f.selection - bar.layout.selection) < 1e-9);
    /* small steps in p and k never jump */
    const g2 = dockFrame(0.01, g, Math.max(0, k - 0.01));
    assert.ok(Math.abs(g2.capsule.left - f.capsule.left) < 1.5 && Math.abs(g2.capsule.width - f.capsule.width) < 3 && Math.abs(g2.disc.size - f.disc.size) < 1);
  }
});
check('compact hit frame follows the painted disc; circle keeps the 52 pt cell', () => {
  const g = dockGeometry(393, notch, 4);
  assert.deepEqual(dockHitFrame(0, g, 1), dockBarFrames(g, 1).disc);
  assert.ok(dockHitFrame(0, g, 1).size >= 44);
  assert.deepEqual(dockHitFrame(1, g, 1), { left: g.circleLeft, bottom: g.circleBottom, size: DOCK.button });
});

/* 3. 움직임 — 끝 모양과 차례(오른쪽으로 모인다) */
const g = dockGeometry(402, notch);
const circlePaint = (gg: typeof g) => ({ left: gg.circleLeft - 2, bottom: gg.circleBottom - 2, size: DOCK.paintedButton });
check('p0 = 하단바 그대로 · S 는 옆', () => {
  const f = dockFrame(0, g);
  assert.deepEqual(f.capsule, { left: g.left, width: g.barWidth, height: DOCK.barHeight, bottom: g.barBottom });
  assert.equal(f.disc.left, g.barDiscLeft);
  assert.equal(f.disc.bottom, g.barDiscBottom);
  assert.equal(f.disc.size, DOCK.barHeight);
  assert.equal(f.others, 1);
  assert.equal(f.lens, 1);
  assert.equal(f.chosen, 1);
});
check('화면이 정한 칸으로 접힘 — 끝에서 그 칸에 하나로', () => {
  const gg = { ...g, circleLeft: 330, circleBottom: 42 };
  const f = dockFrame(1, gg);
  assert.deepEqual(f.capsule, { left: 328, width: DOCK.paintedButton, height: DOCK.paintedButton, bottom: 40 });
  assert.deepEqual(f.disc, circlePaint(gg));
  assert.equal(dockFrame(0, gg).capsule.left, g.left);
});
check('p1 = 알약과 S 버튼이 같은 동그라미(S 하나)', () => {
  const f = dockFrame(1, g);
  const c = circlePaint(g);
  assert.deepEqual(f.capsule, { left: c.left, width: c.size, height: c.size, bottom: c.bottom });
  assert.deepEqual(f.disc, c);
  assert.equal(f.others + f.lens + f.chosen, 0);
});
check('오른쪽으로 모인다 — 왼쪽 끝은 오른쪽으로만, 오른쪽 끝은 S 끝까지만, 알약 + S 유리의 폭은 줄기만(R4)', () => {
  const c = circlePaint(g);
  let lastLeft = -Infinity;
  let lastSpan = Infinity;
  let lastRight = -Infinity;
  for (let i = 0; i <= 100; i += 1) {
    const f = dockFrame(i / 100, g);
    assert.ok(f.capsule.left >= lastLeft - 1e-9);
    assert.ok(f.capsule.left + f.capsule.width >= lastRight - 1e-9, '앞장선 오른쪽 끝은 되돌아가지 않는다');
    const span = Math.max(f.capsule.left + f.capsule.width, f.disc.left + f.disc.size) - Math.min(f.capsule.left, f.disc.left);
    assert.ok(span <= lastSpan + 1e-9, `유리 전체 폭이 다시 늘었다 p=${i / 100}`);
    assert.ok(f.capsule.width >= c.size - 1e-9);
    assert.ok(f.capsule.left + f.capsule.width <= c.left + c.size + 1e-9);
    assert.equal(f.capsule.height >= c.size - 1e-9 && f.capsule.height <= DOCK.barHeight + 1e-9, true);
    lastLeft = f.capsule.left;
    lastRight = f.capsule.left + f.capsule.width;
    lastSpan = span;
  }
});
check('앞장선 오른쪽 끝이 먼저 S 에 닿고, 뒤따르는 왼쪽 끝이 끝에서 따라잡는다(R4)', () => {
  const c = circlePaint(g);
  const travelL = c.left - g.left;
  const travelR = c.left + c.size - (g.left + g.barWidth);
  const at = (p: number) => {
    const f = dockFrame(p, g);
    return { l: (f.capsule.left - g.left) / travelL, r: (f.capsule.left + f.capsule.width - g.left - g.barWidth) / travelR };
  };
  assert.ok(at(0.65).r > 0.999, '0.65 에 S 에 붙음');
  assert.ok(at(0.65).l < 0.6, '그때 왼쪽 끝은 아직 반쯤');
  assert.ok(at(0.3).r > at(0.3).l + 0.3, '앞이 먼저');
  assert.ok(at(1).l - at(0.8).l > 0.33);
  for (let i = 65; i <= 100; i += 1) assert.ok(Math.abs(at(i / 100).r - 1) < 1e-9);
});
check('칸 그림 — p0 에서 셸 하단바 칸 가운데, 모일수록 칸끼리 좁혀진다(R4)', () => {
  const n = 4;
  const cell = (g.barWidth - 8) / n;
  const f0 = dockFrame(0, g);
  for (let k = 0; k < n; k += 1) assert.ok(Math.abs(dockCellCenter(f0.cells, k, n) - (g.left + 4 + cell * (k + 0.5))) < 1e-9);
  let lastGap = Infinity;
  for (let i = 0; i <= 100; i += 5) {
    const f = dockFrame(i / 100, g);
    const gap = dockCellCenter(f.cells, 1, n) - dockCellCenter(f.cells, 0, n);
    assert.ok(gap <= lastGap + 1e-9 && gap >= 0);
    lastGap = gap;
    for (let k = 0; k < n; k += 1) {
      const c = dockCellCenter(f.cells, k, n);
      assert.ok(c >= f.capsule.left - 1e-9 && c <= f.capsule.left + f.capsule.width + 1e-9);
    }
  }
});
check('S 는 하단바 옆(62)에서 동그라미(56)로 이어서 옮겨 간다 — 크기 · 자리가 튀지 않는다', () => {
  let last = dockFrame(0, g).disc;
  for (let i = 1; i <= 100; i += 1) {
    const d = dockFrame(i / 100, g).disc;
    assert.ok(Math.abs(d.size - last.size) <= 0.25 && Math.abs(d.left - last.left) <= 0.25 && Math.abs(d.bottom - last.bottom) <= 0.25, String(i));
    assert.ok(d.size <= last.size + 1e-9, 'shrinks only');
    last = d;
  }
  assert.deepEqual(last, circlePaint(g));
});
check('칸 그림은 접힘 앞 45% 동안 작아지며 옅어진다(예전 20%) — 고른 칸은 그 뒤에도 남는다', () => {
  assert.ok(dockFrame(0.2, g).others > 0.5);
  assert.equal(dockFrame(0.45, g).others, 0);
  assert.equal(dockFrame(0.3, g).lens, 0);
  assert.equal(dockFrame(0.4, g).chosen, 1);
  assert.equal(dockFrame(0.7, g).chosen, 0);
});
check('펼칠 때 유리가 거의 다 펴진 뒤 나머지 칸이 돌아온다', () => {
  assert.ok(dockFrame(0.3, g).capsule.width > g.barWidth * 0.75);
  assert.ok(dockFrame(0.05, g).others > 0.85);
});
check('seg 경계', () => {
  assert.equal(seg(-1, 0, 1), 0);
  assert.equal(seg(2, 0, 1), 1);
  assert.equal(seg(0.5, 0.5, 0.5), 1);
});

/* 4. 언제 움직이나 */
check('bar → circle 접힘', () => assert.equal(dockMorphTarget('bar', 'circle'), 1));
check('circle → bar 펼침', () => assert.equal(dockMorphTarget('circle', 'bar'), 0));
check('같은 상태끼리는 그대로', () => {
  assert.equal(dockMorphTarget('circle', 'circle'), null);
  assert.equal(dockMorphTarget('bar', 'bar'), null);
});
check('숨김으로 가고 오는 건 접고 펴지 않는다', () => {
  assert.equal(dockMorphTarget('bar', 'hidden'), null);
  assert.equal(dockMorphTarget('hidden', 'circle'), null);
  assert.equal(dockMorphTarget('hidden', 'bar'), null);
});
check('시간 — 접힘 560 · 펼침 600ms(R3, 읽히는 빠르기) · 나타날 때 S 옅게 90ms 이하', () => {
  assert.ok(DOCK_MOTION.slideMs > 0 && DOCK_MOTION.slideMs < DOCK_MOTION.collapseMs);
  assert.equal(DOCK_MOTION.collapseMs, 560);
  assert.equal(DOCK_MOTION.expandMs, 600);
  assert.ok(DOCK_MOTION.glyphInMs <= 90);
  assert.ok(DOCK.hideDelayMs >= 200);
});
check('곡선 앞 절반이 느긋하다(예전 [0.32, 0.72, 0, 1] 보다 시작이 느리다)', () => {
  assert.ok(DOCK_MOTION.ease[1] <= 0.1);
  assert.ok(DOCK_MOTION.ease[0] >= 0.3);
});

/* 4-1. 펼치는 동안 손가락 — 돌아올 때 지나가는 S 가 하단바 칸(홈 탭) 누름을 가로채지 않게 */
{
  type Box = { left: number; bottom: number; w: number; h: number };
  const hit = (b: { left: number; bottom: number; size: number }, slop = 4): Box => ({ left: b.left - slop, bottom: b.bottom - slop, w: b.size + slop * 2, h: b.size + slop * 2 });
  const overlap = (a: Box, b: Box) => a.left < b.left + b.w && b.left < a.left + a.w && a.bottom < b.bottom + b.h && b.bottom < a.bottom + a.h;
  const bars = [
    { name: '402 · 홈 막대', g: dockGeometry(402, { left: 0, right: 0, bottom: 34 }) },
    { name: '320 · 홈 단추', g: dockGeometry(320, { left: 0, right: 0, bottom: 0 }) },
    { name: '440 · 홈 막대', g: dockGeometry(440, { left: 0, right: 0, bottom: 34 }) },
    /* 영상 비교 도구 줄 칸에서 돌아올 때 — 동그라미가 하단바 오른쪽 끝 안쪽 · 위에 있었다 */
    { name: '402 · 비교 칸', g: { ...dockGeometry(402, { left: 0, right: 0, bottom: 34 }), circleLeft: 278, circleBottom: 46 } },
  ];
  for (const { name, g } of bars) {
    const bar: Box = { left: g.left, bottom: g.barBottom, w: g.barWidth, h: DOCK.barHeight };
    if (g.circleLeft < g.left + g.barWidth)
      check(`펼침 중 움직이는 S 는 하단바 칸 위를 지난다(${name}) — 그 S 로 누름을 받으면 탭 누름을 가로챈다`, () => {
        let crosses = false;
        for (let i = 0; i <= 100; i += 1) if (overlap(hit(dockFrame(i / 100, g).disc), bar)) crosses = true;
        assert.ok(crosses);
      });
    check(`펼치는 동안 S 의 누르는 자리는 도착할 자리 — 하단바와 겹치지 않는다(${name})`, () => {
      const h = hit(dockHitFrame(0, g));
      assert.ok(!overlap(h, bar), JSON.stringify({ h, bar }));
      assert.deepEqual(dockHitFrame(0, g), dockFrame(0, g).disc);
    });
    check(`접는 동안 S 의 누르는 자리는 동그라미 자리(${name})`, () => {
      const h = dockHitFrame(1, g);
      const d = dockFrame(1, g).disc;
      assert.deepEqual(h, { left: g.circleLeft, bottom: g.circleBottom, size: DOCK.button });
      /* the 52 pt hit cell sits centered inside the 56 pt painted disc */
      assert.equal(h.left + h.size / 2, d.left + d.size / 2);
      assert.equal(h.bottom + h.size / 2, d.bottom + d.size / 2);
    });
  }
  check('펼치는 동안에는 숨은 진짜 하단바가 누름을 받는다 — 접힐 때 · 그대로일 때는 안 받는다', () => {
    assert.equal(dockBarTakesTouches(0), true);
    assert.equal(dockBarTakesTouches(1), false);
    assert.equal(dockBarTakesTouches(null), false);
  });
}

/* 4-2. 손을 뗄 때 다시 가른다 — 뒤로 간 바로 그 순간(앱이 펼침을 알기 전)엔 누르는 자리가 아직 옛 동그라미 자리라, 손을 뗄 때 지금 모양으로 판정한다 */
{
  const winH = 874;
  const g = dockGeometry(402, { left: 0, right: 0, bottom: 34 });
  const n = 4;
  const cell = (g.barWidth - 8) / n;
  const barMidY = winH - g.barBottom - DOCK.barHeight / 2;
  const tabX = (i: number) => g.left + 4 + cell * (i + 0.5);
  const discAt = (goal: 0 | 1, gg = g) => {
    const d = dockFrame(goal, gg).disc;
    return { x: d.left + d.size / 2, y: winH - d.bottom - d.size / 2 };
  };
  check('하단바로 돌아온 뒤 홈 탭 자리에서 뗀 누름은 홈 탭으로(코치가 아니다)', () => {
    assert.deepEqual(dockPressTarget({ x: 60, y: 826 }, 'bar', g, winH, n), { kind: 'tab', index: 0 });
    for (let i = 0; i < n; i += 1) assert.deepEqual(dockPressTarget({ x: tabX(i), y: barMidY }, 'bar', g, winH, n), { kind: 'tab', index: i });
  });
  check('하단바 옆 S 자리에서 뗀 누름은 코치', () => {
    assert.deepEqual(dockPressTarget(discAt(0), 'bar', g, winH, n), { kind: 'coach' });
  });
  check('하단바 끝 칸과 S 사이 8pt — 막대 안 마지막 칸 누름은 그 칸(S 의 여유가 먹지 않는다)', () => {
    const lastX = g.left + g.barWidth - 1;
    assert.deepEqual(dockPressTarget({ x: lastX, y: barMidY }, 'bar', g, winH, n), { kind: 'tab', index: n - 1 });
    assert.deepEqual(dockPressTarget({ x: g.barDiscLeft + 2, y: barMidY }, 'bar', g, winH, n), { kind: 'coach' });
  });
  check('compact 하단바 — 줄어든 칸 가운데 누름은 그 칸, 고정된 S 는 코치, 줄어 비운 왼쪽은 아무 일도 하지 않는다', () => {
    const bar = dockBarFrames(g, 1);
    const top = winH - bar.rail.bottom - bar.rail.height;
    for (let i = 0; i < n; i += 1) {
      const x = bar.rail.left + bar.layout.pad + bar.layout.cell * (i + 0.5);
      assert.deepEqual(dockPressTarget({ x, y: top + bar.rail.height / 2 }, 'bar', g, winH, n, 8, 1), { kind: 'tab', index: i });
    }
    const dc = { x: bar.disc.left + bar.disc.size / 2, y: winH - bar.disc.bottom - bar.disc.size / 2 };
    assert.deepEqual(dockPressTarget(dc, 'bar', g, winH, n, 8, 1), { kind: 'coach' });
    assert.deepEqual(dockPressTarget({ x: g.left + 4, y: top + bar.rail.height / 2 }, 'bar', g, winH, n, 8, 1), { kind: 'none' });
  });
  check('동그라미 화면에서는 동그라미 자리 누름이 코치', () => {
    assert.deepEqual(dockPressTarget(discAt(1), 'circle', g, winH, n), { kind: 'coach' });
    assert.deepEqual(dockPressTarget({ x: 60, y: 826 }, 'circle', g, winH, n), { kind: 'none' });
  });
  check('영상 비교 칸으로 옮긴 동그라미 — 옛 기본 자리 누름은 아무 일도 하지 않는다', () => {
    const slot = { ...g, circleLeft: 278, circleBottom: 120 };
    assert.deepEqual(dockPressTarget(discAt(1, slot), 'circle', slot, winH, n), { kind: 'coach' });
    assert.deepEqual(dockPressTarget(discAt(1), 'circle', slot, winH, n), { kind: 'none' });
  });
  check('하단바 밖 · 숨김 · 칸이 없을 때는 아무 일도 하지 않는다', () => {
    assert.deepEqual(dockPressTarget({ x: 200, y: 400 }, 'bar', g, winH, n), { kind: 'none' });
    assert.deepEqual(dockPressTarget(discAt(0), 'hidden', g, winH, n), { kind: 'none' });
    assert.deepEqual(dockPressTarget({ x: 60, y: 826 }, 'bar', g, winH, 0), { kind: 'none' });
  });
}

/* 4-3. 동그라미 자리 비우기 — 바닥까지 내려간 목록 · 바닥 단추 줄이 기본 자리 동그라미 밑에 깔리지 않게 */
{
  check('동그라미가 서는 화면만 자리를 비운다 — 셸 · 숨는 화면 · 창 · 그날 화면은 아니다', () => {
    for (const name of ['analysis', 'workout', 'training/program/[id]', 'support/index', 'library/training', 'setup/pitch', 'rehab-start', 'my-videos/share'])
      assert.equal(dockCircleRoute(name), true, name);
    for (const name of ['index', 'settings', 'notice', 'more', 'coach-chat', 'coach-start', 'login', 'velocity', 'lab/new', 'org/index', 'community/[id]', 'my-videos/new', 'pitch/import', 'profile', 'checkin', 'pitch/edit', 'pitch/[date]'])
      assert.equal(dockCircleRoute(name), false, name);
  });
  check('동그라미 자리가 그리는 자리와 같다(dockGeometry circleBottom + 버튼)', () => {
    for (const bottom of [0, 21, 34]) {
      const g = dockGeometry(402, { left: 0, right: 0, bottom });
      assert.equal(dockCircleTop(bottom), g.circleBottom + DOCK.button);
    }
  });
  check('목록 끝은 동그라미 위에서 끝난다 — 이미 넉넉하면 그대로', () => {
    for (const bottom of [0, 34]) {
      const top = dockCircleTop(bottom);
      for (const extra of [0, 12, 16, 24, 32, 40]) {
        const pad = dockScrollBottom(bottom + extra, bottom);
        assert.ok(pad >= top + DOCK_ROOM_GAP, `${bottom}+${extra}`);
        assert.ok(pad >= bottom + extra);
      }
      assert.equal(dockScrollBottom(top + 200, bottom), top + 200);
    }
    /* R3 — 동그라미가 하단바 옆 높이(밑변 25)로 내려와, 홈 막대 기기의 목록 끝은 93 이면 된다 */
    assert.equal(dockScrollBottom(34 + 32, 34), 25 + DOCK.button + DOCK_ROOM_GAP);
  });
  check('줄 칸의 동그라미는 그 줄 가운데에 선다', () => {
    const winH = 874;
    /* 높이 52 칸이 바닥에서 34pt 위(윗변 y = 874 - 34 - 52) → 동그라미 밑변 34 */
    assert.equal(dockRowSlotBottom(874 - 34 - 52, 52, winH), 34);
    /* 높이 60 칸 → 4pt 올라가 가운데 */
    assert.equal(dockRowSlotBottom(874 - 34 - 60, 60, winH), 38);
    /* 칸이 버튼보다 낮으면(44) 4pt 내려 가운데 */
    assert.equal(dockRowSlotBottom(874 - 12 - 44, 44, winH), 8);
  });
  check('READABLE 줄의 왼쪽 끝 — 휴대폰은 옆 여백 그대로, 넓은 화면은 가운데로 모인 만큼', () => {
    assert.equal(readableLeft(402, 20), 20);
    assert.equal(readableLeft(440, 16), 16);
    assert.equal(readableLeft(1024, 20), 152 + 20);
  });
  /* R3 — 바닥 줄 · 막대 칸은 오른쪽 끝, 좁으면 줄 오른쪽 위 */
  check('줄 오른쪽 끝 칸의 동그라미 왼쪽 끝 = 창 폭 - 오른쪽 여백 - 52', () => {
    assert.equal(dockSlotLeft(402, 20), 330);
    assert.equal(dockSlotLeft(402, 12), 338);
  });
  check('줄에 옆 칸이 들어가나 — 단추 줄이 minRow 이상 남아야', () => {
    assert.equal(dockRowFits(402, 12, 12, 0, 220), true);
    assert.equal(dockRowFits(320, 12, 12, 0, 220), true);
    assert.equal(dockRowFits(320, 16, 16, 10, 240), false);
    assert.equal(dockRowFits(375, 16, 16, 10, 240), true);
  });
  check('좁은 줄은 오른쪽 끝 바로 위(8pt)', () => {
    assert.equal(dockAboveRowBottom(874 - 100, 874), 108);
    assert.equal(DOCK_ABOVE_GAP, 8);
  });
}

/* 4-4. 코치 창 높이(12-09) — 보통 진입은 대화가 있어도 낮게(낮은 창이 일하는 대화), 여는 쪽이 높게 정하면 높게, 가로 · 낮은 창은 높게 */
{
  check('보통 진입은 늘 낮게 — 빈 대화 · 있는 대화 · 모름 모두', () => {
    assert.equal(coachSheetSize(undefined, 'empty', 874), 'compact');
    assert.equal(coachSheetSize(undefined, 'some', 874), 'compact');
    assert.equal(coachSheetSize(undefined, null, 874), 'compact');
  });
  check('여는 쪽이 정한 높이가 먼저 · 가로(낮은 창)는 늘 높게', () => {
    assert.equal(coachSheetSize('compact', 'some', 874), 'compact');
    assert.equal(coachSheetSize('full', 'empty', 874), 'full');
    assert.equal(coachSheetSize('compact', 'empty', 402), 'full');
    assert.equal(coachSheetSize(undefined, 'empty', COACH_COMPACT_MIN_WINDOW - 1), 'full');
  });
  check('높이 목록 — 낮게 열면 [낮게, 높게], 높게 열면 [높게] 하나(낮게 열렸다 높아지는 깜빡임 없음)', () => {
    assert.deepEqual(coachSheetDetents('compact'), [COACH_COMPACT, 1]);
    assert.deepEqual(coachSheetDetents('full'), [1]);
    assert.ok(COACH_COMPACT >= 0.44 && COACH_COMPACT <= 0.52);
  });
  check('계정마다 기억 · 계정이 바뀌면 다른 계정 것은 버린다', () => {
    forgetCoachHistory();
    assert.equal(coachHistoryOf('u1'), null);
    noteCoachHistory('u1', 0);
    assert.equal(coachHistoryOf('u1'), 'empty');
    noteCoachHistory('u1', 3);
    assert.equal(coachHistoryOf('u1'), 'some');
    noteCoachHistory('u2', 0);
    assert.equal(coachHistoryOf('u1'), null);
    assert.equal(coachHistoryOf('u2'), 'empty');
    assert.equal(coachHistoryOf(null), null);
    forgetCoachHistory();
  });
}

/* 4-9. S 가 받아 주는 흔들림 · 길게 누르기(R4) */
check('모일 때 S 흔들림 — 마지막 100~160ms, 2~3pt 눌림 · 세로 1~2pt, 한 번 되튀고 0', () => {
  const s = DOCK_SETTLE.gather;
  assert.ok(settleMs(s) >= 100 && settleMs(s) <= 160);
  assert.ok(s[0].squash >= 2 && s[0].squash <= 3);
  assert.ok(s[0].squash * DOCK_SETTLE.bulge >= 1 && s[0].squash * DOCK_SETTLE.bulge <= 2);
  assert.equal(s.at(-1)?.squash, 0);
  /* 부호가 한 번만 바뀐다(되풀이 없음) · 되튐은 첫 눌림보다 작다 */
  const signs = s.map((x) => Math.sign(x.squash)).filter((x) => x !== 0);
  assert.equal(signs.filter((x, i) => i > 0 && x !== signs[i - 1]).length, 1);
  assert.ok(Math.abs(s[1].squash) < s[0].squash / 2);
  assert.equal(settleMs(s) + DOCK_MOTION.gatherMs, DOCK_MOTION.collapseMs, '접힘 전체는 R3 그대로 560');
});
check('펼칠 때 — S 왼쪽이 먼저 늘고(음수) 제 모양으로 · 코치가 돌아올 때 받아 주기도 0 에 선다', () => {
  assert.ok(DOCK_SETTLE.stretch[0].squash < 0 && DOCK_SETTLE.stretch[0].squash >= -3);
  assert.equal(DOCK_SETTLE.stretch.at(-1)?.squash, 0);
  assert.ok(settleMs(DOCK_SETTLE.stretch) < DOCK_MOTION.expandMs / 2);
  assert.equal(DOCK_SETTLE.receive.at(-1)?.squash, 0);
  assert.ok(settleMs(DOCK_SETTLE.receive) <= 160);
});
check('흔들리는 동그라미 — 오른쪽 끝은 그대로, 세로는 가운데를 두고, 0 이면 제 모양', () => {
  const d = { left: 330, bottom: 42, size: 52 };
  assert.deepEqual(dockDiscShape(d, 0), { left: 330, bottom: 42, width: 52, height: 52 });
  const q = dockDiscShape(d, 2.6);
  assert.ok(Math.abs(q.left + q.width - (d.left + d.size)) < 1e-9, '오른쪽 끝 그대로');
  assert.ok(Math.abs(q.bottom + q.height / 2 - (d.bottom + d.size / 2)) < 1e-9, '세로 가운데 그대로');
  assert.ok(q.width < 52 && q.height > 52);
  const w = dockDiscShape(d, -2.2);
  assert.ok(w.left < d.left && w.width > 52 && w.height < 52, '늘 때는 왼쪽으로');
});
check('펼치는 시스템 탭은 누르기 시작한 위치의 아이콘과 일치하고 빈 공간은 무시한다', () => {
  for (const w of [390,393,430]) {
    const g = dockGeometry(w,{left:0,right:0,bottom:34},4);
    for (const k of [0,.5,1]) {
      const bar = dockFrame(0,g,k,true);
      const right = bar.capsule.left + bar.capsule.width;
      const y = 844 - g.barBottom - DOCK.barHeight / 2;
      for (const fold of [.50,.25,.8,.05,0,1]) for (const lift of [0,.5,1]) {
        const offset = lift * systemTabLiftOffset(g.barDiscLeft - right,1-.12*k);
        const hit = (x:number, py=y) => dockPressTarget({x,y:py},'bar',g,844,4,8,k,true,fold,lift);
        for (let index=0;index<4;index++) {
          const ratio = 1 - Math.max(0,offset-4)/bar.capsule.width;
          const x = right + ((dockCellCenter(bar.cells,index,4)-right)*ratio-offset)*(1-fold);
          assert.deepEqual(hit(x),fold===1?{kind:'none'}:{kind:'tab',index},JSON.stringify({w,k,fold,lift,index}));
          assert.deepEqual(hit(x,y+32*(1-fold)+1),{kind:'none'});
        }
        assert.deepEqual(hit(g.barDiscLeft-5),{kind:'none'});
        assert.deepEqual(hit(g.barDiscLeft-4),{kind:'coach'});
        assert.deepEqual(hit(g.barDiscLeft+31),{kind:'coach'});
        if(fold>=.25) assert.deepEqual(hit(bar.capsule.left+1),{kind:'none'});
      }
    }
  }
});
check('하단바 옆 코치는 고정하고 시스템 탭 전환 때 마지막 아이콘을 맞춘다', () => {
  assert.deepEqual(dockFeedback('bar',false),{stretch:false,glow:true});
  assert.deepEqual(dockFeedback('circle',false),{stretch:true,glow:false});
  assert.deepEqual(dockFeedback('circle',true),{stretch:false,glow:true});
  const g4 = dockGeometry(393,{left:0,right:0,bottom:34},4);
  for (const k of [0,.5,1]) {
    const f = dockFrame(0,g4,k,true);
    const magnification = 1 - .12*k;
    const pitch = (283-30)/4;
    const far = dockCellCenter(f.cells,3,4);
    assert.ok(Math.abs(far-(20+283/2+(283/2-15-pitch/2)*magnification))<.01,'return touch region follows the last UIKit glyph');
    const gap = g4.barDiscLeft - f.capsule.left - f.capsule.width;
    if (k === 0) assert.equal(gap, 8);
    const shift = systemTabLiftOffset(gap, magnification);
    assert.ok(gap + shift >= 18 * magnification + 4, 'held native lens clears Coach');
    if (k === 1) assert.equal(shift, 0);
    assert.equal(f.disc.size,62);
    assert.deepEqual(dockPressTarget({x:far,y:800},'bar',g4,852,4,8,k,true),{kind:'tab',index:3});
  }
});
check('독립 동그라미 길게 누르기 — 250ms 뒤 108% 로 부풀고 104% 에 머문다', () => {
  assert.equal(DOCK_HOLD.delayMs, 250);
  assert.equal(DOCK_HOLD.peak, 1.08);
  assert.equal(DOCK_HOLD.rest, 1.04);
  assert.equal(DOCK_HOLD.liftMs, 140, '하단바 유리 들림과 같은 시간');
  assert.ok(DOCK_HOLD.lift > 1 && DOCK_HOLD.lift < DOCK_HOLD.rest);
  const rel = DOCK_HOLD.release;
  assert.ok(settleMs(rel) <= 230);
  assert.equal(rel.at(-1)?.scale, 1);
  assert.ok(rel[0].scale < 1 && rel[0].scale > 0.98, '되튐은 작게 한 번');
  assert.ok(dockInnerScale(DOCK_HOLD.peak) <= 1.02, 'S 글자는 거의 그대로');
  assert.equal(dockInnerScale(1), 1);
});
check('짧은 누름만 코치를 연다 — 길게 누른 것은 열지 않는다', () => {
  assert.equal(dockTapOpens(90, false), true);
  assert.equal(dockTapOpens(249, false), true);
  assert.equal(dockTapOpens(260, true), false);
  assert.equal(dockTapOpens(120, true), false);
  assert.equal(dockTapOpens(900, false), false);
});
check('S 칸 → 창 좌표', () => {
  assert.deepEqual(dockDiscRect({ left: 330, bottom: 42, size: 52 }, 874), { x: 330, y: 780, width: 52, height: 52 });
});

/* 4-10. S 에서 자라는 코치 창(R4) */
{
  const win = { width: 402, height: 874 };
  /* iPhone 18 Pro 세로 — 시계 자리 62 */
  const inset = { ...notch, top: 62 };
  const compact = coachSheetRect('compact', win, inset);
  const full = coachSheetRect('full', win, inset);
  const gg = dockGeometry(402, notch);
  const barS = dockDiscRect(dockFrame(0, gg).disc, 874);
  const circleS = dockDiscRect(dockFrame(1, gg).disc, 874);
  check('열고 닫는 S는 하단바 · 단독 · 접히는 도중 모두 실제 버튼 크기와 중심을 유지한다', () => {
    const base = DOCK.barHeight;
    for (const at of [barS, circleS, dockDiscRect(dockFrame(0.41, gg).disc, 874)]) {
      for (const closing of [false, true]) {
        for (const progress of [0, 0.12, 0.9, 1]) {
          const style = surfaceMarkStyle(at, closing, progress);
          assert.equal(style.opacity, closing ? markOnClose(progress) : markOnOpen(progress));
          assert.ok(Math.abs(base * style.transform[0].scale - at.width) < 1e-6);
          assert.ok(Math.abs(style.left + base / 2 - (at.x + at.width / 2)) < 1e-6);
          assert.ok(Math.abs(style.top + base / 2 - (at.y + at.height / 2)) < 1e-6);
        }
      }
    }
  });
  check('동작 줄이기와 버튼 없는 진입에서는 전환용 S를 보이지 않는다', () => {
    assert.equal(surfaceMarkStyle(barS, false, 1).opacity, 0);
    assert.equal(surfaceMarkStyle(circleS, true, 0).opacity, 0);
    assert.equal(surfaceMarkStyle(null, false, 0).opacity, 0);
    assert.equal(surfaceMarkStyle(null, true, 1).opacity, 0);
  });
  check('높은 창은 안전 영역 아래 8pt, 양옆 · 바닥 8pt, 둥글기 30pt', () => {
    assert.equal(full.y, inset.top + 8);
    assert.equal(full.radius, 30);
    assert.equal(full.x, COACH_SURFACE.side);
    assert.equal(full.width, 402 - 2 * COACH_SURFACE.side);
    assert.equal(full.y + full.height, 874 - COACH_SURFACE.bottom);
    assert.ok(COACH_SURFACE.side >= 6 && COACH_SURFACE.side <= 8 && COACH_SURFACE.radius >= 28 && COACH_SURFACE.radius <= 30);
    assert.equal(compact.height, Math.round((874 - (inset.top + COACH_SURFACE.topGap)) * COACH_COMPACT));
    assert.equal(compact.x, COACH_SURFACE.side);
    assert.equal(compact.y + compact.height, 874 - COACH_SURFACE.bottom);
  });
  check('자판 · 작은 폰 · 가로 · 태블릿에서도 높은 창은 안전 영역을 기준으로 뜬다', () => {
    for (const [width, height, top, side, keyboard] of [[375, 667, 20, 0, 260], [874, 402, 0, 62, 180], [834, 1194, 24, 0, 320]]) {
      const safe = { top, bottom: 20, left: side, right: side };
      const rect = coachSheetRect('full', { width, height }, safe, keyboard);
      assert.equal(rect.y, top + 8);
      assert.equal(rect.y + rect.height, height - keyboard - 8);
      assert.equal(rect.x, side + 8);
      assert.equal(rect.radius, 30);
    }
  });
  check('긴 위쪽 끌기와 S 열림의 용수철이 안전 영역을 침범하지 않는다', () => {
    for (const d of [1.01, 1.5, 3]) {
      const stretched = sheetBetween(d, compact, full);
      assert.ok(stretched.y < full.y && stretched.y >= inset.top + 4);
      assert.equal(stretched.y + stretched.height, full.y + full.height);
      const opening = surfaceRect(1.02, circleS, stretched, inset.top);
      assert.ok(opening.y >= inset.top);
    }
  });
  check('목록 너비 — 창의 약 84%(넓어도 440pt), 오른쪽에 흐린 대화가 비칠 자리를 남긴다', () => {
    assert.equal(listPanelWidth(386), Math.round(386 * 0.84));
    assert.equal(listPanelWidth(1000), 440);
    assert.ok(listPanelWidth(300) <= 300 - 44);
  });
  check('하단바 옆 S · 동그라미 S 모두 낮은 창 · 높은 창 안에 든다(자라는 판이 S 를 덮은 채 자란다)', () => {
    for (const s of [barS, circleS]) {
      assert.ok(rectContains(compact, s), JSON.stringify(s));
      assert.ok(rectContains(full, s));
    }
  });
  check('한 장 — t0 은 S 동그라미 그대로, t1 은 창, 중간은 S 를 덮은 채 자란다', () => {
    const a = surfaceRect(0, circleS, compact);
    assert.deepEqual({ x: a.x, y: a.y, width: a.width, height: a.height }, circleS);
    /* the sheet grows from the painted disc (production sourceRect), so its first radius is half the painted size */
    assert.equal(a.radius, circleS.width / 2);
    const b = surfaceRect(1, circleS, compact);
    assert.deepEqual(b, compact);
    for (let i = 0; i <= 20; i += 1) {
      const rr = surfaceRect(i / 20, circleS, compact);
      assert.ok(rectContains(rr, circleS), `t=${i / 20}`);
      assert.ok(rr.radius <= Math.min(rr.width, rr.height) / 2 + 1e-9);
    }
    /* 용수철이 조금 넘으면 자라는 쪽(위 · 왼쪽)으로 넘었다 선다 */
    const over = surfaceRect(1.02, circleS, compact);
    assert.ok(over.y < compact.y && over.x < compact.x);
  });
  check('판이 먼저 열리고 내용은 뒤따른다 · S 그림은 판에 녹고 닫힐 때 다시 선다', () => {
    assert.equal(contentOnOpen(0.3).opacity, 0);
    assert.equal(contentOnOpen(1).opacity, 1);
    assert.ok(contentOnOpen(0.6).scale >= 0.965);
    assert.equal(markOnOpen(0), 1);
    assert.equal(markOnOpen(0.3), 0);
    assert.equal(contentOnClose(0.4).opacity, 0);
    assert.equal(markOnClose(0.5), 0);
    assert.equal(markOnClose(1), 1);
  });
  check('열림 · 닫힘 시간 — 열림 용수철은 넘침 2% 안 · 약 440ms, 닫힘 320~400ms', () => {
    const { stiffness, damping, mass } = COACH_SURFACE.openSpring;
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    const overshoot = Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
    assert.ok(overshoot > 0.002 && overshoot < 0.02, `넘침 ${overshoot}`);
    const settle = 4 / (zeta * Math.sqrt(stiffness / mass));
    assert.ok(settle * 1000 >= 300 && settle * 1000 <= 480, `정착 ${settle}`);
    assert.ok(COACH_SURFACE.closeMs >= 320 && COACH_SURFACE.closeMs <= 400);
  });
  check('자판 — 낮은 창은 통째로 자판 위로, 높은 창은 바닥만 자판 위로', () => {
    const kb = 336;
    const c = coachSheetRect('compact', win, inset, kb);
    assert.ok(c.y + c.height <= 874 - kb);
    assert.ok(c.y >= full.y);
    const f = coachSheetRect('full', win, inset, kb);
    assert.equal(f.y, full.y);
    assert.equal(f.y + f.height, 874 - kb - COACH_SURFACE.bottom);
  });
  check('가로 영상 비교 — 높은 창이 오른쪽 S 를 덮는다', () => {
    const land = { top: 0, bottom: 21, left: 62, right: 62 };
    const lw = { width: 874, height: 402 };
    const lf = coachSheetRect('full', lw, land);
    const lg = dockGeometry(874, land);
    const s = dockDiscRect({ left: dockSlotLeft(874, 62 + 16), bottom: 24, size: DOCK.button }, 402);
    assert.ok(rectContains(lf, s), JSON.stringify({ lf, s }));
    assert.ok(rectContains(lf, dockDiscRect(dockFrame(1, lg).disc, 402)));
  });
  check('끌기 — 위로 끌면 높아지고, 낮음 밑으로는 그만큼 내려간다, 높게만 여는 창은 아래로 끈 만큼', () => {
    const span = compact.y - full.y;
    assert.deepEqual(dragSheet(0, 0, true, span), { d: 0, drop: 0 });
    assert.ok(Math.abs(dragSheet(-span / 2, 0, true, span).d - 0.5) < 1e-9);
    assert.ok(dragSheet(-span * 2, 0, true, span).d < 1.2, '넘치면 고무줄');
    assert.deepEqual(dragSheet(60, 0, true, span), { d: 0, drop: 60 });
    assert.deepEqual(dragSheet(60, 1, false, span), { d: 1, drop: 60 });
    assert.ok(dragSheet(-40, 1, false, span).d > 1 && dragSheet(-40, 1, false, span).d < 1.05);
  });
  check('놓기 — 멀리 · 빠르게 내리면 닫고, 아니면 같은 창으로 돌아간다(취소)', () => {
    assert.deepEqual(releaseSheet(0, 140, 0, true), { kind: 'close' });
    assert.deepEqual(releaseSheet(0, 30, 1200, true), { kind: 'close' });
    assert.deepEqual(releaseSheet(0, 30, 100, true), { kind: 'snap', d: 0 });
    assert.deepEqual(releaseSheet(1, 30, 100, false), { kind: 'snap', d: 1 });
    assert.deepEqual(releaseSheet(0.6, 0, 0, true), { kind: 'snap', d: 1 });
    assert.deepEqual(releaseSheet(0.6, 0, 800, true), { kind: 'snap', d: 0 });
    assert.deepEqual(releaseSheet(0.3, 0, -800, true), { kind: 'snap', d: 1 });
    assert.equal(dimFor(1, 0, 100) > dimFor(0, 0, 100), true);
    assert.ok(dimFor(0, 100, 100) === 0);
  });
  check('누른 S 자리 — 붙을 때 한 번만, 2초 안에만 읽는다', () => {
    noteCoachLaunch(circleS, 1000);
    assert.deepEqual(takeCoachLaunch(1300), circleS);
    assert.equal(takeCoachLaunch(1301), null, '두 번은 없다');
    noteCoachLaunch(circleS, 1000);
    assert.equal(takeCoachLaunch(1000 + COACH_SURFACE.launchTtlMs + 1), null, '늦으면 보통 시트');
    assert.equal(coachSourceNow(), null);
    const off = setCoachSourceProvider(() => barS);
    assert.deepEqual(coachSourceNow(), barS);
    off();
    assert.equal(coachSourceNow(), null);
    let got = 0;
    const un = onCoachReceived(() => (got += 1));
    coachReceived();
    un();
    coachReceived();
    assert.equal(got, 1);
  });
}

/* 5. 읽는 이름 */
check('이름', () => {
  assert.equal(dockLabel(0), 'AI 코치');
  assert.equal(dockLabel(3), 'AI 코치, 안 읽은 메시지 3개');
  /* 감사 26 — 앱 언어로(소리 내어 읽는 이름 · 힌트) */
  assert.equal((dockLabel as (n: number, l?: string) => string)(2, 'en'), 'AI Coach, 2 unread messages');
  assert.equal((dockLabel as (n: number, l?: string) => string)(0, 'ja'), 'AIコーチ');
  assert.equal((dockHint as (l?: string) => string)('ja'), 'コーチを始める画面を開きます。');
});

console.log(`coach dock: ${passed} passed`);
