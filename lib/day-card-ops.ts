import 'server-only';
import { revalidatePath } from 'next/cache';
import { NO_WORKOUT_KIND, normalizePreferredParts, parseThrowPlan, pickWorkoutKind, validateCheckinDate } from '@/lib/checkin';
import { availableParts } from '@/lib/report/today-pick';
import { goalForUnchosen, validFocus } from '@/lib/report/personalize';
import { visibleExercises } from '@/lib/library-cache';
import type { SavedTodayPrefs } from '@/lib/training/today-plan';
import type { TxOp } from '@/lib/tx-op';

/**
 * 탭 카드 둘(트레이닝 · 투구 기록)의 저장을 쓰기 하나로(2026-12-11 COACH-AUDIT-FIX 11) — 탭 카드(app/actions/day-cards.ts)와 코치 카드
 * (lib/coach/card-ops.ts · assist.ts)가 같은 검사 · 같은 쓰기를 쓴다. 검사는 준비에서, 쓰기는 받은 tx 로만, 화면 다시 그리기는 커밋 뒤.
 */

export type DayCardResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      /** 오늘 체크인이 없어 저장할 자리가 없다 — 카드가 '체크인하기'를 보인다 */
      needCheckin?: boolean;
    };

export const BAD_DATE = {
  ok: false,
  error: '날짜가 올바르지 않아요. 새로고침한 뒤 다시 해 주세요.',
} as const;

const dayOf = (dateKey: string) => new Date(`${dateKey}T00:00:00.000Z`);

/** 트레이닝 카드 답을 저장한 뒤 */
async function afterTrainingPrefs(): Promise<void> {
  revalidatePath('/training');
  revalidatePath('/today');
  revalidatePath('/');
}

/**
 * 트레이닝 탭 — 오늘 하고 싶은 운동 종류 · 부위(app/actions/day-cards.ts saveTrainingPrefs 의 규칙 그대로). saved 는 저장할 값(없애기면 null) —
 * 코치 카드가 같은 트랜잭션에서 오늘 운동을 다시 짤 때 이 값을 저장한 것처럼 읽는다(lib/training/today-plan.ts opts.prefs).
 */
export async function prepareTrainingPrefs(
  userId: string,
  input: { date: string; workout: string | null; parts: string[]; focus?: string | null; clear?: boolean }
): Promise<(TxOp<DayCardResult> & { saved: SavedTodayPrefs | null }) | typeof BAD_DATE> {
  if (typeof input.date !== 'string' || !validateCheckinDate(input.date)) return BAD_DATE;
  const date = dayOf(input.date);
  if (input.clear === true) {
    return {
      saved: null,
      write: async (tx) => {
        await tx.dailyTrainingSetup.updateMany({
          where: { userId, date },
          data: { preferredWorkout: null, preferredParts: [] },
        });
        return { ok: true };
      },
      after: afterTrainingPrefs,
    };
  }
  const library = await visibleExercises();
  const workout = pickWorkoutKind(input.workout);
  const parts = normalizePreferredParts(Array.isArray(input.parts) ? input.parts.map(String) : [], availableParts(library));
  const focus = validFocus(goalForUnchosen(workout), typeof input.focus === 'string' ? input.focus : null);
  const saved: SavedTodayPrefs = {
    preferredWorkout: workout ?? NO_WORKOUT_KIND,
    preferredParts: workout === '회복' || !focus ? parts : [focus, ...parts],
  };
  return {
    saved,
    write: async (tx) => {
      await tx.dailyTrainingSetup.upsert({
        where: { userId_date: { userId, date } },
        update: saved,
        create: { userId, date, availableEquipment: [], ...saved },
      });
      return { ok: true };
    },
    after: afterTrainingPrefs,
  };
}

/**
 * 투구 기록 탭 — 오늘 던지는 일정(app/actions/day-cards.ts setThrowPlan 의 규칙 그대로). 체크인 줄이 없으면 쓰지 않고 '먼저 체크인'(needCheckin) —
 * 그 판정은 커밋 때 tx 로 한다(조건부 갱신의 줄 수).
 */
export function prepareThrowPlan(userId: string, input: { date: string; plan: string | null }): TxOp<DayCardResult> | typeof BAD_DATE {
  if (typeof input.date !== 'string' || !validateCheckinDate(input.date)) return BAD_DATE;
  const plan = parseThrowPlan(input.plan);
  const date = dayOf(input.date);
  return {
    write: async (tx) => {
      const updated = await tx.dailyCheckin.updateMany({ where: { userId, date }, data: { throwPlan: plan } });
      if (updated.count === 0) return { ok: false, needCheckin: true, error: '오늘 체크인을 먼저 남기면 저장돼요.' };
      return { ok: true };
    },
    after: async () => {
      revalidatePath('/videos');
      revalidatePath('/training');
      revalidatePath('/today');
      revalidatePath('/nutrition');
      revalidatePath('/', 'layout');
    },
  };
}
