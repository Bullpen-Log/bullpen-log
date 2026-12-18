/* Sinker stage 23. All inputs are transferred locally. Only static dependencies are fetched. */
'use strict';
const root = new URL('./', self.location.href).href;
const pixels = 1080 * 1920;
const capacity = 120;
let py, frames, view;
let times = [];
// WebKit can decode video-range H.264 into full-range NV12. These are the skipped
// codes in its 16..235 expansion, measured against the same original Y samples.
// Only invert on a matching histogram. Leave genuine full-range captures alone.
const gaps = new Set([4,11,19,26,33,40,48,55,62,69,77,84,91,98,106,113,120,127,
  135,142,149,157,164,171,178,186,193,200,207,215,222,229,236,244,251]);
const restore = new Uint8Array(256);
for (let i = 0, y = 16; i < 256; i++) {
  restore[i] = y;
  if (!gaps.has(i)) y++;
}
function expanded(data) {
  const seen = new Uint8Array(256);
  for (let j = 0; j < data.length; j += 31) seen[data[j]] = 1;
  for (const v of gaps) if (seen[v]) return false;
  return seen.reduce((a,b) => a+b, 0) >= 48;
}
let undoExpansion = false;
async function boot() {
  importScripts(root + 'pyodide.js');
  py = await self.loadPyodide({ indexURL: root });
  const [archive] = await Promise.all([
    fetch(root + 'research.zip?precision=51').then(r => {
      if (!r.ok) throw new Error('research package');
      return r.arrayBuffer();
    }),
    py.loadPackage(['numpy', 'opencv-python']),
  ]);
  py.unpackArchive(new Uint8Array(archive), 'zip');
  py.runPython('import json, numpy as np, cv2\nfrom infer23 import infer');
  frames = py.runPython('np.empty((120,1920,1080), np.uint8)');
  py.globals.set('frames', frames);
  self.postMessage({ ok: true });
}

function copy({ buf, offset, stride, rot, t, fullRange }) {
  const i = times.length;
  if (!view || i >= capacity || !Number.isFinite(t) || (i && t <= times[i - 1])) throw new Error('frame order');
  const width = rot % 180 ? 1920 : 1080, height = pixels / width;
  if (offset < 0 || stride < width || offset + (height - 1) * stride + width > buf.length) throw new Error('frame layout');
  const dst = view.data.subarray(i * pixels, (i + 1) * pixels);
  if (rot === 0 && stride === width) dst.set(buf.subarray(offset, offset + pixels));
  else if (rot === 0) {
    for (let y = 0, a = offset; y < height; y++, a += stride) dst.set(buf.subarray(a, a + width), y * width);
  } else if (rot === 180) {
    for (let y = 0, j = pixels; y < height; y++) {
      let a = offset + y * stride;
      for (let x = 0; x < width; x++) dst[--j] = buf[a++];
    }
  } else {
    // Rotate in strips to avoid walking a full frame's worth of cache lines on every row.
    const step = rot === 90 ? -stride : stride;
    for (let col = 0; col < 1080; col += 32) {
      const end = Math.min(col + 32, 1080);
      for (let y = 0; y < 1920; y++) {
        let a = offset + (rot === 90 ? (1079 - col) * stride + y : col * stride + 1919 - y);
        let j = y * 1080 + col;
        for (let x = col; x < end; x++, a += step) dst[j++] = buf[a];
      }
    }
  }
  if (i === 0) undoExpansion = fullRange && expanded(dst);
  if (undoExpansion) for (let j = 0; j < pixels; j++) dst[j] = restore[dst[j]];
  times.push(t);
}

