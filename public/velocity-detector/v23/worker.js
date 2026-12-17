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
    fetch(root + 'research.zip').then(r => {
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

function run({ hits, f }) {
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
  let kmh = py.runPython("meta = json.loads(payload)\nfloat(infer(frames[:len(meta['t'])], meta)['kmh'] or 0)");
  // If the primary pass abstained, allow one retry with decoded levels only
  // when the native model has at least three high-confidence observations.
  if (!kmh && undoExpansion && peaks.filter(p => p[4] >= 0.5).length >= 3) {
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
  if (!Number.isFinite(kmh) || kmh < 45 || kmh > 180) return null;
  return { version: '3.0.0-research.23', kmh: Math.round(kmh * 10) / 10, frames: count, spanMs };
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
      try { result = run(data); }
      finally {
        // Reacquire after Python, since memory may have grown during inference.
        py.runPython('frames[:' + times.length + '].fill(0)');
        times = [];
      }
      self.postMessage({ ok: true, result });
    }
  } catch (e) {
    self.postMessage({ ok: false, error: String(e) });
  }
};
boot().catch(e => self.postMessage({ ok: false, error: String(e) }));
