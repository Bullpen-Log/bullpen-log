import type { GoalFocusKey } from '@/lib/report/personalize';
import { finishCustom, type WorkoutSignals } from '@/lib/report/custom-workout';
import type { DailySource } from '@/lib/report/daily-intent';
import { isHold, directOnly } from '@/lib/report/isometric';
import { dailyExercise } from '@/lib/report/daily-roles';
import { armOptions, customSupportRules, dailyEligibility, availabilityNotice, primaryPower, missingDirection, type ArmUse } from '@/lib/report/daily-selection';
import { HIGH_ARM_FATIGUE } from '@/lib/checkin';
import { missedCore, type CoreDose } from '@/lib/report/core-roles';
import { weeklyPenalty } from '@/lib/report/weekly-balance';
import { TIRED_BELOW } from '@/lib/report/recovery';
import { isPrehab } from '@/lib/exercise-meta';
import { dailyEquipmentPool, equipmentForToday, filterByEquipment } from '@/lib/report/equipment';
import {
  filterByLevel,
  findFocus,
  findGoal,
  goalForUnchosen,
  validFocus,
} from '@/lib/report/personalize';
import { selectCandidates, easedJointsOf, type ExerciseLike } from '@/lib/report/prescription';
import {
  applyVolume,
  coachVolumeDecision,
  decideVolume,
  planPrescription,
  readPlanVolume,
  volumeForDay,
  type CoachVolume,
  type PlanVolume,
  type VolumeStateInput,
} from '@/lib/report/volume';
import {
  CONDITIONING_GOAL,
  decideTheme,
  workoutConflict,
  effectiveMinutes,
  estimateMinutes,
  finishDayTheme,
  pickForTheme,
  conditioningDay,
  painAvoidedSide,
  steerFromEmptyMain,
  steerForLowerBudget,
  competesForDay,
  LOWER_BUDGET_OVERRIDE_NOTE,
  WEEKLY_MINUTES_STEP,
  type SlotKey,
  type SteerAvoid,
  type SteerAvoidReason,
  type ThemeKey,
} from '@/lib/report/theme';
import { dayKindOf, shortenPitchesOf, shortenedMinutes } from '@/lib/engine/microcycle';
import { buildDayState, type DayState } from '@/lib/engine/day-state';
import { isArmPlyo, isHeavyLower, isLowerPower, isUpperPower, type ClassifiableExercise } from '@/lib/engine/exercise-class';
import {
  programDayText,
  programOwnsDaily,
  type ArmBudget,
  type Arbitration,
  type UpperBlock,
} from '@/lib/engine/arbiter';
import { dayLabel, type ItemRx } from '@/lib/program/program';
import {
  PLAN_REASONS_MAX,
  SCORE_KEYS,
  hasProtect,
  planReasonItemsOf,
  programNextOf,
  scoreContextOf,
  scoreOf,
  SWAPPED_MIN,
  type ExerciseScore,
  type PlanReason,
  type ScoreContext,
  type ScoreKey,
  type ScoreParts,
  type ScoredCandidate,
} from '@/lib/report/score';
import { shiftDateKey } from '@/lib/pitch-stats';
import { todayPrefsOf, type ReportFacts } from '@/lib/report/facts';
import { pinLineOf, pinsFor } from '@/lib/report/pin';
import type { PitchPlan } from '@/lib/report/plan';
import type { AutoCaution, AutoRecord } from '@/lib/report/auto-setup';
import type { PlanSwap } from '@/lib/report/plan-swaps';
import type { PlanFingerprint } from '@/lib/report/plan-fingerprint';

/**
 * 오늘의 운동 일정을 만든다.
 *
 * 예전에는 화면을 열 때마다 여기 있는 계산을 새로 했다. 그래서 만든 적도 없는
 * 일정이 늘 떠 있었고, 새로고침만 해도 내용이 바뀌었다(최근에 한 운동을 뒤로
 * 미루는 규칙 때문이다). 지금은 선수가 '만들기'를 눌렀을 때만 이 함수를 부르고,
 * 결과를 그날 하루 저장해 둔다.
 *
 * 저장하는 것은 운동 목록만이 아니라 근거까지다. 근거를 나중에 다시 계산하면,
 * 만든 뒤에 체크인을 한 날 "컨디션 3/10이라 무게 드는 운동을 뺐습니다"라고
 * 적혀 있는데 목록에는 데드리프트가 있는 상태가 된다.
 *
 * 안전은 여기서 한 번 보고, 화면에서 볼 때마다 다시 본다(app/(app)/today).
 * 만든 뒤에 통증을 입력했다면 저장된 일정이 있어도 보여주면 안 되기 때문이다.
 */

/** 저장해 두는 하루치 일정. DailyTrainingSetup.plan 에 그대로 들어간다. */
export type DailyPlan = {
  decisionIndex?: import('@/lib/training/decision-trace').DecisionIndex;
  /** 시간 자동 선택과 구별하는 원래의 운동 종류·부위. 옛 일정과 장기 프로그램에는 없다. */
  sourceKind?: DailySource;
  sourceFocus?: GoalFocusKey | null;
  /** 다시 만들기에서 사용자가 고른 값만 복원한다. null은 자동 시간이다. */
  sourceMinutes?: number | null;
  customLoadVersion?: 1;
  /** 실제 교체·제외한 운동. 예전 일정은 근거 없이 변경 내역을 추정하지 않는다. */
  loadChange?: { group: string; removedId: string; replacementId?: string };
  omitOverhead?: true;
  /** 생성 당시 투구량 때문에 가린 운동. 목록을 직접 고친 뒤에는 복원하지 않는다. */
  pitchBackup?: Pick<DailyPlan, 'picks' | 'volume' | 'pinned'>;
  /** 모양이 바뀌면 올린다. 옛 기록은 못 읽는 것으로 보고 다시 만들게 한다. */
  version: 1;
  /** 목표를 만들 수 없는 경우 저장 전에 사용자에게 사유를 돌려준다. */
  unavailable?: string;
  partialReason?: string;
  /**
   * heavyLowerAllowed 는 2판 P4 커밋 E 에서 더한 선택 칸 — 등판 창이 무거운 하체를 뺀 날에만 false 가 실린다(theme.ts finishDayTheme).
   * 없으면 든다고 읽는다(옛 줄과 같은 뜻이라 version 은 그대로 — focus 와 같은 까닭).
   */
  theme: { key: ThemeKey; label: string; reason: string; heavyLowerAllowed?: boolean };
  goal: string | null;
  /**
   * 목표 안에서 좁힌 부위. 안 좁혔으면 null 이고, 그때는 앱이 번갈아 정했다.
   *
   * 옛 기록에는 이 칸이 없다. 없으면 안 좁힌 것으로 읽으면 되므로 version 은
   * 올리지 않는다 — 올리면 이미 만들어 둔 오늘 일정이 통째로 안 읽힌다.
   */
  focus?: string | null;
  /** 오늘 체크인에서 고른 운동 종류 — 파워 / 웨이트 / 회복. 안 골랐으면 null */
  preferredWorkout?: string | null;
  /**
   * 몸 상태 경고를 넘기고 만든 날인가.
   *
   * 화면이 이 사실을 그대로 말해야 한다. 말없이 지나가면, 컨디션이 낮은 날에
   * 무거운 운동이 나온 것이 앱의 잘못처럼 보인다.
   */
  overrode?: boolean;
  /** 코치와 정한 오늘 운동량(개인 비서 2단계, lib/report/volume.ts coachVolumeDecision) — 다시 만들 때도 이어 간다(remakeFieldsOf). 옛 줄에는 없다 */
  coachVolume?: CoachVolume;
  /** 선수가 고른 운동 시간(분) */
  requestedMinutes: number;
  /** 승인한 당일 한도. 주간 원안과 다시 만들기용 sourceMinutes는 변경하지 않는다. */
  timeBudget?: number;
  /** 당일 시간만 변경하기 전의 원안. 다음 주 맞춤 운동의 시간 상한 계산에 쓴다. */
  originalMinutes?: number;
  /** 테마까지 반영해 실제로 쓴 시간(분) — 회복 데이는 줄어든다 */
  minutes: number;
  /** 이 구성의 실제 소요(분) */
  estimatedMinutes: number;
  /**
   * 오늘 할 운동.
   *
   * manual 은 사용자가 목록에서 직접 더한 것이다. 만들어 준 것과 구별해 두는
   * 이유는 안전 재확인 때문이다 — 우리가 고른 것은 몸 상태가 나빠지면 빼지만,
   * 사용자가 일부러 넣은 것은 남기고 표시만 한다. 최종 선택은 본인 몫이다.
   */
  picks: {
    exerciseId: string;
    slot: SlotKey;
    manual?: boolean;
    /** Explicitly approved order within the current training block. */
    coachOrder?: number;
    /** 시간 조정은 목표·부하 처방 다음에 이 종목의 세트 상한만 적용한다. */
    timeSetCap?: number;
    /** 오늘만 승인한 사용자 목표. 원래 추천값은 별도로 보존한다. */
    coachTarget?: {at:string; sets?:number; reps?:number; kg?:number; restSeconds?:number};
    /**
     * 고르기 점수(lib/report/score.ts, 2026-10-12 트레이닝 추천 2판 P5-j) — 이 운동의 차례를 정한 항목 값. 걸린 항목이 있을 때만 싣고(합이
     * 0 이어도 +2 · −2 처럼 걸렸으면 싣는다), 점수를 안 매긴 운동(최근 사흘 무리 — 차례가 점수로 안 바뀐다)과 직접 더한 것에는 없다.
     * 화면의 운동마다 이유 한 줄(score.ts reasonLineOf — 값만 있어도 정해 둔 글로 말한다)이 읽는다. 왜 걸렸는지(detail)는 안 싣는다 —
     * 일정 까닭(reasons)이 그날 신호를 이미 말하고, 줄마다 실으면 일정 줄이 커진다. 옛 줄에는 없으니 version 은 그대로(focus 와 같은 까닭).
     */
    score?: { total: number; parts: ScoreParts };
  }[];
  /** 무엇을 보고 이렇게 골랐는지 */
  basis: string[];
  notes: string[];
  excluded: { rule: string; count: number }[];
  equipment: {
    /** 만들 때 쓸 수 있었던 장비 */
    available: string[];
    /** 장비 때문에 뺀 개수 */
    excludedCount: number;
    /** 오늘만 좁혀 놓았는가 — 안내 문구가 달라진다 */
    narrowed: boolean;
    /** 하나만 더 있으면 가장 많이 늘어나는 것 */
    bestAddition: { name: string; unlocks: number } | null;
  };
  /** 경력에 비해 일러서 뺀 개수 */
  levelExcludedCount: number;
  /**
   * 자동 맞춤으로 만든 날에만 있다 — 목표·시간을 어떻게 정했고 왜인지
   * (lib/report/auto-setup.ts). 옛 기록과 직접 고른 날에는 없으므로 version 은
   * 그대로 둔다. (2026-10-07 전 줄에는 AI 호출 수 aiCalls 도 남아 있다 — 읽지 않는다.)
   */
  auto?: AutoRecord;
  /**
   * 그날 뺀 · 바꾼 운동의 기록(lib/report/plan-swaps.ts, 2026-10-12 트레이닝 추천 2판 P2). 일정 화면에서 뺀 것과
   * 운동 중에 뺀 · 바꾼 것(세션 판에도 같이 적힌다)이 쌓이고, '다시 만들기'가 이어 준다(carrySwaps). 옛 줄에는 없고
   * 없으면 빈 것으로 읽으니 version 은 그대로(focus 와 같은 까닭). 새로 만든 일정(buildDailyPlan)에는 넣지 않는다.
   */
  swaps?: PlanSwap[];
  /**
   * 만들 때 본 오늘 상태의 요약(lib/report/plan-fingerprint.ts, 2026-10-12 트레이닝 추천 2판 P2). 읽을 때(today-data.ts)
   * 지금 facts 로 다시 찍어 다르면 '상태가 바뀌었어요'(화면은 P6). generateTodayPlan 이 저장할 때 넣는다 — buildDailyPlan 은
   * 안 넣는다(기준선 도구 · 시험의 결과 모양을 안 흔들려고). 옛 줄에는 없고 없으면 견주지 않으니 version 은 그대로.
   */
  fingerprint?: PlanFingerprint;
  /**
   * 그날 양 조절(lib/report/volume.ts — 본운동 세트 −1 등, 2026-10-12 트레이닝 추천 2판 P5). 세트 · 횟수를 세는 자리가 모두
   * planPrescription 으로 이 칸을 읽는다(트레이닝 화면 · 홈 운동 시간 · 운동 시작 · 기록). 줄인 날에만 있고, 옛 줄에는 없고 없으면
   * 안 줄인 것으로 읽으니 version 은 그대로(focus 와 같은 까닭). 저장된 값이라 읽는 쪽이 readPlanVolume 으로 다시 본다.
   * P5-d(2026-10-12)부터 buildDailyPlan 이 넣는다 — 평소보다 낮은 컨디션 · 짧은 밤 · 근육통 '많이' 이상인 근력 날(decideVolume ·
   * volumeForDay). 운동 시작 때 세션 판에 얼고(freezePlan), 그 판에서는 자유 운동 무게를 올리지 않는다(holdsWeight).
   * P5-e(2026-10-12)부터 직접 고르기의 최근 운동 힘듦 급증도 여기 실린다(세트만 −1, intensityStep 0 — buildDailyPlan 의 reduceForEffort).
   * 2판 P5 검토(2026-10-13)부터 세트를 줄일 운동이 없는 날도 몸 신호가 걸렸고 무게를 적는 운동이 있으면 강도만 담은 조절(setDelta 0 ·
   * intensityStep −1 — 무게만 안 올림)이 실린다(volume.ts volumeForDay).
   */
  volume?: PlanVolume;
  /** 직접 고른 일정에서 선수가 확인한 한 종목의 세트 조정. 처방은 volume만 사용한다. */
  coachSetChange?: { id: string; before: number; after: number; reason?: 'pitch' | 'local'; offerRef?: string };
  /**
   * 힘듦 급증 경고를 보고 '그래도 고른 대로'를 고른 날인가(2판 P5-e, 2026-10-12). 급증 몫이 실제로 세트를 줄였을 날에만 실린다 —
   * 회복 · 보조 날 · 컨디셔닝 목표 · 다른 신호로 어차피 줄인 날은 되돌린 것이 없어 안 싣는다(overrode 와 같은 원칙: 넘긴 경고가
   * 실제로 있었을 때만). 화면이 그 사실을 말한다(이유 줄 — P5 화면 단계). 옛 줄 · 안 넘긴 날에는 없으니 version 은 그대로.
   */
  overrodeEffort?: true;
  /** 부하 물음에 '그대로'를 골라 만든 일정(2026-12-07) — 볼 때도 facts.keepLoad 로 읽는다(today-data.ts) */
  keepLoad?: true;
  /**
   * '오늘 이렇게 짰어요' — 일정 전체의 까닭 최대 3줄(score.ts planReasonItemsOf, 2판 P5-j). 양 조절의 까닭(volume.why) · 힘듦 경고를 넘긴 한 줄이
   * 먼저, 그다음 고르기 점수의 신호(뒤로 민 것은 겨룬 후보에 걸렸으면, 앞으로 당긴 것은 뽑힌 운동에 걸렸을 때만). 한 줄도 없으면 칸이 없다.
   * 점수 재료(buildDailyPlan 의 score)를 넘긴 길(앱 · 기준선)만 싣는다. 만들 때 정해 저장한다 — 지문 · 근거처럼 나중에 다시 셈하면 만든 뒤
   * 체크인을 고친 날 목록과 까닭이 어긋난다(이 파일 머리 주석). 옛 줄에는 없으니 version 은 그대로.
   *
   * 줄마다 항목 · 쪽을 같이 싣는다(score.ts PlanReason, 2판 P5 검토 2026-10-13). 저장은 그대로 두고, 보일 때(planReasonLines) 앞으로 당긴
   * 줄(+)만 지금 목록으로 다시 거른다 — 그 운동을 목록에서 빼거나(removeFromTodayPlan) 체크인을 고쳐 빠지거나 별을 떼면 '앞에 뒀어요'가
   * 거짓이 된다. 뒤로 민 줄(−)은 만들 때 이미 '걸린 운동이 하나도 안 뽑힌 날'만 실려 다시 거를 것이 없다. 2026-10-13 전(P5-j · P5-k)에
   * 저장한 줄은 글(string)뿐이라 그대로 보인다(거를 항목을 모른다 — 타입은 지금 쓰는 모양이고, 읽는 planReasonLines 가 둘 다 받는다).
   */
  reasons?: PlanReason[];
  /**
   * 오늘 고정한 큰 운동(lib/report/pin.ts, 2026-11-23) — 뽑힌 것의 id 와 알리는 한 줄. 화면은 planReasonLines 가 까닭 줄 끝에 붙인다.
   * 고정을 안 켠 날 · 고정할 운동이 없는 날에는 칸이 없다(version 그대로).
   */
  pinned?: { ids: string[]; line: string };
  /**
   * 근력 프로그램 날의 일정인가(2판 P6-3, 2026-10-13, 사용자 결정 D6) — 그날 매일 일정은 프로그램 운동 그대로라 picks 가 프로그램의 그날 운동이다
   * (buildDailyPlan 의 programToday). 읽는 쪽이 이 칸으로 가른다: 운동 시작(app/actions/workout.ts startWorkout)은 매일 판으로 열지 않고 프로그램
   * 시작에 맡긴다(매일 판으로 열면 프로그램 처방 · 일차가 빠지고 프로그램은 '다른 운동을 먼저 시작'으로 밀린다). 화면은 P6 화면 단계 몫.
   * 옛 줄 · 프로그램이 아닌 날에는 없으니 version 은 그대로(focus 와 같은 까닭).
   */
  program?: { key: string; day: number; label: string };
  /**
   * 프로그램 날로 만들려 했는데 그날 프로그램 운동이 안전 거르기에 다 걸려 매일 일정 길로 짰다(2판 P6 검토, 2026-10-13). 이 일정은 만든 그날의
   * 할 일이다 — 화면(lib/report/training-screen.ts)은 프로그램이 주인인 날에도 이 일정을 '쉬어요'로 숨기지 않고 일정 카드로 쓴다(숨기면 그날
   * 시작할 운동이 하나도 없는 화면이 됐다). 운동 시작은 매일 판으로 연다(program 칸이 없다). 그 밖의 일정에는 없다.
   */
  programFallback?: true;
  /**
   * 앱 트레이닝 탭 '오늘 뭐 할까요?'에서 직접 만든 일정이다(2026-12-14 김민 — 프로그램은 오늘 카드 밖 줄로). 프로그램이 진행 중일 때만 남긴다.
   * 이 일정이 있는 날은 근력 프로그램이 비킨다(중재 ownDaily — 차례는 그대로, 다음 날 같은 세션). 일정을 지우면 프로그램이 다시 그날 차례다.
   */
  ownDaily?: true;
};

