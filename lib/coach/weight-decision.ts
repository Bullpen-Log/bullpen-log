import 'server-only';
import { prisma } from '@/lib/prisma';
import type { loadTodayCore } from '@/lib/report/today-data';
import { dailyStartPlan } from '@/lib/workout/daily-start-plan';
import { isOpenSession, canSwitchSession } from '@/lib/workout/open-session';
import { readFrozenPlan, type FrozenExercise } from '@/lib/workout/session-plan';
import { targetView, TARGET_LIMITS } from '@/lib/workout/target-override';
import { loadPainToday } from '@/lib/workout/target-edit';
import { BASIS_LABEL } from '@/lib/workout/load/contract';
import { contractOfFrozen } from '@/lib/workout/load/frozen';
import { exerciseNames, compact } from '@/lib/coach/training-decision';

type Core = Awaited<ReturnType<typeof loadTodayCore>>;
const unsupported =
  '프로그램이나 팀 훈련의 중량은 오늘 운동의 추천 기준으로 설명할 수 없어요.';

// The preview may change before the workout starts. Keep estimates, the
// frozen recommendation and the athlete's own target distinct at the source.
export function weightEvidence(
  ex: FrozenExercise,
  preview: boolean,
  painToday: boolean,
  question = ''
) {
  if (ex.programSlot || ex.setTargets?.length || ex.fromOrg)
    return { text: unsupported, facts: null };
  const t = targetView(ex, ex.restSeconds ?? null, null, [], { painToday });
  const kg = ex.suggestedKg;
  const valid =
    typeof kg === 'number' &&
    Number.isFinite(kg) &&
    kg > 0 &&
    kg <= TARGET_LIMITS.weightKg;
  const basis = contractOfFrozen(ex).massBasis;
  const unit =
    basis === 'perImplement'
      ? ex.equipment.includes('덤벨')
        ? '한 손에 '
        : '한 개에 '
      : basis
        ? BASIS_LABEL[basis].ko + ' '
        : '';
  const q = compact(question);
  const asked = q.match(/(\d+(?:\.\d+)?)(?:kg|키로|킬로)/);
  const delta = /올렸|올린|올랐|낮췄|낮춘|증량|감량|줄인|줄였|내린|내렸/.test(q);
  const targetFirst =
    /내가(?:정한|설정한|고른|바꾼)|내목표|직접정한|목표무게|목표중량/.test(q) ||
    (!!asked && Number(asked[1]) === t.targetKg && !delta);
  const reason =
    !question || delta || /왜|이유|어떻게|근거|계산|자세|설명|어째서/.test(q);
  const paused = t.view.painPaused?.kg != null || !!t.view.painPaused?.load;
  const target =
    t.targetKg != null
      ? '직접 정한 목표는 ' + unit + t.targetKg + 'kg이에요.'
      : t.targetLoad
        ? '직접 설정한 장비 목표가 따로 있어요.'
        : '';
  const note = typeof ex.suggestNote === 'string' ? ex.suggestNote.trim() : '';
  const facts = {
    source: preview ? ('preview' as const) : ('frozen' as const),
    exerciseId: ex.id,
    suggestedKg: valid ? kg : null,
    targetKg: paused ? null : (t.targetKg ?? null),
    paused,
    massBasis: basis ?? null,
    hasRationale: valid && !!note,
  };
  const lines: string[] = [];
  if (targetFirst && target) lines.push(target);
  if (targetFirst && !target && !paused)
    lines.push('이 운동에는 직접 정한 목표 중량이 없어요.');
  if (paused) lines.push('체크인 통증 기록으로 직접 올린 목표는 잠시 보류됐어요.');
  // A target lookup should not lead with a different weight. Keep both values for a discrepancy.
  if (targetFirst && !reason && !asked && !/추천/.test(q))
    return { text: lines.join('\n'), facts };
  if (valid) {
    const value = unit + kg + 'kg';
    const estimate = preview
      ? '지금 시작하면 ' + value + '을 추천할 거예요.'
      : (targetFirst || reason ? '운동을 시작할 때 추천한 무게는 ' : '추천 무게는 ') +
        value +
        '이에요.';
    if (reason && !targetFirst) {
      lines.push(
        note
          ? note + (/[.!?]$/.test(note) ? '' : '.')
          : '무게를 정한 세부 근거는 남아 있지 않아요.'
      );
    }
    lines.push(estimate);
  } else if (ex.isHold || !ex.needsWeight) {
    lines.push('이 운동에는 중량을 자동으로 추천하지 않아요.');
  } else {
    lines.push(
      preview
        ? '지금은 이 운동에 추천할 중량을 계산할 수 없어요.'
        : '이 운동에 저장된 추천 중량이 없어요.'
    );
  }
  if (!targetFirst && target && (!reason || !valid || !question || (!!asked && !delta)))
    lines.push(target);
  return { text: lines.join('\n'), facts };
}

