import 'server-only';
import { readCoachVolume } from '@/lib/report/volume';
import { appNow } from '@/lib/clock';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { getCurrentUser } from '@/lib/dal';
import { toDateKey } from '@/lib/pitch-stats';
import { pickWorkoutKind } from '@/lib/checkin';
import { coachConditioningOf, coachMinutesOf, pushBackDiscomfort, takeDayFromCoach } from '@/lib/coach/today';
import { peekCoachWeek, saveWeek } from '@/lib/coach/refresh';
import type { DaySlot } from '@/lib/coach/week';
import { decisionTrace } from '@/lib/training/decision-trace';
import { limitedBy } from '@/lib/coach/limits';
import { pickMany } from '@/lib/exercise-meta';
import { readArmcareRoutine } from '@/lib/armcare/routine';
import { ALWAYS_OWNED, DAILY_EQUIPMENT, normalizeDailyEquipment } from '@/lib/report/equipment';
import { readTrainingFocus, readTrainingGoal } from '@/lib/report/personalize';
import {
  armOnlyBudgetOf,
  buildDailyPlan,
  isHalted,
  planBudgetOf,
  readDailyPlan,
  type DailyPlan,
  type StrengthHistory,
} from '@/lib/report/daily-plan';
import { armBudget, lowerBudget } from '@/lib/engine/arbiter';
import { painEasingParts, painStateUnknown, rehabEasingParts } from '@/lib/report/prescription';
import { carrySwaps, swappedOutOf } from '@/lib/report/plan-swaps';
import { fingerprintOf } from '@/lib/report/plan-fingerprint';
import { visibleExercises, type CachedExercise } from '@/lib/library-cache';
import { heavyPitch, PITCH_NOTE } from '@/lib/report/custom-workout';
import { loadRecoveryEvidence } from '@/lib/report/recovery-load';
import { exercisePrefs } from '@/lib/exercise-prefs';
import {
  gatherFactsAndPlan,
  lastStrengthDates,
  exerciseSessionsAgo,
  recentExerciseIds,
  swappedOutRecently,
} from '@/lib/report/gather';
import { favoriteExerciseIds } from '@/lib/favorites';
import {
  activeProgram,
  buildProgramDay,
  programTodayOf,
  type ProgramRow,
} from '@/lib/program/load';
import {
  PROGRAMS_ENABLED,
  parseProgram,
  patternsOfProgramDay,
  readPinned,
} from '@/lib/program/program';
import {
  buildDayState,
  withProgramCommitment,
  type ProgramCommitmentInput,
} from '@/lib/engine/day-state';
import {
  DEFAULT_WORKOUT_MINUTES,
  WORKOUT_MINUTES_CHOICES,
  minutesChoicesFor,
  nearestMinutesChoice,
} from '@/lib/report/theme';
import {
  decideAutoFence,
  type AutoCaution,
  type AutoRecord,
} from '@/lib/report/auto-setup';
import { readDailyIntent, selectionFacts } from '@/lib/report/daily-intent';
import type { ReportFacts } from '@/lib/report/facts';
import type { PitchPlan } from '@/lib/report/plan';
import { workingOutToday } from '@/lib/workout/open-session';

/**
 * 오늘의 운동 일정 만들기 — 읽기 · 계산(prepareTodayPlan)과 쓰기(write(tx)) · 커밋 뒤 일(after)로 나눈 것(2026-12-11 COACH-AUDIT-FIX 11).
 * 예전에는 서버 동작 generateTodayPlan(app/actions/training-setup.ts) 한 함수가 읽고 · 쓰고 · 화면을 다시 그렸다. 코치 카드가 사용자 잠금 · 동의
 * 울타리 트랜잭션 안에서 같은 일정을 저장하려면 쓰기가 그 tx 하나로만 돌아야 해서(공유 Prisma 를 빌리면 연결 8개가 모두 울타리에 있을 때 멈춘다)
 * 계산을 울타리 밖으로 뺐다. 손으로 만드는 길(웹 폼 · 앱)은 generateTodayPlan 이 이것을 제 트랜잭션 하나로 부른다 — 계산 · 저장 · 돌아갈 곳은 그대로.
 * 'use server' 파일 밖에 두는 까닭: 그 파일의 export 는 모두 브라우저 · 앱이 부를 수 있는 동작이 된다(사용자 줄을 인자로 받는 함수를 열면 안 된다).
 */

export type TodayPlanUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
/** 같은 트랜잭션에서 먼저 저장할 오늘 하고 싶은 운동 — DailyTrainingSetup 에 저장되는 값 그대로 */
export type SavedTodayPrefs = { preferredWorkout: string; preferredParts: string[] };
export type TodayPlanOptions = {
  /** 코치 카드가 같은 트랜잭션에서 먼저 저장하는 오늘 하고 싶은 운동 — 저장한 뒤 읽은 것처럼 짠다 */
  prefs?: SavedTodayPrefs | null;
  /** 조정 카드가 같은 트랜잭션에서 먼저 바꾸는 이번 주 코치 칸 — 저장된 칸 대신 이것으로 본다 */
  coachSlots?: DaySlot[] | null;
};
export type TodayPlanWritten = { ok: true; reviewGeneratedAt?: Date; retireOffer?: { day: string; generatedAt: Date | null } } | { error: string };
export type TodayPlanOp =
  /** 오늘 체크인이 없다 — 만들지 않고 돌아간다(예전 redirect 그대로) */
  | { kind: 'noCheckin'; back: string }
  | {
      kind: 'ready';
      notice?: { minutes: number; reason: string; key: string };
      back: string;
      write: (tx: Prisma.TransactionClient) => Promise<TodayPlanWritten>;
      after: () => Promise<void>;
    };

