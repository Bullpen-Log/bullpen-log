'use server';

import { forSummary, gateRows, planContextOf } from '@/lib/workout/load/plan-gate';
import { currentContracts, readSetLoads } from '@/lib/workout/load/server';
import { readFrozenPlan } from '@/lib/workout/session-plan';
import { MY_ROUTINE_SETS_MAX } from '@/lib/armcare/my-routines';
import { ARMCARE_CATEGORY } from '@/lib/armcare/anatomy';
import type { Prisma } from '@prisma/client';
import { readArmcareRoutine, isPostThrowMobility } from '@/lib/armcare/routine';
import { allowFeature } from '@/lib/release-gate';
import { appNow } from '@/lib/clock';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/dal';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { summarizeSets } from '@/lib/workout/summarize';

/**
 * 며칠 전 것까지 고칠 수 있는가.
 *
 * 일주일이면 무엇을 했는지는 기억한다. 그보다 오래되면 기억이 아니라 짐작이
 * 되고, 짐작으로 채운 기록은 부하 지수를 흐린다.
 */
const BACKFILL_DAYS = 7;

/** 0보다 큰 수만 받는다. 빈칸이나 이상한 값은 '안 적음'으로 본다. */
function positiveNumber(value: unknown, max: number, step = 1): number | null {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return null;
  const snapped = Math.round(n / step) * step;
  // 0.1 + 0.2 같은 자리 오차를 없앤다
  const clean = Math.round(snapped * 100) / 100;
  return clean >= step && clean <= max ? clean : null;
}

/**
 * 그 운동을 했는지 표시한다. '했다/안 했다'만이다.
 *
 * 세트·횟수·무게는 여기서 안 받는다. 실시간 운동(/workout/run)에서 세트를
 * 남길 때마다 들어가고, 운동을 마치면 그 값이 이 줄에 그대로 쓰인다
 * (app/actions/workout.ts 의 finishWorkout). 이 표시는 앱 없이 한 운동이나
 * 체크를 깜빡한 날을 나중에 채우는 자리다 — 그때 몇 kg 들었는지를 지금 적게
 * 하면 그 숫자를 믿을 수가 없으니 아예 묻지 않는다.
 *
 * 날짜는 서버에서 정한다 — 기기 시계를 믿으면 어제 칸에 오늘 기록이
 * 들어가거나 같은 운동이 두 번 저장될 수 있다.
 */
export async function setExerciseDone(
  exerciseId: string,
  done: boolean,
  /**
   * 어느 날 것인가 (YYYY-MM-DD). 안 주면 오늘.
   *
   * 지난 날짜를 받는 이유는 하나다 — 운동은 했는데 체크를 깜빡하는 일이
   * 흔하고, 그러면 그 기록이 영영 안 들어간다. 부하 지수도 낮게 나오고,
   * '오래 안 한 것부터' 고르는 규칙도 그 운동을 안 한 것으로 본다.
   */
  dateKey?: string
): Promise<{ ok: true } | { error: string }> {
  allowFeature('training');
  const user = await requireUser();
  const res = await saveDone(user.id, exerciseId, done, dateKey);
  if ('error' in res) return res;
  revalidatePath('/today');
  revalidatePath('/training');
  return res;
}

/**
 * 따라하기의 체크 — setExerciseDone 과 같은 기록을 남기되 화면을 다시 그리지 않는다.
 *
 * 서버 함수에서 revalidatePath 를 부르면 Next 가 지금 보고 있는 화면을 통째로 다시
 * 그려 응답에 싣는다(경로가 달라도 — next 16.3 의 revalidate.js). 따라하기는 운동을
 * 마칠 때마다 체크를 남기는데, 그때마다 따라하기 화면 전체(쿼리 예닐곱 개)를 다시
 * 그리고 버렸다. 다시 그리다 통증 체크인이나 지운 루틴을 만나면 도중에 목록으로
 * 튕기기도 했다(2026-09-27 검토). 목록·홈은 따라하기를 마칠 때 한 번 새로 그린다
 * (refreshTrainingLists) — 실시간 운동의 세트 저장과 같은 방식이다(app/actions/workout.ts).
 */
