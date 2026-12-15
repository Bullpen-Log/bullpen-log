import { isHardOuting } from '@/lib/report/facts';
import { pitchWorkload } from '@/lib/report/pitch-workload';
import 'server-only';
import type { Prisma } from '@prisma/client';
import { readFrozenPlan } from '@/lib/workout/session-plan';
import { keyOfDbDate } from '@/lib/nutrition/days';
import { prisma } from '@/lib/prisma';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { gatherFactsAndPlan } from '@/lib/report/gather';
import { filterByEquipment } from '@/lib/report/equipment';
import { armcareWorkload } from '@/lib/armcare/workload';
import { armcareGear } from '@/lib/armcare/gear';
import { filterByLevel } from '@/lib/report/personalize';
import { visibleExercises, type CachedExercise } from '@/lib/library-cache';
import { ARMCARE_CATEGORY } from '@/lib/armcare/anatomy';
import {
  armcareBlock,
  armcareTierOf,
  bodyStateBlock,
  decideArmcare,
  readArmcareRoutine,
  POST_THROW_MOBILITY_TITLES,
} from '@/lib/armcare/routine';

/**
 * 오늘의 암케어 화면과 '만들기'가 함께 읽는 자료.
 *
 * 운동 일정의 lib/report/today-data.ts 와 같은 까닭으로 한 곳에서 모은다 — 화면이
 * 보여 주는 권고(회복·강화)와 만들기가 짜는 루틴이 서로 다른 자료를 보면, "회복을
 * 권합니다" 아래 강화 루틴이 생긴다.
 */

/** 이 함수가 들여다보는 회원 항목 */
export type UserForArmcare = {
  id: string;
  nickname: string;
  birthDate: Date | null;
  heightCm: number | null;
  baselineFreq: string | null;
  baselineVolume: string | null;
  baselineIntensity: string | null;
  trainingLevel: string | null;
  ownedEquipment: string[];
};

// 일별 요약에는 출처가 없다. 프로그램에 배정되고 실제 세트도 기록된 운동만 분리한다.
// 같은 날의 다른 운동, 별도 체크(세트 미입력), 프로그램에서 건너뛴 운동은 남긴다.
export async function nonProgramLogFilter(
  db: Pick<Prisma.TransactionClient, 'trainingSession'>, userId: string, since: Date, until: Date
) {
  const sessions = await db.trainingSession.findMany({
    where: {
      userId, date: { gte: since, lte: until },
      plan: { path: ['program', 'key'], string_starts_with: '' },
      sets: { some: {} },
    },
    select: { date: true, plan: true, sets: { select: { exerciseId: true } } },
  });
  const keys = new Set<string>();
  for (const session of sessions) {
    const plan = readFrozenPlan(session.plan);
    if (!plan?.program) continue;
    const done = new Set(session.sets.map((s) => s.exerciseId));
    for (const e of plan.exercises) {
      if (e.programSlot && done.has(e.id)) keys.add(`${keyOfDbDate(session.date)}/${e.id}`);
    }
  }
  return (log: { date: Date; exerciseId: string; setsDone: number | null }) =>
    log.setsDone == null || !keys.has(`${keyOfDbDate(log.date)}/${log.exerciseId}`);
}

