import { loadJson, saveJson } from '~/lib/store';
import { restoreStatsPrefs, statsPrefsOf, type StatsChoice, type StatsPrefs } from './pitcher-stats';
import type { RecordsPeriod } from './model';

/**
 * Last explicit Stats period · metric · submetric per signed-in player — the same per-account small JSON the app already keeps for spaces
 * (`bullpen-space:<userId>`, org/space-store.ts). Only explicit choices are saved; restoring validates custom dates (restoreStatsPrefs).
 * Transient things — chart selection, open menus, comparison, the selected exercise and the Records landing view — are never saved.
 */
const keyOf = (userId: string) => `bullpen-records-stats:${userId}`;

export async function loadStatsPrefs(userId: string, today: string): Promise<StatsPrefs> {
  return restoreStatsPrefs(await loadJson(keyOf(userId)), today);
}

export function saveStatsPrefs(userId: string, period: RecordsPeriod, choice: StatsChoice): void {
  void saveJson(keyOf(userId), statsPrefsOf(period, choice));
}
