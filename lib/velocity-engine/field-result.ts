import type { FieldSpeed } from './field-speed.ts';

export function sanitizeFieldSpeed(input: unknown): FieldSpeed | null {
  if (!input || typeof input !== 'object') return null;
  const { version, kmh, frames, spanMs, spread } = input as Partial<FieldSpeed>;
  if (
    version !== '3.0.0-field.1' ||
    typeof kmh !== 'number' ||
    !(kmh >= 45 && kmh <= 180) ||
    typeof frames !== 'number' ||
    !Number.isInteger(frames) ||
    frames < 9 ||
    frames > 42 ||
    typeof spanMs !== 'number' ||
    !Number.isInteger(spanMs) ||
    spanMs < 160 ||
    spanMs > 630 ||
    typeof spread !== 'number' ||
    !(spread >= 0 && spread <= 7)
  )
    return null;
  return { version, kmh, frames, spanMs, spread };
}
