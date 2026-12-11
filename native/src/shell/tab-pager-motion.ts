type Page = { index: number; visible: boolean; width: number };

/** The first four slots are the main Sinker tabs. Preserve other pagers' existing adjacent-only behavior. */
export function shouldSlide(before: Page, next: Page, reduce: boolean) {
  return before.visible && next.visible && before.width === next.width && !reduce && before.index !== next.index &&
    (Math.abs(before.index - next.index) === 1 || Math.max(before.index, next.index) < 4);
}

/** Offsets use viewport widths. Hidden pages park just outside the viewport. */
export function pagerOffsets(count: number, index: number) {
  'worklet';
  return Array.from({ length: count }, (_, i) => Math.sign(i - index));
}

/**
 * When a third tab interrupts a slide, finish removing the smaller sliver first.
 * This keeps a nearly dismissed page from filling the screen again at double speed.
 * Invisible pages stay parked on their current side throughout each animation.
 */
export function pagerSlide(current: number[], from: number, to: number) {
  'worklet';
  if (Math.abs(current[to]) < 1) {
    const travel = current[to];
    const end = current.map(x => Math.abs(x) < 1 ? Math.round(x - travel) : x);
    return { start: current, end, align: null, alignMs: 0, duration: Math.round(240 * Math.sqrt(Math.abs(travel))) };
  }
  const anchor = current.reduce((a, x, i) => Math.abs(x) < Math.abs(current[a]) ? i : a, from);
  const offset = current[anchor];
  const direction = Math.sign(to - anchor);
  const start = current.map((x, i) => i === to ? direction : x);
  const align = offset === 0 ? null : start.map(x => Math.abs(x) < 1 ? Math.round(x - offset) : x);
  const end = (align ?? start).map((x, i) => i === to ? 0 : i === anchor ? -direction : x);
  return { start, align, end, alignMs: Math.round(120 * Math.abs(offset)), duration: 240 };
}
