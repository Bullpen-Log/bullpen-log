import { ShapeCheck } from './ball-shape.ts';
import type { LumaSource } from './luma-plane.ts';
import type { FieldSpeed } from './field-speed.ts';
import { sanitizeFieldSpeed } from './field-result.ts';

type Peak = { t: number; x: number; y: number; d: number; score: number; dPx51?: number };
type Review = {
  restoreStatus?: 'coverage' | 'unknown' | 'sparse' | 'geometry' | 'observed' | 'sensitive';
  gapFrames40?: number; found40?: number; widths40?: number; restoreKmh?: number; latePx40?: number;
  sensitivity39?: 'sensitive' | 'within' | 'unknown';
  earlyPx39?: number; latePx39?: number; lens39?: number; depth39?: number;
  motionStatus?: string; motionCount?: number; clearCount?: number; motionSpread?: number;
  motionKmh?: number; pair38?: number; motionMs?: number;
  onsetStatus?: string; leftCount?: number; rightCount?: number; sharedCount?: number;
  trackStatus?: string; rawCount?: number; rawSpread?: number; rawKmh?: number; candidate36?: number;
  nearStatus?: string; nearCount?: number; nearSpread?: number; dropMax?: number;
  nearKmh?: number; fullKmh?: number;
  gapStatus?: string; gapMs?: number; startCount?: number; endCount?: number;
  gapKmh?: number; pairKmh?: number; pairSpread?: number;
  reason: string; primary: number | null; restored?: number; action: string; matched?: number; changed?: number; diameterMax?: number; ms?: number };
let observer32: ((review: Review) => void) | undefined;
// Local diagnostic only. No result, clip or pixel data is sent to a server.
export function observe32(listener?: (review: Review) => void) { observer32 = listener; }
type Reply = { review32?: Review; ok: boolean; result?: FieldSpeed | null; buf?: Uint8Array<ArrayBuffer> };
type Sample = LumaSource & { timestamp: number; close(): void };
type Source = { samples(start: number, end: number): AsyncIterable<Sample> };

let worker: Worker | null = null;
let loading: Promise<boolean> | null = null;
let report: ((available: boolean) => void) | null = null;

// The app's engine queue serializes clips. Transfer one decoder buffer back and forth
// so even slow devices never queue an entire clip outside WebAssembly.
function exchange(w: Worker, data?: object, buf?: Uint8Array<ArrayBuffer>, ms = 4000): Promise<Reply> {
  return new Promise((resolve, reject) => {
    let primary: FieldSpeed | null = null;
    const done = (reply?: Reply) => {
      clearTimeout(timer);
      w.onmessage = w.onerror = w.onmessageerror = null;
      if (reply?.ok) resolve(reply);
      else if (primary) {
        // A slow or failed optional comparison must not discard a good pitch.
        if (worker === w) {
          const notify = report;
          stopResearch();
          if (notify) warmResearch(notify);
        }
        resolve({ ok: true, result: primary });
      } else reject(new Error('Stage 23 unavailable'));
    };
    const timer = setTimeout(() => done(), ms);
    w.onmessage = (e) => {
      if (e.data?.primary32) {
        primary = sanitizeFieldSpeed(e.data.primary32);
        return;
      }
      done(e.data);
    };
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
        const w = new Worker('/velocity-detector/v23/worker.js?precision=51');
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
  source: Source, hits: Peak[], focal: number, event: number, luma30?: unknown[], onNonBall?: () => void, boxFlight = false,
): Promise<FieldSpeed | null> {
  const w = worker;
  if (!w || !Number.isFinite(event) || !Number.isFinite(focal) || !(focal > 0)) return null;
  const shape = onNonBall ? new ShapeCheck(hits, event) : null;
  const start = Math.max(0, event - (boxFlight ? 0.2 : 0.4));
  const end = event + (boxFlight ? 0.54 : 1.55);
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
        if (shape && !shape.rejected) {
          shape.observe(t, buf, offset, plane.stride, rot);
          if (shape.rejected) onNonBall?.();
        }
        const reply = await exchange(w, { op: 'frame', buf, t, fullRange: sample.colorSpace.fullRange, offset, stride: plane.stride, rot }, buf);
        buf = reply.buf!;
        // Include the first actual frame at or after the end of the flight window.
        if (boxFlight && t >= event + 0.43 - 0.00001) break;
      } finally {
        sample.close();
      }
    }
    const remaining = deadline - performance.now();
    if (remaining < 100) throw new Error('Inference budget');
    const reply = await exchange(w, { op: 'run', f: focal, hits, luma30, event, review32: !!observer32 }, undefined, remaining);
    if (reply.review32 && observer32) {
      try { observer32(reply.review32); } catch { /* Diagnostics are optional. */ }
    }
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
