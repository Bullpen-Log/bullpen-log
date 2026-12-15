import 'server-only';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { prisma } from '@/lib/prisma';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { armcareGear, fitRemaining, missingGear } from '@/lib/armcare/gear';
import { appNow } from '@/lib/clock';
import { LOOKBACK_DAYS } from '@/lib/report/gather';
import { withJosa } from '@/lib/korean';
import { loadArmcareToday, nonProgramLogFilter, type UserForArmcare } from '@/lib/armcare/today';
import {
  ARMCARE_KIND_TEXT,
  ARMCARE_OFF_TEXT,
  armcareTierOf, armcareMinutes, fitsRecoveryBudget,
  armcareChoices,
  buildArmcareRoutine,
  tierIssue,
  type ArmcareChoice,
  type ArmcareRoutine,
} from '@/lib/armcare/routine';
import type { TxOp } from '@/lib/tx-op';

type Refusal = { error: string; stale?: true };
type Result = { ok: true } | Refusal;

const CHANGED = { error: '오늘 기록이나 루틴이 바뀌었어요. 단계를 다시 확인해 주세요.', stale: true } as const;

// 생성하는 동안 바뀔 수 있는 원본을 비교한다. 투구 기록은 수정 시각이 없어 실제 값과 삭제도 확인한다.
// 쓰기에서는 요청 캐시나 전역 연결을 쓰지 않고 전달받은 트랜잭션으로만 읽는다.
async function generationInputs(db: Prisma.TransactionClient, userId: string, date: Date) {
  const day = keyOfDbDate(date);
  const recent = { userId, date: { gte: dbDate(shiftDateKey(day, -LOOKBACK_DAYS)), lte: date } };
  const since = dbDate(shiftDateKey(day, -7));
  const [checks, pitches, setup, logs, keepLog] = await Promise.all([
    db.dailyCheckin.findMany({
      where: recent, orderBy: { date: 'asc' },
      select: { id: true, updatedAt: true, condition: true, shoulder: true, elbow: true, wrist: true, armFatigue: true, soreness: true },
    }),
    db.pitchLog.findMany({
      where: recent, orderBy: { id: 'asc' },
      select: { id: true, date: true, pitchCount: true, intensity: true, effortPct: true, sessionType: true },
    }),
    db.dailyTrainingSetup.findUnique({
      where: { userId_date: { userId, date } }, select: { preferredWorkout: true },
    }),
    db.userExerciseLog.findMany({
      where: { userId, completed: true, date: { gte: since, lte: date } },
      orderBy: [{ date: 'asc' }, { exerciseId: 'asc' }],
      select: { date: true, exerciseId: true, setsDone: true, repsDone: true, holdSecondsDone: true, weightKg: true },
    }),
    nonProgramLogFilter(db, userId, since, date),
  ]);
  return JSON.stringify([checks, pitches, setup, logs.filter(keepLog)]);
}

function saveOp(
  userId: string, today: Awaited<ReturnType<typeof loadArmcareToday>>, inputs: string, routine: ArmcareRoutine
): TxOp<Result> {
  const { midnight: date, savedRow, todayKey } = today;
  const plan = routine as unknown as Prisma.InputJsonValue;
  return {
    write: async (tx) => {
      if (toDateKey(appNow()) !== todayKey || await generationInputs(tx, userId, date) !== inputs) return CHANGED;
      // 첫 두 요청이 동시에 도착해도 한 쪽만 삽입한다. 기존 행은 읽었던 버전일 때만 변경한다.
      const result = savedRow
        ? await tx.dailyArmcare.updateMany({ where: { userId, date, ...savedRow }, data: { plan } })
        : await tx.dailyArmcare.createMany({ data: [{ userId, date, plan }], skipDuplicates: true });
      return result.count === 1 ? { ok: true } : CHANGED;
    },
    after: async () => revalidatePath('/training'),
  };
}

