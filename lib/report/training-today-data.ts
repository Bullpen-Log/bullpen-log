import 'server-only';
import { savedOf, type CoachLimit } from '@/lib/coach/answers';
import { trainingLimits } from '@/lib/coach/training-limits';
import { coachPaid } from '@/lib/coach-access';
import { ageOn, CONSENT_MIN_AGE } from '@/lib/analysis-consent';
import { healthConsentFor } from '@/lib/analysis-consent-store';
import { missingEquipment, requirementLabel } from '@/lib/equipment-requirements';
import { forSummary, forTonnage, gateRows, planContextOf } from '@/lib/workout/load/plan-gate';
import { readSetLoads } from '@/lib/workout/load/server';
import { prisma } from '@/lib/prisma';
import type { getCurrentUser } from '@/lib/dal';
import { favoriteExerciseIds } from '@/lib/favorites';
import { createPlaybackUrls } from '@/lib/storage';
import { referenceThumbUrl } from '@/lib/reference-video';
import { formatPrescription } from '@/lib/exercise-meta';
import { planPrescription } from '@/lib/report/volume';
import { planReasonLines } from '@/lib/report/daily-plan';
import { pickReasonLineOf } from '@/lib/report/score';
import { loadTodayCore } from '@/lib/report/today-data';
import { toDateKey } from '@/lib/pitch-stats';
import { TRAINING_SCREEN_TEXT, trainingScreenOf, type TrainingScreen } from '@/lib/report/training-screen';
import { remakeFieldsOf, stateNoticeOf, type StateNotice } from '@/lib/report/state-notice';
import { programDayText } from '@/lib/engine/arbiter';
import { activeProgress } from '@/lib/report/training-home-data';
import { isOptionalProgramExercise } from '@/lib/program/program';
import { groupInOrder } from '@/lib/workout/today-display';
import { targetView } from '@/lib/workout/target-override';
import { readFrozenPlan, sessionListOf } from '@/lib/workout/session-plan';
import { summarizeSets, totalVolumeKg, volumeOf, type ExerciseSummary } from '@/lib/workout/summarize';
import { recentAmounts, type PastAmount } from '@/lib/report/exercise-recent';
import { MIN_CANDIDATES } from '@/lib/report/prescription';
import {
  DEFAULT_WORKOUT_MINUTES,
  SLOT_LABELS,
  SLOT_ORDER,
  cutLabelOf,
  type SlotKey,
} from '@/lib/report/theme';
import { orderSession } from '@/lib/report/exercise-order';
import { availableParts } from '@/lib/report/today-pick';
import { exercisesByIds } from '@/lib/library-cache';
import { cautionLabel } from '@/lib/report/auto-setup';
import { GOAL_FOCUSES, TRAINING_LEVELS } from '@/lib/report/personalize';
import { DAILY_EQUIPMENT, dailyEquipmentOf, equipmentForToday, normalizeDailyEquipment, SELECTABLE_EQUIPMENT } from '@/lib/report/equipment';
import { ageFromBirthDate } from '@/lib/profile';
import { outingLineOf, type OutingLineText } from '@/lib/outing-line';
import {
  PROGRAMS,
  PROGRAMS_ENABLED,
  isScheduledOnly,
  profileBlock,
  programChoiceList,
  programOutline,
  type ProgramBlock,
  type ProgramChoice,
} from '@/lib/program/program';
import {
  activeProgram,
  buildProgramDay,
  hasFinishedBasics,
  programCardProps,
  programResult,
  programTodayOf,
  recentlyDoneProgram,
  type ProgramCardProps,
  type ProgramResult,
} from '@/lib/program/load';
import { loadTrainingStrip, type TrainingStripDay } from '@/lib/training-week';

/** 정해 둔 운동만 하는 프로그램(파운데이션 · 빌드업)이 미리보기에 보여 주는 운동 이름 — 정의에서 한 번 셈한다 */
const SCHEDULED_TITLES = new Set(
  PROGRAMS.flatMap((def) =>
    def.perWeek
      .filter((pw) => isScheduledOnly(def, pw))
      .flatMap((pw) => (programOutline(def, pw)?.weekRows ?? []).flatMap((w) => w.days.flatMap((d) => d.items.map((it) => it.title ?? ''))))
  )
);

/**
 * 트레이닝 '운동' 앱 화면(오늘 운동)의 재료 — 아이폰 앱(app/actions/app-training.ts → native/src/app/training-today.tsx)이 읽는다.
 *
 * 웹 화면(app/(app)/training/training-page.tsx 의 기본 칸 — ?view 없음)이 그리는 것과 같은 함수 · 같은 차례로 읽는다: 오늘 셈(loadTodayCore) ·
 * 근력 프로그램 날(buildProgramDay) · 화면 판정(trainingScreenOf) · 상태 바뀜 띠(stateNoticeOf) · 운동 줄(orderSession · planPrescription ·
 * pickReasonLineOf) · 완료 카드(summarizeSets). 웹 쪽을 고치면 여기도 같이 본다(웹 페이지는 서버 부품이라 데이터와 그리기가 한 파일이다).
 * 운동 추가 창의 400개 목록은 창을 열 때 따로 읽는다(loadTodayPicker). 3D 부위는 읽지 않는다.
 *
 * 'use server' 파일에 두지 않는다 — user 를 받는 함수가 거기 있으면 누구나 부를 수 있는 입구가 된다.
 */

type TodayUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** 운동 줄 하나 — 웹 TodayExercise(exercise-list.tsx)에서 앱이 그리는 칸만 */
export type TodayRow = {
  progress?: { target: number; setNos: number[]; optional: boolean };
  id: string;
  title: string;
  category: string;
  description: string;
  prescription: string | null;
  thumbUrl: string | null;
  videoPath: string | null;
  referenceVideoId: string | null;
  aspectRatio: number | null;
  done: boolean;
  manual: boolean;
  unsafe: boolean;
  reason: string | null;
  favorite: boolean;
  /** 지난번 기록(가장 최근 하나) — 처음이면 null */
  last: PastAmount | null;
};

/** 구간 하나(워밍업 · 본운동 · 코어 …) — 웹 목록과 같은 차례(SLOT_ORDER), 빈 구간은 없다 */
export type TodayGroup = { slot: SlotKey; label: string; hint: string; items: TodayRow[] };

/** 일정 만들기 자리(아직 안 만든 날 · 남은 운동이 없는 날) — 웹 PlanForm 의 자동 맞춤 칸 */
export type TodayMake = {
  /** 현재 적용되는 코치 제한만 전달한다. 이전 서버에는 없다. */
  coachLimits?: CoachLimit[];
  coachLimitUntil?: Partial<Record<CoachLimit, string>>;
  coachPeriodDay?: string;
  previous?: { kind: string; focus: string | null; minutes: number | null };
  /** 체크인을 남겼나 — 안 남겼으면 체크인 먼저 */
  checkedIn: boolean;
  /** 가진 장비를 한 번도 안 골랐다 — 웹이 먼저 묻는다(앱은 웹으로 보낸다) */
  needsEquipment: boolean;
  /** 오늘 고를 수 있는 장비(가진 것 중 맨몸 빼고) */
  equipment: string[];
  /** 미리 켜 둔 장비 — 오늘 이미 고른 것(없으면 빈 목록 = 맨몸만, 웹과 같다) */
  selected: string[];
  /** 고른 운동 종류가 몸 상태와 부딪힘 */
  clash: { kind: string; reason: string; fallbackLabel: string } | null;
  /** 웨이트 · 파워를 골랐는데 운동 부하가 높다 — 만들기를 누르면 '컨디셔닝 어때요?' 창(그대로 가면 keepWorkout). 옛 앱이 읽는다 */
  loadWarn: { kind: string; ratio: number | null; label: string } | null;
  /**
   * 부하가 높다는 까닭(training-acwr.ts loadAskReasons) — 있으면 만들기 전에 '강도를 낮출까요?'를 묻는다(그대로 → keepWorkout). 2026-12-07 부터
   * clash 는 부하가 아닌 것(등판 일정 · 몸 상태)만 싣는다 — 부하는 이쪽에서 묻는다. 옛 서버에는 칸이 없다.
   */
  loadAsk?: string[] | null;
  /** 직접 고르기 칸(웹 PlanForm 의 minutes · defaultMinutes · goal · focus · preferredWorkout · effortSpike · startMode) — 이번에 쓸 시간 */
  minutes: number;
  /** 내 정보에 저장한 기본 시간 */
  defaultMinutes: number;
  /** 지난번에 고른 목표 · 부위(한 번도 안 골랐으면 null) */
  goal: string | null;
  focus: string | null;
  preferredWorkout: string | null;
  /** 최근 운동 힘듦 급증 — 직접 고르기에 경고 한 줄 · '그래도 고른 대로' */
  effortSpike: boolean;
  /** 오늘 직접 골라 만들었으면 다시 만들 때도 직접 고르기로 연다 */
  manual: boolean;
};

/** 근력 프로그램 고르기 · 시작 시트의 재료 — 웹 ProgramStartProps(app/(app)/training/program-start.tsx)와 같은 칸 */
export type TodayProgramStart = {
  programs: ProgramChoice[];
  needBirth: boolean;
  level: string | null;
  levels: { name: string; desc: string }[];
  owned: string[];
  equipment: string[];
  blocked: ProgramBlock | null;
  basicsBlocked: ProgramBlock | null;
  basicsDone: boolean;
};

