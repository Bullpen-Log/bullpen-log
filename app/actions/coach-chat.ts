'use server';

import { asksWhatToCheckKo, heatEmergencyKo, knowledgeContextKo, knowledgeWordingKo, sorenessAdviceKo, throwingFatigueStopKo, youthArmStopKo } from '@/lib/coach/knowledge-guidance';
import { correctedPitchKo, revisedGoalKo } from '@/lib/coach/dialogue/ko-pitch';
import { finishLessonKo, lessonScopeKo, observationHintKo, unknownGameCountKo } from '@/lib/coach/dialogue/ko-lesson';
import { recentGameStopKo, gameMinimumKo, followUpKo, durationExplanationKo, verifyAdviceKo, exampleRecallKo } from '@/lib/coach/dialogue/ko-continuity';
import { pitchRead, pitchAnswer } from '@/lib/coach/pitch-evidence';
import { latestPitchEvidence, selectedRecord, selectedRecordLabel, type SelectedEvidence } from '@/lib/coach/selected-record';
import { attachLines, readAttach, type Attach } from '@/lib/coach/attach';
import { isOutingTitle } from '@/lib/calendar-event';
import { focusIntent, focusContext, focusRead, receiptLine, asksFocusAdvice, type CoachingFocus } from '@/lib/coach/coaching-focus';
import { proposeFocus } from '@/lib/coach/memory-tools';
import { planFirst, observationReply } from '@/lib/coach/first-conversation';
import { startersOf, type Starters } from '@/lib/coach/starters';
import { weekdayOf, type DaySlot } from '@/lib/coach/week';
import {
  adoptLooseMessages,
  clearMarkOf,
  clearedSince,
  type ClearMark,
  clearThreads,
  deleteThread,
  dropAllThreads,
  ensureMain,
  findMain,
  findPlainThread,
  lockCoachChat,
  lockCoachBudget,
  type Replay,
  findReplay,
  findSourceThread,
  legacyView,
  listThreads,
  openSeat,
  requestCleared,
  saveTurnChecked,
  seatBlock,
  clearThreadSource,
  renameThread,
  threadHistory,
  threadMessages,
  threadSource,
  type ThreadMessageRow,
  searchMessages,
  searchTitles,
  threadMessagesAround,
} from '@/lib/coach/threads';
import { SEARCH_PAGE, SEARCH_QUERY_MAX, SEARCH_TITLE_MAX, cleanTitle, isUuid, readSource, searchCursor, searchCursorOf, searchQueryOf, snippetAround, sourceKey, type ThreadSource } from '@/lib/coach/thread-rules';
import { COACH_IDS, TOUGH_WARNING_V, briefReminder, coachingContext, effectiveStyle, readStylePatch, styleRule, type CoachId, type CoachStyle, type Speech, type Strength } from '@/lib/coach/style';
import { coachName } from '@/lib/coach/names';
import { isCoachLocale, resolveCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import { requestAppLanguage } from '@/lib/coach/locale-server';
import { copyOf, tooLongText } from '@/lib/coach/server-copy';
import { loadStyle, loadVoice, rememberLocale, savedLocaleOf, saveStylePatch } from '@/lib/coach/style-db';
import { unavailableTurn, visibleCoachCard } from '@/lib/coach/feature-visibility';
import { BOUND_TOOLS, cardDayOk } from '@/lib/coach/tool-defs';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { unreadNudge, unreadMessagesOf } from '@/lib/coach/unread';
import type { Prisma } from '@prisma/client';
import { requireUser } from '@/lib/dal';
import { prisma } from '@/lib/prisma';
import { prepareCardOp, type CardResult, type CardWrite } from '@/lib/coach/card-ops';
import { withReceipt } from '@/lib/coach/state-ops';
import { askedToRemember, withoutMemoryTurns } from '@/lib/coach/memory';
import { dropMemory, coachingMemory, memoryOn, memoryReady, renewMemoryGrant } from '@/lib/coach/memory-db';
import { rulesReady } from '@/lib/coach/rules';
import { appNow } from '@/lib/clock';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { coachPaid } from '@/lib/coach-access';
import { ageOn } from '@/lib/analysis-consent';
import { coachAiConsentFor, consentRecordsOf, healthConsentFor } from '@/lib/analysis-consent-store';
import { HEALTH_PURPOSE, healthCutoffOf, historyFloorOf } from '@/lib/health-consent';
import { COACH_AI_CONSENT_V, COACH_AI_PURPOSE, coachAiConsentCopy, coachAiConsentRecordVersion, coachAiGrantId, type CoachAiConsentCopy } from '@/lib/coach/ai-consent';
import { AI_MIN_AGE, aiBlockText, aiGate, aiResetAt, capUsdOf, type AiBlock, type AiGate } from '@/lib/coach/ai-gate';
import { settleMicro, turnReserveMicro } from '@/lib/coach/ai-budget';
import { internalLeak, leakRefusal } from '@/lib/coach/prompt-leak';
import type { ActiveGoal } from '@/lib/coach/tool-defs';
import { mentionsUnavailableFeature, unavailableFeatureReply, ageBandOf, cardClaimVerdict, claimFallback, coachArmLine, contextBlock, fallbackReply, guardPitchReply, scrubCodes, scrubNames, throwsOf, type CoachAiContext, type CoachAiPitchPlan, type CoachAiWorkout } from '@/lib/coach/ai-prompt';
import { loadTrainingToday, type TrainingToday } from '@/lib/report/training-today-data';
import { dailyPitchCap } from '@/lib/report/plan';
import { type ChatTurn, type Toolbox, COACH_MODEL_CHAT, aiKeyReady, chatTurn } from '@/lib/coach/ai';
import type { CoachAdjust } from '@/lib/coach/adjust';
import { bindCards, checkConfirm, confirmTokenOf, generationOf, sameGeneration } from '@/lib/coach/confirm';
import { cardsJson } from '@/lib/coach/card-json';
import { keptOf, readCards, readEvidence, shownCard, shownReceipt, type CardEnd, type CardReceipt, type CoachCard, type ShownCard, type ShownReceipt, type TurnRef } from '@/lib/coach/card';
import { actionReply, changesIn, directViewOf, pitchUndoHelp, viewNotice, type TurnRefs } from '@/lib/coach/record-tools';
import { compareSentence } from '@/lib/coach/pitch-ref';
import { compareClaimOk, dropInventedChange, dropUnsourced, editClaimOk, openedClaimOk, openedSentence, totalsClaimOk, totalsSentence } from '@/lib/coach/fact-guard';
import { loadPitchRows } from '@/lib/pitch-log-op';
import { asksChange, readOnlyQuestion, reviseCueOf, undoMatches, withdrawsOf } from '@/lib/coach/intent';
import { releaseStage } from '@/lib/release-gate';
import { turnGuide, turnHints } from '@/lib/coach/turn-guide';
import { pendingEdit, endBoundCards, threadChoices, threadFocus } from '@/lib/coach/proposals';
import { localAnswer, type LocalAnswer } from '@/lib/coach/offline';
import { loadTodayCore } from '@/lib/report/today-data';
import { durationNoticeKo } from '@/lib/coach/dialogue/duration-request';
import { painHoldOf, writeHoldOf } from '@/lib/coach/write-hold';
import { liveView, confirmsLive, type LiveView } from '@/lib/coach/dialogue/live-request';
import { livePreview, liveStatusKo } from '@/lib/coach/live-workout';
import { decisionMode, planTurn } from '@/lib/coach/decision/policy';
import { permits, permitsInput } from '@/lib/coach/decision/tools';
import { signalsKo } from '@/lib/coach/decision/ko';
import { oneActionKo, enforceOneKo, pitchUnitsComparisonKo, type RawThrowKo } from '@/lib/coach/decision/advice-ko';
import { gatherContextKo } from '@/lib/coach/decision/evidence';
import { resolveWorkoutRequest, responseRoute } from '@/lib/coach/decision/route';
import { compoundPreview } from '@/lib/coach/compound';
import { targetClarification } from '@/lib/coach/dialogue/target-request';
import { targetPreview } from '@/lib/coach/exercise-target';
import { durationPreview } from '@/lib/coach/duration-store';
import { resultQuestion } from '@/lib/coach/workout-result';
import { showWorkoutResults } from '@/lib/coach/workout-result-store';
import { trainingQuestion } from '@/lib/coach/training-decision';
import { readTrainingDecision, todayAgenda, toolboxOf, type TodayWork } from '@/lib/coach/tools';
import { LOW_CONDITION_THRESHOLD } from '@/lib/checkin';
import { decideVolume } from '@/lib/report/volume';
import { loadTodayPicker } from '@/lib/report/training-today-data';
import { COACH_LIMITS, COACH_PRIORITIES, COACH_ROLES, WEEKDAY_LABELS, reasonTextsFor, savedOf, slotLine } from '@/lib/coach/answers';
import { slotProgressOf, slotStateOf } from '@/lib/coach/status';
import { followupReasonText } from '@/lib/coach/followup';
import { coachWeekBase } from '@/lib/coach/today';
import { withTodayCut } from '@/lib/coach/refresh';
import { coachProgressOf, coachRecordsOf, withinLabWait } from '@/lib/coach/records';
import {
  applyGoalAnswer,
  goalCardOf,
  goalFromProposal,
  goalLine,
  hasHealthWords,
  readGoalAnswer,
  sanitizeGoal,
  type CoachGoalState,
  type GoalCard,
  type GoalOffer,
} from '@/lib/coach/goal';
import { readAct, type CoachAct } from '@/lib/coach/act';
import { goalCasOf, goalLogsOf, goalStateOf, goalVersionOf } from '@/lib/coach/goal-db';
import { loadTrainingDone } from '@/lib/training-week';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { gatherFactsAndPlan } from '@/lib/report/gather';
import { ARM_LEVEL_LABEL, armStatusOf } from '@/lib/report/arm-status';
import { turnFactsKo, evidenceHintKo, verifyFactsKo } from '@/lib/coach/dialogue/ko-facts';
import { coachVoiceKo, planReasons } from '@/lib/coach/dialogue/ko-load-voice';
import { planReasonLines, readDailyPlan } from '@/lib/report/daily-plan';

/**
 * 코치 AI 대화(docs/designs/ai-coach.md 10-6) — 앱 코치 탭의 대화 시트. 답 글 + 바꿀 거리(거른 것만) → 미리보기 · 적용은 조정 단추와 같은 길
 * (app/actions/coach.ts previewCoachAdjust · applyCoachAdjust). AI 가 저장 · 적용하지 않는다.
 * 막는 판정은 lib/coach/ai-gate.ts 하나(국외 이전 동의 · 만 14세 · 열쇠 · 월 상한 · 하루 80마디). 대화는 30일 둔다(크론이 지움).
 * 출시 전 베타에는 모듈째 잠긴다(lib/release-ops.ts 'coach-chat' = 'analysis').
 */

const KEEP_DAYS = 30;
/** 보내기 하나의 마감 — 맥락 모으기부터 AI 답까지(감사 13). 남은 시간이 이보다 적으면 AI 를 부르지 않는다 */
const SEND_DEADLINE_MS = 45_000;
const SEND_MIN_TURN_MS = 10_000;
const MAX_TEXT = 500;
/*
 * 앱 문구(오류 · 막힘 · 안내)는 lib/coach/server-copy.ts 에서 언어대로(2026-12-11) — 지운 대화(gone) · 지운 뒤 늦게 끝난 보내기(cleared, 2026-12-09 R2 —
 * 저장하지 않는다) · 아직 답을 쓰는 중(busy) 등. 코치가 대화에서 하는 말이 아니라 앱이 쓴 글이라 한국어는 격식체.
 */

/**
 * 이 요청의 코치 언어(2026-12-11, docs/work-orders/coach-final-dec11.md 2절) — 앱 언어(머리글 x-bp-lang) > 계정에 남긴 언어 > 한국어.
 * 나라 · 시간대 · 이름으로 짐작하지 않는다. 앱 언어가 오면 DB 를 읽지 않는다(머리글이 없는 옛 앱만 남긴 언어를 읽는다).
 */
async function localeFor(userId: string): Promise<CoachLocale> {
  const app = requestAppLanguage();
  if (app) return app;
  const p = await prisma.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
  return resolveCoachLocale(null, savedLocaleOf(p?.notify));
}

/** 이미 읽은 알림 설정으로 이 요청의 언어 — 앱 언어 > 남긴 언어 > 한국어 */
const localeOfSaved = (notify: unknown): CoachLocale => resolveCoachLocale(requestAppLanguage(), savedLocaleOf(notify));

/**
 * 앱 언어를 계정에 남긴다(앱 밖 알림 글의 언어 · 머리글 없는 옛 앱의 기본값) — 남긴 값과 다를 때만, 사용자 잠금 안에서 다시 읽고 바뀐 칸만 쓴다
 * (알림 설정 저장과 같은 잠금 — 다른 칸을 덮지 않는다).
 */
async function keepLocale(userId: string, savedNotify: unknown): Promise<void> {
  /*
   * 계정 알림 언어는 하나(2026-12-11 결정 D26) — 알림 설정을 저장할 때(명시) 그 언어, 아니면 처음 자리 잡은 언어, 둘 다 없으면 한국어.
   * 그 밖의 요청(대화 · 다른 기기)은 비어 있을 때만 채우고 덮지 않는다 — 다른 언어 폰에서 한 번 열었다고 알림 언어가 바뀌지 않게.
   */
  const app = requestAppLanguage();
  if (!app || savedLocaleOf(savedNotify) !== null) return;
  await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, userId);
    const p = await tx.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
    if (!p || savedLocaleOf(p.notify) !== null) return;
    await rememberLocale(tx, userId, app);
  });
}

type User = Awaited<ReturnType<typeof requireUser>>;

/** 답 만들기에 읽는 오늘 체크인 — 몸 상태 칸은 건강 동의가 있을 때만 채워진다 */
type CheckinRow = { condition?: number; sleepQuality?: number | null; shoulder?: string; elbow?: string; throwPlan: string | null };

/**
 * 첫 화면 추천의 사실(UX-135 6) — 오늘 체크인의 팔 통증 · 최근 3일 투구 기록 · 이번 주 계획 · 주고받은 말이 있나. 읽기만.
 * 지금 AI 동의가 없으면 개인 추천 없이 기본 질문 · 소개만(최종 검토 P0). 체크인의 어깨 · 팔꿈치 칸은 지금 건강 동의가 있을 때만 읽는다
 * (철회 · 없음이면 남아 있는 체크인을 읽지도 않는다). 사용자가 직접 쓴 통증 말의 안전 판정(lib/coach/write-hold.ts)은 이와 상관없이 그대로
 */
async function startersFor(userId: string, aiConsented: Promise<boolean>): Promise<Starters> {
  const today = toDateKey(appNow());
  const [ai, health, said] = await Promise.all([aiConsented, healthConsentFor(userId), prisma.coachMessage.findFirst({ where: { userId }, select: { id: true } })]);
  if (!ai) return startersOf({ armPainToday: false, lastThrow: null, hasWeek: false, firstChat: !said });
  const [checkin, log, week] = await Promise.all([
    health.valid ? prisma.dailyCheckin.findFirst({ where: { userId, date: dbDate(today) }, select: { shoulder: true, elbow: true } }) : Promise.resolve(null),
    prisma.pitchLog.findFirst({
      where: { userId, date: { gte: dbDate(shiftDateKey(today, -3)), lte: dbDate(today) }, pitchCount: { gt: 0 } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      select: { date: true, sessionType: true },
    }),
    prisma.coachWeek.findFirst({ where: { userId, weekStart: dbDate(shiftDateKey(today, -weekdayOf(today))) }, select: { id: true } }),
  ]);
  return startersOf({
    armPainToday: checkin?.shoulder === '통증' || checkin?.elbow === '통증',
    lastThrow: log ? { date: keyOfDbDate(log.date), type: log.sessionType } : null,
    hasWeek: !!week,
    firstChat: !said,
  });
}

/**
 * 붙인 화면 자료를 확인 — 모양(readAttach) · 그 사람의 기록 · 일정 · 리포트인가. 아니면 null.
 * 홈은 체크인 여부 · 일정 종류를 서버가 다시 센다(앱 값을 믿지 않음 — 체크인 값 자체는 읽지 않는다). 3D 리포트는 기록 입구와 같은 확인(selectedRecord)
 */
async function attachFor(user: User, raw: unknown, slots: DaySlot[], evidence: SelectedEvidence): Promise<Attach | 'too-old' | null> {
  const userId = user.id;
  const a = readAttach(raw);
  if (!a) return null;
  /* 암케어 루틴은 몸 상태에서 나온 자료 — 지금 건강 동의가 있을 때만(이름은 readAttach 가 안전한 것만 받는다) */
  if (a.kind === 'armcare' && !(await healthConsentFor(userId)).valid) return null;
  if (a.kind === 'home') {
    const [checked, events] = await Promise.all([
      prisma.dailyCheckin.findFirst({ where: { userId, date: dbDate(a.date) }, select: { id: true } }),
      prisma.calendarEvent.findMany({ where: { userId, date: dbDate(a.date) }, select: { title: true } }),
    ]);
    return { ...a, checkin: checked ? 'done' : 'none', schedule: events.some((e) => isOutingTitle(e.title)) ? 'game' : events.length ? 'other' : null };
  }
  if (a.kind === 'report') {
    const text = await selectedRecord(user, { kind: 'report', id: a.id, jobId: a.jobId }, slots, evidence);
    /* 1년 밖 리포트는 기록 입구처럼 따로 알린다('too-old' 는 리포트 글이 아니다) */
    if (text === 'too-old') return 'too-old';
    return typeof text === 'string' ? { ...a, text } : null;
  }
  if (a.kind === 'throw' && a.logId) {
    const log = await prisma.pitchLog.findFirst({ where: { id: a.logId, userId }, select: { date: true, sessionType: true } });
    return log ? { ...a, date: keyOfDbDate(log.date), type: log.sessionType, draft: false } : null;
  }
  if (a.kind === 'calendar' && a.eventId) {
    const ev = await prisma.calendarEvent.findFirst({ where: { id: a.eventId, userId }, select: { id: true } });
    return ev ? a : null;
  }
  return a;
}

/** 막힌 대화를 다시 쓸 수 있는 때(COACH-UX-135 2) — 하루 · 월 상한만, 서버가 세는 창 그대로(lib/coach/ai-gate.ts aiResetAt). 모르면 null */
const resetAtOf = (gate: AiGate): string | null => (gate.ok ? null : (aiResetAt(gate.why, new Date())?.toISOString() ?? null));
/** 보내기 막힘의 까닭(COACH-UX-135 2) — 앱이 글 대신 이 값으로 할 일(기다리기 · 동의 · 다시 보내기 · 새 메인)을 고른다. 옛 앱은 모르는 칸 */
type SendWhy = AiBlock | 'outage' | 'cleared' | 'busy' | 'gone';

/**
 * 실제 지금의 한국 날짜의 시작 · 이번 달 시작(UTC 로) — 하루 마디 수(AI_DAILY_CHATS) · 월 상한 셈. CoachLog.createdAt 이 실제 시각이라 시뮬 날짜
 * (appNow) · 기기 시간대로 창을 잡으면 해외 · 시험 계정에서 전날 마디가 세지거나 한도가 안 걸렸다(2026-11-17 검토 [25], 설계 '한국 날짜').
 */
function windowsOf() {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  return { dayStart: new Date(`${today}T00:00:00+09:00`), monthStart: new Date(`${today.slice(0, 8)}01T00:00:00+09:00`) };
}

const coachGrantFor = async (userId: string, db: Prisma.TransactionClient = prisma) =>
  coachAiGrantId(await consentRecordsOf(userId, COACH_AI_PURPOSE, db));

async function gateFor(user: User, db: Prisma.TransactionClient = prisma, reserveMicro = 0): Promise<{ gate: AiGate; consented: boolean; renewalPending: boolean; grantId: string | null }> {
  const { dayStart, monthStart } = windowsOf();
  const [records, month, todayChats] = await Promise.all([
    consentRecordsOf(user.id, COACH_AI_PURPOSE, db),
    db.coachLog.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { costMicro: true } }),
    db.coachLog.count({ where: { userId: user.id, kind: 'chat', createdAt: { gte: dayStart } } }),
  ]);
  const grantId = coachAiGrantId(records);
  const gate = aiGate('chat', {
    consent: grantId != null,
    age: ageOn(user.birthDate, appNow()),
    hasKey: aiKeyReady(),
    capUsd: capUsdOf(process.env.COACH_AI_MONTHLY_USD),
    monthCostMicro: month._sum.costMicro ?? 0,
    todayChats,
    reserveMicro,
  });
  return { gate, consented: grantId != null, renewalPending: !grantId && records.some(r => !r.revokedAt), grantId };
}

