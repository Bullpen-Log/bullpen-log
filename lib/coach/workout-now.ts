import 'server-only';
import type { Prisma } from '@prisma/client';
import { dbDate } from '@/lib/nutrition/days';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { readFrozenPlan } from '@/lib/workout/session-plan';

/**
 * 오늘 운동의 지금(COACH-V2-5000-R2 12번) — 만든 목록인지, 운동 중인지, 운동마다 몇 세트 남겼는지. 코치는 운동 중인 판을 바꾸지 않는다(운동 화면이 들고
 * 있는 판이라 겹쳐 쓰면 세트가 어긋난다) — 남은 것을 정확히 말하고 그 화면을 열어 준다. 읽기만.
 */
type Db = Pick<Prisma.TransactionClient, 'trainingSession' | 'dailyTrainingSetup' | 'userExerciseSet' | 'exerciseVideo'>;
export type WorkoutNow = { state: 'none' | 'planned' | 'running' | 'done'; rows: { id: string; title: string; equipment: string[]; done: number; planned: number | null }[] };

export async function workoutNow(db: Db, userId: string, today: string): Promise<WorkoutNow> {
  const where = { userId_date: { userId, date: dbDate(today) } };
  const [sess, setup] = [await db.trainingSession.findUnique({ where, select: { id: true, status: true, plan: true } }), await db.dailyTrainingSetup.findUnique({ where, select: { plan: true } })];
  const frozen = sess && sess.status !== 'ABANDONED' ? readFrozenPlan(sess.plan) : null;
  const counts = frozen ? await db.userExerciseSet.groupBy({ by: ['exerciseId'], where: { sessionId: sess!.id, userId }, _count: { _all: true } }) : [];
  const listed = frozen ? frozen.exercises.map((e) => ({ id: e.id, planned: e.plannedSets })) : (readDailyPlan(setup?.plan)?.picks ?? []).map((p) => ({ id: p.exerciseId, planned: null }));
  const info = new Map((await db.exerciseVideo.findMany({ where: { id: { in: listed.map((l) => l.id) } }, select: { id: true, title: true, equipment: true } })).map((e) => [e.id, e]));
  return {
    state: frozen ? (sess!.status === 'ACTIVE' ? 'running' : 'done') : listed.length ? 'planned' : 'none',
    rows: listed.flatMap((l) => {
      const e = info.get(l.id);
      return e ? [{ ...l, title: e.title, equipment: e.equipment, done: counts.find((c) => c.exerciseId === l.id)?._count._all ?? 0 }] : [];
    }),
  };
}

const HEAD: Record<WorkoutNow['state'], string> = {
  none: '오늘 만든 운동이 없다.',
  planned: '오늘 운동을 만들어 두었고 아직 시작하지 않았다(change_today 로 바꿀 수 있다).',
  running: '지금 운동 중이다. 이 목록은 대화에서 바꾸지 못한다. 남긴 세트는 그대로 있다고 말하고, 바꾸려면 운동 화면의 교체를 쓰라고 한다(open_view workout_now).',
  done: '오늘 운동을 마쳤다. 남긴 세트는 바꾸지 않는다.',
};
export const workoutNowText = (w: WorkoutNow): string =>
  [HEAD[w.state], ...(w.rows.length ? ['운동 | 남긴 세트/계획 세트 | 장비:', ...w.rows.map((r) => `- ${r.title} | ${r.done}/${r.planned ?? '?'} | ${r.equipment.join(' · ') || '맨몸'}`)] : [])].join('\n');
