/**
 * AI 코치 하단 버튼(native/src/coach/dock-model.ts) 순수 계산 시험 — 어디서 보이고 · 어떤 모양으로 접히고 펴지는지.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-dock-selftest.mts
 */
import assert from 'node:assert/strict';
import {
  DOCK,
  DOCK_CLEARANCE,
  DOCK_MOTION,
  DOCK_RESERVE,
  dockBarClearance,
  dockBarReserve,
  dockBeside,
  DOCK_ABOVE_GAP,
  dockAboveRowBottom,
  dockRowFits,
  dockSlotLeft,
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
const hidden = ['settings', 'notice', 'coach-start', 'login', 'signup', 'intake', 'velocity', 'pitch-reading', 'lab/new',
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
check('설정 · 알림은 시트여도 숨김', () => {
  assert.equal(dockPresentation(on('settings')), 'hidden');
  assert.equal(dockPresentation(on('pitch/compare', 'notice')), 'hidden');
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

/* 2. 자리 — 하단바(tab-bar.tsx)와 같은 식, S 는 하단바 오른쪽 끝 옆(R3) */
const notch = { left: 0, right: 0, bottom: 34 };
const se = { left: 0, right: 0, bottom: 0 };
for (const [win, inset, left, line, barBottom] of [
  [402, notch, 20, 362, 21],
  [320, se, 20, 280, 12],
  [375, se, 20, 335, 12],
  [440, notch, 20, 400, 21],
  [1024, notch, 288, 448, 21],
] as const) {
  check(`폭 ${win} — 하단바 + 사이 8 + S 52 가 하단바 줄 하나`, () => {
    const g = dockGeometry(win, inset);
    assert.equal(g.left, left);
    assert.equal(g.beside, true);
    assert.equal(g.barWidth, line - DOCK_RESERVE);
    assert.equal(g.barBottom, barBottom);
    /* S 는 하단바 오른쪽 끝에서 8pt 띄워, 하단바 세로 가운데 */
    assert.equal(g.barDiscLeft, g.left + g.barWidth + DOCK.gap);
    assert.equal(g.barDiscLeft + DOCK.button, left + line);
    assert.equal(g.barDiscBottom + DOCK.button / 2, barBottom + DOCK.barHeight / 2);
    /* 하단바 없는 화면의 기본 자리 = 하단바 옆 S 자리(같은 곳에 남는다) */
    assert.equal(g.circleLeft, g.barDiscLeft);
    assert.equal(g.circleBottom, g.barDiscBottom);
    assert.ok(g.circleLeft + DOCK.button <= win - 20);
    /* 손가락 칸 44pt 이상 */
    assert.ok((g.barWidth - 8) / 4 >= DOCK.minCell);
  });
}
check('칸이 44pt 밑으로 줄면 옆이 아니라 하단바 오른쪽 끝 위', () => {
  const g = dockGeometry(320, se, 5);
  assert.equal(g.beside, false);
  assert.equal(g.barWidth, 280);
  assert.equal(g.barDiscLeft + DOCK.button, g.left + g.barWidth);
  assert.equal(g.barDiscBottom, g.barBottom + DOCK.barHeight + DOCK.lift);
  assert.equal(dockBarReserve(320, se, 5), 0);
  assert.equal(dockBarClearance(false), DOCK_CLEARANCE);
  assert.equal(dockBarClearance(true), 0);
});
check('셸 하단바가 비우는 폭 = 52 + 8(옆에 둘 때)', () => {
  assert.equal(dockBarReserve(402, notch, 4), 60);
  assert.equal(dockBeside(402, notch, 4), true);
});
check('가로 안전 영역이 양쪽 다르면(다이내믹 아일랜드 왼쪽 · 오른쪽) 그 안쪽에서 가운데', () => {
  for (const ins of [{ left: 59, right: 0, bottom: 21 }, { left: 0, right: 59, bottom: 21 }]) {
    const g = dockGeometry(874, ins);
    const padL = Math.max(20, ins.left);
    const padR = Math.max(20, ins.right);
    assert.equal(g.left, padL + (874 - padL - padR - 448) / 2);
    assert.ok(g.circleLeft + DOCK.button <= 874 - padR);
    assert.ok(g.left >= padL);
  }
});
check('본문 여유 = 들어올림 + 버튼(하단바 위에 설 때만)', () => assert.equal(DOCK_CLEARANCE, 62));

/* 3. 움직임 — 끝 모양과 차례(오른쪽으로 모인다) */
const g = dockGeometry(402, notch);
check('p0 = 하단바 그대로 · S 는 옆', () => {
  const f = dockFrame(0, g);
  assert.deepEqual(f.capsule, { left: g.left, width: g.barWidth, height: DOCK.barHeight, bottom: g.barBottom });
  assert.equal(f.disc.left, g.barDiscLeft);
  assert.equal(f.disc.bottom, g.barDiscBottom);
  assert.equal(f.others, 1);
  assert.equal(f.lens, 1);
  assert.equal(f.chosen, 1);
});
check('화면이 정한 칸으로 접힘 — 끝에서 그 칸에 하나로', () => {
  const f = dockFrame(1, { ...g, circleLeft: 330, circleBottom: 42 });
  assert.deepEqual(f.capsule, { left: 330, width: DOCK.button, height: DOCK.button, bottom: 42 });
  assert.deepEqual({ left: f.disc.left, bottom: f.disc.bottom }, { left: 330, bottom: 42 });
  assert.equal(dockFrame(0, { ...g, circleLeft: 330, circleBottom: 42 }).capsule.left, g.left);
});
check('p1 = 알약과 S 버튼이 같은 동그라미(S 하나)', () => {
  const f = dockFrame(1, g);
  assert.deepEqual(f.capsule, { left: g.circleLeft, width: DOCK.button, height: DOCK.button, bottom: g.circleBottom });
  assert.equal(f.disc.bottom, g.circleBottom);
  assert.equal(f.disc.left, f.capsule.left);
  assert.equal(f.others + f.lens + f.chosen, 0);
});
check('오른쪽으로 모인다 — 왼쪽 끝은 오른쪽으로만, 오른쪽 끝은 S 끝까지만, 알약 + S 유리의 폭은 줄기만(R4)', () => {
  let lastLeft = -Infinity;
  let lastSpan = Infinity;
  let lastRight = -Infinity;
  for (let i = 0; i <= 100; i += 1) {
    const f = dockFrame(i / 100, g);
    assert.ok(f.capsule.left >= lastLeft - 1e-9);
    assert.ok(f.capsule.left + f.capsule.width >= lastRight - 1e-9, '앞장선 오른쪽 끝은 되돌아가지 않는다');
    const span = Math.max(f.capsule.left + f.capsule.width, f.disc.left + DOCK.button) - Math.min(f.capsule.left, f.disc.left);
    assert.ok(span <= lastSpan + 1e-9, `유리 전체 폭이 다시 늘었다 p=${i / 100}`);
    assert.ok(f.capsule.width >= DOCK.button - 1e-9);
    assert.ok(f.capsule.left + f.capsule.width <= g.circleLeft + DOCK.button + 1e-9);
    assert.equal(f.capsule.height >= DOCK.button - 1e-9 && f.capsule.height <= DOCK.barHeight + 1e-9, true);
    lastLeft = f.capsule.left;
    lastRight = f.capsule.left + f.capsule.width;
    lastSpan = span;
  }
});
check('앞장선 오른쪽 끝이 먼저 S 에 닿고, 뒤따르는 왼쪽 끝이 끝에서 따라잡는다(R4)', () => {
  const travelL = g.circleLeft - g.left;
  const travelR = g.circleLeft + DOCK.button - (g.left + g.barWidth);
  const at = (p: number) => {
    const f = dockFrame(p, g);
    return { l: (f.capsule.left - g.left) / travelL, r: (f.capsule.left + f.capsule.width - g.left - g.barWidth) / travelR };
  };
  assert.ok(at(0.65).r > 0.999, '0.65 에 S 에 붙음');
  assert.ok(at(0.65).l < 0.6, '그때 왼쪽 끝은 아직 반쯤');
  assert.ok(at(0.3).r > at(0.3).l + 0.3, '앞이 먼저');
  /* 끝 20% 동안 왼쪽 끝이 남은 길의 1/3 넘게 간다 — 따라잡기 */
  assert.ok(at(1).l - at(0.8).l > 0.33);
  /* 0.65 뒤로 붙은 끝은 S 오른쪽 끝에 그대로 */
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
    /* 칸은 늘 알약 안 */
    for (let k = 0; k < n; k += 1) {
      const c = dockCellCenter(f.cells, k, n);
      assert.ok(c >= f.capsule.left - 1e-9 && c <= f.capsule.left + f.capsule.width + 1e-9);
    }
  }
});
check('기본 자리에서는 S 가 움직이지 않는다(유리가 S 로 모인다)', () => {
  for (let i = 0; i <= 10; i += 1) {
    const f = dockFrame(i / 10, g);
    assert.equal(f.disc.left, g.circleLeft);
    assert.equal(f.disc.bottom, g.circleBottom);
  }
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
      assert.deepEqual(dockHitFrame(1, g), dockFrame(1, g).disc);
      assert.equal(dockHitFrame(1, g).left, g.circleLeft);
      assert.equal(dockHitFrame(1, g).bottom, g.circleBottom);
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
check('길게 누르기 — 250ms 뒤 108% 로 부풀고 104% 에 머문다, 놓으면 한 번 되튀며 약 220ms 안에', () => {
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
    assert.equal(a.radius, DOCK.button / 2);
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
