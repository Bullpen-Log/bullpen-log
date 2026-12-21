import 'server-only';
import { equipmentForToday, dailyEquipmentOf } from '@/lib/report/equipment';
import { missingEquipment, requirementLabel } from '@/lib/equipment-requirements';
import type { loadTodayCore, UserForToday } from '@/lib/report/today-data';
import type { DailyPlan } from '@/lib/report/daily-plan';
import type { Structure } from '@/lib/coach/dialogue/structure-request';
import { orderedWorkout, type TimedExercise } from '@/lib/coach/duration';
import { slotForTheme } from '@/lib/report/theme';
import { dailyExercise, dailyRole, dailyTaken, overheadPress } from '@/lib/report/daily-roles';
import {
  armOptions,
  customSupportRules,
  dailyAlternatives,
  isRecoveryLight,
  supportAvailable,
} from '@/lib/report/daily-selection';
import { movement } from '@/lib/report/daily-movements';
import { coreAllowed, coreProfiles } from '@/lib/report/core-roles';
import { isHold } from '@/lib/report/isometric';
import { isHeavyLower, isArmPlyo, isLowerPower, isUpperPower } from '@/lib/engine/exercise-class';
import { lastStrengthDates } from '@/lib/report/gather';
import { armBudget, lowerBudget } from '@/lib/engine/arbiter';
import { dayKindOf } from '@/lib/engine/microcycle';
import { exercisePrefs } from '@/lib/exercise-prefs';
import { swapHistory } from '@/lib/report/exercise-recent';
import { limitedBy } from '@/lib/coach/limits';
import { savedOf } from '@/lib/coach/answers';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';

type Core = Awaited<ReturnType<typeof loadTodayCore>>;
const invalid = '오늘 운동과 맞지 않는 변경이 있어요. 종목과 순서를 다시 확인해 주세요.';
const conflict = '지정한 순서를 모두 지킬 수 없어요. 오늘 운동은 그대로예요.';
const pattern = (title: string) =>
  title
    .replace(/\s+/g, '')
    .match(/(?:런지|스텝업|스쿼트|데드리프트|벤치프레스|힙쓰러스트|바벨로우|펜들레이로우)$/)?.[0]
    ?.replace(/바벨로우|펜들레이로우/, '벤트로우');

