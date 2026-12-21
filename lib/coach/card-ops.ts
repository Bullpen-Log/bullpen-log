import 'server-only';
import { prepareLive } from '@/lib/coach/live-workout';
import { prepareCompound } from '@/lib/coach/compound';
import { prepareTargets } from '@/lib/coach/exercise-target';
import { prepareDuration } from '@/lib/coach/duration-store';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { requireUser } from '@/lib/dal';
import type { CoachLocale } from '@/lib/coach/locale';
import type { CardReceipt } from '@/lib/coach/card';
import { afterPitchEdit, loadPitchRows, writePitchPatch, writePitchRestore, type PitchBefore, type PitchWrite } from '@/lib/pitch-log-op';
import { resolvePitch, savedSentence } from '@/lib/coach/pitch-ref';
import { lookbackFloor } from '@/lib/coach/lookback';
import type { EditArgs, UndoArgs } from '@/lib/coach/record-tools';
import { decideAccess } from '@/lib/release-access';
import { releaseStage } from '@/lib/release-gate';
import { appNow } from '@/lib/clock';
import { ageOn } from '@/lib/analysis-consent';
import { LOW_CONDITION_THRESHOLD, pickWorkoutKind } from '@/lib/checkin';
import { dbDate } from '@/lib/nutrition/days';
import { findFocus } from '@/lib/report/personalize';
import { allExercises } from '@/lib/library-cache';
import { acceptWorkoutOffer } from '@/lib/coach/workout-offer-store';
import { copyOf } from '@/lib/coach/server-copy';
import { cardCopyOf } from '@/lib/coach/card-copy';
import { coachWeekBase } from '@/lib/coach/today';
import { ASSIST_TOOLS, prepareAssist } from '@/lib/coach/assist';
import { prepareEventUndo } from '@/lib/coach/calendar-ops';
import { prepareMemoryCard } from '@/lib/coach/memory-tools';
import { STATE_CAP, isStateDomain, prepareStateUndo, withReceipt } from '@/lib/coach/state-ops';
import { prepareCoachAdjust } from '@/lib/coach/adjust-op';
import { prepareRemakeToday } from '@/lib/coach/today-sync';
import { prepareTrainingPrefs } from '@/lib/day-card-ops';
import { WORKING_OUT_ERROR as PLAN_WORKING_OUT_ERROR, addToTodayPlanTx, afterPlanEdit, removeFromTodayPlanTx } from '@/lib/report/plan-edit-ops';
import { WORKING_OUT_ERROR } from '@/lib/training/today-plan';
import { toDateKey } from '@/lib/pitch-stats';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { HEALTH_PURPOSE, healthConsentOf } from '@/lib/health-consent';

/**
 * 코치 카드 실행의 두 쪽(2026-12-11 COACH-AUDIT-FIX 11 · GPT PostgreSQL 검수) — 공유 Prisma 를 트랜잭션 범위로 바꾸지 않고,
 * 카드마다 ① prepare: 울타리 밖에서 읽기 · 계산 · 검사만(쓰기 · 알림 · 화면 다시 그리기 없음)
 *          ② write(tx): 사용자 잠금 · 동의 울타리 트랜잭션 안에서 그 tx 하나로만 쓴다(다른 연결 · 캐시 · after() 금지, 필요한 다시 보기는 tx 로)
 *          ③ after(): 커밋된 뒤에만 — revalidatePath · 알림 다시 정하기 · 캐시 비우기 같은 트랜잭션 밖 일
 * 로 나눈다. applyCoachCard(app/actions/coach-chat.ts)가 prepare → 울타리(잠금 · 동의 · 카드 · 오늘 날짜 다시 보기 → write → 날짜 다시 보기 → 끝 표시) → after 차례로 부른다.
 * 같은 서버 동작의 손으로 쓰는 길(앱 · 웹)은 같은 prepare/write/after 를 자기 트랜잭션으로 부른다 — 동작은 그대로.
 */
