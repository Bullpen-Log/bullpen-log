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

const policy = load('native/src/velocity/box-flight.ts');
const turn = () => new Promise(resolve => setImmediate(resolve));
const fail = { measure: { ok: false, code: 'NOT_ENOUGH_FRAMES' }, track: [] };
const trial = kmh => ({ ...fail, fieldSpeed: { kmh, version:'3.0.0-research.23', frames:39, spanMs:633 } });
function flight(atSec) {
  const peaks = Array.from({ length: 16 }, (_, i) => [atSec+i/60, 0.42+i/100, 0.5, 0.055-i/500, 0.8]);
  return { kind:'box', atSec, peaks, thermal:0, strength:0.8 };
}

async function check() {
  const timers = new Map(), files = new Set(), published = [], spoken = [], analyzed = [];
  const savedTimer = global.setTimeout, savedClear = global.clearTimeout;
  let n = 0, response = fail, backup = trial(84), admin = true;
  const { AppCapture } = load('native/src/velocity/capture.ts', {
    '@/lib/velocity-engine/sweep': {}, '@/lib/velocity-session': { MISS_REASONS:{ short:{} } },
    './engine': { EngineError:Error }, './box-flight': policy,
    './clip-health': { frameLossOf: () => 0, FRAME_LOSS_WARN:0.2 },
    '../../modules/dual-camera': { DualCamera:{
      clip: async () => {
        const path = String(++n);
        files.add(path);
        return { main:{path,width:1080,height:1920,fps:60,durationSec:1.5,eventSec:0.41,bytes:22,fovDeg:41.5,fovSource:'format'} };
      },
      discard: async ({paths}) => { for (const file of paths) assert.equal(files.delete(file),true); },
    } },
  });
  const engine = {
    yieldToMeasure() {}, info: () => ({caps:{boxFlight:true,netHits:true}}),
    async measure(clip, opts) {
      analyzed.push(opts.boxFlight ? 'box':'main');
      if (opts.boxFlight) assert.equal(opts.netHits[0].t,clip.eventSec);
      return {result: await (opts.boxFlight ? backup:response), ms:1, readMs:0};
    },
  };
  const cap = new AppCapture(() => engine, () => ({fieldTrial:admin,approach:'receding'}), {
    onStatus() {}, onNotice: text => spoken.push(text),
    onResult: r => { if (r.fieldSpeed) published.push(r.fieldSpeed.kmh); return { kept:false }; },
    onResearch: v => published.push(v.kmh),
  });
  const flush = async () => {
    for (const [id,cb] of timers) { timers.delete(id); cb(); }
    await turn();
  };
  const net = atSec => cap.onThrow({kind:'net', atSec, thermal:0, strength:1});
  try {
    global.setTimeout = (cb,ms) => { assert.equal(ms,1800); const id = Symbol(); timers.set(id,cb); return id; };
    global.clearTimeout = id => timers.delete(id);
    const bad = flight(2);
    bad.peaks[4][2] = NaN;
    cap.onThrow(bad);
    cap.onThrow({...flight(2), peaks:[]});
    admin = false; cap.onThrow(flight(2)); admin = true;
    await flush();
    assert.equal(n,0);
    response = trial(81.2);
    cap.onThrow(flight(5)); net(6.03); await flush();
    assert.deepEqual(published,[81.2]);
    assert.deepEqual(analyzed,['main']);
    response = fail;
    net(10); cap.onThrow(flight(10)); cap.onThrow(flight(10.02)); await flush();
    assert.deepEqual(published,[81.2,84]);
    for (const [t,v] of [[15,{...fail, nonBall:true}],[20,{...fail,measure:{ok:false,code:'CAMERA_SHAKE'}}]]) {
      response = v; net(t); cap.onThrow(flight(t)); await flush();
    }
    // A delayed normal calculation still takes precedence.
    let release;
    response = new Promise(resolve => { release=resolve; });
    cap.onThrow(flight(25)); net(25.4); await flush();
    assert.deepEqual(published,[81.2,84]);
    release(trial(100)); await turn();
    // Primary arrives after the box calculation has started.
    backup = new Promise(resolve => { release=resolve; });
    cap.onThrow(flight(30)); await flush();
    response = trial(92); net(30.6); release(trial(93)); await turn();
    assert.deepEqual(published,[81.2,84,100,92]);
    backup = {...trial(95),nonBall:true};
    cap.onThrow(flight(35)); await flush();
    backup = new Promise(resolve => { release=resolve; });
    cap.onThrow(flight(40)); await flush(); cap.stop(); release(trial(89)); await turn();
    assert.deepEqual(published,[81.2,84,100,92]);
    assert.deepEqual(spoken,[]);
    assert.equal(files.size,0);
    assert.equal(timers.size,0);
  } finally {
    global.setTimeout=savedTimer; global.clearTimeout=savedClear;
  }
  console.log('PASS admin scope, invalid evidence, duplicates, veto, delayed primary, late result and clip cleanup');
}
check().catch(e => { console.error(e); process.exitCode=1; });