/**
 * 오늘 근력 프로그램 날의 운동 하나(2판 P6-3) — 운동 id 와 그날 처방(프로그램 rx). 처방은 시간 셈에만 쓴다(일정 칸은 운동 id · 구간뿐).
 * 앱은 lib/program/load.ts programTodayOf 가, 기준선 도구 · 자체 시험은 programTodayExerciseOf 로 만든다.
 */
export type ProgramTodayExercise = {
  exerciseId: string;
  /** 구간 — 프로그램 판을 얼릴 때와 같은 자리(몸통 칸은 'core', 그 밖은 'main' — session-plan.ts freezeProgramExercise) */
  slot: SlotKey;
  /** 그날 세트 수(가볍게면 줄인 뒤). 모르면 null(시간을 종류 · 강도로 어림한다) */
  sets: number | null;
  reps: number | null;
  holdSeconds: number | null;
  restSeconds: number | null;
};

/**
 * 오늘 근력 프로그램 날(2판 P6-3, 사용자 결정 D6 '프로그램 진행 중이면 그날 매일 일정 = 프로그램 운동 그대로, 보조 운동은 더하지 않는다').
 * 부르는 쪽이 중재(lib/engine/arbiter.ts arbitrate 의 daily.role 'program')로 정해 넘긴다 — 판정 · 오늘 판 · 쉬는 날은 중재가 이미 봤다.
 */
export type ProgramTodayInput = {
  /** UserTrainingProgram.programKey */
  key: string;
  /** 오늘 하는(했던) 일차 */
  day: number;
  /** '1주차 · 2일차 · 밀기'(program.ts dayLabel) */
  label: string;
  /** 그날 운동 — 하는 날이면 카드 목록(뺀 칸 · 팔 아끼는 날 뺀 변형 · 대체 반영), 오늘 판이 있으면 그 판의 운동 */
  exercises: readonly ProgramTodayExercise[];
};

/**
 * 프로그램 처방 한 줄 → 일정에 넘길 운동 하나. 버티는 운동(라이브러리에 초만 적힌 것)은 횟수 대신 그 초로 — 운동 시작이 얼리는 규칙
 * (session-plan.ts freezeProgramExercise 의 isHold)과 같다. 앱(lib/program/load.ts) · 기준선 · 자체 시험이 같은 함수를 쓴다.
 */
export function programTodayExerciseOf(
  ex: { id: string; reps: number | null; holdSeconds: number | null },
  rx: Pick<ItemRx, 'slot' | 'sets' | 'reps' | 'restSeconds'>
): ProgramTodayExercise {
  const isHold = ex.holdSeconds != null && ex.reps == null;
  return {
    exerciseId: ex.id,
    slot: rx.slot === 'core' ? 'core' : 'main',
    sets: rx.sets.length,
    reps: isHold ? null : rx.reps,
    holdSeconds: isHold ? ex.holdSeconds : null,
    restSeconds: rx.restSeconds,
  };
}

/**
 * 프로그램 날의 하루(lib/program/load.ts ProgramDayView)에서 매일 일정에 넘길 그날 운동을 고른다 — 순수(2판 P6 검토, 2026-10-13: load.ts 는
 * server-only 라 시험이 이 규칙을 못 읽어 '오늘 판이 있으면 그 판'을 지워도 시험이 통과했다). load.ts programTodayOf 가 이것을 부른다.
 *
 *   중재의 매일 일정 몫이 프로그램이 아니면(programOwnsDaily 거짓)          null — 그날은 매일 일정이 예산을 지키며 짠다
 *   오늘 이 프로그램 판이 있으면(열었거나 마침)                            그 판의 운동(비면 null) — 카드 목록은 마친 뒤 다음 일차 미리보기라
 *                                                                        오늘 한 것이 아니다
 *   판정 'go' · 카드 목록이 있으면                                        카드 목록(뺀 칸 · 팔 아끼는 날 뺀 변형 · 대체 · 가볍게 반영) — 운동
 *                                                                        시작이 얼리는 것과 같다
 *   그 밖(쉬는 날 · 기다림 · 다 마침 · 목록 0)                            null
 * 화면(lib/report/training-screen.ts)은 이 값이 있을 때만 프로그램 카드를 주인으로 둔다(programWork) — 일정 만들기와 같은 판정이라, 매일 일정이
 * 짜일 날에 화면이 일정 폼을 숨기지 않는다.
 */
export function programTodayFrom(view: {
  arbitration: { daily: Pick<Arbitration['daily'], 'role'> };
  row: { programKey: string };
  plan: Parameters<typeof dayLabel>[0];
  decision: { kind: string };
  day: number;
  dayLabel: string;
  rows: readonly {
    exercise: { id: string; reps: number | null; holdSeconds: number | null };
    rx: Pick<ItemRx, 'slot' | 'sets' | 'reps' | 'restSeconds'>;
  }[];
  session: { day: number; exercises: readonly ProgramTodayExercise[] } | null;
}): ProgramTodayInput | null {
  if (!programOwnsDaily(view.arbitration.daily)) return null;
  if (view.session) {
    if (view.session.exercises.length === 0) return null;
    return {
      key: view.row.programKey,
      day: view.session.day,
      label: dayLabel(view.plan, view.session.day),
      exercises: [...view.session.exercises],
    };
  }
  if (view.decision.kind !== 'go' || view.rows.length === 0) return null;
  return {
    key: view.row.programKey,
    day: view.day,
    label: view.dayLabel,
    exercises: view.rows.map((r) => programTodayExerciseOf(r.exercise, r.rx)),
  };
}

