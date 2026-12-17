import type { LumaSource } from './luma-plane.ts';
import type { FieldSpeed } from './field-speed.ts';
import { sanitizeFieldSpeed } from './field-result.ts';

type Peak = { t: number; x: number; y: number; d: number; score: number };
type Reply = { ok: boolean; result?: FieldSpeed | null; buf?: Uint8Array<ArrayBuffer> };
type Sample = LumaSource & { timestamp: number; close(): void };
type Source = { samples(start: number, end: number): AsyncIterable<Sample> };

let worker: Worker | null = null;
let loading: Promise<boolean> | null = null;
let report: ((available: boolean) => void) | null = null;

// The app's engine queue serializes clips. Transfer one decoder buffer back and forth
// so even slow devices never queue an entire clip outside WebAssembly.
function exchange(w: Worker, data?: object, buf?: Uint8Array<ArrayBuffer>, ms = 4000): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const done = (reply?: Reply) => {
      clearTimeout(timer);
      w.onmessage = w.onerror = w.onmessageerror = null;
      if (reply?.ok) resolve(reply);
      else reject(new Error('Stage 23 unavailable'));
    };
    const timer = setTimeout(() => done(), ms);
    w.onmessage = (e) => done(e.data);
    w.onmessageerror = w.onerror = () => done();
    if (data) w.postMessage(data, buf ? [buf.buffer] : []);
  });
}

export function stopResearch() {
  worker?.terminate();
  worker = null;
  loading = null;
  report = null;
}

export function warmResearch(notify: (available: boolean) => void) {
  report = notify;
  if (!loading) {
    loading = (async () => {
      try {
        const w = new Worker('/velocity-detector/v23/worker.js');
        worker = w;
        await exchange(w, undefined, undefined, 75000);
        return true;
      } catch {
        return false;
      }
    })();
  }
  const current = loading;
  void current.then((ok) => {
    if (loading !== current) return;
    if (!ok) stopResearch();
    notify(ok);
  });
}

export async function researchSpeed(
  source: Source, hits: Peak[], focal: number, event: number,
): Promise<FieldSpeed | null> {
  const w = worker;
  if (!w || !Number.isFinite(event) || !Number.isFinite(focal) || !(focal > 0)) return null;
  const start = Math.max(0, event - 0.4);
  const end = event + 1.55;
  const deadline = performance.now() + 18500;
  try {
    await exchange(w, { op: 'start' });
    let buf = new Uint8Array(0);
    let count = 0;
    for await (const sample of source.samples(start, end + 0.00001)) {
      try {
        const stamp = sample.timestamp;
        if (stamp < start - 0.00001 || stamp > end + 0.00001) continue;
        if (performance.now() > deadline || ++count > 120) throw new Error('Frame budget');
        if (sample.format !== 'NV12' && sample.format !== 'I420') throw new Error('Unsupported Y plane');
        const { width, height, left, top } = sample.visibleRect;
        const rot = ((sample.rotation % 360) + 360) % 360;
        if (rot % 90 || (rot % 180 ? width !== 1920 || height !== 1080 : width !== 1080 || height !== 1920))
          throw new Error('Unexpected camera geometry');
        const size = sample.allocationSize();
        if (buf.length < size) buf = new Uint8Array(size);
        const [plane] = await sample.copyTo(buf);
        const offset = plane.offset + top * plane.stride + left;
        // Undo microsecond rounding of regular camera PTS. Preserve dropped frames.
        const tick = Math.round(stamp * 60000) / 60000;
        const t = Math.abs(tick - stamp) <= 0.0000011 ? tick : stamp;
        const reply = await exchange(w, { op: 'frame', buf, t, fullRange: sample.colorSpace.fullRange, offset, stride: plane.stride, rot }, buf);
        buf = reply.buf!;
      } finally {
        sample.close();
      }
    }
    const remaining = deadline - performance.now();
    if (remaining < 100) throw new Error('Inference budget');
    const reply = await exchange(w, { op: 'run', f: focal, hits }, undefined, remaining);
    return sanitizeFieldSpeed(reply.result);
  } catch {
    if (worker === w) {
      const notify = report;
      stopResearch();
      notify?.(false);
    }
    return null;
  }
}