/** code — stale: 카드를 만든 뒤 묶은 입력이 바뀜(다시 누르게 하지 않음) · consent: 지금 건강 동의가 없음 */
/** receipt — 기록에 묶인 카드(고치기 · 되돌리기)만: 커밋과 함께 카드에 남긴다. op · at 은 부르는 쪽(applyCoachCard)이 채운다 */
export type CardResult = { ok: true; receipt?: Omit<CardReceipt, 'op' | 'at'>; undid?: { messageId: string; cardId: string } } | { error: string; code?: 'stale' | 'consent' };
export type CardUser = Awaited<ReturnType<typeof requireUser>>;
export type CardWrite = {
  write: (tx: Prisma.TransactionClient) => Promise<CardResult>;
  after: () => Promise<void>;
};

/*
 * 건강 입력(R2 C12) — 체크인의 몸 상태로 짜는 카드(암케어 · 오늘 운동 다시 짜기)는 지금 건강 동의가 있어야 읽는다. 그런 카드와, 오늘 계획을 다시 짜며
 * 체크인을 읽을 수 있는 주간 바꾸기는 준비할 때 본 동의 · 몸 상태 칸을 쓰는 트랜잭션 안에서 그 줄들을 잠그고(FOR UPDATE — 그새 바꾸는 쪽은 커밋을 기다린다)
 * 다시 견준다. 다르면 아무것도 쓰지 않고 카드도 '함'으로 두지 않는다. 손으로 하는 길(앱 화면)은 이 울타리를 타지 않는다
 */
const REMAKE_KINDS = new Set(['lighter', 'harder', 'focus', 'workout', 'workout_offer', 'duration', 'targets', 'compound', 'live']);
const readsHealth = (tool: string, args: Record<string, unknown>) => tool === 'armcare_today' || (tool === 'change_today' && REMAKE_KINDS.has(String(args.kind)));
const watchesHealth = (tool: string, args: Record<string, unknown>) => readsHealth(tool, args) || tool === 'change_week';
/** 몸 상태 칸만(던질 계획 · 먹은 것 · 메모 · 고른 운동은 빼고) */
const BODY = { shoulder: true, elbow: true, wrist: true, lowerBack: true, lowerBody: true, condition: true, sleep: true, sleepHours: true, soreness: true, armFatigue: true, armPainSpots: true, armPainLevel: true, bodySpots: true, sleepQuality: true } as const;
type HealthDb = Pick<Prisma.TransactionClient, 'analysisConsent' | 'dailyCheckin'>;
/** 지금 건강 동의의 정체 — 유효하면 철회 안 된 동의 기록 id 들(거두고 다시 동의하면 같은 시각이어도 바뀐다), 아니면 null */
async function grantOf(db: HealthDb, userId: string): Promise<string | null> {
  const rows = await consentRecordsOf(userId, HEALTH_PURPOSE, db);
  if (!healthConsentOf(rows).valid) return null;
  return rows.filter((r) => !r.revokedAt).map((r) => r.id).sort().join(',');
}
const bodyOf = async (db: HealthDb, userId: string, today: string) =>
  JSON.stringify(await db.dailyCheckin.findUnique({ where: { userId_date: { userId, date: dbDate(today) } }, select: BODY }));

