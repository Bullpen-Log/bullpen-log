/** Admin-maintained hold list. Remove an ID and deploy to restore the drill. */
export const HELD_DRILL_IDS = new Set(['4fceea7b-3a12-4395-a130-a8f15f79acfb', '0dbd7386-80a6-40e5-b64e-3826619ee6d4']);
export function isHeldDrill(id: string): boolean { return HELD_DRILL_IDS.has(id); }
