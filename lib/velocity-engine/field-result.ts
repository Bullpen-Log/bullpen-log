import type { FieldSpeed } from './field-speed.ts';

export function sanitizeFieldSpeed(input: unknown): FieldSpeed | null {
  if (!input || typeof input !== 'object') return null;
  const { version, kmh, frames, spanMs, spread } = input as Partial<FieldSpeed>;
  if (
    typeof kmh !== 'number' || !(kmh >= 45 && kmh <= 180) ||
    typeof frames !== 'number' || !Number.isInteger(frames) ||
    typeof spanMs !== 'number' || !Number.isInteger(spanMs)
  ) return null;
  // Stage 23 reports the full decoded window. Field 1 reports only the fitted points.
  if (version === '3.0.0-research.23') {
    if (frames < 16 || frames > 120 || spanMs < 240 || spanMs > 1960) return null;
    return { version, kmh, frames, spanMs };
  }
  if (
    version !== '3.0.0-field.1' || frames < 9 || frames > 42 ||
    spanMs < 160 || spanMs > 630 || typeof spread !== 'number' || !(spread >= 0 && spread <= 7)
  ) return null;
  return { version, kmh, frames, spanMs, spread };
}