/**
 * 중재의 예산을 매일 일정에(2판 P6-3) — 근력 프로그램이 있는 사람이면 부르는 쪽이 늘 넘긴다. 매일 일정 길(프로그램 날이 아닌 날, 프로그램 날인데 그날
 * 운동이 모두 안전 거르기에 걸린 날)에서만 읽는다. 프로그램이 없는 사람에게는 팔 예산만 넘긴다(armOnlyBudgetOf, 2판 P6 검토 — 하체는 매일 일정끼리
 * 번갈아 규칙이 이미 띄우고, 팔을 안 쓴 날은 2판 P6 전과 같은 일정이다).
 */
export type PlanBudgetInput = {
  /** 무거운 하체(exercise-class.ts isHeavyLower)를 넣어도 되는가 — 중재 lowerBudget 의 dailyHeavyLower('그래도 하기' 전 값) */
  heavyLower: boolean;
  /** 막혔을 때 한 줄(arbiter LOWER_BUDGET_TEXT — 어제 · 오늘 · 내일 프로그램 · 어제 하체) */
  lowerText: string | null;
  /** 상체로 가면 안 되는 까닭(중재 daily.upperBlockedBy) — 하체 날을 바꿀 때 상체 대신 보조 · 코어로 */
  upperBlockedBy: UpperBlock | null;
  /** 팔 플라이오(isArmPlyo)를 넣어도 되는가 — 중재 daily.armPlyo(팔 예산, '그래도 하기'로도 안 풀린다) */
  armPlyo: boolean;
};

/** 중재 결과 → 매일 일정의 예산(앱 · 기준선 · 자체 시험이 같은 함수로) */
export function planBudgetOf(a: Pick<Arbitration, 'lower' | 'daily'>): PlanBudgetInput {
  return {
    heavyLower: a.lower.dailyHeavyLower,
    lowerText: a.lower.text,
    upperBlockedBy: a.daily.upperBlockedBy,
    armPlyo: a.daily.armPlyo,
  };
}

/**
 * 근력 프로그램이 없는 날에도 어제 하체를 했다면 무거운 하체를 하루 쉰다.
 */
export function armOnlyBudgetOf(
  arm: Pick<ArmBudget, 'spent'>,
  lower?: Pick<Arbitration['lower'], 'dailyHeavyLower' | 'text'>
): PlanBudgetInput {
  return {
    heavyLower: lower?.dailyHeavyLower ?? true,
    lowerText: lower?.text ?? null,
    upperBlockedBy: arm.spent ? 'armSpent' : null,
    armPlyo: !arm.spent,
  };
}

/** 상체로 가면 안 되는 까닭(중재) → 날을 바꿀 때의 글(theme.ts SteerAvoid) */
const UPPER_BLOCK_AVOID: Record<UpperBlock, SteerAvoidReason> = {
  armSpent: 'arm',
  armFatigue: 'arm',
  upperPain: 'pain',
  upperStiff: 'stiff',
  upperRehab: 'rehab',
};

/** 하체 예산의 한 줄을 못 받았을 때(중재는 막을 때 늘 준다) */
const LOWER_BUDGET_FALLBACK_TEXT = '오늘은 무거운 하체를 쉬어요.';

/**
 * 고르기 점수의 재료 — DB 를 읽는 쪽(app/actions/training-setup.ts generateTodayPlan · 기준선 도구 inputsOf)이 모아 넘긴다(2판 P5-j).
 * 이 묶음을 넘길 때만 점수를 켠다 — 안 넘기면 차례 · 결과 모양이 예전과 글자까지 같다(자체 시험 · 다른 점검 도구의 길). 빈 묶음({})이어도
 * 켠다: 등판 · 조심할 관절 · 팔 피로는 facts 와 오늘 상태 한 장에서 읽으니 재료가 없어도 걸린다. 안 넘긴 칸은 그 항목이 꺼진다.
 */
export type PlanScoreInput = {
  /**
   * 다음 근력 프로그램 일차의 동작 열쇠(lib/program/program.ts patternsOfProgramDay). 프로그램이 진행 중인지 · 언제 마쳤는지는 오늘 상태 한
   * 장의 commitments.program 으로 읽는다(score.ts programNextOf — 그 칸이 없으면 이 집합이 있어도 꺼진다). 한 줄을 두 곳에서 읽지 않게.
   */
  programPatterns?: ReadonlySet<string>;
  /** 최근 2주에 마친 동작 계열별 날 수(patternsDoneFrom) — null 이면 '안 한 계열 +2' 가 꺼진다 */
  patternsDone14d?: ReadonlyMap<string, number> | null;
  /** 최근 60일 운동별 '바꿔서 뺀' 횟수(plan-swaps.ts swappedOutCounts — gather.ts swappedOutRecently) */
  swappedOut?: ReadonlyMap<string, number>;
  /** '다시 만들기' 전 오늘 일정에서 바꿔서 뺀 운동(plan-swaps.ts swappedOutOf) */
  swappedOutToday?: ReadonlySet<string>;
  /** 즐겨찾기한 운동(lib/favorites.ts favoriteExerciseIds) */
  favoriteIds?: ReadonlySet<string>;
  /** 부위별 회복도(lib/report/recovery.ts partRecovery — recovery-load.ts 가 읽는다). 없으면 '덜 회복된 부위 −2' 가 꺼진다 */
  recovery?: ReadonlyMap<string, number> | null;
  /** '덜 추천'으로 표시한 운동(lib/exercise-prefs.ts). 없으면 그 항목이 꺼진다 */
  lessIds?: ReadonlySet<string> | null;
};

/** 통증 등으로 일정을 만들지 않은 경우 */
export type HaltedPlan = { halted: true; reason: string | null };

export type BuildResult = DailyPlan | HaltedPlan;

export function isHalted(result: BuildResult): result is HaltedPlan {
  return 'halted' in result;
}

type UserForPlan = {
  ownedEquipment: string[];
  trainingLevel: string | null;
};

