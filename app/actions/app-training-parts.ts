'use server';

import { fatigueGroups } from '@/lib/report/fatigue-groups';
import { balancePattern } from '@/lib/report/weekly-balance';
import { parseProgram } from '@/lib/program/program';
import { priorBests } from '@/lib/workout/prior-bests';
import type { PriorBest } from '@/lib/workout/bests';
import { allowFeature } from '@/lib/release-gate';
import { appNow } from '@/lib/clock';
import { getCurrentUser } from '@/lib/dal';
import { featureLocks, SETUP_PATH } from '@/lib/feature-locks';
import { loadAppArmcareTab, type AppArmcareGuideTab, type AppArmcareTodayTab } from '@/lib/armcare/today-load';
import { loadAppMechanicsTab, type AppMechanicsElementsTab, type AppMechanicsProgramTab } from '@/lib/mechanics/home-load';
import { loadBuilderExercises, loadRoutineBuilder, type RoutineBuilderData } from '@/lib/armcare/routine-builder-load';
import type { BuilderExercise } from '@/app/(app)/training/routine/[id]/routine-builder';
import { toDateKey } from '@/lib/pitch-stats';
import { trainingDay, type TrainingDayDetail } from '@/lib/report/training-history';
import { loadTrainingStrip, type TrainingStripDay } from '@/lib/training-week';
import { loadWorkoutRecord, readRecordNote } from '@/lib/workout/record-load';
import { validRecordDate, type WorkoutRecord } from '@/lib/workout/record-model';
import { saveRecordNote } from '@/lib/workout/record-note';
import { prisma } from '@/lib/prisma';
import { saveRecordChecks } from '@/lib/workout/record-checks';
import { revalidatePath } from 'next/cache';
import { visibleExercises } from '@/lib/library-cache';
import { pastCheckGate, pastWorkoutOf, savePastChecks, type PastCheckResult, type PastWorkout } from '@/lib/workout/past-checks';
import { viewSetLoad } from '@/lib/workout/load/gate';
import { readContextsFor, readSetLoads } from '@/lib/workout/load/server';
import { weightKindOf } from '@/lib/program/next-weight';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { EXERCISE_RANGE_MAX_DAYS, EXERCISE_RANGE_MAX_SETS, projectExerciseRange, type ExerciseRange } from '@/lib/workout/exercise-range';

/**
 * 아이폰 앱의 암케어 · 메카닉 전체 화면(native/src/app/training-armcare.tsx · training-mechanics.tsx)을 열 때 — 웹 트레이닝의
 * ?view=armcare · ?view=mechanics 칸(app/(app)/training/training-page.tsx)이 그리는 것과 같은 자료(lib/armcare/today-load.ts ·
 * lib/mechanics/home-load.ts). 웹처럼 첫 설정을 안 마쳤으면 그 설정 화면으로(to). /api/rpc/app-training-parts.<함수> 로 부른다.
 */
type Closed = { ok: false; to: string };

export async function loadAppArmcare(tab: unknown): Promise<({ ok: true } & (AppArmcareTodayTab | AppArmcareGuideTab)) | Closed> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  const data = await loadAppArmcareTab(user, tab === 'guide' ? 'guide' : 'today', appNow());
  return { ok: true, ...data };
}

export async function loadAppMechanics(tab: unknown): Promise<({ ok: true } & (AppMechanicsProgramTab | AppMechanicsElementsTab)) | Closed> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  const data = await loadAppMechanicsTab(user, tab === 'elements' ? 'elements' : 'program');
  return { ok: true, ...data };
}

/**
 * 내 루틴 만들기 · 고치기(native/src/app/training/routine/[id].tsx) — 웹 /training/routine/<id> 와 같은 자료(lib/armcare/routine-builder-load.ts).
 * id 는 'new' 또는 루틴 번호. 없는 루틴이면 routine null(웹은 notFound). 저장 · 지우기는 웹과 같은 armcare.saveMyArmcareRoutine · deleteMyArmcareRoutine.
 */
export async function loadAppRoutine(id: unknown, add: unknown): Promise<{ ok: true; routine: RoutineBuilderData | null } | Closed> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  return { ok: true, routine: typeof id === 'string' ? await loadRoutineBuilder(user.id, id, add) : null };
}

