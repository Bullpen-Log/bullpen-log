import 'server-only';
import { prisma } from '@/lib/prisma';
import { ARMCARE_CATEGORY, areasOf, type ArmcareAreaKey } from '@/lib/armcare/anatomy';
import { readArmcareRoutine, type ArmcareKind } from '@/lib/armcare/routine';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { isRestSession } from '@/lib/session-type';
import { readFrozenPlan } from '@/lib/workout/session-plan';
import { dayLabel, parseProgram } from '@/lib/program/program';
import { sleepQualityOf } from '@/lib/checkin';

/** Summary rows for the calendar and Records list. Expand an exercise using the existing historical detail reader. */
export type RecordItem =
  | {
      kind: 'pitch';
      id: string;
      date: string;
      at: string | null;
      title: string;
      pitches: number;
      rested: boolean;
      maxKmh: number | null;
      videos: number;
      memo: string | null;
      effortPct?: number | null;
      measurement?: true;
      /** 만족도 1~5 · 좋았던 · 아쉬운 감각 — 불펜 · 라이브 · 경기에만 있다(lib/pitch-satisfaction.ts). 옛 서버엔 없다 */
      satisfaction?: number;
      cuesGood?: string[];
      cuesBad?: string[];
    }
  | {
      kind: 'training'; id: string; date: string; at: string | null; title: string; count: number; minutes: number | null; active: boolean;
      exerciseNames?: string[]; setCount?: number; seconds?: number; status?: 'active' | 'finished' | 'partial' | 'logged' | 'note';
      programLabel?: string | null; note?: string | null; intensity?: number | null;
      /** 프로그램 종류 id(lib/program/program.ts ProgramDef.id) — 표지 그림을 고른다. 옛 서버엔 없다 */
      programId?: string | null;
    }
  | {
      kind: 'armcare'; id: string; date: string; at: null; count: number; exerciseNames?: string[];
      /** 그날 만든 오늘의 루틴 단계(DailyArmcare.plan.kind). 쉬기 · 내 루틴 · 모름이면 없다 */
      tier?: ArmcareKind;
      /** 그날 한 암케어 운동이 다룬 부위(targetMuscles → areasOf). 분류가 없으면 빈 칸 */
      areas?: ArmcareAreaKey[];
    }
  | { kind: 'drill'; id: string; date: string; at: null; count: number; exerciseNames?: string[] }
  | { kind: 'checkin'; id: string; date: string; at: string | null; condition: number; sleepQuality: number | null; note: string | null };

export const RECORDS_MAX_DAYS = 400;

