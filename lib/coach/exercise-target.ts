import 'server-only';
import { z } from 'zod';
import { appNow } from '@/lib/clock';
import { prisma } from '@/lib/prisma';
import { dbDate } from '@/lib/nutrition/days';
import { toDateKey } from '@/lib/pitch-stats';
import { loadTodayCore, type UserForToday } from '@/lib/report/today-data';
import { measuredMinutes } from '@/lib/report/custom-workout';
import { holdsWeight, VOLUME_MAX_SETS } from '@/lib/report/volume';
import { dailyStartPlan } from '@/lib/workout/daily-start-plan';
import {
  TARGET_LIMITS,
  checkTargetInput,
  effectiveOf,
  recommendedOf,
  type TargetValues,
} from '@/lib/workout/target-override';
import { approvedPlanWrite, editableDay } from '@/lib/coach/duration-store';
import { cardCopyOf } from '@/lib/coach/card-copy';
import { offerToken } from '@/lib/coach/workout-offer';
import type { DailyPlan } from '@/lib/report/daily-plan';
import type { FrozenExercise } from '@/lib/workout/session-plan';
import type { TargetRequest, TargetField } from '@/lib/coach/dialogue/target-request';

const keys = ['sets', 'reps', 'kg', 'restSeconds'] as const;
export const requestSchema = z
  .object({
    id: z.string().min(1),
    relative: z.enum(keys).optional(),
    perHand: z.boolean().optional(),
    values: z
      .object({
        sets: z.number().int().optional(),
        reps: z.number().int().optional(),
        kg: z.number().optional(),
        restSeconds: z.number().int().optional(),
      })
      .strict(),
  })
  .strict();
const label = { sets: '세트', reps: '세트당 횟수', kg: '중량', restSeconds: '세트 사이 휴식' };
const unit = { sets: '세트', reps: '회', kg: 'kg', restSeconds: '초' };
const fields = (v: TargetValues) => keys.map((k) => v[k]);
type Core = Awaited<ReturnType<typeof loadTodayCore>>;

// One prescription rule for single edits and atomic bundles. Resolve relative
// values against the unmodified session, including earlier approved targets.
export function buildTargetEdit(
  plan: DailyPlan,
  pick: DailyPlan['picks'][number],
  ex: FrozenExercise,
  request: TargetRequest,
  allowMore: boolean
) {
  const reco = recommendedOf(ex, ex.restSeconds ?? null);
  const prev = pick.coachTarget;
  const before = effectiveOf(reco, prev ?? null);
  const values = { ...request.values };
  if (request.relative) {
    const k = request.relative;
    const from = before[k],
      by = values[k];
    if (from == null || by == null)
      return { refuse: '기준이 되는 목표가 없어요. 원하는 값을 직접 알려 주세요.' };
    values[k] = Math.round((from + by) * 100) / 100;
  }
  if (request.perHand && ex.load?.massBasis !== 'perImplement')
    return { refuse: '이 운동은 한 손 기준으로 중량을 정할 수 없어요.' };
  if (values.kg != null && ex.load?.mode === 'alternative')
    return { refuse: '이 운동은 운동 화면에서 사용할 장비를 먼저 골라 주세요.' };
  if (values.reps != null && (ex.isHold || reco.reps == null))
    return { refuse: '이 운동은 횟수로 목표를 정하지 않아요.' };
  const maxSets = Math.min(pick.timeSetCap ?? VOLUME_MAX_SETS, VOLUME_MAX_SETS);
  if (values.sets != null && (values.sets < 1 || (values.sets > maxSets && values.sets > (before.sets ?? 0))))
    return { refuse: '오늘 이 운동은 1~' + maxSets + '세트로 정할 수 있어요.' };
  if (
    values.restSeconds != null &&
    (values.restSeconds < 0 || values.restSeconds > TARGET_LIMITS.restSeconds)
  )
    return {
      refuse: '세트 사이 휴식은 0초부터 ' + TARGET_LIMITS.restSeconds / 60 + '분까지 정할 수 있어요.',
    };
  if (values.reps != null && (values.reps < 1 || values.reps > TARGET_LIMITS.reps))
    return { refuse: '세트당 횟수는 1~' + TARGET_LIMITS.reps + '회로 정할 수 있어요.' };
  const checked = checkTargetInput({ ...prev, ...values }, ex, reco, { painToday: false });
  if (!checked.ok) return { refuse: checked.error };
  const { sets, reps, kg, restSeconds } = checked.target ?? {};
  const patch = {
    ...(sets != null ? { sets } : {}),
    ...(reps != null ? { reps } : {}),
    ...(kg != null ? { kg } : {}),
    ...(restSeconds != null ? { restSeconds } : {}),
  };
  const after = effectiveOf(reco, patch);
  const changed = keys.filter((k) => before[k] !== after[k]);
  if (
    changed.some((k) => values[k] === undefined) ||
    keys.some((k) => values[k] != null && values[k] !== after[k])
  )
    return { refuse: '요청한 값과 운동 화면의 목표가 달라서 변경하지 않았어요.' };
  const raised = changed.some((k) =>
    k === 'restSeconds' ? (after[k] ?? 0) < (before[k] ?? 0) : (after[k] ?? 0) > (before[k] ?? 0)
  );
  if (
    raised &&
    (!allowMore ||
      holdsWeight(plan) ||
      plan.coachVolume === 'lighter' ||
      plan.coachSetChange?.id === ex.id ||
      (plan.sourceKind === 'custom' && !!plan.loadChange))
  )
    return { refuse: '오늘은 이 운동의 부하를 높이거나 휴식을 줄일 수 없어요.' };
  const show = (k: TargetField, n: number | null) => (n == null ? '미설정' : n + unit[k]);
  const lines = changed.map(
    (k) =>
      label[k] +
      (k === 'kg' && ex.load?.massBasis === 'perImplement' ? '(한 손)' : '') +
      ' · ' +
      show(k, before[k]) +
      ' → ' +
      show(k, after[k])
  );
  const row = { ...pick };
  if (changed.length) {
    if (Object.keys(patch).length) row.coachTarget = { ...patch, at: appNow().toISOString() };
    else delete row.coachTarget;
  }
  return { row, lines, reco, before, after };
}

