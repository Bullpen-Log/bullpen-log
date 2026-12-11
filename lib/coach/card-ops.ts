import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { requireUser } from '@/lib/dal';
import type { CoachLocale } from '@/lib/coach/locale';
import { appNow } from '@/lib/clock';
import { ageOn } from '@/lib/analysis-consent';
import { pickWorkoutKind } from '@/lib/checkin';
import { dbDate } from '@/lib/nutrition/days';
import { findFocus } from '@/lib/report/personalize';
import { copyOf } from '@/lib/coach/server-copy';
import { cardCopyOf } from '@/lib/coach/card-copy';
import { coachWeekBase } from '@/lib/coach/today';
import { ASSIST_TOOLS, prepareAssist } from '@/lib/coach/assist';
import { prepareCoachAdjust } from '@/lib/coach/adjust-op';
import { prepareRemakeToday } from '@/lib/coach/today-sync';
import { prepareTrainingPrefs } from '@/lib/day-card-ops';
import { WORKING_OUT_ERROR as PLAN_WORKING_OUT_ERROR, addToTodayPlanTx, afterPlanEdit, removeFromTodayPlanTx } from '@/lib/report/plan-edit-ops';
import { WORKING_OUT_ERROR } from '@/lib/training/today-plan';

/**
 * 코치 카드 실행의 두 쪽(2026-12-11 COACH-AUDIT-FIX 11 · GPT PostgreSQL 검수) — 공유 Prisma 를 트랜잭션 범위로 바꾸지 않고,
 * 카드마다 ① prepare: 울타리 밖에서 읽기 · 계산 · 검사만(쓰기 · 알림 · 화면 다시 그리기 없음)
 *          ② write(tx): 사용자 잠금 · 동의 울타리 트랜잭션 안에서 그 tx 하나로만 쓴다(다른 연결 · 캐시 · after() 금지, 필요한 다시 보기는 tx 로)
 *          ③ after(): 커밋된 뒤에만 — revalidatePath · 알림 다시 정하기 · 캐시 비우기 같은 트랜잭션 밖 일
 * 로 나눈다. applyCoachCard(app/actions/coach-chat.ts)가 prepare → 울타리(잠금 · 동의 · 카드 · 오늘 날짜 다시 보기 → write → 날짜 다시 보기 → 끝 표시) → after 차례로 부른다.
 * 같은 서버 동작의 손으로 쓰는 길(앱 · 웹)은 같은 prepare/write/after 를 자기 트랜잭션으로 부른다 — 동작은 그대로.
 */
export type CardResult = { ok: true } | { error: string };
export type CardUser = Awaited<ReturnType<typeof requireUser>>;
export type CardWrite = {
  write: (tx: Prisma.TransactionClient) => Promise<CardResult>;
  after: () => Promise<void>;
};

/** 카드 도구(change_week · change_today · ASSIST_TOOLS)의 실행 준비 — 오류면 아무것도 쓰지 않는다 */
export async function prepareCardOp(user: CardUser, tool: string, args: Record<string, unknown>, locale: CoachLocale): Promise<CardWrite | { error: string }> {
  const op = await prepareOp(user, tool, args, locale);
  if ('error' in op) return op;
  /* 준비와 커밋 사이에 운동을 시작했으면 tx 안의 다시 보기가 앱 공통 한국어 글을 낸다 — 카드에서는 그 사람 언어로(감사 26) */
  return {
    write: async (tx) => {
      const r = await op.write(tx);
      return 'error' in r && (r.error === WORKING_OUT_ERROR || r.error === PLAN_WORKING_OUT_ERROR) ? { error: copyOf('workoutStarted', locale) } : r;
    },
    after: op.after,
  };
}

async function prepareOp(user: CardUser, tool: string, args: Record<string, unknown>, locale: CoachLocale): Promise<CardWrite | { error: string }> {
  if (tool === 'change_week') return prepareCoachAdjust(user, args.adjust, args.token, locale);
  if (tool === 'change_today') return prepareTodayChange(user, args, locale);
  if (ASSIST_TOOLS.has(tool)) return prepareAssist(user, tool, args, locale);
  return { error: cardCopyOf(locale).errors.cannotRun };
}

