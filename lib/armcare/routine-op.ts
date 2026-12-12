import 'server-only';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { armcareGear, missingGear } from '@/lib/armcare/gear';
import { appNow } from '@/lib/clock';
import { withJosa } from '@/lib/korean';
import { loadArmcareToday, type UserForArmcare } from '@/lib/armcare/today';
import {
  ARMCARE_KIND_TEXT,
  ARMCARE_OFF_TEXT,
  fitsRecoveryBudget,
  armcareChoices,
  buildArmcareRoutine,
  tierIssue,
  type ArmcareChoice,
  type ArmcareRoutine,
} from '@/lib/armcare/routine';
import type { TxOp } from '@/lib/tx-op';

type Result = { ok: true } | { error: string };

/** 오늘 루틴 저장 — 받은 tx 로만, 트레이닝 다시 그리기는 커밋 뒤 */
function saveOp(userId: string, date: Date, routine: ArmcareRoutine): TxOp<Result> {
  const plan = routine as unknown as Prisma.InputJsonValue;
  return {
    write: async (tx) => {
      await tx.dailyArmcare.upsert({
        where: { userId_date: { userId, date } },
        create: { userId, date, plan },
        update: { plan },
      });
      return { ok: true };
    },
    after: async () => revalidatePath('/training'),
  };
}

// 이어하기가 아닌 생성 요청은 오늘 누적 부하를 전부 반영한다.
export async function prepareArmcareRoutine(
  user: UserForArmcare,
  input?: { choice?: ArmcareChoice; equipment?: string[]; dateKey?: string } | null
): Promise<TxOp<Result> | { error: string }> {
  const choice = input?.choice;
  if (choice !== 'strength' && choice !== 'light' && choice !== 'recovery' && choice !== 'off') {
    return { error: '강화, 보통, 회복 중 한 단계를 직접 골라 주세요.' };
  }
  const equipment = armcareGear(input?.equipment);
  if (choice !== 'off') {
    const missing = missingGear(choice, equipment);
    if (missing.length) return { error: '오늘 사용할 필수 장비를 확인해 주세요. ' + missing.join(' · ') };
  }
  const today = await loadArmcareToday(user, appNow(), equipment);
  if (input?.dateKey && input.dateKey !== today.todayKey) return { error: '날짜가 바뀌었어요. 오늘 암케어를 다시 열어 주세요.' };

  if (!today.hasCheckinToday) {
    return { error: '오늘 체크인을 먼저 남겨 주세요. 몸 상태를 보고 루틴을 짜요.' };
  }
  if (today.creation.kind === 'rest') {
    return { error: today.creation.reason };
  }

  const recommended = today.creation.kind;
  if (choice !== recommended && !armcareChoices(recommended).some((c) => c === choice)) {
    return { error: '지금 몸 상태로는 고를 수 없는 루틴이에요. 화면을 새로 불러와 주세요.' };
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
    return saveOp(user.id, today.midnight, off);
  }

  const built = buildArmcareRoutine({
    decision: { kind: choice, reason: withJosa(ARMCARE_KIND_TEXT[choice].label, '을/를') + ' 직접 골랐어요.' },
    candidates: today.candidates,
    facts: today.facts,
    lastDone: today.lastDone,
    doneToday: today.doneToday,
    setsToday: today.setsToday,
    recentWork: today.recentWork,
    /* 오늘 체크한 것은 장비 설정이 바뀌었어도 찾아서 남긴다 */
    known: choice === 'recovery' ? [...today.library, ...today.mobility] : today.library,
    previous: today.routine,
    seed: today.routine
      ? `${today.todayKey}:${today.routine.items.map((it) => it.exerciseId).join(',')}`
      : today.todayKey,
    mobility: today.mobility,
  });
  const carriedIds = built.items.filter((it) => today.doneToday.has(it.exerciseId)).map((it) => it.exerciseId);
  const routine: ArmcareRoutine = { ...built, recommended, equipment, carriedIds };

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
  if (issue) return { error: issue };
  return saveOp(user.id, today.midnight, routine);
}
