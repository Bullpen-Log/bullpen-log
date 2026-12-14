import { todayPrefsOf, type CheckinLike, type ReportFacts } from '@/lib/report/facts';
import type { PitchPlan } from '@/lib/report/plan';
import {
  CHECKIN_PARTS,
  HIGH_SORENESS,
  SHORT_SLEEP_HOURS,
  formatSleepHours,
  isShortSleep,
  sorenessWord,
  type CheckinPartKey,
} from '@/lib/checkin';
import { ACWR_ZONES } from '@/lib/pitch-stats';
import { withJosa } from '@/lib/korean';
import {
  DEFAULT_GOAL_NAME,
  TRAINING_GOAL_NAMES,
  focusesFor,
  goalForUnchosen,
  validFocus,
  type GoalFocusKey,
} from '@/lib/report/personalize';
import {
  CONDITIONING_GOAL,
  decideTheme,
  effectiveMinutes,
  conditioningDay,
  minutesChoicesFor,
  nearestMinutesChoice,
  painRecoveryReason,
  workoutConflict,
  WEEKLY_MINUTES_STEP,
  type SessionTheme,
} from '@/lib/report/theme';
import { painEasingParts, rehabEasingParts } from '@/lib/report/prescription';
import { dayKindOf, shortenedMinutes } from '@/lib/engine/microcycle';
import type { TrainingLoad } from '@/lib/training-load';

/**
 * 자동 맞춤 — 목표·시간을 앱이 규칙으로 정하는 일정 만들기.
 *
 * 사용자는 장비만 고른다. 몸을 지키는 규칙(통증, 회복날·보조날, 운동 부하, 수면, 전신
 * 근육통, 최근 운동 힘듦 급증, 체크인에서 고른 운동, 한 주에 15분씩 늘리기)이 울타리를 치고, 그 안의 '규칙 초안'(draft)이 오늘 방향이다.
 * 2026-10-07 AI 를 뺐다(사용자) — 예전에는 이 울타리 안에서 AI 가 골랐다.
 *
 * 운동 종목은 여기서 고르지 않는다. 방향이 정해지면 엔진이 안전 필터를 거쳐
 * 고른다(lib/report/daily-plan.ts). DB 를 부르지 않아 자가 시험으로 그대로 밟아 볼 수 있다.
 */

/**
 * 신호가 없는 날의 목표 — 목표를 안 고른 사람이 받는 기본 목표(근력 향상)와 같다.
 * 예전에는 '균형 잡힌 관리'였는데 그 목표를 없앴다(lib/report/personalize.ts).
 */
export const DEFAULT_GOAL = DEFAULT_GOAL_NAME;
const POWER_GOAL = '파워 향상';
const STRENGTH_GOAL = '근력 향상';

/*
 * 목표 이름이 목록과 어긋나면 규칙이 조용히 아무 일도 안 한다. 여기서 막는다.
 * (TRAINING_GOALS 의 이름을 바꾸면 이 파일도 같이 봐야 한다는 뜻이다.)
 * DEFAULT_GOAL 은 지금 STRENGTH_GOAL 과 같은 이름이다 — 뜻이 달라 따로 둔다.
 */
for (const name of [DEFAULT_GOAL, POWER_GOAL, STRENGTH_GOAL, CONDITIONING_GOAL]) {
  if (!TRAINING_GOAL_NAMES.includes(name)) {
    throw new Error(`훈련 목표 목록에 없는 이름: ${name}`);
  }
}

/**
 * 수면 부족이 '이어진다'고 보는 기준 — 오늘 잠이 부족하고, 오늘을 넣어 최근
 * 7일 중 이만큼.
 *
 * 하루 이틀 못 잔 것은 흔한 일이라 그것만으로 목표를 바꾸지 않는다. 한 주의
 * 절반 가까이 못 잔 채로 오늘도 못 잤다면, 무게를 올릴 날이 아니다.
 *
 * 어느 날이 '부족한 날'인지는 lib/checkin.ts 의 isShortSleep 이 정한다 — 느낌이
 * '부족'이거나 잔 시간이 6시간 미만. 오늘도, 지난 날을 세는 것도 그 함수 하나다.
 * (하루 못 잔 날에 가장 센 운동만 빼는 것은 prescription.ts 가 따로 한다.)
 */
export const SLEEP_DEBT_DAYS = 3;

/** 오늘 조심할 부위. 그 부위의 무거운 운동을 뺀다(규칙 초안은 늘 빈 목록). */
export type AutoCaution = { part: CheckinPartKey; why: string };