/** 일정 카드(만든 날) */
export type TodayPlan = {
  notice?: string;
  title: string;
  minutes: number;
  /** 일정 그림 종류(트레이닝 탭 카드와 같은 판정 — 회복 날 잎 · 파워 번개 · 그 밖 아령). 옛 서버 답에는 없다 */
  kind?: 'weight' | 'power' | 'recovery';
  goal: string | null;
  reason: string;
  reasons: string[];
  /** 자동 맞춤이 통증을 의심했을 때만 — 웹 AutoNote 와 같은 글 */
  autoPain: { summary: string; reason: string; caution: string | null } | null;
  /** 줄인 시간 — label 은 까닭('회복 데이라' · '양을 줄여', 2026-11-16 · 옛 서버 답에는 없다) */
  cut: { requested: number; minutes: number; label?: string } | null;
  droppedForSafety: number;
  /** 오늘 암케어 루틴과 같은 팔 동작이라 가린 수(옛 서버 답에는 없다) */
  droppedForArmcare?: number;
  /** 장비를 한 번도 안 골라 전부 있다고 보고 골랐다 */
  noEquipment: boolean;
  groups: TodayGroup[];
  /** 후보가 빠듯한 날 — '조건에 맞는 운동이 N개뿐' */
  tooFew: { count: number; min: number } | null;
};

/** 일정 자리에 무엇을 그리나 — 웹 페이지의 갈래 그대로 */
export type TodayBody =
  /** checkin — 'new' 오늘 체크인이 없다(남기기) · 'fix' 있다(고치기) · null 체크인과 상관없다(재활). 옛 서버 답에는 없다(남기기로 본다) */
  | { kind: 'halted'; reason: string; checkin?: 'new' | 'fix' | null }
  | { kind: 'program'; text: string; planResting: string | null }
  | { kind: 'none' }
  | { kind: 'make'; stale: string | null; make: TodayMake }
  | { kind: 'empty'; dropped: boolean; make: TodayMake }
  | { kind: 'plan'; plan: TodayPlan; make: TodayMake };

export type TrainingToday = {
  today: string;
  /** 최근 7일 — 칸마다 그날 한 것(운동 · 암케어 · 메카닉) */
  strip: TrainingStripDay[];
  programCard: ProgramCardProps | null;
  programDone: ProgramResult | null;
  /** 근력 프로그램 고르기 입구 — 진행 중인 프로그램이 없고 오늘 일정을 아직 안 만든 날만(웹과 같은 조건), 아니면 null */
  programStart: TodayProgramStart | null;
  /** 정해 둔 운동만 하는 프로그램의 운동 가운데 좌우 각각 하는 것 — 상세 미리보기 · 시작 준비가 '· 좌우 각각'을 붙인다(카드 목록과 같게) */
  perSideTitles: string[];
  programHolds: Record<string, number>;
  /** 상태 바뀜 띠 — 띄울 때만(kind 'remake') */
  notice: StateNotice | null;
  /** 띠의 '지금 상태로 다시 만들기'가 보낼 칸(웹 remakeFieldsOf 그대로) */
  remakeFields: [string, string][];
  screen: TrainingScreen;
  resume: boolean;
  /**
   * 오늘 목록이 운동 판의 목록이면 그 판 번호(운동 중일 때만) — 일정 화면이 빼기 · 바꾸기 · 더하기를 운동 화면과 같은 함수
   * (workout.reorderSession · changeSessionExercise)로 그 판에 한다. 시작 전 · 마친 날은 null. 옛 앱은 안 읽는다.
   */
  sessionId?: string | null;
  done: {
    minutes: number;
    sets: number;
    volumeKg: number;
    /**
     * EX-LOAD01 R1 — 총량을 나눈 것(선택 칸, 옛 화면은 volumeKg 만 본다). volumeKg 는 잰 무게(자유 중량)만이고, 기구 설정값은 기구마다
     * 따로(stacks — kg 총량이 아니다), 견줄 문맥이 없어 어느 총량에도 넣지 않은 무게 세트 수는 withheldSets.
     */
    volume?: ReturnType<typeof volumeOf>;
    lines: { id: string; title: string; summary: ExerciseSummary }[];
  } | null;
  note: { intensity: number | null; memo: string | null };
  outing: OutingLineText | null;
  /** '오늘 하고 싶은 운동' 카드 — 체크인이 있는 날만(웹과 같다). 답은 아직이면 null */
  prefs: { answer: { workout: string | null; parts: string[] } | null; parts: string[] } | null;
  body: TodayBody;
};

/**
 * 운동을 멈춘 날의 까닭 · 체크인 길 — 투구 계획의 까닭(haltReason)을 그대로 쓰면 운동 화면에 '투구 계획을 쉬어요'가 떴고, 이미 체크인한 사람에게도
 * '오늘 체크인 남기기'를 권했다(2026-12-08 점검 21). 멈추는 차례는 투구 계획(lib/report/plan.ts)과 같다: 오늘 통증 → 최근 통증 + 오늘 체크인 없음 → 재활.
 */