/** 카드 도구(change_week · change_today · ASSIST_TOOLS)의 실행 준비 — 오류면 아무것도 쓰지 않는다 */
export async function prepareCardOp(user: CardUser, tool: string, args: Record<string, unknown>, locale: CoachLocale, speech: 'polite' | 'casual' = 'polite'): Promise<CardWrite | { error: string; code?: 'stale' | 'consent' }> {
  if (tool === 'undo_change' && isStateDomain(args.domain)) {
    if (!decideAccess(user, STATE_CAP[args.domain], { stage: releaseStage() }).allowed) return { error: cardCopyOf(locale).errors.unavailable };
    if (typeof args.ref !== 'string' || typeof args.revision !== 'string' || !args.before) return { error: copyOf('cardCannotRun', locale) };
    return prepareStateUndo(user.id, args as Parameters<typeof prepareStateUndo>[1], locale);
  }
  if (tool === 'memory') return prepareMemoryCard(user.id, args, locale);
  if (tool === 'edit_pitch_log' || tool === 'undo_change') return preparePitchCard(user, tool, args, locale, speech);
  const today = toDateKey(appNow());
  const watch = watchesHealth(tool, args);
  /* 동의부터 — 없으면 몸 상태를 읽지 않는다(주간 바꾸기도 오늘을 몸 상태로 다시 짜야 하면 읽기 전에 막는다 — lib/coach/adjust-op.ts) */
  const grant = watch ? await grantOf(prisma, user.id) : null;
  if (readsHealth(tool, args) && !grant) return { error: copyOf('healthConsentNeeded', locale), code: 'consent' };
  const body = grant ? await bodyOf(prisma, user.id, today) : null;
  const op = await prepareOp(user, tool, args, locale, !!grant);
  if ('error' in op) return op;
  /* 준비와 커밋 사이에 운동을 시작했으면 tx 안의 다시 보기가 앱 공통 한국어 글을 낸다 — 카드에서는 그 사람 언어로(감사 26) */
  return {
    write: async (tx) => {
      if (watch) {
        await tx.$queryRaw`SELECT id FROM "AnalysisConsent" WHERE "userId" = ${user.id} AND purpose = 'health' FOR UPDATE`;
        if ((await grantOf(tx, user.id)) !== grant) return { error: copyOf('cardInputsChanged', locale), code: 'stale' };
        /* 몸 상태는 동의가 있었을 때만 읽었고, 그때만 다시 본다 */
        if (grant) {
          await tx.$queryRaw`SELECT id FROM "DailyCheckin" WHERE "userId" = ${user.id} AND date = ${today}::date FOR UPDATE`;
          if ((await bodyOf(tx, user.id, today)) !== body) return { error: copyOf('cardInputsChanged', locale), code: 'stale' };
        }
      }
      const r = await withReceipt(tx, user.id, tool, args, locale, () => op.write(tx));
      return 'error' in r && (r.error === WORKING_OUT_ERROR || r.error === PLAN_WORKING_OUT_ERROR) ? { error: copyOf('workoutStarted', locale) } : r;
    },
    after: op.after,
  };
}

/**
 * 투구 기록 고치기 · 되돌리기(COACH-V2-1216 4단계) — 그 줄을 잠그고 카드가 본 판일 때만 쓴다(lib/pitch-log-op.ts). 결과 한 줄은 저장된 값과
 * 바로 앞 같은 종류 기록을 같은 트랜잭션에서 다시 읽어 쓴다.
 */