/** 오늘 운동의 방향 */
export type AutoDecision = {
  goal: string;
  minutes: number;
  /** 좁힌 부위. null 이면 지금처럼 앱이 상체·하체를 번갈아 정한다 */
  focus: GoalFocusKey | null;
  caution: AutoCaution[];
  /** 메모에 통증으로 보이는 말이 있는가 — 체크인을 고쳐 달라고 안내한다 */
  painSuspected: boolean;
  /** 왜 이렇게 정했는지. 화면에 그대로 나간다 */
  reason: string;
};

/** 규칙이 친 울타리 — 목표·시간·부위를 '고를 수 있는 값의 목록'으로 둔다. */
export type AutoFence = {
  /** 오늘 몸 상태로 정해진 날. 회복·보조날이면 목표가 거의 안 걸린다 */
  day: SessionTheme;
  /** 근력 날(상체·하체)인가. 아니면 부위를 고르지 않는다 */
  strengthDay: boolean;
  /** 규칙이 정한 목표. 없으면 null */
  fixedGoal: string | null;
  /** 고를 수 있는 목표 — fixedGoal 이 있으면 그것 하나 */
  goals: string[];
  /** 목표별로 고를 수 있는 시간(분). 기본 시간을 넘지 않는다 */
  minutes: Record<string, number[]>;
  /** 목표별로 고를 수 있는 부위. 비어 있으면 앱이 번갈아 정한다 */
  focuses: Record<string, GoalFocusKey[]>;
  /** 규칙이 정한 것과 그 까닭 — 화면의 '왜 이 운동인가요?' */
  rules: string[];
  /** 체크인에서 고른 운동이 몸 상태와 부딪혔는가 — 이유에 꼭 들어가야 한다 */
  clash: { kind: string; reason: string } | null;
  /** 규칙 초안 — 오늘 방향 */
  draft: AutoDecision;
};

/**
 * 일정에 함께 저장하는 자동 맞춤 기록 (DailyPlan.auto).
 *
 * 2026-10-07 전에 저장된 줄은 by 'ai' 이고 그때의 칸(fallback · checkin · 토큰 수)이 더 붙어
 * 있다. 화면은 by 와 상관없이 같은 이름으로 보이고 그 칸들은 읽지 않는다.
 */
export type AutoRecord = AutoDecision & {
  by: 'ai' | 'rules';
  /** 규칙이 정한 것 */
  rules: string[];
};

/** 운동 부하 중 여기서 보는 것만 */
export type WorkoutSignals = Pick<
  TrainingLoad,
  | 'zone'
  | 'ratio'
  | 'recentDays'
  | 'recentMinutes'
  | 'volume'
  | 'historyDays'
  | 'daysNeeded'
>;

/**
 * 뻐근하거나 조심할 부위가 있을 때 고르지 않는 '오늘 할 부위'.
 *
 * 하체가 뻐근한 날 하체 데이로 좁히면, 안전 필터가 무거운 하체 운동을 빼고 남은
 * 가벼운 것으로 하체 데이를 채운다. 이름만 하체 데이인 날이 된다.
 *
 * 허리는 양쪽에 걸린다 — 힌지(하체)와 로우(당기기)가 모두 허리를 쓴다
 * (lib/report/prescription.ts 의 RELATED_PARTS 와 같은 판단).
 */
const BLOCKED_FOCUSES: Record<CheckinPartKey, GoalFocusKey[]> = {
  shoulder: ['upper', 'upperPush', 'upperPull'],
  elbow: ['upper', 'upperPush', 'upperPull'],
  wrist: ['upper', 'upperPush', 'upperPull'],
  lowerBack: ['lower', 'upperPull'],
  lowerBody: ['lower'],
};

export function blockedFocuses(parts: CheckinPartKey[]): Set<GoalFocusKey> {
  return new Set(parts.flatMap((p) => BLOCKED_FOCUSES[p]));
}

/** 오늘 체크인에서 '뻐근'한 부위. 통증인 날은 여기까지 오지 않는다. */
function soreParts(today: CheckinLike | null): CheckinPartKey[] {
  if (!today) return [];
  return CHECKIN_PARTS.filter((p) => today[p.key] === '뻐근').map((p) => p.key);
}

/** 시간 선택지에서 한 단계 아래. 맨 아래면 그대로 */
function oneStepDown(goal: string, minutes: number): number {
  const choices = minutesChoicesFor(goal);
  const i = choices.indexOf(minutes);
  return choices[Math.max(0, i - 1)];
}