function haltedOf(cd: TodayFactsCondition, fallback: string): { reason: string; checkin: 'new' | 'fix' | null } {
  if (cd.painToday)
    return { reason: '오늘 체크인에 통증이 있어 운동을 쉬어요. 통증이 이어지면 전문의 진료를 받아 보세요. 가라앉았다면 체크인을 고쳐 주세요.', checkin: 'fix' };
  if (cd.painRecently && cd.today == null)
    return { reason: '최근에 통증이 있었는데 오늘 상태를 몰라 운동을 쉬어요. 오늘 체크인을 남기면 상태에 맞춰 다시 짜요.', checkin: 'new' };
  if (cd.rehab) return { reason: `재활 중이에요(${cd.rehab.label} · ${cd.rehab.stage}단계). 재활을 마칠 때까지 운동 대신 재활을 해요.`, checkin: null };
  return { reason: fallback, checkin: cd.today ? 'fix' : 'new' };
}
type TodayFactsCondition = Awaited<ReturnType<typeof loadTodayCore>>['facts']['condition'];

// Same gate as peekCoachWeek, without loading the whole week or any other coach answers into the app.
async function activeTrainingLimits(user: TodayUser, today: Date): Promise<Pick<TodayMake, 'coachLimits' | 'coachLimitUntil' | 'coachPeriodDay'>> {
  if ((ageOn(user.birthDate, today) ?? 0) < CONSENT_MIN_AGE) return {};
  const profile = await prisma.coachProfile.findUnique({
    where: { userId: user.id },
    select: { status: true, answers: true },
  });
  if (profile?.status !== 'active') return {};
  const saved = savedOf(profile.answers, toDateKey(today));
  const limits = trainingLimits(saved.limits);
  if (!limits.length || !saved.days?.length) return {};
  const [paid, consent] = await Promise.all([coachPaid(user), healthConsentFor(user.id)]);
  return paid && consent.valid ? {
    coachLimits: limits, coachLimitUntil: saved.limitUntil, coachPeriodDay: toDateKey(today),
  } : {};
}