export function buildDailyPlan<T extends ExerciseLike>(input: {
  trace?: import('@/lib/training/decision-trace').Trace;
  user: UserForPlan;
  facts: ReportFacts;
  plan: PitchPlan;
  library: T[];
  /** 오늘 쓸 수 있다고 고른 장비. 안 골랐으면 null */
  availableToday: string[] | null;
  requestedMinutes: number;
  /**
   * 오늘의 훈련 목표. 일정을 만드는 폼에서 그날그날 온다.
   *
   * 예전에는 user.trainingGoal 을 읽었다. 설정에 한 번 저장해 두는 값이라,
   * '파워 향상'으로 정해둔 사람은 그 뒤 모든 날이 파워 위주가 됐다.
   * 목표는 날마다 달라지는 것이라 그날 고른 값을 받는다. 안 주면 오늘 고른 운동
   * 종류를 따른다(goalForUnchosen — 파워면 파워 향상, 그 밖에는 근력 향상).
   */
  trainingGoal?: string | null;
  /**
   * 목표 안에서 오늘 좁힌 부위. 목표와 같은 자리에서 그날그날 온다.
   *
   * 목표에 없는 값이면 무시한다(validFocus). 근력에서 '상체 당기기'를 골라
   * 두고 파워로 바꾼 채 넘어오는 일이 있다.
   */
  trainingFocus?: string | null;
  /** 최근 며칠 안에 한 운동 — 빼지는 않고 뒤로 미룬다 */
  recentIds: Set<string>;
  /** 운동별로 몇 세션 전에 했는가. 오래 안 한 것부터 내보내는 데 쓴다. */
  sessionsAgo?: Map<string, number>;
  /**
   * 아직 안 해본 운동들의 순서를 섞는 씨앗.
   *
   * 앱은 늘 '사용자 id|날짜|지금 목록…'을 넣는다(app/actions/training-setup.ts). 안 주면 날짜(facts.asOf)만 —
   * 그러면 설정이 같은 두 사람이 같은 날 같은 목록을 받으니, 시험 · 도구 밖에서는 꼭 넣는다.
   */
  rotationSeed?: string;
  customHistory?: Pick<StrengthHistory, 'source' | 'yesterdayIds'>;
  lastLowerKey: string | null;
  lastUpperKey: string | null;
  /** 몸 상태 경고를 보고도 고른 대로 받겠다고 했는가 */
  override?: boolean;
  /**
   * 최근 운동 힘듦 급증(state.load.effortSpike)이면 본운동 세트를 한 개씩 줄일지(2판 P5-e) — 직접 고르기만 참이다
   * (app/actions/training-setup.ts). 자동 맞춤은 대신 시간을 한 단계 줄이니(auto-setup.ts) 거짓 — 두 번 줄이지 않게. 급증이 아닌
   * 날은 참이어도 아무 일이 없다(급증은 여기서 오늘 상태로 다시 읽는다 — 폼이 보낸 값을 믿지 않는다).
   */
  reduceForEffort?: boolean;
  /** 코치와 정한 오늘 운동량 — 몸 신호가 먼저다(coachVolumeDecision). 안 주면 예전과 같다 */
  coachVolume?: CoachVolume | null;
  /**
   * 힘듦 급증 경고를 보고 '그래도 고른 대로'를 골랐는가(일정 만들기 폼의 overrideEffort). 급증 몫의 세트 −1 만 되돌린다 — 다른 신호
   * (평소보다 낮은 컨디션 · 짧은 밤 · 근육통)의 세트 −1 · 안전 거르기 · 테마는 그대로. reduceForEffort 가 거짓이면 뜻이 없다.
   * 오늘 하루만의 결정이라 저장하지 않는다(override 와 같은 까닭) — 되돌린 사실만 overrodeEffort 로 남는다.
   */
  overrideEffort?: boolean;
  /** 조심할 부위. 그 부위의 무거운 운동을 뺀다(자동 맞춤의 규칙 초안은 늘 비어 있다) */
  caution?: AutoCaution[];
  /**
   * 오늘 상태 한 장(lib/engine/day-state.ts 의 DayState 를 그대로 넘기면 된다) — 앱은 gatherFactsAndPlan 이 같은 facts · plan 으로 만든
   * 것을 넘긴다. 양 조절(decideVolume)이 body 와 load.effortSpike(P5-e)를 읽는다. 안 주면 facts · plan 으로 여기서 만든다(둘 다 facts
   * 만으로 정해져 넘긴 것과 같은 값 — 자체 시험이 견준다). load 가 없는 입력(시험의 손 입력)은 급증이 없는 것으로 읽는다. 안전 거르기는
   * 이 칸을 안 읽는다(facts 를 읽는다). 고르기 점수(score 를 넘긴 날, 2판 P5-j)는 outing · arm · commitments.program 을 읽는다 — 손 입력에
   * outing · arm 이 없으면 facts · plan 으로 만든 장의 것을 쓴다(같은 facts 면 같은 값). 진행 중인 프로그램은 부르는 쪽이 장에 얹어 넘긴다
   * (day-state.ts withProgramCommitment — 장을 만드는 gather.ts 는 프로그램 줄을 안 읽는다).
   */
  state?: VolumeStateInput & Partial<Pick<DayState, 'outing' | 'arm' | 'commitments'>>;
  /**
   * 고르기 점수의 재료(PlanScoreInput, 2판 P5-j). 넘기면 오늘 상태를 운동마다 작은 정수로 매겨 후보 차례를 바꾸고(theme.ts orderCandidates
   * 의 무리 안 첫째 키 — 빼지는 않는다), 뽑힌 운동에 picks[].score, 일정에 reasons 를 싣는다. 안 넘기면 예전과 글자까지 같다.
   */
  score?: PlanScoreInput;
  workoutSignals?: WorkoutSignals;
  sourceKind?: DailySource;
  /**
   * 오늘이 근력 프로그램 날이면 그날 운동(ProgramTodayInput, 2판 P6-3 · D6). 주면 매일 일정의 고르기를 건너뛰고 그 운동을 그대로 싣는다
   * (안전 거르기를 지난 것만 — 무리인 것은 빼고 알린다). 안 주면(null) 예전과 글자까지 같다.
   */
  programToday?: ProgramTodayInput | null;
  /**
   * 큰 운동 고정(lib/report/pin.ts, 2026-11-23) — 켜면 근력 날 본운동 첫 칸에 같은 큰 운동을 세우고 일정에 pinned 를 싣는다.
   * 근력 프로그램을 하는 사람(state.commitments.program)은 프로그램이 큰 운동을 맡으니 고정하지 않는다. 안 켜면 예전과 글자까지 같다.
   */
  pin?: boolean;
  /**
   * '다시 추천 안 함'으로 표시한 운동(lib/exercise-prefs.ts, 2026-11-23) — 매일 일정의 후보에서 뺀다. 근력 프로그램 날의 운동은
   * 막지 않는다(위 programToday 길은 이 칸을 안 본다 — 프로그램은 사용자가 고른 약속이다). 안 주면 예전과 같다.
   */
  neverIds?: ReadonlySet<string> | null;
  armUse?: ArmUse;
  /**
   * 중재의 하체 · 팔 예산(PlanBudgetInput, 2판 P6-3) — 프로그램이 있는 사람(매일 일정 길에서만 읽는다). 무거운 하체가 막혔으면 후보에서 빼고
   * 하체 날을 상체(되면) · 보조로 바꾼다('그래도 하기'면 그대로 두고 한 줄), 팔 예산을 다 썼으면 팔 플라이오를 뺀다('그래도 하기'로도).
   * 안 주면(null) 예전과 글자까지 같다.
   */
  budget?: PlanBudgetInput | null;
  /** 장비 하나를 더 쓸 때의 비교 생성은 다시 비교하지 않는다. */
  checkingEquipment?: boolean;
}): BuildResult {
  const {
    sourceKind,
    workoutSignals,
    user,
    facts,
    plan,
    library,
    availableToday,
    requestedMinutes,
    trainingGoal = null,
    trainingFocus = null,
    recentIds,
    sessionsAgo,
    rotationSeed,
    lastLowerKey,
    lastUpperKey,
    override = false,
    reduceForEffort = false,
    overrideEffort = false,
    coachVolume = null,
    caution = [],
    state,
    score,
    programToday = null,
    budget = null,
    pin = false,
    neverIds = null,
    armUse,
  } = input;
  /*
   * 오늘 쓸 수 있는 장비 → 경력 → 안전 순서로 거른다.
   *
   * 장비와 경력을 안전보다 앞에 두는 이유가 있다. 뒤에 두면 "안전 규칙을
   * 통과한 20개 중 18개가 장비가 없어 빠졌다" 같은 상태가 되어, 안전 필터가
   * 얼마나 걸렀는지가 실제보다 커 보인다.
   */
  const available = equipmentForToday(user.ownedEquipment, availableToday);
  const narrowed = available.length < user.ownedEquipment.length;
  const usable = dailyEquipmentPool(
    library,
    available,
    narrowed ? user.ownedEquipment : undefined
  );
  const leveled = filterByLevel(usable.pool, user.trainingLevel);
  const trace = programToday ? undefined : input.trace;
  if (trace) {
    const equipped = new Set(usable.pool.map(ex => ex.id));
    const trained = new Set(leveled.pool.map(ex => ex.id));
    for (const ex of library) {
      if (!equipped.has(ex.id)) trace.mark(ex.id, 'equipment');
      else if (!trained.has(ex.id)) trace.mark(ex.id, 'level');
    }
  }
  const picked = selectCandidates({ facts, plan, library: programToday ? leveled.pool : leveled.pool.map(dailyExercise), caution, onReject: trace?.rejected });

  if (picked.halted) {
    return { halted: true, reason: picked.haltReason };
  }

  /*
   * 근력 프로그램 날(2판 P6-3, 사용자 결정 D6) — 부르는 쪽이 중재(lib/engine/arbiter.ts)로 오늘이 프로그램 날임을 정해 그날 운동을 넘기면,
   * 매일 일정의 고르기(테마 · pickForTheme · 점수 · 양 조절)를 건너뛰고 그 운동을 그대로 싣는다. 보조 운동은 더하지 않는다(D6 원문). 안전 층은
   * 그 위다: 멈춘 날(위)은 멈추고, 오늘 몸 상태로 무리인 운동은 빼고 알린다(programDayPlan). 다 빠지면 아래 매일 일정 길로 간다 — 그날
   * 할 수 있는 프로그램 운동이 없으니 프로그램 날이 아니다(같은 안전 거르기를 지난 운동으로 짠다).
   */
  if (programToday) {
    // 프로그램이 실제로 채택될 때만 원래 프로그램의 장비·경력 집계를 사용한다.
    // 전부 제외된 경우에는 일일 추천과 동일한 조건으로 돌아간다.
    const programGear = filterByEquipment(library, available, narrowed ? user.ownedEquipment : undefined);
    const programDay = programDayPlan({
      programToday,
      facts,
      plan,
      library,
      caution,
      requestedMinutes,
      basis: picked.basis,
      equipment: {
        available,
        excludedCount: programGear.excludedCount,
        narrowed,
        bestAddition: programGear.bestAddition,
      },
      levelExcludedCount: filterByLevel(programGear.pool, user.trainingLevel).excludedCount,
    });
    if (programDay) return programDay;
  }

  /*
   * 중재의 예산(2판 P6-3) — 넘긴 날만. 무거운 하체가 막혔으면('그래도 하기'가 아니면) 후보에서 빼고, 팔 예산을 다 썼으면 팔 플라이오를
   * 뺀다('그래도 하기'로도). 이 뒤의 날 정하기 · 고르기 · 점수는 모두 이 후보(pool)로 한다 — 안전 거르기를 지난 것에서 더 빼기만 한다.
   */
  const lowerBlocked = budget != null && !budget.heavyLower;
  const dropLower = lowerBlocked && !override;
  /* 날 종류 — 등판 다음 날은 운동 날이지만 팔로 던지는 운동은 뺀다(2026-11-16, '그래도 하기'로도 안 풀린다 — 팔 예산과 같은 칸) */
  const dk = dayKindOf(facts);
  const dropArm = (budget != null && !budget.armPlyo) || dk.afterOuting;
  const dropNever = neverIds != null && neverIds.size > 0;
  const budgetPool =
    dropLower || dropArm || dropNever
      ? picked.candidates.filter((ex) => {
          const why = dropLower && isHeavyLower(ex) ? 'lowerBudget' : dropArm && isArmPlyo(ex)
            ? (dk.afterOuting ? 'nextDay' : 'armBudget') : dropNever && neverIds.has(ex.id) ? 'never' : null;
          if (why) trace?.mark(ex.id, why);
          return !why;
        })
      : picked.candidates;
  const safePool = budgetPool.filter(dailyEligibility(facts, user.trainingLevel, available, trace?.mark));
  if (trace) for (const ex of safePool) trace.mark(ex.id, 'eligible');
  // 버티기 유무가 테마, 고정 운동, 주 운동이 가능한 날의 판정을 바꾸지 않는다.
  const pool = safePool.filter(ex => !isHold(ex.id));
  const budgetExcluded: { rule: string; count: number }[] = [];
  if (safePool.length < budgetPool.length) {
    budgetExcluded.push({rule:'필수 장비·지지 자세·기술 난도', count:budgetPool.length-safePool.length});
  }
  if (dropLower) {
    const count = picked.candidates.filter(isHeavyLower).length;
    if (count > 0) budgetExcluded.push({ rule: '하체 예산 → 무거운 하체 제외', count });
  }
  if (dropArm) {
    const count = picked.candidates.filter(
      (ex) => isArmPlyo(ex) && !(dropLower && isHeavyLower(ex))
    ).length;
    if (count > 0)
      budgetExcluded.push({ rule: '팔 예산 → 팔로 던지는 파워 제외', count });
  }

  /*
   * 오늘 고른 운동 종류. 체크인을 안 한 날은 없는 것으로 본다.
   *
   * override 는 "몸 상태 경고를 봤고 그래도 하겠다"는 뜻이다. 일정을 만들 때
   * 폼에서 넘어온다 — 오늘 하루만의 결정이라 저장해 두지 않는다.
   */
  const preferredWorkout = todayPrefsOf(facts).preferredWorkout;
  /* 목표를 안 고른 날은 오늘 고른 운동 종류를 따른다(goalForUnchosen) */
  const goalName = trainingGoal ?? goalForUnchosen(preferredWorkout);
  /* 목표에 없는 부위는 여기서 걸러 둔다 — 아래로는 유효한 값만 흐른다 */
  const chosenFocus = validFocus(goalName, trainingFocus);
  const decided = decideTheme({
    facts,
    plan,
    lastLowerKey,
    lastUpperKey,
    preferredWorkout,
    custom: sourceKind == null ? undefined : sourceKind === 'custom',
    historySource: input.customHistory?.source,
    override,
    focus: chosenFocus,
  });
  /*
   * 고른 부위가 오늘의 날과 맞을 때만 쓴다. 통증 때문에 날이 바뀌면(theme.ts 의 steerAroundPain —
   * '상체 밀기'를 골랐는데 어깨가 아파 하체 날) 그 부위로 좁히면 본운동이 통째로 빈다.
   */
  const focus = findFocus(chosenFocus)?.theme === decided.key ? chosenFocus : null;
  const goal = findGoal(goalName);
  /*
   * 날을 바꿀 때 가지 않을 쪽(theme.ts SteerAvoid) — 통증 때문에 피한 쪽(steerAroundPain 이 비켜 간 쪽)이 먼저, 그다음 중재가 상체를 막은
   * 까닭(budget.upperBlockedBy — 팔을 아끼는 날 · 상체 통증 · 뻐근 · 재활, 2판 P6-3). 예산을 안 넘긴 날은 통증 쪽뿐이라 예전과 같다.
   */
  const avoid: SteerAvoid[] = [];
  const painSide = painAvoidedSide(facts);
  if (painSide) avoid.push({ side: painSide, because: 'pain' });
  if (budget?.upperBlockedBy)
    avoid.push({ side: 'upper', because: UPPER_BLOCK_AVOID[budget.upperBlockedBy] });
  /*
   * 하체 예산(2판 P6-3) — 하체 날에 들 무거운 하체가 있었는데 예산이 막으면 날을 바꾼다(theme.ts steerForLowerBudget — 상체가 되면 상체, 아니면
   * 보조 · 코어, 부위를 좁힌 날 · 컨디셔닝은 그대로 무거운 것만 빠진다). '그래도 하기'면 날도 후보도 그대로 두고 한 줄만 단다. 막을 무거운
   * 하체가 처음부터 없던 날(장비 · 안전 거르기로 이미 빠짐)은 아무것도 안 한다 — 빼지도 않은 날 날을 바꾸지 않게.
   */
  const lowerBites =
    lowerBlocked &&
    decided.key === 'lower' &&
    picked.candidates.some(
      (ex) => isHeavyLower(ex) && competesForDay('lower', goal.name, focus)(ex)
    );
  const lowerText = budget?.lowerText ?? LOWER_BUDGET_FALLBACK_TEXT;
  const budgeted = !lowerBites
    ? decided
    : override
      ? { ...decided, reason: `${decided.reason} ${LOWER_BUDGET_OVERRIDE_NOTE}` }
      : steerForLowerBudget({
          day: decided,
          candidates: pool,
          goalName: goal.name,
          focus,
          lastUpperKey,
          asOf: facts.asOf,
          avoid,
          text: lowerText,
        });
  /*
   * 근력 날인데 그쪽 본운동 후보가 0 이면 날을 바꾼다(theme.ts 의 steerFromEmptyMain — 반대쪽, 그것도 없거나 어제
   * 했으면 보조 · 코어). 후보는 안전 거르기를 지난 것만 센다. 부위를 좁힌 날은 바꾸지 않는다(focus 가 그대로 산다).
   * 가지 않을 쪽(avoid — 통증 쪽 · 중재가 상체를 막은 까닭)으로는 되돌아가지 않는다 — 그때는 보조 · 코어.
   */
  const theme = steerFromEmptyMain({
    day: budgeted,
    candidates: pool,
    goalName: goal.name,
    focus,
    lastLowerKey,
    lastUpperKey,
    asOf: facts.asOf,
    avoid,
  });
  /*
   * 쓸 시간 — 회복 날은 effectiveMinutes 가 줄이고, 그 밖의 날은 날 종류의 shorten(등판 다음 날 · 구원 '어제 실전 강도로 20구 넘게',
   * 2판 P4 커밋 E · 2026-11-16)일 때 × 0.75 · 바닥 30분. 회복 날은 이미 줄였으니 두 번 줄이지 않는다. 고르기 전에 정해야 구성이 그 시간에 맞는다.
   */
  const baseMinutes = effectiveMinutes(theme.key, requestedMinutes);
  const shorten = theme.key !== 'recovery' && dk.shorten;
  const minutes = shorten ? shortenedMinutes(baseMinutes) : baseMinutes;

  /*
   * 오늘 상태 한 장 — 양 조절(아래)과 고르기 점수가 같이 읽는다. 안 넘겼으면 facts · plan 으로 만든다(넘긴 것과 같은 값).
   */
  const dayState = state ?? buildDayState({ facts, plan });
  /*
   * 고르기 점수(2판 P5-j, lib/report/score.ts) — score 를 넘긴 날만. 오늘 상태(다음 등판 · 조심할 관절 · 팔 피로)와 부르는 쪽이 모은 기록
   * (프로그램 · 2주 계열 · 뺀 운동 · 즐겨찾기)으로 운동마다 작은 정수를 매겨 후보 차례만 바꾼다(theme.ts orderCandidates 의 무리 안 첫째 키).
   * 빼지 않는다 — 빼는 것은 위 안전 거르기(selectCandidates)의 몫이라 점수가 틀려도 위험한 운동이 안 들어온다.
   * 테마는 날을 다 정한 뒤의 것(위 theme.key — 고르기도 이것으로 한다)이라 점수는 테마 · 시간을 안 바꾼다. 조심할 관절은 안전 거르기와 같은
   * 함수(easedJointsOf)에 같은 caution 을 넣어 읽는다. 점수는 운동마다 한 번만 센다(scoreFor) — 차례 · 뽑힌 운동 · 일정 까닭이 같은 값을 본다.
   */
  let scoreCtx: ScoreContext | null = null;
  if (score) {
    const fallback =
      dayState.outing && dayState.arm ? null : buildDayState({ facts, plan });
    scoreCtx = scoreContextOf({
      theme: theme.key,
      facts,
      state: {
        outing: dayState.outing ?? fallback!.outing,
        arm: dayState.arm ?? fallback!.arm,
      },
      caution,
      programNext: programNextOf({
        commitment: dayState.commitments?.program,
        patterns: score.programPatterns ?? new Set<string>(),
      }),
      patternsDone14d: score.patternsDone14d ?? null,
      swappedOut: score.swappedOut,
      swappedOutToday: score.swappedOutToday,
      favoriteIds: score.favoriteIds,
      recovery: score.recovery ?? null,
      lessIds: score.lessIds ?? null,
    });
  }
  const scores = new Map<string, ExerciseScore>();
  const scoreFor = (ex: T, ctx: ScoreContext): ExerciseScore => {
    let s = scores.get(ex.id);
    if (!s) {
      s = scoreOf(ex, ctx);
      scores.set(ex.id, s);
    }
    return s;
  };
  /*
   * 오늘 뺀 운동('다시 만들기' 전 일정에서 바꿔서 뺀 것)은 최근 사흘 무리처럼 맨 뒤로 보낸다. 점수(−3)만으로는 무리 안 차례만 바뀌어, 그
   * 무리에 혼자 있으면(오래 안 한 것 무리의 하나뿐인 운동 — 번갈아 내기가 맨 앞에 세운다) 방금 뺀 운동이 다시 첫 칸에 나왔다(자체 시험
   * '[2판 P5] 일정에 점수 · 이유' (다) — 30번 중 8번). 빼지는 않는다 — 대신할 것이 없으면 다시 들 수 있고, 그때는 −3 이 실려 까닭이 남는다.
   * 차례는 이 규칙이 정했지만 '오늘 뺀 운동은 뒤로 뒀어요'는 참이라 점수(scores)에는 넣는다(아래 pickForTheme 뒤).
   */
  const swappedToday =
    scoreCtx && score?.swappedOutToday ? score.swappedOutToday : new Set<string>();
  const orderRecentIds =
    swappedToday.size > 0 ? new Set([...recentIds, ...swappedToday]) : recentIds;

  const pins =
    pin && !dayState.commitments?.program
      ? pinsFor({
          theme: theme.key,
          dateKey: facts.asOf,
          usable: leveled.pool,
          pool,
          skipIds: orderRecentIds,
          swappedOut: score?.swappedOut,
          lessIds: score?.lessIds,
          age: facts.profile.age,
          level: user.trainingLevel,
        })
      : null;

  // 운동 시간을 줄인 날, 통증·등판·피로 신호가 있는 날에는 코어 분량을 늘리지 않는다.
  const checkin = facts.condition.today;
  const protectedDay =
    !checkin || plan.halted || facts.condition.painToday || facts.condition.rehab != null ||
    easedJointsOf(facts, caution).length > 0 || (checkin.armFatigue ?? 0) >= HIGH_ARM_FATIGUE ||
    dk.shorten || dropArm || lowerBlocked || (dk.rule !== 'none' && dk.rule !== 'outingFar') ||
    facts.load.zone === 'caution' || facts.load.zone === 'danger' || facts.keepLoad === true ||
    (score?.recovery?.get('코어') ?? 100) < TIRED_BELOW ||
    decideVolume(dayState, { reduceForEffort: true }) != null || coachVolume === 'lighter';
  const extraCore = (sourceKind == null || sourceKind === 'custom') && !protectedDay && goal.name === '근력 향상' && minutes === 90 &&
    (facts.profile.age ?? 0) >= 18 && (user.trainingLevel === '중급' || user.trainingLevel === '상급') &&
    checkin.condition >= 8 && !dayState.commitments?.program && missedCore(library, sessionsAgo);
  const coreDose: CoreDose = protectedDay ? 'protect' : extraCore ? 'extra' : 'normal';
  // 회복도와 별도인 7일 편중은 맞춤 근력 후보의 같은 우선순위 안에서만 쓴다.
  const week = sourceKind === 'custom' && goal.name === '근력 향상' && !programToday &&
    !facts.condition.painToday && !facts.condition.rehab ? workoutSignals?.evidence.week : undefined;
  const repeated = new Set([...score?.swappedOut ?? []].filter(([, n]) => n >= SWAPPED_MIN).map(([id]) => id));
  const prescribe = (ex: T) => planPrescription(ex, { goal: goal.name });
  const themed = pickForTheme({
    onChoice: trace?.choose,
    preference: repeated.size ? { repeated, less: score?.lessIds, today: swappedToday } : undefined,
    coreDose,
    customSupport: sourceKind === 'custom' && !programToday
      ? customSupportRules(facts, input.customHistory?.yesterdayIds) : undefined,
    arms: armOptions(facts, armUse, dropArm || dk.shorten || plan.halted ||
      (dk.rule !== 'none' && dk.rule !== 'outingFar') ||
      easedJointsOf(facts, caution).some(x => ['shoulder','elbow','wrist'].includes(x.key))),
    /*
     * 목표에 맞춘 횟수로 시간을 센다 — 화면 · 운동 화면도 같은 값을 쓴다(처방 한 길, lib/report/volume.ts planPrescription).
     * 양 조절(volume)은 여기 일부러 안 넘긴다 — 고르는 목록은 줄이지 않은 날과 같아야 한다. 줄인 세트만큼 남는 시간을
     * 시간 채우기가 다른 운동으로 메우면 양을 줄인 뜻이 사라진다(줄인 날의 시간은 고른 뒤에 다시 센다 — 2판 P5).
     */
    candidates: pool.map(prescribe),
    // 성인용 시작량. 명시적으로 선택한 운동이나 프로그램은 변경하지 않는다.
    holds: programToday || (facts.profile.age ?? 0) < 18 ? [] : safePool.filter(ex =>
      isHold(ex.id) && !directOnly(ex.id) && !swappedToday.has(ex.id) &&
      !repeated.has(ex.id) && !score?.lessIds?.has(ex.id)
    ).map(prescribe),
    theme: theme.key,
    minutes,
    // 만드는 시점에는 아직 아무것도 안 했다.
    doneIds: new Set<string>(),
    recentIds: orderRecentIds,
    sessionsAgo,
    /*
     * 보강 칸은 가장 최근 세션에 한 것을 다시 안 고른다(theme.ts lastSessionIds). 세션 번호는 운동한 날을 최근 순으로 센 것이라
     * (gather.ts exerciseSessionsAgo) 오늘 아직 안 했으면 바로 앞 세션이 0 이다 — 그래서 1 이 아니라 가장 작은 번호.
     */
    lastSessionIds: lastSessionIdsOf(sessionsAgo),
    rotationSeed: rotationSeed ?? facts.asOf,
    preferredParts: todayPrefsOf(facts).preferredParts,
    preferredWorkout,
    goal: goal.name,
    focus,
    /*
     * 점수는 차례만 바꾼다(빼지 않음). 최근 사흘 무리는 orderCandidates 가 점수를 안 매긴다 — 그래서 scores 에 남는 것은 점수로 차례가 정해진
     * 후보(와 아래에서 더하는 오늘 뺀 운동)뿐이고, 뽑힌 운동의 score · 일정 까닭도 그것만 읽는다(점수로 안 움직인 운동을 '뒤로 · 앞에
     * 뒀어요'라고 말하지 않게).
     */
    ...(scoreCtx ? { scoreOf: (ex: T) => scoreFor(ex, scoreCtx).total - weeklyPenalty(ex.id, week) } : {}),
    ...(pins ? { pinnedIds: pins.ids } : {}),
  });
  if (scoreCtx) {
    for (const ex of pool) {
      if (swappedToday.has(ex.id) && !recentIds.has(ex.id)) scoreFor(ex, scoreCtx);
    }
  }

  /*
   * 근력 날인데 목표가 컨디셔닝이면 이름과 이유를 목록에 맞춘다 — 무게 드는
   * 운동이 하나도 없는데 '하체 스트렝스 데이'라고 적혀 있으면 안 된다. 이유는
   * 실제로 뽑힌 구간으로 적는다 — 유산소는 영상이 있는 날에만 들어간다.
   */
  const main = themed.picks.filter(p=>p.slot==='main').map(p=>p.exercise);
  const unavailable = availabilityNotice(main,theme.key,goal.name,focus);
  const missing = missingDirection(main,theme.key,goal.name,focus);
  const shortMain = (theme.key === 'upper' || theme.key === 'lower') &&
    goal.name === '근력 향상' && themed.estimatedMinutes < minutes * 0.75;
  const drillsOnly = goal.name === '파워 향상' && main.some(ex => ex.category === '파워') && !main.some(primaryPower);
  const partialReason = unavailable ? undefined : drillsOnly
    ? '지금 조건에선 파워 준비 동작만 할 수 있어요. 장비나 운동 부위를 바꿔 보세요.'
    : missing
    ? `지금 조건에서 ${missing} 운동을 넣지 못했어요. 가능한 운동만 진행하거나 장비를 추가해 보세요.`
    : shortMain ? '가능한 운동만 담아 시간이 짧아졌어요. 그대로 진행하거나 장비를 추가해 보세요.' : undefined;
  if (unavailable) {
    themed.picks = [];
    themed.estimatedMinutes = 0;
    themed.notes = [unavailable];
  } else if (partialReason) themed.notes.unshift(partialReason);
  const conditioning = goal.name === CONDITIONING_GOAL;
  /*
   * 날을 다 정한 뒤 표시를 붙인다(theme.ts finishDayTheme — 등판 창의 하체 날 한 줄 · 짧게 한 줄 · heavyLowerAllowed). 날을 바꾸는 함수가
   * 테마를 새로 만들어도 빠지지 않게 마지막에 한 번(2판 P4 커밋 E).
   */
  const shownTheme = finishDayTheme(
    conditioning
      ? conditioningDay(
          theme,
          facts,
          themed.picks.map((p) => p.slot)
        )
      : theme,
    dk,
    {
      conditioning,
      shortened:
        shorten && minutes < baseMinutes
          ? { pitches: shortenPitchesOf(dk), minutes }
          : null,
    }
  );

  /*
   * 양 조절(2판 P5-d, lib/report/volume.ts) — 평소보다 낮은 컨디션 · 짧은 밤 · 근육통 '많이' 이상인 근력 날, 본운동 세트를 한 개씩.
   * 고른 뒤에 댄다: 고르는 목록은 줄이지 않은 날과 같다(위 pickForTheme 주석). 실제로 줄어든 운동이 있을 때만 싣고, 그날 시간은
   * 줄인 세트로 다시 센다(처방 한 길 — 화면 · 홈 시간이 같은 값을 낸다). 걸린 날만 칸이 생겨 안 걸린 날의 일정은 글자 그대로다.
   *
   * 힘듦 급증(P5-e)은 reduceForEffort 일 때만 신호가 되고, '그래도 고른 대로'(overrideEffort)면 그 신호만 끈다. 되돌린 사실은 급증
   * 몫이 실제로 세트를 줄였을 날에만 남긴다 — 급증을 켠 판정으로는 줄고 끈 판정으로는 안 주는 날(다른 신호로 어차피 줄인 날은
   * 되돌린 것이 없다).
   */
  const volumeOf = (withEffort: boolean, record = false) => {
    const decision = coachVolumeDecision(decideVolume(dayState, { reduceForEffort: withEffort }), coachVolume);
    const applied = volumeForDay({
      decision,
      themeKey: shownTheme.key,
      conditioning,
      exercises: themed.picks.map((p) => p.exercise),
    });
    if (record && decision && applied) trace?.signals(decision.signals);
    return applied;
  };
  /* 부하 물음에 '그대로'(facts.keepLoad)면 힘듦 급증으로는 세트를 안 줄인다 — 다른 신호(컨디션 · 잠 · 근육통)는 그대로 */
  const volume = volumeOf(reduceForEffort && !overrideEffort && facts.keepLoad !== true, true);
  const overrodeEffort =
    reduceForEffort && overrideEffort && volume == null && volumeOf(true) != null;
  const estimatedMinutes = volume
    ? Math.round(
        themed.picks.reduce(
          (sum, p) => sum + estimateMinutes(applyVolume(p.exercise, volume)),
          0
        )
      )
    : themed.estimatedMinutes;

  /*
   * 일정 까닭(score.ts planReasonItemsOf) — 양 조절 · 힘듦 넘김 줄 먼저, 그다음 점수 신호. 그날 구간을 두고 겨룬 후보만 넘기고(competesForDay —
   * 상체 날에 하체 점프의 '뒤로'를 말하지 않게), 그중 점수를 매긴 것만 센다(scores — 최근 사흘 무리는 빠진다).
   */
  const pickedIds = new Set(themed.picks.map((p) => p.exercise.id));
  const competes = competesForDay(theme.key, goal.name, focus);
  trace?.order(orderRecentIds, pool.filter(ex => !competes(ex)).map(ex => ex.id));
  const scored: ScoredCandidate[] = scoreCtx
    ? pool.flatMap((ex) => {
        const s = scores.get(ex.id);
        return s && competes(ex) ? [{ score: s, picked: pickedIds.has(ex.id) }] : [];
      })
    : [];
  const reasons = scoreCtx ? planReasonItemsOf({ scored, volume, overrodeEffort }) : [];
  const pickScoreOf = (id: string) => {
    const s = scores.get(id);
    return s && Object.keys(s.parts).length > 0
      ? { score: { total: s.total, parts: s.parts } }
      : {};
  };

  const actualPins = pins?.ids.flatMap(id => main.find(ex => ex.id === id) ?? []) ?? [];
  const daily: DailyPlan = {
    version: 1,
    ...(unavailable ? { unavailable } : {}),
    ...(partialReason ? { partialReason } : {}),
    theme: {
      key: shownTheme.key,
      label: shownTheme.label,
      reason: shownTheme.reason,
      ...(shownTheme.heavyLowerAllowed === false ? { heavyLowerAllowed: false } : {}),
    },
    goal: goal.name,
    focus,
    preferredWorkout,
    ...(coachVolume ? { coachVolume } : {}),
    /** 몸 상태 경고를 넘기고 만든 날인가. 화면이 그 사실을 그대로 말한다. */
    overrode: override && workoutConflict({ facts, preferredWorkout }) != null,
    requestedMinutes,
    minutes,
    estimatedMinutes,
    picks: themed.picks.map((p) => ({
      exerciseId: p.exercise.id,
      slot: p.slot,
      ...pickScoreOf(p.exercise.id),
    })),
    basis: picked.basis,
    notes: themed.notes,
    excluded:
      budgetExcluded.length > 0
        ? [...picked.excluded, ...budgetExcluded]
        : picked.excluded,
    equipment: {
      available,
      excludedCount: usable.excludedCount,
      narrowed,
      bestAddition: usable.bestAddition,
    },
    levelExcludedCount: leveled.excludedCount,
    ...(volume ? { volume } : {}),
    ...(overrodeEffort ? { overrodeEffort: true as const } : {}),
    ...(reasons.length > 0 ? { reasons } : {}),
    /* 실제로 뽑힌 고정 운동만 — 시간이 모자라 못 든 날은 알리지 않는다 */
    ...(pins && actualPins.length && !unavailable
      ? { pinned: {
          ids: actualPins.map(ex => ex.id),
          line: actualPins.length === pins.ids.length
            ? pins.line
            : pinLineOf(theme.key, actualPins.map(ex => ex.title)),
        } }
      : {}),
    /* 프로그램 날이었는데 그날 프로그램 운동이 다 빠져 매일 일정으로 짰다 — 화면이 이 일정을 일정 카드로 쓴다(DailyPlan.programFallback) */
    ...(programToday ? { programFallback: true as const } : {}),
  };
  // 파워는 시간만 맞추려고 비슷한 운동을 더 넣지 않는다. 실제로 본운동을 늘릴 수 있는 장비만 제안한다.
  if (!input.checkingEquipment && !programToday && !daily.unavailable && !drillsOnly &&
      goal.name === '파워 향상' && (theme.key === 'upper' || theme.key === 'lower') &&
      estimatedMinutes < minutes * 0.75) {
    let hint = '';
    const equipment = theme.key === 'upper'
      ? ['메디신볼', '덤벨', '철봉', '밴드', '벤치']
      : ['박스', '덤벨', '케틀벨', '메디신볼'];
    if (!facts.condition.painToday && !facts.condition.rehab && !volume && !shorten) {
      const availableIds = new Set(usable.pool.map(ex => ex.id));
      for (const gear of equipment) {
        if (available.includes(gear)) continue;
        // Equipment hints are counterfactual plans, not evidence about the saved workout.
        const trial = buildDailyPlan({ ...input, trace: undefined, availableToday: [...available, gear], checkingEquipment: true });
        if (isHalted(trial) || trial.unavailable || trial.goal !== daily.goal || trial.theme.key !== daily.theme.key ||
            trial.estimatedMinutes <= estimatedMinutes) continue;
        const extra = trial.picks.filter(p => p.slot === 'main');
        if (extra.length > main.length && extra.some(p => !availableIds.has(p.exerciseId))) {
          hint = ` ${gear}도 쓸 수 있다면 본운동을 더 넣을 수 있어요.`;
          break;
        }
      }
    }
    daily.partialReason = `지금 조건에서 가능한 파워 운동은 약 ${estimatedMinutes}분이에요.${hint}`;
    daily.notes.unshift(daily.partialReason);
  }
  if (sourceKind !== 'custom' || !workoutSignals) return daily;
  // 같은 후보·순환·시간·안전 조건으로만 비교한다. 신호를 빼므로 재검사가 재귀하지 않는다.
  const result = finishCustom(daily, safePool, workoutSignals, facts, armUse, () => {
    const base = buildDailyPlan({
      ...input,
      trace: undefined,
      workoutSignals: undefined,
      score: score ? { ...score, recovery: null } : undefined,
    });
    return isHalted(base) ? null : base;
  });
  // A load recheck can restore the alternate plan (including its theme object).
  // The original ordering is not evidence for picks from that independent run.
  if (result.theme !== daily.theme) trace?.discardRanking();
  return result;
}