/** 오래 안 한 것부터 돌리려고 보는 기간(일) */
const HISTORY_DAYS = 45;
export async function loadArmcareToday(user: UserForArmcare, today: Date, selectedGear?: string[]) {
  const todayKey = toDateKey(today);
  const midnight = new Date(`${todayKey}T00:00:00.000Z`);

  /*
   * 팔 피로 · 팔 통증 자리 · 정도는 리포트 자료(facts)에 없어 예전에는 오늘 체크인 줄을 여기서 한 번 더 읽었다. 2판 P3(2026-10-12)
   * 부터 오늘 상태 한 장(gathered.state)이 같은 줄(gather 가 이미 읽은 것) · 같은 규칙(armPainSpotsFor)으로 실어 오므로 그것을 쓴다.
   */
  const [gathered, library, routines, allLogs, allStrength, keepLog] = await Promise.all([
    gatherFactsAndPlan(user, today),
    visibleExercises(),
    /* 최근 일주일 안에 저장한 장비를 미리 표시한다. */
    prisma.dailyArmcare.findMany({
      where: {
        userId: user.id,
        date: {
          gte: new Date(`${shiftDateKey(todayKey, -7)}T00:00:00.000Z`),
          lte: midnight,
        },
      },
      orderBy: { date: 'desc' },
      select: { id: true, date: true, updatedAt: true, plan: true },
    }),
    prisma.userExerciseLog.findMany({
      where: {
        userId: user.id,
        completed: true,
        AND: [{ OR: [{ setsDone: null }, { setsDone: { gt: 0 } }] }],
        date: {
          gte: new Date(`${shiftDateKey(todayKey, -HISTORY_DAYS)}T00:00:00.000Z`),
          lte: midnight,
        },
        /* 던진 뒤 어깨 뒤 풀기(모빌리티 분류)도 맞춤 루틴에 들어가므로 같이 읽는다 — 체크 · 오래 안 한 차례 */
        OR: [
          { exercise: { category: ARMCARE_CATEGORY } },
          { exercise: { title: { in: [...POST_THROW_MOBILITY_TITLES] } } },
        ],
      },
      select: { exerciseId: true, date: true, setsDone: true },
      orderBy: { date: 'desc' },
    }),
    prisma.userExerciseLog.findMany({
      where: { userId: user.id, completed: true, date: { gte: new Date(`${shiftDateKey(todayKey, -7)}T00:00:00.000Z`), lte: midnight } },
      select: { date: true, exerciseId: true, setsDone: true, repsDone: true, holdSecondsDone: true, weightKg: true, exercise: { select: { category: true, armcareTier: true, intensity: true, targetMuscles: true, bodyParts: true } } },
    }),
    nonProgramLogFilter(prisma, user.id, new Date(shiftDateKey(todayKey, -HISTORY_DAYS)), midnight),
  ]);
  const logs = allLogs.filter(keepLog);
  const strengthLogs = allStrength.filter(keepLog);
  /* state = 오늘 상태 한 장(2판 P3) — 팔 피로 · 팔 통증 · 오늘 등판 신호를 여기서 읽는다 */
  const { facts, plan, state } = gathered;

  /*
   * 캐시에 담긴 운동이 근육 칸을 더하기 전에 담긴 것이면 그 칸이 없을 수 있다
   * (lib/library-cache.ts). 없으면 빈 것으로 읽는다.
   */
  const armcare = library
    .filter((ex) => ex.category === ARMCARE_CATEGORY)
    .map((ex) => ({ ...ex, targetMuscles: ex.targetMuscles ?? [] }));
  const saved = routines.find((r) => keyOfDbDate(r.date) === todayKey);
  const savedRoutine = readArmcareRoutine(saved?.plan);
  const routine = savedRoutine?.version === 2 && !('length' in savedRoutine) ? savedRoutine : null;
  const lastGear = routines.map((r) => readArmcareRoutine(r.plan)?.equipment).find(Array.isArray);
  const equipment = armcareGear(selectedGear ?? lastGear ?? user.ownedEquipment);
  // 빈 배열을 전체 장비 허용으로 해석하는 일반 운동과 다르게 처리한다.
  const available = ['맨몸', ...equipment];
  const usable = filterByEquipment(armcare, available);
  const leveled = filterByLevel(usable.pool, user.trainingLevel);

  /* 최근 순으로 왔으므로 운동마다 처음 만나는 줄이 마지막으로 한 날이다 */
  const lastDone = new Map<string, string>();
  for (const log of logs) {
    if (!lastDone.has(log.exerciseId))
      lastDone.set(log.exerciseId, keyOfDbDate(log.date));
  }
  const doneToday = new Set(
    logs.filter((log) => keyOfDbDate(log.date) === todayKey).map((log) => log.exerciseId)
  );
  /* 최근 7일(오늘 포함) — 날마다 암케어를 했는가. 루틴 칸 맨 아래 점 7개가 된다 */
  const doneDates = new Set(logs.map((log) => keyOfDbDate(log.date)));
  const week = Array.from({ length: 7 }, (_, i) => {
    const key = shiftDateKey(todayKey, i - 6);
    return { key, done: doneDates.has(key) };
  });

  /*
   * 오늘 팔(어깨 · 팔꿈치) 통증 — 그 관절이 오늘 '통증'인 날만 있다. 자리는 오늘 '통증'인 관절의 것만 센다
   * (옛 화면으로 고쳐 저장해 남은 자리를 버린다 — lib/checkin.ts 의 armPainSpotsFor). 셈은 오늘 상태 한 장이 한다.
   */
  const armPain = state.arm.pain;

  const plans = new Map(routines.flatMap(r => {
    const plan = readArmcareRoutine(r.plan);
    return plan ? [[keyOfDbDate(r.date), plan] as const] : [];
  }));
  const load = armcareWorkload(todayKey, strengthLogs.map((l) => ({ ...l, day: keyOfDbDate(l.date) })), routine, plans);
  const context = { facts, plan, strengthDays: load.strengthDays, armFatigue: state.arm.fatigue, armPain, state };
  const decision = decideArmcare({ ...context, recentStrength: load.resume });
  const progress = Object.fromEntries(Object.entries(routine?.progress ?? {}).filter(([id]) => doneToday.has(id)));
  const started = Object.keys(progress).length > 0 || !!routine?.items.some(it => !routine.generation && doneToday.has(it.exerciseId));
  const continuing = started && routine?.kind === 'strength' && routine.items.some(it =>
    !doneToday.has(it.exerciseId) || (progress[it.exerciseId] ?? it.sets) < it.sets);
  const creation = continuing ? decision : decideArmcare({ ...context, recentStrength: load.recent });
  const pitch = pitchWorkload(facts.patterns.hardOutings).level;
  const advisory = [
    load.lifting ? '오늘 어깨·팔 운동을 했어요. 강도를 고를 때 참고해 주세요.' : '',
    pitch === 'high' || pitch === 'elevated' || facts.patterns.hardOutings?.some(o => o.daysAgo <= 1 && isHardOuting(o))
      ? '최근 투구량이 많아요. 오늘 팔 상태를 확인해 주세요.' : '',
  ].filter(Boolean).join(' ');

  return {
    todayKey,
    midnight,
    facts,
    plan,
    /** 오늘 상태 한 장(2판 P3, lib/engine/day-state.ts) — 아래 결정이 팔 피로 · 팔 통증 · 오늘 등판을 여기서 읽는다 */
    state,
    /** 오늘 체크인을 남겼는가. 없으면 만들지 않는다 — 운동 일정과 같은 규칙. */
    hasCheckinToday: facts.condition.today != null,
    decision,
    creation,
    equipment, progress, started, continuing, advisory,
    setsToday: load.setsToday,
    recentWork: load.recentWork,
    /**
     * 통증 안내에 사용할 오늘의 자리와 정도.
     */
    armPain,
    /** 오늘 만들어 둔 루틴. 없으면 아직 안 만든 날이다. */
    routine,
    // 생성·취소 화면에서 본 행과 저장 직전에 비교할 버전. 없던 루틴도 null로 구분한다.
    revision: saved ? saved.id + '/' + saved.updatedAt.toISOString() : null,
    savedRow: saved ? { id: saved.id, updatedAt: saved.updatedAt } : null,
    /** 루틴에 넣을 수 있는 것 — 장비·경력을 통과한 암케어 운동 */
    candidates: leveled.pool.filter((ex) =>
      !(decision.kind === 'light' && decision.excludeStrength && armcareTierOf(ex) === '강화') &&
      !(ex.targetMuscles ?? []).some((m) => load.trainedToday.has(m))
    ),
    /** 보이는 암케어 운동 전체 — 오늘 체크한 것을 찾을 때 (장비가 바뀌었어도) */
    library: armcare,
    /** 던진 뒤 어깨 뒤 풀기(POST_THROW_MOBILITY_TITLES 차례) — 보이는 것만, 가진 장비로 할 수 있는 것만 */
    mobility: POST_THROW_MOBILITY_TITLES.flatMap((title) =>
      filterByEquipment(
        library.filter((ex) => ex.title === title),
        available
      ).pool.map((ex) => ({ ...ex, targetMuscles: ex.targetMuscles ?? [] }))
    ),
    /** 장비 하나만 더 있으면 가장 많이 늘어나는 것 */
    bestAddition: usable.bestAddition,
    lastDone,
    doneToday,
    week,
  };
}

