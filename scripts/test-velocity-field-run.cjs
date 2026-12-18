const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const file = path.resolve(__dirname, '../native/src/velocity/field-run.ts');
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
let stored = null;
const api = {};
const store = {
  tryLoadJson: async () => ({ ok: true, value: stored }),
  trySaveJson: async (_, rows) => { stored = rows; return true; },
};
new Function('exports', 'require', js)(api, (name) => {
  assert.equal(name, '~/lib/store');
  return store;
});

async function main() {
  for (const role of [true, false]) for (const mode of ['speed', 'abs']) {
    for (const step of ['loading', 'mode', 'prep', 'measure']) for (const supported of [true, false]) {
      const wide = api.wideCameraAvailable(role, mode, step, supported);
      const expected = role && mode === 'speed' && ['prep', 'measure'].includes(step) && supported;
      assert.equal(wide, expected);
      const opts = await api.openSpeedCamera(async (o) => o, wide, () => true);
      assert.equal(opts.zoom, expected ? 1 : 2);
      assert.equal(opts.short, expected ? 2160 : undefined);
      assert.equal(opts.wide28 === true, expected);
      assert.equal(opts.armed, false);
      assert.equal(opts.fps, 60);
    }
  }
  for (const code of ['unsupported-format', 'unsupported-fps', 'denied', 'busy']) {
    const zooms = [];
    const start = async (o) => { zooms.push(o.zoom); if (o.wide28) throw { code }; return o; };
    if (code.startsWith('unsupported')) {
      await api.openSpeedCamera(start, true, () => true);
      assert.deepEqual(zooms, [1, 2]);
    } else {
      await assert.rejects(api.openSpeedCamera(start, true, () => true), { code });
      assert.deepEqual(zooms, [1]);
    }
    zooms.length = 0;
    await assert.rejects(api.openSpeedCamera(start, true, () => false), { code });
    assert.deepEqual(zooms, [1]);
  }
  const events = Array.from({ length: 201 }, (_, id) => ({ id, code: 'QUEUE_FULL', rawKmh: null }));
  events[200] = { id: 200, rawKmh: null, ok: false, opts: { luma30: ['private'] },
    fieldSpeed: { kmh: 123.9, version: '3.0.0-research.23' } };
  await Promise.all(events.map(a => api.rememberAttempt(1, a, { mainWidth: 2160 }, null, 14)));
  const saved = await api.readAttempts();
  assert.equal(saved.length, 200);
  assert.equal(saved[0].id, 1);
  assert.equal(saved[0].code, 'QUEUE_FULL');
  assert.equal(saved[199].trialKmh, 123.9);
  assert.equal(saved[199].recorded, false);
  assert.equal(saved[199].baseKmh, null);
  assert.equal(JSON.stringify(saved).includes('private'), false);
  store.tryLoadJson = async () => ({ ok: false });
  assert.equal(await api.rememberAttempt(2, events[0], null, null, 14), false);
  assert.equal(stored.length, 200);
  console.log('PASS camera selection, fallback, cancellation, local-only diagnostics and storage failure');
}
main().catch((err) => { console.error(err); process.exitCode = 1; });
