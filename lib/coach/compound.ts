import 'server-only';
import { formatPrescription } from '@/lib/exercise-meta';
import { planPrescription } from '@/lib/report/volume';
import { arrange, structurePicks, replacementOrder } from '@/lib/coach/structure';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { dbDate } from '@/lib/nutrition/days';
import { toDateKey } from '@/lib/pitch-stats';
import { loadTodayCore, type UserForToday } from '@/lib/report/today-data';
import { withSwaps } from '@/lib/report/plan-swaps';
import { measuredMinutes } from '@/lib/report/custom-workout';
import { dailyStartPlan } from '@/lib/workout/daily-start-plan';
import { buildTargetEdit, requestSchema } from '@/lib/coach/exercise-target';
import { orderedWorkout, fitDuration } from '@/lib/coach/duration';
import { approvedPlanWrite, editableDay } from '@/lib/coach/duration-store';
import { offerToken } from '@/lib/coach/workout-offer';
import type { CompoundRequest } from '@/lib/coach/dialogue/compound-request';

const schema = z
  .object({
    structure: z
      .object({
        insert: z.array(z.object({ id: z.string(), from: z.string().optional() }).strict()).max(8),
        moves: z
          .array(
            z
              .object({ id: z.string(), anchor: z.string(), position: z.enum(['before', 'after', 'swap']) })
              .strict()
          )
          .max(8),
      })
      .strict()
      .optional(),
    targets: z.array(requestSchema),
    remove: z.array(z.string()),
    keep: z.array(z.string()),
    minutes: z.number().int().min(1).max(1440).optional(),
  })
  .strict();
type Core = Awaited<ReturnType<typeof loadTodayCore>>;
const unavailable = '오늘 운동 목록이 바뀌었어요. 지금 목록에서 종목을 다시 확인해 주세요.';

