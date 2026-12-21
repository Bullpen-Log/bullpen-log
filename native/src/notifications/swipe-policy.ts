export const REVEAL = 64;

// Use the distance at release. A fast flick alone must never remove an item.
export function inboxSwipeEnd(distance: number, width: number, success: boolean) {
  'worklet';
  if (!success || width <= 0 || distance < REVEAL / 2) return 'closed';
  return distance >= width * 0.7 ? 'delete' : 'reveal';
}
