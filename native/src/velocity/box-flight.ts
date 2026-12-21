import type { Clip, ThrowEvent } from '../../modules/dual-camera';
import type { MeasureOpts } from './engine';

export type BoxFlight = Extract<ThrowEvent, { kind: 'box' }>;
export const SAME_PITCH = 1.2; // BallNetTrigger.cooldownSec

/** Camera PTS, portrait centre-recording coordinates. Never accept a single flash. */
export function isFlight(e: BoxFlight) {
  const p = e.peaks;
  if (!Number.isFinite(e.atSec) || e.atSec < 0 || !Array.isArray(p) || p.length < 10 || p.length > 64) return false;
  for (let i = 0; i < p.length; i++) {
    const row = p[i];
    if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isFinite)) return false;
    const [t, x, y, d, q] = row;
    if (x < 0 || x > 1 || y < 420/1920 || y > 1500/1920 || d <= 0 || d > 0.1 || q < 0.48 || q > 1) return false;
    if (i && (t <= p[i-1][0] || t - p[i-1][0] > 0.085)) return false;
  }
  const a = p[0], b = p[p.length-1];
  return a[0] === e.atSec && b[0] - a[0] >= 0.225 && b[0] - a[0] <= 0.67 && b[3] <= a[3] * 0.63;
}

export function boxOptions(e: BoxFlight, clip: Clip, settings: Omit<MeasureOpts, 'fps' | 'fovDeg' | 'fovKnown'>): MeasureOpts | null {
  const seedT = clip.eventSec;
  if (clip.width !== 1080 || clip.height !== 1920 || clip.fps < 50 || clip.fps > 65 ||
      !(clip.fovDeg > 0 && clip.fovDeg < 180) || clip.fovSource === 'estimate' ||
      !(seedT >= 0 && seedT + 0.43 <= clip.durationSec) || settings.approach !== 'receding') return null;
  const netHits = e.peaks.map(([pts,x,y,d,score]) => ({ t: seedT + (pts - e.atSec), x,y,d,score }));
  return {
    ...settings, fieldTrial: true, boxFlight: true, fps: clip.fps, fovDeg: clip.fovDeg, fovKnown: true,
    ballRange: { startSec: Math.max(0, seedT - 0.2), endSec: Math.min(clip.durationSec, seedT + 0.48), seedT },
    netHits,
  };
}
