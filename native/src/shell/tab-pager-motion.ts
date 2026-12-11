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

/** Move only the presented pages and the destination. Preserve fractional positions on a fast reversal. */
export function pagerSlide(current: number[], from: number, to: number) {
  'worklet';
  // During a redirect keep both partial pages exactly one viewport apart.
  // A new page joins their outer edge. A reversal reuses the page already in view.
  const visible = current.filter(x => Math.abs(x) < 1);
  const travel = Math.abs(current[to]) < 1
    ? current[to]
    : to > from ? Math.max(...visible) + 1 : Math.min(...visible) - 1;
  const start = current.map((x, i) => i === to ? travel : x);
  const end = start.map((x, i) => i === to ? 0 : Math.abs(x) < 1 ? Math.round(x - travel) : x);
  return { start, end };
}