/**
 * 운동 추가(native/src/app/training/routine/pick.tsx) — 루틴에 담을 수 있는 운동 전부(보이는 암케어). 읽기만 한다 — 담기는 앱 초안에서, 저장은
 * armcare.createMyArmcareRoutine · saveMyArmcareRoutine 이 운동을 다시 확인한다.
 */
export async function loadAppRoutineCatalog(): Promise<{ ok: true; exercises: BuilderExercise[] } | Closed> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  return { ok: true, exercises: await loadBuilderExercises() };
}

export type AppTrainingDay = { today: string; detail: TrainingDayDetail; strip: TrainingStripDay[] };

/**
 * 지난 날 운동 기록(native/src/app/training/day/[date].tsx) — 웹 /training/day/<날짜>(app/(app)/training/day/[date]/page.tsx)와 같은
 * trainingDay · loadTrainingStrip. 없는 날짜(2026-02-31 같은 것)면 day null(웹은 notFound). 체크는 웹과 같은 exercise-log.setExerciseDone.
 */
export async function loadAppTrainingDay(date: unknown): Promise<{ ok: true; day: AppTrainingDay | null } | Closed> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: true, day: null };
  /* Date 는 없는 날짜를 조용히 다음 달로 넘긴다 — 되돌려 찍어 본다(웹 page.tsx 와 같다) */
  const at = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== date) return { ok: true, day: null };
  const today = toDateKey(appNow());
  const [detail, strip] = await Promise.all([trainingDay(user.id, date), loadTrainingStrip(user.id, date, today)]);
  return { ok: true, day: { today, detail, strip } };
}

/** Read-only historical detail; opening a record never closes a session or advances a program. */
export async function loadAppTrainingRecord(date: unknown, kind: unknown = 'training'): Promise<{ ok: true; record: WorkoutRecord | null } | Closed> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  if (!validRecordDate(date)) return { ok: true, record: null };
  return { ok: true, record: await loadWorkoutRecord(user.id, date, kind === 'armcare' || kind === 'drill' ? kind : 'training') };
}

/**
 * SINKER-STATS-02 slice C — Records › 통계 › 운동별 기록. Read-only, the signed-in player's own rows only, one bounded range
 * (≤ 400 inclusive days, ≤ 6000 sets). Same access as the saved-workout detail above (training release feature + training setup lock).
 * Every set passes the same load gate as loadWorkoutRecord (frozen plan of that session, else that day's session, set snapshot first),
 * so the app only receives comparable metricKg with its key — never rawKg. The app asks for it only when the metric is opened.
 */