/** 운동 중에는 오늘 일정을 바꾸지 않는다 — 폼(SafeForm)은 폼 밑 한 줄로, 앱은 오류로 읽는다 */
export const WORKING_OUT_ERROR = '운동 중에는 오늘 일정을 바꿀 수 없어요.';

/** 날짜 하나를 DB에 넣을 형태로. 시간대는 서비스 기준(한국)으로 센다. */
export function dateOnly(today: Date) {
  return new Date(`${toDateKey(today)}T00:00:00.000Z`);
}

/*
 * 저장한 뒤 돌아갈 곳. 일정은 홈 · 트레이닝에서 만들고, 설정 창은 어느 화면 위에서나 열리므로 누른 그 화면으로 돌아와야
 * 한다 — 트레이닝에서 눌렀는데 홈으로 튕기면 방금 만든 목록을 보러 다시 들어가야 한다.
 *
 * 폼이 보낸 값을 그대로 redirect 에 넘기지는 않는다. 주소를 마음대로 넣을 수 있으면 남의 사이트로 보내는 링크를 만들 수
 * 있다. 이 사이트 안의 주소 — '/' 로 시작하고 둘째 글자가 '/' 나 '\'(다른 사이트로 읽힘)가 아니며 주소에 쓰는 글자만 — 만
 * 받고, 그 밖은 홈으로 떨어뜨린다. 예전에는 아는 주소 몇 개만 받아 영양 · 라이브러리 · 코치 · 투구 기록 팝업에서 설정을
 * 저장하면 홈으로 튕겼다.
 */
const SAME_SITE_PATH = /^\/(?![/\\])[\w\-./?=&%~]*$/;

export function returnPath(formData: FormData): string {
  const asked = String(formData.get('returnTo') ?? '');
  return SAME_SITE_PATH.test(asked) ? asked : '/today';
}

/**
 * 저장해 둔 일정에서 운동 id 만 꺼낸다.
 *
 * plan 은 Json 이라 모양을 믿을 수 없다. 기대한 모양이 아니면 빈 목록으로 둔다 —
 * 씨앗이 날짜만 남을 뿐 아무것도 깨지지 않는다.
 */
function readPlanExerciseIds(plan: unknown): string[] {
  if (!plan || typeof plan !== 'object') return [];
  const picks = (plan as { picks?: unknown }).picks;
  if (!Array.isArray(picks)) return [];
  return picks
    .map((p) => (p as { exerciseId?: unknown })?.exerciseId)
    .filter((id): id is string => typeof id === 'string');
}

/**
 * 같은 트랜잭션에서 먼저 저장할 오늘 하고 싶은 운동(코치 카드) — 저장한 뒤 읽은 것처럼 facts · 오늘 상태 한 장을 고친다.
 * gather.ts 가 DailyTrainingSetup 의 답을 읽는 규칙 그대로: 오늘 카드 답(prefsToday)과 오늘 체크인 줄의 같은 칸을 그 답으로(종류는 pickWorkoutKind),
 * 장은 고친 facts 로 다시 만든다(팔 통증 자리 · 정도는 읽어 둔 장의 것 그대로 — armPainSpotsFor 는 다시 걸러도 같다).
 */
type Gathered = Awaited<ReturnType<typeof gatherFactsAndPlan>>;
function withTodayPrefs(g: Gathered, prefs: SavedTodayPrefs): Pick<Gathered, 'facts' | 'state'> {
  const card = { preferredParts: prefs.preferredParts, preferredWorkout: pickWorkoutKind(prefs.preferredWorkout) };
  const today = g.facts.condition.today;
  const facts: ReportFacts = {
    ...g.facts,
    condition: { ...g.facts.condition, prefsToday: card, today: today ? { ...today, ...card } : today },
  };
  const pain = g.state.arm.pain;
  const state = buildDayState({ facts, plan: g.plan, extras: { armPain: pain ? { spots: pain.spots, level: pain.level } : null } });
  return { facts, state };
}

/**
 * 파워를 골라 만든 상체 · 하체 날의 이름 — '상체 파워 데이' · '하체 파워 데이'(2026-12-13 김민: 파워로 만들었는데 '상체 스트렝스 데이'로 나왔다).
 * 날을 고르는 규칙(theme.ts)은 웨이트 · 파워가 같아 이름만 저장 직전에 바꾼다. 트레이닝 화면 · 운동 중 · 기록이 모두 이 이름을 읽는다.
 * 회복 · 보조 날로 바뀐 날은 그 이름 그대로.
 */
const POWER_DAY_LABEL = { upper: '상체 파워 데이', lower: '하체 파워 데이' } as const;
function powerNamed(plan: DailyPlan, power: boolean): DailyPlan {
  const key = plan.theme.key;
  if (!power || (key !== 'upper' && key !== 'lower')) return plan;
  return { ...plan, theme: { ...plan.theme, label: POWER_DAY_LABEL[key] } };
}