// Shared patch validation for abstentions and opt-in diagnostic comparisons.
// Reject malformed packets atomically. Preserve the PTS, optical scale and input peaks.
function retry30(rows, event, peaks, expandWasUsed, compare = false, diagnostic = null, state51 = null) {
  if (!Array.isArray(rows) || rows.length < 10 || rows.length > 44 || !Number.isFinite(event)) return 0;
  const confident = peaks.filter(p => p[4] >= 0.5 && Math.abs(p[0]-event) <= 0.30);
  if (compare === 'motion38') {
    // Only after the onset diagnostic verified two early peaks and a late run.
    const late = peaks.filter(p => p[4] >= 0.5 && p[0]-event > 0.15 && p[0]-event <= 0.60);
    if (confident.length !== 2 || late.length < 3 || expandWasUsed) return 0;
  } else if (confident.length < 3 || confident.at(-1)[0]-confident[0][0] < 0.055) return 0;
  const mapped = [];
  let last = -1;
  for (const r of rows) {
    if (!Array.isArray(r) || r.length !== 4) return 0;
    const [t,x,y,encoded] = r;
    if (!Number.isFinite(t) || t < event-0.161 || t > event+0.521 ||
        !Number.isInteger(x) || !Number.isInteger(y) || x<0 || y<0 || x>888 || y>1728 ||
        typeof encoded !== 'string' || encoded.length !== 49152) return 0;
    const i = times.findIndex(s => Math.abs(t-s) < .001);
    if (i <= last) return 0;
    last = i;
    if (!peaks.some(p => p[4]>=.15 && Math.abs(p[0]-t)<.052 &&
        Math.abs(p[1]*1080/416-x-96)<=98 && Math.abs(p[2]*1920/736-y-96)<=98)) continue;
    let raw;
    try { raw=atob(encoded); } catch { return 0; }
    if (raw.length!==192*192) return 0;
    mapped.push([i,x,y,raw]);
  }
  if (mapped.length<10 || times[mapped.at(-1)[0]]-times[mapped[0][0]]<.15) return 0;
  const plane=frames.getBuffer('u8');
  try {
    if (expandWasUsed) {
      for (let i=0;i<times.length*pixels;i++) plane.data[i]=restore[plane.data[i]];
    }
    for (const [i,x,y,raw] of mapped) {
      for (let j=0;j<192;j++) {
        const a=i*pixels+(y+j)*1080+x;
        for (let k=0;k<192;k++) plane.data[a+k]=raw.charCodeAt(j*192+k);
      }
    }
  } finally { plane.release(); }
  if (state51) state51.patched = true;
  if (compare === 'motion38') {
    return py.runPython("from motion38 import inspect38\njson.dumps(inspect38(frames[:len(meta['t'])],meta,start37), allow_nan=False)");
  }
  if (compare === 'full36') {
    py.globals.set('tileCoords36', JSON.stringify(mapped.map(([i,x,y]) => [i,x,y])));
    return py.runPython("json.dumps(compare36(first32, retrack(frames[:len(meta['t'])], meta), meta, json.loads(tileCoords36), frames), allow_nan=False)");
  }
  if (compare === 'near') {
    py.globals.set('tileCoords35', JSON.stringify(mapped.map(([i,x,y]) => [i,x,y])));
    return py.runPython("json.dumps(compare35(first32, retrack(frames[:len(meta['t'])], meta), meta, json.loads(tileCoords35), frames), allow_nan=False)");
  }
  if (compare === 'retrack') {
    return py.runPython("json.dumps(compare34(first32, retrack(frames[:len(meta['t'])], meta), meta), allow_nan=False)");
  }
  if (compare) return py.runPython("second32 = infer(frames[:len(meta['t'])], meta)\nfloat(second32['kmh'] or 0)");
  if (diagnostic) {
    const kmh = py.runPython("retry36 = infer(frames[:len(meta['t'])], meta)\nfloat(retry36['kmh'] or 0)");
    if (kmh === 0) {
      const start = performance.now();
      diagnostic.reason = 'held36';
      diagnostic.primary = null;
      try {
        py.globals.set('tileCoords36', JSON.stringify(mapped.map(([i,x,y]) => [i,x,y])));
        const json = py.runPython("from replay36 import compare36\njson.dumps(compare36(first32, retry36, meta, json.loads(tileCoords36), frames, True), allow_nan=False)");
        record36(diagnostic, JSON.parse(json));
      } catch { diagnostic.action = 'error'; }
      diagnostic.ms = Math.round(performance.now() - start);
    }
    return kmh;
  }
  return py.runPython("float(infer(frames[:len(meta['t'])], meta)['kmh'] or 0)");
}

