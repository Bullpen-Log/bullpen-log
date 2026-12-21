import 'server-only';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { dbDate } from '@/lib/nutrition/days';
import { toDateKey } from '@/lib/pitch-stats';
import { loadTodayCore, type UserForToday } from '@/lib/report/today-data';
import type { DailyPlan } from '@/lib/report/daily-plan';
import { dailyStartPlan } from '@/lib/workout/daily-start-plan';
import { readFrozenPlan, type FrozenExercise } from '@/lib/workout/session-plan';
import { targetView, targetMinutes } from '@/lib/workout/target-override';
import { withSwaps } from '@/lib/report/plan-swaps';
import { structurePicks, arrange, replacementOrder } from '@/lib/coach/structure';
import { orderedWorkout } from '@/lib/coach/duration';
import { canIncreaseToday } from '@/lib/coach/duration-store';
import { buildTargetEdit } from '@/lib/coach/exercise-target';
import { liveView, liveRequest, type LiveView } from '@/lib/coach/dialogue/live-request';
import { offerToken } from '@/lib/coach/workout-offer';
import { liveWrite, liveSnapshot } from '@/lib/coach/live-write';

type Core = Awaited<ReturnType<typeof loadTodayCore>>;
const stale = '운동 기록이나 목록이 바뀌었어요. 지금 운동 화면에서 다시 요청해 주세요.';
const refuse = (refuse: string) => ({ refuse });
const effective = (ex: FrozenExercise) => targetView(ex, ex.restSeconds ?? null, null, []).view.effective;
const total = (e: FrozenExercise) => effective(e).sets ?? 1;
const titleOf = (e: FrozenExercise) => e.title;
const protectedText =
  '이미 기록한 운동과 메인 운동은 빼거나 교체할 수 없어요. 다른 변경도 적용하지 않았어요.';

/** Read only the authenticated athlete’s active, synced session, never the client count. */
export async function liveStatusKo(
  user: UserForToday,
  day: string,
  view: LiveView,
  said: string,
  casual: boolean
) {
  if (
    !view.ready ||
    day !== toDateKey(appNow()) ||
    !/누르기 전|누르지|안 눌|몇\s*세트.*(?:했|끝|완료)|(?:원래|기존).{0,20}몇\s*초|기록.*바뀐/.test(
      said
    ) ||
    /통증|아프|찌릿|바꿔|바꾸|수정해|조정해|늘려|줄여|다른 운동|교체/.test(said)
  )
    return null;
  const session = await liveSnapshot(prisma, user.id, view.sessionId, dbDate(day));
  const frozen = readFrozenPlan(session?.plan);
  const e = frozen?.exercises.find((x) => x.id === view.exerciseId);
  if (
    !session ||
    session.status !== 'ACTIVE' ||
    !session.mainStartedAt ||
    !e ||
    session.sets.length !== view.setCount ||
    session.sets.some((s) => s.userId !== user.id || s.orgEventId)
  )
    return null;
  const count = session.sets.filter((s) => s.exerciseId === e.id).length;
  const rest = effective(e).restSeconds;
  const timing =
    rest != null && /쉬|휴식|초/.test(said)
      ? ` 세트 사이 휴식은 ${rest}초${casual ? '야.' : '예요.'}`
      : '';
  return (
    `${e.title}에서 총 ${total(e)}세트 중 ${count}세트가 기록` +
    (casual ? '돼 있어.' : '돼 있어요.') +
    timing +
    (casual
      ? ' 제안만으로는 목표나 완료 기록이 바뀌지 않아.'
      : ' 제안만으로는 목표나 완료 기록이 바뀌지 않아요.')
  );
}

