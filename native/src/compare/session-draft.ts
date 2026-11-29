export type VideoSlots<T> = readonly [T | null, T | null];

/** A selected video keeps its slot when the other slot is cleared. Full slots are never displaced. */
export function toggleVideoSlot<T extends { key: string }>(slots: VideoSlots<T>, item: T): VideoSlots<T> {
  if (slots[0]?.key === item.key) return [null, slots[1]];
  if (slots[1]?.key === item.key) return [slots[0], null];
  if (!slots[0]) return [item, slots[1]];
  if (!slots[1]) return [slots[0], item];
  return slots;
}