/**
 * 근력 프로그램 날의 일정(2판 P6-3, D6) — 그날 프로그램 운동 그대로. buildDailyPlan 이 멈춘 날을 거른 뒤에 부른다.
 *
 * 안전 층(selectCandidates)의 부위 규칙(partsOnly — 근력 프로그램 카드 · 운동 시작과 같은 거르기)을 지난 운동만 싣는다 — 오늘 아픈 부위로
 * 무리인 프로그램 운동은 빼고 이유 글에 몇 개를 뺐는지 적는다. 2판 P6 검토(2026-10-13) 전에는 몸 전체 규칙까지(전체 거르기) 걸러 '무리인
 * 운동 N개는 뺐어요'라고 적었는데, 운동 시작(app/actions/workout.ts → startProgramWorkout)은 카드 목록(partsOnly)을 그대로 얼려 뺀 운동이
 * 실제 판에 다시 들었다 — 일정(지문 · 상태 바뀜 띠 · 캘린더의 재료)이 실제로 한 것과 다른 기록이 됐다. 날 · 나이 · 몸 전체 규칙(등판 창 ·
 * 부하 구간 · 성장기 · 컨디션 …)은 프로그램 판정이 스스로 쉬거나 칸을 가볍게 한다(decideToday — 등판 창도 2판 P6 검토부터 큰 하체를 가볍게).
 * 그래서 이 목록은 프로그램이 실제로 할 것과 같다(같은 날 일정 picks ⊆ 운동 시작이 얼리는 운동, 자체 시험이 본다). 장비 · 경력으로는
 * 거르지 않는다: 프로그램이 가진 장비 · 경력으로 고정한 운동이다. 하나도 안 남으면 null(부르는 쪽이 매일 일정 길로 — 그 일정에는
 * programFallback 표시가 붙는다, buildDailyPlan).
 *
 * 날 이름은 '프로그램 · {그날 이름}'(프로그램 판을 얼릴 때의 이름과 같다), 날 열쇠는 남은 운동의 카테고리로 — 하체 스트렝스가 있으면 'lower',
 * 상체 스트렝스만 있으면 'upper', 둘 다 없으면 'assist'. 마친 기록이 없는 날에도 하체 · 상체 차례(strengthDatesFrom 의 계획 쪽)가 그날을
 * 완료 기록과 같은 쪽으로 세게 하려고 — 완료 기록의 쪽도 카테고리로 센다(하체를 먼저 본다 — 무거운 하체 48시간이 더 엄한 쪽이라).
 * 목표는 없다(null — 처방은 프로그램이 정한다), 시간은 프로그램 처방으로 센다(estimateMinutes). 점수 · 양 조절 · 이유 줄은 없다 — 매일 일정이
 * 고른 것이 아니다. 같은 운동이 두 번 오면 한 번만.
 */