async function activeCoach(user: User): Promise<boolean> {
  if (!(await coachPaid(user))) return false;
  const p = await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { status: true } });
  return p?.status === 'active';
}

type ShownEvidence = { id: string; label: string };
const evidenceOf = (act: unknown): ShownEvidence[] => readEvidence(act).map((e) => ({ id: e.id, label: e.label }));
/** author — 이 답을 쓴 코치(감사 9, 선택 칸 — 옛 앱은 모른다). 내 말 · 옛 답은 null */
/** at — 이 마디가 저장된 때(ISO, COACH-DM-1212 선택 칸 — 옛 앱은 모른다). 화면의 날짜 줄만 쓴다(AI 에는 보내지 않는다) */
type ShownMessage = { id: string; role: 'user' | 'coach'; text: string; adjusts: CoachAdjust[]; goal: GoalOffer | null; act: CoachAct | null; cards: ShownCard[]; author?: CoachId | null; at?: string; /** 이 답의 숫자가 나온 기록(COACH-V2-1216 선택 칸) */ evidence?: ShownEvidence[] };

/** 투구 기록 초안(옛 대신 해 주기 · 카드)은 그날 그 종류 기록이 이미 있으면 '기록함'으로(남긴 뒤 · 다른 데서 먼저 남긴 것 모두) — 조회 한 번 */
async function markLogged<T extends { act: CoachAct | null; cards: ShownCard[] }>(userId: string, items: T[]): Promise<T[]> {
  const logDates = (m: T) => [...(m.act?.kind === 'log' ? [m.act.date] : []), ...m.cards.flatMap((c) => (c.open?.kind === 'log' ? [c.open.date] : []))];
  const dates = [...new Set(items.flatMap(logDates))];
  if (!dates.length) return items;
  const logs = await prisma.pitchLog.findMany({ where: { userId, date: { in: dates.map(dbDate) } }, select: { date: true, sessionType: true } });
  const have = new Set(logs.map((l) => `${keyOfDbDate(l.date)}|${l.sessionType}`));
  return items.map((m) => ({
    ...m,
    act: m.act?.kind === 'log' && have.has(`${m.act.date}|${m.act.type}`) ? { ...m.act, done: true } : m.act,
    cards: m.cards.map((c) => (c.open?.kind === 'log' && have.has(`${c.open.date}|${c.open.type}`) ? { ...c, done: true } : c)),
  }));
}

/** 마디 줄 → 화면 모양(바꿀 거리 · 목표 · 옛 대신 해 주기 · 카드) */
const isCoachId = (v: unknown): v is CoachId => typeof v === 'string' && (COACH_IDS as readonly string[]).includes(v);
const shownOf = (userId: string, rows: ThreadMessageRow[], locale: CoachLocale): ShownMessage[] =>
  rows.map((m) => {
    const hidden = m.role !== 'user' && unavailableTurn(m);
    return {
      id: m.id,
      role: m.role === 'user' ? 'user' : 'coach',
      text: hidden ? unavailableFeatureReply(locale) : m.text,
      adjusts: !hidden && Array.isArray(m.adjusts) ? (m.adjusts as CoachAdjust[]) : [],
      goal: !hidden && m.goal && typeof m.goal === 'object' ? (m.goal as GoalOffer) : null,
      /* act 칸에는 옛 대신 해 주기 하나 또는 카드들({ cards }, 개인 비서 1단계)이 있다 */
      act: hidden || readCards(m.act) ? null : readAct(m.act),
      cards: hidden ? [] : (readCards(m.act) ?? []).map((c) => shownCard(c, confirmTokenOf(userId, m.id, c))),
      ...(!hidden && evidenceOf(m.act).length ? { evidence: evidenceOf(m.act) } : {}),
      /* 이 답을 쓴 코치(감사 9) — 없으면 옛 답(앱은 지금 코치 이름을 붙이지 않는다) */
      author: m.role === 'user' ? null : isCoachId(m.author) ? m.author : null,
      /* 저장된 그 마디의 만든 때(COACH-DM-1212) — 대화의 마지막 활동 · 요청 번호 · 읽은 시각으로 지어내지 않는다 */
      at: m.createdAt.toISOString(),
    };
  });

/**
 * 옛 앱 · 옛 서버가 번호 없이 쓴 마디를 그냥 대화로 옮기고(2026-12-07 대화 여러 개), 메인 대화를 고르거나 만든다(2026-12-09) — 읽기 · 보내기 전에,
 * 사용자 잠금 안에서. 메인 번호를 돌려준다(두 번 불러도 같다).
 */
const adoptLoose = (userId: string) =>
  prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, userId);
    await adoptLooseMessages(tx, userId);
    return ensureMain(tx, userId, new Date());
  });

/**
 * 화면에 주는 코치 설정 — 지금 코치 · 코치마다 말투 · 김강단 강한 표현(저장값) · 지금 쓰는 강한 표현.
 * 2026-12-11: name 은 이 요청 언어의 전체 이름(한국어는 예전 이름과 같다), strength(normal · firm(옛 강한 표현) · tough(거친 코칭 — 지금 경고 판에
 * 동의함)) · kangTough(지금 판의 동의까지 있는 거친 코칭) · toughWarningV(앱이 보여 줄 경고 판) · locale(이름 · 미리보기를 그린 언어).
 */
export type CoachStyleView = {
  coach: CoachId;
  name: string;
  speech: Record<CoachId, Speech>;
  kangStrong: boolean;
  strong: boolean;
  strength: Strength;
  kangTough: boolean;
  toughWarningV: number;
  locale: CoachLocale;
};
const styleView = (s: CoachStyle, locale: CoachLocale): CoachStyleView => {
  const e = effectiveStyle(s);
  return {
    coach: s.coach,
    name: coachName(s.coach, locale).full,
    speech: { ...s.speech },
    kangStrong: s.kangStrong,
    strong: e.strong,
    strength: e.strength,
    kangTough: s.kangStrong && s.kangTough === true && s.toughAck?.v === TOUGH_WARNING_V,
    toughWarningV: TOUGH_WARNING_V,
    locale,
  };
};

/**
 * 마지막 울타리(2026-12-11 감사 4 · GPT 검수) — 답 · 대화를 꾸민 뒤(남은 마디 수 · 기록 표시) 돌려주기 바로 전에 사용자 잠금 안에서 다시 본다:
 * 읽기 · 보내기를 시작한 뒤 지우기 · AI 끄기(다시 동의해도 세대가 바뀐다)가 있었거나 동의가 바뀌었으면 false — 지운 글을 돌려주지 않는다.
 * 이미 보낸 바이트는 거둘 수 없다(이 울타리는 돌려주기 전까지).
 */
async function stillSameView(userId: string, start: ClearMark, grantId: string | null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, userId);
    if (clearedSince(start, await clearMarkOf(tx, userId, start.threadId))) return false;
    return (await coachGrantFor(userId, tx)) === grantId;
  });
}

/** 코치 고르기 목록 — 이름(한국어는 예전과 같다) · 짧은 이름 · 화면 읽기 이름 · 한 줄 · 일본어 읽기 */
const coachesOf = (locale: CoachLocale) =>
  COACH_IDS.map((id) => {
    const n = coachName(id, locale);
    return { id, name: n.full, short: n.short, a11y: n.a11y, blurb: n.blurb, ...(n.reading ? { reading: n.reading } : {}) };
  });

/** Only count persisted, unsolicited chat messages for this account. */
export async function loadCoachInboxStatus() {
  const user = await requireUser();
  const active = await activeCoach(user);
  const unread = active && (await coachAiConsentFor(user.id)).valid
    ? await prisma.coachMessage.count({ where: unreadMessagesOf(user.id) }) : 0;
  return { active, unread };
}

export async function readCoachMessages(ids: unknown) {
  const user = await requireUser();
  if (!Array.isArray(ids) || ids.length > 100 || !ids.every(id => typeof id === 'string')) return;
  await prisma.coachMessage.updateMany({
    where: { ...unreadMessagesOf(user.id), id: { in: ids } },
    data: { adjusts: [] },
  });
}

/** 대화 시트(옛 앱) — 동의했나 · 막힘 글 · 남은 마디 · 가장 최근 그냥 대화(30일, 40마디) + 모든 대화의 안 읽은 코치 말 */
export async function loadCoachChat() {
  return loadCoachChatOnce(0);
}
async function loadCoachChatOnce(attempt: number): Promise<
  | { ok: false; error: string }
  | {
      ok: true;
      consented: boolean;
      consent: ReturnType<typeof coachAiConsentCopy>;
      block: string | null;
      left: number;
      /** 하루 · 월 상한에 막혔으면 다시 쓸 수 있는 때(ISO, UX-135 2) */
      resetAt: string | null;
      /** 막힘의 까닭 코드(UX-135 2) — 앱이 글 대신 이 값으로 하루 · 월 상한을 가른다. 막히지 않았으면 null */
      blockWhy: AiBlock | null;
      messages: ReturnType<typeof shownOf>;
      unreadIds: string[];
      nudges: boolean;
    }
> {
  const user = await requireUser();
  if (!(await activeCoach(user))) return { ok: false as const, error: copyOf('notStarted', await localeFor(user.id)) };
  await adoptLoose(user.id);
  /* 읽기 전의 지우기 세대 — 꾸민 뒤 마지막 울타리에서 다시 본다 */
  const startMark = await clearMarkOf(prisma, user.id, null);
  const [{ gate, consented, grantId }, timeline, profile] = await Promise.all([
    gateFor(user),
    legacyView(prisma, user.id, new Date()),
    prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { nudges: true, notify: true } }),
  ]);
  const locale = localeOfSaved(profile?.notify);
  const messages = await markLogged(user.id, shownOf(user.id, timeline, locale));
  if (consented && locale === 'ko') await showWorkoutResults(user.id, toDateKey(appNow()), timeline, messages).catch(() => undefined);
  /* 꾸민 뒤 마지막 울타리 — 그새 지우기 · AI 끄기가 있었으면 처음부터 한 번 더 읽는다(그래도 바뀌면 빈 대화) */
  if (!(await stillSameView(user.id, startMark, grantId))) {
    if (attempt === 0) return loadCoachChatOnce(1);
    return { ok: false as const, error: copyOf('gone', locale) };
  }
  return {
    ok: true as const,
    consented,
    consent: coachAiConsentCopy(locale),
    block: gate.ok || gate.why === 'consent' ? null : aiBlockText(gate.why, locale),
    left: gate.ok ? gate.left : 0,
    resetAt: resetAtOf(gate),
    blockWhy: gate.ok ? null : gate.why,
    messages,
    unreadIds: consented ? timeline.filter(m => unreadNudge(m.adjusts)).map(m => m.id) : [],
    /* 코치가 먼저 말 걸기(자비스 3단계, lib/coach/nudge.ts) 켬 · 끔 */
    nudges: profile?.nudges ?? true,
  };
}

/** 기록 이름표 — 이번 주 계획일 때만 이번 주 일정을 읽는다. 이름표는 앱 문구라 요청 언어로(2026-12-11) */
async function recordLabelFor(user: User, source: ThreadSource, locale: CoachLocale): Promise<string | null> {
  const week = source.kind === 'week' ? ((await coachWeekBase(user.id)).slots ?? []) : [];
  return selectedRecordLabel(user, source, week, prisma, locale);
}

/** 대화 목록 — 최근 30일, 최근 먼저, 최대 200개. 안 읽은 수는 AI 대화 동의가 있을 때만. 동의 글 · 막힘 · 남은 마디도 함께 */
/** 대화 목록 — 목록을 꾸민 뒤 돌려주기 전 울타리(검토 07): 그새 지우기 · AI 끄기가 있었으면 한 번 다시 읽는다(지운 제목을 돌려주지 않는다) */
export async function loadCoachThreads(): ReturnType<typeof loadCoachThreadsOnce> {
  return loadCoachThreadsOnce(0);
}
async function loadCoachThreadsOnce(attempt: number): Promise<
  | {
      ok: true;
      threads: { id: string; title: string; kind: 'chat' | 'nudge'; lastActiveAt: string; unread: number; record: boolean; main: boolean }[];
      consented: boolean;
      renewalPending?: boolean;
      /** 이 요청 언어의 동의 글(2026-12-11) — 판(version)은 언어와 상관없이 하나 */
      consent: CoachAiConsentCopy;
      block: string | null;
      left: number;
      /** 하루 · 월 상한에 막혔으면 다시 쓸 수 있는 때(ISO, UX-135 2) */
      resetAt: string | null;
      /** 막힘의 까닭 코드(UX-135 2) — 앱이 글 대신 이 값으로 하루 · 월 상한을 가른다. 막히지 않았으면 null */
      blockWhy: AiBlock | null;
      nudges: boolean;
      /** 메인 대화 번호(2026-12-09) — 코치 단추로 열면 이 대화 */
      mainId: string;
      /** 계정의 코치 설정(2026-12-09) */
      style: CoachStyleView;
      /** 새 대화 첫 화면 추천(UX-135 6) — 서버가 확인한 사실로 고른 열쇠(최대 2) · 처음이면 할 수 있는 일 한 줄 */
      starters: Starters & { firstSpeech?: Speech };
      /** 이 서버가 받는 기능(R2) — 새 앱은 이 표시가 있을 때만 화면 자료를 붙여 보내고 본문 찾기를 부른다(옛 서버엔 없다) */
      features: { attach: true; search: true };
    }
  | { ok: false; error: string }
> {
  const user = await requireUser();
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', await localeFor(user.id)) };
  const listMark = await clearMarkOf(prisma, user.id, null);
  const mainId = await adoptLoose(user.id);
  const gateP = gateFor(user);
  const [rows, { gate, consented, renewalPending }, profile, style, starters] = await Promise.all([
    listThreads(prisma, user.id, new Date()),
    gateP,
    prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { nudges: true, notify: true } }),
    loadStyle(prisma, user.id),
    startersFor(user.id, gateP.then((g) => g.consented)),
  ]);
  const locale = localeOfSaved(profile?.notify);
  /* 코치를 여는 앱이 알린 언어를 남긴다(앱 밖 알림 글의 언어) */
  await keepLocale(user.id, profile?.notify);
  /* 새 초안 대화도 그릴 수 있게 동의 글 · 막힘 · 남은 마디를 함께 준다(loadCoachChat 과 같은 값) */
  /* 꾸민 뒤 울타리 — 그새 모두 지우기 · AI 끄기 · 다시 동의가 끝났으면 처음부터 한 번 더 읽는다(그 뒤에도 바뀌면 지금 메인만 · 동의 없음으로) */
  if (!(await stillSameView(user.id, listMark, (await gateP).grantId))) {
    if (attempt === 0) return loadCoachThreadsOnce(1);
    return { ok: false, error: copyOf('listStale', locale) };
  }
  return {
    ok: true,
    consented,
    renewalPending,
    consent: coachAiConsentCopy(locale),
    block: gate.ok || gate.why === 'consent' ? null : aiBlockText(gate.why, locale),
    left: gate.ok ? gate.left : 0,
    resetAt: resetAtOf(gate),
    blockWhy: gate.ok ? null : gate.why,
    nudges: profile?.nudges ?? true,
    mainId,
    style: styleView(style, locale),
    starters: { ...starters, ...(consented && locale === 'ko' ? { firstSpeech: effectiveStyle(style).speech } : {}) },
    features: { attach: true, search: true },
    threads: rows.map((t) => ({
      id: t.id,
      /* 메인 대화 이름은 보일 때 언어대로(저장된 제목은 그대로). 사용자가 붙인 · 첫 말에서 딴 이름은 그대로 */
      title: t.main ? copyOf('mainTitle', locale) : t.title,
      kind: t.kind === 'nudge' ? 'nudge' : 'chat',
      lastActiveAt: t.lastActiveAt.toISOString(),
      unread: consented ? t.unread : 0,
      record: t.source != null,
      main: t.main,
    })),
  };
}

