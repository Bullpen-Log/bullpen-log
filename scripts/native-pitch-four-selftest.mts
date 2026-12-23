/**
 * 투구 네 화면(투구 홈 · 드릴 영상 · 레슨 · 내 영상)의 앱 쪽 규칙(PITCH-FOUR-02-R1) — 화면 없이 셈만.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-pitch-four-selftest.mts
 * DB · 네트워크 · AI 를 쓰지 않는다.
 */
import assert from 'node:assert/strict';
import { SELECTOR_DRILLS } from '@/lib/mechanics/drill-selector-data';
import { isHeldDrill } from '@/lib/mechanics/hold';
import { EMPTY_CONDITIONS, eligibleDrill, matchLesson, type LessonLibraryRow } from '@/lib/mechanics/lesson-match';
import { LESSON_PAIN_TEXT, LESSON_SCOPE_TEXT, type LessonAnswer } from '@/lib/mechanics/lesson-turn';
import { dockBarFrames, dockFrame, dockGeometry, dockPressTarget } from '~/coach/dock-model';
import { LESSON_DOCK, lessonDockFrame, lessonField, lessonGoal, lessonClockStep, lessonKeyboardLift, lessonRail, lessonSpot, sameAnchor } from '~/coach/dock-lesson';
import { EMPTY_LESSON, lessonHistory, lessonReduce, lessonScreen, lessonTalk, type LessonEvent, type LessonState } from '~/pitch/lesson/state';
import { createLessonRoom, type LessonReplyWire } from '~/pitch/lesson/room';
import { drillLine, needsNoGear, pickLine } from '~/pitch/drills/rows';
import { homeTraining } from '~/pitch/home-training';
import { dayKind, pitchClips } from '~/pitch/my-clips';
import { innerTop, pitchBackStep, pitchHref, pitchPane, pitchTabs } from '~/pitch/navigation';
import { pickableVideos } from '~/videos/pick-scope';
import { ICON_BAR, ICON_BAR_RESERVE, iconBarLayout, pitchLead, systemTabLayout } from '~/shell/tab-bar-motion';
import { canUseSystemTabs } from '~/shell/system-tab-model';