function programDayPlan<T extends ExerciseLike>({
  programToday,
  facts,
  plan,
  library,
  caution,
  requestedMinutes,
  basis,
  equipment,
  levelExcludedCount,
}: {
  programToday: ProgramTodayInput;
  facts: ReportFacts;
  plan: PitchPlan;
  library: T[];
  caution: AutoCaution[];
  requestedMinutes: number;
  basis: string[];
  equipment: DailyPlan['equipment'];
  levelExcludedCount: number;
}): DailyPlan | null {
  const byId = new Map(library.map((ex) => [ex.id, ex]));
  const safeIds = new Set(
    selectCandidates({ facts, plan, library, caution, partsOnly: true }).candidates.map(
      (ex) => ex.id
    )
  );
  const seen = new Set<string>();
  const kept: { item: ProgramTodayExercise; ex: T }[] = [];
  let dropped = 0;
  for (const item of programToday.exercises) {
    const ex = byId.get(item.exerciseId);
    if (!ex || seen.has(ex.id)) continue;
    seen.add(ex.id);
    if (safeIds.has(ex.id)) kept.push({ item, ex });
    else dropped++;
  }
  if (kept.length === 0) return null;

  const categories = new Set(kept.map((k) => k.ex.category));
  const key: ThemeKey = categories.has('하체 스트렝스')
    ? 'lower'
    : categories.has('상체 스트렝스')
      ? 'upper'
      : 'assist';
  const reason =
    programDayText(programToday.label) +
    (dropped > 0 ? ` 오늘 몸 상태로 무리인 운동 ${dropped}개는 뺐어요.` : '');
  const estimatedMinutes = Math.round(
    kept.reduce((sum, { item, ex }) => {
      const perSide = (ex as T & { perSide?: boolean }).perSide === true;
      return (
        sum +
        estimateMinutes({
          category: ex.category,
          intensity: ex.intensity,
          sets: item.sets,
          reps: item.reps,
          holdSeconds: item.holdSeconds,
          restSeconds: item.restSeconds,
          perSide,
        })
      );
    }, 0)
  );
  /*
   * 등판 창 날 표시 — 다른 날과 같은 칸(finishDayTheme 의 heavyLowerAllowed). 프로그램 날은 빼지 않고 판정이 큰 하체를 가볍게 한다(decideToday
   * outingSoon, 2판 P6 검토) — 칸은 '무거운 하체를 들 날이 아니다'라는 날의 표시로 그대로 둔다.
   */
  const heavyLowerAllowed = dayKindOf(facts).heavyLowerAllowed;
  return {
    version: 1,
    theme: {
      key,
      label: `프로그램 · ${programToday.label}`,
      reason,
      ...(heavyLowerAllowed ? {} : { heavyLowerAllowed: false }),
    },
    goal: null,
    focus: null,
    preferredWorkout: todayPrefsOf(facts).preferredWorkout,
    requestedMinutes,
    minutes: requestedMinutes,
    estimatedMinutes,
    picks: kept.map(({ item }) => ({ exerciseId: item.exerciseId, slot: item.slot })),
    basis,
    notes: [],
    excluded:
      dropped > 0
        ? [{ rule: '오늘 몸 상태 → 근력 프로그램 운동 제외', count: dropped }]
        : [],
    equipment,
    levelExcludedCount,
    program: {
      key: programToday.key,
      day: programToday.day,
      label: programToday.label,
    },
  };
}