export async function loadAppExerciseRange(from: unknown, to: unknown): Promise<{ ok: true; range: ExerciseRange } | Closed | { ok: false; error: string }> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  if (!validRecordDate(from) || !validRecordDate(to)) return { ok: false, error: '날짜가 잘못됐어요.' };
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (!(days >= 0 && days < EXERCISE_RANGE_MAX_DAYS)) return { ok: false, error: '날짜가 잘못됐어요.' };
  const date = { gte: dbDate(from), lte: dbDate(to) };
  const [rows, logs, sessions, programRows] = await Promise.all([
    prisma.userExerciseSet.findMany({
      where: { userId: user.id, date },
      orderBy: [{ date: 'asc' }, { exerciseId: 'asc' }, { setNo: 'asc' }],
      select: { id: true, sessionId: true, date: true, exerciseId: true, setNo: true, weightKg: true, reps: true, holdSeconds: true },
      take: EXERCISE_RANGE_MAX_SETS + 1,
    }),
    prisma.userExerciseLog.findMany({ where: { userId: user.id, completed: true, date }, select: { date: true, exerciseId: true } }),
    prisma.trainingSession.findMany({ where: { userId: user.id, date }, select: { id: true, date: true } }),
    /* 기간과 겹친 프로그램 — 기간 끝 전에 시작했고, 아직 하거나 기간 첫날 뒤에 끝난 것 */
    prisma.userTrainingProgram.findMany({
      where: { userId: user.id, startedAt: { lt: new Date(Date.parse(to) + 86_400_000) }, OR: [{ endedAt: null }, { endedAt: { gte: dbDate(from) } }] },
      orderBy: { startedAt: 'asc' }, select: { id: true, programKey: true, status: true, startedAt: true, endedAt: true, nextDay: true },
    }),
  ]);
  const programs = programRows.flatMap((p) => {
    const plan = parseProgram(p.programKey);
    const status = p.status === 'done' || p.status === 'stopped' ? p.status : 'active';
    return plan ? [{
      rowId: p.id, id: plan.def.id, name: plan.def.name, status, startedAt: p.startedAt.toISOString(), endedAt: p.endedAt?.toISOString() ?? null,
      doneDays: Math.min(plan.totalDays, Math.max(0, p.nextDay - 1)), totalDays: plan.totalDays,
    } as const] : [];
  });
  const truncated = rows.length > EXERCISE_RANGE_MAX_SETS;
  const sets = truncated ? rows.slice(0, EXERCISE_RANGE_MAX_SETS) : rows;
  const sessionOfDay = new Map(sessions.map((s) => [s.date.getTime(), s.id]));
  const sessionOf = (r: (typeof sets)[number]) => r.sessionId ?? sessionOfDay.get(r.date.getTime()) ?? null;
  const ids = [...new Set([...sets.map((s) => s.exerciseId), ...logs.map((l) => l.exerciseId)])];
  const [library, ctxOf, snapshots] = await Promise.all([
    ids.length
      ? prisma.exerciseVideo.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, category: true, equipment: true, perSide: true } })
      : Promise.resolve([]),
    readContextsFor(sets.map((s) => ({ exerciseId: s.exerciseId, sessionId: sessionOf(s) }))),
    readSetLoads(sets.map((s) => s.id)),
  ]);
  return {
    ok: true,
    range: projectExerciseRange({
      from,
      to,
      truncated,
      exercises: library.map((e) => ({
        id: e.id, title: e.title, category: e.category, perSide: e.perSide,
        perHand: weightKindOf(e.equipment) === 'dumbbell', inMinutes: e.category === '유산소',
        /* 부위별 세트 — 훈련 부하와 같은 근육 분류(맨 앞 주동, 뒤 보조). 분류가 없으면 빈 칸(추정하지 않는다) */
        groups: [...fatigueGroups(e.id)],
        pattern: balancePattern(e.id),
      })),
      programs,
      sets: sets.map((s) => ({
        id: s.id, date: keyOfDbDate(s.date), exerciseId: s.exerciseId, setNo: s.setNo, reps: s.reps, holdSeconds: s.holdSeconds,
        view: viewSetLoad(ctxOf(s.exerciseId, sessionOf(s)), { weightKg: s.weightKg, snapshot: snapshots.get(s.id) ?? null }),
      })),
      checks: logs.map((l) => ({ date: keyOfDbDate(l.date), exerciseId: l.exerciseId })),
    }),
  };
}

/**
 * 기록 › 통계 개인 기록 — 운동마다 기간 첫날 앞의 최고(lib/workout/prior-bests.ts). 무게는 keys 로 준 견줌 열쇠가 같은 줄만 센다.
 * 앱이 기간 안의 최고(ExerciseRange)와 견줘 '최고 경신'을 가른다 — 앞 기록이 없으면 첫 기록이지 경신이 아니다.
 */
export async function loadAppPriorBests(ids: unknown, before: unknown, keys: unknown): Promise<{ ok: true; bests: Record<string, PriorBest> } | Closed | { ok: false; error: string }> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  if (featureLocks(user).training) return { ok: false, to: SETUP_PATH.training };
  if (!validRecordDate(before) || !Array.isArray(ids) || ids.length > 80 || !ids.every((id) => typeof id === 'string' && id.length <= 64)) {
    return { ok: false, error: '요청이 잘못됐어요.' };
  }
  const keyMap = new Map<string, string | null>();
  if (keys && typeof keys === 'object') {
    for (const [id, key] of Object.entries(keys as Record<string, unknown>)) {
      if (ids.includes(id) && (key === null || (typeof key === 'string' && key.length <= 200))) keyMap.set(id, key);
    }
  }
  const bests = await priorBests(user.id, ids as string[], dbDate(before), keyMap.size ? keyMap : undefined);
  return { ok: true, bests: Object.fromEntries(bests) };
}

export async function loadAppTrainingRecordNote(date: unknown) {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, to: '/login' };
  if (!validRecordDate(date)) return { ok: false as const, to: '/training' };
  return { ok: true as const, note: await readRecordNote(user.id, date) };
}