/**
 * 오늘의 운동 일정을 만들 준비 — 읽기 · 계산 · 검사만 한다(쓰기 · 화면 다시 그리기 없음). 오늘 체크인이 없으면 noCheckin.
 * 폼(또는 앱 · 코치가 같은 칸으로 만든 FormData)에서 오늘 쓸 수 있는 장비와 운동 시간을 함께 받는다. 운동 중인지는 부르는 쪽이 먼저 보고,
 * write 가 커밋 때 tx 로 한 번 더 본다.
 */
export async function prepareTodayPlan(user: TodayPlanUser, formData: FormData, opts: TodayPlanOptions = {}): Promise<TodayPlanOp> {
  /*
   * 오늘 쓸 수 있는 장비 — 고른 그대로(2026-10-20 부터 가진 장비 설정이 없어 오늘 고른 것이 기준이다, lib/report/equipment.ts).
   */
  const chosen = pickMany(
    normalizeDailyEquipment(formData.getAll('availableEquipment').map(String)),
    DAILY_EQUIPMENT
  );
  /*
   * 고른 그대로 지킨다. 하나도 안 고른 것은 '맨몸만'이라는 뜻이다.
   *
   * 예전에는 하나도 안 고르면 빈 목록으로 두었고, 빈 목록은 '아직 안 고른 날'
   * 과 같은 뜻이라 가진 것을 전부 쓰는 쪽으로 갔다. 그래서 헬스장에 안 가는
   * 날이라 체크를 전부 끄고 만들어도 바벨 운동이 그대로 나왔다 — 끄는 행동에
   * 아무 효과가 없었다.
   *
   * 맨몸은 언제나 들어간다. 장비가 없다고 할 수 있는 운동까지 없어지는 것은
   * 아니다.
   */
  const availableEquipment = [ALWAYS_OWNED, ...chosen];

  /*
   * 자동 맞춤인가, 직접 고르기인가.
   *
   * 자동 맞춤이면 아래의 목표·부위·시간은 폼에서 읽지 않고 앱이 정한다
   * (decideAutoSetup). 장비는 두 방식 모두 사람이 고른다 — 오늘 무엇을 쓸 수
   * 있는지는 앱이 알 수 없다.
   */
  const auto = formData.get('mode') === 'auto';

  /*
   * 오늘의 훈련 목표. 목록에 없는 이름이 오면 버리고 지난번 값으로 돌아간다 —
   * 폼은 누구나 고쳐 보낼 수 있고, 목록 밖 이름이 오면 어떤 배분 규칙에도
   * 걸리지 않는 상태가 된다.
   */
  const trainingGoal = readTrainingGoal(formData, user.trainingGoal);

  /*
   * 목표 안에서 좁힌 부위.
   *
   * 목표에 없는 값은 readTrainingFocus 가 비워서 준다. 지난번 값으로
   * 되돌리지 않는다 — 목표를 바꿨는데 옛 부위가 되살아나면, 고른 적 없는
   * 쪽으로 일정이 나온다.
   */
  const trainingFocus = readTrainingFocus(formData, trainingGoal);

  /*
   * 고를 수 있는 시간은 목표마다 다르다.
   *
   * 무게를 드는 두 목표는 45·60·75·90분, 컨디셔닝은 45·60·75분이다. 화면에서도
   * 목표에 맞춰 바꿔 주지만, 폼은 누구나 고쳐 보낼 수 있으므로 여기서 한 번 더
   * 본다. 맞지 않으면 저장해 둔 기본 시간을 그 목표 안에서 가장 가까운 값으로
   * 짚는다 — 컨디셔닝에 90분이 저장돼 있으면 75분이 된다.
   */
  const rawMinutes = Number.parseInt(String(formData.get('minutes') ?? ''), 10);
  const requestedMinutes = minutesChoicesFor(trainingGoal).includes(rawMinutes)
    ? rawMinutes
    : nearestMinutesChoice(
        user.dailyWorkoutMinutes ?? DEFAULT_WORKOUT_MINUTES,
        trainingGoal
      );

  const today = appNow();
  const gatheredAll = await gatherFactsAndPlan(user, today);
  /* 같은 트랜잭션에서 먼저 저장할 오늘 하고 싶은 운동(코치 카드 — opts.prefs)이 있으면 저장한 뒤 읽은 것처럼 고친다(withTodayPrefs) */
  if (opts.prefs) Object.assign(gatheredAll, withTodayPrefs(gatheredAll, opts.prefs));
  const intent = readDailyIntent(formData, gatheredAll.facts, !!opts.prefs);
  const custom = auto && intent.sourceKind === 'custom';
  const { plan, state: gathered } = gatheredAll;
  const rawFacts = gatheredAll.facts;

  /*
   * 오늘 체크인을 남긴 날에만 만든다 (2026-09-23 사용자분과 정함).
   *
   * 일정은 오늘 몸 상태를 보고 짠다. 체크인이 없으면 뻐근한 곳도 컨디션도
   * 모른 채 짜게 되고, 무엇보다 오늘 통증이 있어도 멈추지 못한다. 화면도 폼
   * 대신 '체크인 먼저'를 내지만, 폼은 누구나 보낼 수 있어 여기서 한 번 더 막는다.
   */
  if (!rawFacts.condition.today) return { kind: 'noCheckin', back: returnPath(formData) };

  const [
    library,
    recentIds,
    sessionsAgo,
    strengthDates,
    before,
    swappedOut,
    favoriteIds,
    programRow,
    evidence,
    prefs,
    armRoutine,
    completed,
    coach,
  ] = await Promise.all([
    /* 누가 보든 같은 목록이라 캐시에서 꺼낸다 (lib/library-cache.ts) */
    visibleExercises(),
    recentExerciseIds(user.id, today),
    /*
     * 운동별로 몇 세션 전에 했는가. 오래 안 한 것부터 내보내려고 함께 읽는다.
     * 이것이 없으면 등록순 앞자리 몇 개만 영원히 돈다.
     */
    exerciseSessionsAgo(user.id, today),
    lastStrengthDates(user.id, today, custom),
    /* 지금 저장돼 있는 오늘 일정 — 순서 씨앗 · 오늘 뺀 운동(고르기 점수)에 쓴다 */
    prisma.dailyTrainingSetup.findUnique({
      where: { userId_date: { userId: user.id, date: dateOnly(today) } },
      select: { plan: true },
    }),
    /*
     * 고르기 점수의 재료(2판 P5-j, lib/report/score.ts) — 같은 Promise.all 에 넣어 만들기 한 번에 왕복이 늘지 않게. 최근 60일 '바꿔서 뺀'
     * 횟수(두 번부터 뒤로), 즐겨찾기(앞으로), 진행 중인 근력 프로그램(내일 프로그램과 같은 동작은 뒤로). 60일 셈은 세션 판을 통째로 읽어
     * 무겁다(gather.ts 주석) — 만들기를 누를 때만 돈다.
     */
    swappedOutRecently(user.id, today),
    favoriteExerciseIds(user.id),
    activeProgram(user.id),
    custom ? loadRecoveryEvidence(user.id, today) : null,
    /* 운동 선호(2026-11-23) — '다시 추천 안 함'은 후보에서 빼고, '덜 추천'은 뒤로 민다 */
    exercisePrefs(user.id),
    prisma.dailyArmcare.findUnique({
      where: { userId_date: { userId: user.id, date: dateOnly(today) } },
      select: { plan: true },
    }),
    prisma.userExerciseLog.findMany({
      where: {userId:user.id, date:dateOnly(today), completed:true},
      select:{exerciseId:true},
    }),
    /*
     * 유료 코치 진행 중이면 이번 주 틀을 지금 상태로 맞춘 뒤 그날 칸(docs/designs/ai-coach.md 10-5) — 자동 맞춤의 기본 시간만 바꾼다(엔진 판정 · 줄이기는 그대로).
     * 위에서 읽은 facts 를 넘겨 같은 계산을 다시 안 한다. 맞춘 틀의 저장은 아래 write 가 같은 트랜잭션에서 한다(peekCoachWeek 는 쓰지 않는다).
     * opts.coachSlots — 같은 트랜잭션에서 먼저 바꿀 이번 주 칸(조정 카드).
     */
    peekCoachWeek(user, rawFacts, opts.coachSlots),
  ]);
  const coachSlot = coach.active ? (coach.slots?.find((s) => s.date === toDateKey(today)) ?? null) : null;
  /* 코치 질문의 '피할 동작'(전문가가 정해 준 것) — 매일 일정에서 그 운동을 뺀다. 프로그램 날은 프로그램이 정한 운동 그대로(코치는 피할 동작이 있으면 프로그램을 권하지 않는다) */
  const audit = coach.active && coach.healthOk ? decisionTrace() : null;
  const dailyLibrary = coach.active && coach.limits.length ? library.filter((ex) => {
    const hit = coach.limits.find(limit => limitedBy(ex, [limit]));
    if (hit) audit?.trace.mark(ex.id, hit);
    return !hit;
  }) : library;

  /*
   * 진행 중인 프로그램을 오늘 상태 한 장에 얹는다 — 고르기 점수가 commitments.program 하나로 '최근에 따르는 프로그램인가 · 다음이 언제인가'를
   * 읽는다(score.ts programNextOf). 장을 만드는 gather.ts 는 화면마다 불려 프로그램 줄을 안 읽는다.
   */
  const program = programScoreInputOf(programRow, library);

  /*
   * 근력 프로그램이 있으면 오늘 프로그램 날을 카드와 같은 길로 정한다(2판 P6-3, lib/program/load.ts buildProgramDay — 판정 · 오늘 판 · 중재).
   * 중재가 오늘을 프로그램 날로 두면(daily.role 'program') 매일 일정은 그날 프로그램 운동 그대로다(사용자 결정 D6 — 보조 운동은 더하지 않는다,
   * programTodayOf). 그 밖의 날은 중재의 하체 · 팔 예산을 지키며 짠다(planBudgetOf — 어제 · 내일 프로그램 큰 하체와 48시간 안에 겹치지 않게).
   * 오늘 자료는 위에서 읽은 facts · 장 · 라이브러리를 그대로 넘긴다(loadTodayCore 를 다시 부르면 같은 것을 두 번 읽는다). 프로그램이 없는
   * 사람은 조회가 늘지 않고 일정도 P6 전과 같다.
   */
  /*
   * 직접 만든 일정(앱 트레이닝 탭 '오늘 뭐 할까요?' — own 칸, 2026-12-14 김민). 프로그램이 오늘 차례여도 그날은 비키고(중재 ownDaily) 매일 일정으로 짠다.
   * 프로그램을 나중에 등록해도 먼저 만든 일정을 지킨다. 다시 만들 때도 그 뜻을 잇는다.
   */
  const ownDaily = formData.get('own') === '1' || readDailyPlan(before?.plan)?.ownDaily === true;
  const programDay =
    PROGRAMS_ENABLED && programRow
      ? await buildProgramDay(
          {
            todayKey: toDateKey(today),
            midnight: dateOnly(today),
            facts: rawFacts,
            plan,
            state: gathered,
            library,
            hasCheckinToday: rawFacts.condition.today != null,
            picked: { halted: painStateUnknown(rawFacts) },
            /* 오늘 고른 장비 — 프로그램 날도 오늘 쓸 수 있는 장비로 짠다(2026-10-16 점검 15번, 카드 · 운동 시작과 같은 값) */
            todaySetup: { availableEquipment },
            yieldToDaily: ownDaily,
          },
          programRow,
          user
        )
      : null;
  const programToday = programDay ? programTodayOf(programDay) : null;

  /*
   * '다시 만들기'를 누르면 다른 목록이 나오게 한다.
   *
   * 순서를 섞는 씨앗이 날짜뿐이면 같은 날에는 늘 같은 결과가 나온다. 실제로
   * 눌러보니 여덟 개 중 일곱이 그대로였다 — 버튼을 누른 사람 기대와 다르다.
   *
   * 그래서 지금 저장돼 있는 일정을 씨앗에 섞는다. 같은 날이라도 지금 목록과는
   * 다른 것이 나오고, 만들고 나면 그것이 저장되므로 다음에 또 눌러도 계속
   * 달라진다. 아직 아무것도 없으면 사용자 id 와 날짜만으로 간다.
   *
   * 사용자 id 를 맨 앞에 둔다(2026-10-11, 트레이닝 추천 2판 P1). 씨앗이 날짜뿐이면 경력 · 장비 · 목표 ·
   * 시간이 같은 두 사람은 같은 날 글자 하나 안 다른 목록을 받았다(가상 선수 기준선 ④ 168/168일). 맨 앞인
   * 까닭은 theme.ts 의 mix 주석 — 씨앗은 앞에 붙어야 차이가 뒤따르는 계산 전체로 퍼진다.
   */
  // 별도 프로그램에서 쓰는 원본, 투구 계획과 통증 판정은 변형하지 않는다.
  const facts = programToday ? rawFacts : selectionFacts(rawFacts, auto ? intent : undefined);
  const state = withProgramCommitment(
    programToday ? gathered : buildDayState({ facts, plan }), program.commitment
  );
  const previousIds = readPlanExerciseIds(before?.plan);
  const rotationSeed = [user.id, toDateKey(today), ...previousIds].join('|');

  /* 코치 되먹임(U36) — 지난 7일 운동 끝에 고른 불편 동작은 '여러 번 바꿔서 뺀 운동'처럼 뒤로 미룬다(빼지는 않음) */
  await pushBackDiscomfort(swappedOut, user.id, toDateKey(today), library);

  /*
   * 자동 맞춤이면 여기서 목표·시간을 규칙으로 정한다.
   *
   * 통증인 날(투구 계획이 멈춘 날 — plan.halted)은 정하지 않는다. 2026-10-03 부터 그런 날도 아픈 곳을
   * 피해서 일정을 만드는데(prescription.ts · theme.ts), 고른 목표 · 시간으로 그대로 만든다.
   *
   * 재활 때문에 멈춘 날(plan.rehab — 오늘 통증은 아님)은 정한다. 투구 계획만 멈췄고, 재활 관절의 무거운
   * 운동은 규칙이 이미 뺀다(prescription.ts 의 rehabEasingParts).
   */
  /* 프로그램 날은 목표 · 시간을 정할 것이 없다(그날 운동은 프로그램이 정했다) — 자동 맞춤의 까닭이 프로그램 날 글을 가리지 않게 안 부른다 */
  /* 자동 맞춤에서 오늘 시간을 고르면(2026-11-25 김민) 그 시간이 바탕 — 몸 상태로 줄이기만 하고 코치 분 · 한 주 위 끝은 안 건다 */
  const pickedMinutes = auto && (WORKOUT_MINUTES_CHOICES as readonly number[]).includes(rawMinutes) ? rawMinutes : null;
  const made =
    auto && !programToday && (!plan.halted || plan.rehab)
      ? await decideAutoSetup({
          user, facts, plan, strengthDates, pickedMinutes, custom,
          // 과거 투구를 반영한 자동 주간 칸이 부위·목표·시간을 다시 바꾸지 않도록 명시적 조정만 허용한다.
          coachMinutes: custom && coachSlot?.adjusted ? coachMinutesOf(coachSlot) : null,
          coachConditioning: custom && !!coachSlot?.adjusted && coachConditioningOf(coachSlot),
        })
      : null;
  const choice: {
    goal: string | null;
    focus: string | null;
    minutes: number;
    caution: AutoCaution[];
  } = made
    ? {
        goal: made.goal,
        focus: made.focus,
        minutes: made.minutes,
        caution: made.caution,
      }
    : {
        goal: trainingGoal,
        focus: trainingFocus,
        minutes: requestedMinutes,
        caution: [],
      };
  const routine = readArmcareRoutine(armRoutine?.plan);
  const built = buildDailyPlan({
    trace: audit?.trace,
    armUse: {
      planned: routine && !routine.off ? routine.items.map(x=>x.exerciseId) : [],
      completed: completed.map(x=>x.exerciseId),
    },
    user,
    facts,
    plan,
    library: dailyLibrary,
    /* 폼을 거쳤으면 최소한 맨몸은 들어 있다. 빈 목록이 될 일이 없다. */
    availableToday: availableEquipment,
    requestedMinutes: choice.minutes,
    trainingGoal: choice.goal,
    trainingFocus: choice.focus,
    caution: choice.caution,
    recentIds,
    sessionsAgo,
    rotationSeed,
    customHistory: custom && !programToday ? strengthDates : undefined,
    lastLowerKey: strengthDates.lower,
    lastUpperKey: strengthDates.upper,
    /* 큰 운동 고정(lib/report/pin.ts, 2026-11-23) — 근력 날 첫 칸에 같은 큰 운동을 세워 무게를 올려 가게 한다 */
    pin: true,
    neverIds: new Set([...prefs].flatMap(([id, pref]) => (pref === 'never' ? [id] : []))),
    /*
     * 고르기 점수의 재료(2판 P5-j) — 기준선 도구의 inputsOf 가 같은 칸을 같은 규칙으로 모은다. 오늘 뺀 운동은 '다시 만들기' 전 일정(before)에서
     * — 60일 셈은 두 번부터라 방금 한 번 뺀 운동을 못 잡는다. 2주 계열은 하체 · 상체 차례와 같은 조회(lastStrengthDates)에서.
     */
    score: {
      programPatterns: program.patterns,
      patternsDone14d: strengthDates.patternsDone14d,
      swappedOut,
      swappedOutToday: swappedOutOf(before?.plan),
      favoriteIds,
      recovery: evidence?.scores ?? null,
      lessIds: new Set([...prefs].flatMap(([id, pref]) => (pref === 'less' ? [id] : []))),
    },
    // 최근 운동 이력으로 인한 국소 조정은 맞춤의 finishCustom에서만 한다.
    sourceKind: auto ? intent.sourceKind
      : trainingGoal === '파워 향상' ? 'power' : trainingGoal === '컨디셔닝' ? 'recovery' : 'weight',
    workoutSignals: custom && evidence && !programToday
      ? { evidence, highPitch: heavyPitch(rawFacts.patterns.hardOutings) } : undefined,
    reduceForEffort: false,
    overrideEffort: false,
    /* 코치와 정한 오늘 운동량(개인 비서 2단계) — 코치 카드 · 다시 만들기가 보낸다. 몸 신호가 먼저다(coachVolumeDecision) */
    coachVolume: readCoachVolume(formData.get('coachVolume')),
    /*
     * "몸 상태 경고를 봤고 그래도 하겠다."
     *
     * 오늘 하루만의 결정이라 저장하지 않는다. 내일 또 같은 상황이면 경고를
     * 다시 보여주고 다시 고르게 하는 편이 맞다.
     *
     * 자동 맞춤에는 없다. 그쪽은 몸 상태에 맞춰 가고 이유를 말한다 — 그래도
     * 원하는 대로 하고 싶으면 직접 고르기에서 넘기면 된다.
     */
    override: !auto && formData.get('overrideCondition') === 'on',
    /* 오늘 상태 한 장 — 같은 facts · plan 으로 만든 것. 양 조절(본운동 세트 −1, 2판 P5-d · e)이 body · 힘듦 급증을 읽는다 */
    state,
    // 실제 프로그램은 기존 중재를 따른다. 일일 운동은 과거 투구를 제외한 오늘 상태로 결정한다.
    programToday,
    budget: programToday && programDay
      ? planBudgetOf(programDay.arbitration)
      : armOnlyBudgetOf(
          armBudget({ state }),
          custom ? lowerBudget({ asOf: facts.asOf, lastLowerKey: strengthDates.lower, program: null }) : undefined
        ),
  });

  const date = dateOnly(today);
  /*
   * 저장(2026-12-11 COACH-AUDIT-FIX 11) — 여기까지는 읽기 · 계산만 했다. write 는 받은 tx 하나로만 쓴다(코치 카드는 제 잠금 · 동의 울타리의
   * 트랜잭션, 손으로 만드는 길은 runTxOp 의 트랜잭션). 화면 다시 그리기는 커밋 뒤 after.
   */
  const write = async (tx: Prisma.TransactionClient): Promise<TodayPlanWritten> => {
    let reviewGeneratedAt: Date | undefined;
    let generatedAt: Date | null = null;
    /* 운동 중에는 다시 만들지 않는다 — 준비와 커밋 사이에 세트를 남겼으면 여기서 막는다(같은 판정을 tx 로, 세트 없이 열린 판은 지운다) */
    if (await workingOutToday(user.id, date, tx)) return { error: WORKING_OUT_ERROR };
    /* 코치 이번 주 틀을 지금 상태로 맞춘 것이 있으면 같이 저장 — 예전에는 읽는 길(currentCoachWeek)이 바로 저장했다 */
    if (!isHalted(built) && built.unavailable) return { error: built.unavailable };
    if (coach.stale) await saveWeek(user.id, coach.stale.input, {}, tx);
    if (isHalted(built)) {
      // 만들 수 없는 날. 고른 장비만 남기고 일정은 비워 둔다.
      await tx.dailyTrainingSetup.upsert({
        where: { userId_date: { userId: user.id, date } },
        update: { availableEquipment, plan: Prisma.DbNull, generatedAt: null },
        create: { userId: user.id, date, availableEquipment },
      });
    } else {
      /*
       * 그날 뺀 · 바꾼 기록은 '다시 만들기'가 지우지 않는다(P2, carrySwaps) — 지금 저장돼 있는 일정의 swaps 를 새 일정에
       * 잇는다. 뺀 운동은 새 일정에서 뒤로 간다(2판 P5-j — 오늘 뺀 것은 최근 사흘 무리처럼 맨 뒤 · 60일에 두 번 넘게 뺀 것은 점수 −2,
       * daily-plan.ts). 빼지는 않아서 대신할 것이 없으면 다시 나올 수 있다. 통증으로 멈춘 날(위 DbNull)은
       * 그날 기록이 사라진다 — 드물고 그날은 어차피 처방을 안 한다. 잇는 일정은 커밋 때 tx 로 다시 읽는다(준비 뒤에 뺀 기록도 잇게).
       */
      const now = await tx.dailyTrainingSetup.findUnique({
        where: { userId_date: { userId: user.id, date } },
        select: { plan: true },
      });
      // 운동 화면은 auto.reason을 우선한다. 통증 회피와 실제 부하 조정이 초안에 가려지지 않게 한다.
      let decision = made && built.goal === '파워 향상' && built.partialReason
        ? { ...made, reason: built.partialReason }
        : made;
      if (made && custom && !made.painSuspected) {
        const pain = facts.condition.painToday || painEasingParts(facts).length || rehabEasingParts(facts).length;
        if (pain || built.pitchBackup) {
          const reason = [built.pitchBackup ? PITCH_NOTE : '', pain ? built.theme.reason : made.reason]
            .filter(Boolean).join(' ');
          decision = { ...made, reason };
        }
      }
      const withAuto: DailyPlan = carrySwaps(
        decision ? { ...built, auto: decision } : built,
        now?.plan
      );
      /*
       * 만들 때 본 오늘 상태의 지문(P2, lib/report/plan-fingerprint.ts) — 위에서 일정을 만든 바로 그 facts 로 찍는다. 읽을 때
       * (today-data.ts)가 지금 facts 로 다시 찍어 견준다. buildDailyPlan 안이 아니라 여기서 넣는 까닭은 daily-plan.ts 주석.
       */
      const toSave: DailyPlan = {
        ...powerNamed(withAuto, auto && !programToday && intent.sourceKind === 'power'), fingerprint: fingerprintOf(facts),
        ...(programToday || !auto ? {} : {
          ...intent,
          sourceMinutes: pickedMinutes,
        }),
        ...(ownDaily && !programToday ? { ownDaily: true as const } : {}),
        ...(audit && !programToday && !built.programFallback && !built.program
          ? { decisionIndex: audit.save(library, built.picks) } : {}),
      };
      const saved = {
        availableEquipment,
        plan: toSave as unknown as Prisma.InputJsonValue,
        generatedAt: appNow(),
      };
      if (
        coach.active && auto && !custom && !programToday && !plan.halted &&
        !facts.condition.painToday && !facts.condition.rehab &&
        (intent.sourceKind === 'weight' || intent.sourceKind === 'power')
      ) reviewGeneratedAt = saved.generatedAt;
      generatedAt = saved.generatedAt;
      await tx.dailyTrainingSetup.upsert({
        where: { userId_date: { userId: user.id, date } },
        update: saved,
        create: { userId: user.id, date, ...saved },
      });
    }

    /* 코치가 쉬라고 한 날에 만들었으면 그날은 사용자 것(U38) — 코치가 그날을 다시 맞추지 않는다 */
    if (!isHalted(built)) await takeDayFromCoach(user.id, toDateKey(today), coachSlot, tx);

    /*
     * 이 조건을 앞으로도 쓰겠다고 했으면 기본값으로 굳힌다.
     *
     * 굳히지 않아도 목표는 다음에 열 때 미리 짚어져 있다 — 아래에서 늘 저장하기
     * 때문이다. 여기 체크는 '시간'을 굳히는 뜻이다.
     */
    if (!auto && formData.get('saveDefaults') === 'on') {
      await tx.user.update({
        where: { id: user.id },
        data: { dailyWorkoutMinutes: requestedMinutes },
      });
    }

    /*
     * 목표는 체크와 상관없이 늘 남긴다. 다음에 폼을 열었을 때 지난번에 고른
     * 것이 짚여 있어야 매번 처음부터 고르지 않는다. 저장해 둔 값은 기본값일
     * 뿐이고, 그날 고른 것이 일정 안에 함께 저장된다.
     */
    /*
     * 자동 맞춤이 정한 목표는 남기지 않는다 (사용자분과 정함). 고른 적 없는 목표가
     * 다음 '직접 고르기'에 짚여 있으면 헷갈린다.
     */
    if (
      !auto &&
      (trainingGoal !== user.trainingGoal || trainingFocus !== user.trainingFocus)
    ) {
      await tx.user.update({
        where: { id: user.id },
        data: { trainingGoal, trainingFocus },
      });
    }
    return reviewGeneratedAt ? { ok: true, reviewGeneratedAt }
      : { ok: true, retireOffer: { day: toDateKey(today), generatedAt } };
  };

  return {
    kind: 'ready',
    back: returnPath(formData),
    // 선택을 확정하기 전에는 쓰지 않는다. 다른 날이나 구성이 달라진 경우에는 다시 확인한다.
    notice: auto && ownDaily && !programToday && !isHalted(built) && !built.unavailable && built.partialReason
      ? {
          minutes: built.estimatedMinutes,
          reason: built.partialReason,
          key: JSON.stringify([toDateKey(today), previousIds, intent, availableEquipment, choice.minutes,
            built.estimatedMinutes, built.partialReason, built.picks.map(p => p.exerciseId)]),
        }
      : undefined,
    write,
    after: async () => {
      revalidatePath('/today');
      revalidatePath('/training');
    },
  };
}