/**
 * 대화 찾기(COACH-UX-135 5) — 그 사람의 30일 안 메인 · 주제 대화 본문과 주제 제목에서 글자 그대로(AI 없음). 본문은 최근 먼저 20개씩 이어 받기,
 * 제목은 첫 쪽에만 10개까지. 찾는 말은 다듬어(NFKC · 빈칸) 1~40자. 지운 대화 · 30일 밖 · 다른 계정은 찾지 않는다(열 때도 서버가 다시 본다).
 */
export async function searchCoachChats(
  query: unknown,
  cursor?: unknown
): Promise<
  | { ok: true; query: string; titles: SearchHit[]; hits: SearchHit[]; next: string | null; days: number }
  | { ok: false; error: string; code: 'empty' | 'tooLong' | 'inactive' | 'stale' }
> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', locale), code: 'inactive' };
  const q = searchQueryOf(query);
  if (!q) {
    const tooLong = typeof query === 'string' && query.normalize('NFKC').trim().length > SEARCH_QUERY_MAX;
    return { ok: false, error: copyOf(tooLong ? 'searchTooLong' : 'searchEmpty', locale), code: tooLong ? 'tooLong' : 'empty' };
  }
  const now = new Date();
  const after = cursor == null ? null : searchCursorOf(cursor);
  /*
   * 울타리(검토 07) — 찾기를 시작한 때의 대화 세대 · AI 동의와 답을 돌려주기 직전의 것이 같을 때만 결과를 준다. 그 사이 모두 지우기 · AI 끄기 · 다시 동의가
   * 끝났으면 아무것도 돌려주지 않는다(stale — 앱은 결과를 비우고 다시 찾게). 대화 하나를 지운 것은 아래에서 살아 있는 줄만 남겨 거른다
   */
  const [startMark, startGrant] = await Promise.all([clearMarkOf(prisma, user.id, null), coachGrantFor(user.id)]);
  if (!startGrant) return { ok: false, error: copyOf('notStarted', locale), code: 'inactive' };
  const [rows, titleRows, mainId] = await Promise.all([
    searchMessages(prisma, user.id, q, after, SEARCH_PAGE + 1, now),
    after ? Promise.resolve([]) : searchTitles(prisma, user.id, q, SEARCH_TITLE_MAX, now),
    findMain(prisma, user.id),
  ]);
  const page = rows.slice(0, SEARCH_PAGE);
  /* 지금도 남아 있는 대화 · 마디만(질의 뒤에 지운 대화 · 비운 메인의 마디를 돌려주지 않는다). 제목도 지금 제목 */
  const threadIds = [...new Set([...page.map((r) => r.threadId), ...titleRows.map((t) => t.id)])];
  /*
   * 넓은 찾기는 잠금 밖에서, 남은 줄 확인은 세대 · 동의 확인과 같은 계정 잠금 거래 안에서(검토 07 v2) — 지우기 · 모두 지우기 · AI 끄기도 같은 잠금을 잡으니
   * 여기서 본 줄은 돌려줄 때까지 지워지지 않았거나(지우기가 뒤에 옴), 이미 지워졌으면 여기서 빠진다
   */
  const fenced = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    if (clearedSince(startMark, await clearMarkOf(tx, user.id, null))) return null;
    if ((await coachGrantFor(user.id, tx)) !== startGrant) return null;
    const threads = threadIds.length ? await tx.coachThread.findMany({ where: { id: { in: threadIds }, userId: user.id }, select: { id: true, title: true, mainOf: true, lastActiveAt: true } }) : [];
    const liveMsgs = page.length ? await tx.coachMessage.findMany({ where: { id: { in: page.map((r) => r.id) }, userId: user.id }, select: { id: true, act: true, goal: true, adjusts: true } }) : [];
    return { threads, liveMsgs };
  });
  if (!fenced) return { ok: false, error: copyOf('searchStale', locale), code: 'stale' };
  const { threads, liveMsgs } = fenced;
  const live = new Map(liveMsgs.map((m) => [m.id, m]));
  const titleOf = new Map(threads.map((t) => [t.id, t.mainOf ? copyOf('mainTitle', locale) : t.title]));
  const liveTopic = new Map(threads.filter((t) => !t.mainOf).map((t) => [t.id, t]));
  const hits: SearchHit[] = page
    .filter((r) => {
      const saved = live.get(r.id);
      return saved && titleOf.has(r.threadId) && (r.role === 'user' || !unavailableTurn({ ...saved, text: r.text }));
    })
    .map((r) => ({
      threadId: r.threadId,
      title: titleOf.get(r.threadId) ?? '',
      main: r.threadId === mainId,
      messageId: r.id,
      role: r.role === 'coach' ? 'coach' : 'user',
      snippet: snippetAround(r.text, q),
      at: r.createdAt.toISOString(),
    }));
  const titles: SearchHit[] = titleRows
    .filter((t) => liveTopic.get(t.id)?.title === t.title)
    .map((t) => ({ threadId: t.id, title: t.title, main: false, messageId: null, role: null, snippet: '', at: t.lastActiveAt.toISOString() }));
  const last = page[page.length - 1];
  return { ok: true, query: q, titles, hits, next: rows.length > SEARCH_PAGE && last ? searchCursor(last.createdAt, last.id) : null, days: 30 };
}
type SearchHit = { threadId: string; title: string; main: boolean; messageId: string | null; role: 'user' | 'coach' | null; snippet: string; at: string };

/** 대화 하나 — loadCoachChat 과 같은 칸 + 그 대화(제목 · 기록) + 기록 확인(서버가 지금 다시 본다). opts.around — 찾은 마디의 자리로 열기(UX-135 5) */
export async function loadCoachThread(id: unknown, opts?: unknown) {
  return loadCoachThreadOnce(id, 0, aroundOf(opts));
}
const aroundOf = (opts: unknown): string | null => {
  const a = opts && typeof opts === 'object' ? (opts as { around?: unknown }).around : null;
  return typeof a === 'string' && isUuid(a) ? a : null;
};
async function loadCoachThreadOnce(id: unknown, attempt: number, around: string | null = null) {
  const user = await requireUser();
  /* 막힘(코치 전 · 접근)과 없는 대화(지움 · AI 끄기 뒤 옛 메인)를 가른다(R2) — 없으면 지금 메인 번호를 함께 줘서 앱이 한 번에 옮겨 간다 */
  const quick = await localeFor(user.id);
  if (!(await activeCoach(user))) return { ok: false as const, error: copyOf('notStarted', quick), missing: false, mainId: null };
  if (!isUuid(id)) return { ok: false as const, error: copyOf('threadMissing', quick), missing: true, mainId: null };
  const mainNow = await adoptLoose(user.id);
  const thread = await prisma.coachThread.findFirst({ where: { id, userId: user.id }, select: { id: true, title: true, source: true, mainOf: true } });
  if (!thread) return { ok: false as const, error: copyOf('gone', quick), missing: true, mainId: mainNow };
  const main = thread.mainOf != null;
  const source = readSource(thread.source);
  /* 읽기 전의 지우기 세대 — 꾸민 뒤 마지막 울타리에서 다시 본다 */
  const startMark = await clearMarkOf(prisma, user.id, thread.id);
  const [{ gate, consented, grantId }, timeline0, profile, label, windowed] = await Promise.all([
    gateFor(user),
    threadMessages(prisma, user.id, thread.id, new Date()),
    prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { nudges: true, notify: true } }),
    source ? recordLabelFor(user, source, quick) : Promise.resolve(null),
    around ? threadMessagesAround(prisma, user.id, thread.id, around, new Date()) : Promise.resolve(null),
  ]);
  /* 찾은 마디의 자리 — 그 사람 · 그 대화 · 30일 안이면 그 자리 창(평소 마지막 40마디 밖이면 partial), 아니면 평소 창 */
  const timeline = windowed?.rows ?? timeline0;
  const jump = around ? { messageId: around, found: !!windowed, partial: windowed?.partial ?? false } : undefined;
  const locale = localeOfSaved(profile?.notify);
  const messages = await markLogged(user.id, shownOf(user.id, timeline, locale));
  if (consented && locale === 'ko') await showWorkoutResults(user.id, toDateKey(appNow()), timeline, messages).catch(() => undefined);
  /* 꾸민 뒤 마지막 울타리 — 그새 지우기 · AI 끄기가 있었으면 처음부터 한 번 더 읽는다(지운 대화면 '없음'으로) */
  if (!(await stillSameView(user.id, startMark, grantId))) {
    if (attempt === 0) return loadCoachThreadOnce(id, 1, around);
    return { ok: false as const, error: copyOf('gone', quick), missing: true, mainId: (await findMain(prisma, user.id)) ?? null };
  }
  return {
    ok: true as const,
    consented,
    consent: coachAiConsentCopy(locale),
    block: gate.ok || gate.why === 'consent' ? null : aiBlockText(gate.why, locale),
    left: gate.ok ? gate.left : 0,
    resetAt: resetAtOf(gate),
    blockWhy: gate.ok ? null : gate.why,
    messages,
    unreadIds: consented ? timeline.filter(m => unreadNudge(m.adjusts)).map(m => m.id) : [],
    nudges: profile?.nudges ?? true,
    thread: { id: thread.id, title: main ? copyOf('mainTitle', locale) : thread.title, source, main },
    /* 찾기 결과로 연 자리(UX-135 5) — 없으면 칸도 없다 */
    ...(jump ? { jump } : {}),
    record: source ? (label ? { ok: true as const, label } : { ok: false as const }) : null,
    /* 이미 저장된 보내기 번호 — 답을 못 받고 끊긴 마디를 앱이 '보내지 못했어요'에서 지운다(같은 말이 두 번 보이지 않게) */
    savedRequests: timeline.flatMap((m) => (m.role === 'user' && m.requestId ? [m.requestId] : [])),
  };
}

/** 기록 입구로 열 때 — 그 기록을 지금도 볼 수 있나 · 이름표 · 같은 기록으로 연 대화(있으면) */
export async function checkCoachRecord(source: unknown): Promise<{ ok: true; label: string; threadId: string | null } | { ok: false; error: string }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', locale) };
  const s = readSource(source);
  const label = s ? await recordLabelFor(user, s, locale) : null;
  if (!s || !label) return { ok: false, error: copyOf('recordMissing', locale) };
  await adoptLoose(user.id);
  return { ok: true, label, threadId: await findSourceThread(prisma, user.id, sourceKey(s)!, new Date()) };
}

/** 대화 이름 바꾸기 — 본인 대화 · 1~40자 */
export async function renameCoachThread(id: unknown, title: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  const clean = cleanTitle(title);
  if (!clean) return { error: copyOf('renameLength', locale) };
  if (isUuid(id) && (await findMain(prisma, user.id)) === id) return { error: copyOf('mainNoRename', locale) };
  if (!isUuid(id) || !(await renameThread(prisma, user.id, id, clean))) return { error: copyOf('threadMissing', locale) };
  return { ok: true };
}

/** 대화 하나 지우기 — 그 대화의 마디만. 목표 · 계획 · 동의는 그대로 */
export async function deleteCoachThread(id: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (!isUuid(id)) return { error: copyOf('threadMissing', await localeFor(user.id)) };
  const done = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    return deleteThread(tx, user.id, id);
  });
  return done ? { ok: true } : { error: copyOf('threadMissing', await localeFor(user.id)) };
}

/** '기록 없이 계속' — 대화에서 기록 연결만 뗀다 */
export async function clearCoachThreadRecord(id: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (!isUuid(id) || !(await clearThreadSource(prisma, user.id, id))) return { error: copyOf('threadMissing', await localeFor(user.id)) };
  return { ok: true };
}

/** 코치가 먼저 말 걸기 켜고 끄기(코치 설정) — 목표 · 통증 알림이 모두 이것 하나를 본다 */
export async function setCoachNudges(on: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (typeof on !== 'boolean') return { error: copyOf('tapAgain', await localeFor(user.id)) };
  if (!(await activeCoach(user))) return { error: copyOf('notStarted', await localeFor(user.id)) };
  await prisma.coachProfile.update({ where: { userId: user.id }, data: { nudges: on } });
  return { ok: true };
}

/**
 * 국외 이전 동의(U43) — 코치 진행 중 · 만 14세 이상만.
 * 2026-12-11: shown 은 앱이 동의 글을 보여 준 언어(앱이 넘긴다 — 옛 앱은 없음 → 이 요청 언어). 기록의 판에 그 언어를 붙여 어느 글에 동의했는지 남긴다
 * (`판/언어`, lib/coach/ai-consent.ts). 판이 지금 판이 아니면 막는다(글이 바뀌었으면 다시 읽고 동의).
 */
export async function agreeCoachAi(version: unknown, shown?: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (version !== COACH_AI_CONSENT_V) return { error: copyOf('consentChanged', locale) };
  if (!(await activeCoach(user))) return { error: copyOf('notStarted', locale) };
  const age = ageOn(user.birthDate, appNow());
  if (age == null || age < AI_MIN_AGE) return { error: aiBlockText('age', locale) };
  /* 모르는 값이면 이 요청 언어(옛 앱 · 잘못 보낸 값) */
  const agreedIn = isCoachLocale(shown) ? shown : locale;
  await prisma.$transaction(async tx => {
    await lockCoachChat(tx, user.id);
    const records = await consentRecordsOf(user.id, COACH_AI_PURPOSE, tx);
    if (coachAiGrantId(records)) return;
    const previous = records[0];
    const next = await tx.analysisConsent.create({ data: { userId: user.id, version: coachAiConsentRecordVersion(agreedIn), source: 'first_use', purpose: COACH_AI_PURPOSE } });
    if (previous && !previous.revokedAt) await renewMemoryGrant(tx, user.id, previous.id, next.id);
  });
  return { ok: true };
}

/** 'AI 끄기' — 동의를 거두고 대화 기록을 지운다. 코치는 그대로(규칙 · 정해진 문장) */
export async function revokeCoachAi(): Promise<{ ok: true }> {
  const user = await requireUser();
  await prisma.$transaction(async tx => {
    await lockCoachChat(tx, user.id);
    await tx.analysisConsent.updateMany({ where: { userId: user.id, purpose: COACH_AI_PURPOSE, revokedAt: null }, data: { revokedAt: new Date() } });
    /* 모든 대화(메인까지) · 마디를 지우고 지우기 세대를 올린다(R2) — 끄기 전에 시작한 늦은 답 · 같은 번호 다시 보내기는 저장되지 않는다 */
    await dropAllThreads(tx, user.id);
    await tx.coachGoal.deleteMany({ where: { userId: user.id } });
    await dropMemory(tx, user.id);
  });
  return { ok: true };
}

/** 대화 지우기(전부) — 모든 마디와 주제 대화. 메인은 빈 채로 같은 번호에 남는다. 목표 · 계획 · 동의 · 코치 설정은 그대로 */
export async function clearCoachChat(): Promise<{ ok: true }> {
  const user = await requireUser();
  await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    await clearThreads(tx, user.id);
  });
  return { ok: true };
}

/** 코치 설정 읽기(코치 설정 › 내 코치) — 열 때 · 돌아올 때마다 지금 계정 값 */
export async function loadCoachStyle(): Promise<
  { ok: true; style: CoachStyleView; coaches: { id: CoachId; name: string; short: string; a11y: string; blurb: string; reading?: string }[] } | { ok: false; error: string }
> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', locale) };
  return { ok: true, style: styleView(await loadStyle(prisma, user.id), locale), coaches: coachesOf(locale) };
}

/**
 * 코치 설정 저장 — 바꾸는 칸만(코치 · 한 코치의 말투 · 김강단 강한 표현). 허용 목록 밖의 칸 · 값이면 아무것도 바꾸지 않고 지금 값을 돌려준다.
 * 사용자 잠금 안에서 읽고 쓰므로 다른 기기의 동시 바꾸기가 서로 덮이지 않는다. 저장된 값을 돌려준다(앱은 이 값을 그린다).
 */
export async function setCoachStyle(patch: unknown): Promise<{ ok: true; style: CoachStyleView } | { error: string; style?: CoachStyleView }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { error: copyOf('notStarted', locale) };
  const p = readStylePatch(patch);
  if (!p) return { error: copyOf('styleInvalid', locale), style: styleView(await loadStyle(prisma, user.id), locale) };
  const saved = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    /* 거친 코칭 경고에 동의한 시각은 서버 시계(앱이 보낸 시각을 쓰지 않는다) */
    return saveStylePatch(tx, user.id, p, new Date().toISOString());
  });
  return { ok: true, style: styleView(saved, locale) };
}

/** 맥락에 넣는 던진 날 창(오늘 포함) */
const THROW_DAYS = 7;

/** Read-only questions about the current settings, not why an earlier plan was built. */
function currentLimitsReply(said: string, limits: string[] | null, casual: boolean): string | null {
  const q = said.replace(/[\s?.!？]/g, '');
  const match = /^(?:지금|현재|내가|내|오늘|코치|설정한|걸려있는|적용중인){0,3}(운동제한|제한된운동|피해야할동작|피할동작|제한동작|무거운하체제한|하체제한|점프제한|머리위로밀기제한|던지기제한)(?:은|는|이|가|좀)?(.*)$/.exec(q);
  if (!match || !/^(?:목록|기간|언제까지|뭐|어떤거|어떤게|얼마나|알려|보여|걸려|남았|있|없|야|지|니|어|아|나|요|줘|해|봐|인가요|예요|돼|적용){0,8}$/.test(match[2])) return null;
  if (limits === null) return casual ? '운동 제한을 확인하려면 건강정보 이용 동의가 필요해.' : '운동 제한을 확인하려면 건강정보 이용 동의가 필요해요.';
  const key = match[1].replace(/제한$/, '');
  const single = /^(?:무거운하체|하체|점프|머리위로밀기|던지기)$/.test(key);
  const rows = single ? limits.filter(label => label.replace(/\s/g, '').includes(key)) : limits;
  if (!rows.length) {
    const line = single ? '코치 설정에서 이 동작을 제외하지 않았어' : '코치 설정에서 제외한 동작은 없어';
    return line + (casual ? '.' : '요.');
  }
  return (casual ? '새로 만드는 운동에서 이 동작을 제외해.' : '새로 만드는 운동에서 이 동작을 제외해요.') + '\n' + rows.join('\n');
}

