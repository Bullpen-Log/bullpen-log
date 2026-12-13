import 'server-only';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { allowFeature } from '@/lib/release-gate';
import { getCurrentUser } from '@/lib/dal';
import { dbDate } from '@/lib/nutrition/days';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { remakeFieldsOf } from '@/lib/report/state-notice';
import type { CoachVolume } from '@/lib/report/volume';
import { prepareTodayPlan, type SavedTodayPrefs, type TodayPlanUser } from '@/lib/training/today-plan';
import { NOTHING_TO_WRITE, isErrorResult, runTxOp, type TxOp } from '@/lib/tx-op';
import type { DaySlot } from '@/lib/coach/week';

/**
 * 하루의 주인 하나(개인 비서 2단계, 2026-11-20 김민: "코치와 오늘의 운동이 따로 놀면 안 된다") — 코치가 오늘을 바꾸면 오늘 운동도 같은 만들기
 * 길(lib/training/today-plan.ts prepareTodayPlan — 웹 · 앱의 generateTodayPlan 과 같은 계산)로 다시 짠다. 운동을 시작한 날은 오늘이 잠겨
 * 부르는 쪽이 여기 오지 않는다.
 * 2026-12-11 COACH-AUDIT-FIX 11 — 코치 카드가 사용자 잠금 · 동의 울타리 트랜잭션 안에서 쓰도록 준비(읽기 · 계산) · write(tx) · after 로 나눴다.
 */

type Written = { ok: true } | { error: string };

/** 다시 짜기의 선택 — prefs · coachSlots 는 같은 트랜잭션에서 먼저 쓸 것(코치 카드)을 쓴 것처럼 읽게 한다 */
export type RemakeOptions = {
  coachVolume?: CoachVolume | null;
  auto?: boolean;
  prefs?: SavedTodayPrefs | null;
  coachSlots?: DaySlot[] | null;
};

/**
 * 오늘 운동을 지금 상태로 다시 짤 준비 — 만든 판이 있으면 그 칸 그대로(다시 만들기 띠와 같은 remakeFieldsOf), 없으면 자동 맞춤으로 새로.
 * auto 를 주면 자동 맞춤으로(코치가 부위 · 종류를 바꾼 날 — 자동 맞춤이 오늘 고른 부위 · 종류를 읽는다), coachVolume 을 주면 그 운동량으로.
 * 체크인이 없으면 아무것도 안 쓰고 지나간다(만들기 쪽 규칙 그대로 — 예전에는 만들기의 redirect 를 삼켰다). 돌아갈 곳은 늘 '/training'(앱 길과 같다).
 */
export async function prepareRemakeToday(user: TodayPlanUser, today: string, opts: RemakeOptions = {}): Promise<TxOp<Written>> {
  const row = await prisma.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: user.id, date: dbDate(today) } }, select: { plan: true, availableEquipment: true } });
  const saved = readDailyPlan(row?.plan);
  const base = saved
    ? remakeFieldsOf(saved, { returnTo: '/training', availableToday: row?.availableEquipment })
    : [['mode', 'auto'] as [string, string], ...(row?.availableEquipment ?? []).map((n) => ['availableEquipment', n] as [string, string])];
  const fields = base.filter(([k]) => k !== 'coachVolume' && !(opts.auto && ['mode', 'sourceKind', 'sourceFocus'].includes(k)));
  if (opts.auto) fields.push(['mode', 'auto']);
  const volume = opts.coachVolume === undefined ? saved?.coachVolume : opts.coachVolume;
  if (volume) fields.push(['coachVolume', volume]);
  /* 앱 길(generateAppTodayPlan)과 같은 폼 — 돌아갈 곳 칸은 늘 '/training' */
  const formData = new FormData();
  for (const [k, v] of fields) if (k !== 'returnTo') formData.append(k, v);
  formData.set('returnTo', '/training');
  const op = await prepareTodayPlan(user, formData, { prefs: opts.prefs, coachSlots: opts.coachSlots });
  const refresh = async () => revalidatePath('/training');
  if (op.kind === 'noCheckin') return { write: NOTHING_TO_WRITE.write, after: refresh };
  return {
    write: op.write,
    after: async () => {
      await op.after();
      await refresh();
    },
  };
}

/**
 * 코치 일정이 오늘을 바꾸면(applyCoachAdjust · 조정 카드) 이미 만든 오늘 운동도 같이 — 오늘이 운동 없는 칸이 되면 만든 판을 걷고,
 * 운동 칸이면 다시 짠다(자동 맞춤이 코치 시간을 그대로 읽는다 — week 를 같은 트랜잭션에서 먼저 쓰므로 그 칸으로 본다). 아직 안 만든 날은 그대로.
 */
/**
 * 이 바꾸기가 오늘 운동을 몸 상태로 다시 짜게 되나(R2 C12) — prepareSyncToday 와 같은 조건, 몸 상태는 읽지 않는다(오늘 계획이 있나만).
 * 코치 카드가 건강 동의 없이 주간을 바꿀 때 이것이 참이면 읽기 전에 막는다(lib/coach/adjust-op.ts)
 */
export async function remakesToday(userId: string, week: DaySlot[], today: string, changed: readonly string[]): Promise<boolean> {
  if (!changed.includes(today)) return false;
  const row = await prisma.dailyTrainingSetup.findUnique({ where: { userId_date: { userId, date: dbDate(today) } }, select: { plan: true } });
  if (!readDailyPlan(row?.plan)) return false;
  return !!week.find((s) => s.date === today)?.items.some((x) => x.kind === 'train' || x.kind === 'program');
}

export async function prepareSyncToday(user: TodayPlanUser, week: DaySlot[], today: string, changed: readonly string[]): Promise<TxOp<Written>> {
  if (!changed.includes(today)) return NOTHING_TO_WRITE;
  const row = await prisma.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: user.id, date: dbDate(today) } }, select: { plan: true } });
  if (!readDailyPlan(row?.plan)) return NOTHING_TO_WRITE;
  const works = week.find((s) => s.date === today)?.items.some((x) => x.kind === 'train' || x.kind === 'program');
  if (works) return prepareRemakeToday(user, today, { coachSlots: week });
  return {
    write: async (tx) => {
      await tx.dailyTrainingSetup.updateMany({ where: { userId: user.id, date: dbDate(today) }, data: { plan: Prisma.DbNull, generatedAt: null } });
      return { ok: true };
    },
    after: async () => revalidatePath('/training'),
  };
}

/**
 * 손으로 부르는 다시 짜기 — 로그인한 사람으로 준비하고 트랜잭션 하나로 쓴다. 지금 제품 길은 부르지 않는다(카드 실행 lib/coach/card-ops.ts 는
 * prepareRemakeToday 를 제 울타리에서 부른다). scripts/coach-card-ops-selftest.mts 가 예전 차례(저장 → 다시 짜기)와 견주는 기준으로 쓴다.
 */
export async function remakeToday(userId: string, today: string, opts: { coachVolume?: CoachVolume | null; auto?: boolean } = {}): Promise<void> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user || user.id !== userId) {
    revalidatePath('/training');
    return;
  }
  /* 막혀도(운동 중) 예전처럼 결과 없이 트레이닝만 다시 그린다 */
  const r = await runTxOp(await prepareRemakeToday(user, today, opts));
  if (isErrorResult(r)) revalidatePath('/training');
}
