import type { CaptureHandlers } from './capture';
import type { StartInfo, StartOptions } from '../../modules/dual-camera';
import { tryLoadJson, trySaveJson } from '~/lib/store';

export function wideCameraAvailable(admin: boolean, mode: string, step: string, nativeReady: boolean) {
  return admin && mode === 'speed' && step !== 'loading' && step !== 'mode' && nativeReady;
}

export async function openSpeedCamera(
  start: (options: StartOptions) => Promise<StartInfo>, wide: boolean, active: () => boolean
) {
  const common = { fps: 60, armed: false, wide: false, focus: { x: 0.5, y: 0.5 }, focusFar: true };
  if (wide) {
    try {
      return await start({ ...common, short: 2160, zoom: 1, wide28: true });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (!active() || (code !== 'unsupported-fps' && code !== 'unsupported-format')) throw err;
    }
  }
  return start({ ...common, zoom: 2 });
}

// A camera notification may be merged or discarded. It is never a pitch counter.
type Attempt = Parameters<NonNullable<CaptureHandlers['onAttempt']>>[0];
type Snapshot = { fps: number; dropped: number; writerSkipped: number | null; shutterDen: number | null };
const key = 'velocity.admin.attempts.v1';
let pending = Promise.resolve();
export function rememberAttempt(run: number, a: Attempt, info: StartInfo | null, fps: Snapshot | null, distanceM: number) {
  // Only scalar fields. Never persist the clip path, precision crops, options or net hits.
  const row = {
    run, time: new Date().toISOString(), id: a.id, trigger: a.kind, at: a.atSec,
    width: info?.mainWidth, fps: fps?.fps, dropped: fps?.dropped, writerSkipped: fps?.writerSkipped,
    shutterDen: fps?.shutterDen, thermal: a.thermal, distanceM, hits: a.hitsAvail,
    queueMs: a.timing?.queueMs, totalMs: a.timing?.totalMs, frames: a.trackFrames,
    recorded: a.ok, baseKmh: a.rawKmh, code: a.code, why: a.why,
    trialKmh: a.fieldSpeed?.kmh ?? null, version: a.fieldSpeed?.version ?? null,
    trial: a.fieldSpeed ? 'measured' : a.opts ? 'no-result' : 'not-completed',
  };
  const write = pending.then(async () => {
    const old = await tryLoadJson(key);
    if (!old.ok) return false;
    const rows = Array.isArray(old.value) ? old.value.slice(-199) : [];
    return trySaveJson(key, [...rows, row]);
  }).catch(() => false);
  pending = write.then(() => undefined);
  return write;
}

export async function readAttempts() {
  await pending;
  const result = await tryLoadJson(key);
  return result.ok && Array.isArray(result.value) ? result.value : [];
}
