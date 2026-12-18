import type { MeasureOpts } from './engine';

// Only for explaining a rejected measurement. Valid speeds never need this extra
// evidence. Keep a failed candidate quiet unless it moved away across a flight.
export function hasFlightEvidence(hits: MeasureOpts['netHits'], event: number | null, frames: number): boolean {
  if (frames < 6 || !hits || event == null) return false;
  const points = hits.filter(p => p.score >= 0.5 && p.t >= event - 0.1 && p.t <= event + 0.65 &&
    p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && p.d > 0 && p.d < 0.2);
  if (points.length < 3) return false;
  const first = points[0];
  return points.some((p, i) => i >= 2 && p.t - first.t >= 0.06 && p.d < first.d * 0.8 &&
    Math.hypot(p.x - first.x, (p.y - first.y) * 1920 / 1080) > first.d);
}