export type ArmcareTodayData = Awaited<ReturnType<typeof loadArmcareToday>>;

/**
 * 지금 몸 상태로 보면 권하지 않는 운동인가 — 루틴 목록(app/(app)/training/armcare-section.tsx)
 * 과 따라하기(app/(session)/armcare/play)가 같은 규칙을 쓴다. 예전에는 목록에만 있어서,
 * 목록에는 '권하지 않는 운동'이 붙는데 따라하기는 말없이 그 운동을 시켰다(2026-09-26 검토).
 *
 * 체크인이 없으면 몸 상태를 모르니 표시하지 않는다. 통증인 날은 운동마다 달지 않고
 * 위에 한 번 알린다.
 *   맞춤 루틴  만들 때와 같은 규칙(armcareBlock) — 만든 뒤 몸 상태가 바뀐 것을 잡는다
 *   내 루틴    몸 상태 몫만(bodyStateBlock) — 팔 근력 운동도 보고, 맞춤 루틴의 강도
 *              한도('높음'을 안 넣는 것)는 몸 상태가 아니라 보지 않는다
 */
export function notAdvised(
  data: ArmcareTodayData,
  ex: CachedExercise,
  forMine: boolean
): boolean {
  const decision = forMine ? data.creation : data.decision;
  if (!data.hasCheckinToday || decision.kind === 'rest') return false;
  if (!forMine && decision.excludeStrength && armcareTierOf(ex) === '강화') return true;
  const candidate = { ...ex, targetMuscles: ex.targetMuscles ?? [] };
  const today = data.facts.condition.today;
  return forMine
    ? bodyStateBlock(candidate, decision.kind, today) != null
    : armcareBlock(candidate, decision.kind, today) != null;
}
