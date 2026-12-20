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

export function weightLine(ex: FrozenExercise, preview: boolean, painToday: boolean) {
  if (ex.programSlot || ex.setTargets?.length || ex.fromOrg) return unsupported;
  const t = targetView(ex, ex.restSeconds ?? null, null, [], { painToday });
  const kg = ex.suggestedKg;
  const valid =
    typeof kg === 'number' &&
    Number.isFinite(kg) &&
    kg > 0 &&
    kg <= TARGET_LIMITS.weightKg;
  const basis = contractOfFrozen(ex).massBasis;
  const unit = basis ? ' (' + BASIS_LABEL[basis].ko + ')' : '';
  const lines = [ex.title + (valid ? unit : '')];
  if (valid) {
    lines.push(
      (preview ? '지금 시작하면 예상 추천은 ' : '이 운동에 저장된 추천은 ') +
        kg +
        'kg이에요.'
    );
    const note = typeof ex.suggestNote === 'string' ? ex.suggestNote.trim() : '';
    lines.push(
      note
        ? note + (/[.!?]$/.test(note) ? '' : '.')
        : '무게를 정한 세부 근거는 남아 있지 않아요.'
    );
  } else if (ex.isHold || !ex.needsWeight) {
    lines.push('이 운동에는 중량을 자동으로 추천하지 않아요.');
  } else {
    lines.push(
      preview
        ? '지금은 이 운동에 추천할 중량을 계산할 수 없어요.'
        : '이 운동에 저장된 추천 중량이 없어요.'
    );
  }
  if (t.targetKg != null) lines.push('직접 설정한 목표는 ' + t.targetKg + 'kg이에요.');
  else if (t.targetLoad) lines.push('직접 설정한 장비 목표가 따로 있어요.');
  if (t.view.painPaused?.kg != null || t.view.painPaused?.load)
    lines.push('체크인 통증 기록으로 직접 올린 목표는 잠시 보류됐어요.');
  return lines.join('\n');
}

export async function readWeightDecision(
  userId: string,
  text: string,
  core: Core,
  agreed: number
) {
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
  return weightLine(hit, !frozen, pain);
}
