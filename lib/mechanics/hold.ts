/** Admin-maintained hold list. Remove an ID and deploy to restore the drill. */
export const HELD_DRILL_IDS = new Set(['4fceea7b-3a12-4395-a130-a8f15f79acfb']);
export function isHeldDrill(id: string): boolean { return HELD_DRILL_IDS.has(id); }