// Same clip and alignment, with the original detector diameter. An older
// native build has no dPx51, so it cannot turn an abstention into a reading.
function retry51(hits, peaks, expanded, state) {
  if (!Array.isArray(hits) || hits.length > 240 || peaks.length < 10 ||
      peaks.filter(row => row[4] >= .5).length < 3) return 0;
  const revised = [];
  let changed = false;
  for (const p of hits) {
    if (p.t < times[0] - .001 || p.t > times.at(-1) + .001) continue;
    const t = times.find(s => Math.abs(s - p.t) < .001);
    if (t == null) continue;
    const row = peaks[revised.length];
    const d = p.dPx51;
    if (!row || row[0] !== t || ![t,p.t,p.x,p.y,p.d,p.score,d].every(Number.isFinite) ||
        p.score < 0 || p.score > 1 || d <= 0 || d > 416 ||
        Math.round(d / 416 * 10000) / 10000 !== p.d ||
        (revised.length && revised.at(-1)[0] >= t)) return 0;
    changed ||= d !== row[3];
    revised.push([t, row[1], row[2], d, row[4]]);
  }
  if (!changed || revised.length !== peaks.length) return 0;
  // retry30 restores the nominal range itself only after validating the packet.
  if (expanded && !state.patched) {
    const plane = frames.getBuffer('u8');
    try {
      const buf = plane.data;
      for (let i = 0; i < times.length * pixels; i++) buf[i] = restore[buf[i]];
    } finally { plane.release(); }
  }
  py.globals.set('peaks51', JSON.stringify(revised));
  state.attempted = true;
  const v = py.runPython("float(infer(frames[:len(meta['t'])], dict(meta, hits=json.loads(peaks51)))['kmh'] or 0)");
  return Number.isFinite(v) && v >= 45 && v <= 180 ? v : 0;
}

function record36(review, info) {
  review.action = info.action;
  if (typeof info.trackStatus !== 'string') return;
  review.trackStatus = info.trackStatus;
  for (const key of ['rawCount', 'rawSpread', 'gapMs']) {
    if (Number.isFinite(info[key]) && info[key] >= 0) review[key] = info[key];
  }
  for (const key of ['rawKmh', 'pairKmh', 'candidate36']) {
    if (Number.isFinite(info[key]) && info[key] >= 45 && info[key] <= 180) review[key] = info[key];
  }
}