// Resolve against the complete proposed roster, so a replacement does not
// conflict with the exercise it replaces. Re-run on approval with fresh facts.
export async function structurePicks(
  user: UserForToday,
  core: Core,
  plan: DailyPlan,
  removed: Set<string>,
  structure: Structure,
  allowMore: boolean
) {
  const userId = user.id;
  const added: DailyPlan['picks'] = [];
  const lines: string[] = [];
  if (!structure.insert.length) return { added, lines };
  if (!allowMore || (plan.sourceKind === 'custom' && plan.loadChange))
    return { refuse: '오늘은 운동량을 늘리기 어려워요. 추가와 교체를 포함한 변경은 보류했어요.' };
  const [prefs, history, profile] = await Promise.all([
    exercisePrefs(userId),
    swapHistory(userId, appNow()),
    prisma.coachProfile.findUnique({ where: { userId }, select: { status: true, answers: true } }),
  ]);
  const limits = profile?.status === 'active' ? (savedOf(profile.answers, core.todayKey).limits ?? []) : [];
  const ids = plan.picks.map((p) => p.exerciseId);
  const kept = ids.filter((id) => !removed.has(id));
  const proposed = [...kept, ...structure.insert.map((x) => x.id)];
  const lib = new Map(core.library.map((x) => [x.id, dailyExercise(x)]));
  const available = new Set(equipmentForToday(user.ownedEquipment, core.todaySetup?.availableEquipment));
  const candidates = new Set(core.picked.candidates.map((x) => x.id));
  const custom = plan.sourceKind === 'custom' || plan.customLoadVersion === 1;
  const lower =
    custom &&
    structure.insert.some(({ id }) => {
      const ex = lib.get(id);
      return ex && isHeavyLower(ex);
    })
      ? lowerBudget({
          asOf: core.selectionFacts.asOf,
          lastLowerKey: (await lastStrengthDates(userId, appNow(), true)).lower,
          program: null,
        })
      : null;
  const day = dayKindOf(core.selectionFacts);
  if (new Set(proposed).size !== proposed.length) return { refuse: invalid };
  for (const { id, from } of structure.insert) {
    const ex = lib.get(id),
      out = from ? lib.get(from) : null;
    if (!ex || ids.includes(id) || (from && (!out || !removed.has(from)))) return { refuse: invalid };
    const otherIds = proposed.filter((x) => x !== id),
      taken = new Set(otherIds);
    const others = otherIds.map((x) => lib.get(x)!).filter(Boolean);
    const stop = (why: string) => ({ refuse: ex.title + ' · ' + why + ' 다른 변경도 적용하지 않았어요.' });
    if (!candidates.has(id) || !core.safeIds.includes(id)) {
      const missing = missingEquipment(dailyEquipmentOf(ex, available), available).map(requirementLabel);
      if (available.size && missing.length)
        return stop('오늘 장비에 ' + missing.join(', ') + ' 항목이 없어요.');
      return stop('오늘 장비와 몸 상태, 운동 경력 조건을 확인해 주세요.');
    }
    if (
      prefs.get(id) === 'never' ||
      limitedBy(ex, limits) ||
      (plan.omitOverhead && overheadPress(id)) ||
      (isArmPlyo(ex) && (armBudget({ state: core.state }).spent || day.afterOuting))
    )
      return stop('오늘 제외된 운동이에요.');
    if (
      custom &&
      (!supportAvailable(ex, taken, customSupportRules(core.selectionFacts, history.yesterdayIds)) ||
        (isHeavyLower(ex) && lower?.dailyHeavyLower === false))
    )
      return stop('오늘 맞춤 운동의 부하 조건에 맞지 않아요.');
    const role = movement(id).arm;
    if (
      role &&
      ((plan.timeBudget ?? plan.minutes) < 60 ||
        !armOptions(
          core.selectionFacts,
          core.armUse,
          day.shorten || (day.rule !== 'none' && day.rule !== 'outingFar')
        ).includes(role))
    )
      return stop('오늘 팔 운동 기준에 맞지 않아요.');
    const kind = pattern(ex.title);
    if (
      dailyTaken(id, taken) ||
      others.some((o) => o.title === ex.title || (kind && kind === pattern(o.title)))
    )
      return stop('목록에 같은 동작이 있어요.');
    const slot = slotForTheme(ex, plan.theme.key);
    if (
      (ex.category === '파워' &&
        ((plan.theme.key === 'lower' && !isLowerPower(ex)) ||
          (plan.theme.key === 'upper' && (!isUpperPower(ex) || isLowerPower(ex))) ||
          !['upper', 'lower'].includes(plan.theme.key))) ||
      ex.category === '암케어' ||
      (plan.theme.key === 'recovery' && !isRecoveryLight(ex)) ||
      (plan.theme.key === 'lower' && ex.category === '상체 스트렝스') ||
      (plan.theme.key === 'upper' && ex.category === '하체 스트렝스') ||
      (ex.category === '파워' && plan.goal !== '파워 향상') ||
      (out && (out.category !== ex.category || plan.picks.find((p) => p.exerciseId === from)?.slot !== slot))
    )
      return stop('오늘 운동의 목적이나 교체할 종목의 역할과 맞지 않아요.');
    if (
      ex.category === '상체 스트렝스' &&
      ((plan.focus === 'upperPull' && ex.movementPattern === '밀기') ||
        (plan.focus === 'upperPush' && ex.movementPattern === '당기기'))
    )
      return stop('오늘 선택한 상체 운동 방향과 맞지 않아요.');
    if (out && (dailyRole(id) || coreProfiles.has(id) || isHold(id) || dailyRole(out.id))) {
      const choices = dailyAlternatives(
        [ex],
        core.library,
        [...otherIds, out.id],
        out.id,
        plan,
        core.selectionFacts,
        core.armUse,
        prefs,
        history.yesterdayIds
      );
      if (!choices.length) return stop('이 종목으로는 교체할 수 없어요.');
    } else if (isHold(id)) return stop('등척성 운동의 역할을 먼저 확인해 주세요.');
    if (ex.category === '코어') {
      const prior = others.filter((o) => o.category === '코어');
      if (prior.length >= 3 || (coreProfiles.has(id) && !coreAllowed(ex, prior, others, plan.focus)))
        return stop('오늘 코어 운동 구성과 맞지 않아요.');
    }
    added.push({ exerciseId: id, slot, manual: true });
    lines.push(out ? '교체 · ' + out.title + ' → ' + ex.title : '추가 · ' + ex.title);
  }
  return { added, lines };
}