async function bundle(user: UserForToday, day: string, input: Core | null, request: CompoundRequest) {
  const data = await editableDay(user, day, input);
  if (!data.plan) return { refuse: data.refuse };
  const { plan, core, setup, allowMore } = data;
  if (plan.program || plan.programFallback || plan.unavailable || !plan.theme || !plan.sourceKind)
    return { refuse: '시작 전 일반 운동에서만 여러 항목을 함께 바꿀 수 있어요.' };
  if (core.facts.condition.painToday)
    return { refuse: '오늘 통증 기록이 있어요. 체크인과 운동 목록을 먼저 확인해 주세요.' };
  const lib = new Map(core.library.map((ex) => [ex.id, ex]));
  const workout = orderedWorkout(plan, lib);
  if (!workout) return { refuse: unavailable };
  const original = new Map(plan.picks.map((p) => [p.exerciseId, p]));
  const structure = request.structure ?? { insert: [], moves: [] };
  const incoming = structure.insert.map((x) => x.id);
  const outgoing = [...request.remove, ...structure.insert.flatMap((x) => (x.from ? [x.from] : []))];
  const removed = new Set(outgoing);
  const targetIds = new Set(request.targets.map((t) => t.id));
  const locked = new Set([
    ...targetIds,
    ...request.keep,
    ...incoming,
    ...structure.moves.flatMap((x) => [x.id, x.anchor]),
  ]);
  if (
    removed.size !== outgoing.length ||
    targetIds.size !== request.targets.length ||
    [...locked].some((id) => removed.has(id)) ||
    [...locked, ...removed].some((id) => !original.has(id) && !incoming.includes(id))
  )
    return { refuse: unavailable };
  if (removed.has(workout.main.ex.id) || plan.pinned?.ids.some((id) => removed.has(id)))
    return { refuse: '메인 운동과 고정한 운동을 남겨야 해요. 다른 변경도 아직 적용하지 않았어요.' };
  const additions = await structurePicks(
    user,
    core,
    request.minutes ? { ...plan, minutes: request.minutes, timeBudget: request.minutes } : plan,
    removed,
    structure,
    allowMore
  );
  if (!additions.added) return { refuse: additions.refuse };
  const { added, lines } = additions;
  for (const p of added) original.set(p.exerciseId, p);
  const roster = { ...plan, picks: [...plan.picks.filter((p) => !removed.has(p.exerciseId)), ...added] };
  const session = await dailyStartPlan(
    user.id,
    added.length
      ? {
          ...core,
          savedPlan: roster,
          shownPicks: [
            ...core.shownPicks.filter((p) => !removed.has(p.exerciseId)),
            ...added.map((p) => ({ ...p, unsafe: false })),
          ],
        }
      : core,
    null
  );
  if (!session) return { refuse: unavailable };
  const evidence: unknown[] = [];
  let hasChange = removed.size > 0 || added.length > 0;
  const edits = new Map<string, (typeof plan.picks)[number]>();
  // Resolve every change against the same baseline. No intermediate write,
  // no intermediate time limit and no inference from a previous tool call.
  for (const target of request.targets) {
    const pick = original.get(target.id);
    const ex = session.exercises.find((e) => e.id === target.id);
    if (!pick || !ex || ex.programSlot || ex.setTargets?.length) return { refuse: unavailable };
    const change = buildTargetEdit(roster, pick, ex, target, allowMore);
    if (!change.row) return { refuse: ex.title + ' · ' + change.refuse + ' 다른 항목도 그대로예요.' };
    if (request.keep.includes(ex.id) && change.lines.length)
      return { refuse: ex.title + '의 현재 목표와 요청한 값이 달라요. 유지할 값을 확인해 주세요.' };
    edits.set(ex.id, change.row);
    if (change.lines.length) hasChange = true;
    evidence.push([ex.id, ex.load, change.reco, change.before, change.after]);
    if (!change.lines.length && !request.keep.includes(ex.id)) lines.push(ex.title + ' · 현재 목표 유지');
    if (change.lines.length)
      lines.push(
        ex.title +
          ' · ' +
          change.lines.map((l) => (l.includes('(한 손)') ? '한 손 ' : '') + l.split(' · ').at(-1)).join(' / ')
      );
  }
  let next = {
    ...plan,
    picks: roster.picks.map((p) => edits.get(p.exerciseId) ?? p),
  };
  const names = (ids: Iterable<string>) => Array.from(ids, (id) => lib.get(id)!.title).join(', ');
  if (request.remove.length) lines.push('오늘만 제외 · ' + names(request.remove));
  if (
    !hasChange &&
    !structure.moves.length &&
    (request.minutes == null ||
      (request.minutes === (plan.timeBudget ?? plan.minutes) && core.shownMinutes <= request.minutes))
  )
    return { refuse: '이미 요청한 구성으로 되어 있어요.' };
  if (request.keep.length)
    lines.push(
      request.keep.length > 1 &&
        locked.size + removed.size === original.size &&
        !request.keep.some((id) => targetIds.has(id))
        ? '나머지 운동은 그대로 유지'
        : '그대로 유지 · ' + names(request.keep)
    );
  next.estimatedMinutes = measuredMinutes(next, lib);
  if (request.minutes != null) {
    const budget = request.minutes;
    // The time in a bundle is a ceiling. Never replace an explicitly requested
    // removal with extra work, or silently trim a specified exercise.
    if (next.estimatedMinutes > budget) {
      const fit = fitDuration(next, lib, budget, false, locked);
      if (!('plan' in fit))
        return {
          refuse:
            fit.problem === 'minimum' && fit.minutes
              ? '지정한 운동과 메인 운동을 남기려면 약 ' +
                fit.minutes +
                '분이 필요해요. 오늘 운동은 그대로예요.'
              : '요청한 구성을 시간 안에 담기 어려워요. 기존 운동은 그대로예요.',
        };
      next = fit.plan;
      for (const c of fit.changes) lines.push(c.title + ' · ' + c.from + '세트 → ' + c.to + '세트');
      if (fit.removed.length) lines.push('시간에 맞춰 제외 · ' + fit.removed.join(', '));
    }
    next.timeBudget = budget;
    next.originalMinutes = plan.originalMinutes ?? plan.requestedMinutes;
    next.requestedMinutes = next.minutes = budget;
  }
  if (next.timeBudget != null && next.estimatedMinutes > next.timeBudget)
    return {
      refuse:
        '변경하면 약 ' +
        next.estimatedMinutes +
        '분이 걸려요. 오늘 정한 ' +
        next.timeBudget +
        '분을 넘어 기존 운동을 유지했어요.',
    };
  if (
    !next.picks.length ||
    !Number.isFinite(next.estimatedMinutes) ||
    next.estimatedMinutes <= 0 ||
    [...locked, workout.main.ex.id].some((id) => !next.picks.some((p) => p.exerciseId === id))
  )
    return { refuse: unavailable };
  if (request.structure) {
    next.picks = replacementOrder(next.picks, workout.ordered.map(x => x.ex.id), structure.insert);
    const result = arrange(next, lib, workout.main.ex.id, structure.moves);
    if (!result.ids) return { refuse: result.refuse };
    if (!hasChange && !result.changed && request.minutes == null) return { refuse: '이미 요청한 순서예요.' };
    lines.push(...result.lines);
    evidence.push(result.ids);
    for (const [index, id] of incoming.entries()) {
      const ex = session.exercises.find((x) => x.id === id);
      if (!ex) return { refuse: unavailable };
      const rx = formatPrescription(planPrescription(lib.get(id)!, next));
      if (rx && !targetIds.has(id)) lines[index] += ' · ' + rx;
      evidence.push([
        id,
        ex.plannedSets,
        ex.plannedReps,
        ex.plannedHoldSeconds,
        ex.restSeconds,
        ex.load,
        ex.prescription,
      ]);
    }
  }
  if (next.coachSetChange && !next.picks.some((p) => p.exerciseId === next.coachSetChange?.id))
    delete next.coachSetChange;
  delete next.pitchBackup;
  // Only deliberate removals count toward future preference scoring.
  if (removed.size)
    next = withSwaps(
      next,
      outgoing.map((id) => ({
        from: id,
        to: structure.insert.find((x) => x.from === id)?.id ?? null,
        kind: request.remove.includes(id) ? ('remove' as const) : ('replace' as const),
        where: 'plan' as const,
        slot: original.get(id)!.slot,
        at: appNow().toISOString(),
      }))
    );
  if (next.estimatedMinutes !== core.shownMinutes || request.minutes != null)
    lines.unshift('오늘 예상 시간 · ' + core.shownMinutes + '분 → ' + next.estimatedMinutes + '분');
  if (request.minutes != null && plan.theme.key !== 'recovery') lines.push('별도 워밍업 시간은 제외했어요.');
  const check = await prisma.dailyCheckin.findUnique({
    where: { userId_date: { userId: user.id, date: dbDate(day) } },
    select: { updatedAt: true },
  });
  // Canonicalize the request because JSONB does not preserve object key order.
  const token = offerToken([
    day,
    user.id,
    setup,
    check,
    schema.parse(request),
    evidence,
    lines,
    next.picks.map((p) => [p.exerciseId, p.timeSetCap]),
    next.estimatedMinutes,
  ]);
  return { next, setup, token, lines };
}

export async function compoundPreview(
  user: UserForToday,
  day: string,
  core: Core | null,
  request: CompoundRequest
) {
  const result = await bundle(user, day, core, request);
  if (!result.next) return { refuse: result.refuse };
  return {
    card: {
      tool: 'change_today',
      title: request.minutes ? '오늘 운동 · ' + request.minutes + '분에 맞춰 변경' : '오늘 운동 함께 변경',
      lines: result.lines,
      cta: '한 번에 적용',
      args: { kind: 'compound', day, request, token: result.token },
    },
  };
}

export async function prepareCompound(user: UserForToday, args: Record<string, unknown>) {
  const now = appNow(),
    day = toDateKey(now),
    request = schema.safeParse(args.request);
  if (args.day !== day || typeof args.token !== 'string' || !request.success) return null;
  const result = await bundle(user, day, await loadTodayCore(user, now), request.data);
  if (!result.next || args.token !== result.token) return null;
  return approvedPlanWrite(user.id, day, result.setup, result.next);
}
