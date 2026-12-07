/**
 * AI 코치 하단 버튼(native/src/coach/dock-model.ts) 순수 계산 시험 — 어디서 보이고 · 어떤 모양으로 접히고 펴지는지.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-dock-selftest.mts
 */
import assert from 'node:assert/strict';
import {
  DOCK,
  DOCK_CLEARANCE,
  DOCK_MOTION,
  dockBarTakesTouches,
  dockBase,
  dockFrame,
  dockHitFrame,
  dockGeometry,
  dockLabel,
  dockMorphTarget,
  dockPresentation,
  dockPressTarget,
  isDockHiddenRoute,
  seg,
  stackOf,
  type DockInput,
  type DockRoute,
} from '~/coach/dock-model';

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
const hidden = ['settings', 'notice', 'coach-chat', 'coach-settings', 'coach-start', 'login', 'signup', 'intake', 'velocity', 'pitch-reading', 'lab/new',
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
check('비교 위 코치 대화 → hidden(코치 조작이 맡음)', () => assert.equal(dockPresentation(on('pitch/compare', 'coach-chat')), 'hidden'));
check('비교 위 코치 설정 → hidden', () => assert.equal(dockPresentation(on('pitch/compare', 'coach-chat', 'coach-settings')), 'hidden'));
check('코치를 닫으면 비교 동그라미로 돌아옴', () => {
  const compare = r('pitch/compare');
  assert.equal(dockPresentation({ ...base, stack: [shell, compare, r('coach-chat')] }), 'hidden');
  assert.equal(dockPresentation({ ...base, stack: [shell, compare] }), 'circle');
  assert.equal(dockBase([shell, compare, r('coach-chat')]).base?.key, compare.key);
});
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

/* 2. 자리 — 하단바(tab-bar.tsx)와 같은 식 */
const notch = { left: 0, right: 0, bottom: 34 };
const se = { left: 0, right: 0, bottom: 0 };
for (const [win, inset, left, width, barBottom] of [
  [402, notch, 20, 362, 21],
  [320, se, 20, 280, 12],
  [375, se, 20, 335, 12],
  [440, notch, 20, 400, 21],
  [1024, notch, 288, 448, 21],
] as const) {
  check(`폭 ${win}`, () => {
    const g = dockGeometry(win, inset);
    assert.equal(g.left, left);
    assert.equal(g.barWidth, width);
    assert.equal(g.barBottom, barBottom);
    assert.equal(g.aboveBottom, barBottom + DOCK.barHeight + DOCK.lift);
    /* 동그라미는 홈 막대 자리 위 */
    assert.ok(g.circleBottom >= inset.bottom);
    assert.ok(g.left + DOCK.button <= win);
    assert.equal(g.circleLeft, g.left);
  });
}
check('가로 안전 영역이 크면 그만큼 안쪽', () => assert.equal(dockGeometry(900, { left: 59, right: 59, bottom: 21 }).left, 59 + (900 - 118 - 448) / 2));
check('본문 여유 = 들어올림 + 버튼', () => assert.equal(DOCK_CLEARANCE, 62));

/* 3. 움직임 — 끝 모양과 차례 */
const g = dockGeometry(402, notch);
check('p0 = 하단바 그대로', () => {
  const f = dockFrame(0, g);
  assert.deepEqual(f.capsule, { left: g.left, width: g.barWidth, height: DOCK.barHeight, bottom: g.barBottom });
  assert.equal(f.disc.bottom, g.aboveBottom);
  assert.equal(f.others, 1);
  assert.equal(f.lens, 1);
  assert.equal(f.chosen, 1);
});
check('화면이 정한 칸으로 접힘 — 끝에서 그 칸에 하나로', () => {
  const f = dockFrame(1, { ...g, circleLeft: 16, circleBottom: 42 });
  assert.deepEqual(f.capsule, { left: 16, width: DOCK.button, height: DOCK.button, bottom: 42 });
  assert.deepEqual({ left: f.disc.left, bottom: f.disc.bottom }, { left: 16, bottom: 42 });
  assert.equal(dockFrame(0, { ...g, circleLeft: 16, circleBottom: 42 }).capsule.left, g.left);
});
check('p1 = 알약과 S 버튼이 같은 동그라미(S 하나)', () => {
  const f = dockFrame(1, g);
  assert.deepEqual(f.capsule, { left: g.left, width: DOCK.button, height: DOCK.button, bottom: g.circleBottom });
  assert.equal(f.disc.bottom, g.circleBottom);
  assert.equal(f.disc.left, f.capsule.left);
  assert.equal(f.others + f.lens + f.chosen, 0);
});
check('왼쪽 끝은 내내 그대로 · 폭은 줄기만', () => {
  let last = Infinity;
  for (let i = 0; i <= 100; i += 1) {
    const f = dockFrame(i / 100, g);
    assert.equal(f.capsule.left, g.left);
    assert.ok(f.capsule.width <= last + 1e-9);
    assert.ok(f.capsule.width >= DOCK.button - 1e-9);
    assert.equal(f.capsule.height >= DOCK.button - 1e-9 && f.capsule.height <= DOCK.barHeight + 1e-9, true);
    last = f.capsule.width;
  }
});
check('접힘 초반에 나머지 칸 · 선택판이 먼저 사라지고 고른 칸은 남는다', () => {
  const f = dockFrame(0.2, g);
  assert.equal(f.others, 0);
  assert.equal(f.lens, 0);
  assert.equal(f.chosen, 1);
});
check('펼칠 때 막대가 거의 다 열린 뒤 나머지 칸이 돌아온다', () => {
  const f = dockFrame(0.2, g);
  assert.ok(f.capsule.width > g.barWidth * 0.9);
  assert.equal(f.others, 0);
  assert.ok(dockFrame(0.05, g).others > 0.7);
});
check('S 버튼은 알약 맨 끝(왼쪽 52)과 끝에서 겹친다', () => {
  const f = dockFrame(0.9, g);
  assert.ok(f.disc.bottom - f.capsule.bottom < 10);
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
check('시간 — 접힘 약 340 · 펼침 약 420ms(참고 영상 370 · 430)', () => {
  assert.ok(DOCK_MOTION.slideMs > 0 && DOCK_MOTION.slideMs < DOCK_MOTION.collapseMs);
  assert.ok(DOCK_MOTION.collapseMs >= 300 && DOCK_MOTION.collapseMs <= 400);
  assert.ok(DOCK_MOTION.expandMs >= 350 && DOCK_MOTION.expandMs <= 480);
  assert.ok(DOCK.hideDelayMs >= 200);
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
    /* 영상 비교 도구 줄 칸에서 돌아올 때 — 동그라미가 하단바 왼쪽 끝보다 안쪽 · 위에 있었다 */
    { name: '402 · 비교 칸', g: { ...dockGeometry(402, { left: 0, right: 0, bottom: 34 }), circleLeft: 36, circleBottom: 46 } },
  ];
  for (const { name, g } of bars) {
    const bar: Box = { left: g.left, bottom: g.barBottom, w: g.barWidth, h: DOCK.barHeight };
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
  check('하단바 위 S 자리에서 뗀 누름은 코치', () => {
    assert.deepEqual(dockPressTarget(discAt(0), 'bar', g, winH, n), { kind: 'coach' });
  });
  check('동그라미 화면에서는 동그라미 자리 누름이 코치 — 하단바가 없으니 그 자리가 홈 탭 칸과 겹쳐도', () => {
    assert.deepEqual(dockPressTarget(discAt(1), 'circle', g, winH, n), { kind: 'coach' });
    assert.deepEqual(dockPressTarget({ x: 60, y: 826 }, 'circle', g, winH, n), { kind: 'coach' });
  });
  check('영상 비교 칸으로 옮긴 동그라미 — 옛 기본 자리 누름은 아무 일도 하지 않는다', () => {
    const slot = { ...g, circleLeft: 36, circleBottom: 120 };
    assert.deepEqual(dockPressTarget(discAt(1, slot), 'circle', slot, winH, n), { kind: 'coach' });
    assert.deepEqual(dockPressTarget(discAt(1), 'circle', slot, winH, n), { kind: 'none' });
  });
  check('하단바 밖 · 숨김 · 칸이 없을 때는 아무 일도 하지 않는다', () => {
    assert.deepEqual(dockPressTarget({ x: 200, y: 400 }, 'bar', g, winH, n), { kind: 'none' });
    assert.deepEqual(dockPressTarget(discAt(0), 'hidden', g, winH, n), { kind: 'none' });
    assert.deepEqual(dockPressTarget({ x: 60, y: 826 }, 'bar', g, winH, 0), { kind: 'none' });
  });
}

/* 5. 읽는 이름 */
check('이름', () => {
  assert.equal(dockLabel(0), 'AI 코치');
  assert.equal(dockLabel(3), 'AI 코치, 안 읽은 메시지 3개');
});

console.log(`coach dock: ${passed} passed`);
