import assert from 'node:assert/strict';
import { earlySpeed } from '../lib/velocity-engine/field-speed.ts';
import { sanitizeFieldSpeed } from '../lib/velocity-engine/field-result.ts';

// Synthetic discs moving away from a 1080-wide 60 fps camera. No user data.
const frames = Array.from({ length: 26 }, (_, seek) => ({ t: seek / 60, seek }));
const focal = 2762;
const discs = frames.map(({ t }) => {
  const z = 4 + Math.log1p(0.006 * 30 * t) / 0.006;
  return {
    t,
    x: (540 + 220 / z) / 1080,
    y: (960 - 300 / z) / 1920,
    d: (focal * 0.07315) / z / 1080,
    score: 0.91,
  };
});
const reader: Parameters<typeof earlySpeed>[0] = {
  async crops(wants) {
    const images = new Map<number, Float32Array[]>();
    for (const {
      seek,
      crops: [{ cx, cy, half }],
    } of wants) {
      const p = discs[seek],
        side = 2 * half + 1;
      const image = new Float32Array(side * side);
      for (let i = 0; i < image.length; i++) {
        const x = Math.round(cx) - half + (i % side) - p.x * 1080;
        const y = Math.round(cy) - half + Math.floor(i / side) - p.y * 1920;
        image[i] =
          55 + 185 * Math.max(0, Math.min(1, 0.5 + (p.d * 540 - Math.hypot(x, y)) / 2));
      }
      images.set(seek, [image]);
    }
    return images;
  },
};
async function check() {
  const run = () => earlySpeed(reader, frames, discs, (focal * 2) / 3, 0);
  const result = await run();
  assert.ok(result && Math.abs(result.kmh - 108) < 6, JSON.stringify(result));
  const wide: typeof reader = {
    crops: (requests) =>
      reader.crops(
        requests.map(({ seek, crops }) => ({
          seek,
          crops: crops.map(({ cx, cy, half }) => ({
            cx: cx - 540,
            cy: cy - 960,
            half,
          })),
        }))
      ),
  };
  const wideHits = discs.map((p) => ({
    ...p,
    x: p.x / 2 + 0.25,
    y: p.y / 2 + 0.25,
    d: p.d / 2,
  }));
  assert.deepEqual(
    await earlySpeed(wide, frames, wideHits, (focal * 2) / 3, 0, 2160),
    result
  );
  const research = { version: '3.0.0-research.23', kmh: 113.8, frames: 117, spanMs: 1933 };
  assert.deepEqual(sanitizeFieldSpeed({ ...research, extra: 'discard' }), research);
  for (const invalid of [{ frames: 121 }, { frames: 1 }, { spanMs: 5000 }, { kmh: NaN }, { kmh: 181 }])
    assert.equal(sanitizeFieldSpeed({ ...research, ...invalid }), null);
  assert.deepEqual(sanitizeFieldSpeed({ ...result, extra: 'discard' }), result);
  for (const bad of [
    { kmh: NaN },
    { frames: 9.5 },
    { version: 'other' },
    { spread: 8 },
    { spanMs: 10 },
  ])
    assert.equal(sanitizeFieldSpeed({ ...result, ...bad }), null);
  assert.equal(await earlySpeed(reader, frames, [], (focal * 2) / 3, 0), null);
  assert.equal(await earlySpeed(reader, frames, discs, 0, 0), null);
  assert.equal(
    await earlySpeed(reader, frames.slice().reverse(), discs, (focal * 2) / 3, 0),
    null
  );
  assert.equal(
    await earlySpeed(
      {
        async crops() {
          return new Map();
        },
      },
      frames,
      discs,
      (focal * 2) / 3,
      0
    ),
    null
  );
  for (const disc of discs) Object.assign(disc, { ...discs[0], t: disc.t });
  assert.equal(await run(), null);
  console.log('Field speed tests passed', result);
}
void check();
