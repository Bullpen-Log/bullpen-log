import 'server-only';
import { prisma } from '@/lib/prisma';
import { allExercises } from '@/lib/library-cache';
import { recoveryRows } from '@/lib/report/recovery-load';
import { loadTodayCoreCached, type UserForToday } from '@/lib/report/today-data';
import { loadSummary, withSchedule } from '@/lib/report/training-load-report';
import type { TrainingCard } from '@/lib/report/training-home-data';

export async function prepareTrainingLoad(user: UserForToday, todayKey: string) {
  const midnight = new Date(todayKey + 'T00:00:00.000Z');
  const [core, data] = await Promise.all([
    loadTodayCoreCached(user),
    allExercises().then(async (library) => ({
      library,
      rows: await recoveryRows(prisma, user.id, midnight, library),
    })),
  ]);
  if (core.todayKey !== todayKey) return null;
  const summary = loadSummary(midnight, data.rows, data.library, core.facts.patterns.hardOutings ?? []);
  return (card: TrainingCard | undefined) => withSchedule(summary, card, core.savedPlan, core.shownPicks, data.library);
}
