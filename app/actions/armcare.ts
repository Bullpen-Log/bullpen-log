'use server';

import { appendToOwnedRoutine } from '@/lib/armcare/routine-add';
import { loadMyRoutines } from '@/lib/armcare/my-routines-store';
import { type AddRoutineResult, type RoutineChoice } from '@/lib/armcare/routine-target';
import { appNow } from '@/lib/clock';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/dal';
import { loadArmcareToday, notAdvised } from '@/lib/armcare/today';
import { featureLocks } from '@/lib/feature-locks';
import { toDateKey } from '@/lib/pitch-stats';
import { formatPrescription } from '@/lib/exercise-meta';
import { equipmentLabel } from '@/lib/workout/swap';
import { armcarePlayerItems } from '@/lib/armcare/play-load';
import { armcareSwapPosition, type ArmcareSwapOptions, type ArmcareSwapRequest } from '@/lib/armcare/swap';
import type { PlayerItem } from '@/app/(session)/armcare/play/[id]/armcare-player';
import { pairTitleOf, armcareBlock, armcareMinutes, fitsRecoveryBudget, routineFits, tierIssue, type ArmcareChoice } from '@/lib/armcare/routine';
import { ARMCARE_CATEGORY, areasOf, primaryArea } from '@/lib/armcare/anatomy';
import { visibleExercises } from '@/lib/library-cache';
import {
  isRoutineId,
  type MyRoutineItem,
} from '@/lib/armcare/my-routines';
import { createRoutineOnce, updateRoutine, type RoutineRefused, type RoutineSaved } from '@/lib/armcare/my-routines-save';
import { prepareArmcareRoutine } from '@/lib/armcare/routine-op';
import { runTxOp } from '@/lib/tx-op';

export async function makeArmcareRoutine(
  input?: { choice?: ArmcareChoice; equipment?: string[]; dateKey?: string; revision?: string | null } | null
): Promise<{ ok: true } | { error: string; stale?: true }> {
  const user = await requireUser();
  if (featureLocks(user).training) return { error: '트레이닝 설정을 먼저 마쳐 주세요.' };
  const op = await prepareArmcareRoutine(user, input);
  if ('error' in op) return op;
  return runTxOp(op);
}

/**
 * 오늘 만든 맞춤 루틴을 취소한다(2026-12-01 김민) — 만들기 전으로 돌아가 길이 · 종류를 다시 골라 만든다.
 * 하나라도 체크했으면 취소하지 않는다: 그 체크는 '오늘 루틴에서 한 것'으로 잡혀(트레이닝 목록에서 빼는 체크 · 이번 주 강화) 루틴만 지우면
 * 어긋난다. 그때는 다시 만들기(체크한 운동은 남는다).
 */
export async function cancelArmcareRoutine(input?: { dateKey?: string; revision?: string | null }): Promise<{ ok: true } | { error: string; stale?: true }> {
  const user = await requireUser();
  const today = await loadArmcareToday(user, appNow());
  if ((input?.dateKey !== undefined && input.dateKey !== today.todayKey) ||
      (input?.revision !== undefined && input.revision !== today.revision)) return { error: ROUTINE_CHANGED, stale: true };
  if (!today.savedRow) return { ok: true };
  if (today.routine?.items.some((it) => today.doneToday.has(it.exerciseId))) {
    return { error: '이미 수행한 운동이 있어 취소할 수 없어요. 다시 만들기를 써 주세요.' };
  }
  const removed = await prisma.dailyArmcare.deleteMany({
    where: { userId: user.id, date: today.midnight, ...today.savedRow },
  });
  if (!removed.count) return { error: ROUTINE_CHANGED, stale: true };
  revalidatePath('/training');
  return { ok: true };
}

const ROUTINE_CHANGED = '오늘 루틴이 바뀌었어요. 다시 열어 주세요.';
type ArmcareUser = Awaited<ReturnType<typeof requireUser>>;