export async function loadTrainingToday(user: TodayUser, today: Date, includeCoachLimits = false, sharedCore?: ReturnType<typeof loadTodayCore>): Promise<TrainingToday> {
  /* 웹 페이지와 같은 차례 — 오늘 셈 · 메모 · 별 · 오늘 판을 같이, 프로그램 줄은 오늘 셈(지난 판 닫기) 뒤에 */
  const midnight = new Date(`${toDateKey(today)}T00:00:00.000Z`);
  const [core, trainingNote, favExercises, openedSession, coachLimits] = await Promise.all([
    sharedCore ?? loadTodayCore(user, today),
    prisma.dailyTrainingNote.findUnique({
      where: { userId_date: { userId: user.id, date: midnight } },
      select: { intensity: true, memo: true },
    }),
    favoriteExerciseIds(user.id),
    prisma.trainingSession.findUnique({
      where: { userId_date: { userId: user.id, date: midnight } },
      select: { id: true, status: true, plan: true, activeSeconds: true, _count: { select: { sets: true } } },
    }),
    includeCoachLimits ? activeTrainingLimits(user, today) : {},
  ]);
  const { savedPlan, picked, doneIds, shownPicks, droppedForSafety, droppedForArmcare } = core;
  /* 부딪힘(몸 상태)이 있으면 그 경고가 먼저 — 부하 창은 안 띄운다 */
  const lastEquipP = core.todaySetup?.availableEquipment.length
    ? Promise.resolve(core.todaySetup.availableEquipment)
    : prisma.dailyTrainingSetup
        .findFirst({
          where: { userId: user.id, date: { lt: new Date(`${core.todayKey}T00:00:00.000Z`) }, NOT: { availableEquipment: { isEmpty: true } } },
          orderBy: { date: 'desc' },
          select: { availableEquipment: true },
        })
        .then((r) => r?.availableEquipment ?? []);
  lastEquipP.catch(() => {});
  /*
   * 그릴 운동만 자세히 — 일정에 담긴 것과 오늘 마친 것(웹과 같은 까닭). 지난 양 · 오늘 마친 세트는 프로그램과 상관없어 여기서 바로
   * 읽기 시작한다(예전엔 프로그램 줄 → 프로그램 하루를 다 기다린 뒤 읽어 왕복이 하나 더 쌓였다, 2026-10-18 앱 화면 속도).
   */
  /*
   * 오늘 목록은 하나(2026-12-08 김민) — 오늘 판(운동 중 · 마침)이 있으면 그 판의 목록이 오늘 목록이다. 일정(picks)은 시작 전에만 쓴다.
   * 예전엔 일정 화면이 늘 일정을 보여 운동 중에 바꾸거나 더한 운동이 안 보였고, 다시 연 판은 일정에서 뺀 · 바꾼 운동을 안 받았다.
   * 일일 운동에서 변경한 목록은 세트가 없어도 유지한다. 워밍업만 연 프로그램은 일일 운동 목록과 편집 대상에서 제외한다.
   */
  const emptyProgram = openedSession?.status === 'ACTIVE' && !openedSession._count.sets && readFrozenPlan(openedSession.plan)?.program != null;
  const todaySession = emptyProgram ? null : openedSession;
  const sessionList = sessionListOf(todaySession);
  const shownTarget = (e: NonNullable<typeof sessionList>[number]) => {
    if (!e.userTarget) return e.prescription;
    const t = targetView(e, e.restSeconds ?? null, null, [], { painToday: core.facts.condition.painToday });
    const basis = e.load?.massBasis === 'perImplement' ? '한 손 ' : '';
    return t.targetKg == null ? t.prescription : (t.prescription ?? '') + ' · 목표 ' + basis + t.targetKg + 'kg';
  };
  const source: { exerciseId: string; slot: (typeof shownPicks)[number]['slot']; manual?: boolean; unsafe: boolean; score?: Extract<(typeof shownPicks)[number], { score?: unknown }>['score']; rx?: string | null }[] =
    sessionList?.length
      ? sessionList.map((e) => ({ exerciseId: e.id, slot: e.slot, unsafe: false, rx: shownTarget(e) }))
      : shownPicks.map((p) => ({ exerciseId: p.exerciseId, slot: p.slot, manual: p.manual === true, unsafe: p.unsafe, ...('score' in p ? { score: p.score } : {}) }));
  const progressP = sessionList?.length && todaySession?.status === 'ACTIVE'
    ? activeProgress(user.id, { id: todaySession.id, date: midnight }, sessionList)
    : Promise.resolve(null);
  progressP.catch(() => {});
  const needed = [...new Set([...source.map((p) => p.exerciseId), ...doneIds])];
  const detailed = needed.length ? await exercisesByIds(needed) : [];
  const byId = new Map(detailed.map((ex) => [ex.id, ex]));
  const full = source
    .map((p) => ({
      slot: p.slot,
      manual: p.manual === true,
      unsafe: p.unsafe,
      score: p.score,
      rx: p.rx,
      ex: byId.get(p.exerciseId),
    }))
    .filter((p): p is typeof p & { ex: NonNullable<(typeof p)['ex']> } => p.ex != null);

  const pastAmountsP = recentAmounts(
    user.id,
    full.map((p) => p.ex.id),
    today
  );
  const doneSetsP =
    todaySession?.status === 'FINISHED'
      ? prisma.userExerciseSet.findMany({
          where: { sessionId: todaySession.id },
          select: { id: true, exerciseId: true, weightKg: true, reps: true, holdSeconds: true },
        })
      : Promise.resolve([]);
  /* 아래에서 기다리기 전에 실패해도 '처리 안 된 실패'로 서버가 넘어지지 않게 — 실패는 아래 Promise.all 이 그대로 받는다 */
  pastAmountsP.catch(() => {});
  doneSetsP.catch(() => {});
  const programRow = PROGRAMS_ENABLED ? await activeProgram(user.id) : null;
  /* 기본기 4주를 마쳤나 — 웹 페이지와 같다(성인 입문만, 진행 중인 줄이 없으면 미리 같이 묻는다) */
  const asksBasics = PROGRAMS_ENABLED && user.trainingLevel === '입문';
  // 홈과 같이 오래된 운동을 정리한 뒤 전날 운동을 확인한다. 오늘 기록과 편집 대상에는 섞지 않는다.
  const mayResumeEarlier = !openedSession || (openedSession.status === 'ACTIVE' && openedSession._count.sets === 0);
  const [programView, doneProgram, strip, basicsEarly, earlier] = await Promise.all([
    programRow ? buildProgramDay(core, programRow, user) : Promise.resolve(null),
    PROGRAMS_ENABLED && !programRow ? recentlyDoneProgram(user.id, today) : Promise.resolve(null),
    loadTrainingStrip(user.id, core.todayKey, core.todayKey),
    asksBasics && !programRow ? hasFinishedBasics(user.id) : Promise.resolve(null),
    programRow && mayResumeEarlier
      ? prisma.trainingSession.findFirst({
          where: { userId: user.id, status: 'ACTIVE', date: { lt: midnight } },
          orderBy: { date: 'desc' },
          select: { plan: true },
        })
      : null,
  ]);
  const programCard = programView ? programCardProps(programView, core.library) : null;
  const carried = earlier && readFrozenPlan(earlier.plan);
  const resumeProgram = !!(programCard && carried?.exercises.length && carried.program?.key === programRow?.programKey);
  if (programCard && resumeProgram) programCard.todayState = 'active';
  const programDone = doneProgram ? await programResult(doneProgram, core.library) : null;

  /* 세트를 남긴 판만 운동 중 — 시작만 누른 빈 판은 일정을 고치면 지워진다(lib/workout/open-session.ts workingOutToday) */
  const resume = resumeProgram || (todaySession?.status === 'ACTIVE' && todaySession._count.sets > 0);
  const finished = todaySession?.status === 'FINISHED';
  /*
   * 세트를 남긴 매일 일정 판은 오늘 판정(멈춤 · 프로그램 날 · 스러진 일정)보다 먼저 그 판 목록과 [이어서 하기] — 운동 중에 체크인을 고치면 판정이 바뀌어
   * 열린 판으로 돌아갈 길이 없었다(최종 검토 B7, 트레이닝 탭과 같다). 운동 화면은 판정과 상관없이 그 판을 연다. 프로그램 판은 프로그램 카드가 잇는다.
   */
  const openRun = !resumeProgram && resume && (sessionList?.length ?? 0) > 0 && savedPlan != null && readFrozenPlan(todaySession?.plan)?.program == null;
  const judged = trainingScreenOf({
    halted: picked.halted,
    daily: programView?.arbitration.daily,
    savedPlan,
    shownCount: shownPicks.length,
    programWork: programView ? programTodayOf(programView) != null : false,
    programOpen: programView != null && programView.todayState !== 'none',
  });
  const screen = resumeProgram
    ? { ...judged, programOwns: true, stalePlan: false, usesPlan: false, canStart: false, canResume: false }
    : openRun ? { ...judged, programOwns: false, stalePlan: false, usesPlan: true, canStart: true } : judged;
  const notice = stateNoticeOf(core.stateChanges, {
    programOwns: screen.programOwns,
    droppedForSafety,
    session: finished ? 'finished' : resume ? 'active' : 'none',
    checkedIn: core.hasCheckinToday,
  });

  const [thumbUrls, pastAmounts, doneSets] = await Promise.all([
    createPlaybackUrls(
      [
        ...full.map((p) => p.ex.thumbPath),
        ...(programCard?.upcoming.flatMap((u) => u.items.map((it) => it.thumbPath)) ?? []),
        ...(programCard?.rows.map((r) => r.thumbPath) ?? []),
      ].filter((p): p is string => !!p)
    ),
    pastAmountsP,
    doneSetsP,
  ]);
  for (const it of [...(programCard?.upcoming.flatMap((u) => u.items) ?? []), ...(programCard?.rows ?? [])]) {
    if (it.thumbPath) it.thumbUrl = thumbUrls[it.thumbPath] ?? null;
  }
  const doneSnapshots = await readSetLoads(doneSets.map((s) => s.id));

  const done = (() => {
    if (!finished || !todaySession) return null;
    const frozen = readFrozenPlan(todaySession.plan)?.exercises ?? [];
    const order = new Map(frozen.map((e, i) => [e.id, i]));
    const titleOf = new Map(frozen.map((e) => [e.id, e.title]));
    /*
     * EX-LOAD01 — 요약의 kg 은 보일 무게, 총량은 견줄 수 있는 무게만(그 판에 얼린 계약 · 장비로). 스냅샷은 스키마 적용 뒤 doneSnapshots.
     * 판에 없는 운동(빼 버린 운동)의 kg 은 근거가 없어 요약 · 총량에 안 든다.
     */
    const gated = gateRows(doneSets, planContextOf(frozen), doneSnapshots);
    const tonnage = forTonnage(gated);
    return {
      minutes: Math.round(todaySession.activeSeconds / 60),
      sets: doneSets.length,
      volumeKg: totalVolumeKg(tonnage),
      volume: volumeOf(tonnage),
      lines: summarizeSets(forSummary(gated))
        .sort((a, b) => (order.get(a.exerciseId) ?? 999) - (order.get(b.exerciseId) ?? 999))
        .map((sum) => ({
          id: sum.exerciseId,
          title: titleOf.get(sum.exerciseId) ?? '목록에서 뺀 운동',
          summary: sum,
        })),
    };
  })();

  const progress = await progressP;
  const byExercise = new Map(progress?.targets?.map(e => [e.id, {
    target: e.plannedSets && e.plannedSets > 0 ? e.plannedSets : 1,
    optional: isOptionalProgramExercise(e),
    setNos: progress.entries.filter(s => s.exerciseId === e.id).map(s => s.setNo),
  }]));
  const todayPrescription = (ex: (typeof full)[number]['ex']) => {
    const text = formatPrescription(planPrescription(ex, savedPlan));
    const kg = core.facts.condition.painToday ? null : savedPlan?.picks.find(p => p.exerciseId === ex.id)?.coachTarget?.kg;
    return kg == null ? text : text + ' · 목표 ' + (ex.equipment.includes('덤벨') ? '한 손 ' : '') + kg + 'kg';
  };
  /* 판 목록은 판의 차례 그대로(운동 화면에서 바꾼 순서), 일정은 구간 차례로 */
  const rows = (sessionList?.length ? full : orderSession(full, SLOT_ORDER, savedPlan?.picks)).map(({ slot, manual, unsafe, score, rx, ex }) => ({
    slot,
    row: {
      id: ex.id,
      title: ex.title,
      category: ex.category,
      description: ex.description,
      prescription: rx ?? todayPrescription(ex),
      thumbUrl: ex.referenceVideoId
        ? referenceThumbUrl(ex.referenceVideoId)
        : ex.thumbPath
          ? (thumbUrls[ex.thumbPath] ?? null)
          : null,
      videoPath: ex.videoPath,
      referenceVideoId: ex.referenceVideoId,
      aspectRatio: ex.aspectRatio ?? null,
      progress: byExercise.get(ex.id),
      done: byExercise.has(ex.id)
        ? (progress?.logged.get(ex.id) ?? 0) >= byExercise.get(ex.id)!.target
        : doneIds.has(ex.id),
      manual,
      unsafe,
      reason: unsafe ? null : pickReasonLineOf(ex, score, { favorite: favExercises.has(ex.id) }),
      favorite: favExercises.has(ex.id),
      last: pastAmounts.get(ex.id)?.[0] ?? null,
    } satisfies TodayRow,
  }));
  // 코어를 본운동 사이로 옮겼으면 두 번째 본운동은 별도 구간으로 남긴다.
  const groups: TodayGroup[] = groupInOrder(rows).map(g => ({ ...g, ...SLOT_LABELS[g.slot] }));

  const savedMinutes = user.dailyWorkoutMinutes ?? DEFAULT_WORKOUT_MINUTES;
  const lastEquip = await lastEquipP;
  const make = (minutes: number): TodayMake => ({
    ...coachLimits,
    previous: savedPlan?.sourceKind && !savedPlan.program ? {
      kind: savedPlan.sourceKind,
      focus: savedPlan.sourceFocus ?? null,
      minutes: savedPlan.sourceMinutes === undefined ? savedPlan.requestedMinutes : savedPlan.sourceMinutes,
    } : undefined,
    checkedIn: core.hasCheckinToday,
    // 앱은 빈 selected를 전체 선택으로 해석한다. 특수 장비는 직접 고른 경우에만 켠다.
    needsEquipment: false,
    equipment: [...DAILY_EQUIPMENT],
    selected: lastEquip.length ? normalizeDailyEquipment(['맨몸', ...lastEquip]) : [...SELECTABLE_EQUIPMENT],
    clash: core.workoutClash,
    // 구버전 앱에도 생성 전 부하 팝업을 띄우지 않는다.
    loadWarn: null,
    loadAsk: null,
    minutes,
    defaultMinutes: savedMinutes,
    goal: user.trainingGoal,
    focus: user.trainingFocus,
    preferredWorkout: core.preferredWorkout,
    effortSpike: core.effortSpike,
    manual: savedPlan != null && !savedPlan.sourceKind && !savedPlan.auto && !savedPlan.program,
  });

  /* 직접 만든 일정이 있어도 새 프로그램을 고를 수 있다. */
  const basicsDone =
    asksBasics && !programView ? (basicsEarly ?? (await hasFinishedBasics(user.id))) : false;
  const known = {
    age: user.birthDate ? ageFromBirthDate(user.birthDate, today) : null,
    trainingLevel: user.trainingLevel,
    basicsDone,
  };
  const programStart: TodayProgramStart | null =
    PROGRAMS_ENABLED && !programView
      ? {
          programs: programChoiceList(),
          needBirth: user.birthDate == null,
          level: user.trainingLevel,
          levels: TRAINING_LEVELS.map((l) => ({ name: l.name, desc: l.desc })),
          owned: user.ownedEquipment,
          equipment: [...SELECTABLE_EQUIPMENT],
          blocked: profileBlock({ audience: 'adult', ...known }),
          basicsBlocked: profileBlock({ audience: 'basics', ...known }),
          basicsDone,
        }
      : null;

  /* 일정 자리 — 웹 페이지의 갈래 차례 그대로(멈춤 > 프로그램 주인 > 안 만든 날 · 스러진 일정 > 남은 것 없음 > 일정) */
  const body: TodayBody = picked.halted && !openRun
    ? { kind: 'halted', ...haltedOf(core.facts.condition, picked.haltReason ?? '통증 신호가 있어 훈련 조언을 만들지 않았어요.') }
    : resumeProgram ? { kind: 'none' }
    : screen.programOwns && programCard?.kind === 'go' && programCard.todayState === 'none' && !done
      ? { kind: 'make', stale: null, make: make(savedMinutes) }
    : screen.programOwns
      ? done
        ? { kind: 'none' }
        : {
            kind: 'program',
            text: programDayText(programView?.arbitration.program?.today?.label ?? programView?.dayLabel ?? null),
            planResting: screen.planResting ? TRAINING_SCREEN_TEXT.planResting : null,
          }
      : savedPlan == null || screen.stalePlan
        ? { kind: 'make', stale: screen.stalePlan ? TRAINING_SCREEN_TEXT.stalePlan : null, make: make(savedMinutes) }
        : groups.length === 0
          ? { kind: 'empty', dropped: droppedForSafety > 0, make: make(savedPlan.requestedMinutes) }
          : {
              kind: 'plan',
              make: make(savedPlan.requestedMinutes),
              plan: {
                title: `오늘은 ${savedPlan.theme.label}`,
                minutes: core.shownMinutes,
                notice: savedPlan.partialReason,
                kind: savedPlan.theme.key === 'recovery' ? 'recovery' : core.preferredWorkout === '파워' ? 'power' : 'weight',
                goal: savedPlan.goal ?? null,
                reason: savedPlan.auto?.reason ?? savedPlan.theme.reason,
                reasons: planReasonLines(savedPlan, { shown: shownPicks, favoriteIds: favExercises }),
                autoPain: savedPlan.auto?.painSuspected
                  ? {
                      summary: `목표 ${savedPlan.auto.goal} · ${savedPlan.auto.minutes}분${
                        GOAL_FOCUSES.find((f) => f.key === savedPlan.auto?.focus)?.label
                          ? ` · ${GOAL_FOCUSES.find((f) => f.key === savedPlan.auto?.focus)?.label}`
                          : ''
                      }`,
                      reason: savedPlan.auto.reason,
                      caution: savedPlan.auto.caution.length
                        ? savedPlan.auto.caution.map((c) => `${cautionLabel(c.part)}(${c.why})`).join(' · ')
                        : null,
                    }
                  : null,
                cut:
                  savedPlan.minutes < savedPlan.requestedMinutes
                    ? {
                        requested: savedPlan.requestedMinutes,
                        minutes: savedPlan.minutes,
                        label: cutLabelOf(savedPlan.theme.key),
                      }
                    : null,
                droppedForSafety,
                droppedForArmcare,
                /* 가진 장비 설정을 없애 '장비를 안 골라…' 알림은 안 낸다(2026-10-20) — 오늘 고른 장비로 짠다 */
                noEquipment: false,
                groups,
                tooFew: picked.tooFew ? { count: picked.candidates.length, min: MIN_CANDIDATES } : null,
              },
            };

  return {
    today: core.todayKey,
    strip: strip.slice(-7),
    programCard,
    programDone,
    programStart,
    programHolds: Object.fromEntries(core.library.flatMap((e) =>
      e.holdSeconds != null && e.reps == null && SCHEDULED_TITLES.has(e.title) ? [[e.title, e.holdSeconds]] : []
    )),
    perSideTitles: core.library.filter((e) => e.perSide && SCHEDULED_TITLES.has(e.title)).map((e) => e.title),
    notice: screen.usesPlan && savedPlan && notice.kind === 'remake' ? notice : null,
    remakeFields:
      screen.usesPlan && savedPlan
        ? remakeFieldsOf(savedPlan, { returnTo: '/training', availableToday: core.todaySetup?.availableEquipment })
        : [],
    screen,
    resume,
    sessionId: todaySession?.status === 'ACTIVE' && sessionList?.length ? todaySession.id : null,
    done,
    note: { intensity: trainingNote?.intensity ?? null, memo: trainingNote?.memo ?? null },
    outing: outingLineOf(core.state.outing),
    prefs: core.hasCheckinToday ? { answer: core.trainingPrefs, parts: availableParts(core.library) } : null,
    body,
  };
}