/**
 * 저장해 둔 일정을 읽는다. 모양이 다르면 없는 것으로 본다.
 *
 * 옛 기록을 억지로 읽으려 하면 화면 곳곳에서 값이 비어 터진다. 다시 만들라고
 * 하는 편이 낫다 — 만드는 데 드는 것은 버튼 한 번이다.
 */
export function readDailyPlan(value: unknown): DailyPlan | null {
  if (!value || typeof value !== 'object') return null;
  const plan = value as Partial<DailyPlan>;
  if (plan.version !== 1 || !Array.isArray(plan.picks)) return null;
  return plan as DailyPlan;
}

/**
 * 트레이닝 화면의 '오늘 이렇게 짰어요' 줄 — 저장한 일정 까닭(reasons, 2판 P5-j)을 읽는다(2판 P5-k, 2026-10-13).
 *
 * 저장된 JSON 이라 글이 아닌 것 · 빈 글은 버리고 PLAN_REASONS_MAX 줄까지만. reasons 칸이 없는 줄은 점수 재료 없이 만든 일정(P5-j 전)이다 —
 * 그래도 양 조절 · 힘듦 넘김(P5-d · P5-e 부터 저장)은 했을 수 있어, 같은 함수(planReasonItemsOf)에 점수 없이 넣어 그 머리 줄만 만든다(세트를
 * 줄여 놓고 말이 없으면 '왜 줄었지'가 된다). 점수 신호는 다시 셈하지 않는다 — 만든 뒤 체크인을 고친 날 목록과 까닭이 어긋난다(reasons 주석).
 *
 * 앞으로 당긴 줄(sign +1)만 지금 목록으로 거른다(2판 P5 검토, 2026-10-13) — 지금 보이는 줄(shown — 화면이 안전 재확인으로 뺀 것 · 목록에서
 * 뺀 것은 없다, 안 주면 저장한 picks) 가운데 저장한 점수에 그 항목이 '+'로 걸린 운동이 하나라도 있을 때만 남긴다. 즐겨찾기 줄은 그 운동에
 * 지금 별이 있을 때만(favoriteIds — 운동 줄의 pickReasonLineOf 와 같은 원칙, 안 주면 별을 안 본다). 지키는 항목의 '−'가 함께 저장된 운동
 * (검토 전 일정)은 세지 않는다 — 운동 줄도 그런 운동엔 이유를 안 단다. 글만 저장한 옛 줄(string)은 거를 항목을 몰라 그대로 둔다.
 */
export function planReasonLines(
  plan: Pick<DailyPlan, 'reasons' | 'volume' | 'overrodeEffort' | 'pinned' | 'partialReason'> & {
    picks?: readonly ReasonPick[];
  },
  {
    shown,
    favoriteIds,
  }: { shown?: readonly ReasonPick[]; favoriteIds?: ReadonlySet<string> } = {}
): string[] {
  /*
   * 고정한 큰 운동의 한 줄(pin.ts)은 까닭 줄 끝에, 자리가 남을 때만 — 그날 몸 상태를 말하는 줄이 먼저다. 그 운동이 지금 목록에 없으면
   * (바꾸거나 뺀 날) 말하지 않는다. 저장된 JSON 이라 모양을 본다.
   */
  const withPin = (lines: string[]): string[] => {
    if (typeof plan.partialReason === 'string') lines=[plan.partialReason,...lines].slice(0,PLAN_REASONS_MAX);
    const pinned = plan.pinned;
    if (!pinned || typeof pinned.line !== 'string' || !Array.isArray(pinned.ids)) return lines;
    const list = shown ?? plan.picks;
    if (list && !list.some((p) => pinned.ids.includes(p.exerciseId))) return lines;
    return lines.length < PLAN_REASONS_MAX ? [...lines, pinned.line] : lines;
  };
  // 나중에 한 종목만 조정한 경우 기존 이유보다 앞에 둔다. 그 종목을 뺐다면 이유도 숨긴다.
  const volume = readPlanVolume(plan.volume);
  const target = volume?.exerciseId;
  const visibleVolume = target && !(shown ?? plan.picks)?.some((p) => p.exerciseId === target)
    ? null : volume;
  if (Array.isArray(plan.reasons)) {
    const now = shown ?? plan.picks ?? [];
    const stillAhead = (key: ScoreKey) =>
      now.some((p) => {
        const parts = p.score?.parts;
        if (!parts || typeof parts !== 'object' || hasProtect(parts)) return false;
        const v = parts[key];
        return (
          typeof v === 'number' &&
          v > 0 &&
          (key !== 'favorite' || !favoriteIds || favoriteIds.has(p.exerciseId))
        );
      });
    const out: string[] = visibleVolume?.exerciseId ? [visibleVolume.why] : [];
    for (const raw of plan.reasons as unknown[]) {
      const line: Partial<PlanReason> | null =
        typeof raw === 'string'
          ? { text: raw }
          : raw && typeof raw === 'object'
            ? (raw as Partial<PlanReason>)
            : null;
      if (!line || typeof line.text !== 'string' || line.text.trim() === '') continue;
      if (
        line.sign === 1 &&
        typeof line.key === 'string' &&
        SCORE_KEYS.includes(line.key) &&
        !stillAhead(line.key)
      )
        continue;
      out.push(line.text);
    }
    return withPin(out.slice(0, PLAN_REASONS_MAX));
  }
  return withPin(
    planReasonItemsOf({
      scored: [],
      volume: visibleVolume,
      overrodeEffort: plan.overrodeEffort === true,
    }).map((r) => r.text)
  );
}

/** 일정 까닭을 거를 때 보는 줄 — 운동과 저장한 점수(DailyPlan.picks · 화면의 보이는 줄 모두 넘길 수 있게 좁게) */
export type ReasonPick = {
  exerciseId: string;
  score?: { parts?: ScoreParts } | null;
};

/* ------------------------- 하체 · 상체를 번갈아 돌릴 마지막 날 ------------------------- */

export type StrengthSide = 'lower' | 'upper';

/** 어디서 온 날인가 — 완료 기록(done) · 저장된 일정(planned) · 없음 */
export type StrengthDateSource = 'done' | 'planned' | null;

export type StrengthDates = {
  lower: string | null;
  upper: string | null;
  source: { lower: StrengthDateSource; upper: StrengthDateSource };
};

/**
 * 저장된 일정이 '그날 근력 날'로 세어지는 조건 — 하체 · 상체 날이고 본운동 구간이 실제로 있었던 날.
 *
 * 컨디셔닝 목표의 날은 이름이 '컨디셔닝 데이'여도 key 는 lower/upper 로 남는데(theme.ts 의 conditioningDay — 번갈아 가는
 * 차례를 다음 근력 날로 넘기려고), 본운동(무게)이 없는 날이라 세지 않는다. 그래서 key 가 아니라 본운동 구간이 있었는지로 본다.
 * 모양이 안 맞는 옛 줄(readDailyPlan 이 null)은 건너뛴다.
 */
export function plannedStrengthSide(value: unknown): StrengthSide | null {
  const plan = readDailyPlan(value);
  if (!plan) return null;
  if (plan.theme.key !== 'lower' && plan.theme.key !== 'upper') return null;
  if (!plan.picks.some((p) => p.slot === 'main')) return null;
  return plan.theme.key;
}

/**
 * 최근 기간 안에 하체 · 상체 스트렝스를 마지막으로 '한' 날 — 완료 기록이 먼저, 없는 날은 저장된 일정으로.
 *
 * 2026-10-11 (트레이닝 추천 2판 P1) 전에는 완료 기록만 봤다. 마침을 안 누르는 사람은 기록이 늘 비어 있어 날짜 홀짝
 * (theme.ts 의 예비 규칙 — (월+일)%2)으로 떨어졌고, 사흘 주기로 등판하는 구원 투수는 그 홀짝이 등판 주기와 맞물려
 * 근력 날이 전부 하체가 됐다(기준선 구원B 하체 5 · 상체 0). 일정을 만들고 안 눌렀어도 몸은 그 계획을 받았다고 본다
 * (가정 — 계획을 세우고 안 한 날도 '한 날'로 센다. 반대로 하면 홀짝으로 돌아간다).
 *
 * 규칙
 *   같은 날에 완료 기록이 있으면 그날은 완료 기록만 본다 — 계획은 하체였는데 상체를 직접 더해 마쳤으면 상체를 한 날이다.
 *   완료 기록이 없는 날은 저장된 일정(plannedStrengthSide)으로 센다.
 *   오늘 것은 넣지 않는다 — 오늘 일정을 '다시 만들기'할 때마다 오늘의 차례가 뒤집히면 안 된다(gather.ts 의 원칙 그대로).
 *   둘 다 없으면 null — theme.ts 가 날짜 홀짝으로 간다(처음 쓰는 사람만).
 *
 * 부르는 쪽(gather.ts · 기준선 도구 · 자체 시험)이 같은 기간(ROTATION_LOOKBACK_DAYS)으로 잘라 넘기고, 재활 체크 · 암케어는
 * 그쪽에서 뺀다. DB 함수가 아니라 여기 두는 까닭은 도구 · 시험이 같은 규칙을 그대로 쓰게 하려는 것이다.
 */