async function proposal(user: UserForToday, day: string, core: Core | null, request: TargetRequest) {
  const data = await editableDay(user, day, core);
  if (!data.plan) return { refuse: data.refuse };
  const { plan, setup, allowMore } = data;
  const pick = plan.picks.find((p) => p.exerciseId === request.id);
  if (!pick || plan.program || plan.programFallback || plan.unavailable || !plan.sourceKind)
    return { refuse: '오늘 만든 일반 운동에서만 목표를 바꿀 수 있어요.' };
  if (data.core.facts.condition.painToday)
    return { refuse: '오늘 통증 기록이 있어요. 체크인과 운동 목록을 먼저 확인해 주세요.' };
  const frozen = await dailyStartPlan(user.id, data.core, null);
  const ex = frozen?.exercises.find((e) => e.id === request.id);
  if (!ex || ex.programSlot || ex.setTargets?.length)
    return { refuse: '오늘 운동 목록에서 바꿀 종목을 확인해 주세요.' };
  const edit = buildTargetEdit(plan, pick, ex, request, allowMore);
  if (!edit.row) return { refuse: edit.refuse };
  const { row, lines, reco, before, after } = edit;
  if (!lines.length) return { refuse: '이미 요청한 목표로 설정돼 있어요.' };
  const next = { ...plan, picks: plan.picks.map((p) => (p.exerciseId === ex.id ? row : p)) };
  delete next.pitchBackup;
  next.estimatedMinutes = measuredMinutes(next, new Map(data.core.library.map((e) => [e.id, e])));
  if (plan.timeBudget != null && next.estimatedMinutes > plan.timeBudget)
    return {
      refuse:
        '이대로 바꾸면 약 ' +
        next.estimatedMinutes +
        '분이 걸려요. 오늘 정한 ' +
        plan.timeBudget +
        '분을 넘어 원래 목표를 유지했어요.',
    };
  const check = await prisma.dailyCheckin.findUnique({
    where: { userId_date: { userId: user.id, date: dbDate(day) } },
    select: { updatedAt: true },
  });
  // Compare the effective values and the source plan, not the new approval timestamp.
  const token = offerToken([
    user.id,
    day,
    setup,
    check,
    ex.id,
    ex.title,
    ex.load,
    fields(reco),
    fields(before),
    fields(after),
    next.estimatedMinutes,
  ]);
  if (data.core.shownMinutes !== next.estimatedMinutes)
    lines.push('오늘 예상 시간 · ' + data.core.shownMinutes + '분 → ' + next.estimatedMinutes + '분');
  return { next, setup, token, title: ex.title, lines };
}

export async function targetPreview(
  user: UserForToday,
  day: string,
  core: Core | null,
  request: TargetRequest
) {
  const result = await proposal(user, day, core, request);
  if (!result.next) return { refuse: result.refuse };
  return {
    card: {
      tool: 'change_today',
      title: result.title + ' · 오늘 목표 변경',
      lines: result.lines,
      cta: cardCopyOf('ko').cta.apply,
      args: { kind: 'targets', day, request, token: result.token },
    },
  };
}

export async function prepareTargets(user: UserForToday, args: Record<string, unknown>) {
  const now = appNow(),
    day = toDateKey(now),
    request = requestSchema.safeParse(args.request);
  if (args.day !== day || typeof args.token !== 'string' || !request.success) return null;
  const result = await proposal(user, day, await loadTodayCore(user, now), request.data);
  if (!result.next || result.token !== args.token) return null;
  return approvedPlanWrite(user.id, day, result.setup, result.next);
}