export async function markExerciseDone(
  exerciseId: string,
  dateKey: string,
  setsDone?: number | null,
  generation?: string
): Promise<{ ok: true } | { error: string }> {
  allowFeature('training');
  const user = await requireUser();
  if (setsDone != null && (!Number.isInteger(setsDone) || setsDone < 1 || setsDone > MY_ROUTINE_SETS_MAX))
    return { error: '완료한 세트 수를 확인해 주세요.' };
  return saveDone(user.id, exerciseId, true, dateKey, setsDone, generation);
}

/** 따라하기를 마쳤다 — 조용히 남긴 체크가 목록·홈에 보이게 한 번 새로 그린다 */
export async function refreshTrainingLists(): Promise<void> {
  allowFeature('training');
  await requireUser();
  revalidatePath('/today');
  revalidatePath('/training');
}

async function saveDone(
  userId: string,
  exerciseId: string,
  done: boolean,
  dateKey?: string,
  playerSets?: number | null,
  generation?: string
): Promise<{ ok: true } | { error: string }> {
  if (typeof exerciseId !== 'string' || !exerciseId) {
    return { error: '잘못된 요청이에요.' };
  }

  const exercise = await prisma.exerciseVideo.findUnique({
    where: { id: exerciseId },
    select: { id: true, category: true, title: true },
  });
  if (!exercise) return { error: '운동을 찾을 수 없어요.' };

  const todayKey = toDateKey(appNow());
  const target = dateKey ?? todayKey;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) {
    return { error: '날짜가 올바르지 않아요.' };
  }
  if (target > todayKey) {
    return { error: '아직 오지 않은 날짜에는 남길 수 없어요.' };
  }
  if (target < shiftDateKey(todayKey, -BACKFILL_DAYS)) {
    return {
      error: `${BACKFILL_DAYS}일이 지난 기록은 고칠 수 없어요.`,
    };
  }
  const date = new Date(`${target}T00:00:00.000Z`);
  const key = { userId, exerciseId, date };

  // 같은 날 같은 운동은 누적값으로 재전송한다. 한 루틴의 세트를 다른 루틴에 더하지 않는다.
  if (generation && done && playerSets != null) {
    return prisma.$transaction(async tx => {
      const row = await tx.dailyArmcare.findUnique({ where: { userId_date: { userId, date } } });
      const plan = readArmcareRoutine(row?.plan);
      const planned = plan?.items.find(it => it.exerciseId === exerciseId);
      if (!row || !plan || (plan.generation ?? row.id) !== generation || !planned || playerSets > planned.sets)
        return { error: '루틴이 바뀌었어요. 오늘 기록을 다시 확인해 주세요.' };
      const progress = { ...plan.progress };
      const strengthProgress = { ...plan.strengthProgress };
      const prior = await tx.userExerciseLog.findUnique({ where: { userId_exerciseId_date: key } });
      const count = Math.max(playerSets, prior?.completed ? progress[exerciseId] ?? 0 : 0);
      progress[exerciseId] = count;
      if (plan.kind === 'strength' && !plan.carriedIds?.includes(exerciseId)) strengthProgress[exerciseId] = count;
      const result = await tx.dailyArmcare.updateMany({
        where: { id: row.id, userId, updatedAt: row.updatedAt },
        data: { plan: { ...plan, progress, strengthProgress } as unknown as Prisma.InputJsonValue },
      });
      if (!result.count) throw new Error('Armcare progress changed');
      await tx.userExerciseLog.upsert({
        where: { userId_exerciseId_date: key },
        create: { ...key, completed: true, setsDone: count },
        update: { completed: true, setsDone: Math.max(count, prior?.setsDone ?? 0) },
      });
      return { ok: true as const };
    });
  }

  if (done) {
    /*
     * 숫자는 그날 실시간 운동에서 남긴 세트에서 다시 셈한다.
     *
     * 체크를 끄면 줄이 통째로 지워진다(아래). 운동을 마친 뒤 체크를 잘못 눌러
     * 껐다 켜면, 줄이 빈 채로 다시 생겨 그날 남긴 세트·횟수·무게가 기록에서
     * 사라졌다. 세트 줄(UserExerciseSet)은 체크와 상관없이 남아 있으므로
     * 거기서 운동을 마칠 때와 같은 함수로 다시 접는다 — 세트가 진실이고,
     * 요약은 거기서 계산한다 (lib/workout/summarize.ts).
     *
     * 세트가 없으면(앱 없이 한 운동) '했다'만 남기고, 이미 있는 숫자는
     * 건드리지 않는다.
     */
    const session = await prisma.trainingSession.findUnique({
      where: { userId_date: { userId, date } },
      select: { id: true, plan: true },
    });
    const raw = session
      ? await prisma.userExerciseSet.findMany({
          where: { sessionId: session.id, exerciseId },
          select: { id: true, exerciseId: true, weightKg: true, reps: true, holdSeconds: true },
        })
      : [];
    /* EX-LOAD01 — 요약의 kg 은 읽기 관문을 지난 보일 무게만(close-stale summaryWrites 와 같은 규칙) */
    const [snapshots, current] = await Promise.all([readSetLoads(raw.map((r) => r.id)), currentContracts([exerciseId])]);
    const rows = forSummary(gateRows(raw, planContextOf(readFrozenPlan(session?.plan)?.exercises, current), snapshots));
    const [summary] = summarizeSets(rows);
    const amounts = summary
      ? {
          setsDone: summary.setsDone,
          repsDone: summary.repsDone,
          holdSecondsDone: summary.holdSecondsDone,
          weightKg: summary.weightKg,
        }
      : {};

    // 실시간 웨이트의 상세 기록을 우선한다. 뒤늦은 재전송은 이미 적힌 세트 수를 덮지 않는다.
    const confirmed = !summary && playerSets != null &&
      (exercise.category === ARMCARE_CATEGORY || isPostThrowMobility(exercise)) ? playerSets : null;
    const saved = await prisma.userExerciseLog.upsert({
      where: { userId_exerciseId_date: key },
      create: { ...key, completed: true, setsDone: confirmed, ...amounts },
      update: { completed: true, ...amounts },
      select: { setsDone: true },
    });
    if (confirmed != null && (saved.setsDone ?? 0) < confirmed) {
      await prisma.userExerciseLog.updateMany({
        where: { ...key, completed: true, OR: [{ setsDone: null }, { setsDone: { lt: confirmed } }] },
        data: { setsDone: confirmed },
      });
    }
  } else {
    // 취소는 흔적을 남기지 않는다 — "안 했다"와 "표시를 지웠다"를 구분할 필요가 없다.
    await prisma.userExerciseLog.deleteMany({ where: key });
  }
  return { ok: true };
}

