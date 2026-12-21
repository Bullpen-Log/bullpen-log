import { appNow } from '@/lib/clock';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';

export const coachDay = () => toDateKey(appNow());
export function isDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

// Inclusive local calendar days. Date arithmetic uses date keys, never elapsed hours.
export function periodEnds(day: string) {
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay();
  return [day, shiftDateKey(day, (7 - weekday) % 7), shiftDateKey(day, 6)] as const;
}

export function sameEnds(a: Record<string, string | undefined>, b: unknown): boolean {
  return (
    !!b &&
    typeof b === 'object' &&
    !Array.isArray(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.entries(b).every(([key, end]) => Object.hasOwn(a, key) && a[key] === end)
  );
}