export function weightLine(...args: Parameters<typeof weightEvidence>) {
  return weightEvidence(...args).text;
}

async function resolveWeight(userId: string, text: string, core: Core, agreed: number) {
  const [carried, today] = await Promise.all([
    prisma.trainingSession.findFirst({
      where: { userId, status: 'ACTIVE', date: { lt: core.midnight } },
      orderBy: { date: 'desc' },
      select: { plan: true, status: true },
    }),
    prisma.trainingSession.findUnique({
      where: { userId_date: { userId, date: core.midnight } },
      include: { _count: { select: { sets: true } } },
    }),
  ]);
  if (isOpenSession(carried))
    return '자정을 넘겨 진행 중인 운동은 오늘 새로 만든 일정과 구분해서 확인해야 해요.';
  const replace =
    core.savedPlan && !core.savedPlan.program && canSwitchSession(today, false);
  const session = replace ? null : today;
  if (session && session.startedAt.getTime() < agreed)
    return '현재 동의 전에 시작한 운동의 근거는 확인할 수 없어요.';
  if (!session && core.savedPlan?.program) return unsupported;
  const frozen = session ? readFrozenPlan(session.plan) : null;
  if (session && !frozen) return '저장된 운동의 중량을 확인할 수 없어요.';
  if (frozen?.program || frozen?.themeKey === 'org') return unsupported;
  if (!session && core.picked.halted)
    return '오늘은 운동을 쉬도록 안내된 상태라 중량을 추천하지 않아요.';
  // A started or completed session is immutable evidence. Never replay its history with today's preferences.
  const plan = frozen ?? (await dailyStartPlan(userId, core, null));
  if (!plan) return '오늘 확인할 운동 일정이 없어요.';
  const q = compact(text);
  const names = exerciseNames(q, [
    ...core.library.filter((e) => !plan.exercises.some((p) => p.id === e.id)),
    ...plan.exercises,
  ]);
  const family = q.match(
    /스쿼트|프레스|데드리프트|런지|풀업|로우|푸시업|풀다운|레이즈|컬/
  );
  const matches = names.length
    ? plan.exercises.filter((e) => names.some((n) => n.id === e.id))
    : family
      ? plan.exercises.filter((e) => compact(e.title).includes(family[0]))
      : [];
  if (names.length === 1 && !matches.length)
    return names[0].title + ' 동작은 이 운동 목록에 없어 추천 중량을 확인할 수 없어요.';
  const specified = q.match(/바벨|덤벨|스미스|케틀벨|밴드|머신/);
  const hit = matches[0];
  if (
    names.length > 1 ||
    matches.length !== 1 ||
    (specified &&
      !hit.equipment.includes(specified[0]) &&
      !compact(hit.title).includes(specified[0]))
  ) {
    const examples = (
      matches.length ? matches : plan.exercises.filter((e) => e.needsWeight)
    )
      .slice(0, 3)
      .map((e) => e.title);
    return (
      '어떤 운동의 중량을 확인할까요?' +
      (examples.length
        ? ' 목록에 있는 이름으로 물어봐 주세요.\n' + examples.join(' · ')
        : '')
    );
  }
  const pain = hit.userTarget
    ? await loadPainToday(prisma, userId, core.midnight)
    : false;
  return weightEvidence(hit, !frozen, pain, text);
}

export async function readWeightEvidence(...args: Parameters<typeof resolveWeight>) {
  const result = await resolveWeight(...args);
  return typeof result === 'string' ? { text: result, facts: null } : result;
}

export async function readWeightDecision(...args: Parameters<typeof resolveWeight>) {
  return (await readWeightEvidence(...args)).text;
}