/**
 * 오늘 운동 바꾸기 카드(개인 비서 2단계) — 운동을 시작한 뒤에는 안 된다(카드를 만든 뒤 시작했어도 — 시작은 이 잠금 밖이라 커밋 때 tx 로 다시 본다).
 * 운동량 · 부위 · 종류는 오늘 운동을 같은 만들기 길로 다시 짜고(lib/coach/today-sync.ts prepareRemakeToday — 몸 신호 · 안전 규칙이 먼저다),
 * 빼기 · 더하기 · 바꾸기는 운동 화면의 고치기와 같은 쓰기(lib/report/plan-edit-ops.ts)다 — 바꾸기의 빼기 · 더하기는 한 트랜잭션이라 더하기가 막히면
 * 빼기도 되돌려진다. 성장기 양 늘리기는 여기서도 다시 막는다. 오류 글은 예전 app/actions/coach-chat.ts applyTodayChange 그대로.
 */
async function prepareTodayChange(user: CardUser, args: Record<string, unknown>, locale: CoachLocale): Promise<CardWrite | { error: string }> {
  const { today, locked } = await coachWeekBase(user.id);
  if (locked(today)) return { error: copyOf('workoutStarted', locale) };
  const op = await todayChangeOp(user, today, args, locale);
  if ('error' in op) return op;
  return {
    write: async (tx) => ((await coachWeekBase(user.id, tx)).locked(today) ? { error: copyOf('workoutStarted', locale) } : op.write(tx)),
    after: op.after,
  };
}

async function todayChangeOp(user: CardUser, today: string, args: Record<string, unknown>, locale: CoachLocale): Promise<CardWrite | { error: string }> {
  const k = args.kind;
  if (k === 'lighter' || k === 'harder') {
    if (k === 'harder' && (ageOn(user.birthDate, appNow()) ?? 0) < 16) return { error: copyOf('youthNoHarder', locale) };
    return prepareRemakeToday(user, today, { coachVolume: k });
  }
  if (k === 'focus' || k === 'workout') {
    const row = await prisma.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: user.id, date: dbDate(today) } }, select: { preferredWorkout: true, preferredParts: true } });
    const parts = (row?.preferredParts ?? []).filter((p) => !findFocus(p));
    const focus = k === 'focus' ? String(args.focus) : ((row?.preferredParts ?? []).find((p) => findFocus(p)) ?? null);
    const workout = k === 'workout' ? String(args.workout) : pickWorkoutKind(row?.preferredWorkout);
    /* 고른 종류 · 부위를 저장하고(탭 카드와 같은 쓰기) 저장한 것처럼 읽어 자동 맞춤으로 다시 짠다 — 둘 다 같은 트랜잭션에서 */
    const prefs = await prepareTrainingPrefs(user.id, { date: today, workout, parts, focus });
    if (!('write' in prefs)) return { error: prefs.error };
    const remake = await prepareRemakeToday(user, today, { auto: true, prefs: prefs.saved });
    return {
      write: async (tx) => {
        const saved = await prefs.write(tx);
        if (!saved.ok) return { error: saved.error };
        return remake.write(tx);
      },
      after: async () => {
        await prefs.after();
        await remake.after();
      },
    };
  }
  const id = (v: unknown) => (typeof v === 'string' ? v : '');
  if (k === 'remove') return { write: (tx) => removeFromTodayPlanTx(tx, user.id, id(args.id)), after: afterPlanEdit };
  if (k === 'add') return { write: (tx) => addToTodayPlanTx(tx, user.id, id(args.id)), after: afterPlanEdit };
  if (k === 'swap')
    return {
      write: async (tx) => {
        const out = await removeFromTodayPlanTx(tx, user.id, id(args.out));
        return 'error' in out ? out : addToTodayPlanTx(tx, user.id, id(args.in));
      },
      after: afterPlanEdit,
    };
  return { error: copyOf('cardCannotRun', locale) };
}