/**
 * 이 목표로 오늘 고를 시간의 바탕(몸 신호로 줄이기 전) — 기본 시간에 가장 가까운 선택지를, 한 주에 15분씩 늘리는 위 끝
 * (weeklyCap, 2판 P5-f)이 있으면 그 밑의 가장 긴 선택지로 누른다. 위 끝 밑에 선택지가 없으면 맨 아래(45분)다 — 그보다 짧게
 * 고를 길이 없다. 누르기만 한다 — 위 끝이 기본 시간보다 길어도 기본 시간을 넘지 않는다(기본 시간은 그 사람이 쓸 수 있는 시간이다).
 */
function baseMinutesFor(
  goal: string,
  defaultMinutes: number,
  weeklyCap: number | null
): number {
  const wanted = nearestMinutesChoice(defaultMinutes, goal);
  if (weeklyCap == null) return wanted;
  const choices = minutesChoicesFor(goal);
  const under = choices.filter((m) => m <= weeklyCap);
  return Math.min(wanted, under.length > 0 ? Math.max(...under) : choices[0]);
}

export function decideAutoFence({
  facts,
  plan,
  workout,
  defaultMinutes,
  lastLowerKey,
  lastUpperKey,
  weeklyCap = null,
  coachConditioning = false,
  keepPreferred = false,
}: {
  facts: ReportFacts;
  plan: PitchPlan;
  /** 직접 선택에는 운동 부하를 전달하지 않는다. */
  workout: WorkoutSignals | null;
  /** 저장해 둔 기본 시간(분). 없으면 60분 */
  defaultMinutes: number;
  lastLowerKey: string | null;
  lastUpperKey: string | null;
  /**
   * 한 주에 15분씩 늘리는 오늘 시간의 위 끝(분) — lib/report/daily-plan.ts 의 weeklyMinutesCap(지난주 가장 긴 고른 시간 + 15).
   * 기본 시간이 이보다 길면 이 밑으로 누른다(2판 P5-f). 없으면(null · 안 줌) 누르지 않는다 — 지난주 일정이 없는 사람 · 옛 시험.
   */
  weeklyCap?: number | null;
  /**
   * 코치의 체력 날(체력 우선순위, lib/coach/week.ts) — 몸 상태 · 체크인에서 고른 운동이 목표를 정하지 않은 근력 날이면 컨디셔닝으로(무게 · 파워를 빼는
   * 더 가벼운 쪽이라 안전 판정은 그대로). 안 주면 예전과 같다.
   */
  coachConditioning?: boolean;
  /** 부하가 높다는 창에서 고른 운동(웨이트 · 파워) 그대로를 눌렀다(2026-11-26 김민) — 부하로는 목표 · 시간을 안 바꾼다 */
  keepPreferred?: boolean;
}): AutoFence {
  /* 목표마다 오늘 시간의 바탕 — 아래의 '실제로 줄어드는가' 검사와 시간 목록이 같은 값을 본다(위 끝으로 누른 뒤의 값) */
  const baseOf = (goal: string) => baseMinutesFor(goal, defaultMinutes, weeklyCap);
  const today = facts.condition.today;
  const prefs = todayPrefsOf(facts);
  const preferred = prefs.preferredWorkout;
  const rules: string[] = [];

  /*
   * 부위는 근력 날에만, 뻐근한 곳으로 좁히지 않게. 최근 7일에 아팠던 곳 · 재활 중인 관절(1~3단계)도 막는다 —
   * 그 부위의 무거운 운동이 빠지므로(prescription.ts) 그쪽으로 좁히면 본운동이 빈다.
   */
  const blocked = blockedFocuses([
    ...soreParts(today),
    ...painEasingParts(facts),
    ...rehabEasingParts(facts),
  ]);
  /*
   * 카드의 '오늘 할 부위'(2026-10-20 — '직접 고르기'에 있던 것을 카드로 옮김). 고른 종류의 목표에 있는 부위이고 막힌 쪽이 아닐 때만 —
   * 아픈 쪽 · 회복날은 위 몸 상태가 이긴다(decideTheme 이 부위보다 몸 상태 분기를 먼저 본다).
   */
  const wantedFocus =
    prefs.focus && validFocus(goalForUnchosen(preferred), prefs.focus) && !blocked.has(prefs.focus)
      ? prefs.focus
      : null;

  /*
   * 오늘이 어떤 날인지는 지금 엔진이 정한다 — 통증·등판 여파·투구 부하·컨디션.
   *
   * 몸 상태 경고를 넘기는 것(override)은 자동 맞춤에 없다. 체크인에서 고른 운동이
   * 몸 상태와 부딪히면 자동 맞춤은 몸 상태 쪽으로 가고 이유를 말한다(사용자분과
   * 정함). 그래도 하고 싶으면 '직접 고르기'에서 할 수 있다.
   */
  const day = decideTheme({
    facts,
    plan,
    lastLowerKey,
    lastUpperKey,
    preferredWorkout: preferred,
    override: false,
    focus: wantedFocus,
  });
  const strengthDay = day.key === 'lower' || day.key === 'upper';

  /*
   * 통증 때문에 회복으로 정해진 날에는 부딪힘을 따지지 않는다. 그날은 무엇을 골랐든 회복이고,
   * 까닭도 통증이지 투구량이 아니다 (lib/report/today-data.ts 와 같은 판단 — theme.ts 의 painRecoveryReason).
   */
  const conflict = painRecoveryReason(facts, plan)
    ? null
    : workoutConflict({ facts, preferredWorkout: preferred });
  const clash =
    conflict && preferred ? { kind: preferred, reason: conflict.reason } : null;

  const loadZoneHigh = workout?.zone === 'caution' || workout?.zone === 'danger';
  /*
   * 부하 물음에 '그대로'를 고른 날 — 부하는 묻기만 했고(만들기 전 창), 목표 · 시간을 바꾸는 신호로 안 쓴다. 2026-12-07 김민: 맞춤에서도
   * 묻는다(예전엔 웨이트 · 파워만). 일정이 facts.keepLoad 로 만들어지면 그것도 같은 뜻이다.
   */
  const keepLoad = keepPreferred || facts.keepLoad === true;
  const loadKept = loadZoneHigh && keepLoad;
  const loadHigh = loadZoneHigh && !loadKept;
  const sleepDebt =
    today != null &&
    isShortSleep(today) &&
    facts.condition.poorSleepDays >= SLEEP_DEBT_DAYS;

  let fixedGoal: string | null = null;
  let shorten = false;
  /*
   * 일정 만들기가 시간을 줄이는 날(날 종류의 shorten — 등판 다음 날 · 구원 '어제 실전 강도로 20구 넘게', lib/report/daily-plan.ts)은 여기서
   * 더 줄이지 않는다. 회복날(effectiveMinutes)과 같은 원칙: 시간은 한 번만 줄인다(2026-11-16 검토 — 근육통 · 잠 · 부하로 한 단계 줄인 45분을
   * 일정 만들기가 또 ×0.75 해서 30분이 됐다). 이유 글에는 실제로 할 시간을 적는다(아래 actualMinutes).
   */
  const dk = dayKindOf(facts);
  const engineShort = dk.shorten && day.key !== 'recovery';

  if (!strengthDay) {
    /*
     * 회복날·보조날은 목표가 구성을 거의 못 바꾼다(compositionFor 가 웨이트
     * 날에만 목표 모양을 쓴다). 그런 날 "목표: 근력 향상"이라고 적혀 있으면
     * 회복날 목록과 어긋나 보인다. 몸을 아끼는 날이라 컨디셔닝으로 둔다.
     */
    fixedGoal = CONDITIONING_GOAL;
    rules.push(`오늘은 ${day.label} → 목표는 ${CONDITIONING_GOAL}`);
  }
  if (clash) {
    rules.push(
      `체크인에서 ${clash.kind} 운동을 고르셨지만 ${clash.reason} → 몸 상태에 맞춰 가볍게`
    );
  }

  if (loadHigh || sleepDebt) {
    fixedGoal = CONDITIONING_GOAL;
    /* 회복날은 이미 시간을 줄인다(effectiveMinutes) · 등판 다음 날은 일정 만들기가 줄인다(engineShort). 두 번 줄이지 않는다. */
    shorten = day.key !== 'recovery' && !engineShort;
    const tail = shorten
      ? `${CONDITIONING_GOAL}, 시간 한 단계 줄임`
      : CONDITIONING_GOAL;
    if (loadHigh && workout?.zone) {
      const zone = ACWR_ZONES[workout.zone];
      const ratio = workout.ratio != null ? ` ${workout.ratio.toFixed(2)}` : '';
      rules.push(`운동 부하 지수${ratio}(${zone.label}) → ${tail}`);
    }
    if (sleepDebt) {
      /* 잔 시간이 짧아서 걸린 날은 그 숫자를 앞에 적는다. 느낌만 '부족'이면 예전 문장 그대로 */
      const hours = today?.sleepHours;
      const lastNight =
        hours != null && hours < SHORT_SLEEP_HOURS
          ? `어젯밤 ${formatSleepHours(hours)} · `
          : '';
      rules.push(
        `${lastNight}최근 7일 중 잠이 부족한 날 ${facts.condition.poorSleepDays}일(오늘 포함) → ${tail}`
      );
    }
  } else if (loadKept && workout?.zone && preferred == null) {
    const ratio = workout.ratio != null ? ` ${workout.ratio.toFixed(2)}` : '';
    rules.push(`운동 부하 지수${ratio}(${ACWR_ZONES[workout.zone].label}) → 그대로(직접 고름)`);
  } else if (strengthDay && (preferred === '파워' || preferred === '웨이트')) {
    if (loadKept && workout?.zone) {
      const ratio = workout.ratio != null ? ` ${workout.ratio.toFixed(2)}` : '';
      rules.push(`운동 부하 지수${ratio}(${ACWR_ZONES[workout.zone].label}) → 그래도 ${preferred}(직접 고름)`);
    }
    /*
     * 몸 상태와 안 부딪히고 고른 것은 그대로 간다. 고른 사람의 뜻이고,
     * 부딪혔다면 위에서 이미 회복·보조날이 됐다.
     */
    fixedGoal = preferred === '파워' ? POWER_GOAL : STRENGTH_GOAL;
    rules.push(`체크인에서 ${preferred} 운동을 고르셔서 → ${fixedGoal}`);
  }

  if (coachConditioning && fixedGoal == null) {
    fixedGoal = CONDITIONING_GOAL;
    rules.push(`코치 계획의 체력 날 → 목표는 ${CONDITIONING_GOAL}`);
  }

  if (engineShort) {
    rules.push(
      `${dk.afterOuting ? '등판 다음 날' : '어제 실전 강도로 던진 다음 날'} → 일정 만들 때 시간 줄임(다른 신호로 더 줄이지 않음)`
    );
  }

  /*
   * 전신 근육통 '많이' — 시간을 한 단계 줄이고, 고를 수 있는 목표에서 파워 향상을 뺀다.
   *
   * 알이 심하게 밴 날은 점프 · 전력 동작이 먼저 떨어진다. 가장 센 운동은 이미 후보에서 빠지지만
   * (prescription.ts), 목표가 파워면 남은 것으로 파워 날을 채우게 된다. 요일(상체·하체)은 그대로 둔다.
   *
   * 위 규칙들보다 뒤에 본다. 시간은 한 번만 줄인다(shorten 하나) — 운동 부하 · 잠 때문에 이미
   * 줄였으면 그대로다. 목표가 이미 정해진 날은 목표를 안 건드린다: 체크인에서 파워를 직접 고른
   * 날은 그 뜻 그대로 간다(부딪힘으로 보지 않는다).
   *
   * '심함'은 늘 회복날이라 여기 안 온다 — 회복날은 이미 시간을 줄인다(effectiveMinutes).
   * 1~5 밖의 값(말이 없는 값)은 안 적은 것으로 넘긴다 — 규칙 줄에 'null' 이 찍히지 않게.
   */
  const soreWord = sorenessWord(today?.soreness);
  const soreHigh =
    soreWord != null &&
    (today?.soreness ?? 0) >= HIGH_SORENESS &&
    day.key !== 'recovery';
  const dropPower = soreHigh && fixedGoal == null;

  const goals = fixedGoal
    ? [fixedGoal]
    : TRAINING_GOAL_NAMES.filter((g) => !(dropPower && g === POWER_GOAL));

  let shortBySoreness = false;
  if (soreHigh) {
    if (!shorten && !engineShort) {
      /*
       * 실제로 줄어들 때만 줄였다고 한다. 기본 시간이 이미 맨 아래(45분)인 사람은 더 줄일 데가
       * 없다 — 그대로인데 '시간 한 단계 줄임' · '45분으로 줄였습니다'라고 적으면 없는 일을 말하게 된다.
       * 한 주 위 끝(weeklyCap)이 이미 45분까지 누른 사람도 같다(2판 P5-f) — 그래서 누른 뒤의 바탕(baseOf)으로 본다.
       */
      shortBySoreness = goals.some((goal) => {
        const base = baseOf(goal);
        return oneStepDown(goal, base) < base;
      });
      shorten = shortBySoreness;
    }
    const bits = [
      shortBySoreness ? '시간 한 단계 줄임' : null,
      dropPower ? `${POWER_GOAL}은 고르지 않음` : null,
    ].filter((bit) => bit != null);
    if (bits.length > 0) {
      rules.push(`전신 근육통 '${soreWord}' → ${bits.join(', ')}`);
    }
  }

  /*
   * 최근 운동 힘듦 급증(facts.condition.trainingEffort.spikeFlag — 운동 끝 힘듦이 7일 안 3개 이상 · 7일 평균이 28일 평균보다 2 이상
   * 높음, 2판 P2) — 근력 날이면 시간을 한 단계 줄인다(2판 P5-e, 사용자 결정 2026-10-12). 직접 고르기는 같은 날 본운동 세트를 한 개씩
   * 줄이는데(lib/report/volume.ts, '그래도 고른 대로'로 되돌릴 수 있다) 자동 맞춤은 그 대신 시간이다 — 일정 만들기가 자동 맞춤에서는
   * 세트를 안 줄인다(training-setup.ts reduceForEffort). 세트와 시간을 함께 줄이면 같은 신호로 두 번 줄인다.
   *
   * 근육통 뒤에 본다. 시간은 한 번만 줄인다(shorten 하나) — 운동 부하 · 잠 · 근육통으로 이미 줄였으면 그대로 두고 줄도 안 적는다
   * (줄인 것이 없는데 '줄임'이라 적지 않게). 기본 시간이 이미 맨 아래(45분)여도 마찬가지다. 회복 · 보조 날은 근력 날이 아니라 안 본다 —
   * 회복날은 effectiveMinutes 가 이미 줄이고, 보조 날은 무게 드는 운동이 없다. 어제 중간 부하와 겹친 급증은 날 종류가 이미 회복으로
   * 보낸다(lib/engine/microcycle.ts R2).
   */
  let shortByEffort = false;
  if (
    strengthDay &&
    !shorten &&
    !engineShort &&
    !keepLoad &&
    facts.condition.trainingEffort?.spikeFlag === true
  ) {
    shortByEffort = goals.some((goal) => {
      const base = baseOf(goal);
      return oneStepDown(goal, base) < base;
    });
    shorten = shortByEffort;
    if (shortByEffort)
      rules.push('최근 7일 운동 힘듦이 평소보다 높음 → 시간 한 단계 줄임');
  }

  /*
   * 한 주에 15분씩 늘리기(2판 P5-f, 검토안 4-5 '줄이는 쪽은 바로, 늘리는 쪽은 천천히') — 지난주 가장 길게 고른 시간 + 15분이
   * 오늘 시간의 위 끝이다(weeklyCap, lib/report/daily-plan.ts weeklyMinutesCap). 기본 시간이 그보다 길면 위 끝까지만 간다.
   * 몸 신호로 줄이기(위의 한 단계)는 이 위 끝에서 한 단계 아래로 간다 — 줄이는 쪽은 바로 된다는 뜻 그대로.
   *
   * 줄은 초안의 목표가 실제로 눌렸을 때만 적는다(줄인 것이 없는데 적지 않게 — 근육통 줄과 같은 원칙). 컨디셔닝으로 정해진 날은
   * 그 목표의 기본(75분까지)으로 견준다. 지난주 시간은 위 끝에서 한 칸을 빼서 말한다.
   */
  const weeklyGoal = fixedGoal ?? DEFAULT_GOAL;
  const weeklyLimited =
    weeklyCap != null &&
    baseOf(weeklyGoal) < nearestMinutesChoice(defaultMinutes, weeklyGoal);
  if (weeklyLimited) {
    rules.push(
      `지난주 가장 긴 운동 ${weeklyCap - WEEKLY_MINUTES_STEP}분 → 오늘은 ${baseOf(weeklyGoal)}분까지(한 주에 ${WEEKLY_MINUTES_STEP}분씩 늘려요)`
    );
  }

  /*
   * 시간은 기본 시간을 넘지 않는다 — 줄이는 것만 고를 수 있다.
   *
   * 기본 시간은 그 사람이 운동에 쓸 수 있는 시간이다. 앱이 몸 상태를 보고
   * 90분을 권해도 그 사람에게 60분밖에 없으면 소용이 없다. 한 주 위 끝이 있으면 그 밑으로 더 누른다(baseOf).
   */
  const minutes: Record<string, number[]> = {};
  for (const goal of goals) {
    const base = baseOf(goal);
    const cap = shorten ? oneStepDown(goal, base) : base;
    minutes[goal] = minutesChoicesFor(goal).filter((m) => m <= cap);
  }

  const focuses: Record<string, GoalFocusKey[]> = {};
  for (const goal of goals) {
    focuses[goal] = strengthDay
      ? focusesFor(goal)
          .map((f) => f.key)
          .filter((key) => !blocked.has(key))
      : [];
  }

  /*
   * 규칙 초안.
   *
   * 예전에는 최근 7일에 암케어가 0세트면 컨디셔닝으로 잡았다 — 그 목표에 암케어
   * 몫이 가장 컸다. 암케어가 모든 일정에서 빠진 뒤로(2026-09-25) 그 규칙은 아무도
   * 암케어를 못 하게 하는 셈이라 지웠다. 암케어는 암케어 화면이 따로 챙긴다.
   */
  const draftGoal = fixedGoal ?? DEFAULT_GOAL;
  const draftMinutes = Math.max(...minutes[draftGoal]);
  /* 고른 부위가 오늘 목표에도 있으면 그대로 — 컨디셔닝으로 정해진 날(부위 없음)은 버린다 */
  const draftFocus = wantedFocus && focuses[draftGoal]?.includes(wantedFocus) ? wantedFocus : null;

  return {
    /*
     * 컨디셔닝으로 정해진 근력 날은 컨디셔닝 데이다(conditioningDay) — 화면도
     * 그 이름으로 보여야 "오늘은 하체 위주로" 같은 말을 안 한다.
     */
    day: fixedGoal === CONDITIONING_GOAL ? conditioningDay(day, facts) : day,
    strengthDay,
    fixedGoal,
    goals,
    minutes,
    focuses,
    rules,
    clash,
    draft: {
      goal: draftGoal,
      minutes: draftMinutes,
      focus: draftFocus,
      caution: [],
      painSuspected: false,
      reason: draftReason({
        goal: draftGoal,
        minutes: draftMinutes,
        strengthDay,
        clash,
        loadHigh,
        sleepDebt,
        shorten,
        soreHigh: shortBySoreness || dropPower ? soreWord : null,
        effortShort: shortByEffort,
        weeklyLimited,
        preferred,
        hasHistory: workout ? workout.recentDays > 0 : !!(lastLowerKey || lastUpperKey),
        /* 회복날 · 등판 다음 날은 고른 시간보다 짧게 한다 — 이유에는 실제로 할 시간을 적는다(일정 만들기와 같은 셈) */
        actualMinutes: engineShort
          ? shortenedMinutes(draftMinutes)
          : effectiveMinutes(day.key, draftMinutes),
        cutBy: day.key === 'recovery' ? 'recovery' : dk.afterOuting ? 'afterOuting' : 'relief',
        afterOuting: dk.afterOuting && day.key !== 'recovery' ? { logged: dk.yesterday != null } : null,
      }),
    },
  };
}

