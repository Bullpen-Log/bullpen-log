/** node scripts/native-tab-pager-selftest.mjs */
import assert from 'node:assert/strict';
import { pagerOffsets, pagerSlide, shouldSlide } from '../native/src/shell/tab-pager-motion.ts';

const samples = (slide, q) => slide.align ? [
  lerp({start:slide.start, end:slide.align},q),
  lerp({start:slide.align, end:slide.end},q),
] : [lerp(slide,q)];
const lerp = ({start, end}, p) => start.map((v, i) => v + p * (end[i] - v));
const visible = row => row.flatMap((v, i) => Math.abs(v) < 1 ? [i] : []);
const coversScreen = row => {
  const frames = row.filter(v => Math.abs(v) < 1).sort((a,b) => a-b);
  assert.ok(Math.abs(frames.reduce((total, x) => total + 1 - Math.abs(x), 0) - 1) < 1e-6, 'no overlapping pages');
  assert.ok(frames[0] <= 0 && frames.at(-1) >= 0, 'both edges covered');
  frames.slice(1).forEach((v, i) => assert.ok(v - frames[i] <= 1.000001, 'no gap between adjacent surfaces'));
};
let cases = 0;
for (let from = 0; from < 4; from++) for (let to = 0; to < 4; to++) {
  if (from === to) continue;
  const before = { index: from, visible: true, width: 393 };
  const after = { ...before, index: to };
  assert.ok(shouldSlide(before, after, false));
  assert.ok(!shouldSlide(before, after, true));
  assert.ok(!shouldSlide(before, { ...after, width: 320 }, false));
  assert.ok(!shouldSlide(before, { ...after, visible: false }, false));
  assert.ok(!shouldSlide(before, before, false));
  const slide = pagerSlide(pagerOffsets(7, from), from, to);
  assert.equal(slide.start[to], Math.sign(to - from));
  assert.deepEqual(visible(slide.start), [from]);
  assert.deepEqual(visible(slide.end), [to]);
  for (const p of [0.01,0.2,0.5,0.75,0.99]) {
    const row = lerp(slide,p);
    assert.deepEqual(visible(row), [from,to].sort());
    coversScreen(row);
    for (const next of [0,1,2,3].filter(n => n !== to)) {
      const redirected = pagerSlide(row, to, next);
      for (const i of [from,to]) assert.equal(redirected.start[i], row[i], 'preserve the presented position when interrupted');
      assert.deepEqual(visible(redirected.end), [next]);
      for (const q of [0,.2,.5,.9,1]) {
        for (const nextRow of samples(redirected,q)) {
          if (next !== from) {
            const minority = p < .5 ? to : from;
            assert.ok(Math.abs(nextRow[minority]) + 1e-6 >= Math.abs(row[minority]),
              'a small outgoing remnant must never take over the viewport');
            assert.equal(Math.abs(redirected.start[next]), 1, 'new target starts exactly one viewport away');
          }
          coversScreen(nextRow);
          assert.ok(visible(nextRow).every(i => [from,to,next].includes(i)));
          cases++;
        }
      }
    }
  }
}
for (const [a,b,c] of [[0,3,2],[3,0,1]]) {
  const r = lerp(pagerSlide(pagerOffsets(7,a),a,b),.95);
  const redirected = pagerSlide(r,b,c);
  for (const x of samples(redirected,.95/1.95)) {
    assert.ok(Math.abs(x[a]) >= .95,'almost-dismissed page stays dismissed');
    coversScreen(x);
  }
}
assert.ok(!shouldSlide({index:0,visible:true,width:393},{index:5,visible:true,width:393},false));
// Fractional offsets from interrupted timing can miss the exact viewport boundary by 1 ulp.
const redirect = pagerSlide([-.6500485919649007, 1, 1, .3499514080350993, 1, 1, 1], 3, 2);
assert.equal(pagerSlide(redirect.end, 2, 3).start[3], 1, 'subsequent taps still travel exactly one screen');
console.log('Pager transition frames passed:', cases);
