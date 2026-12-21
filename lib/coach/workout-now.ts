import 'server-only';
import type { Prisma } from '@prisma/client';
import { dbDate } from '@/lib/nutrition/days';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { readFrozenPlan } from '@/lib/workout/session-plan';

// Read the current session, including edits already approved in the workout.
type Db = Pick<Prisma.TransactionClient, 'trainingSession' | 'dailyTrainingSetup' | 'userExerciseSet' | 'exerciseVideo'>;
export type WorkoutNow = { state: 'none' | 'planned' | 'running' | 'done'; rows: { id: string; title: string; equipment: string[]; done: number; planned: number | null }[] };

export async function workoutNow(db: Db, userId: string, today: string): Promise<WorkoutNow> {
  const where = { userId_date: { userId, date: dbDate(today) } };
  const [sess, setup] = [await db.trainingSession.findUnique({ where, select: { id: true, status: true, plan: true } }), await db.dailyTrainingSetup.findUnique({ where, select: { plan: true } })];
  const frozen = sess && sess.status !== 'ABANDONED' ? readFrozenPlan(sess.plan) : null;
  const counts = frozen ? await db.userExerciseSet.groupBy({ by: ['exerciseId'], where: { sessionId: sess!.id, userId }, _count: { _all: true } }) : [];
  const listed = frozen ? frozen.exercises.map((e) => ({ id: e.id, planned: e.userTarget?.sets ?? e.plannedSets })) : (readDailyPlan(setup?.plan)?.picks ?? []).map((p) => ({ id: p.exerciseId, planned: null }));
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
  running: '지금 운동 중이다. 기록은 유지한다. 진행 중인 운동 화면에서 코치를 열어야 남은 목표를 바꿀 수 있다.',
  done: '오늘 운동을 마쳤다. 남긴 세트는 바꾸지 않는다.',
};
export const workoutNowText = (w: WorkoutNow, liveEdit = false): string =>
  [w.state === 'running' && liveEdit
    ? '운동 화면에서 남은 운동 변경을 요청했다. 조회 후 change_today(kind=compound)로 전체 요청을 확인한다. 완료 세트는 그대로 둔다.'
    : HEAD[w.state], ...(w.rows.length ? ['운동 | 남긴 세트/계획 세트 | 장비:', ...w.rows.map((r) => `- ${r.title} | ${r.done}/${r.planned ?? '?'} | ${r.equipment.join(' · ') || '맨몸'}`)] : [])].join('\n');