function preparePitchCard(user: CardUser, tool: string, args: Record<string, unknown>, locale: CoachLocale, speech: 'polite' | 'casual'): CardWrite | { error: string; code?: 'stale' } {
  if (tool === 'undo_change' && args.domain === 'calendar') {
    if (!decideAccess(user, 'calendar', { stage: releaseStage() }).allowed) return { error: cardCopyOf(locale).errors.unavailable };
    if (typeof args.ref !== 'string' || typeof args.revision !== 'string' || !args.before) return { error: copyOf('cardCannotRun', locale) };
    return prepareEventUndo(user.id, args as Parameters<typeof prepareEventUndo>[1], locale);
  }
  if (!decideAccess(user, 'records', { stage: releaseStage() }).allowed) return { error: cardCopyOf(locale).errors.unavailable };
  const undo = tool === 'undo_change';
  const a = args as Partial<EditArgs & UndoArgs>;
  const id = undo ? a.ref : a.id;
  if (typeof id !== 'string' || typeof a.revision !== 'string' || (undo ? a.domain !== 'pitch' || !a.before : !a.patch)) return { error: copyOf('cardCannotRun', locale) };
  return {
    write: async (tx) => {
      const r: PitchWrite = undo
        ? await writePitchRestore(tx, user.id, { id, revision: a.revision!, before: a.before as PitchBefore })
        : await writePitchPatch(tx, user.id, { id, revision: a.revision!, patch: a.patch! });
      if ('error' in r) return r.error === 'invalid' ? { error: r.text ?? copyOf('cardCannotRun', locale) } : { error: copyOf(r.error === 'gone' ? 'recordGone' : 'recordChanged', locale), code: 'stale' };
      const today = toDateKey(appNow());
      const rows = await loadPitchRows(tx, user.id, { date: { gte: dbDate(lookbackFloor(today)), lte: dbDate(r.now.date) } });
      const prev = resolvePitch(rows, { which: 'previous' }, r.now);
      const what = { count: 'pitchCount' in r.before, type: 'sessionType' in r.before, effort: 'effortPct' in r.before || 'intensity' in r.before };
      const line = savedSentence(undo ? 'undo' : 'edit', r.now, what, prev.kind === 'one' ? prev.row : null, locale, speech);
      return {
        ok: true,
        /* 되돌리기의 앞 값은 남기지 않는다 — 다음 '되돌려줘'가 되돌린 것을 다시 하지 않고 그 앞의 바꾸기로 간다 */
        receipt: { domain: 'pitch', ref: id, revision: r.revision, before: undo ? null : r.before, line, views: [`pitch:${r.now.date}`] },
        ...(undo && typeof a.messageId === 'string' && typeof a.cardId === 'string' ? { undid: { messageId: a.messageId, cardId: a.cardId } } : {}),
      };
    },
    after: afterPitchEdit,
  };
}

async function prepareOp(user: CardUser, tool: string, args: Record<string, unknown>, locale: CoachLocale, health: boolean): Promise<CardWrite | { error: string; code?: 'stale' | 'consent' }> {
  if (tool === 'change_week') return prepareCoachAdjust(user, args.adjust, args.token, locale, health);
  if (tool === 'change_today' && args.kind === 'live') {
    const save = await prepareLive(user, args);
    const stale = { error: '운동 기록이나 목록이 바뀌었어요. 운동 화면에서 다시 요청해 주세요.', code: 'stale' as const };
    if (!save) return stale;
    return { write: async tx => await save(tx) ? { ok: true } : stale, after: afterPlanEdit };
  }
  if (tool === 'change_today' && (args.kind === 'duration' || args.kind === 'targets' || args.kind === 'compound')) {
    const save = args.kind === 'compound' ? await prepareCompound(user, args) : args.kind === 'duration' ? await prepareDuration(user, args) : await prepareTargets(user, args);
    const stale = { error: copyOf('cardInputsChanged', locale), code: 'stale' as const };
    if (!save) return stale;
    return { write: async tx => await save(tx) ? { ok: true } : stale, after: afterPlanEdit };
  }
  if (tool === 'change_today' && args.kind === 'workout_offer') {
    const library = await allExercises();
    // 대화에 저장한 제안만 재검증하고 그 한 세트만 변경한다. 일반 다시 만들기를 호출하지 않는다.
    return {
      write: async (tx) => {
        const result = await acceptWorkoutOffer(tx, user, args, locale, library);
        return result === 'applied' ? { ok: true } : { error: copyOf(result, locale), code: 'stale' };
      },
      after: afterPlanEdit,
    };
  }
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
    /* 카드를 만든 뒤 낮은 컨디션으로 체크인했을 수 있다 — 누를 때와 쓰는 트랜잭션 안에서 다시 본다 */
    const low = async (db: Prisma.TransactionClient) => k === 'harder' && ((await db.dailyCheckin.findFirst({ where: { userId: user.id, date: dbDate(today) }, select: { condition: true } }))?.condition ?? 10) <= LOW_CONDITION_THRESHOLD;
    if (await low(prisma)) return { error: copyOf('lowNoHarder', locale) };
    const op = await prepareRemakeToday(user, today, { coachVolume: k });
    return { ...op, write: async (tx) => ((await low(tx)) ? { error: copyOf('lowNoHarder', locale) } : op.write(tx)) };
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