/**
 * 규칙 초안의 이유 — 화면에 이 문장이 나간다.
 *
 * 왜 이 목표·시간인지만 말한다. 왜 회복날인지는 바로 위에 적힌 테마 이유
 * (decideTheme 의 reason)가 이미 말하므로 되풀이하지 않는다.
 */
function draftReason({
  goal,
  minutes,
  strengthDay,
  clash,
  loadHigh,
  sleepDebt,
  shorten,
  soreHigh,
  effortShort,
  weeklyLimited,
  preferred,
  hasHistory,
  actualMinutes,
  cutBy,
  afterOuting,
}: {
  goal: string;
  minutes: number;
  strengthDay: boolean;
  clash: { kind: string; reason: string } | null;
  loadHigh: boolean;
  sleepDebt: boolean;
  shorten: boolean;
  /** 근육통 때문에 시간이나 고를 목표가 바뀐 날이면 그 말('많이'). 아니면 null */
  soreHigh: string | null;
  /** 최근 운동 힘듦 급증으로 시간을 실제로 줄였는가(2판 P5-e) */
  effortShort: boolean;
  /** 한 주에 15분씩 늘리는 위 끝이 초안의 시간을 기본 시간보다 눌렀는가(2판 P5-f) */
  weeklyLimited: boolean;
  preferred: string | null;
  hasHistory: boolean;
  actualMinutes: number;
  /** actualMinutes 가 minutes 보다 짧으면 그 까닭 — 회복날 · 등판 다음 날 · 구원 '어제 실전 강도로 20구 넘게' */
  cutBy: 'recovery' | 'afterOuting' | 'relief';
  /**
   * 등판 다음 날의 근력 · 보조 날(회복 아님) — 어제 투구 기록이 있나. 어느 쪽(하체 · 상체)인지는 말하지 않는다: 일정 만들기가 하체 예산 · 빈 본운동으로
   * 날을 바꿀 수 있고 화면 제목이 실제 날을 보인다(2026-11-16 검토 — '하체 위주로'가 상체 · 보조 날에도 남았다).
   */
  afterOuting: { logged: boolean } | null;
}): string {
  /*
   * 시간 문장은 그 시간을 정한 것 하나만 말한다 — 회복날 줄이기 > 몸 신호로 한 단계 줄이기 > 한 주 위 끝 > 기본 시간.
   * 위 끝만 걸린 날 '시간은 60분이에요'로만 적으면 기본 시간을 90분으로 둔 사람에게 까닭 없이 짧아 보인다.
   */
  const cutText = {
    recovery: '회복날이라',
    afterOuting: '등판 다음 날이라',
    relief: '어제 실전 강도로 던져',
  }[cutBy];
  const time =
    actualMinutes < minutes
      ? `${cutText} 시간은 ${actualMinutes}분으로 줄였어요.`
      : shorten
        ? `시간은 ${minutes}분으로 줄였어요.`
        : weeklyLimited
          ? `운동 시간은 한 주에 ${WEEKLY_MINUTES_STEP}분씩 늘려 가요. 오늘은 ${minutes}분이에요.`
          : `시간은 ${minutes}분이에요.`;
  if (clash) {
    return `${clash.kind} 운동을 하고 싶다고 하셨는데, ${clash.reason}. 그래서 오늘은 몸 상태에 맞춰 가볍게 만들었어요. ${time}`;
  }
  if (loadHigh && sleepDebt) {
    return `최근 운동 부하가 높고 잠도 부족한 날이 이어져, 목표는 ${withJosa(goal, '으로/로')} 두었어요. ${time}`;
  }
  if (loadHigh) {
    return `최근 운동 부하가 평소보다 높아, 목표는 ${withJosa(goal, '으로/로')} 두었어요. ${time}`;
  }
  if (sleepDebt) {
    return `잠이 부족한 날이 이어져, 오늘은 무게를 올리기보다 ${goal}에 써요. ${time}`;
  }
  if (soreHigh) {
    /* 파워 · 웨이트를 직접 고른 날은 목표가 그 뜻대로 갔다는 것까지 말한다 */
    const goalNote =
      preferred === '파워' || preferred === '웨이트'
        ? `체크인에서 ${preferred} 운동을 고르셔서 목표는 ${withJosa(goal, '으로/로')} 잡았어요. `
        : `목표는 ${withJosa(goal, '으로/로')} 두었어요. `;
    return `근육통이 '${soreHigh}'인 날이라 가장 센 운동은 빼고 가요. ${goalNote}${time}`;
  }
  if (effortShort) {
    /* 근육통과 같은 꼴 — 파워 · 웨이트를 직접 고른 날은 목표가 그 뜻대로 갔다는 것까지 */
    const goalNote =
      preferred === '파워' || preferred === '웨이트'
        ? `체크인에서 ${preferred} 운동을 고르셔서 목표는 ${withJosa(goal, '으로/로')} 잡았어요. `
        : `목표는 ${withJosa(goal, '으로/로')} 두었어요. `;
    return `최근 운동이 평소보다 힘들었다고 하셔서 오늘은 조금 짧게 가요. ${goalNote}${time}`;
  }
  if (!strengthDay) {
    return `몸을 아끼는 날이라 목표는 ${withJosa(goal, '으로/로')} 두었어요. ${time}`;
  }
  if (preferred === '파워' || preferred === '웨이트') {
    return `체크인에서 ${preferred} 운동을 고르셔서 목표를 ${withJosa(goal, '으로/로')} 잡았어요. ${time}`;
  }
  /*
   * 등판 다음 날(2026-11-16) — 화면은 이 글을 일정 까닭(테마 이유)보다 먼저 보여서(training-page · training-today-data), 여기서 등판 다음 날이라는
   * 것과 실제 시간을 말해야 한다. 예전에는 '특별히 바꿀 신호가 없어 … 60분'이 나갔다(실제는 45분).
   */
  if (afterOuting) {
    const amount =
      actualMinutes < minutes
        ? `양을 줄여 ${actualMinutes}분으로 잡았어요.`
        : `시간은 ${actualMinutes}분이에요.`;
    const ask = afterOuting.logged ? '' : ' 투구 기록을 남기면 던진 양으로 다시 짤 수 있어요.';
    return `등판 다음 날이라 ${amount} 목표는 ${withJosa(goal, '으로/로')} 두었어요.${ask}`;
  }
  /* 구원 '어제 실전 강도로 20구 넘게'(세게 던진 날은 아님) — 아래 '특별히 바꿀 신호가 없어'와 '줄였어요'를 한 글에 같이 말하지 않게 */
  if (cutBy === 'relief' && actualMinutes < minutes) {
    return `어제 실전 강도로 던져 오늘은 ${actualMinutes}분으로 짧게 잡았어요. 목표는 ${withJosa(goal, '으로/로')} 두었어요.`;
  }
  if (!hasHistory) {
    return `운동 기록이 아직 적어 ${withJosa(goal, '으로/로')} 시작해요. 기록이 쌓이면 더 맞춰 드려요. ${time}`;
  }
  // 부위별 부하와 투구량은 운동을 고른 뒤 반영한다. 이 초안에서 조정 여부를 단정하지 않는다.
  return `오늘 목표는 ${goal}이에요. ${time}`;
}

/** 조심할 부위를 사람 말로 */
export function cautionLabel(part: CheckinPartKey): string {
  return CHECKIN_PARTS.find((p) => p.key === part)?.label ?? part;
}