/** 그날의 맞춤 루틴을 기준으로 교체할 자리와 지금 가능한 운동을 고른다. */
async function armcareSwapContext(user: ArmcareUser, input: ArmcareSwapRequest, toId?: string) {
  const now = appNow();
  if (
    input?.dateKey !== toDateKey(now) || typeof input.fromId !== 'string' ||
    !Array.isArray(input.planIds) || !input.planIds.every((id) => typeof id === 'string')
  ) return { ok: false as const, error: ROUTINE_CHANGED };

  const today = await loadArmcareToday(user, now);
  const routine = today.routine;
  if (!routine || routine.off || !today.hasCheckinToday || today.decision.kind === 'rest' ||
      !routineFits(routine, today.decision.kind)) {
    return { ok: false as const, error: '지금은 오늘 암케어 루틴을 바꿀 수 없어요.' };
  }
  const ids = routine.items.map((item) => item.exerciseId);
  const position = armcareSwapPosition(ids, input.planIds, input.fromId, toId);
  if (!position) return { ok: false as const, error: ROUTINE_CHANGED };
  if (today.doneToday.has(input.fromId) || (toId != null && today.doneToday.has(toId))) {
    return { ok: false as const, error: '이미 수행한 운동은 바꿀 수 없어요.' };
  }

  const from = today.library.find((ex) => ex.id === input.fromId);
  if (!from) return { ok: false as const, error: '바꿀 수 없는 운동이에요.' };
  const original = routine.items[position.index];
  // 다시 만들기 전에 마친 운동은 새 구성의 단계 비율에 들어가지 않는다.
  const carried = new Set(routine.carriedIds ?? []);
  const remaining = today.library.filter((ex) => ex.id !== from.id && ids.includes(ex.id) && !carried.has(ex.id));
  // 회복은 누적 반올림 오차 없이 교체 뒤 전체 시간을 계산한다. 완료한 세트와 스트레칭도 포함한다.
  const totalSets = routine.items.reduce((sum, item) => sum + item.sets, 0);
  const byId = new Map([...today.library, ...today.mobility].map((ex) => [ex.id, ex]));
  const otherMinutes = routine.kind === 'recovery' && !position.applied
    ? routine.items.reduce((sum, item, i) => {
        if (i === position.index) return sum;
        const ex = byId.get(item.exerciseId);
        return ex ? sum + armcareMinutes(ex, item.sets) : Infinity;
      }, 0)
    : routine.estimatedMinutes - armcareMinutes(from, original.sets);
  const mate = routine.items.find(i => i.exerciseId === original.pair && !today.doneToday.has(i.exerciseId));
  const main = primaryArea(from.targetMuscles)?.key ?? original.area;
  const pool = today.candidates.flatMap((ex) => {
    if (ex.id === input.fromId || today.doneToday.has(ex.id) ||
      (ids.includes(ex.id) && !(position.applied && ex.id === toId)) ||
      notAdvised(today, ex, false) || armcareBlock(ex, routine.kind, today.facts.condition.today)) return [];
    if (!position.applied && routine.kind === 'recovery' &&
        !fitsRecoveryBudget(totalSets, otherMinutes + armcareMinutes(ex, original.sets))) return [];
    if (!position.applied && tierIssue(routine.kind, [...remaining, ex])) return [];
    const areas = areasOf(ex.targetMuscles);
    const area = primaryArea(ex.targetMuscles);
    if (!area) return [];
    const rank = ex.targetMuscles[0] === from.targetMuscles[0] && ex.movementPattern === from.movementPattern ? 0
      : area.key === main ? 1 : areas.some(a => a.key === main) ? 2 : 3;
    return [{ ...ex, area, rank }];
  });
  const ordered = pool.sort((a,b) => a.rank-b.rank);
  const paired = (to: typeof pool[number]) => {
    if (!mate) return;
    const replacement = ordered.find(ex => ex.title === pairTitleOf(to.title));
    if (!replacement || replacement.id === to.id) return;
    if (tierIssue(routine.kind, [...remaining.filter(ex => ex.id !== mate.exerciseId), to, replacement])) return;
    const old = byId.get(mate.exerciseId);
    if (!old || (routine.kind === 'recovery' && !fitsRecoveryBudget(totalSets, otherMinutes +
      armcareMinutes(to, original.sets) - armcareMinutes(old,mate.sets) + armcareMinutes(replacement,mate.sets)))) return;
    return replacement;
  };
  const warning = (to: typeof pool[number], both = false) => {
    const partner = both ? paired(to) : undefined;
    const after = [...remaining.filter(ex => !partner || ex.id !== mate?.exerciseId),to,...(partner ? [partner] : [])];
    const keys = new Set(after.flatMap(ex => areasOf(ex.targetMuscles).map(a => a.key)));
    const lost = areasOf([...from.targetMuscles,...(partner && mate ? byId.get(mate.exerciseId)?.targetMuscles ?? [] : [])])
      .filter(a => !keys.has(a.key));
    return lost.length ? lost.map(a => a.label).join(' · ') + ' 부위가 루틴에서 빠져요.' : undefined;
  };
  return { ok: true as const, today, routine, original, position, from, pool: ordered, otherMinutes, paired, mate, warning, byId };
}

