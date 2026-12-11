/**
 * 기록 캘린더 검색 유리(RECORDS search toolbar) — 닫힌 묶음에서 한 장의 유리가 왼쪽으로 늘어난 뒤에야 틈이 벌어지는지(순수 계산 시험, 화면 없음).
 * 실행: `node --import ./scripts/native-test-register.mjs scripts/native-records-search-glass-selftest.mts`
 * 1. 쉬는 모양 = 닫힌 묶음 모양 그대로 · 2. 왼쪽 끝이 다 간 뒤에만 틈 · 3. 높이 · 가운데 줄 고정 · 4. 닫기는 같은 길을 거꾸로
 * 5. 초점은 지금 열린 검색에만(늦은 콜백이 닫힌 뒤 자판을 다시 열지 않게)
 * 유리 그림 · 손가락 · VoiceOver 는 이 시험이 보지 못한다(시뮬레이터 녹화로 본다).
 */
import assert from 'node:assert/strict';

const g = await import('~/records/search-glass');

let n = 0;
const ok = (cond: unknown, m: string) => { assert.ok(cond, m); n++; };
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); n++; };
const near = (a: number, b: number, m: string) => { assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`); n++; };

/* 390pt 화면: 도구 줄 안쪽 20 · 묶음 x 278 폭 92 · 보이는 높이 44.2 · 가운데 26.5 */
const geo = { start: 20, pairX: 278, pairW: 92, centerY: 26.5, height: 44.2, gap: 8 };
const steps = Array.from({ length: 201 }, (_, i) => i / 200);

/* 1. 쉴 때 — 묶음 모양 그대로, 왼쪽 조각은 묶음의 왼쪽 원 안에 숨어 있다 */
{
  const f = g.searchGlassFrame(0, geo, 'liquid');
  eq([f.right.x, f.right.width], [278, 92], 'rest: right shape is the closed pair');
  near(f.left.x, 278, 'rest: left shape starts at the pair');
  near(f.left.width, 44.2, 'rest: left shape is the pair\'s own left cap (diameter = height)');
  near(g.unionSpan(f).from, 278, 'rest: silhouette starts at the pair');
  near(g.unionSpan(f).to, 370, 'rest: silhouette ends at the pair');
  eq([f.leadingOpacity, f.contentOpacity, f.gap], [1, 0, 0], 'rest: month visible, field hidden, no gap');
}

/* 2. 왼쪽 끝이 다 간 뒤에만 틈 */
{
  let lastLeft = Infinity;
  let reachedAt = -1;
  for (const p of steps) {
    const f = g.searchGlassFrame(p, geo, 'liquid');
    ok(f.left.x <= lastLeft + 1e-9, `left edge only moves left while opening (p=${p})`);
    lastLeft = f.left.x;
    if (reachedAt < 0 && Math.abs(f.left.x - geo.start) < 1e-9) reachedAt = p;
    if (f.gap > 0) ok(Math.abs(f.left.x - geo.start) < 1e-9, `a gap appears only after full width (p=${p})`);
    if (f.left.x > geo.start + 1e-9) ok(g.connected(f), `one connected surface before full width (p=${p})`);
    eq([f.right.x, f.right.width], [278, 92], `right shape and outer right edge never move (p=${p})`);
  }
  near(reachedAt, g.SPLIT_AT, 'left edge arrives exactly when the split begins');
  const end = g.searchGlassFrame(1, geo, 'liquid');
  near(end.left.x, 20, 'open: field starts at the inset');
  near(end.left.x + end.left.width, 270, 'open: field ends before the gap');
  near(end.gap, 8, 'open: gap 8 at the magnifier side');
  eq(g.fieldRect(geo), { x: 20, width: 250 }, 'field rect matches the final left shape');
  eq([end.leadingOpacity, end.contentOpacity], [0, 1], 'open: month gone, field contents shown');
}

/* 3. 높이 · 가운데 줄 고정 */
{
  const ys = new Set(steps.map((p) => g.searchGlassFrame(p, geo, 'liquid')).map((f) => `${f.top}|${f.height}`));
  eq([...ys], [`${26.5 - 22.1}|44.2`], 'top and height constant for every frame (no wobble or overshoot)');
}

/* 4. 같은 p 는 같은 모양 — 닫기는 거꾸로 같은 길(중간에 되돌려도 그 장면에서 이어짐) */
{
  for (const p of [0.13, 0.5, SPLIT_SAFE(), 0.9]) {
    eq(g.searchGlassFrame(p, geo, 'liquid'), g.searchGlassFrame(p, geo, 'liquid'), `frame is a pure function of progress (p=${p})`);
  }
  const closing = [1, 0.95, 0.85, 0.75].map((p) => g.searchGlassFrame(p, geo, 'liquid'));
  ok(closing[0].gap > closing[1].gap && closing[1].gap >= closing[2].gap, 'closing: the gap closes first');
  eq(closing.map((f) => f.left.x), [20, 20, 20, 20], 'closing: outer left edge holds until the gap is closed');
  ok(g.searchGlassFrame(0.3, geo, 'liquid').left.x > 20, 'closing then retracts the connected surface');
  eq(g.durationFor(0, 1), g.OPEN_MS, 'full open takes OPEN_MS');
  ok(g.OPEN_MS >= 350 && g.OPEN_MS <= 400, 'opening within 350–400 ms');
  eq(g.durationFor(0.6, 0), Math.round(g.CLOSE_MS * 0.6), 'reversing mid-way takes only the remaining distance');
  eq(g.durationFor(0.6, 0, true), 0, 'reduce motion: settled layout at once');
}

/* 4b. 유리가 없는 화면(대비 · 투명도 줄이기) — 겹친 테두리 없이 한 장 → 두 장으로 갈아 끼움 */
{
  for (const p of steps) {
    const f = g.searchGlassFrame(p, geo, 'flat');
    near(f.singleOpacity + f.splitOpacity, 1, `flat: exactly one layer set visible in total (p=${p})`);
    if (p <= g.SPLIT_AT) eq([f.singleOpacity, f.single.x + f.single.width], [1, 370], `flat: one surface until full width (p=${p})`);
  }
}

/* 5. 초점 — 그 열기의 차례가 그대로이고 아직 열려 있고 보이는 캘린더일 때만 */
{
  const now = { gen: 4, open: true, active: true, searchable: true };
  eq(g.mayFocus(4, now), true, 'focus the field once it is ready');
  eq(g.mayFocus(3, now), false, 'stale callback from an earlier open/close does not focus');
  eq(g.mayFocus(4, { ...now, open: false }), false, 'closed: no focus');
  eq(g.mayFocus(4, { ...now, active: false }), false, 'tab hidden: no focus');
  eq(g.mayFocus(4, { ...now, searchable: false }), false, 'left Calendar (Stats): no focus');
}

/* 6. 돋보기 ↔ X — 늘 둘 중 하나는 다 보인다(합 1, 빈 장면 없음) · 여는 처음에 X */
{
  for (const p of steps) {
    const x = g.closeIconOpacity(p);
    ok(x >= 0 && x <= 1, `icon opacity in range (p=${p})`);
  }
  eq([g.closeIconOpacity(0), g.closeIconOpacity(0.2), g.closeIconOpacity(1)], [0, 1, 1], 'magnifier at rest, close icon from early in opening');
  eq(g.searchGlassFrame(0.625, geo, 'liquid').leadingOpacity, 0, 'month label is gone before the glass reaches full width');
}

function SPLIT_SAFE() { return g.SPLIT_AT; }

console.log(`native-records-search-glass: ${n}개 통과`);