// 이어하기가 아닌 생성 요청은 오늘 누적 부하를 전부 반영한다.
export async function prepareArmcareRoutine(
  user: UserForArmcare,
  input?: { choice?: ArmcareChoice; equipment?: string[]; dateKey?: string; revision?: string | null } | null
): Promise<TxOp<Result> | Refusal> {
  const choice = input?.choice;
  if (choice !== 'strength' && choice !== 'light' && choice !== 'recovery' && choice !== 'off') {
    return { error: '강화, 보통, 회복 중 한 단계를 직접 골라 주세요.' };
  }
  const equipment = armcareGear(input?.equipment);
  const now = appNow();
  const inputs = await generationInputs(prisma, user.id, dbDate(toDateKey(now)));
  const today = await loadArmcareToday(user, now, equipment);
  if (input?.revision !== undefined && input.revision !== today.revision) return CHANGED;
  if (input?.dateKey && input.dateKey !== today.todayKey) return { error: '날짜가 바뀌었어요. 오늘 암케어를 다시 열어 주세요.', stale: true };

  if (choice !== 'off') {
    const missing = missingGear(choice === 'strength' && today.continuing ? 'light' : choice, equipment);
    if (missing.length) return { error: '오늘 사용할 필수 장비를 확인해 주세요. ' + missing.join(' · ') };
  } else if (today.started) return { error: '이미 수행한 세트가 있어요. 기존 기록을 확인해 주세요.' };
  if (!today.hasCheckinToday) {
    return { error: '오늘 체크인을 먼저 남겨 주세요. 몸 상태를 보고 루틴을 짜요.', stale: true };
  }
  if (today.creation.kind === 'rest') {
    return { error: today.creation.reason, stale: true };
  }

  const recommended = today.creation.kind;
  if (choice !== recommended && !armcareChoices(recommended).some((c) => c === choice)) {
    return { error: '지금 몸 상태로는 고를 수 없는 루틴이에요. 단계를 다시 확인해 주세요.', stale: true };
  }
  if (choice === 'off') {
    const off: ArmcareRoutine = {
      version: 2,
      kind: recommended,
      reason: ARMCARE_OFF_TEXT.reason,
      notes: [],
      items: [],
      estimatedMinutes: 0,
      recommended,
      off: true,
      equipment,
    };
    return saveOp(user.id, today, inputs, off);
  }

  const built = buildArmcareRoutine({
    decision: { kind: choice, reason: withJosa(ARMCARE_KIND_TEXT[choice].label, '을/를') + ' 직접 골랐어요.' },
    candidates: today.candidates,
    facts: today.facts,
    lastDone: today.lastDone,
    doneToday: today.doneToday,
    setsToday: new Map([...today.setsToday, ...Object.entries(today.progress)]),
    recentWork: today.recentWork,
    /* 오늘 체크한 것은 장비 설정이 바뀌었어도 찾아서 남긴다 */
    known: [...today.library, ...today.mobility],
    previous: today.routine,
    seed: today.routine
      ? `${today.todayKey}:${today.routine.items.map((it) => it.exerciseId).join(',')}`
      : today.todayKey,
    mobility: today.mobility,
  });
  const carriedIds = built.items.filter((it) => today.doneToday.has(it.exerciseId)).map((it) => it.exerciseId);
  const prior = today.routine;
  const total = (items: ArmcareRoutine['items']) => items.reduce((n,i) => n+i.sets,0);
  const budget = today.started && prior ? prior.budget ?? total(prior.items) : total(built.items);
  const byId = new Map([...today.library, ...today.mobility].map(ex => [ex.id,ex]));
  const items = fitRemaining(built.items, new Set(carriedIds), budget, id => {
    const ex = byId.get(id);
    return !!ex && armcareTierOf(ex) === (choice === 'strength' ? '강화' : '보통');
  });
  if (total(items) > budget || Object.keys(today.progress).some(id => !carriedIds.includes(id)))
    return { error: '기존 기록을 유지할 수 없어요. 오늘 루틴을 확인해 주세요.' };
  const remaining = items.filter(it => !today.doneToday.has(it.exerciseId));
  const target = (today.started && prior?.strengthTarget) || (choice === 'strength' ? total(remaining) : 0);
  const routine: ArmcareRoutine = {
    ...built, recommended, equipment, carriedIds, items, budget, generation: crypto.randomUUID(),
    strengthTarget: target, progress: today.progress,
    strengthProgress: Object.fromEntries(Object.entries(prior?.strengthProgress ?? {}).filter(([id]) => today.doneToday.has(id))),
    estimatedMinutes: Math.round(items.reduce((n,it) => n + armcareMinutes(byId.get(it.exerciseId)!, it.sets),0)),
  };

  if (routine.items.length === 0) {
    return { error: '현재 장비와 몸 상태에 맞는 기본 보강이 없어요.' };
  }

  const fresh = new Set(routine.items.filter((it) => !today.doneToday.has(it.exerciseId)).map((it) => it.exerciseId));
  if (choice === 'recovery' && !fresh.size && carriedIds.length) {
    return { error: '오늘 완료한 운동을 반영하면 회복 루틴에 더 넣을 운동이 없어요.' };
  }
  if (choice === 'recovery' && !fitsRecoveryBudget(
    routine.items.reduce((sum, item) => sum + item.sets, 0), routine.estimatedMinutes
  )) {
    return { error: '오늘의 회복 운동량을 모두 채웠어요.' };
  }
  const issue = tierIssue(choice, today.candidates.filter((ex) => fresh.has(ex.id)));
  if (issue && choice === 'strength' && today.continuing && remaining.length === 1 &&
      armcareTierOf(byId.get(remaining[0].exerciseId)!) === '강화') return saveOp(user.id, today, inputs, routine);
  if (issue) return { error: issue };
  return saveOp(user.id, today, inputs, routine);
}