let passed = 0;
const test = (name: string, run: () => void) => {
  try {
    run();
    passed += 1;
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
};
const near = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} ≈ ${b}`);

/* ─────────────── 네 칸 ─────────────── */

test('네 칸의 차례 · 이름 · 주소', () => {
  const tabs = pitchTabs(true, true);
  assert.deepEqual(tabs.map((t) => t.label), ['투구 홈', '드릴 영상', '레슨', '내 영상']);
  assert.deepEqual(tabs.map((t) => pitchPane(t.href)), ['home', 'drills', 'lesson', 'videos']);
  assert.equal(tabs[0].href, '/videos');
  assert.equal(tabs[3].href, '/videos?view=videos');
  assert.equal(pitchHref('lesson'), tabs[2].href);
  assert.ok(canUseSystemTabs({ ios: true, phone: true, glass: true, portrait: true, width: 283, tabs, active: tabs[2].href }));
});
test('드릴 목록이 잠긴 사람에게는 드릴 영상 · 레슨이 함께 잠긴다', () => {
  assert.deepEqual(pitchTabs(true, false).map((t) => t.lockReason ?? null), [null, 'beta', 'beta', null]);
  assert.deepEqual(pitchTabs(false, true).map((t) => t.lockReason ?? null), [null, null, null, 'beta']);
});
test('뒤로 — 상세 → 고른 고민 → 투구 홈 → 싱커 홈', () => {
  assert.equal(pitchBackStep({ pane: 'lesson', videos: false, inner: 2 }), 'inner');
  assert.equal(pitchBackStep({ pane: 'lesson', videos: false, inner: 0 }), 'home');
  assert.equal(pitchBackStep({ pane: 'home', videos: true, inner: 1 }), 'inner');
  assert.equal(pitchBackStep({ pane: 'home', videos: true, inner: 0 }), 'home');
  assert.equal(pitchBackStep({ pane: 'home', videos: false, inner: 0 }), 'exit');
});
test('다른 칸에 다녀와도 드릴 상세가 고른 고민보다 먼저 닫힌다(경로 검수 R1)', () => {
  /* 처음 열 때 — 고민, 그 뒤에 상세 */
  const lesson = { id: 'lesson', level: 0 };
  const drill = { id: 'drill', level: 1 };
  assert.equal(innerTop([lesson, drill])?.id, 'drill');
  /* 돌아올 때 — 자식(상세)의 효과가 먼저라 고민이 뒤에 올라온다 */
  assert.equal(innerTop([drill, lesson])?.id, 'drill');
  assert.equal(innerTop([lesson])?.id, 'lesson');
  assert.equal(innerTop([{ id: 'a', level: 0 }, { id: 'b', level: 0 }])?.id, 'b');
  assert.equal(innerTop([]), null);
});

/* ─────────────── 레슨으로 가는 S ─────────────── */

const INSET = { left: 0, right: 0, bottom: 34 };
const geo = dockGeometry(393, INSET, 4);
const winH = 848;
const anchor = { x: 20 + LESSON_DOCK.inset + LESSON_DOCK.size / 2, y: 706 };
const disc = dockBarFrames(geo, 0).disc;
const at = (t: number, lift = 0) => lessonDockFrame(t, disc, anchor, winH, lift);
const center = (f: { left: number; bottom: number; size: number }) => ({ x: f.left + f.size / 2, y: winH - f.bottom - f.size / 2 });

test('S 는 하단바 옆 제자리에서 시작해 질문 칸 왼쪽 38pt 로 선다', () => {
  assert.deepEqual(at(0), disc);
  const end = at(1);
  assert.equal(end.size, 38);
  near(center(end).x, anchor.x);
  near(center(end).y, anchor.y);
});
test('곡선 — 직선보다 위로 휘고, 화면 밖으로 나가거나 한 장면에 튀지 않는다', () => {
  const a = center(at(0));
  const b = center(at(1));
  let last = at(0);
  let bow = 0;
  for (let i = 1; i <= 420; i += 1) {
    const f = at(i / 420);
    const p = center(f);
    const u = (p.x - a.x) / (b.x - a.x);
    bow = Math.max(bow, a.y + (b.y - a.y) * u - p.y);
    assert.ok(p.x <= a.x + 0.01 && p.x >= b.x - 0.01);
    assert.ok(f.size <= last.size + 1e-9, '커졌다 작아지지 않는다');
    assert.ok(p.y >= b.y - 40 && p.y <= a.y + 0.01);
    last = f;
  }
  for (let ms = 0; ms < 420; ms += 1) {
    const p = center(at(ms / 420));
    const q = center(at(Math.min(1, (ms + 1000 / 60) / 420)));
    assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < 26, '60Hz 한 장면에 26pt 를 넘지 않는다');
  }
  assert.ok(bow > 10 && bow < 60, `휜 정도 ${bow}`);
});
test('시간 — 들어갈 때 420, 나올 때 380, 끊기면 남은 만큼만', () => {
  const ms = (from: number, to: 0 | 1, frame = 1000 / 60) => {
    let t = from;
    let n = 0;
    while (t !== to) {
      t = lessonClockStep(t, to, frame);
      n += 1;
      assert.ok(n < 500);
    }
    return n * frame;
  };
  near(ms(0, 1), 420, 17);
  near(ms(1, 0), 380, 17);
  near(ms(0.5, 0), 190, 17);
  near(ms(0.25, 1), 315, 17);
  near(ms(0, 1, 1000 / 120), 420, 9);
  assert.equal(ms(1, 1), 0);
});
test('첫 진입 — 무거운 화면이 붙으며 장면이 밀려도 S 는 건너뛰지 않는다(시뮬레이터 검수 R1, four1.pts)', () => {
  /* 검수 영상의 장면 간격 + 화면을 붙이느라 멈춘 0.2 · 0.6초 */
  for (const [from, to] of [[0, 1], [1, 0]] as const) {
    let t: number = from;
    let seen = lessonDockFrame(t, disc, anchor, winH, 0);
    const gaps = [null, 8.3, 200, 16.7, 600, 20, 11.7, 16.7, 90, 16.7];
    for (let i = 0; t !== to; i += 1) {
      const next = lessonClockStep(t, to, gaps[i % gaps.length]);
      if (gaps[i % gaps.length] === null) assert.equal(next, t, '첫 장면은 움직이지 않는다');
      assert.ok(to === 1 ? next >= t : next <= t);
      const now = lessonDockFrame(next, disc, anchor, winH, 0);
      const step = Math.hypot(now.left + now.size / 2 - seen.left - seen.size / 2, now.bottom - seen.bottom);
      assert.ok(step <= 393 * 0.1, `한 장면에 ${step.toFixed(1)}pt`);
      seen = now;
      t = next;
      assert.ok(i < 500);
    }
  }
});
test('되돌리면 그 자리에서 이어지고, 같은 값이어도 앞의 움직임이 남지 않는다', () => {
  let t = lessonClockStep(0, 1, 16.7);
  t = lessonClockStep(t, 1, 16.7);
  const back = lessonClockStep(t, 0, 16.7);
  assert.ok(back < t && t - back < 0.05);
  assert.equal(lessonClockStep(0, 0, 16.7), 0);
  assert.equal(lessonClockStep(1, 1, 5000), 1);
});
test('자리를 아직 못 쟀으면 움직이지 않는다 · 숨었거나 다른 칸이면 제자리', () => {
  const on = { lesson: true, shown: 'bar' as const, anchored: true };
  assert.equal(lessonGoal(on), 1);
  assert.equal(lessonGoal({ ...on, anchored: false }), 0);
  assert.equal(lessonGoal({ ...on, lesson: false }), 0);
  assert.equal(lessonGoal({ ...on, shown: 'circle' }), 0);
  assert.equal(lessonGoal({ ...on, shown: 'hidden' }), null, '덮은 동안은 그대로 둔다');
  assert.equal(lessonGoal({ ...on, lesson: false, shown: 'hidden' }), 0);
  assert.deepEqual(lessonDockFrame(0.7, disc, null, winH, 0), disc);
});
test('질문 칸은 180ms 뒤에 오른쪽으로 펴지고, 하단바는 S 가 비킨 만큼 넓어진다', () => {
  assert.equal(lessonField(0), 0);
  assert.equal(lessonField(180 / 420), 0);
  assert.equal(lessonField(1), 1);
  assert.equal(lessonRail(0), 0);
  assert.equal(lessonRail(1), 1);
  let f = 0;
  let r = 0;
  for (let i = 0; i <= 100; i += 1) {
    assert.ok(lessonField(i / 100) >= f && lessonRail(i / 100) >= r);
    f = lessonField(i / 100);
    r = lessonRail(i / 100);
  }
});
test('넓어지는 하단바가 아직 내려와 있는 S 밑으로 깊이 들어가지 않는다', () => {
  for (let i = 0; i <= 100; i += 1) {
    const t = i / 100;
    const s = at(t);
    const rail = dockBarFrames(geo, 0, false, 0, 0, lessonRail(t)).rail;
    const overlapX = rail.left + rail.width - s.left;
    const overlapY = rail.bottom + rail.height - s.bottom;
    if (overlapX > 0 && overlapY > 0) assert.ok(Math.min(overlapX, overlapY) < 34, `t=${t} ${overlapX} ${overlapY}`);
  }
});
test('하단바 두 종류 모두 비운 자리까지 늘고, 비우지 않으면 예전과 같다', () => {
  const line = geo.line;
  for (const layout of [(free: number) => iconBarLayout(line, 4, true, 0, free), (free: number) => systemTabLayout(line, 4, true, 0, 0, 0, free)]) {
    near(layout(0).railWidth, line - ICON_BAR_RESERVE);
    near(layout(1).railWidth, line);
    near(layout(0.5).railWidth, line - ICON_BAR_RESERVE / 2);
  }
  assert.deepEqual(iconBarLayout(line, 4, true, 0.4), iconBarLayout(line, 4, true, 0.4, 0));
  assert.deepEqual(systemTabLayout(line, 4, true, 0.4, 0.2, 0.5), systemTabLayout(line, 4, true, 0.4, 0.2, 0.5, 0));
  assert.deepEqual(dockFrame(0.3, geo, 0.2, true), dockFrame(0.3, geo, 0.2, true, 0));
});
test('레슨에서는 비켜난 S 자리를 눌러도 코치가 아니라 하단바 칸이다', () => {
  const point = { x: disc.left + disc.size / 2, y: winH - disc.bottom - disc.size / 2 };
  assert.equal(dockPressTarget(point, 'bar', geo, winH, 4).kind, 'coach');
  assert.deepEqual(dockPressTarget(point, 'bar', geo, winH, 4, 8, 0, false, 0, 0, 1), { kind: 'tab', index: 3 });
});
test('돌아오는 중 — 보이는 하단바의 마지막 칸이 먼저고, S 가 다 돌아오기 전에는 코치를 누를 수 없다', () => {
  const y = winH - disc.bottom - disc.size / 2;
  for (const system of [true, false]) {
    for (let t = 1; t > 0; t = lessonClockStep(t, 0, 16.7)) {
      const rail = dockBarFrames({ ...geo, tabs: 4 }, 0, system, 0, 0, lessonRail(t)).rail;
      const edge = { x: rail.left + rail.width - 2, y };
      assert.deepEqual(dockPressTarget(edge, 'bar', geo, winH, 4, 8, 0, system, 0, 0, t), { kind: 'tab', index: 3 }, `${system} ${t}`);
      for (let x = rail.left + rail.width + 1; x < 393; x += 4) assert.equal(dockPressTarget({ x, y }, 'bar', geo, winH, 4, 8, 0, system, 0, 0, t).kind, 'none');
    }
    assert.equal(dockPressTarget({ x: disc.left + disc.size / 2, y }, 'bar', geo, winH, 4, 8, 0, system, 0, 0, 0).kind, 'coach');
  }
});
test('왼쪽 나가기 단추와 함께 — 레슨에서 하단바가 넓어져도 단추 옆에서 시작하고, S 가 돌아올 자리 · 누르는 칸이 어긋나지 않는다', () => {
  for (const win of [320, 360, 375, 390, 393, 414, 430, 440, 768]) {
    const row = dockGeometry(win, INSET, 4);
    const pitch = dockGeometry(win, INSET, 4, true);
    const lead = pitch.left - row.left;
    assert.ok(lead - ICON_BAR.coachGap >= 44, `${win} 나가기 단추 ${lead}`);
    assert.equal(lead, pitchLead(row.line - (pitch.beside ? ICON_BAR_RESERVE : 0)));
    assert.equal(pitch.barDiscLeft, row.barDiscLeft, 'S 의 제자리는 그대로');
    assert.equal(pitch.barDiscLeft + 62, row.left + row.line);
    /* 질문 칸은 나가기 단추 위까지 한 줄을 다 쓴다 */
    assert.equal(lessonSpot(row, 852, 93).width, row.line);
    for (const system of [true, false]) {
      let wide = 0;
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const f = dockBarFrames(pitch, 0, system, 0, 0, lessonRail(t));
        near(f.rail.left, row.left + lead);
        assert.ok(f.rail.left + f.rail.width <= row.left + row.line + 0.01, `${win} 줄을 넘었다`);
        assert.ok(f.rail.width >= wide - 0.001, '줄어들지 않는다');
        /* UIKit 은 220pt 부터 쓴다(system-tab-model.ts) */
        if (!system || pitch.barWidth >= 220) assert.ok(f.layout.cell >= 43.99, `${win} ${system} ${t.toFixed(2)} 칸 ${f.layout.cell}`);
        wide = f.rail.width;
      }
      near(wide, pitch.line);
      const y = 852 - pitch.barBottom - 31;
      for (let x = row.left; x < row.left + lead - ICON_BAR.coachGap; x += 4)
        for (const t of [0, 0.4, 1]) assert.equal(dockPressTarget({ x, y }, 'bar', pitch, 852, 4, 8, 0, system, 0, 0, t).kind, 'none', `${win} 나가기 자리 ${x}`);
    }
  }
});
test('자판이 올라오면 질문 칸과 S 가 같은 만큼 오른다', () => {
  assert.equal(lessonKeyboardLift(0, 110), 0);
  assert.equal(lessonKeyboardLift(336, 110), 336 - 110 + LESSON_DOCK.keyboardGap);
  assert.equal(lessonKeyboardLift(80, 110), 0);
  const up = center(at(1, 234));
  near(up.y, anchor.y - 234);
  near(up.x, anchor.x);
});
test('질문 칸은 하단바와 같은 줄 위 12pt, S 는 그 칸의 왼쪽 안에 든다 — 좁은 폰 · 넓은 폰 · 아이패드', () => {
  for (const [win, high] of [[320, 568], [393, 852], [440, 956], [1024, 1366]]) {
    const g = dockGeometry(win, INSET, 4);
    const cover = 93;
    const spot = lessonSpot(g, high, cover);
    assert.equal(spot.left, g.left);
    assert.equal(spot.width, g.line);
    assert.equal(spot.bottom, cover + LESSON_DOCK.gap);
    assert.equal(spot.anchor.x, g.left + LESSON_DOCK.inset + LESSON_DOCK.size / 2);
    assert.equal(high - spot.anchor.y, spot.bottom + LESSON_DOCK.field / 2, '글이 여러 줄로 늘어도 S 는 맨 아랫줄에 선다');
    assert.ok(spot.width - LESSON_DOCK.inset * 2 - LESSON_DOCK.size - 48 >= 140, '글 쓸 폭');
  }
});
test('같은 자리로 다시 재면 알리지 않는다', () => {
  assert.ok(sameAnchor({ x: 10, y: 20 }, { x: 10.2, y: 20.3 }));
  assert.ok(!sameAnchor({ x: 10, y: 20 }, { x: 10, y: 22 }));
  assert.ok(!sameAnchor(null, { x: 10, y: 22 }));
  assert.ok(sameAnchor(null, null));
});

/* ─────────────── 레슨 상태 ─────────────── */

const pickable = SELECTOR_DRILLS.filter((d) => d.drill && !d.powerOnly && !d.deferred && !d.provisional && !isHeldDrill(d.id));
const LIB: LessonLibraryRow[] = pickable.map((d) => ({ id: d.id, playable: true }));
const ROOM = { library: LIB, hold: null, cap: null };
const OPENS = { kind: 'issue', id: 'opens-early' } as const;
const matched = (conditions = EMPTY_CONDITIONS, target: typeof OPENS | { kind: 'issue'; id: 'arm-late' } = OPENS): LessonAnswer => ({
  kind: 'match',
  state: { target, conditions },
  result: matchLesson(target, conditions, LIB),
  reply: '골랐어요.',
});
const run = (...events: LessonEvent[]) => events.reduce(lessonReduce, EMPTY_LESSON);
const ask = (id: string, text: string): LessonEvent => ({ type: 'ask', requestId: id, text });
const reply = (id: string, answer: LessonAnswer): LessonEvent => ({ type: 'reply', requestId: id, answer, left: 10 });
const titles = (s: LessonState) => lessonScreen(s, ROOM).picks.map((p) => p.title);

test('직접 고르기와 대화가 같은 화면을 만든다 — 몸이 일찍 열려요, 이어서 공 없이', () => {
  const manual = run({ type: 'pick', target: OPENS });
  const chat = run(ask('1', '몸이 일찍 열려요'), reply('1', matched()));
  assert.deepEqual(titles(chat), titles(manual));
  assert.ok(titles(manual).includes('힙 스위블') && titles(manual).includes('스플릿 스탠스 스로우'));
  const noBall = { ...EMPTY_CONDITIONS, noBall: true };
  const manual2 = lessonReduce(manual, { type: 'toggle', key: 'noBall' });
  const chat2 = [ask('2', '공 없이'), reply('2', matched(noBall))].reduce(lessonReduce, chat);
  assert.deepEqual(manual2.conditions, noBall);
  assert.deepEqual(titles(chat2), titles(manual2));
  assert.ok(!titles(chat2).includes('스플릿 스탠스 스로우'));
  const noGear = lessonReduce(manual, { type: 'toggle', key: 'tools' });
  assert.deepEqual(noGear.conditions.tools, []);
  assert.notDeepEqual(titles(noGear), titles(manual2));
  assert.deepEqual(lessonReduce(noGear, { type: 'toggle', key: 'tools' }).conditions, EMPTY_CONDITIONS);
});
test('늦게 온 답은 새로 고른 고민을 바꾸지 않는다', () => {
  const s = run(ask('1', '몸이 일찍 열려요'), { type: 'pick', target: { kind: 'issue', id: 'arm-late' } }, reply('1', matched()));
  assert.deepEqual(s.target, { kind: 'issue', id: 'arm-late' });
  assert.equal(s.pending, null);
  const two = run(ask('1', '하나'), { type: 'cancel' }, ask('2', '둘'), reply('1', matched()));
  assert.equal(two.pending?.requestId, '2');
  assert.equal(two.target, null);
});
test('조건을 직접 바꾸면 받고 있던 답은 버린다', () => {
  const s = run({ type: 'pick', target: OPENS }, ask('1', '공 없이'), { type: 'toggle', key: 'tight' }, reply('1', matched({ ...EMPTY_CONDITIONS, noBall: true })));
  assert.deepEqual(s.conditions, { ...EMPTY_CONDITIONS, tight: true });
});
test('계정이 바뀌면 처음부터 — 앞사람의 답은 오지 않는다', () => {
  const s = run({ type: 'pick', target: OPENS }, ask('1', '공 없이'), { type: 'reset' }, reply('1', matched()));
  assert.deepEqual(s, EMPTY_LESSON);
});
test('받는 중에는 다시 보내지 않는다 · 빈 글은 보내지 않는다', () => {
  const s = run(ask('1', '몸이 일찍 열려요'), ask('2', '한 번 더'));
  assert.equal(s.pending?.requestId, '1');
  assert.equal(s.lines.length, 1);
  assert.deepEqual(run(ask('1', '   ')), EMPTY_LESSON);
});
test('레슨 밖 질문 — 한 줄만, 고른 고민과 추천은 그대로', () => {
  const s = run({ type: 'pick', target: OPENS }, ask('1', '내일 비 와요?'), reply('1', { kind: 'scope', state: { target: OPENS, conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT }));
  assert.equal(lessonScreen(s, ROOM).note, LESSON_SCOPE_TEXT);
  assert.ok(titles(s).length > 0);
});
test('아프다고 말하면 다시 고를 때까지 추천을 멈춘다', () => {
  const s = run({ type: 'pick', target: OPENS }, ask('1', '팔꿈치가 아파요'), reply('1', { kind: 'pain', state: { target: OPENS, conditions: EMPTY_CONDITIONS }, reply: LESSON_PAIN_TEXT }));
  const v = lessonScreen(s, ROOM);
  assert.deepEqual(v.picks, []);
  assert.equal(v.note, LESSON_PAIN_TEXT);
  assert.deepEqual(lessonScreen(lessonReduce(s, { type: 'toggle', key: 'noBall' }), ROOM).picks, []);
  assert.deepEqual(lessonReduce(s, { type: 'clear' }), { ...EMPTY_LESSON, mode: s.mode });
});
test('통증을 말한 뒤에는 이어서 물어도, 다른 고민을 눌러도 멈춘 채다 — 다시 선택만 푼다(시뮬레이터 검수 R1)', () => {
  const hurt = run({ type: 'pick', target: OPENS }, ask('1', '팔꿈치가 아파요'), reply('1', { kind: 'pain', state: { target: OPENS, conditions: EMPTY_CONDITIONS }, reply: LESSON_PAIN_TEXT }));
  const answers: LessonAnswer[] = [
    matched({ ...EMPTY_CONDITIONS, noBall: true }),
    { kind: 'clarify', state: { target: null, conditions: EMPTY_CONDITIONS }, options: ['opens-early', 'arm-late'], reply: '어떤 고민에 가까운가요?' },
    { kind: 'drill', state: { target: OPENS, conditions: EMPTY_CONDITIONS }, drill: pickable[0].id, reply: '천천히 해 보세요.' },
    { kind: 'scope', state: { target: OPENS, conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT },
  ];
  for (const a of answers) {
    const s = [ask('2', '공 없이'), reply('2', a)].reduce(lessonReduce, hurt);
    const v = lessonScreen(s, ROOM);
    assert.ok(s.stopped, a.kind);
    assert.deepEqual([v.picks, v.options, v.drill, v.note], [[], [], null, LESSON_PAIN_TEXT], a.kind);
    assert.equal(s.lines.at(-1)?.text, LESSON_PAIN_TEXT, '골랐다는 말을 남기지 않는다');
  }
  const other = lessonReduce(hurt, { type: 'pick', target: { kind: 'issue', id: 'arm-late' } });
  assert.deepEqual([lessonScreen(other, ROOM).picks, lessonScreen(other, ROOM).note], [[], LESSON_PAIN_TEXT]);
  assert.ok(titles(lessonReduce(lessonReduce(other, { type: 'clear' }), { type: 'pick', target: OPENS })).length > 0);
  /* 서버의 통증 판정은 다시 선택해도 남는다 */
  assert.deepEqual(lessonScreen(run({ type: 'clear' }, { type: 'pick', target: OPENS }), { ...ROOM, hold: 'pain' }).picks, []);
});
test('같은 말을 두 번 보이지 않는다 — 추천의 이유 · 켠 조건은 화면에 이미 있다', () => {
  const chat = run(ask('1', '몸이 일찍 열려요'), reply('1', matched()));
  const v = lessonScreen(chat, ROOM);
  assert.equal(v.note, null, '이유 한 줄은 제목 밑에 한 번만');
  assert.deepEqual(lessonTalk(chat), { question: null, earlier: 0 }, '고민 글과 똑같은 질문은 제목이 대신한다');
  assert.equal(lessonTalk(run(ask('1', '몸이 일찍 열려요'))).question, '몸이 일찍 열려요', '답을 기다리는 동안은 보인다');
  assert.equal(v.said, '골반과 가슴이 열리는 순서를 확인해요.', '화면 읽기에는 답을 한 번 말한다');
  const noBall = { ...EMPTY_CONDITIONS, noBall: true };
  const second = [ask('2', '공 없이'), reply('2', matched(noBall))].reduce(lessonReduce, chat);
  const next = lessonScreen(second, ROOM);
  assert.equal(next.note, null);
  assert.deepEqual(lessonTalk(second), { question: '공 없이', earlier: 1 });
  assert.equal(next.said, '공 없이 할 수 있는 드릴로 골랐어요.');
  /* 조건에 맞는 것이 없거나 팔을 많이 쓴 날의 까닭은 남긴다 */
  assert.ok(lessonScreen(chat, { ...ROOM, hold: 'armSpent' }).note);
  assert.ok(lessonScreen({ ...chat, conditions: { ...noBall, tools: [], noThrow: true, tight: true, level: 0 } }, { ...ROOM, library: [] }).note);
});
test('되묻기 — 고민을 고르면 같은 말의 조건이 남아 있다', () => {
  const noBall = { ...EMPTY_CONDITIONS, noBall: true };
  const s = run(ask('1', '공 없이 할 만한 거'), reply('1', { kind: 'clarify', state: { target: null, conditions: noBall }, options: ['opens-early', 'arm-late'], reply: '어떤 고민에 가까운가요?' }));
  assert.deepEqual(lessonScreen(s, ROOM).options, ['opens-early', 'arm-late']);
  const picked = lessonReduce(s, { type: 'pick', target: OPENS });
  assert.deepEqual(picked.conditions, noBall);
  assert.deepEqual(lessonScreen(picked, ROOM).options, []);
});
test('드릴 설명은 지금 할 수 있는 드릴일 때만 — 화면이 자격을 다시 본다', () => {
  const thrown = pickable.find((d) => d.title === '스플릿 스탠스 스로우')!;
  const drill = (id: string): LessonAnswer => ({ kind: 'drill', state: { target: OPENS, conditions: EMPTY_CONDITIONS }, drill: id, reply: '천천히 해 보세요.' });
  const s = run({ type: 'pick', target: OPENS }, ask('1', '두 번째는요?'), reply('1', drill(thrown.id)));
  assert.equal(lessonScreen(s, ROOM).drill?.id, thrown.id);
  assert.equal(lessonScreen(s, { ...ROOM, hold: 'armSpent' }).drill, null);
  assert.equal(lessonScreen(s, { ...ROOM, library: LIB.filter((x) => x.id !== thrown.id) }).drill, null);
  for (const hold of ['pain', 'painUnknown'] as const) {
    const v = lessonScreen(s, { ...ROOM, hold });
    assert.equal(v.drill, null);
    assert.deepEqual(v.picks, []);
    assert.ok(v.note);
  }
  assert.ok(!lessonReduce(s, { type: 'toggle', key: 'noThrow' }).focus, '조건을 바꾸면 드릴 설명을 접는다');
});
test('막힘 · 실패 — 쓰던 고민은 남고, 실패한 질문만 다시 보낼 수 있다', () => {
  const s = run({ type: 'pick', target: OPENS }, ask('1', '공 없이'), { type: 'fail', requestId: '1', text: '답을 받지 못했어요. 다시 보내 주세요.', retry: true });
  assert.equal(s.pending, null);
  assert.equal(s.problem?.retry, '공 없이');
  assert.deepEqual(s.lines, [], '답이 없던 말은 다음 질문에 붙이지 않는다');
  assert.ok(titles(s).length > 0);
  assert.equal(run(ask('1', '가'), { type: 'fail', requestId: '9', text: 'x', retry: true }).pending?.requestId, '1');
});
test('보내는 앞말 — 이 레슨의 최근 여섯 줄, 다시 선택하면 비운다', () => {
  let s = EMPTY_LESSON;
  for (let i = 0; i < 5; i += 1) s = [ask(String(i), `질문 ${i}`), reply(String(i), matched())].reduce(lessonReduce, s);
  assert.equal(lessonHistory(s).length, 6);
  assert.equal(lessonHistory(s).at(-2)?.text, '질문 4');
  assert.deepEqual(lessonHistory(lessonReduce(s, { type: 'clear' })), []);
});

/* ─────────────── 투구 홈의 훈련 ─────────────── */

const eligibleNoGear = (id: string) => eligibleDrill(id, { ...EMPTY_CONDITIONS, tools: [] }, LIB) !== null;
const TODAY = '2026-12-23';
const level = (over = {}) => ({ today: TODAY, program: { level: 'beginner', index: 4, total: 12, week: 2, finishedToday: false, ...over } });
const plan = (over: object | null = {}, runs: object[] = []) => ({
  today: TODAY,
  active: over ? { programId: 'in-season-reliever', name: '불펜 투수 당일 루틴', mode: 'daily', blocked: null, note: null, open: null, doneToday: null, today: null, ...over } : null,
  runs,
});
const src = (data: unknown, failed = false, fresh = data != null && !failed) => ({ data, failed, fresh }) as never;
const hero = (a: unknown, b: unknown, last: string | null = null) => homeTraining({ locked: false, today: TODAY, level: a as never, plan: b as never, last });

test('수준별 레슨과 목적별 프로그램 — 하나만 진행 중이면 그 카드, 이어하기는 그 훈련의 화면', () => {
  const a = hero(src(level()), src(plan(null)));
  assert.ok(a.state === 'active' && a.cards.length === 1);
  assert.equal(a.cards[0].title, '초급 투구 레슨');
  assert.equal(a.cards[0].line, '5회차 · 12회 과정');
  assert.equal(a.cards[0].href, '/training-mechanics');
  const b = hero(src({ today: TODAY, program: null }), src(plan()));
  assert.ok(b.state === 'active' && b.cards[0].title === '불펜 투수 당일 루틴');
  assert.equal(b.cards[0].href, '/training-mechanics/programs?id=in-season-reliever&view=plan');
});
test('둘 다 진행 중 — 마지막에 연 것이 앞, 모르면 두 줄로 고르게 한다', () => {
  const both = (last: string | null) => hero(src(level()), src(plan()), last);
  const none = both(null);
  assert.ok(none.state === 'active' && none.cards.length === 2 && none.lead === null);
  const known = both('plan:in-season-reliever');
  assert.ok(known.state === 'active' && known.lead === 'plan:in-season-reliever' && known.cards[0].key === known.lead);
  const gone = both('plan:youth-preseason');
  assert.ok(gone.state === 'active' && gone.lead === null);
});
test('못 받은 것을 시작 전으로 보이지 않는다', () => {
  assert.equal(hero(src(null, true), src(plan(null))).state, 'failed');
  assert.equal(hero(src({ today: TODAY, program: null }), src(null, true)).state, 'failed');
  assert.equal(hero(src(null), src(plan(null))).state, 'loading');
  const part = hero(src(level()), src(null, true));
  assert.ok(part.state === 'active' && part.partial);
  assert.equal(homeTraining({ locked: true, today: TODAY, level: src(null), plan: src(null), last: null }).state, 'locked');
});
test('받아 둔 빈 값 · 새로 받기 실패를 시작 전이라고 하지 않는다(경로 검수 R1)', () => {
  const empty = { today: TODAY, program: null };
  assert.equal(hero(src(empty, true), src(plan(null))).state, 'failed', '새로 받지 못했다');
  assert.equal(hero(src(empty), src(plan(null), true)).state, 'failed');
  assert.equal(hero(src(empty, false, false), src(plan(null))).state, 'loading', '받아 둔 값만 있다');
  assert.equal(hero(src(empty), src(plan(null))).state, 'none');
  /* 진행 중인 것은 새로 못 받아도 그대로 이어 하게 하고, 새로 못 받았다고 알린다 */
  const kept = hero(src(level(), true), src(plan(null)));
  assert.ok(kept.state === 'active' && kept.cards.length === 1 && kept.partial);
});
test('열두 번을 마쳤어도 3D 리포트 처방이 남아 있으면 진행 중이다(경로 검수 R1)', () => {
  const rx = (over: object) => level({ index: 12, week: null, focus: { finished: false, done: 3, total: 9, skill: null, ...over } });
  const a = hero(src(rx({})), src(plan(null)));
  assert.ok(a.state === 'active' && a.cards.length === 1);
  assert.deepEqual([a.cards[0].title, a.cards[0].line, a.cards[0].href], ['3D 리포트 처방', '4회차 · 9회 과정', '/training-mechanics']);
  const skill = hero(src(rx({ skill: {} })), src(plan(null)));
  assert.ok(skill.state === 'active' && skill.cards[0].line === '진행 중', '단계별 처방은 횟수로 말하지 않는다');
  assert.deepEqual(hero(src(rx({ finished: true })), src(plan(null))), { state: 'none', finished: '초급 투구 레슨' });
});
test('마지막에 연 훈련 — 투구 레슨을 연 적이 있으면 그것이 앞', () => {
  const a = hero(src(level()), src(plan()), 'mechanics');
  assert.ok(a.state === 'active' && a.lead === 'mechanics' && a.cards[0].title === '초급 투구 레슨');
});
test('투구에서 연 비교 고르기 — 투구 영상만, 전체 갤러리에서 연 것은 그대로', () => {
  const items = [{ path: 'a', sport: 'pitch' }, { path: 'b', sport: 'hit' }] as never[];
  assert.deepEqual(pickableVideos(items, true).map((v: { path: string }) => v.path), ['a']);
  assert.equal(pickableVideos(items, false), items);
});
test('없음 · 다 마침을 가른다', () => {
  const none = hero(src({ today: TODAY, program: null }), src(plan(null)));
  assert.deepEqual(none, { state: 'none', finished: null });
  assert.deepEqual(hero(src(level({ index: 12, week: null })), src(plan(null))), { state: 'none', finished: '초급 투구 레슨' });
  assert.deepEqual(hero(src({ today: TODAY, program: null }), src(plan(null, [{ name: '첫 등판 준비', reason: 'finished', endedOn: '2026-12-20' }]))), { state: 'none', finished: '첫 등판 준비' });
  assert.deepEqual(hero(src({ today: TODAY, program: null }), src(plan(null, [{ name: '첫 등판 준비', reason: 'replaced', endedOn: '2026-12-20' }]))), { state: 'none', finished: null });
});
test('어제 받아 둔 값으로 오늘 할 일을 말하지 않는다', () => {
  const old = hero(src({ today: TODAY, program: null }), src({ ...plan({ mode: 'phases', today: { title: '캐치볼' } }), today: '2026-12-22' }));
  assert.ok(old.state === 'active' && old.cards[0].line === '진행 중');
  const now = hero(src({ today: TODAY, program: null }), src(plan({ mode: 'phases', today: { title: '캐치볼' } })));
  assert.ok(now.state === 'active' && now.cards[0].line === '오늘 · 캐치볼');
});

/* ─────────────── 드릴 줄 ─────────────── */

test('드릴 줄 — 핵심 목적과 꼭 필요한 것, 맨몸은 맨몸이라고', () => {
  const of = (title: string) => drillLine(pickable.find((d) => d.title === title)!.id, []);
  assert.equal(of('힙 스위블'), '세퍼레이션 · 맨몸', '승인된 분류 표의 목적 이름 그대로');
  assert.ok(of('스플릿 스탠스 스로우').includes('야구공'));
  assert.equal(drillLine('없는-번호', ['드리프트']), '드리프트');
  assert.ok(!drillLine(pickable[0].id, []).includes('undefined'));
});
test('추천 드릴 줄 — 이번에 고른 준비물 묶음과 필요한 공간만', () => {
  const picks = matchLesson(OPENS, EMPTY_CONDITIONS, LIB).picks;
  const by = (title: string) => pickLine(picks.find((p) => p.title === title)!);
  assert.equal(by('힙 스위블'), '맨몸');
  assert.ok(by('스플릿 스탠스 스로우').startsWith('야구공 · '), by('스플릿 스탠스 스로우'));
});
test('장비 없이 — 분류 표의 준비물로 가른다(필요한 공간은 장비가 아니다)', () => {
  for (const d of pickable) assert.equal(needsNoGear(d.id, []), eligibleNoGear(d.id), d.title);
  assert.equal(needsNoGear('없는-번호', []), true);
  assert.equal(needsNoGear('없는-번호', ['밴드']), false);
});

/* ─────────────── 내 영상 ─────────────── */

const clip = (path: string, over = {}) => ({ path, storage: 'server', sport: 'pitch', date: '2026-12-21', dateSource: 'camera', origin: 'camera', note: null, revisit: false, saved: true, createdAt: null, durationSec: 8, logs: [], clip: null, ...over }) as never;
test('내 영상 — 투구만, 같은 경로는 한 번, 최신 날짜부터, 날짜 모름은 맨 끝', () => {
  const list = pitchClips([clip('u/a.mov', { date: null }), clip('u/b.mov', { date: '2026-12-18' }), clip('u/c.mov'), clip('u/hit.mov', { sport: 'hit' })], [clip('u/c.mov'), clip('u/new.mov', { date: '2026-12-22' })]);
  assert.deepEqual(list.map((v) => v.path), ['u/new.mov', 'u/c.mov', 'u/b.mov', 'u/a.mov']);
});
test('날짜 옆 이름 — 그날 투구 기록의 종류(하나일 때만)', () => {
  const log = (type: string, kind = 'pitch') => ({ id: type, kind, date: '2026-12-21', type, count: 30, memo: null, cuesGood: [], cuesBad: [] });
  assert.equal(dayKind([clip('a', { logs: [log('불펜')] }), clip('b')]), '불펜');
  assert.equal(dayKind([clip('a', { logs: [log('불펜')] }), clip('b', { logs: [log('경기')] })]), null);
  assert.equal(dayKind([clip('a')]), null);
});

/* ─────────────── 레슨 질문 보내기 ─────────────── */

const testA = async (name: string, run: () => Promise<void>) => {
  try {
    await run();
    passed += 1;
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
};
type Sent = { args: { requestId: string; text: string; state: unknown; history: unknown[] }; done: (r: LessonReplyWire) => void; fail: (e: unknown) => void };
function roomWith() {
  const sent: Sent[] = [];
  const env = { epoch: 1, blocked: 0, closed: [] as string[], late: [] as (() => void)[] };
  let n = 0;
  const room = createLessonRoom({
    ask: (args) => new Promise((done, fail) => sent.push({ args: args as Sent['args'], done, fail })),
    epoch: () => env.epoch,
    newId: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    later: (run) => {
      env.late.push(run);
      return () => undefined;
    },
    onBlocked: () => (env.blocked += 1),
    onClosed: (to) => env.closed.push(to),
  });
  return { room, sent, env };
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const wire = (s: Sent, answer: LessonAnswer): LessonReplyWire => ({ ok: true, requestId: s.args.requestId, answer, left: 3 });

await testA('질문 — 열거나 고르기만 해서는 보내지 않고, 보낼 때 고민 · 조건 · 앞말만 싣는다', async () => {
  const { room, sent } = roomWith();
  room.dispatch({ type: 'mode', mode: 'element' });
  room.dispatch({ type: 'pick', target: OPENS });
  room.dispatch({ type: 'toggle', key: 'noBall' });
  room.send('   ');
  assert.equal(sent.length, 0);
  room.send(' 더 쉬운 걸로 ');
  room.send('한 번 더');
  assert.equal(sent.length, 1, '받는 중에는 하나만');
  assert.deepEqual(Object.keys(sent[0].args).sort(), ['history', 'requestId', 'state', 'text']);
  assert.deepEqual(sent[0].args.state, { target: OPENS, conditions: { ...EMPTY_CONDITIONS, noBall: true } });
  assert.deepEqual(sent[0].args.history, [], '지금 보낸 말은 앞말에 겹쳐 싣지 않는다');
  sent[0].done(wire(sent[0], matched()));
  await settle();
  assert.equal(room.now().pending, null);
  room.send('이어서');
  assert.equal(sent[1].args.history.length, room.now().lines.length - 1);
  assert.notEqual(sent[1].args.requestId, sent[0].args.requestId);
});
await testA('질문 — 다른 계정이 됐으면 앞사람의 답도 실패도 버린다', async () => {
  const { room, sent, env } = roomWith();
  room.send('몸이 일찍 열려요');
  env.epoch = 2;
  sent[0].done(wire(sent[0], matched()));
  await settle();
  assert.equal(room.now().target, null);
  room.reset();
  assert.deepEqual(room.now(), EMPTY_LESSON);
  room.send('팔이 늦어요');
  env.epoch = 3;
  room.reset();
  sent[1].fail(new Error('x'));
  await settle();
  assert.deepEqual(room.now(), EMPTY_LESSON);
});
await testA('질문 — 막힘은 까닭과 풀 곳을 보이고 이용 상태를 새로 읽는다. 동의를 거둔 뒤의 답은 쓰지 않는다', async () => {
  const { room, sent, env } = roomWith();
  room.dispatch({ type: 'pick', target: OPENS });
  room.send('공 없이');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, blocked: 'AI 대화에 동의하면 질문할 수 있어요.', why: 'consent', to: '/coach-settings' });
  await settle();
  assert.deepEqual(room.now().problem, { text: 'AI 대화에 동의하면 질문할 수 있어요.', retry: null, to: '/coach-settings' });
  assert.equal(env.blocked, 1);
  assert.deepEqual(room.now().target, OPENS);
  assert.deepEqual(room.now().conditions, EMPTY_CONDITIONS);
  room.send('다시');
  room.dispatch({ type: 'cancel' });
  sent[1].done(wire(sent[1], matched({ ...EMPTY_CONDITIONS, noBall: true })));
  await settle();
  assert.deepEqual(room.now().conditions, EMPTY_CONDITIONS, '화면이 거둔 질문의 답');
});
await testA('질문 — 신호 끊김 · 서버 지연은 같은 글로 다시 보낼 수 있고, 뒤늦은 답은 버린다', async () => {
  const { room, sent, env } = roomWith();
  room.send('몸이 일찍 열려요');
  sent[0].fail(Object.assign(new Error('신호가 약해 서버에 닿지 못했어요.'), { code: 'offline' }));
  await settle();
  assert.deepEqual(room.now().problem, { text: '신호가 약해 서버에 닿지 못했어요.', retry: '몸이 일찍 열려요', to: null });
  room.retry();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].args.text, '몸이 일찍 열려요');
  env.late.at(-1)!();
  assert.equal(room.now().pending, null);
  assert.equal(room.now().problem?.retry, '몸이 일찍 열려요');
  sent[1].done(wire(sent[1], matched()));
  await settle();
  assert.equal(room.now().target, null);
});
await testA('질문 — 요청 번호가 다른 답은 받지 않고, 로그인이 풀렸으면 로그인으로', async () => {
  const { room, sent, env } = roomWith();
  room.send('몸이 일찍 열려요');
  sent[0].done({ ok: true, requestId: 'other', answer: matched(), left: 1 });
  await settle();
  assert.equal(room.now().target, null);
  assert.equal(room.now().pending, null);
  room.send('몸이 일찍 열려요');
  sent[1].done({ ok: false, to: '/login' });
  await settle();
  assert.deepEqual(env.closed, ['/login']);
  assert.equal(room.now().pending, null);
});

console.log(`투구 네 화면 — ${passed}개 통과`);