/** '운동 추가' 창의 운동 하나 — 웹 PickableExercise(add-exercise.tsx)에서 창이 그리는 칸만, 경고는 서버가 미리 센다 */
export type TodayPickItem = {
  id: string;
  title: string;
  category: string;
  bodyParts: string[];
  intensity: string;
  difficulty: string | null;
  equipment: string[];
  favorite: boolean;
  /** 더하고 나서 목록에 보일 처방(오늘 목표 · 양 조절에 맞춘 것) */
  prescription: string | null;
  /** 이미 오늘 목록에 있다 — 다시 넣을 수 없다 */
  inPlan: boolean;
  /** 오늘 몸 상태에는 권하지 않는다(막지는 않는다) */
  unsafe: boolean;
  /** 가진 장비에 없는 것(맨몸 빼고) */
  missing: string[];
};

/**
 * '운동 추가' 창을 열 때 — 웹 페이지가 AddExercise 에 넘기는 것(pickable · inPlanIds · safeIds · ownedEquipment)과 같은 셈. 400개 남짓이라
 * 화면을 열 때마다 싣지 않고 창을 열 때 한 번 읽는다(오늘 셈을 한 번 더 돈다 — 웹 페이지를 다시 여는 것과 같은 값).
 */
export async function loadTodayPicker(user: TodayUser, today: Date): Promise<TodayPickItem[]> {
  const [core, fav] = await Promise.all([loadTodayCore(user, today), favoriteExerciseIds(user.id)]);
  const inPlan = new Set(core.shownPicks.map((p) => p.exerciseId));
  const safe = new Set(core.safeIds);
  const available = new Set(equipmentForToday(user.ownedEquipment, core.todaySetup?.availableEquipment));
  return core.library.map((raw) => {
    const ex = planPrescription(raw, core.savedPlan);
    const gear = dailyEquipmentOf(ex, available);
    return {
      id: ex.id,
      title: ex.title,
      category: ex.category,
      bodyParts: ex.bodyParts,
      intensity: ex.intensity,
      difficulty: ex.difficulty,
      equipment: gear.equipment,
      favorite: fav.has(ex.id),
      prescription: formatPrescription(ex),
      inPlan: inPlan.has(ex.id),
      unsafe: !safe.has(ex.id),
      missing: available.size ? missingEquipment(gear, available).map(requirementLabel) : [],
    };
  });
}