/** 트레이닝 교체의 비슷한 운동 정렬을 암케어 부위 기준으로 사용한다. */
export async function armcareSwapOptions(input: ArmcareSwapRequest): Promise<ArmcareSwapOptions | { error: string }> {
  const user = await requireUser();
  if (featureLocks(user).training) return { error: '트레이닝 설정을 먼저 마쳐 주세요.' };
  const context = await armcareSwapContext(user, input);
  if (!context.ok) return { error: context.error };
  const { original, pool, paired, warning } = context;
  const similar = pool.filter(ex => ex.rank < 3).map(ex => ({
    id: ex.id,
    reason: [ex.area.label, ['같은 주 근육과 동작', '같은 주 부위', '같은 부위를 보조로 사용'][ex.rank]].join(' · '),
  }));
  return {
    picks: pool.map((ex) => ({
      id: ex.id,
      title: ex.title,
      area: ex.area.label,
      mateTitle: paired(ex)?.title,
      warning: warning(ex) ?? warning(ex, true),
      equipment: equipmentLabel(ex.equipment, ex.id),
      prescription: formatPrescription({ ...ex, sets: original.sets }),
    })),
    similar,
  };
}

/** 교체 직전에 조건을 다시 보고, 그동안 다시 만든 루틴을 덮어쓰지 않는다. */
export async function replaceArmcareExercise(input: ArmcareSwapRequest & { toId: string }): Promise<{ item: PlayerItem; mate?: PlayerItem } | { error: string }> {
  const user = await requireUser();
  if (featureLocks(user).training) return { error: '트레이닝 설정을 먼저 마쳐 주세요.' };
  if (typeof input?.toId !== 'string' || !input.toId || input.toId === input.fromId) return { error: '바꿀 운동을 골라 주세요.' };
  const context = await armcareSwapContext(user, input, input.toId);
  if (!context.ok) return { error: context.error };
  const { today, routine, original, position, from, pool, otherMinutes } = context;
  const to = pool.find((ex) => ex.id === input.toId);
  if (!to) return { error: '지금 루틴에 넣을 수 없는 운동이에요.' };

  const mate = context.mate;
  const partner = input.withMate && mate ? context.paired(to) : undefined;
  if (input.withMate && (!partner || !mate)) return { error: ROUTINE_CHANGED };
  const role = position.index < routine.items.findIndex(i => i.exerciseId === original.pair) ? 'first' : 'second';
  const [item, second] = await armcarePlayerItems([
    { exercise: to, sets: original.sets, doneBefore: false, unsafe: false, pair: partner ? role : undefined },
    ...(partner && mate ? [{ exercise: partner, sets: mate.sets, doneBefore: false, unsafe: false,
      pair: role === 'first' ? 'second' as const : 'first' as const }] : []),
  ]);
  if (position.applied) return { item };
  const items = routine.items.map(({ pair, ...entry }, index) =>
    index === position.index
      ? { ...entry, exerciseId: to.id, area: to.area.key, ...(partner ? { pair: partner.id } : {}) }
      : partner && mate && entry.exerciseId === mate.exerciseId
        ? { ...entry, exerciseId: partner.id, area: partner.area.key, pair: to.id }
        : pair && pair !== original.exerciseId ? { ...entry, pair } : entry);
  const adjustment = partner && mate ? armcareMinutes(partner, mate.sets) - armcareMinutes(context.byId.get(mate.exerciseId)!,mate.sets) : 0;
  const estimatedMinutes = Math.max(1, Math.round(otherMinutes + armcareMinutes(to, original.sets) + adjustment));
  const carriedAfterSwap = new Set(routine.carriedIds ?? []);
  carriedAfterSwap.delete(from.id);
  const result = await prisma.dailyArmcare.updateMany({
    where: { userId: user.id, date: today.midnight, plan: { equals: routine as unknown as Prisma.InputJsonValue } },
    data: { plan: { ...routine, carriedIds: [...carriedAfterSwap], items, estimatedMinutes } as unknown as Prisma.InputJsonValue },
  });
  if (result.count === 0) return { error: ROUTINE_CHANGED };
  revalidatePath('/training');
  return { item, ...(second ? { mate: second } : {}) };
}

/* ── 내 루틴 ─────────────────────────────────────────────────────────── */