/**
 * 오늘 운동이 어땠는지 — 하루에 하나.
 *
 * 세트·횟수는 운동마다 다르지만 "얼마나 힘들었나"는 하루에 하나면 된다.
 * 운동 열 개에 강도를 열 번 적게 하면 아무도 안 적는다.
 */
export async function saveTrainingNote(
  intensity: unknown,
  memo: unknown,
  /**
   * 어느 날의 강도인가. 안 주면 오늘.
   *
   * 운동 세션이 이 값을 넘긴다. 세션은 시작할 때 날짜를 얼려 두고 세트도 그
   * 날짜로 남기는데, 강도만 '지금 날짜'로 넣으면 자정을 넘긴 운동에서 세트는
   * 어제, 강도는 오늘로 갈린다. 부하 계산은 둘을 날짜로 짝지으므로
   * (lib/training-load.ts), 그러면 실제로 운동한 날의 강도가 비어 '추정'으로
   * 빠진다.
   */
  dateKey?: string
): Promise<{ ok: true } | { error: string }> {
  allowFeature('training');
  const user = await requireUser();

  const value = positiveNumber(intensity, 10);
  if (value == null) return { error: '운동 강도를 1~10 중에서 골라 주세요.' };

  const text = typeof memo === 'string' ? memo.trim().slice(0, 1000) : '';
  /* 화면이 준 날(자정을 넘겨 저장해도 그 목록의 날) — 체크(saveDone)와 같은 선으로 본다: 앞날 · 7일 넘은 날은 안 받는다 */
  const todayKey = toDateKey(appNow());
  const key = dateKey ?? todayKey;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key > todayKey) {
    return { error: '날짜가 올바르지 않아요.' };
  }
  if (key < shiftDateKey(todayKey, -BACKFILL_DAYS)) {
    return { error: `${BACKFILL_DAYS}일이 지난 기록은 고칠 수 없어요.` };
  }
  const date = new Date(`${key}T00:00:00.000Z`);

  await prisma.dailyTrainingNote.upsert({
    where: { userId_date: { userId: user.id, date } },
    create: { userId: user.id, date, intensity: value, memo: text || null },
    update: { intensity: value, memo: text || null },
  });

  revalidatePath('/today');
  revalidatePath('/training');
  return { ok: true };
}