export async function loadRecordsRange(userId: string, from: string, to: string, measurements = false): Promise<RecordItem[]> {
  const range = { gte: dbDate(from), lte: dbDate(to) };
  const [pitches, sessions, checkins, drills, logs, sets, notes, unlinked, armcarePlans] = await Promise.all([
    prisma.pitchLog.findMany({
      where: { userId, date: range },
      select: {
        id: true, date: true, sessionType: true, pitchCount: true, maxVelocity: true, memo: true, videoPaths: true, createdAt: true, effortPct: true, intensity: true,
        satisfaction: true, cuesGood: true, cuesBad: true,
      },
    }),
    prisma.trainingSession.findMany({
      where: { userId, date: range },
      select: { id: true, date: true, status: true, plan: true, startedAt: true, endedAt: true, activeSeconds: true },
    }),
    prisma.dailyCheckin.findMany({
      where: { userId, date: range },
      select: { id: true, date: true, condition: true, sleep: true, sleepHours: true, sleepQuality: true, note: true, createdAt: true },
    }),
    prisma.userDrillLog.findMany({
      where: { userId, done: true, date: range },
      select: { date: true, guide: { select: { id: true, title: true } } },
    }),
    prisma.userExerciseLog.findMany({
      where: { userId, completed: true, date: range },
      select: { date: true, exercise: { select: { id: true, title: true, category: true, targetMuscles: true } } },
    }),
    prisma.userExerciseSet.groupBy({
      by: ['date', 'exerciseId'], where: { userId, date: range }, _count: { _all: true },
    }),
    prisma.dailyTrainingNote.findMany({
      where: { userId, date: range },
      select: { date: true, intensity: true, memo: true, updatedAt: true },
    }),
    measurements ? prisma.velocitySession.findMany({
      where: { userId, date: range, mode: 'pitch', pitchLogId: null, forCalibration: false, pitches: { some: { userId } } },
      select: {
        id: true, date: true, createdAt: true, effortPct: true, memo: true,
        pitches: { where: { userId }, select: { kmh: true, clipPath: true } },
      },
    }) : [],
    prisma.dailyArmcare.findMany({ where: { userId, date: range }, select: { date: true, plan: true } }),
  ]);
  const tierByDay = new Map<string, ArmcareKind>();
  for (const row of armcarePlans) {
    const routine = readArmcareRoutine(row.plan);
    if (routine && !routine.off) tierByDay.set(keyOfDbDate(row.date), routine.kind);
  }
  const areasByDay = new Map<string, Set<ArmcareAreaKey>>();
  const byId = new Map(logs.map(({ exercise }) => [exercise.id, exercise]));
  const missingIds = [...new Set(sets.map((set) => set.exerciseId))].filter((id) => !byId.has(id));
  if (missingIds.length) {
    const exercises = await prisma.exerciseVideo.findMany({
      where: { id: { in: missingIds } }, select: { id: true, title: true, category: true, targetMuscles: true },
    });
    for (const ex of exercises) byId.set(ex.id, ex);
  }
  const planByDay = new Map(sessions.map((s) => [keyOfDbDate(s.date), readFrozenPlan(s.plan)]));
  const frozenByDay = new Map([...planByDay].map(([day, plan]) => [day, new Map(plan?.exercises.map((ex) => [ex.id, ex]))]));
  const workByDay = new Map<string, Map<string, string>>();
  const armByDay = new Map<string, Map<string, string>>();
  const drillByDay = new Map<string, Map<string, string>>();
  const setsByDay = new Map<string, number>();
  const noteByDay = new Map(notes.map((note) => [keyOfDbDate(note.date), note]));
  const add = (group: Map<string, Map<string, string>>, day: string, id: string, title: string) => {
    const exercises = group.get(day) ?? new Map();
    exercises.set(id, title);
    group.set(day, exercises);
  };
  for (const log of logs) {
    const day = keyOfDbDate(log.date);
    const ex = frozenByDay.get(day)?.get(log.exercise.id) ?? log.exercise;
    add(ex.category === ARMCARE_CATEGORY ? armByDay : workByDay, day, log.exercise.id, ex.title);
    if (ex.category === ARMCARE_CATEGORY) {
      const areas = areasByDay.get(day) ?? new Set<ArmcareAreaKey>();
      for (const area of areasOf(log.exercise.targetMuscles)) areas.add(area.key);
      areasByDay.set(day, areas);
    }
  }
  for (const set of sets) {
    const day = keyOfDbDate(set.date);
    const ex = frozenByDay.get(day)?.get(set.exerciseId) ?? byId.get(set.exerciseId);
    if (ex?.category === ARMCARE_CATEGORY) continue;
    add(workByDay, day, set.exerciseId, ex?.title ?? '운동');
    setsByDay.set(day, (setsByDay.get(day) ?? 0) + set._count._all);
  }
  for (const drill of drills) add(drillByDay, keyOfDbDate(drill.date), drill.guide.id, drill.guide.title);
  const names = (group: Map<string, string> | undefined) => [...(group?.values() ?? [])];
  const workoutFields = (date: string) => ({
    count: workByDay.get(date)?.size ?? 0,
    exerciseNames: names(workByDay.get(date)),
    setCount: setsByDay.get(date),
    note: noteByDay.get(date)?.memo?.trim() || null,
    intensity: noteByDay.get(date)?.intensity ?? null,
  });

  const items: RecordItem[] = [];
  for (const p of pitches) {
    items.push({
      kind: 'pitch',
      id: `pitch:${p.id}`,
      date: keyOfDbDate(p.date),
      at: p.createdAt.toISOString(),
      title: p.sessionType,
      pitches: p.pitchCount,
      rested: isRestSession(p.sessionType),
      maxKmh: p.maxVelocity,
      videos: p.videoPaths.length,
      memo: p.memo?.trim() || null,
      effortPct: isRestSession(p.sessionType) ? null : p.effortPct ?? p.intensity * 10,
      ...(p.satisfaction != null ? { satisfaction: p.satisfaction } : {}),
      ...(p.cuesGood.length ? { cuesGood: p.cuesGood } : {}),
      ...(p.cuesBad.length ? { cuesBad: p.cuesBad } : {}),
    });
  }
  for (const measured of unlinked) {
    if (!measured.pitches.length) continue;
    items.push({
      kind: 'pitch', id: `pitch:measure-${measured.id}`, date: keyOfDbDate(measured.date),
      at: measured.createdAt.toISOString(), title: '구속 측정', pitches: measured.pitches.length,
      maxKmh: measured.pitches.reduce((max, pitch) => Math.max(max, pitch.kmh), 0) || null,
      videos: measured.pitches.filter((pitch) => pitch.clipPath).length,
      rested: false, measurement: true, effortPct: measured.effortPct, memo: measured.memo?.trim() || null,
    });
  }
  for (const s of sessions) {
    const date = keyOfDbDate(s.date);
    const plan = planByDay.get(date);
    const program = plan?.program ? parseProgram(plan.program.key) : null;
    const active = s.status === 'ACTIVE';
    const status = active ? 'active' : s.status === 'FINISHED' ? 'finished' : 'partial';
    items.push({
      kind: 'training',
      id: `training:${s.id}`,
      date,
      at: (s.endedAt ?? s.startedAt).toISOString(),
      title: plan?.themeLabel ?? '오늘의 운동',
      minutes: !active && s.activeSeconds > 0 ? Math.round(s.activeSeconds / 60) : null,
      seconds: !active && s.activeSeconds > 0 ? s.activeSeconds : undefined,
      active,
      status,
      programLabel: program && plan?.program ? `${program.def.name} · ${dayLabel(program, plan.program.day)}` : null,
      programId: program?.def.id ?? null,
      ...workoutFields(date),
    });
  }
  // Old completion checks and standalone effort notes have no session of their own.
  for (const date of new Set([...workByDay.keys(), ...noteByDay.keys()])) {
    if (planByDay.has(date)) continue;
    const performed = workByDay.has(date);
    items.push({
      kind: 'training', id: `training:${date}`, date, at: noteByDay.get(date)?.updatedAt.toISOString() ?? null,
      title: performed ? '운동' : '운동 메모', minutes: null, active: false, status: performed ? 'logged' : 'note', ...workoutFields(date),
    });
  }
  for (const [date, exercises] of armByDay) {
    const tier = tierByDay.get(date);
    items.push({
      kind: 'armcare', id: `armcare:${date}`, date, at: null, count: exercises.size, exerciseNames: names(exercises),
      ...(tier ? { tier } : {}), areas: [...(areasByDay.get(date) ?? [])],
    });
  }
  for (const [date, exercises] of drillByDay) {
    items.push({ kind: 'drill', id: `drill:${date}`, date, at: null, count: exercises.size, exerciseNames: names(exercises) });
  }
  for (const c of checkins) {
    items.push({
      kind: 'checkin',
      id: `checkin:${c.id}`,
      date: keyOfDbDate(c.date),
      at: c.createdAt.toISOString(),
      condition: c.condition,
      sleepQuality: sleepQualityOf(c),
      note: c.note?.trim() || null,
    });
  }
  return items;
}