function run({ hits, f, luma30, event, transport51 }, review = null, reserve = null) {
  const count = times.length;
  view.release();
  view = null;
  const spanMs = Math.round((times[count - 1] - times[0]) * 1000);
  if (count < 16 || spanMs < 240 || spanMs > 1960 || !(f > 0 && f < 10000)) return null;
  const peaks = [];
  for (const p of hits) {
    if (p.t < times[0] - 0.001 || p.t > times[count - 1] + 0.001) continue;
    const t = times.find(s => Math.abs(s - p.t) < 0.001);
    if (t != null) peaks.push([t, Math.round(p.x * 416), Math.round(p.y * 736), p.d * 416, p.score]);
  }
  py.globals.set('payload', JSON.stringify({ t: times, f, hits: peaks }));
  let kmh = py.runPython("meta = json.loads(payload)\nfirst32 = infer(frames[:len(meta['t'])], meta)\nfloat(first32['kmh'] or 0)");
  const eligible = kmh > 0 && luma30?.length >= 10;

  // If the primary pass abstained, allow one retry with decoded levels only
  // when the native model has at least three high-confidence observations.
  let expandedRetry = false;
  if (!kmh && undoExpansion && peaks.filter(p => p[4] >= 0.5).length >= 3) {
    expandedRetry = true;
    const expand = new Uint8Array(256);
    for (let i = 0; i < 256; i++) if (!gaps.has(i)) expand[restore[i]] = i;
    for (let i = 0; i < count; i++) {
      const plane = frames.getBuffer('u8');
      const dst = plane.data.subarray(i * pixels, (i + 1) * pixels);
      for (let j = 0; j < pixels; j++) dst[j] = expand[dst[j]];
      plane.release();
    }
    kmh = py.runPython("float(infer(frames[:len(meta['t'])], meta)['kmh'] or 0)");
  }
  const state51 = transport51 || {};
  if (!kmh && luma30?.length) {
    kmh = retry30(luma30, event, peaks, expandedRetry, false, review, state51);
  }
  if (kmh === 0) {
    try { kmh = retry51(hits, peaks, expandedRetry, state51); }
    catch { kmh = 0; }
  }
  // Only when the standard retry lacked three early peaks. No extra alert or speed.
  if (review && kmh === 0 && !review.reason && !expandedRetry &&
      luma30?.length >= 10 && Number.isFinite(event) &&
      peaks.filter(p => p[4] >= 0.5 && Math.abs(p[0]-event) <= 0.30).length === 2) {
    try {
      py.globals.set('start37', event);
      const info = JSON.parse(py.runPython("from onset37 import diagnose\njson.dumps(diagnose(frames[:len(meta['t'])],meta,start37), allow_nan=False)"));
      if (typeof info.onsetStatus === 'string') {
        Object.assign(review, {reason:'onset37', primary:null, action:'keep', onsetStatus:info.onsetStatus});
        for (const key of ['leftCount','rightCount','sharedCount']) {
          if (Number.isInteger(info[key]) && info[key]>=0 && info[key]<=count) review[key]=info[key];
        }
      }
      if (review.reason === 'onset37' && ['short', 'geometry', 'unconfirmed'].includes(review.onsetStatus)) {
        const start = performance.now();
        const other = retry30(luma30, event, peaks, false, 'motion38');
        if (typeof other === 'string') {
          const extra = JSON.parse(other);
          if (typeof extra.motionStatus === 'string') review.motionStatus = extra.motionStatus;
          for (const key of ['motionCount', 'clearCount']) {
            if (Number.isInteger(extra[key]) && extra[key] >= 0 && extra[key] <= count) review[key] = extra[key];
          }
          if (Number.isFinite(extra.motionSpread) && extra.motionSpread >= 0) review.motionSpread = extra.motionSpread;
          if (extra.motionStatus === 'consistent' && review.motionSpread <= 3 && review.clearCount >= 10) {
            const shifts = ['earlyPx39', 'latePx39', 'lens39', 'depth39'];
            if (['sensitive', 'within'].includes(extra.sensitivity39) &&
                shifts.every(k => Number.isFinite(extra[k]) && extra[k] >= 0 && extra[k] <= 300)) {
              review.sensitivity39 = extra.sensitivity39;
              for (const k of shifts) review[k] = extra[k];
            } else {
              review.sensitivity39 = 'unknown';
            }
            // Optional diagnostics on an already held clip. Never assign the returned speed.
            const { restoreStatus, gapFrames40, found40, widths40, restoreKmh, latePx40 } = extra;
            if (['coverage', 'unknown'].includes(restoreStatus)) {
              review.restoreStatus = restoreStatus;
            } else if (['sparse', 'geometry', 'observed', 'sensitive'].includes(restoreStatus) &&
                       [gapFrames40, found40, widths40].every(Number.isInteger) &&
                       gapFrames40 >= 5 && gapFrames40 <= Math.min(20, count) &&
                       0 <= widths40 && widths40 <= found40 && found40 <= gapFrames40) {
              Object.assign(review, { restoreStatus, gapFrames40, found40, widths40 });
              if (widths40 >= 2 && ['observed', 'sensitive'].includes(restoreStatus) &&
                  Number.isFinite(restoreKmh) && restoreKmh >= 45 && restoreKmh <= 180 &&
                  Number.isFinite(latePx40) && latePx40 >= 0 && latePx40 <= 300) {
                Object.assign(review, { restoreKmh, latePx40 });
              }
            }
            for (const key of ['motionKmh', 'pair38']) {
              if (Number.isFinite(extra[key]) && extra[key] >= 45 && extra[key] <= 180) review[key] = extra[key];
            }
          }
        }
        review.motionMs = Math.round(performance.now() - start);
      }
    } catch { /* Keep the abstention if the optional inspection fails. */ }
  }
  if (!Number.isFinite(kmh) || kmh < 45 || kmh > 180) return null;
  const result = { version: '3.0.0-research.23', kmh: Math.round(kmh * 10) / 10, frames: count, spanMs };
  // A diagnostic listener may compare an independently restored reading. Never replace result.
  if (review && eligible && !expandedRetry) {
    try {
      const reason = py.runPython("from review32 import decision\nfrom retrack33 import retrack\nfrom gap34 import compare34\nfrom near35 import compare35\nfrom replay36 import select36,compare36\nselect36(first32,meta)");
      const fast = reason === 'diameter' || reason === 'coverage' || reason === 'gap' || reason === 'near' || reason === 'full36';
      if (fast || reason === 'single' || reason === 'tracks') {
        if (reserve) reserve(result);
        const start = performance.now();
        review.reason = reason;
        review.primary = result.kmh;
        const other = retry30(luma30, event, peaks, false, reason === 'near' || reason === 'full36' ? reason : fast ? 'retrack' : true);
        if (fast && typeof other === 'string') {
          const info = JSON.parse(other);
          if (reason === 'full36') record36(review, info);
          const { action, restored, matched, changed, diameterMax } = info;
          if (typeof info.nearStatus === 'string') {
            review.nearStatus = info.nearStatus;
            for (const key of ['nearCount','nearSpread','dropMax']) {
              if (Number.isFinite(info[key]) && info[key] >= 0) review[key] = info[key];
            }
            for (const key of ['nearKmh','fullKmh']) {
              if (Number.isFinite(info[key]) && info[key] >= 45 && info[key] <= 180) review[key] = info[key];
            }
          }
          if (typeof info.gapStatus === 'string') {
            review.gapStatus = info.gapStatus;
            for (const key of ['gapMs','startCount','endCount','pairSpread']) {
              if (Number.isFinite(info[key])) review[key] = info[key];
            }
            for (const key of ['gapKmh','pairKmh']) {
              if (Number.isFinite(info[key]) && info[key] >= 45 && info[key] <= 180) review[key] = info[key];
            }
          }
          Object.assign(review, { action, matched, changed, diameterMax });
          if (Number.isFinite(restored) && restored >= 45 && restored <= 180) review.restored = restored;
        } else if (Number.isFinite(other) && other >= 45 && other <= 180) {
          review.restored = Math.round(other * 10) / 10;
          review.action = py.runPython("decision(first32, second32)");
        } else {
          review.action = 'unavailable';
        }
        review.ms = Math.round(performance.now() - start);
      }
    } catch {
      review.action = 'error';
    }
  }
  return result;
}

self.onmessage = ({ data }) => {
  try {
    if (data.op === 'start') {
      times = [];
      view = frames.getBuffer('u8');
      self.postMessage({ ok: true });
    } else if (data.op === 'frame') {
      copy(data);
      self.postMessage({ ok: true, buf: data.buf }, [data.buf.buffer]);
    } else if (data.op === 'run') {
      let result;
      const review = data.review32 === true ? {} : null;
      const transport51 = {};
      try { result = run({ ...data, transport51 }, review, primary => self.postMessage({ primary32: primary })); }
      finally {
        // Reacquire after Python, since memory may have grown during inference.
        py.runPython('frames[:' + times.length + '].fill(0)');
        times = [];
      }
      self.postMessage({ ok: true, result, did51: !!transport51.attempted, review32: review?.reason ? review : undefined });
    }
  } catch (e) {
    self.postMessage({ ok: false, error: String(e) });
  }
};
boot().catch(e => self.postMessage({ ok: false, error: String(e) }));