export function strengthDatesFrom({
  done,
  planned,
  todayKey,
}: {
  /** 완료한 운동 — 날짜 키(YYYY-MM-DD)와 카테고리 · 계열(보강은 근력 날로 안 센다 — isPrehab) */
  done: { date: string; category: string; movementPattern?: string | null; power?: ClassifiableExercise }[];
  /** 저장된 일정 — 날짜 키와 DailyTrainingSetup.plan 그대로 */
  planned: { date: string; plan: unknown }[];
  /** 오늘(YYYY-MM-DD) — 이날부터는 안 본다 */
  todayKey: string;
}): StrengthDates {
  const sideOf = (category: string): StrengthSide | null =>
    category === '하체 스트렝스'
      ? 'lower'
      : category === '상체 스트렝스'
        ? 'upper'
        : null;

  /* 날짜 → 그날 완료한 쪽(들). 근력이 아닌 완료만 있는 날은 여기 안 들어가 계획으로 센다. */
  const doneByDay = new Map<string, Set<StrengthSide>>();
  for (const d of done) {
    if (d.date >= todayKey) continue;
    // 맞춤은 실제 마친 점프·던지기도 해당 부위의 수행으로 센다. 보강은 제외한다.
    if (isPrehab(d)) continue;
    const side = d.power && isLowerPower(d.power) ? 'lower'
      : d.power && isUpperPower(d.power) ? 'upper' : sideOf(d.category);
    if (!side) continue;
    const set = doneByDay.get(d.date) ?? new Set<StrengthSide>();
    set.add(side);
    doneByDay.set(d.date, set);
  }

  const latest: Record<
    StrengthSide,
    { key: string; source: StrengthDateSource } | null
  > = {
    lower: null,
    upper: null,
  };
  const bump = (side: StrengthSide, key: string, source: StrengthDateSource) => {
    const cur = latest[side];
    if (!cur || key > cur.key) latest[side] = { key, source };
  };
  for (const [key, sides] of doneByDay) {
    for (const side of sides) bump(side, key, 'done');
  }
  for (const p of planned) {
    if (p.date >= todayKey || doneByDay.has(p.date)) continue;
    const side = plannedStrengthSide(p.plan);
    if (side) bump(side, p.date, 'planned');
  }
  return {
    lower: latest.lower?.key ?? null,
    upper: latest.upper?.key ?? null,
    source: {
      lower: latest.lower?.source ?? null,
      upper: latest.upper?.source ?? null,
    },
  };
}

/* ------------------------- 최근 2주에 마친 동작 계열(2판 P5) ------------------------- */

/** 동작 계열을 세는 기간(일) — 하체 · 상체를 번갈아 볼 때와 같은 2주(gather.ts 의 ROTATION_LOOKBACK_DAYS) */
export const PATTERNS_LOOKBACK_DAYS = 14;

/**
 * 최근 2주(오늘 빼고) 안에 마친 동작 계열별 날 수 — 고르기 점수(2판 P5)가 '2주 동안 힌지를 안 해서 앞에 뒀어요'를 매길 때 읽는다.
 * 계열은 라이브러리 칸 그대로(스쿼트 · 힌지 · 런지 · 밀기 · 당기기 · 회전 · 운반 · 카프 · 고립 — exercise-meta MOVEMENT_PATTERNS)다.
 * 박스 점프(파워 · 스쿼트)도 스쿼트를 한 날로 센다 — 관절이 하는 일로 가르는 그 칸의 약속 그대로다.
 *
 * 규칙
 *   완료 기록만 센다. 저장된 일정(계획)은 안 센다 — '안 해서'라고 말하려면 실제로 안 한 것이어야 한다(계획만 세우고 안 한 힌지를
 *     했다고 치면 이유 글이 거짓이 된다). 그래서 strengthDatesFrom(하체 · 상체 차례 — 계획도 '한 날')과 규칙이 다르다.
 *   마친 날이 하루도 없으면 null — 그때는 모든 계열이 0 이라 '안 한 계열'이 뜻이 없다(마침을 안 누르는 사람에게 점수가 다 붙는다).
 *     부르는 쪽은 null 이면 이 항목을 끈다. 마친 날은 있는데 계열이 하나도 없으면(코어 · 모빌리티만) 빈 Map 이다.
 *   하루에 같은 계열을 여럿 해도 그날 하나로 센다(날 수) — 한 세션에 스쿼트 둘을 한 것보다 며칠에 나눠 한 것이 '자주'다.
 *   오늘 것은 안 센다 — 오늘 체크할 때마다 오늘 목록이 바뀌지 않게(strengthDatesFrom 과 같은 원칙). 기간 밖(14일보다 앞)도 안 센다.
 *   암케어는 뺀다 — 일정과 따로 매일 하는 루틴이라(gather.ts exerciseSessionsAgo 와 같은 까닭) 밴드 당기기가 '당기기를 한 날'이 되면
 *     안 된다. 재활 체크(재활 단계에서 한 운동)는 부르는 쪽이 뺀다 — 재활 기간을 알아야 가를 수 있다(gather.ts 의 isRehabCheck).
 * 같은 입력이면 늘 같은 Map 이다(넣는 차례는 계열 이름순).
 */
export function patternsDoneFrom({
  done,
  todayKey,
}: {
  /** 완료한 운동 — 날짜 키(YYYY-MM-DD) · 카테고리 · 동작 계열(없으면 null) */
  done: readonly { date: string; category: string; movementPattern: string | null }[];
  /** 오늘(YYYY-MM-DD) — 이날부터는 안 본다 */
  todayKey: string;
}): Map<string, number> | null {
  const sinceKey = shiftDateKey(todayKey, -PATTERNS_LOOKBACK_DAYS);
  const sessionDays = new Set<string>();
  const daysOf = new Map<string, Set<string>>();
  for (const d of done) {
    if (d.date >= todayKey || d.date < sinceKey) continue;
    if (d.category === '암케어') continue;
    sessionDays.add(d.date);
    if (!d.movementPattern) continue;
    const set = daysOf.get(d.movementPattern) ?? new Set<string>();
    set.add(d.date);
    daysOf.set(d.movementPattern, set);
  }
  if (sessionDays.size === 0) return null;
  return new Map(
    [...daysOf.keys()].sort().map((pattern) => [pattern, daysOf.get(pattern)!.size])
  );
}

/* ------------------------- 지난주 운동 시간으로 정하는 오늘 시간의 위 끝(2판 P5-f) ------------------------- */

/** 지난주로 보는 날 — 오늘 −13일부터 오늘 −7일까지(두 끝 포함, 일곱 날) */
export const WEEKLY_MINUTES_FROM_DAYS = 13;
export const WEEKLY_MINUTES_TO_DAYS = 7;

/**
 * 자동 맞춤이 오늘 고를 수 있는 시간의 위 끝 — 지난주(오늘 −13 ~ −7) 저장된 일정의 고른 시간 가운데 가장 긴 것 + 15분
 * (트레이닝 추천 2판 P5-f, 2026-10-12, 검토안 4-5 '시간 바꾸기는 한 주에 ±15분까지 — 줄이는 쪽은 바로, 늘리는 쪽은 천천히').
 * 자동 맞춤(lib/report/auto-setup.ts decideAutoFence 의 weeklyCap)이 기본 시간을 이 값 밑으로 누른다. 줄이기는 이 값과 상관없이
 * 바로 된다(부하 · 잠 · 근육통 · 힘듦 급증의 한 단계 줄이기).
 *
 * 규칙
 *   지난주만 본다. 이번 주(오늘 −6 ~ 어제)와 오늘은 안 본다 — 기준 주가 미끄러지며 한 주 안에서 자동 맞춤이 제 결과로 다시
 *     위 끝을 올리면(월 60 → 화 75 → 수 90) '한 주에 15분'이 아니게 된다. 지난주를 기준으로 두면 한 칸 올린 시간이 다음 주에야
 *     기준이 된다. 그래서 이번 주에 직접 고르기로 더 길게 했어도 위 끝은 그대로다(직접 고르기는 이 상한을 안 받는다).
 *   '고른 시간'(requestedMinutes)을 센다. 회복 날에 실제로 줄여 쓴 시간(minutes)이 아니다 — 위 끝이 누르는 것도 고른 시간이라
 *     같은 것끼리 견준다. 회복 날 줄이기는 그날 테마의 규칙이라 다음 근력 날은 다시 고른 시간으로 간다.
 *   마쳤는지는 안 본다 — 하체 · 상체 차례(strengthDatesFrom)와 같은 가정(계획을 세운 날은 그 계획을 받은 날)이다. 운동한 시간은
 *     기록에 남지 않아 마친 것으로 셀 길도 없다.
 *   모양이 안 맞는 줄(readDailyPlan 이 null — 옛 모양 · 깨진 값)과 고른 시간이 양의 숫자가 아닌 줄은 건너뛴다.
 *   지난주에 센 줄이 하나도 없으면 null — 기준이 없으니 누르지 않는다(처음 쓰는 사람 · 두 주 넘게 쉰 사람은 기본 시간 그대로.
 *     조회가 2주만 읽어 그보다 앞의 시간을 모른다 — 알고 둔 한계).
 *
 * 같은 입력이면 늘 같은 값이다. 부르는 쪽(gather.ts lastStrengthDates)은 하체 · 상체 차례를 보려고 이미 읽은 2주 일정을 그대로
 * 넘긴다(조회가 늘지 않는다).
 */
export function weeklyMinutesCap({
  planned,
  todayKey,
}: {
  /** 저장된 일정 — 날짜 키와 DailyTrainingSetup.plan 그대로 */
  planned: readonly { date: string; plan: unknown }[];
  /** 오늘(YYYY-MM-DD) */
  todayKey: string;
}): number | null {
  const fromKey = shiftDateKey(todayKey, -WEEKLY_MINUTES_FROM_DAYS);
  const toKey = shiftDateKey(todayKey, -WEEKLY_MINUTES_TO_DAYS);
  let longest: number | null = null;
  for (const p of planned) {
    if (p.date < fromKey || p.date > toKey) continue;
    const saved = readDailyPlan(p.plan);
    const minutes = saved?.originalMinutes ?? saved?.requestedMinutes;
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0)
      continue;
    if (longest == null || minutes > longest) longest = minutes;
  }
  return longest == null ? null : longest + WEEKLY_MINUTES_STEP;
}

/**
 * 하체 · 상체 차례를 보려고 읽는 2주 기록에서 같이 꺼내는 것 — gather.ts lastStrengthDates 의 반환(2판 P5-f).
 * 완료 기록 · 저장된 일정 조회 하나로 셋을 다 낸다(조회를 늘리지 않으려고 한 함수에 둔다).
 */
export type StrengthHistory = StrengthDates & {
  /** 어제 실제 마친 종목만 포함한다. 계획만 만든 날과 오늘의 재생성은 제외한다. */
  yesterdayIds?: ReadonlySet<string>;
  /** 최근 2주에 마친 동작 계열별 날 수(patternsDoneFrom) — 마친 날이 없으면 null. 고르기 점수(2판 P5)가 읽을 자리 */
  patternsDone14d: Map<string, number> | null;
  /** 자동 맞춤이 오늘 고를 시간의 위 끝(weeklyMinutesCap) — 지난주 일정이 없으면 null */
  weeklyMinutesCap: number | null;
};

/** 가장 최근 세션(오늘 아직 안 했으면 바로 앞 세션)에 한 운동 — 세션 번호(exerciseSessionsAgo)가 가장 작은 것 */
export function lastSessionIdsOf(sessionsAgo: Map<string, number> | undefined): Set<string> {
  if (!sessionsAgo || sessionsAgo.size === 0) return new Set();
  const min = Math.min(...sessionsAgo.values());
  return new Set([...sessionsAgo].filter(([, n]) => n === min).map(([id]) => id));
}