export async function saveAppTrainingRecordNote(date: string, input: { intensity: number; memo: string; version: string | null }) {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };
  const result = await saveRecordNote(prisma, user.id, date, input, toDateKey(appNow()), appNow());
  if ('ok' in result) revalidatePath('/training', 'layout');
  return result;
}

/** Explicit correction only, after checking ownership, date window, membership and the absence of raw sets. */
export async function setAppTrainingRecordDone(date: string, changes: { exerciseId: string; before: boolean; done: boolean }[]) {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { error: '로그인이 필요해요.' };
  if (!validRecordDate(date) || !Array.isArray(changes) || !changes.length || changes.length > 50 || changes.some(c => !c || typeof c.exerciseId !== 'string' || typeof c.done !== 'boolean' || typeof c.before !== 'boolean') || new Set(changes.map(c => c.exerciseId)).size !== changes.length) return { error: '기록을 확인해 주세요.' };
  const record = await loadWorkoutRecord(user.id, date, 'training');
  if (changes.some(c => { const e = record.exercises.find(e => e.id === c.exerciseId); return !e?.canToggle || e.done !== c.before; })) return { error: '기록이 바뀌었거나 수정할 수 없어요. 다시 불러와 주세요.' };
  const result = await saveRecordChecks(prisma, user.id, date, changes, new Set(record.exercises.filter(e => e.canToggle).map(e => e.id)), toDateKey(appNow()));
  if ('ok' in result) revalidatePath('/training', 'layout');
  return result;
}

/**
 * RECORDS-HOME-QUICK-ENTRY-STATS — 지난 날(어제 ~ 7일 전) 빠뜨린 운동 체크 창을 열 때. 읽기만 한다.
 * 고를 수 있는 운동은 그날 기록(얼린 계획 · 그날 일정 · 완료 체크 · 세트)과 보이는 운동 목록(암케어 · 드릴 뺌) — 오늘 처방으로 지난 계획을 다시 짓지 않는다.
 */
async function pastWorkoutFor(userId: string, date: string) {
  const [session, record, catalog] = await Promise.all([
    prisma.trainingSession.findUnique({ where: { userId_date: { userId, date: new Date(`${date}T00:00:00Z`) } }, select: { status: true } }),
    loadWorkoutRecord(userId, date, 'training'),
    visibleExercises(),
  ]);
  return pastWorkoutOf({ date, active: session?.status === 'ACTIVE', record: record.exercises, catalog });
}

export async function loadAppPastWorkout(date: unknown): Promise<{ ok: true; past: PastWorkout } | { ok: false; to: string } | { ok: false; error: string }> {
  allowFeature('training');
  const user = await getCurrentUser();
  const today = toDateKey(appNow());
  const gate = pastCheckGate(user, date, today);
  if (gate || !user || typeof date !== 'string') return gate?.to ? { ok: false, to: gate.to } : { ok: false, error: gate?.error ?? '로그인이 필요해요.' };
  const w = await pastWorkoutFor(user.id, date);
  return { ok: true, past: { date: w.date, active: w.active, recorded: w.recorded, plan: w.plan, catalog: w.catalog } };
}

/** 고른 운동을 그날 '했어요'로만 남긴다(세션 · 프로그램 · 메모 · 세트는 그대로). 허용 목록은 서버가 다시 만든다. */
export async function checkAppPastWorkout(date: unknown, exerciseIds: unknown): Promise<PastCheckResult | { error: string; code: 'auth' | 'locked'; to: string }> {
  allowFeature('training');
  const user = await getCurrentUser();
  const today = toDateKey(appNow());
  const gate = pastCheckGate(user, date, today);
  if (gate || !user || typeof date !== 'string') {
    if (gate?.code === 'window') return { error: gate.error, code: 'window' };
    return { error: gate?.error ?? '로그인이 필요해요.', code: gate?.code === 'locked' ? 'locked' : 'auth', to: gate?.to ?? '/login' };
  }
  const { allowed } = await pastWorkoutFor(user.id, date);
  const result = await savePastChecks(prisma, user.id, date, exerciseIds, allowed, today);
  if ('ok' in result) revalidatePath('/training', 'layout');
  return result;
}