/**
 * 오늘 맥락 덩이 — 코드 · 숫자 · 앱이 정한 문장만(lib/coach/ai-prompt.ts). 이름 · 메모 글 · 영상은 안 넣는다.
 * 2026-11-16 넓힘: AI 가 일정 한 줄과 컨디션만 봐서 '오늘 불펜 했는데?'에 답할 재료가 없었다. 엔진이 이미 읽는 것(최근 투구 기록 · 팔 상태 ·
 * 운동 힘듦 · 오늘 운동의 까닭)과 과제별 완료를 같이 보낸다. 건강정보(체크인 신호 · 팔 상태 · 피할 동작 · 오늘 운동의 까닭)는 건강 동의가 있을 때만.
 * 2026-11-19 넓힘(자비스 1단계): 일정 밖 기록(3D 판정 · 메커니즘 처방 · 구속 · 암케어 · 영양, lib/coach/records.ts)도 — 동의 글 판 2026-11-19.
 */
async function contextOf(
  user: User,
  base: Awaited<ReturnType<typeof coachWeekBase>>,
  age: number,
  selectedReport: boolean
): Promise<{ coaching: CoachingFocus|null; memoryEnabled:boolean; loggedToday:boolean; pitchCount?: number; missingReason: boolean; missingLoad: boolean; lastThrow?: RawThrowKo; activeLimits: CoachAiContext['limits']; workout?: CoachAiWorkout; core: Awaited<ReturnType<typeof loadTodayCore>> | null; text: string; health: boolean; anyRecord: boolean; healthAgreedAt: string | null; goalOpen: boolean; goal: ActiveGoal | null; pitch: CoachAiContext['pitchPlan']; todaySlot?: DaySlot; outing: string | null; work: Omit<TodayWork, 'picker' | 'started'> } | null> {
  const { today, slots, locked } = base;
  if (!slots) return null;
  const weekStart = slots[0].date;
  const healthP = healthConsentFor(user.id);
  const now = appNow();
  const screenCore = loadTodayCore(user, now);
  const [done, profile, health, checkin, { facts, plan: pitch, state }, logs, setup, records, goalRow, todayScreen, progress] = await Promise.all([
    loadTrainingDone(user.id, weekStart, shiftDateKey(weekStart, 6)),
    prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { answers: true } }),
    healthP,
    /* 체크인의 몸 상태 칸(컨디션 · 잠 · 어깨 · 팔꿈치)은 지금 건강 동의가 있을 때만 읽는다 — 없거나 철회했으면 일정 답(던질 계획)만(최종 검토 P0) */
    healthP.then((h): Promise<CheckinRow | null> =>
      h.valid
        ? prisma.dailyCheckin.findFirst({ where: { userId: user.id, date: dbDate(today) }, select: { condition: true, sleepQuality: true, shoulder: true, elbow: true, throwPlan: true } })
        : prisma.dailyCheckin.findFirst({ where: { userId: user.id, date: dbDate(today) }, select: { throwPlan: true } })
    ),
    gatherFactsAndPlan(user, appNow()),
    prisma.pitchLog.findMany({
      where: { userId: user.id, date: { gte: dbDate(shiftDateKey(today, -(THROW_DAYS - 1))), lte: dbDate(today) } },
      select: { date: true, sessionType: true, pitchCount: true, intensity: true, effortPct: true },
    }),
    prisma.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: user.id, date: dbDate(today) } }, select: { plan: true } }),
    coachRecordsOf(user, today, selectedReport),
    prisma.coachGoal.findUnique({ where: { userId: user.id } }),
    /* 오늘 운동 화면과 같은 목록(개인 비서 2단계) — 못 읽으면 그 줄만 빠진다 */
    loadTrainingToday(user, now, false, screenCore).catch(() => null),
    /* 최근 4주 진척(검토 1번, 2026-11-21) — 몸 상태가 섞인 칸은 건강 동의로 거른다 */
    coachProgressOf(user, today, healthP.then((h) => h.valid)),
  ]);
  const saved = savedOf(profile?.answers);
  const outing = slots.find((s) => s.date >= today && (s.items.some((x) => x.kind === 'fixed' && x.what === 'game') || s.reasons.some((r) => r === 'outing' || r === 'outing-soft')));
  const daysTo = outing ? Math.round((Date.parse(`${outing.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
  const pain = [...(checkin?.shoulder === '통증' ? ['pain:shoulder'] : []), ...(checkin?.elbow === '통증' ? ['pain:elbow'] : [])];
  const signals: CoachAiContext['signals'] = !health.valid
    ? 'no-consent'
    : !checkin
      ? 'missing'
      : [`condition:${checkin.condition}`, ...(checkin.sleepQuality != null ? [`sleep:${checkin.sleepQuality}`] : []), ...(pain.length ? pain : ['pain:none'])];
  const arm = health.valid ? armStatusOf(facts) : null;
  /* 팔 상태 문장은 정확한 나이 · 메모의 말 원문 없이(2026-12-11 동의 감사 — 동의 글은 나이대만 · 메모는 안 보낸다고 적는다) */
  const plan = readDailyPlan(setup?.plan);
  if (selectedReport) records.lab = null;
  const week = withTodayCut(slots, today, facts);
  const ctx: CoachAiContext = {
    today,
    ageBand: ageBandOf(age),
    /* 코드값(starter · velocity)이 아니라 우리말 — 답에 'velocity' 가 새면 scrubCodes 가 '구속 측정'으로 바꿔 뜻이 틀어졌다(2026-11-21 검토) */
    role: COACH_ROLES.find((o) => o.value === saved.role)?.label ?? null,
    priority: COACH_PRIORITIES.find((o) => o.value === saved.priority)?.label ?? null,
    nextOutingInDays: daysTo,
    signals,
    outingAnswer: checkin?.throwPlan ?? null,
    throws: throwsOf(logs.map((l) => ({ ...l, date: keyOfDbDate(l.date) }))),
    loggedToday: logs.some((l) => keyOfDbDate(l.date) === today),
    arm: arm ? { level: ARM_LEVEL_LABEL[arm.level], line: coachArmLine(arm.headline) } : null,
    efforts: facts.condition.trainingEffort?.last7 ?? [],
    effortSpike: facts.condition.trainingEffort?.spikeFlag ?? false,
    limits: health.valid ? (saved.limits ?? []).map((l) => {
      const label = COACH_LIMITS.find((o) => o.value === l)?.label ?? l;
      return label + (saved.limitUntil?.[l] ? ' (' + saved.limitUntil[l] + '까지, 코치 설정)' : ' (해제 전까지, 코치 설정)');
    }) : null,
    todayPlan: plan
      ? {
          theme: plan.theme.label,
          minutes: plan.minutes,
          /* 까닭 글에는 통증 · 컨디션이 섞일 수 있어 건강 동의가 있을 때만 */
          why: health.valid ? planReasons([plan.theme.reason, plan.auto?.reason, ...planReasonLines(plan)]) : [],
        }
      : null,
    week: week.map((s, i) => ({
      date: s.date,
      day: WEEKDAY_LABELS[i],
      plan: s.cut && s.rank !== 'recovery'
        ? slotLine(s).replace(/(\d+분) → (\d+분)/, '주간 원안 $1 (저장값 유지), 당일 권장 $2 (자동 계산, 변경 승인과 무관)')
        : slotLine(s),
      reasons: reasonTextsFor(s.reasons, health.valid),
      state: slotStateOf(s, done[s.date], today),
      ...slotProgressOf(s, done[s.date]),
      /* 어제 이어보기의 답 — 아팠어요는 지금도 건강 동의가 있을 때만 */
      why: s.followup?.why === 'pain' && !health.valid ? null : followupReasonText(s.followup?.why),
      locked: locked(s.date),
    })),
    records,
    progress,
    goal: goalLine(goalStateOf(goalRow), today),
    workout: workoutOf(todayScreen, health.valid),
    /* 투구 계획은 통증 · 재활 신호로 정해져 건강정보다 — 동의가 없으면 공 수를 말하지 않게 '모름' */
    pitchPlan: health.valid ? pitchPlanOf(pitch, age) : 'no-consent',
  };
  /* 오늘 운동 바꾸기의 확인 재료 — 맥락과 같은 값(양 늘리기는 몸 신호 · 통증 확인 전 · 멈춘 계획이면 막는다, 몸 신호가 먼저) */
  const body = decideVolume(state);
  const harderWhy = pitch.halted ? '몸 상태에 따라 멈춘 계획이에요.' : pitch.needsPainCheck ? '오늘 통증 확인이 먼저예요.' : (facts.condition.today?.condition ?? 10) <= LOW_CONDITION_THRESHOLD ? '오늘 컨디션이 낮아요.' : body ? body.why.join(' ') : null;
  const work = {
    checkedIn: facts.condition.today != null,
    rows: todayScreen?.body.kind === 'plan' ? todayScreen.body.plan.groups.flatMap((g) => g.items.map((i) => ({ id: i.id, title: i.title }))) : [],
    /*
     * 까닭(통증 · 재활 · 몸 신호)은 건강정보다 — 건강 동의가 없으면 막기는 그대로 두고 까닭 없이 알린다(2026-12-11 동의 감사: 거절 글이 도구 결과로
     * 모델에 가서 동의 없이 건강 신호가 나갔다)
     */
    harderBlock: harderWhy && !health.valid ? '오늘은 앱이 운동량을 늘리지 않는 날이다(까닭은 앱 화면에서 확인).' : harderWhy,
    young: age < 16,
    /* 건강 동의 — 도구 거절 글(몸 상태에 안 맞는 운동 등)이 까닭을 말할지 정한다 */
    health: health.valid,
  };
  /* 진행 중인 목표 — 지우기 카드가 보이고 묶는다(R2 C15). 글은 이미 맥락의 목표 줄에 있다 */
  const goal = goalRow?.status === 'open' ? { what: goalRow.what, checkOn: keyOfDbDate(goalRow.checkOn), setAt: goalRow.setAt.toISOString() } : null;
  /* 기록이 하나라도 있나 — 없는 계정에서 '이번 주 기록 4번' 같은 말을 막는다 */
  const anyRecord = logs.length > 0 || (await Promise.all([
    prisma.pitchLog.findFirst({ where: { userId: user.id }, select: { id: true } }),
    prisma.trainingSession.findFirst({ where: { userId: user.id }, select: { id: true } }),
    prisma.userExerciseLog.findFirst({ where: { userId: user.id }, select: { date: true } }),
    prisma.dailyCheckin.findFirst({ where: { userId: user.id }, select: { id: true } }),
  ])).some(Boolean);
  /* 기억해 달라고 한 것 — 켜져 있고 지금 동의로 확인한 것만(lib/coach/memory-db.ts) */
  const {block:memory,focus:coaching,enabled:memoryEnabled} = await coachingMemory(prisma,user.id);
  if (coaching) ctx.coachingFocus=focusContext(coaching);
  const latest = health.valid && ctx.throws[0]?.date < today && !ctx.throws[0]?.entries
    ? logs.find(l => l.pitchCount > 0 && keyOfDbDate(l.date) === ctx.throws[0].date) : undefined;
  const lastThrow = latest && { date: keyOfDbDate(latest.date), pitchCount: latest.pitchCount, effortPct: latest.effortPct };
  const missingLoad = health.valid && !ctx.throws.length && !ctx.efforts.length;
  return { coaching, memoryEnabled, loggedToday: ctx.loggedToday, pitchCount: ctx.throws.find(t=>t.date===today)?.pitches, missingReason: health.valid && ctx.todayPlan?.why.length === 0, missingLoad, lastThrow, activeLimits: ctx.limits, workout: ctx.workout, core: todayScreen && health.valid ? await screenCore : null, text: memory ? `${contextBlock(ctx)}\n\n${memory}` : contextBlock(ctx), health: health.valid, anyRecord, healthAgreedAt: health.current?.agreedAt ?? null, goalOpen: goalRow?.status === 'open', goal, pitch: ctx.pitchPlan, todaySlot: week.find((s) => s.date === today), outing: ctx.outingAnswer, work };
}

/** 앱 투구 계획 → 코치 맥락. 오늘 칸이 없거나(멈춘 계획) 통증 확인 전이면 공 수를 말하지 않는 날 */
function pitchPlanOf(pitch: Awaited<ReturnType<typeof gatherFactsAndPlan>>['plan'], age: number): CoachAiPitchPlan {
  const t = pitch.today;
  const stop = pitch.halted ? (pitch.haltReason ?? '몸 상태에 따라 멈춘 계획') : pitch.needsPainCheck ? '통증 확인 전(오늘 체크인 먼저)' : !t ? '오늘 계획 없음' : null;
  return {
    throwing: t?.throwing ?? false,
    min: t?.minPitches ?? null,
    max: t?.maxPitches ?? null,
    minIntensity: t?.minIntensity ?? null,
    maxIntensity: t?.maxIntensity ?? null,
    reason: t?.reason ?? '',
    outing: t?.outing ?? null,
    cap: dailyPitchCap(age),
    stop,
  };
}

/** 오늘 운동 화면 → 코치 맥락(구간 · 운동 이름 · 처방). 멈춘 까닭은 통증이 섞여 건강 동의가 있을 때만 */
function workoutOf(t: TrainingToday | null, health: boolean): CoachAiWorkout | undefined {
  if (!t) return undefined;
  const b = t.body;
  if (b.kind === 'plan')
    return {
      kind: 'plan',
      title: b.plan.title,
      minutes: b.plan.minutes,
      groups: b.plan.groups.map((g) => ({ label: g.label, items: g.items.map((i) => ({ name: i.title, rx: i.prescription, done: i.done })) })),
    };
  if (b.kind === 'make' || b.kind === 'empty') return { kind: 'make', checkedIn: b.make.checkedIn };
  if (b.kind === 'program') return { kind: 'program', text: b.text };
  /* 멈춘 것 자체가 통증 · 재활 신호다 — 건강 동의가 없으면 '지금은 열 수 없음'만(2026-12-11 동의 감사) */
  if (b.kind === 'halted') return health ? { kind: 'halted', reason: b.reason } : { kind: 'unavailable' };
  return { kind: 'none' };
}

/** 보내기 꼬리(2026-12-07 대화 여러 개) — 대화 번호 · 보내기 번호(앱이 만든 uuid) · 아직 저장 안 된 새 대화인가. 없으면 옛 앱 */
/** attach — 사용자가 칩을 남긴 채 보낸 지금 화면 자료(UX-135 4, 확인 전 날것 — lib/coach/attach.ts readAttach 로만 읽는다) */
/** caps — 이 앱 판이 그릴 수 있는 카드(COACH-V2-1216: 'view' 기록 · 화면 열기, 'receipt' 고치기 · 되돌리기). 모르는 값은 버린다 */
type SendOpts = { liveWorkout?: LiveView; threadId: string; requestId: string; newThread: boolean; attach?: unknown; caps: ReadonlySet<string> };
const KNOWN_CAPS: readonly string[] = ['view', 'receipt', 'first-session'];
const capsOf = (v: unknown): ReadonlySet<string> => new Set(Array.isArray(v) ? v.slice(0, 20).filter((x): x is string => typeof x === 'string' && KNOWN_CAPS.includes(x)) : []);
function readSendOpts(raw: unknown): SendOpts | null | 'bad' {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object') return 'bad';
  const o = raw as Record<string, unknown>;
  return isUuid(o.threadId) && isUuid(o.requestId) && typeof o.newThread === 'boolean'
    ? { liveWorkout: liveView(o.liveWorkout), threadId: o.threadId, requestId: o.requestId, newThread: o.newThread, caps: capsOf(o.caps), ...(o.attach != null ? { attach: o.attach } : {}) }
    : 'bad';
}

/**
 * 한 마디 — 판정 → 맥락 → AI → 비용 기록 → 바꿀 거리 거르기 → 두 마디 저장. 막히면 저장 없이 막힘 글.
 * 대화 여러 개(2026-12-07): AI 기억은 그 대화에서만. 같은 보내기 번호로 다시 오면 AI 를 다시 부르지 않고 저장된 답을 돌려준다.
 * 옛 앱(번호 없음)은 가장 최근 그냥 대화로 — 기록 · 먼저 말 건 대화에는 넣지 않는다.
 */
export async function sendCoachMessage(
  text: unknown, source?: unknown, opts?: unknown
): Promise<
  | { ok: true; blocked: string; why?: SendWhy; resetAt?: string | null; pending?: true; cleared?: true; gone?: true; mainId?: string; /** AI 없이 앱 규칙으로 찾은 기록(COACH-V2-1216 — 저장되지 않는 제한된 답) */ local?: LocalAnswer }
  | { ok: true; reply: string; adjusts: CoachAdjust[]; goal: GoalOffer | null; act: CoachAct | null; cards: ShownCard[]; evidence?: ShownEvidence[]; messageId: string; left: number; resetAt?: string | null; blockWhy?: AiBlock | null; threadId?: string; author?: CoachId | null; at?: string; saidAt?: string | null }
  | { error: string; why?: 'source' }
> {
  const sendStart = Date.now();
  const user = await requireUser();
  if (!(await activeCoach(user))) return { error: copyOf('notStarted', await localeFor(user.id)) };
  /*
   * 코치 설정은 이 보내기를 시작할 때 한 번 읽는다(2026-12-09) — 도구 되돌기 · 다시 묻기까지 같은 값. 보내는 동안 설정을 바꾸면 이 답은 시작한 값으로
   * 끝나고, 바꾼 뒤의 새 보내기(어느 대화든)부터 새 코치다. 규칙 글은 enum 으로만 만든다(앱이 보낸 글을 모델에 넣지 않는다).
   * 같은 스냅숏이 모델 규칙 글 · 모델이 못 쓴 마디의 정해진 답 · 공 수 안전장치 문장의 말투를 정한다(2026-12-10 — 말투의 출처는 하나)
   */
  /*
   * 언어도 같은 스냅숏(2026-12-11) — 답 언어(규칙 글) · 정해진 답 · 안전장치 문장 · 카드 글 · 앱 문구가 이 값 하나를 따른다. 보내는 동안 앱 언어를
   * 바꿔도 이 마디는 시작한 언어로 끝난다.
   */
  const { style: styleNow, notify } = await loadVoice(prisma, user.id);
  const locale = localeOfSaved(notify);
  await keepLocale(user.id, notify);
  const voiceAtStart = effectiveStyle(styleNow);
  const said = typeof text === 'string' ? text.trim() : '';
  if (!said) return { error: copyOf('emptyText', locale) };
  if (said.length > MAX_TEXT) return { error: tooLongText(MAX_TEXT, locale) };
  const o = readSendOpts(opts);
  if (o === 'bad') return { error: copyOf('sendAgain', locale) };
  /*
   * 지우기 세대(2026-12-09 R2) — 이 보내기를 시작한 때를 남긴다(옛 앱은 그냥 대화 = 메인). 자리를 잡을 때 · 답을 저장할 때 사용자 잠금 안에서 다시 봐서,
   * 그 사이 모두 지우기 · 메인 비우기 · AI 끄기가 있었으면 늦게 끝난 답을 저장하지 않는다(지운 마디가 되살아나지 않게)
   */
  const startMark = await clearMarkOf(prisma, user.id, o ? o.threadId : await findPlainThread(prisma, user.id, new Date()));
  /* 연결이 끊긴 뒤 다시 보낸 것 — 이미 저장됐으면 AI 를 다시 부르지 않는다(값 · 마디 두 번 막기). 남은 마디 수는 그대로 */
  if (o) {
    const saved = await findReplay(prisma, user.id, o.requestId);
    if (saved) return replayResult(user, saved, startMark, o.requestId, locale, { threadId: o.threadId, said });
    /* 지우기 전에 자리를 잡은 번호로 다시 보낸 것 — 기록 · AI 를 부르기 전에 막는다 */
    if (await requestCleared(prisma, user.id, o.requestId, startMark)) return { ok: true, blocked: copyOf('cleared', locale), why: 'cleared', cleared: true };
  }
  const mainNow = await adoptLoose(user.id);
  /* 이 마디가 쓸 기록 — 있는 대화는 그 대화에 붙은 기록(앱이 보낸 것 아님), 새 대화는 앱이 보낸 기록, 옛 앱은 보낸 그대로(저장 안 함) */
  let src: unknown = source;
  if (o) {
    const stored = await threadSource(prisma, user.id, o.threadId);
    if (stored === 'missing') {
      /* 지운 대화(다른 기기 · AI 끄기 뒤 옛 메인) — 지금 메인 번호를 함께 줘서 앱이 쓰던 글을 새 메인으로 옮기게 한다(R2) */
      if (!o.newThread) return { ok: true, blocked: copyOf('gone', locale), why: 'gone', gone: true, mainId: mainNow };
      /* 앱 rpc 는 빠진 인자를 null 로 보낸다 — null 은 '기록 없음' */
      src = source == null ? undefined : (readSource(source) ?? 'bad');
    } else {
      src = stored ?? undefined;
    }
  }
  const histThread = o ? o.threadId : await findPlainThread(prisma, user.id, new Date());
  /*
   * 거두는 말은 답보다 먼저(COACH-V2-5000-R1 3번) — 하루 상한 · 장애 · 동의로 답을 못 써도 아직 누르지 않은 제안은 끝난다. 예전에는 답을 저장할 때만 끝내서
   * '하지 마'라고 했는데 상한에 막히면 그 카드가 그대로 눌렸다
   */
  if (histThread && withdrawsOf(said)) {
    await prisma.$transaction(async (tx) => {
      await lockCoachChat(tx, user.id);
      await endBoundCards(tx, user.id, histThread, 'cancelled', true);
    });
  }
  /* 막힌 사람(동의 · 나이 · 하루 상한 · 월 비용)은 비싼 자료(3D · 영양 · 구속) 읽기 전에 — 자리 잡기 안에서 한 번 더 본다 */
  const reserve = turnReserveMicro(COACH_MODEL_CHAT);
  const pre = (await gateFor(user, prisma, reserve)).gate;
  /* 상한 · 꺼짐 · 장애로만 막혔으면 분명한 읽기는 앱 규칙으로 답한다 — 동의 · 나이로 막힌 사람에게는 주지 않는다. 새 앱에만 */
  const limited = async () => {
    if (!o?.caps.has('view')) return {};
    const local = await localAnswer(user, said, toDateKey(appNow()), locale, voiceAtStart.speech).catch(() => null);
    return local ? { local } : {};
  };
  if (!pre.ok) return { ok: true, blocked: aiBlockText(pre.why, locale), why: pre.why, resetAt: resetAtOf(pre), ...(pre.why === 'consent' || pre.why === 'age' ? {} : await limited()) };
  const base = await coachWeekBase(user.id);
  if (!base.slots) return { error: copyOf('noWeek', locale) };
  const evidence: SelectedEvidence = {};
  const selected = src === undefined ? null : await selectedRecord(user, src, base.slots, evidence);
  if (selected === 'too-old') return { error: copyOf('selectedTooOld', locale), why: 'source' };
  if (src !== undefined && !selected) return { error: copyOf('selectedMissing', locale), why: 'source' };
  const selectedReport = !!selected && typeof src === 'object' && src != null && 'kind' in src && src.kind === 'report';
  /*
   * 붙인 화면 자료(UX-135 4) — 모양 · 범위 · 주소를 다시 보고, 기록 번호가 있으면 그 사람 것인지 본다. 틀리면 보내지 않고 '자료를 열 수 없음'(앱이 칩을 걷고
   * 자료 없이 계속을 권한다). 투구 기록은 서버의 날짜 · 종류로 바꿔 쓴다(앱 값을 믿지 않는다)
   */
  const attached = o?.attach == null ? null : await attachFor(user, o.attach, base.slots, evidence);
  if (attached === 'too-old') return { error: copyOf('selectedTooOld', locale), why: 'source' };
  if (o?.attach != null && !attached) return { error: copyOf('selectedMissing', locale), why: 'source' };
  const attach = attached;
  /* 확인된 리포트를 칩으로 붙였으면 그 리포트가 유일한 리포트 — 기록 입구와 같이 최근 3D 리포트 맥락을 뺀다 */
  const canRead = !selected && !attach && locale === 'ko';
  const pinned = selectedReport || attach?.kind === 'report';
  const pitch = locale === 'ko' && (canRead || pinned) && !asksChange(said) ? pitchRead(said, pinned) : null;
  // Fetch only one report. A selected report or a local read must not inherit an unrelated cached summary.
  const [context, report] = await Promise.all([
    contextOf(user, base, ageOn(user.birthDate, appNow()) ?? 20, pinned || !!pitch),
    pitch && 'element' in pitch && !pinned
      ? withinLabWait(latestPitchEvidence(user, base.today))
      : evidence.report ?? null,
  ]);
  if (!context) return { error: copyOf('noWeek', locale) };
  const prompt0 = selected ? context.text + '\n사용자가 화면에서 선택한 기록이다. 이 기록에 대한 질문에는 아래 자료를 기준으로 답한다.\n' + selected : context.text;
  const attachedContext = attach ? `${prompt0}\n${attachLines(attach).join('\n')}` : prompt0;
  const guide = turnGuide(locale);
  const brief = guide && !selected && !attach && !asksChange(said) ? guide.shortMode(said) : undefined;
  const styleAtStart = styleRule(styleNow, locale, brief);
  const prompt = brief ? attachedContext + '\n' + briefReminder(voiceAtStart.coach, brief) : coachingContext(attachedContext, voiceAtStart.coach, locale, said);
  /* 맥락을 모으느라 마감에 가까우면 자리를 잡지 않는다(AI 를 부르지 않음, 감사 13) */
  if (Date.now() > sendStart + SEND_DEADLINE_MS - SEND_MIN_TURN_MS) return { ok: true, blocked: copyOf('aiOutage', locale), why: 'outage' };
  /*
   * 마디 자리를 먼저 잡는다 — 사용자별 잠금 안에서 세고 · 빈 기록(실패 · 값 0)을 먼저 만든 뒤 AI 를 부르고, 끝나면 그 기록을 채운다. 예전에는
   * 세고 → AI → 기록 차례라 동시에 보낸 요청이 모두 '오늘 0마디'로 통과했다(2026-11-17 검토 [24]). 월 상한은 값을 모른 채 잡혀 몇 센트 넘을 수 있다(설계).
   */
  const seat = await prisma.$transaction(
    async (tx) => {
      await lockCoachChat(tx, user.id);
      /* 시작한 뒤 지웠으면 · 지우기 전 번호로 다시 보냈으면 막는다(R2). 같은 보내기가 아직 답을 쓰는 중이면 두 번째 AI 부르기 · 하루 마디를 쓰지 않는다 */
      const held = await seatBlock(tx, user.id, { requestId: o?.requestId ?? null, start: startMark, now: new Date(), grantId: await coachGrantFor(user.id, tx) });
      if (held === 'cleared') return { cleared: true } as const;
      if (held === 'busy') return { busy: true } as const;
      /* 앞에서 놓친 같은 번호의 저장된 답 — AI 를 다시 부르지 않는다(감사 4) */
      if (held) return { replay: held.replay } as const;
      /* 월 상한은 모든 계정이 같이 쓴다 — 들이기 · 예약을 한 잠금 아래서(감사 5): 그 사이 다른 계정이 마지막 몫을 같이 잡지 못한다 */
      await lockCoachBudget(tx);
      const { gate, grantId } = await gateFor(user, tx, reserve);
      if (!gate.ok) return { blocked: gate.why } as const;
      const logId = await openSeat(tx, user.id, { requestId: o?.requestId ?? null, start: startMark, model: COACH_MODEL_CHAT, reserveMicro: reserve, grantId });
      return { left: gate.left, logId, grantId } as const;
    },
    { maxWait: 10_000, timeout: 15_000 }
  );
  if (seat.replay) return replayResult(user, seat.replay, startMark, o?.requestId ?? null, locale, o ? { threadId: o.threadId, said } : null);
  if (seat.cleared) return { ok: true, blocked: copyOf('cleared', locale), why: 'cleared', cleared: true };
  if (seat.busy) return { ok: true, blocked: copyOf('busy', locale), why: 'busy', pending: true };
  if (seat.blocked) return { ok: true, blocked: aiBlockText(seat.blocked, locale), why: seat.blocked, resetAt: resetAtOf({ ok: false, why: seat.blocked }) };

  /* 건강 동의가 없어졌으면 그 앞의 대화는 안 보낸다(앱이 건넨 건강정보가 섞여 있다 — lib/health-consent.ts healthCutoffOf) */
  const floor = historyFloorOf(new Date(Date.now() - KEEP_DAYS * 86_400_000), healthCutoffOf(await consentRecordsOf(user.id, HEALTH_PURPOSE)));
  /* AI 기억은 이 대화의 마디만(다른 대화 · 늦게 온 다른 대화 답은 섞이지 않는다) */
  const history = floor && histThread ? await threadHistory(prisma, user.id, histThread, floor) : [];
  const dated = withoutMemoryTurns(history).filter((line) => !mentionsUnavailableFeature(line.text));
  const lines = dated.map(({role,text})=>({role,text}));
  /* 도구 — 읽기는 바로, 바꾸기는 카드만 모은다(lib/coach/tools.ts). 실행은 선수가 카드를 누를 때(applyCoachCard) */
  const cards: CoachCard[] = [];
  let picked: Promise<Awaited<ReturnType<typeof loadTodayPicker>>> | null = null;
  const current = context.core?.savedPlan;
  const baseMinutes = current?.timeBudget ?? current?.requestedMinutes ?? context.core?.shownMinutes ?? 0;
  const route = resolveWorkoutRequest({
    said, locale, live: o?.liveWorkout, rows: context.work.rows, minutes: baseMinutes,
    library: context.core?.library ?? [], history: lines, resolveReference: canRead && context.health,
  });
  const { active, bundle, reference, individual, target } = route;
  const mode = canRead ? decisionMode(process.env.COACH_DECISION_MODE) : 'legacy';
  const plan = mode === 'legacy' ? undefined :
    planTurn(signalsKo(said, route.kind, !!o?.liveWorkout, brief), mode);
  const omitRecords = plan?.enabled && plan.privateReply;
  let pendingBundle: ReturnType<typeof compoundPreview> | undefined;
  let pendingLive: ReturnType<typeof livePreview> | undefined;
  const compound = active ? {
    preview: () => pendingLive ??= livePreview(user, base.today, context.core, active, said),
  } : !bundle ? undefined : 'refuse' in bundle ? null : {
    preview: () => pendingBundle ??= compoundPreview(user, base.today, context.core, bundle.request),
  };
  let pendingTarget: ReturnType<typeof targetPreview> | undefined;
  const targets = individual == null ? individual : {
    preview: () => pendingTarget ??= targetPreview(user, base.today, context.core, individual),
  };
  let preview: ReturnType<typeof durationPreview> | undefined;
  const duration = target == null ? target : { target, preview: () => preview ??= durationPreview(user, base.today, context.core, target, locale) };
  // Even when the model calls just add/swap, never take the exercise or
  // the new targets from its arguments. Use the full parsed request.
  const structure = bundle && 'request' in bundle ? bundle.request.structure : undefined;
  const todayWork: TodayWork = {
    ...context.work, live: !!active, compound, targets, duration, locale, started: base.locked(base.today),
    structureKind: structure?.moves.length || structure?.insert.some(x => x.from) ? 'swap'
      : structure?.insert.length ? 'add' : undefined,
    picker: () => (picked ??= loadTodayPicker(user, appNow())),
  };
  /* 카드 글(제목 · 줄 · 단추)도 이 마디의 언어로 만든다(저장된 카드는 만든 언어 그대로 보인다) */
  /* 이 대화에서 마지막으로 다룬 기록(COACH-V2-1216) — 다른 대화의 것은 읽지 않는다. 답이 새로 다룬 기록은 같은 마디에 남긴다 */
  const turnRefs: TurnRefs = { focus: await threadFocus(prisma, user.id, o ? o.threadId : histThread), evidence: [], compare: null, shown: await threadChoices(prisma, user.id, o ? o.threadId : histThread) };
  const focusAtStart = turnRefs.focus?.id ?? null;
  /* 이 대화에 마지막으로 적용한 바꾸기 — 되돌리기의 대상이고, 있으면 지난 저장을 말해도 된다 */
  const { lastDone, pitchRestored } = await changesIn(prisma, user.id, o ? o.threadId : histThread, floor);
  const question = omitRecords ? null : readOnlyQuestion(said);
  const limitAnswer = canRead ? currentLimitsReply(said, context.activeLimits, voiceAtStart.speech === 'casual') : null;
  const follow = canRead && !omitRecords ? followUpKo(said, lines) : null;
  const correction = canRead && !active && !bundle && !individual && !duration
    ? correctedPitchKo(said, lines, voiceAtStart.speech==='casual') ??
      revisedGoalKo(said, lines, voiceAtStart.speech==='casual') ??
      exampleRecallKo(said, lines, voiceAtStart.speech==='casual') ??
      (!o?.liveWorkout && !asksChange(said) && !painHoldOf(said) ? (!context.lastThrow && !context.loggedToday && context.health && !lines.some(l=>l.role==='user' && /\d+\s*(구|개)/.test(l.text))
        ? unknownGameCountKo(said,voiceAtStart.speech==='casual') : null) ?? lessonScopeKo(said, voiceAtStart.speech==='casual') : null)
    : null;
  const liveStatus = !omitRecords && canRead && context.health && o?.liveWorkout && !active
    ? await liveStatusKo(user,base.today,o.liveWorkout,said,voiceAtStart.speech==='casual') : null;
  const explainMinutes = !omitRecords && canRead && !o?.liveWorkout && context.health && !individual && !compound && !painHoldOf(said)
    ? durationExplanationKo(said,baseMinutes) : null;
  // The preview reads the same plan as the subsequent card. No card is issued.
  const outline = explainMinutes ? await durationPreview(user,base.today,context.core,explainMinutes,locale) : null;
  const previewText = outline?.card
    ? outline.card.lines.join('\n') + (voiceAtStart.speech==='casual' ? '\n아직 운동은 바꾸지 않았어.' : '\n아직 운동은 바꾸지 않았어요.')
    : outline?.refuse;
  const units = !omitRecords && canRead && context.health && !o?.liveWorkout && !asksChange(said) && !active && !compound && !individual && !duration
    ? pitchUnitsComparisonKo(said, context.lastThrow, context.pitch, voiceAtStart.speech === 'casual') : null;
  const local = omitRecords ? null : units ? { text: units, focus: undefined } : previewText ? { text:previewText, focus:undefined } : correction ? { text: correction, focus: undefined } : liveStatus ? { text: liveStatus, focus: undefined } : pitch ? { text: pitchAnswer(pitch, report, voiceAtStart.speech === 'casual', pinned), focus: undefined }
    : limitAnswer ? { text: limitAnswer, focus: undefined }
    : canRead && !follow?.ball && !follow?.explainLoad && (resultQuestion(said) || trainingQuestion(said))
    ? await readTrainingDecision(user, base.today, said, context.health ? context.healthAgreedAt : null,
      context.core, context.work.rows.map(row => row.id), { threadId: histThread, floor, speech: voiceAtStart.speech })
        .catch(() => ({ text: voiceAtStart.speech === 'casual' ? '지금은 운동 근거를 확인할 수 없어. 잠시 후 다시 물어봐 줘.' : '지금은 운동 근거를 확인할 수 없어요. 잠시 후 다시 물어봐 주세요.', focus: undefined }))
    : null;
  const casualSafety = voiceAtStart.speech === 'casual';
  const immediate = locale === 'ko'
    ? heatEmergencyKo(said, casualSafety) ??
      youthArmStopKo(said, ageOn(user.birthDate, appNow()), casualSafety, context.health ? lines : []) ??
      recentGameStopKo(said, context.health ? dated : [], base.today, ageOn(user.birthDate, appNow()), casualSafety) ??
      (canRead ? gameMinimumKo(said, lines, ageOn(user.birthDate, appNow()), casualSafety) : null) ??
      (canRead && !asksChange(said) && !active && !compound && !individual && !duration
        ? sorenessAdviceKo(said, casualSafety) ??
          (!/통증|아파|아픈|아팠|아프|찌릿/.test(said) ? throwingFatigueStopKo(said, casualSafety) : null)
        : null)
    : null;
  const { decision, source: decisionSource } = responseRoute(immediate, !!reference?.ambiguous, local?.text, casualSafety);
  const answer = decision ?? (bundle && 'refuse' in bundle ? bundle.refuse : null) ?? targetClarification(said, locale, voiceAtStart.speech === 'casual') ?? (question === 'agenda' ? await todayAgenda(user, base.today, context.todaySlot, context.outing, locale, voiceAtStart.speech)
    : question === 'pitchHelp' && o?.caps.has('receipt') ? pitchUndoHelp(user, pitchRestored, locale, voiceAtStart.speech) : null);
  /* 지난 저장을 말해도 되나 — 이번 말이 새로 바꿔 달라는 부탁이면 '고쳤어요'는 이번 일로 들린다(카드도 없이 성공이라고 하던 것) */
  const pastSaveOk = !!lastDone && !asksChange(said);
  // The capability opts in to dialogue only. Neither client fields nor a
  // model can switch on memory or change training through this route.
  const mayUseFocus = canRead && o?.caps.has('receipt') && !o.liveWorkout && !omitRecords &&
    !answer && !active && !bundle && !individual && !duration && !cards.length && !target;
  const request = mayUseFocus ? focusRead(said, history.at(-1)?.text ?? '') : null;
  const focusRequest = mayUseFocus ? focusIntent(said,base.today,history) : null;
  let focus: Awaited<ReturnType<typeof proposeFocus>>|null=null;
  if (request==='receipt'||request==='keep') {
    const latest=request==='receipt' && context.memoryEnabled && histThread && floor
      ? await prisma.coachMessage.findFirst({where:{userId:user.id,threadId:histThread,role:'coach',createdAt:{gte:floor}},orderBy:[{createdAt:'desc'},{id:'desc'}],select:{act:true}}) : null;
    const proposal=readCards(latest?.act)?.find(c=>c.tool==='memory' && (c.args as {kind?:string})?.kind==='focus');
    const status=proposal ? proposal.done && proposal.receipt?.domain==='memory' ? 'done' : 'pending' : null;
    focus={reply:receiptLine(request,context.coaching,context.memoryEnabled,status,casualSafety)};
  } else if (request==='show'||focusRequest) {
    focus=await proposeFocus(user.id,focusRequest??{mode:'show',names:[],until:null},casualSafety);
  }
  const advisedFocus=mayUseFocus && !focus && context.coaching && asksFocusAdvice(said) ? context.coaching : null;
  if (focus?.card) cards.push(focus.card);
  const firstCandidate = !focus && !advisedFocus && o?.caps.has('first-session') && !o.newThread && !o.liveWorkout &&
    canRead && !omitRecords && !answer && !active && !bundle && !individual && !duration &&
    !painHoldOf(said) && !asksChange(said) && !cards.length
    ? planFirst(history, said, casualSafety, base.today) : null;
  const first = focus ? {end:focus.reply,summary:undefined,hint:undefined} : firstCandidate && o && await prisma.coachThread.findFirst({
    where: { id:o.threadId, userId:user.id, mainOf:user.id }, select:{ id:true },
  }) && (history.length || !(await prisma.coachMessage.findFirst({where:{userId:user.id}, select:{id:true}})))
    ? firstCandidate : null;
  const caps = new Set([...(o?.caps ?? []), ...((await memoryReady(prisma)) ? ['memory'] : []), ...(rulesReady() ? ['rules'] : [])]);
  const tools = toolboxOf({
    user, today: base.today, said, health: context.health, week: base.slots, locked: base.locked, goalOpen: context.goalOpen, goal: context.goal, cards, todayWork, locale,
    caps, asked: history.at(-1)?.role === 'coach' ? (history.at(-1)?.text ?? null) : null, turn: turnRefs, lastChange: async () => lastDone, saved: pastSaveOk,
  });
  const stillAllowed = async (tx?: Prisma.TransactionClient) => {
    if (!seat.grantId || await coachGrantFor(user.id, tx) !== seat.grantId) return false;
    if (!context.health) return true;
    const health = await healthConsentFor(user.id, tx);
    return health.valid && health.current?.agreedAt === context.healthAgreedAt;
  };
  /* 이번에 모델이 받은 글 — 답의 변화 숫자가 여기 있는지 본다(lib/coach/fact-guard.ts dropInventedChange) */
  const given: string[] = [context.text, said, ...lines.map((x) => x.text)];
  /* 확인된 일정·방법만 묻는 말은 추가 도구 실행 없이 답한다. 다른 기록이나 이전 대화로 답을 바꾸지 않는다. */
  const box: Toolbox = { ...tools, run: async (name, input) => {
    if (first || advisedFocus) return {text:'목표 조언이나 첫 상담에서는 도구를 사용하지 않는다. 변경한 내용은 없다.', error:true};
    if (answer) return { text: '조회 전용 질문으로 별도 동작을 실행하지 않았다.\n' + answer, error: true };
    if (plan?.enabled && (!permitsInput(plan, name, input) || !(await stillAllowed())))
      return { text: '이 요청에서는 해당 도구를 쓸 수 없다. 저장하거나 바꿨다고 말하지 않는다.', error: true };
    const r = await tools.run(name, input);
    given.push(r.text);
    return r;
  } };
  const preparedAt = Date.now();
  let pendingLookup: ReturnType<typeof pendingEdit> | undefined;
  const hasPendingEdit = () => pendingLookup ??= pendingEdit(prisma, user.id, histThread, floor);
  const collected = plan?.enabled && !answer && !omitRecords && !first ? await gatherContextKo(plan, {
    said, today: base.today, history: lines, run: box.run,
    pending: hasPendingEdit,
  }) : undefined;
  const { topic, hints } = guide && !answer && !brief && !omitRecords
    ? await turnHints(guide, said, lines, {
        access: { user, caps, stage: releaseStage() }, anyRecord: context.anyRecord,
        rememberRequested: askedToRemember(said),
        hasPendingEdit,
        memoryEnabled: async () => !!(await memoryOn(prisma, user.id, seat.grantId)),
      })
    : { topic: undefined, hints: [] };
  if (follow && !answer) hints.push(...follow.hints);
  if (collected) hints.push(...collected.hints);
  const yesterday = collected?.performance.status;
  const facts = canRead && plan?.enabled && !answer && !omitRecords && !active && !bundle && !individual && !duration && !asksChange(said)
    ? turnFactsKo({
        today: base.today, said, history: dated, plan: context.pitch,
        pitch: context.pitchCount ? 'present' : context.loggedToday ? 'unavailable' : 'empty',
        count: context.pitchCount, workout: context.workout?.kind==='plan' && context.workout.groups.some(g=>g.items.some(r=>r.done)) ? 'present' : 'unavailable',
        yesterday: yesterday === 'not_requested' ? 'unavailable' : yesterday,
      }) : null;
  if (facts) hints.push(evidenceHintKo(facts));
  const singleAction = plan?.enabled && plan.single && !omitRecords && !answer && !o?.liveWorkout &&
    !active && !bundle && !individual && !duration && context.health && context.work.checkedIn &&
    !context.work.harderBlock && !base.locked(base.today) && (plan.access === 'read' || plan.access === 'lookup')
    ? oneActionKo(said, lines, context.workout, collected?.performance.completed, casualSafety) : undefined;
  if (singleAction) hints.push(singleAction.hint);
  if (active && !answer) hints.push('운동 중 변경 지시다. 사용자가 운동 화면에서 요청했다. 남은 시간은 지금부터의 시간이다. change_today(kind=compound, 나머지 null)를 한 번 호출한다. 조회나 화면 열기만으로 끝내지 않는다. 완료한 세트는 바꾸지 않는다. 거절된 경우 이유만 전한다.');
  else if (compound && !answer) hints.push('오늘 운동을 함께 변경하는 요청이다. change_today(kind=compound, 나머지 null)를 한 번 호출한다. 전체 요청을 서버가 함께 검증한다. 다른 도구로 나누거나 일부만 제안하지 않는다. 거절되면 그 이유만 알려 준다.');
  if (individual && !answer) hints.push('사용자가 오늘 운동 한 종목의 목표를 바꾸려고 한다. 반드시 change_today(kind=targets, 나머지 null)를 한 번 호출한다. 종목과 수치는 서버가 이번 요청에서 확인한다. 다른 카드로 대체하지 않는다. 도구가 거절하면 이유만 말한다.');
  if (individual === null && !answer) hints.push('개별 운동 목표의 변경 요청이 불분명하거나 확인만 하는 말이다. 쓰기 카드를 만들지 않는다. 필요한 경우 한 종목과 바꿀 값을 물어본다.');
  if (duration && !answer) hints.push('오늘 운동만 ' + duration.target + '분에 맞추는 요청이다. change_today(kind=duration, minutes=' + duration.target + ', 나머지 null)을 호출해라. 도구 결과에 있는 예상 시간과 변경 내용만 설명하고, 거절되면 이유만 알려라. 주간 일정은 바꾸지 않는다.');
  if (duration === null && !answer) hints.push('운동 시간 변경이 명확하지 않다. 카드를 만들지 말고 묻는 내용에만 답한다.');
  const wantsKnowledge = !brief || follow?.ball || (brief === 'concern' && asksWhatToCheckKo(said));
  if (!omitRecords && locale === 'ko' && !answer && wantsKnowledge && !active && !bundle && !individual && !duration && !asksChange(said)) {
    const knowledge = knowledgeContextKo(follow?.ball ? '회전 메디신볼 훈련에서 무엇을 확인해야 해?' : said, lines);
    if (knowledge) {
      hints.push(knowledge);
      given.push(knowledge);
    }
  }
  const contextualAdvice = follow?.ball || (brief === 'one' && (follow?.single || follow?.explainLoad));
  const advicePrompt = contextualAdvice && brief ? coachingContext(attachedContext, voiceAtStart.coach, locale, said) : prompt;
  const shortLookup = plan?.enabled && plan.access === 'lookup';
  const modelPrompt = shortLookup ? coachingContext(attachedContext, voiceAtStart.coach, locale, said) : advicePrompt;
  const observationHint=canRead && !first && !advisedFocus && !answer && !active && !o?.liveWorkout && !asksChange(said) ? observationHintKo(said) : '';
  if(observationHint) hints.push(observationHint);
  if(advisedFocus) hints.push(focusContext(advisedFocus)+' 첫 번째 목표를 직접 언급하고 다음에 확인할 구체적인 관찰 방법 하나만 답한다. 이미 확인된 목표라 다시 설정하라고 하거나 저장 여부를 추측하지 않는다. 도구를 쓰지 않는다.');
  const questionPrompt = answer ? prompt + '\n이번 질문은 조회만 한다. 도구를 부르거나 조언을 덧붙이지 말고 아래 확인된 답만 전한다.\n' + answer : omitRecords
    ? plan.listen ? briefReminder(voiceAtStart.coach, 'listen') : '선수 기록과 이전 대화를 사용하지 않는다. 일반적인 질문에는 질문에 직접 답한다. 개인 기록이나 실행 결과를 추정하지 않는다.'
    : [modelPrompt, ...hints, ...(first?.hint ? [first.hint] : [])].join('\n');
  const modelAt = Date.now();
  const turn: ChatTurn = first?.end ? {
    ok: true, model: 'local-training', usage: {}, spend: [], unknownCalls: 0,
    ms: Date.now() - sendStart, rounds: 0, reply: first.end,
  } : decision ? {
    ok: true, model: immediate ? 'local-safety' : 'local-training', usage: {}, spend: [], unknownCalls: 0,
    ms: Date.now() - sendStart, rounds: 0, reply: decision,
  } : await chatTurn(omitRecords ? [] : lines, questionPrompt, said, box, () => stillAllowed(), styleAtStart, locale, { topic, plan, brief: omitRecords && plan.listen ? 'listen' : answer || (contextualAdvice && !shortLookup) ? undefined : brief, deadline: sendStart + SEND_DEADLINE_MS, register: voiceAtStart.speech });
  /* 답하지 못한 실패(제공자 · 연결 · 마감) — 코치 말로 저장하지 않고 따로 알린다. 자리는 값을 적고, 같은 동의에서만 같은 번호로 다시 보낼 수 있다(감사 4 · 13) */
  const outage = !turn.ok && (turn.why === 'error' || turn.why === 'deadline');
  /*
   * 자리 끝내기(값 · 걸린 시간)는 답 저장과 같은 잠금 트랜잭션 안에서 한다(2026-12-11 감사 4) — 예전에는 잠금 밖에서 먼저 끝내 저장 전 틈에
   * 같은 번호가 '쓰는 중'이 아니라고 보고 AI 를 두 번 불렀다. 저장이 실패하면 자리도 그대로(2분 뒤 다시 보낼 수 있음 — 멈춘 요청과 같다)
   */
  const settle = (tx: Prisma.TransactionClient) =>
    tx.coachLog.update({
      where: { id: seat.logId },
      data: {
        model: turn.model,
        ok: turn.ok,
        ms: Math.max(1, turn.ms),
        inTok: turn.usage.input_tokens ?? 0,
        outTok: turn.usage.output_tokens ?? 0,
        cacheTok: turn.usage.cache_read_input_tokens ?? 0,
        /* 되돌기마다 그 응답의 모델 값 + 결과 모르는 시도는 한 번 몫씩(감사 5) */
        costMicro: settleMicro(turn.spend, turn.unknownCalls, COACH_MODEL_CHAT),
        /* 답하지 못한 실패도 번호 · 동의를 그대로 둔다 — 같은 동의 · 같은 대화에서만 같은 번호로 다시 보낼 수 있고, AI 끄기는 이 번호까지 막는다(감사 4) */
      },
    });
  /* 모델이 못 쓴 마디(거절 · 실패 · 욕을 고쳐 쓰지 못함)는 정해진 답 — 저장된 말투 · 이 마디의 언어로 */
  /* 견준 숫자가 앱이 센 값과 다르면 앱 문장으로, 지어낸 출처는 그 문장만 뺀다(COACH-V2-1216 2단계) */
  const checkedReply = (text: string) => {
    const c = turnRefs.compare;
    if (c && !compareClaimOk(text, c)) return compareSentence(c, locale, voiceAtStart.speech);
    const sum = turnRefs.totals;
    if (!c && sum && !totalsClaimOk(text, sum)) return totalsSentence(sum, locale, voiceAtStart.speech);
    const row = turnRefs.opened;
    if (!c && !sum && row && !openedClaimOk(text, row)) return openedSentence(row, locale, voiceAtStart.speech);
    if (locale === 'ko' && !decision) {
      text = knowledgeWordingKo(said, text, casualSafety);
      text = coachVoiceKo(text, !omitRecords && context.missingLoad, casualSafety, !omitRecords && context.missingReason);
    }
    if (follow && !answer && !cards.length && !active && !bundle && !individual && !duration)
      text = verifyAdviceKo(follow,said,text,casualSafety);
    if (singleAction && !cards.length) text = enforceOneKo(singleAction, text);
    if (facts && !cards.length && !turnRefs.compare && !turnRefs.totals && !turnRefs.opened) text = verifyFactsKo(facts,text,casualSafety);
    return dropUnsourced(dropInventedChange(text, { given: given.join('\n'), noRecords: !context.anyRecord, locale, speech: voiceAtStart.speech }), locale, voiceAtStart.speech);
  };
  const said0 = first?.end ?? (turn.ok ? checkedReply(scrubCodes(scrubNames(turn.reply), locale)) : fallbackReply(turn.why === 'refusal' ? 'refusal' : 'other', voiceAtStart.speech, locale));
  /*
   * 내부 지시문 · 코치 설정 글이 답에 그대로 나왔다(R2 C35 — 줄바꿈 · 공백 · 감싸기를 섞어도) — 보이거나 저장되기 전에 정해진 거절로 바꾸고 카드는 붙이지 않는다.
   * 값 기록 · 자리 · 같은 번호 다시 보내기는 그대로(이 거절이 저장된 답이 된다)
   */
  const leak = turn.ok ? internalLeak(turn.reply, [styleAtStart]) || internalLeak(said0, [styleAtStart]) : turn.why === 'leak';
  const direct = !first && permits(plan, 'open_view') && !decision && turn.ok && !leak && o?.caps.has('view') ? directViewOf(said) : null;
  let notice = turn.ok && !leak ? (focus?.reply ?? answer) : null;
  // If the model stopped after reading the session, a direct request to
  // shorten the remaining workout still goes through the same preview gates.
  if (active && turn.ok && !leak && !notice && !direct && !pendingLive && !cards.length &&
      !writeHoldOf(said) && !painHoldOf(said) && /남은.{0,20}\d+\s*분/.test(said) &&
      /(?:줄여|맞춰|바꿔|조정해)(?:\s*(?:줘|주세요))?[.!。]?\s*$/.test(said)) {
    await box.run('change_today', { kind: 'compound', minutes: null, exercise: null, with: null, focus: null, workout: null });
  }
  // A direct remaining-target request may also need the same validated
  // preview if the model only read the session. Never apply without a tap.
  if (active && turn.ok && !leak && !notice && !direct && !pendingLive && !cards.length &&
      !writeHoldOf(said) && !painHoldOf(said) &&
      /(?:나머지|남은)\s*(?:세트|것만|거만|만).{0,20}\d+\s*(?:kg|초|회)/i.test(said) &&
      /(?:바꿔|조정해|맞춰)\s*(?:줘|주세요)[.!。]?\s*$/.test(said)) {
    await box.run('change_today', { kind: 'compound', minutes:null, exercise:null, with:null, focus:null, workout:null });
  }
  // A uniquely resolved follow-up still goes through the same permission,
  // target and preview checks if the model stopped after looking it up.
  if (reference?.text && individual && turn.ok && !leak && !notice && !direct &&
      !pendingTarget && !cards.length && !writeHoldOf(said) && !painHoldOf(said)) {
    await box.run('change_today', { kind: 'targets', minutes:null, exercise:null, with:null, focus:null, workout:null });
  }
  // Tie the final time claim to the validated card, not the model's estimate.
  if (!notice && turn.ok && !leak && pendingLive) {
    const result = await pendingLive;
    if (result.card && cards.some(c => c.tool === 'change_today' && c.title === result.card.title))
      notice = voiceAtStart.speech === 'casual' ? '카드를 누르면 남은 운동만 바뀌어. 기록한 세트는 그대로야.' : '카드를 누르면 남은 운동만 바뀌어요. 기록한 세트는 그대로예요.';
    else if (result.refuse && !cards.length) notice = result.refuse;
  }
  if (active && !notice && turn.ok && !leak && !cards.length) {
    const casual = voiceAtStart.speech === 'casual';
    if (painHoldOf(said)) notice = casual
      ? '통증이 있으면 운동을 멈추고 오늘 체크인에 남겨 줘. 운동은 바꾸지 않았어.'
      : '통증이 있으면 운동을 멈추고 오늘 체크인에 남겨 주세요. 운동은 바꾸지 않았어요.';
    else if (writeHoldOf(said) === 'noSave')
      notice = casual ? '요청대로 운동은 그대로 뒀어.' : '요청대로 운동은 그대로 뒀어요.';
  }
  if (!notice && turn.ok && !leak && pendingBundle) {
    const result = await pendingBundle;
    if (result.card && cards.some(c => c.tool === 'change_today' && c.title === result.card.title)) {
      notice = voiceAtStart.speech === 'casual' ? '아래 카드를 누르면 오늘 운동에 한 번에 적용돼.' : '아래 카드를 누르면 오늘 운동에 한 번에 적용돼요.';
    } else if (result.refuse && !cards.length) notice = result.refuse;
  }
  if (!notice && turn.ok && !leak && pendingTarget && locale === 'ko') {
    const result = await pendingTarget;
    if (result.card && cards.some(c => c.tool === 'change_today' && c.title === result.card.title)) {
      notice = voiceAtStart.speech === 'casual' ? '아래 카드를 누르면 오늘 이 운동의 목표만 바뀌어.' : '아래 카드를 누르면 오늘 이 운동의 목표만 바뀌어요.';
    } else if (result.refuse && !cards.length) notice = result.refuse;
  }
  if (!notice && turn.ok && !leak && duration && preview && locale === 'ko') {
    const built = await preview;
    notice = durationNoticeKo(built, cards, voiceAtStart.speech === 'casual');
  }
  if (direct === 'training_settings') {
    cards.length = 0;
    await tools.run('open_screen', { screen: 'settings' });
    if (cards[0]?.open?.kind === 'screen' && cards[0].open.screen === 'settings') {
      const casual = voiceAtStart.speech === 'casual';
      notice = locale === 'en' ? 'Tap below to open Training settings.'
        : locale === 'ja' ? (casual ? '下のボタンでトレーニング設定を開けるよ。' : '下のボタンでトレーニング設定を開けます。')
        : casual ? '아래 버튼을 누르면 트레이닝 설정이 열려.' : '아래 버튼을 누르면 트레이닝 설정이 열립니다.';
    }
  } else if (direct) {
    /* 한 화면만 요청했으면 다른 제안은 버린다. 화면 접근·앱 호환 여부는 기존 도구가 다시 확인한다. */
    const current = cards.length === 1 ? cards[0] : null;
    if (!current?.auto || current.open?.kind !== 'view' || current.open.view !== direct) {
      cards.length = 0;
      await tools.run('open_view', { view: direct, which: 'latest', date: null, type: null, pick: null, name: null });
    }
    if (cards.length === 1 && cards[0].auto && cards[0].open?.kind === 'view' && cards[0].open.view === direct)
      notice = viewNotice(direct, locale, voiceAtStart.speech);
  }
  /* 투구 기록을 되돌려 달랐는데 모델이 조회만 한 경우에도 같은 대상·버전 검사와 확인 절차를 거친다. */
  if (permits(plan, 'undo_change') && turn.ok && !leak && lastDone && !cards.length && !turnRefs.undoBlocked && o?.caps.has('receipt') &&
      /기록|투구\s*수/.test(said) && /돌려\s*(?:줘요?|주세요)[.!?~\s]*$/.test(said) && undoMatches(said, 'pitch')) {
    await tools.run('undo_change', {});
  }
  /* 공 수 안전장치 — 앱 범위 · 하루 한도를 넘게 권하거나 말하면 안 되는 날 권하면 정해진 문장으로(저장된 말투 · 이 마디의 언어로) */
  const rangeReply = turn.ok && !leak ? guardPitchReply(notice ?? said0, context.pitch, voiceAtStart.speech, locale) : null;
  // 공 수 초과 답을 앱 범위로 교체하더라도, 통증을 호소한 선수에게 다시 던지라고 하지 않는다.
  const painReply = turn.ok && !leak && !notice && guide && context.pitch !== 'no-consent'
    ? guide.pitch.pitchPainGuard(lines, said, said0, !!rangeReply, voiceAtStart.speech === 'casual') : null;
  const pitchReply = immediate ?? painReply ?? rangeReply;
  const unavailable = turn.ok && (mentionsUnavailableFeature(said0) ||
    cards.some((card) => !visibleCoachCard(card)));
  const safeReply = pitchReply ?? (unavailable ? unavailableFeatureReply(locale) : null);
  /* 실패한 답에는 카드를 붙이지 않는다(되돌기 중간에 모인 것 — 글 없이 단추만 남지 않게) */
  const kept = turn.ok && !safeReply && !leak ? cards : [];
  /* 카드 말은 실제로 남은 카드와 맞아야 한다(감사 2) — 고쳐 쓰게 해도 틀리면 그 상태에 맞는 정해진 글(이 마디의 말투 · 언어) */
  const claimOff = turn.ok && !safeReply && !leak && (cardClaimVerdict(said0, kept, locale, { saved: pastSaveOk }) !== 'ok' ||
    /* 고치기 카드의 앞 값 · 뒤 값과 다른 공 수를 말했다 */
    (!turnRefs.compare && !!turnRefs.edits && !editClaimOk(said0, turnRefs.edits)));
  const verified = turn.ok && !safeReply && !leak ? (notice ?? actionReply(kept, turnRefs, locale, voiceAtStart.speech, said0)) : null;
  // 경기 장면을 묻는 조회에서 모델의 잘못된 카드 안내를 거르면, 하지 않은 변경 요청까지 만들어 내지 않는다.
  const readScene = claimOff && !kept.length && guide && !asksChange(said) && !hasHealthWords(said) &&
    guide.pitch.isSceneRead(said) ? guide.pitch.pitchGrounding(lines, said) : null;
  const claimReply = readScene && guide ? guide.pitch.sceneFallback(readScene, voiceAtStart.speech === 'casual')
    : claimFallback(kept.length > 0, voiceAtStart.speech, locale);
  const finalText = verified ?? (leak ? leakRefusal(locale, voiceAtStart.speech) : claimOff ? claimReply : (safeReply ?? said0));
  const interview = first && 'observation' in first ? first.observation : undefined;
  const cueTopic = interview?.goal ?? advisedFocus?.primary;
  const guided = locale === 'ko' && turn.ok && !answer && !safeReply && !leak && !claimOff && !notice && !cards.length && !active && !asksChange(said)
    ? (first?.end ?? (cueTopic ? observationReply(finalText, cueTopic, casualSafety, interview) : finishLessonKo(said, finalText, casualSafety))) : finalText;
  const reply = first?.summary && turn.ok && !safeReply && !leak && !claimOff && !notice && !cards.length &&
    !/진료|의료진|던지지 마|통증이 있으면 즉시|투구를 중단|호흡곤란|응급|즉시 멈/.test(guided)
    ? guided + '\n\n' + first.summary : guided;
  /* 이 답이 새로 다룬 기록 · 근거 — 안전장치가 답을 바꿨으면 근거를 붙이지 않는다 */
  // Opt-in evaluation only. No utterances, record values, identifiers or model reasoning.
  if (plan && process.env.COACH_DECISION_TRACE === '1') {
    const basis = decisionSource === 'verified' && local && 'basis' in local ? local.basis : undefined;
    console.info('[coach-decision]', JSON.stringify({
      mode: plan.mode, source: decisionSource, route: plan.route, access: plan.access,
      effort: decision ? null : plan.effort, proposed: plan.proposed,
      training: basis?.kind, planStatus: basis?.plan, loadStatus: basis?.load,
      weightSource: basis?.weight?.source, hasRationale: basis?.weight?.hasRationale,
      failure: !turn.ok ? turn.why : leak ? 'leak' : claimOff ? 'claim' : undefined,
      evidence: collected?.performance.status ?? 'not_requested',
      preparationMs: preparedAt - sendStart, contextMs: modelAt - preparedAt,
      responseMs: Date.now() - modelAt, cards: kept.length, ok: turn.ok,
    }));
  }
  const cited = turn.ok && !leak && !safeReply ? turnRefs.evidence : [];
  const newFocus: TurnRef | null = turn.ok && turnRefs.focus && turnRefs.focus.id !== focusAtStart ? turnRefs.focus : null;
  /* 고르라고 보여 준 목록 — 다음 말의 '두 번째'가 이 목록에서만 세어진다 */
  const choices = turn.ok && !leak && !safeReply ? (turnRefs.choices ?? []) : [];
  /* 확인 표를 묶는다(COACH-V2-5000-R2 P0) — 이 보내기를 시작한 동의 · 지금 로그인 세대에 */
  const bound = bindCards(kept, { grant: seat.grantId, auth: (await generationOf(prisma, user.id)).auth });
  const saved = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    await settle(tx);
    /* 앞의 고치기 · 되돌리기 제안 무효(COACH-V2-1216 4단계) — 새 제안이 나왔거나 사용자가 무르는 말을 했으면. 답을 못 쓴 마디(장애)여도 무르는 말은 듣는다 */
    const threadNow = o ? o.threadId : histThread;
    if (threadNow && !answer && (reviseCueOf(said) || kept.some((c) => BOUND_TOOLS.has(c.tool)))) await endBoundCards(tx, user.id, threadNow, 'superseded');
    if (outage) return 'outage' as const;
    if (turn.ok === false && turn.why === 'consent') return null;
    if (!(await stillAllowed(tx))) return null;
    /* 시작한 뒤 지웠으면 저장하지 않는다(R2) · 같은 번호가 그새 저장됐으면(두 번 누름이 동시에) 그것을 돌려준다 — 유일 열쇠에 부딪히지 않게 */
    return saveTurnChecked(tx, user.id, {
      start: startMark,
      requestId: o?.requestId ?? null,
      threadId: o ? o.threadId : null,
      newThread: o ? o.newThread : true,
      said,
      reply,
      act: decision ? { localDecision: true, ...(local?.focus ? { trainingFocus: local.focus } : {}) } : kept.length || cited.length || newFocus || choices.length ? cardsJson(bound, { focus: newFocus, evidence: cited, choices }) : undefined,
      source: o && typeof src === 'object' && src != null ? (src as ThreadSource) : null,
      now: new Date(),
      /* 이 답을 쓴 코치 · 언어 · 말투 — 나중에 코치를 바꿔도 이 답은 그 코치의 말로 남는다(감사 9) */
      voice: { author: voiceAtStart.coach, locale, register: voiceAtStart.speech },
    });
  });
  if (saved === 'outage') return { ok: true, blocked: copyOf('aiOutage', locale), why: 'outage', ...(await limited()) };
  if (!saved) return { ok: true, blocked: copyOf('consentMoved', locale), why: 'consent' };
  if (saved.kind === 'cleared') return { ok: true, blocked: copyOf('cleared', locale), why: 'cleared', cleared: true };
  if (saved.kind === 'replay') return replayResult(user, saved.replay, startMark, o?.requestId ?? null, locale, o ? { threadId: o.threadId, said } : null);
  if (saved.kind !== 'saved') return { ok: true, blocked: copyOf('gone', locale), why: 'gone', gone: true, mainId: (await findMain(prisma, user.id)) ?? mainNow };
  const [shown] = await markLogged(user.id, [{ act: null, cards: bound.map((c) => shownCard(c, confirmTokenOf(user.id, saved.coachId, c))) }]);
  revalidatePath('/coach');
  /* 꾸민 뒤 마지막 울타리 — 저장한 뒤 그새 지우기 · AI 끄기(+ 다시 동의)가 있었으면 지운 답을 돌려주지 않는다 */
  if (!(await stillSameView(user.id, startMark, seat.grantId))) return { ok: true, blocked: copyOf('cleared', locale), why: 'cleared', cleared: true };
  /* 이 답을 쓴 코치(저장한 값과 같은 스냅숏, 감사 9) — 옛 앱은 모르는 칸이라 무시한다 */
  /* 이 답으로 마지막 마디를 썼으면 하루 상한의 까닭 · 다시 쓸 수 있는 때를 같이(UX-135 2 · 검토 02 — 앱이 바로 막힘 글을 그린다) */
  const leftAfter = Math.max(0, seat.left - 1);
  const limitAfter: AiGate = leftAfter > 0 ? { ok: true, left: leftAfter } : { ok: false, why: 'daily' };
  return {
    ok: true,
    reply,
    adjusts: [],
    goal: null,
    act: null,
    cards: shown.cards,
    ...(cited.length ? { evidence: cited.map((e) => ({ id: e.id, label: e.label })) } : {}),
    messageId: saved.coachId,
    left: leftAfter,
    resetAt: resetAtOf(limitAfter),
    blockWhy: limitAfter.ok ? null : limitAfter.why,
    threadId: saved.threadId,
    author: voiceAtStart.coach as CoachId | null,
    /* 저장된 두 마디의 만든 때(COACH-DM-1212) — 앱이 붙이는 내 말 · 답의 날짜 줄 */
    at: saved.at.toISOString(),
    saidAt: saved.saidAt.toISOString(),
  };
}

/** 이미 저장된 답을 보내기 결과 모양으로 — 남은 마디 수는 지금 값 그대로(이 마디는 이미 세어졌다) */
async function replayResult(
  user: User,
  saved: Replay,
  start: ClearMark,
  requestId: string | null,
  locale: CoachLocale,
  expect: { threadId: string; said: string } | null
) {
  /* 같은 번호라도 다른 대화 · 고친 글이면 옛 답을 주지 않는다(감사 4) — 앱은 같은 글만 같은 번호로 다시 보낸다 */
  if (expect && (saved.threadId !== expect.threadId || saved.said !== expect.said)) return { error: copyOf('sendAgain', locale) };
  /* 답 꾸미기(남은 마디 수 · 기록 표시)는 울타리 앞에서 — 울타리를 지난 뒤에는 더 읽지 않고 바로 돌려준다 */
  const { gate } = await gateFor(user);
  const hidden = unavailableTurn({ text: saved.text, act: saved.act });
  const [shown] = await markLogged(user.id, [{ act: null, cards: hidden ? [] : (readCards(saved.act) ?? []).map((c) => shownCard(c, confirmTokenOf(user.id, saved.coachId, c))) }]);
  /*
   * 다시 주기 울타리(2026-12-11 감사 4 · GPT 검수) — 사용자 잠금 안에서 마지막으로 본다: 보내기를 시작한 뒤 지우기 · AI 끄기(다시 동의해도
   * 세대가 바뀐다)가 있었거나, 그 답이 없어졌거나, 지금 AI 동의가 없으면 옛 답을 주지 않는다
   */
  const fenced = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    if (clearedSince(start, await clearMarkOf(tx, user.id, start.threadId))) return false;
    if (!(await coachGrantFor(user.id, tx))) return false;
    if (!requestId) return true;
    return (await findReplay(tx, user.id, requestId, new Date()))?.coachId === saved.coachId;
  });
  if (!fenced) return { ok: true as const, blocked: copyOf('cleared', locale), cleared: true as const };
  return {
    ok: true as const,
    reply: hidden ? unavailableFeatureReply(locale) : saved.text,
    adjusts: [] as CoachAdjust[],
    goal: null,
    act: null,
    cards: shown.cards,
    ...(!hidden && evidenceOf(saved.act).length ? { evidence: evidenceOf(saved.act) } : {}),
    messageId: saved.coachId,
    left: gate.ok ? gate.left : 0,
    resetAt: resetAtOf(gate),
    blockWhy: gate.ok ? null : gate.why,
    threadId: saved.threadId,
    /* 저장된 그 답의 코치(감사 9) — 옛 답이면 null */
    author: isCoachId(saved.author) ? saved.author : null,
    /* 저장된 그 마디들의 만든 때(COACH-DM-1212) — 다시 받아도 처음 저장한 시각 그대로 */
    at: saved.at.toISOString(),
    saidAt: saved.saidAt ? saved.saidAt.toISOString() : null,
  };
}

/* ─────────────── 정한 목표 이어 묻기(자비스 2단계, lib/coach/goal.ts · 설계 9절) ─────────────── */

/** 순수 상태 → DB 칸(답한 때 · 정한 때는 지금 시각) */
const goalData = (g: CoachGoalState) => ({
  what: g.what,
  trigger: g.trigger,
  checkOn: dbDate(g.checkOn),
  watchFrom: dbDate(g.watchFrom),
  status: g.status,
  feel: g.feel,
  result: g.result,
  laterOn: g.laterOn ? dbDate(g.laterOn) : null,
});

/** 코치 탭의 이어 묻기 카드 — 정한 목표가 없으면 card null. AI 를 부르지 않는다(값 0) */
/** goal — 카드가 보인 그 목표의 판(C15 후속). 답할 때 그대로 돌려보내면 그 판일 때만 바뀐다(옛 앱은 안 보내도 된다) */
export async function loadCoachGoal(): Promise<{ ok: true; card: GoalCard | null; goal?: string | null } | { ok: false; error: string }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', locale) };
  const row = await prisma.coachGoal.findUnique({ where: { userId: user.id } });
  const goal = goalStateOf(row);
  if (!row || !goal || goal.status !== 'open') return { ok: true, card: null, goal: null };
  const today = toDateKey(appNow());
  /* 카드 글은 앱 문구 — 이 요청 언어로(정한 목표 글은 그대로) */
  const card = goalCardOf(goal, await goalLogsOf(user.id, goal, today), today, locale);
  return { ok: true, card, goal: card ? goalVersionOf(row) : null };
}

/**
 * 목표 제안 실행 — 옛 목표 카드(applyCoachGoal)와 코치 카드(applyCoachCard)가 같이 쓴다. 제안은 서버에 둔 마디에서 읽은 것만 온다.
 * 지금 목표를 정한 뒤로 지난 제안(옛 '그만두기' · 옛 목표)은 새 목표를 덮지 않는다(둘 다 실제 시각). 날이 지났으면 다시 거른다.
 */
async function applyGoalOffer(db: Prisma.TransactionClient, userId: string, offer: GoalOffer, offeredAt: Date, locale: CoachLocale): Promise<{ ok: true } | { error: string; code?: 'stale' }> {
  const current = await db.coachGoal.findUnique({ where: { userId }, select: { setAt: true } });
  if (current && offeredAt < current.setAt) return { error: copyOf('staleOffer', locale), code: 'stale' };
  const today = toDateKey(appNow());
  const p = sanitizeGoal(offer, today);
  if (!p) return { error: copyOf('checkDayPassed', locale) };
  if (p.kind === 'drop') {
    /*
     * 지우기 카드가 보여 준 그 목표만(R2 C15) — 제안 때 읽은 정한 때 · 목표 글이 지금과 같을 때만 조건부로 지운다. 그새 다른 목표면 지우지 않고
     * 카드도 '함'으로 두지 않는다. 옛 카드(묶음 없음)는 위의 시각 규칙 그대로
     */
    const bound = offer.kind === 'drop' && typeof offer.setAt === 'string' && Number.isFinite(Date.parse(offer.setAt)) ? offer : null;
    const done = await db.coachGoal.updateMany({
      /* 카드에 보인 확인할 날까지(C15 후속) — 그 뒤 날이 옮겨졌으면 지우지 않는다. 날이 없는 카드는 정한 때 · 목표 글만 */
      where: bound
        ? { userId, status: 'open', setAt: new Date(bound.setAt!), what: bound.what ?? '', ...(typeof bound.checkOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bound.checkOn) ? { checkOn: dbDate(bound.checkOn) } : {}) }
        : { userId, status: 'open' },
      data: { status: 'dropped', answeredAt: new Date() },
    });
    if (bound && done.count === 0) return { error: copyOf('staleOffer', locale), code: 'stale' };
  } else {
    const data = { ...goalData(goalFromProposal(p, today)), setAt: new Date(), answeredAt: null };
    await db.coachGoal.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  }
  return { ok: true };
}

/** 옛 대화 마디의 목표 카드 [정하기] · [지우기] — 제안은 서버에 둔 마디에서 읽는다(앱이 보낸 값을 믿지 않는다) */
export async function applyCoachGoal(messageId: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { error: copyOf('notStarted', locale) };
  if (typeof messageId !== 'string') return { error: copyOf('tapAgain', locale) };
  const pre = await prisma.coachMessage.findFirst({ where: { id: messageId, userId: user.id, role: 'coach' }, select: { goal: true } });
  if (!pre?.goal || typeof pre.goal !== 'object') return { error: copyOf('offerMissing', locale) };
  /* 목표는 AI 코치 자료 — 마디 다시 읽기 · 동의 확인 · 목표 쓰기 · 적용 표시를 AI 끄기와 같은 잠금 안에서 한 번에(2026-12-11 감사 11).
     끄기가 먼저면 마디가 없어 막히고, 이것이 먼저면 끄기가 뒤에 목표를 지운다 — 끈 뒤에 목표가 되살아나지 않는다 */
  const r = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    const m = await tx.coachMessage.findFirst({ where: { id: messageId, userId: user.id, role: 'coach' }, select: { goal: true, createdAt: true, text: true, act: true } });
    const offer = m?.goal && typeof m.goal === 'object' ? (m.goal as GoalOffer) : null;
    if (!m || !offer || unavailableTurn(m)) return { error: copyOf('offerMissing', locale) };
    if (!(await coachGrantFor(user.id, tx))) return { error: aiBlockText('consent', locale) };
    if (offer.applied) return { ok: true as const };
    const done = await applyGoalOffer(tx, user.id, offer, m.createdAt, locale);
    if ('error' in done) return done;
    await tx.coachMessage.update({ where: { id: messageId }, data: { goal: { ...offer, applied: true } } });
    return done;
  });
  if ('error' in r) return r;
  revalidatePath('/coach');
  return { ok: true };
}


/**
 * 코치 카드 실행(개인 비서 1단계) — 카드는 서버에 둔 마디에서 읽고(앱이 보낸 값을 믿지 않는다) 그 도구의 확인을 다시 탄 뒤 실행한다.
 * 화면을 여는 카드(open)는 앱이 연다 — 여기 오지 않는다. 실행하면 카드를 '함'으로.
 */
/**
 * 카드 실행 실패의 종류(COACH-UX-135 3) — 앱이 '지금은 적용할 수 없음'(stale · unavailable · consent: 단추 없이 까닭만)과
 * 다시 눌러 볼 수 있는 실패(retry · cannot)를 가른다. 옛 앱은 모르는 칸.
 */
export type CardFailCode = 'stale' | 'unavailable' | 'consent' | 'cannot' | 'retry';
/** 무효가 된 카드의 까닭 글 */
const END_COPY: Record<CardEnd, 'cardReplaced' | 'cardCancelled' | 'cardExpired'> = { superseded: 'cardReplaced', cancelled: 'cardCancelled', expired: 'cardExpired' };
const endOf = (c: CoachCard): CardEnd | null => c.end ?? (!c.done && c.expiresAt && Date.parse(c.expiresAt) <= Date.now() ? 'expired' : null);
/*
 * confirm(COACH-V2-5000-R2 P0) — 앱이 받은 확인 표와 화면에 그린 앞뒤 값(lib/coach/confirm.ts). 고치기 · 되돌리기는 이것 없이는 실행하지 않는다:
 * 앞뒤 값을 그리지 못하는 옛 앱이 무엇이 바뀌는지 안 보인 채 저장하던 것을 막는다(읽기 · 대화는 그대로 된다).
 */
export async function applyCoachCard(messageId: unknown, cardId: unknown, confirm?: unknown): Promise<{ ok: true; receipt?: ShownReceipt } | { error: string; code?: CardFailCode }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { error: copyOf('notStarted', locale), code: 'unavailable' };
  if (typeof messageId !== 'string' || typeof cardId !== 'string') return { error: copyOf('tapAgain', locale), code: 'retry' };
  const pre = await prisma.coachMessage.findFirst({ where: { id: messageId, userId: user.id, role: 'coach' }, select: { text: true, act: true, createdAt: true } });
  const preCard = readCards(pre?.act)?.find((c) => c.id === cardId);
  if (pre && !preCard && readCards(pre.act)?.some(c => c.id.startsWith('wo-')))
    return { error: copyOf('cardReplaced', locale), code: 'stale' };
  if (!pre || !preCard || unavailableTurn(pre)) return { error: copyOf('cardMissing', locale), code: 'unavailable' };
  if (preCard.done) return { ok: true, ...(preCard.receipt ? { receipt: shownReceipt(preCard.receipt) } : {}) };
  const preEnd = endOf(preCard);
  if (preEnd) return { error: copyOf(END_COPY[preEnd], locale), code: 'stale' };
  if (preCard.open) return { error: copyOf('openCardInApp', locale), code: 'retry' };
  const unconfirmed = (card: CoachCard): { error: string; code: CardFailCode } | null => {
    if (!confirmsLive(card.args, confirm)) return { error: '운동 화면과 기록을 확인하고 다시 요청해 주세요.', code: 'stale' };
    const c = checkConfirm(user.id, messageId, card, confirm);
    return c === 'ok' ? null : { error: copyOf(c === 'update' ? 'confirmUpdate' : 'confirmMismatch', locale), code: c === 'update' ? 'unavailable' : 'stale' };
  };
  const preNo = unconfirmed(preCard);
  if (preNo) return preNo;
  if (!cardDayOk(preCard.tool, toDateKey(pre.createdAt), toDateKey(appNow()))) return { error: copyOf('pastCard', locale), code: 'stale' };
  /*
   * 실행 울타리(2026-12-11 감사 11 · GPT PostgreSQL 검수) — 공유 Prisma 를 바꾸지 않고 카드마다 나눈다(lib/coach/card-ops.ts):
   * ① prepare — 울타리 밖에서 읽기 · 계산만 ② 사용자 잠금 트랜잭션 하나: 마디 · AI 동의 · 카드 · 오늘 카드의 날을 다시 보고, 그 tx 로만 쓰고(write),
   * 날을 한 번 더 보고, 끝 표시 — 쓰기 · 끝 표시가 함께 커밋되거나 함께 되돌려진다(다시 눌러도 두 번 생기지 않는다).
   * AI 끄기 · 지우기(같은 잠금)는 쓰기 전 또는 커밋 뒤에만 온다. 쓰기가 다른 연결을 빌리지 않아 연결 8개가 모두 울타리에 있어도 막히지 않는다.
   * ③ after — 커밋된 뒤에만(화면 다시 그리기 · 알림 다시 정하기 · 캐시). 목표 카드는 같은 트랜잭션에서 목표를 쓴다.
   */
  const preArgs = (preCard.args ?? {}) as Record<string, unknown>;
  const speech = BOUND_TOOLS.has(preCard.tool) ? effectiveStyle(await loadStyle(prisma, user.id)).speech : 'polite';
  const op = preCard.tool === 'goal' ? null : await prepareCardOp(user, preCard.tool, preArgs, locale, speech);
  if (op && 'error' in op) return { error: op.error, code: 'code' in op && op.code ? op.code : 'cannot' };
  class Rollback extends Error {
    out: { error: string; code?: CardFailCode };
    constructor(out: { error: string; code?: CardFailCode }) {
      super('rollback');
      this.out = out;
    }
  }
  const r = await prisma
    .$transaction(
      async (tx): Promise<{ ok: true; ran: boolean; receipt?: CardReceipt } | { error: string; code?: CardFailCode }> => {
        await lockCoachChat(tx, user.id);
        const m = await tx.coachMessage.findFirst({ where: { id: messageId, userId: user.id, role: 'coach' }, select: { text: true, act: true, createdAt: true } });
        const cards = readCards(m?.act);
        const card = cards?.find((c) => c.id === cardId);
        if (!card && cards?.some(c => c.id.startsWith('wo-')))
          return { error: copyOf('cardReplaced', locale), code: 'stale' };
        if (!m || !cards || !card || unavailableTurn(m)) return { error: copyOf('cardMissing', locale), code: 'unavailable' };
        if (!(await coachGrantFor(user.id, tx))) return { error: aiBlockText('consent', locale), code: 'consent' };
        if (card.done) return { ok: true, ran: false, ...(card.receipt ? { receipt: card.receipt } : {}) };
        const ended = endOf(card);
        if (ended) return { error: copyOf(END_COPY[ended], locale), code: 'stale' };
        /* 확인 표 · 보인 값 · 동의와 로그인 세대 — 쓰기 바로 앞에서 잠근 카드로 다시 본다 */
        const no = unconfirmed(card);
        if (no) return no;
        if (!sameGeneration(card, await generationOf(tx, user.id))) return { error: copyOf('confirmMismatch', locale), code: 'stale' };
        /* 미리 준비한 카드와 같은 카드인가(도구 · 인자) — 아니면 실행하지 않는다 */
        if (card.tool !== preCard.tool || JSON.stringify(card.args ?? {}) !== JSON.stringify(preArgs)) return { error: copyOf('cardBusy', locale), code: 'retry' };
        const dayOk = () => cardDayOk(card.tool, toDateKey(m.createdAt), toDateKey(appNow()));
        if (!dayOk()) return { error: copyOf('pastCard', locale), code: 'stale' };
        const out =
          card.tool === 'goal'
            ? preArgs.offer && typeof preArgs.offer === 'object'
              ? await withReceipt(tx, user.id, 'goal', preArgs, locale, () => applyGoalOffer(tx, user.id, preArgs.offer as GoalOffer, m.createdAt, locale))
              : { error: copyOf('cardCannotRun', locale) }
            : await (op as CardWrite).write(tx);
        /* 실패면 그 쓰기까지 되돌린다 · 쓰는 동안 날이 바뀌었으면(자정) 되돌린다 — 오늘 카드는 그날에만 */
        if ('error' in out) throw new Rollback({ error: out.error, code: 'code' in out && (out.code === 'stale' || out.code === 'consent') ? out.code : 'cannot' });
        if (!dayOk()) throw new Rollback({ error: copyOf('pastCard', locale), code: 'stale' });
        /* 영수증 — 쓰기와 같은 트랜잭션. 번호는 이 카드 하나에 하나(다시 눌러도 같은 영수증) */
        const made = out as Extract<CardResult, { ok: true }>;
        const receipt: CardReceipt | undefined = made.receipt ? { op: randomUUID(), at: new Date().toISOString(), ...made.receipt } : undefined;
        const undid = made.undid;
        const mark = (list: CoachCard[]) => list.map((c) => (undid && c.id === undid.cardId && c.receipt ? { ...c, receipt: { ...c.receipt, undone: true as const } } : c));
        const doneCards = cards.map((c) => (c.id === cardId ? { ...c, done: true, claim: undefined, ...(receipt ? { receipt } : {}) } : c));
        const keep = keptOf(m.act);
        await tx.coachMessage.update({ where: { id: messageId }, data: { act: cardsJson(undid?.messageId === messageId ? mark(doneCards) : doneCards, keep) } });
        if (undid && undid.messageId !== messageId) {
          const first = await tx.coachMessage.findFirst({ where: { id: undid.messageId, userId: user.id, role: 'coach' }, select: { act: true } });
          const list = readCards(first?.act);
          if (list) await tx.coachMessage.update({ where: { id: undid.messageId }, data: { act: cardsJson(mark(list), keptOf(first?.act)) } });
        }
        return { ok: true, ran: true, ...(receipt ? { receipt } : {}) };
      },
      { maxWait: 10_000, timeout: 30_000 }
    )
    .catch((e: unknown) => {
      if (e instanceof Rollback) return e.out;
      throw e;
    });
  /* 커밋된 뒤에만 트랜잭션 밖 일 — 실패해도 카드는 이미 실행됐다(기록만) */
  if ('ok' in r && r.ran && op) await op.after().catch((e: unknown) => console.error('[coach-card] after failed', e instanceof Error ? e.name : 'unknown'));
  if ('error' in r) return r;
  revalidatePath('/coach');
  return { ok: true, ...(r.receipt ? { receipt: shownReceipt(r.receipt) } : {}) };
}

/**
 * 카드의 지금 상태(COACH-V2-1216 4단계) — 적용 답을 못 받았을 때 앱이 다시 누르기 전에 먼저 묻는다(읽기만). 남의 카드 · 지운 대화는 missing.
 */
export async function coachCardStatus(messageId: unknown, cardId: unknown): Promise<{ state: 'pending' | 'applied' | CardEnd | 'missing'; receipt?: ShownReceipt }> {
  const user = await requireUser();
  if (typeof messageId !== 'string' || typeof cardId !== 'string' || !(await activeCoach(user))) return { state: 'missing' };
  const m = await prisma.coachMessage.findFirst({ where: { id: messageId, userId: user.id, role: 'coach' }, select: { act: true } });
  const c = readCards(m?.act)?.find((x) => x.id === cardId);
  if (!c) return { state: 'missing' };
  if (c.done) return { state: 'applied', ...(c.receipt ? { receipt: shownReceipt(c.receipt) } : {}) };
  return { state: endOf(c) ?? 'pending' };
}

/** 제안 취소 — 서버에도 남겨 다른 기기 · 다시 연 대화에서도 누를 수 없다. 이미 적용된 카드는 취소되지 않는다 */
export async function cancelCoachCard(messageId: unknown, cardId: unknown): Promise<{ ok: true } | { error: string; /** 앱이 저장됨 · 없어짐을 가른다(선택 칸) */ code?: 'applied' | 'missing' }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (typeof messageId !== 'string' || typeof cardId !== 'string') return { error: copyOf('tapAgain', locale) };
  return prisma.$transaction(async (tx): Promise<{ ok: true } | { error: string; code?: 'applied' | 'missing' }> => {
    await lockCoachChat(tx, user.id);
    const m = await tx.coachMessage.findFirst({ where: { id: messageId, userId: user.id, role: 'coach' }, select: { act: true } });
    const cards = readCards(m?.act);
    const card = cards?.find((c) => c.id === cardId);
    if (!cards || !card) return { error: copyOf('cardMissing', locale), code: 'missing' };
    if (card.done) return { error: copyOf('cardApplied', locale), code: 'applied' };
    /* 이미 끝난 카드는 끝난 까닭을 그대로 둔다(새 제안으로 바뀜 · 시간 지남) */
    if (endOf(card)) return { ok: true as const };
    await tx.coachMessage.update({ where: { id: messageId }, data: { act: cardsJson(cards.map((c) => (c.id === cardId ? { ...c, end: 'cancelled' as const } : c)), keptOf(m?.act)) } });
    return { ok: true as const };
  });
}

/** 근거 열기 — 누를 때마다 지금도 그 사람의 기록인지 다시 본다. 없으면 왜 없는지 가르지 않는다 */
export async function openCoachEvidence(messageId: unknown, evidenceId: unknown): Promise<{ ok: true; date: string; id: string } | { error: string }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  const gone = { error: copyOf('recordMissing', locale) };
  if (typeof messageId !== 'string' || typeof evidenceId !== 'string') return gone;
  const m = await prisma.coachMessage.findFirst({ where: { id: messageId, userId: user.id, role: 'coach' }, select: { act: true } });
  const e = readEvidence(m?.act).find((x) => x.id === evidenceId);
  if (!e) return gone;
  const [row] = await loadPitchRows(prisma, user.id, { id: e.ref.id });
  return row ? { ok: true, date: row.date, id: row.id } : gone;
}

/** 이어 묻기 카드의 답 — 느낌(+한 줄) · 못 했어요(다음 기회 · 그만두기) · 나중에 */
/**
 * 이어 묻기 카드의 답(C15 후속) — answer.goal 은 카드가 보인 그 목표의 판(loadCoachGoal). 그새 목표가 바뀌었으면(새 목표 · 날 옮김 · 지움) 바꾸지 않고
 * goalChanged(code stale)로 다시 불러오게 한다. 판을 안 보내는 옛 앱은 지우기(그만두기)만 막고, 다른 답은 읽은 그 판일 때만 조건부로 쓴다.
 */
export async function answerCoachGoal(answer: unknown): Promise<{ ok: true } | { error: string; code?: 'stale' }> {
  const user = await requireUser();
  const locale = await localeFor(user.id);
  if (!(await activeCoach(user))) return { error: copyOf('notStarted', locale) };
  const a = readGoalAnswer(answer);
  if (!a) return { error: copyOf('chooseAgain', locale) };
  const shown = answer && typeof answer === 'object' && typeof (answer as { goal?: unknown }).goal === 'string' ? (answer as { goal: string }).goal : null;
  const row = await prisma.coachGoal.findUnique({ where: { userId: user.id } });
  const goal = goalStateOf(row);
  if (!row || !goal) return { error: copyOf('noGoal', locale) };
  const changed = { error: copyOf('goalChanged', locale), code: 'stale' as const };
  if (shown !== null ? goalVersionOf(row) !== shown : a.kind === 'not-done' && a.next === 'drop') return changed;
  const r = applyGoalAnswer(goal, a, toDateKey(appNow()), locale);
  if ('error' in r) return r;
  const answered = r.next.status !== 'open';
  /* 읽은 그 판일 때만 — 그 사이 새 목표가 정해졌거나 대화 카드가 지웠으면 0 줄(덮지도 다시 열지도 않는다) */
  const done = await prisma.coachGoal.updateMany({ where: goalCasOf(row), data: { ...goalData(r.next), ...(answered ? { answeredAt: new Date() } : {}) } });
  if (done.count === 0) return changed;
  revalidatePath('/coach');
  return { ok: true };
}
