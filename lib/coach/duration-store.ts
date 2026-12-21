import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { ageOn } from '@/lib/analysis-consent';
import { LOW_CONDITION_THRESHOLD } from '@/lib/checkin';
import { dbDate } from '@/lib/nutrition/days';
import { toDateKey } from '@/lib/pitch-stats';
import { loadTodayCore, type UserForToday } from '@/lib/report/today-data';
import { decideVolume } from '@/lib/report/volume';
import { fitDuration } from '@/lib/coach/duration';
import { offerToken } from '@/lib/coach/workout-offer';
import { cardCopyOf } from '@/lib/coach/card-copy';
import type { CoachLocale } from '@/lib/coach/locale';

type Core = Awaited<ReturnType<typeof loadTodayCore>>;
export function canIncreaseToday(user: UserForToday, core: Core) {
  return (ageOn(user.birthDate, appNow()) ?? 0) >= 16 && !decideVolume(core.state) &&
    (core.facts.condition.today?.condition ?? 0) > LOW_CONDITION_THRESHOLD;
}
export async function editableDay(user: UserForToday, day: string, core: Core | null) {
  const plan = core?.savedPlan,
    setup = core?.todaySetup;
  if (!core || !plan || !setup?.plan) return { refuse: '트레이닝에서 오늘 운동을 먼저 만들어 주세요.' };
  if (
    core.doneIds.size ||
    (await prisma.trainingSession.findFirst({
      where: { userId: user.id, date: dbDate(day) },
      select: { id: true },
    }))
  )
    return { refuse: '이미 시작한 운동은 여기서 바꿀 수 없어요.' };
  if (
    !core.hasCheckinToday ||
    core.picked.halted ||
    core.plan.halted ||
    core.plan.needsPainCheck ||
    core.unsafeShown ||
    core.droppedForSafety ||
    core.shownPicks.length !== plan.picks.length
  )
    return { refuse: '오늘 체크인과 운동 목록을 먼저 확인해 주세요.' };
  const allowMore = canIncreaseToday(user, core);
  return {plan,setup,core,allowMore};
}

async function snapshot(user: UserForToday, day: string, input: Core | null, target: number) {
  const data=await editableDay(user,day,input);
  if (!data.plan) return {refuse:data.refuse};
  const {plan,setup,core,allowMore}=data;
  const result = fitDuration(plan, new Map(core.library.map((ex) => [ex.id, ex])), target, allowMore);
  if ('problem' in result) {
    switch (result.problem) {
      case 'minimum':
        return {
          refuse: '핵심 운동을 남기려면 최소 약 ' + result.minutes + '분이 필요해요. 오늘 일정은 그대로예요.',
        };
      case 'unchanged':
        return { refuse: '지금 구성도 예상 ' + result.minutes + '분이에요.' };
      case 'limit':
        return {
          refuse: '요청한 시간 안에 세트를 더 넣기 어려워요. 지금은 약 ' + result.minutes + '분 걸려요.',
        };
      case 'blocked':
        return { refuse: '오늘은 이 운동의 세트 수를 더 늘릴 수 없어요.' };
      default:
        return { refuse: '이 일정은 시간을 따로 바꿀 수 없어요.' };
    }
  }
  const check = await prisma.dailyCheckin.findUnique({
    where: { userId_date: { userId: user.id, date: dbDate(day) } },
    select: { updatedAt: true },
  });
  const token = offerToken([user.id, day, setup, check, result]);
  return { result, token, setup };
}

export async function durationPreview(
  user: UserForToday,
  day: string,
  core: Core | null,
  target: number,
  locale: CoachLocale
) {
  const snap = await snapshot(user, day, core, target);
  if (!snap.result) return { refuse: snap.refuse };
  const { before, plan, main, changes, removed } = snap.result;
  const L = cardCopyOf(locale);
  const tr = (ko: string, en: string, ja: string) => (locale === 'en' ? en : locale === 'ja' ? ja : ko);
  const lines = [
    tr('예상 시간', 'Estimated time', '予想時間') +
      ' · ' +
      L.slot.minutes(before) +
      ' → ' +
      L.slot.minutes(plan.estimatedMinutes!),
    tr('유지', 'Keep', '維持') + ' · ' + main,
    ...(plan.theme.key === 'recovery'
      ? []
      : [
          tr(
            '별도 워밍업 시간은 제외했어요.',
            'Separate warm-up time is excluded.',
            '別のウォームアップ時間は含みません。'
          ),
        ]),
    ...changes.map((c) => c.title + ' · ' + c.from + ' → ' + c.to + tr('세트', ' sets', 'セット')),
    ...(removed.length ? [tr('오늘만 제외', 'Skip today', '今日は除外') + ' · ' + removed.join(', ')] : []),
  ];
  return {
    minutes: plan.estimatedMinutes,
    card: {
      tool: 'change_today',
      title: tr(
        '오늘 운동 · ' + target + '분에 맞추기',
        'Today · ' + target + ' min',
        '今日の運動 · ' + target + '分に調整'
      ),
      lines,
      cta: L.cta.apply,
      args: { kind: 'duration', day, target, token: snap.token },
    },
  };
}

export async function prepareDuration(user: UserForToday, args: Record<string, unknown>) {
  const now = appNow(),
    day = toDateKey(now);
  if (args.day !== day || typeof args.target !== 'number' || typeof args.token !== 'string') return null;
  const snap = await snapshot(user, day, await loadTodayCore(user, now), args.target);
  if (!snap.result || snap.token !== args.token) return null;
  return approvedPlanWrite(user.id,day,snap.setup,snap.result.plan);
}

export function approvedPlanWrite(userId:string,day:string,setup:NonNullable<Core['todaySetup']>,plan:NonNullable<Core['savedPlan']>) {
  return async (tx: Prisma.TransactionClient) => {
    const where = { userId, date: dbDate(day) };
    if (
      (await tx.trainingSession.findFirst({ where, select: { id: true } })) ||
      (await tx.userExerciseLog.findFirst({
        where: { ...where, completed: true },
        select: { exerciseId: true },
      }))
    )
      return false;
    const saved = await tx.dailyTrainingSetup.updateMany({
      where: {
        ...where,
        generatedAt: setup.generatedAt,
        availableEquipment: { equals: setup.availableEquipment },
        plan: { equals: setup.plan as Prisma.InputJsonValue },
      },
      data: { plan: plan as unknown as Prisma.InputJsonValue },
    });
    return saved.count === 1;
  };
}