/**
 * 자동 맞춤 — 오늘 방향(목표·시간)을 규칙 초안으로 정한다(lib/report/auto-setup.ts).
 * 2026-10-07 AI 를 뺐다(사용자) — 예전에는 이 울타리 안에서 AI 가 골랐다.
 *
 * 2판 P5-f(2026-10-12)부터 2주 기록(lastStrengthDates 의 StrengthHistory)을 통째로 받는다 — 하체 · 상체 차례와 한 주에 15분씩
 * 늘리는 시간의 위 끝(weeklyMinutesCap)이 같은 조회에서 온다. 위 끝은 자동 맞춤에만 건다 — 직접 고르기는 사람이 고른 시간 그대로다.
 */
async function decideAutoSetup({
  user,
  facts,
  plan,
  strengthDates,
  custom,
  pickedMinutes = null,
  coachMinutes = null,
  coachConditioning = false,
}: {
  user: {
    id: string;
    baselineWorkoutFreq: string | null;
    dailyWorkoutMinutes: number | null;
  };
  facts: ReportFacts;
  plan: PitchPlan;
  strengthDates: StrengthHistory;
  custom: boolean;
  /** 오늘 고른 시간 — 있으면 코치 분 · 기본 시간 대신 바탕이고 한 주 위 끝을 안 건다 */
  pickedMinutes?: number | null;
  /** 코치 칸의 분 — 있으면 저장해 둔 기본 시간 대신 이것이 바탕(넘지 않고 줄이기만) */
  coachMinutes?: number | null;
  /** 코치의 체력 날 — 몸 상태 · 고른 운동이 목표를 안 정한 근력 날이면 컨디셔닝(lib/report/auto-setup.ts) */
  coachConditioning?: boolean;
}): Promise<AutoRecord> {
  // 최근/장기 운동량의 비율 하나로 하루 전체를 컨디셔닝으로 전환하지 않는다.
  const workout = null;
  const fence = decideAutoFence({
    facts,
    plan,
    workout,
    defaultMinutes: pickedMinutes ?? coachMinutes ?? user.dailyWorkoutMinutes ?? DEFAULT_WORKOUT_MINUTES,
    lastLowerKey: strengthDates.lower,
    lastUpperKey: strengthDates.upper,
    weeklyCap: !custom || pickedMinutes != null ? null : strengthDates.weeklyMinutesCap,
    coachConditioning,
  });
  return {
    ...fence.draft,
    by: 'rules',
    rules: pickedMinutes == null && coachMinutes != null ? [`코치 계획 ${coachMinutes}분`, ...fence.rules] : fence.rules,
  };
}

