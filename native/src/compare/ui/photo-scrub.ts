// The touch target stays put while the visible rail widens into the button spaces.
// Map each side of the initial finger position to its own expanded endpoint.
export function scrubFraction(x: number, start: number, width: number, left: number, right: number, initialFraction?: number) {
  if (width <= 0) return 0;
  const from = Math.min(1, Math.max(0, initialFraction ?? start / width));
  const dx = x - start;
  if (dx === 0) return from;
  const fraction = dx > 0
    ? from + (1 - from) * dx / Math.max(1, width + right - start)
    : from + from * dx / Math.max(1, start + left);
  return Math.min(1, Math.max(0, fraction));
}

const two = (n: number) => String(n).padStart(2, '0');
const minuteSecond = (seconds: number) => two(Math.floor(seconds / 60)) + ':' + two(seconds % 60);

export function scrubReadout(value: number, min: number, max: number) {
  const t = Math.max(min, Math.min(max, value));
  const hundredths = Math.round((t - min) * 100);
  return {
    elapsed: minuteSecond(Math.floor(hundredths / 100)) + '.' + two(hundredths % 100),
    remaining: minuteSecond(Math.ceil(Math.max(0, max - t))),
  };
}