/** 담을 수 있는 운동 — 보이는 암케어 운동. 숨긴 것과 다른 카테고리는 못 담는다 */
async function armcareIds(): Promise<Map<string, { sets: number | null }>> {
  const all = await visibleExercises();
  return new Map(
    all
      .filter((ex) => ex.category === ARMCARE_CATEGORY)
      .map((ex) => [ex.id, { sets: ex.sets }])
  );
}

/**
 * 내 루틴을 저장한다 — id 가 있으면 고치고, 없으면 새로 만든다(웹 화면 · 옛 앱). 새 앱의 새 루틴은 createMyArmcareRoutine(같은 시도 key).
 *
 * 규칙은 lib/armcare/my-routines.ts, DB 일은 lib/armcare/my-routines-save.ts 한 곳에 있다(만들기 화면도 같은 규칙을 본다).
 * 여기서는 누구인지와 담을 수 있는 운동(보이는 암케어)만 넘긴다. error 는 쓰지 않은 것이 확정된 거절이다(code 로 까닭을 가른다).
 */
export async function saveMyArmcareRoutine(input: {
  id?: string | null;
  name: string;
  items: MyRoutineItem[];
}): Promise<RoutineSaved | RoutineRefused> {
  const user = await requireUser();
  const known = new Set((await armcareIds()).keys());
  /* id 없는 옛 만들기는 이번 요청에만 쓰는 key — 답이 끊겨 다시 누르면 새 key 라 하나 더 생길 수 있다(옛 화면의 한계, 새 앱은 key 를 정해 보낸다) */
  const res = input.id
    ? await updateRoutine(prisma, user.id, input.id, input, known)
    : await createRoutineOnce(prisma, user.id, randomUUID(), input, known);
  if ('ok' in res) revalidatePath('/training', 'layout');
  return res;
}

/**
 * 새 루틴을 한 번만 만든다(2026-10-31 앱 루틴 만들기) — key 는 앱이 그 초안을 열 때 정해 둔 새 루틴 id. 같은 key 를 다시 보내면(결과 확인 ·
 * 연타 · 답이 끊긴 뒤) 이미 만든 그 루틴을 돌려준다. 남의 key 는 거절한다(있는지도 알리지 않는다).
 */
export async function createMyArmcareRoutine(input: {
  key: string;
  name: string;
  items: MyRoutineItem[];
}): Promise<RoutineSaved | RoutineRefused> {
  const user = await requireUser();
  const known = new Set((await armcareIds()).keys());
  const res = await createRoutineOnce(prisma, user.id, input?.key, { name: input?.name, items: input?.items }, known);
  if ('ok' in res) revalidatePath('/training', 'layout');
  return res;
}

/** 내 루틴을 지운다. 체크해 둔 운동 기록은 그대로 남는다(기록은 운동 기록 표에 있다). */
export async function deleteMyArmcareRoutine(
  id: string
): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (!isRoutineId(id)) return { error: '잘못된 요청이에요.' };
  const res = await prisma.userArmcareRoutine.deleteMany({
    where: { id, userId: user.id },
  });
  if (res.count === 0) return { error: '루틴을 찾을 수 없어요.' };
  revalidatePath('/training', 'layout');
  return { ok: true };
}

/**
 * 부위별 보강에서 운동 하나를 내 루틴 끝에 담는다.
 *
 * 이미 담겨 있으면 그대로 두고 알린다(두 번 담기지 않게). 세트는 그 운동에 적힌
 * 처방을 따른다 — 만들기 화면에서 바꿀 수 있다.
 */
/** Raw membership includes hidden exercises; reading does not mutate the routine. */
export async function loadMyArmcareTargets(): Promise<RoutineChoice[]> {
  const user = await requireUser();
  return (await loadMyRoutines(user.id)).map((r) => ({ id: r.id, name: r.name, exerciseIds: r.items.map((it) => it.exerciseId) }));
}

export async function addToMyArmcareRoutine(routineId: string, exerciseId: string): Promise<AddRoutineResult> {
  const user = await requireUser();
  if (!isRoutineId(routineId) || !isRoutineId(exerciseId)) return { code: 'invalid', error: '잘못된 요청이에요.' };
  const exercise = (await armcareIds()).get(exerciseId);
  if (!exercise) return { code: 'exercise', error: '담을 수 없는 운동이에요.' };
  const result = await appendToOwnedRoutine(prisma, user.id, routineId, exerciseId, exercise.sets, appNow);
  if ('ok' in result && result.added) revalidatePath('/training', 'layout');
  return result;
}