// Replacing a movement inherits its place in the displayed workout, even
// when that order differs from the order of the stored picks. Pure additions
// still follow the generator. Explicit moves are validated afterwards.
export function replacementOrder(
  picks: DailyPlan['picks'],
  displayed: readonly string[],
  insert: Structure['insert']
): DailyPlan['picks'] {
  const replacements = new Map(insert.flatMap(({ from, id }) => from ? [[from, id] as const] : []));
  if (!replacements.size) return picks;
  const slots = new Set(picks.filter(p => insert.some(x => x.from && x.id === p.exerciseId)).map(p => p.slot));
  const ranks = new Map(displayed.map((id, i) => [replacements.get(id) ?? id, i]));
  return picks.map(p => {
    const rank = ranks.get(p.exerciseId);
    return rank != null && slots.has(p.slot) ? { ...p, coachOrder: rank } : p;
  });
}

export function arrange(
  plan: DailyPlan,
  lib: ReadonlyMap<string, TimedExercise>,
  main: string,
  moves: Structure['moves']
) {
  const workout = orderedWorkout(plan, lib);
  if (!workout || workout.main.ex.id !== main) return { refuse: '오늘 메인 운동이 바뀌어 적용할 수 없어요.' };
  const items = workout.ordered;
  const initial = items.map((x) => x.ex.id);
  const ids = [...initial];
  const index = (id: string) => ids.indexOf(id);
  const lines: string[] = [];
  const moved = new Set<string>();
  for (const { id, anchor, position } of moves) {
    const i = index(id),
      j = index(anchor);
    if (i === j || i < 0 || j < 0 || moved.has(id) || (position === 'swap' && moved.has(anchor)))
      return { refuse: conflict };
    moved.add(id);
    if (position === 'swap') moved.add(anchor);
    const a = items[initial.indexOf(id)],
      b = items[initial.indexOf(anchor)];
    if (a.slot !== b.slot || !['main', 'core', 'prehab'].includes(a.slot))
      return { refuse: '준비 운동과 본운동, 코어 등 구간을 넘겨 순서를 바꿀 수 없어요.' };
    if (position === 'swap') [ids[i], ids[j]] = [ids[j], ids[i]];
    else {
      ids.splice(i, 1);
      ids.splice(index(anchor) + (position === 'after' ? 1 : 0), 0, id);
    }
    lines.push(
      position === 'swap'
        ? '순서 맞바꾸기 · ' + a.ex.title + ' ↔ ' + b.ex.title
        : '순서 · ' + a.ex.title + ' → ' + b.ex.title + (position === 'after' ? ' 바로 뒤' : ' 바로 앞')
    );
  }
  if (
    moves.some(({ id, anchor, position }) =>
      position === 'swap'
        ? index(id) !== initial.indexOf(anchor) || index(anchor) !== initial.indexOf(id)
        : index(id) !== index(anchor) + (position === 'after' ? 1 : -1)
    )
  )
    return { refuse: conflict };
  if (
    items.some(
      ({ ex }, i) =>
        (ex.id === main || dailyExercise(ex).category === '파워' || plan.pinned?.ids.includes(ex.id)) &&
        index(ex.id) !== i
    )
  )
    return { refuse: '메인 운동과 파워 운동, 고정한 운동의 순서를 지켜야 해요. 오늘 운동은 그대로예요.' };
  const changed = initial.some((x, i) => x !== ids[i]);
  if (changed) {
    const slots = new Set(moves.map((m) => items[initial.indexOf(m.id)].slot));
    plan.picks = plan.picks.map((p) => (slots.has(p.slot) ? { ...p, coachOrder: index(p.exerciseId) } : p));
    const verified = orderedWorkout(plan, lib);
    if (verified?.main.ex.id !== main || verified.ordered.some((x, i) => x.ex.id !== ids[i]))
      return { refuse: conflict };
  }
  return { lines, changed, ids };
}
