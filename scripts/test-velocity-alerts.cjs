const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');

function load(name, deps = {}) {
  const file = path.resolve(__dirname, '..', name);
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const result = {};
  new Function('exports', 'require', js)(result, id => {
    assert.ok(id in deps, id);
    return deps[id];
  });
  return result;
}

const { ShapeCheck } = load('lib/velocity-engine/ball-shape.ts');
const alertPolicy = load('native/src/velocity/pitch-alert.ts');
const hits = [0, 1, 2, 3].map(i => ({
  x: (400 + i * 40) / 1080, y: 0.5, t: i / 30, d: (80 - i * 10) / 1080, score: 0.9,
}));

// Feed Y planes including row padding and a nonzero offset in every orientation.
for (const rot of [0, 90, 180, 270]) {
  const stride = rot % 180 ? 1936 : 1104;
  const offset = 7;
  const addr = (x, y) => offset + ({
    0: y * stride + x, 90: (1079 - x) * stride + y,
    180: (1919 - y) * stride + 1079 - x, 270: x * stride + 1919 - y,
  })[rot];
  for (const shape of ['circle', 'square', 'one-square', 'dim', 'still']) {
    const points = shape === 'still' ? hits.map(p => ({ ...p, x: hits[0].x })) : hits;
    const check = new ShapeCheck(points, 0);
    const frame = new Uint8Array(stride * (rot % 180 ? 1080 : 1920) + offset);
    for (const p of points) {
      frame.fill(50);
      const r = Math.round(p.d * 540);
      for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) {
        if ((shape === 'circle' || (shape === 'one-square' && p.t > 0)) && x*x + y*y >= r*r) continue;
        frame[addr(Math.round(p.x * 1080) + x, 960 + y)] = shape === 'dim' ? 70 : 220;
      }
      check.observe(p.t, frame, offset, stride, rot);
    }
    assert.equal(check.rejected, shape === 'square', shape + ' at ' + rot);
  }
}
assert.equal(alertPolicy.hasFlightEvidence(hits, 0, 10), true);
assert.equal(alertPolicy.hasFlightEvidence(hits, 0, 1), false);
assert.equal(alertPolicy.hasFlightEvidence([], 0, 10), false);

const { AppCapture } = load('native/src/velocity/capture.ts', {
  '@/lib/velocity-engine/sweep': {}, '@/lib/velocity-session': { MISS_REASONS: { short: {} } },
  './box-flight': load('native/src/velocity/box-flight.ts'),
  './engine': { EngineError: Error }, './pitch-alert': alertPolicy,
  './clip-health': { frameLossOf: () => 0, FRAME_LOSS_WARN: 0.2 },
  '../../modules/dual-camera': { DualCamera: {
    clip: async () => ({ main: { path: 'test', fps: 60, durationSec: 2, eventSec: 0.4, bytes: 1000, fovDeg: 42 } }),
    discard: async () => {},
  } },
});
async function run(fieldTrial, kind, result) {
  const statuses = [], results = [], notices = [], attempts = [];
  const engine = {
    yieldToMeasure() {}, info: () => null,
    measure: async (_clip, _opts, onBall) => { onBall(); return { result, ms: 30, readMs: 2 }; },
  };
  const capture = new AppCapture(() => engine, () => ({ fieldTrial }), {
    onStatus: (_, visible) => statuses.push(visible),
    onResult: r => { results.push(r); return { kept: r.measure.ok }; },
    onNotice: msg => notices.push(msg), onAttempt: a => attempts.push(a), onTiming() {},
  });
  capture.armed = true;
  capture.onThrow({ kind, atSec: 2, strength: 1, thermal: 0 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(attempts.length, 1);
  assert.equal(statuses.some(n => n > 0), !fieldTrial);
  return { results, notices, log: attempts[0] };
}
async function main() {
  const reject = { measure: { ok: false, code: 'LOW_CONFIDENCE' }, track: [] };
  const ok = { measure: { ok: true, kmh: 121.2, confidence: 'high' }, track: Array(10).fill({}) };
  for (const kind of ['net', 'ball', 'motion', 'seed']) {
    const falseAlarm = await run(true, kind, { ...reject, nonBall: true });
    assert.deepEqual(falseAlarm.results, []);
    assert.deepEqual(falseAlarm.notices, []);
    assert.equal(falseAlarm.log.why, 'rectangular-object');
    assert.equal(falseAlarm.log.ok, false);
    assert.equal(falseAlarm.log.rawKmh, null);
    assert.deepEqual((await run(true, kind, reject)).notices, []);
    assert.equal((await run(true, kind, ok)).results[0], ok);
    const research = { ...reject, fieldSpeed: { kmh: 123.9 } };
    assert.equal((await run(true, kind, research)).results[0], research);
  }
  assert.equal((await run(false, 'net', ok)).results[0], ok);
  console.log('PASS shape checks, four rotations, real capture queue, base and research outputs, legacy flow');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