/**
 * 진행 중인 근력 프로그램 줄 → 오늘 상태 한 장에 얹을 약속(day-state.ts withProgramCommitment)과 다음 일차의 동작 열쇠(program.ts
 * patternsOfProgramDay — 고정 운동을 알면 그 운동의 열쇠로). 고르기 점수(2판 P5-j)의 프로그램 항목이 읽는다. 줄이 없거나 모르는 키면
 * 약속 없음 · 빈 집합. 일정 만들기만 쓴다(예전 'use server' 파일에서 옮겨 와 내보내지 않는 것도 그대로).
 */
function programScoreInputOf(
  row: ProgramRow | null,
  library: readonly CachedExercise[]
): { commitment: ProgramCommitmentInput | null; patterns: Set<string> } {
  if (!row) return { commitment: null, patterns: new Set() };
  const plan = parseProgram(row.programKey);
  const pinned = readPinned(row.pinned);
  const byId = new Map(library.map((e) => [e.id, e]));
  return {
    commitment: {
      key: row.programKey,
      nextDay: row.nextDay,
      totalDays: plan?.totalDays ?? null,
      lastDoneDate: row.lastDoneDate
        ? row.lastDoneDate.toISOString().slice(0, 10)
        : null,
    },
    patterns: patternsOfProgramDay(plan, row.nextDay, (v) => {
      const id = pinned[v];
      return id ? byId.get(id) : undefined;
    }),
  };
}