async function prepare(user: UserForToday, day: string, core: Core | null, view: LiveView, said: string) {
  if (!view.ready)
    return refuse('저장하지 않은 입력이나 전송 중인 세트가 있어요. 저장이 끝나면 다시 요청해 주세요.');
  if (day !== toDateKey(appNow()) || !core?.savedPlan || !core.todaySetup?.plan) return refuse(stale);
  const source = core.savedPlan;
  const session = await liveSnapshot(prisma, user.id, view.sessionId, dbDate(day));
  const frozen = readFrozenPlan(session?.plan);
  if (!session || session.status !== 'ACTIVE' || !session.mainStartedAt || !frozen)
    return refuse('오늘 본운동을 진행 중일 때만 바꿀 수 있어요.');
  if (
    frozen.program ||
    frozen.themeKey === 'org' ||
    source.program ||
    source.programFallback ||
    !source.sourceKind ||
    source.unavailable ||
    source.theme?.key !== frozen.themeKey ||
    frozen.exercises.some((e) => e.programSlot || e.setTargets?.length)
  )
    return refuse('지금은 개인 일반 운동에서만 남은 운동을 바꿀 수 있어요.');
  if (
    !core.hasCheckinToday ||
    core.picked.halted ||
    core.plan.halted ||
    core.plan.needsPainCheck ||
    core.facts.condition.painToday
  )
    return refuse('오늘 체크인과 통증 상태를 먼저 확인해 주세요. 운동은 그대로예요.');
  const rows = frozen.exercises;
  const original = new Map(rows.map((e) => [e.id, e]));
  if (
    original.size !== rows.length ||
    !original.has(view.exerciseId) ||
    session.sets.length !== view.setCount
  )
    return refuse(stale);
  const done = new Map<string, number>();
  for (const s of session.sets) {
    if (!original.has(s.exerciseId) || s.userId !== user.id || s.orgEventId) return refuse(stale);
    done.set(s.exerciseId, (done.get(s.exerciseId) ?? 0) + 1);
  }
  const lib = new Map(core.library.map((e) => [e.id, e]));
  const picks: DailyPlan['picks'] = rows.map((ex, i) => {
    const old = source.picks.find((p) => p.exerciseId === ex.id);
    return {
      slot: ex.slot,
      exerciseId: ex.id,
      manual: old?.manual,
      coachOrder: i,
      timeSetCap: old?.timeSetCap,
      coachTarget: ex.userTarget,
    };
  });
  const plan: DailyPlan = { ...source, picks, volume: frozen.volume, goal: frozen.goal ?? source.goal };
  const workout = orderedWorkout(plan, lib);
  if (!workout) return refuse(stale);
  const main = workout.main.ex.id;
  const estimate = (list: FrozenExercise[]) =>
    list.reduce((sum, e) => {
      const v = effective(e);
      const count = Math.max(0, (v.sets ?? 1) - (done.get(e.id) ?? 0));
      return sum + (count ? (targetMinutes(e, { ...v, sets: count }) ?? 1) : 0);
    }, 0);
  const before = estimate(rows);
  const parsed = liveRequest(said, view, rows, core.library, done, before);
  if ('refuse' in parsed) return parsed;
  const request = parsed.request;
  const structure = request.structure ?? { insert: [], moves: [] };
  const addedIds = structure.insert.map((x) => x.id);
  const remove = [...request.remove, ...structure.insert.flatMap((x) => (x.from ? [x.from] : []))];
  const removed = new Set(remove);
  const pinned = new Set(plan.pinned?.ids);
  const protectedIds = new Set([
    main,
    ...pinned,
    ...done.keys(),
    ...request.keep,
    ...request.targets.map((x) => x.id),
    ...addedIds,
    ...structure.moves.flatMap((m) => [m.id, m.anchor]),
  ]);
  if (removed.size !== remove.length || remove.some((id) => !original.has(id) || protectedIds.has(id)))
    return refuse(protectedText);
  if (structure.moves.some((m) => done.has(m.id) || done.has(m.anchor)))
    return refuse('기록이 있는 운동은 순서를 바꿀 수 없어요. 아직 시작하지 않은 두 종목을 골라 주세요.');
  const allow = canIncreaseToday(user, core);
  const extra = await structurePicks(user, core, plan, removed, structure, allow);
  if (!extra.added) return refuse(extra.refuse);
  const lines = extra.lines;
  const roster = { ...plan, picks: [...picks.filter((p) => !removed.has(p.exerciseId)), ...extra.added] };
  const exercises = new Map(original);
  if (extra.added.length) {
    // Only new entries get today's prescription. Never re-prescribe existing ones.
    const fresh = await dailyStartPlan(
      user.id,
      { ...core, savedPlan: roster, shownPicks: extra.added.map((p) => ({ ...p, unsafe: false })) },
      null
    );
    for (const [i, id] of addedIds.entries()) {
      const ex = fresh?.exercises.find((e) => e.id === id);
      if (!ex) return refuse(stale);
      exercises.set(id, ex);
      if (ex.prescription && !request.targets.some((t) => t.id === id)) lines[i] += ' · ' + ex.prescription;
    }
  }
  roster.picks = replacementOrder(roster.picks, rows.map(e => e.id), structure.insert);
  const order = arrange(roster, lib, main, structure.moves);
  if (!order.ids) return refuse(order.refuse);
  const fixed = rows.filter((e) => done.has(e.id)).map((e) => e.id);
  const nextIds = order.ids;
  // A manual order may cross blocks. A target edit must not silently
  // restore the generator's order or make an unrelated movement jump.
  if (!structure.moves.length) {
    const retained = rows.flatMap(({ id }) => {
      const replacement = structure.insert.find(x => x.from === id);
      return replacement ? [replacement.id] : removed.has(id) ? [] : [id];
    });
    const existing = nextIds.filter((id) => retained.includes(id));
    if (!structure.insert.some(x => !x.from)) nextIds.splice(0, nextIds.length, ...retained);
    else if (existing.some((id, i) => id !== retained[i]))
      return refuse('직접 정한 순서를 유지하기 어려워요. 운동 화면에서 새 종목을 넣을 위치를 확인해 주세요.');
  }
  // No unfinished movement may be moved across a recorded movement.
  if (
    fixed.some((id) => {
      const before = new Set(
        rows
          .slice(
            0,
            rows.findIndex((e) => e.id === id)
          )
          .map((e) => e.id)
          .filter((x) => !removed.has(x))
      );
      const after = nextIds.slice(0, nextIds.indexOf(id));
      return after.length !== before.size || after.some((x) => !before.has(x));
    })
  )
    return refuse('이미 시작한 운동 앞쪽은 그대로 두고 남은 순서만 바꿀 수 있어요.');
  if (request.remove.length)
    lines.push('남은 운동에서 제외 · ' + request.remove.map((id) => original.get(id)!.title).join(', '));
  if (order.changed) lines.push(...order.lines);
  const changed = new Set<string>();
  for (const target of request.targets) {
    const e = exercises.get(target.id),
      pick = roster.picks.find((x) => x.exerciseId === target.id);
    if (!e || !pick || !core.safeIds.includes(e.id)) return refuse(stale);
    const count = done.get(e.id) ?? 0;
    if (count >= total(e)) return refuse(e.title + '는 이미 끝났어요. 완료한 운동은 바꾸지 않았어요.');
    if (e.userTarget?.load || e.userTarget?.holdSeconds != null)
      return refuse('이 종목은 운동 화면의 목표 편집에서 바꿔 주세요.');
    const edit = buildTargetEdit(roster, pick, e, target, allow);
    if (!edit.row) return refuse(e.title + ' · ' + edit.refuse);
    if (!edit.lines.length) continue;
    if (request.keep.includes(e.id)) return refuse(stale);
    const next = { ...e, userTarget: edit.row.coachTarget };
    if (total(next) <= count || session.sets.some((s) => s.exerciseId === e.id && s.setNo > total(next)))
      return refuse(
        e.title + '는 이미 ' + count + '세트를 기록했어요. 남은 목표는 기록한 세트 수보다 커야 해요.'
      );
    exercises.set(e.id, next);
    changed.add(e.id);
    lines.push(
      e.title +
        ' · ' +
        edit.lines.join(' / ') +
        (count ? ' · 완료 ' + count + '세트, 남은 ' + (total(next) - count) + '세트' : '')
    );
  }
  let list = nextIds.map((id) => exercises.get(id)!);
  if (request.minutes != null) {
    const budget = request.minutes;
    if (budget < 1 || budget > 1440 || !Number.isInteger(budget))
      return refuse('남은 시간을 분 단위로 알려 주세요.');
    const trimmed: FrozenExercise[] = [];
    for (const e of [...list].reverse()) {
      if (estimate(list) <= budget) break;
      const row = picks.find((p) => p.exerciseId === e.id);
      if (
        protectedIds.has(e.id) ||
        row?.manual ||
        e.userTarget ||
        e.slot === 'mobility' ||
        e.slot === 'cardio' ||
        source.coachSetChange?.id === e.id
      )
        continue;
      list = list.filter((x) => x.id !== e.id);
      trimmed.unshift(e);
    }
    if (estimate(list) > budget)
      return refuse(
        '진행 중인 운동과 지정한 목표를 남기려면 약 ' + estimate(list) + '분이 필요해요. 운동은 그대로예요.'
      );
    if (trimmed.length) lines.push('시간에 맞춰 제외 · ' + trimmed.map(titleOf).join(', '));
  }
  if (!list.length || !estimate(list)) return refuse('남은 운동이 없어요. 운동 화면에서 마무리해 주세요.');
  if (!lines.length)
    return refuse(
      request.minutes
        ? '남은 운동은 약 ' + before + '분이면 끝나요. 구성은 그대로예요.'
        : '이미 요청한 구성으로 되어 있어요.'
    );
  const minutes = estimate(list);
  lines.unshift('예상 남은 시간 · ' + before + '분 → ' + minutes + '분');
  lines.push('기록한 ' + session.sets.length + '세트는 그대로 유지');
  const check = await prisma.dailyCheckin.findUnique({
    where: { userId_date: { userId: user.id, date: session.date } },
    select: { updatedAt: true },
  });
  const setup = core.todaySetup;
  const token = offerToken([
    day,
    user.id,
    view,
    session,
    setup,
    check,
    lines,
    list.map((e) => [e.id, e.slot, e.load, e.prescription, effective(e)]),
  ]);
  const swaps = remove.map((id) => ({
    from: id,
    to: structure.insert.find((x) => x.from === id)?.id ?? null,
    where: 'session' as const,
    kind: request.remove.includes(id) ? ('remove' as const) : ('replace' as const),
    slot: original.get(id)!.slot,
    at: appNow().toISOString(),
  }));
  const next = withSwaps({ ...frozen, exercises: list }, swaps);
  return {
    token,
    lines,
    write: liveWrite(session, setup, check?.updatedAt, next, changed, structure.insert),
  };
}
export async function livePreview(
  user: UserForToday,
  day: string,
  core: Core | null,
  view: LiveView,
  said: string
) {
  const p = await prepare(user, day, core, view, said);
  if ('refuse' in p) return { refuse: p.refuse };
  return {
    card: {
      tool: 'change_today',
      title: '남은 운동 변경',
      lines: p.lines,
      cta: '남은 운동에 적용',
      args: { kind: 'live', day, view, said, token: p.token },
    },
  };
}
export async function prepareLive(user: UserForToday, args: Record<string, unknown>) {
  const view = liveView(args.view);
  if (!view || typeof args.said !== 'string' || args.day !== toDateKey(appNow())) return null;
  const p = await prepare(user, args.day as string, await loadTodayCore(user, appNow()), view, args.said);
  return 'token' in p && p.token === args.token ? p.write : null;
}
