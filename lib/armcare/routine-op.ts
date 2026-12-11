import 'server-only';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { appNow } from '@/lib/clock';
import { withJosa } from '@/lib/korean';
import { loadArmcareToday, type UserForArmcare } from '@/lib/armcare/today';
import {
  ARMCARE_KIND_TEXT,
  ARMCARE_OFF_TEXT,
  armcareChoices,
  buildArmcareRoutine,
  type ArmcareChoice,
  type ArmcareLength,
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

/**
 * 오늘의 암케어를 만들 준비(app/actions/armcare.ts makeArmcareRoutine · 코치 카드가 같이 쓴다, 2026-12-11 COACH-AUDIT-FIX 11) — 읽기 · 계산 · 검사만,
 * 쓰기는 write(tx), 화면 다시 그리기는 after. 처음 만들 때와 '다시 만들기'가 같은 동작이다.
 *
 * 운동 일정과 같은 규칙을 지킨다(app/actions/training-setup.ts).
 *   - 오늘 체크인이 있어야 만든다. 몸 상태를 모른 채 짜면 통증이 있어도 못 멈춘다.
 *   - 통증인 날은 만들지 않는다. 화면이 쉬라고 말한다.
 *
 * 다시 만들면 순서를 섞는 씨앗에 지금 목록을 넣는다. 날짜만 씨앗으로 쓰면 같은
 * 날에는 몇 번을 눌러도 똑같은 루틴이 나와, 누른 보람이 없다.
 *
 * choice(2026-11-24) — 권한 것 대신 고른 것. 권한 것보다 가벼운 쪽만 받는다(armcareChoices). 안 주면 권한 대로(옛 화면 · 옛 앱).
 * 'off' 는 쉬는 날로 남긴다(루틴 없음 — 다시 고르면 바뀐다).
 * length(2026-11-24) — 'quick' 이면 짧게(앞 자리만, lib/armcare/routine.ts QUICK_SLOTS). 안 주면 보통.
 */
export async function prepareArmcareRoutine(
  user: UserForArmcare,
  input?: { choice?: ArmcareChoice; length?: ArmcareLength } | null
): Promise<TxOp<Result> | { error: string }> {
  const today = await loadArmcareToday(user, appNow());

  if (!today.hasCheckinToday) {
    return { error: '오늘 체크인을 먼저 남겨 주세요. 몸 상태를 보고 루틴을 짜요.' };
  }
  if (today.decision.kind === 'rest') {
    return { error: '통증이 기록된 날은 암케어도 쉬어요.' };
  }
  /* 재활 중에는 맞춤 루틴 자리에 오늘 재활이 선다(재활 2편, lib/armcare/today.ts) — 루틴을 따로 짜지 않는다 */
  if (today.rehab) {
    return { error: '재활 중에는 맞춤 루틴 대신 오늘 재활을 해요.' };
  }

  const recommended = today.decision.kind;
  const choice = input?.choice ?? recommended;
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
    };
    return saveOp(user.id, today.midnight, off);
  }
  const chosen = choice !== recommended;

  const built = buildArmcareRoutine({
    decision: chosen
      ? { kind: choice, reason: `${withJosa(ARMCARE_KIND_TEXT[choice].label, '을/를')} 직접 골랐어요.` }
      : today.decision,
    candidates: today.candidates,
    facts: today.facts,
    lastDone: today.lastDone,
    doneToday: today.doneToday,
    /* 오늘 체크한 것은 장비 설정이 바뀌었어도 찾아서 남긴다 */
    known: today.library,
    previous: today.routine,
    seed: today.routine
      ? `${today.todayKey}:${today.routine.items.map((it) => it.exerciseId).join(',')}`
      : today.todayKey,
    /* 통증 루틴의 아픈 자리 — 오늘 '통증'인 관절의 것만(lib/armcare/today.ts) */
    painSpots: today.armPain?.spots ?? [],
    length: input?.length === 'quick' ? 'quick' : 'full',
    mobility: today.mobility,
  });
  const routine: ArmcareRoutine = chosen ? { ...built, recommended } : built;

  if (routine.items.length === 0) {
    return {
      error:
        today.decision.kind === 'pain'
          ? '아픈 날에 할 만한 가벼운 암케어 운동이 없어요. 오늘은 팔을 쉬어 주세요.'
          : today.decision.reason.includes('이미 수행') ? '오늘 어깨·팔 운동을 이미 했어요. 보강을 더 채우지 않아도 돼요.' : '현재 장비와 몸 상태에 맞는 기본 보강이 없어요.',
    };
  }

  return saveOp(user.id, today.midnight, routine);
}

