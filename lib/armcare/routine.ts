import {
  HIGH_ARM_FATIGUE,
  SEVERE_ARM_FATIGUE,
  SEVERE_SORENESS,
  armFatigueWord,
  sorenessWord,
  LOW_CONDITION_THRESHOLD,
} from '@/lib/checkin';
import { REHAB_ENABLED, REHAB_PAUSED_TEXT } from '@/lib/armcare/rehab-regions';
import { yesterdayArmLoadOf } from '@/lib/engine/arm-load';
import { HEAVY_EQUIPMENT, intensityLevel, minutesForSets } from '@/lib/exercise-meta';
import { todayPrefsOf, type ReportFacts } from '@/lib/report/facts';
import { pendingOuting, type PitchPlan } from '@/lib/report/plan';
import type { DayState } from '@/lib/engine/day-state';
import { withJosa } from '@/lib/korean';
import { shiftDateKey, weekStartKey } from '@/lib/pitch-stats';
import {
  ARMCARE_AREAS,
  ARMCARE_CATEGORY,
  areasOf,
  primaryArea,
  type ArmcareAreaKey,
} from '@/lib/armcare/anatomy';

/**
 * 2026-10-25: 일반 암케어는 준비·짧은 정리·별도 강화로 구분한다.
 * 통증 위치만으로 운동을 허용하지 않는다. 자동 재활·복귀 안내는 검토 전까지 보류한다.
 * 강화는 실제 수행한 웨이트와 합쳐 조절하고, 정리는 반복량을 늘려 회복을 약속하지 않는다.
 */

/**
 * 루틴 종류 — 'light'는 2026-11-24 더함: ArmCare 의 Hybrid(근력과 회복 사이)를 옮겼다. 날 종류(lib/engine/microcycle.ts)의 'light' 날(내일 등판)에 권한다.
 * 2026-12-12 김민: 사용자가 [강화 | 보통 | 회복]을 고른다 — strength 강화 · light 보통 · recovery 회복. 무엇을 넣는지는 운동마다 적은 단계(ArmcareTier)가 정한다.
 */
export type ArmcareKind = 'recovery' | 'light' | 'strength' | 'pain';

/**
 * 사용자가 고를 수 있는 것 — 루틴 종류 셋과 쉬기(2026-11-24, ArmCare 의 '추천 하나 + 다른 선택 둘').
 * 권한 것보다 가벼운 쪽만 고른다 — 몸 상태가 회복을 말하는 날에 강화를 고를 수는 없다(armcareChoices).
 */
export type ArmcareChoice = 'strength' | 'light' | 'recovery' | 'off';

/**
 * 권한 루틴 말고 고를 수 있는 것 — 더 가벼운 루틴과 쉬기. 통증 루틴 날은 쉬기만, 쉬는 날(rest)은 고를 것이 없다.
 */
export function armcareChoices(kind: ArmcareKind): ArmcareChoice[] {
  if (kind === 'strength') return ['light', 'recovery', 'off'];
  if (kind === 'light') return ['recovery', 'off'];
  return ['off'];
}

/**
 * 암케어 단계(2026-12-12 김민) — 운동마다 DB 에 적는다(ExerciseVideo.armcareTier).
 *   강화  덤벨 · 케이블처럼 부하가 큰 운동      강화 루틴의 몫 — 강화 운동이 모자란 부위는 보통에서 채운다
 *   보통  그 사이                             보통 루틴은 세 단계를 섞는다(하이브리드)
 *   회복  가벼운 덤벨 · 밴드 · 버티기 같은 활성화  회복 루틴은 이것만
 * 안 적힌 운동(새로 넣은 운동 · 숨긴 운동)은 강도로 어림한다 — '높음' 이상 강화, '중간' 보통, '낮음' 이하 회복.
 */
export type ArmcareTier = '강화' | '보통' | '회복';

export function armcareTierOf(ex: { armcareTier?: string | null; intensity: string }): ArmcareTier {
  const tier = ex.armcareTier;
  if (tier === '강화' || tier === '보통' || tier === '회복') return tier;
  const level = intensityLevel(ex.intensity);
  return level >= intensityLevel('높음') ? '강화' : level >= intensityLevel('중간') ? '보통' : '회복';
}

/**
 * 저장한 루틴이 지금 권하는 것과 맞나 — 같은 종류이거나, 직접 고른 것이 지금도 고를 수 있는 것(더 가벼운 쪽 · 쉬기)이면 맞다.
 * 아니면 화면이 '몸 상태가 바뀌었어요'를 알린다(맞춤 루틴 카드 · 따라 하기 · 앱이 같은 판단).
 */
export function routineFits(
  routine: Pick<ArmcareRoutine, 'kind' | 'recommended' | 'off'>,
  recommended: ArmcareKind
): boolean {
  if (routine.recommended == null) return routine.kind === recommended && !routine.off;
  const chosen: ArmcareChoice | ArmcareKind = routine.off ? 'off' : routine.kind;
  return chosen === recommended || armcareChoices(recommended).some((c) => c === chosen);
}

/** 쉬기를 고른 날의 말 — 화면과 따라 하기가 같은 말을 쓴다 */
export const ARMCARE_OFF_TEXT = { label: '쉬는 날', reason: '오늘은 쉬는 날로 골랐어요.' };

/** 자리가 정해진 루틴 — 통증 루틴은 아픈 자리에 따라 자리를 그때그때 만든다(painSlots) */
type FixedKind = Exclude<ArmcareKind, 'pain'>;

/** 루틴을 고르는 까닭 — 쉬는 날에는 루틴이 없다 */
export type ArmcareDecision =
  | { kind: 'rest'; reason: string }
  | {
      kind: ArmcareKind;
      /** 화면 맨 위의 한 줄 — '어제 85구 · 팔 피로 많이 → 회복 루틴' */
      reason: string;
      /** 오늘 등판인데 아직 안 던진 날 — 루틴은 그대로, 화면에 AFTER_THROWING_TEXT 한 줄 */
      afterThrowing?: true;
    };

/**
 * 등판 날 안내 — 2026-10-16 김민: 등판 날은 루틴을 바꾸지 않고 '던진 뒤에 하세요' 한 줄만(던지기 전 루틴은 만들지 않는다).
 * 경기 전에 회전근개를 지치게 하지 않으려는 것이다.
 */
export const AFTER_THROWING_TEXT = '오늘은 던진 뒤에 하세요.';

/**
 * 팔 피로가 이 값 이상이면 회복으로 간다 — '많이'(4)·'심함'(5). 값과 까닭은 lib/checkin.ts 한 곳(2026-10-12, 2판 P3 에서 옮김 —
 * 오늘 상태 한 장 lib/engine/day-state.ts 가 같은 문턱을 쓴다). 여기서는 옛 import(자체 시험 · 화면)가 그대로 맞게 다시 내보낸다.
 * '심함'(SEVERE_ARM_FATIGUE — 매일 일정이 팔 쓰는 운동을 뺄 문턱)과 말(armFatigueWord)도 같은 곳에 있다(2판 P4 — 예전에는
 * 여기 보기 목록 복사본이 따로 있었다). 암케어는 '많이'와 '심함'을 가르지 않는다 — 둘 다 회복 루틴이다.
 */
export { HIGH_ARM_FATIGUE, SEVERE_ARM_FATIGUE };

/** 이 컨디션 이하면 회복 — 값은 lib/checkin.ts(매일 운동 계획 · 안전 거름과 같은 값) */
const LOW_CONDITION = LOW_CONDITION_THRESHOLD;

/**
 * 강화 루틴은 최근 7일(오늘 빼고)에 이만큼까지, 어제 했으면 오늘은 회복 — 2026-10-16 김민: "강화는 주 2~3번, 이틀 연속 금지,
 * 나머지 날은 회복 루틴으로". 회전근개 근력 운동은 48시간 쉬어야 다시 세게 할 수 있다(투수 표준 프로그램도 주 3번).
 */
export const STRENGTH_PER_WEEK = 3;

/**
 * 이번 주 강화 n/3 · 연속 주(2026-11-24, ArmCare 의 주간 목표 막대 · Week Streak) — 주는 월요일부터(weekStartKey, 투구 탭 '이번 주'와 같다).
 * 목표는 STRENGTH_PER_WEEK(3). 연속 주는 강화를 2번 이상 한 주가 지난주부터 거꾸로 몇 주 이어졌나(이번 주가 이미 2번이면 이번 주도 센다).
 * 2번인 까닭 — 회전근개 강화는 주 2~3번이면 된다(ArmCare · 투수 표준 프로그램). 3번을 못 채운 주를 끊으면 연속이 너무 쉽게 끊긴다.
 */
export const STREAK_STRENGTH_MIN = 2;
/** 연속 주를 몇 주 전까지 보나 — 불러오는 쪽(lib/armcare/today.ts)이 이만큼(+ 이번 주 6일) 읽는다 */
export const STRENGTH_STREAK_WEEKS = 5;

export function strengthWeekOf(
  dates: Iterable<string>,
  todayKey: string
): { done: number; target: number; streak: number } {
  const days = [...new Set(dates)];
  const countIn = (from: string, to: string) => days.filter((d) => d >= from && d <= to).length;
  const monday = weekStartKey(todayKey);
  const done = countIn(monday, todayKey);
  let streak = 0;
  for (let w = 1; w <= STRENGTH_STREAK_WEEKS; w++) {
    const start = shiftDateKey(monday, -7 * w);
    if (countIn(start, shiftDateKey(start, 6)) < STREAK_STRENGTH_MIN) break;
    streak++;
  }
  if (done >= STREAK_STRENGTH_MIN) streak++;
  return { done, target: STRENGTH_PER_WEEK, streak };
}

/** 최근 강화 루틴을 한 날 — 맞춤 루틴이 강화였고 암케어를 하나라도 체크한 날(lib/armcare/today.ts 가 센다) */
export type RecentStrength = { yesterday: boolean; last7: number; today?: boolean };

/**
 * 오늘 어떤 루틴을 할지 정한다.
 *
 * 회복의 까닭이 여럿이면 앞의 둘만 적는다. 다섯을 늘어놓으면 무엇 때문인지 오히려
 * 안 읽힌다 — 던진 것이 가장 앞이다. 가장 흔하고 가장 분명한 까닭이라서다.
 */
export function decideArmcare({
  facts,
  plan,
  armFatigue,
  state = null,
  recentStrength = null,
}: {
  facts: ReportFacts;
  plan: PitchPlan;
  /** 오늘 체크인의 팔 피로(1~5). 안 적었으면 null */
  armFatigue: number | null;
  /**
   * 오늘 체크인의 팔 통증 자리 · 정도(lib/checkin.ts 의 ArmPain). 안 주면(칸이 생기기 전의 기록) 모르는
   * 것으로 보고 쉬기 — 모르면 보수적으로.
   */
  armPain?: { spots: readonly string[]; level: number | null } | null;
  /**
   * 오늘 상태 한 장(lib/engine/day-state.ts, 2판 P3) — 안 주면 지금까지와 같다. 지금은 등판 신호(outing.role)만 읽는다:
   * 오늘 등판이면 강화 대신 회복 루틴(아래 signals 맨 앞). 투구 계획 · 매일 일정과 같은 날을 말하게(엇갈림 표 C1 · C4).
   */
  state?: Pick<DayState, 'outing'> | null;
  /** 최근 강화 루틴(STRENGTH_PER_WEEK) — 안 주면 세지 않는다(시험 · 옛 호출) */
  recentStrength?: RecentStrength | null;
}): ArmcareDecision {
  /*
   * 통증은 고를 수 있는 것이 아니다. 운동 일정이 멈추는 것과 같은 조건이고
   * (plan.halted), 까닭도 같은 말을 쓴다 — 두 화면이 다른 말을 하면 안 된다.
   *
   * 하나만 푼다 — 오늘 어깨 · 팔꿈치가 '통증'이고, 그 관절의 아픈 자리를 골랐고, '던질 때만' 아프고,
   * 만 15세 이상(나이를 모르면 그대로)이면 통증 루틴. 투구 계획은 그래도 멈춰 있다(던지지 않는다).
   * 자리는 오늘 '통증'인 관절의 것만 센다 — 허리만 아픈 날에 지난 팔꿈치 자리가 루틴을 열지 않게.
   *
   * 재활 때문에 멈춘 투구 계획(plan.rehab)은 통증 쉬기가 아니다 — 재활 중에는 맞춤 루틴 자리에 오늘 재활이 서고
   * (lib/armcare/today.ts), 이 결정은 내 루틴의 '권하지 않는 운동' 표시에만 쓰인다.
   */
  if (plan.halted && !plan.rehab) {
    return {
      kind: 'rest',
      reason:
        plan.haltReason ??
        '통증 기록이 있어 오늘은 팔을 쉬어요. 통증이 이어지면 전문의 진료를 받아보세요.',
    };
  }

  if (plan.rehab && !REHAB_ENABLED) return { kind: 'rest', reason: REHAB_PAUSED_TEXT };

  const p = facts.patterns;
  const pitches = p.lastOutingPitches ?? 0;
  const signals: string[] = [];

  /*
   * 오늘 등판(체크인 '오늘 등판', 또는 어제 '내일 등판' + 오늘 답 없음 — 2판 P3). 기록이 아직 없어도 던질 날이라 등판 날 아침에
   * 강화 루틴을 내지 않는다. 오늘 던진 기록이 이미 있으면 그 기록(아래 '오늘 N구')이 같은 말을 하니 두 번 적지 않는다.
   */
  const afterThrowing =
    state?.outing.role === 'game' && !(pitches > 0 && p.restDays === 0);
  if (afterThrowing) signals.push('오늘 등판');
  /*
   * 내일 등판(못 박힌 날만 — 짐작한 날은 nextDay 가 null) — 등판 전날 회전근개를 세게 지치게 하지 않는다(2026-11-24, ArmCare 의
   * '내일 등판이면 무거운 회전근개 운동 없음'). 날 종류(lib/engine/microcycle.ts)도 outingTomorrow 는 'light' 라 보통 루틴을 권한다.
   * 회복 까닭이 따로 있으면 회복이 이긴다(아래).
   */
  const tomorrowOuting = state?.outing.nextDay === 1;
  /*
   * 어제 팔 부담 — 근력 프로그램의 '경기 다음 날' · 매일 일정의 날 종류(R1 의 어제 쪽 · R2 · R3')와 같은 함수(2판 P4 커밋 F, D3).
   * 어제 던졌어도 가볍게만 던졌으면(캐치볼 20구 · 경기 15구) 여기서는 회복으로 안 간다 — 아래 휴식표가 아직 쉬라고 할 때만.
   */
  const yesterdayArm = yesterdayArmLoadOf(facts);
  if (pitches > 0 && p.restDays === 0) signals.push(`오늘 ${pitches}구`);
  else if (
    pitches > 0 &&
    p.restDays === 1 &&
    (yesterdayArm?.kind === 'hard' || yesterdayArm?.kind === 'moderateSpike')
  ) {
    signals.push(`어제 ${pitches}구`);
  } else {
    /* 어제 '오늘 등판'이라 답했는데 기록이 없다 — 부하를 모르니 던진 다음 날로 본다(C6 결정, 매일 일정은 보조 · 코어) */
    if (yesterdayArm?.kind === 'claimedNoLog') signals.push('어제 등판');
    /*
     * 큰 등판 뒤 아직 쉬어야 하는 날 — 투구 계획이 '쉬세요'라고 하는 그 값이다.
     *
     * 까닭에는 쉬게 만든 그 등판을 적는다. 마지막 투구를 적었더니, 나흘 전 95구
     * 뒤 이틀 전에 캐치볼 10개를 한 날 '2일 전 10구 · 아직 쉬는 기간'이 됐다 — 쉬는
     * 까닭은 95구다. 어제 가볍게 던진 날도 휴식표가 하루 쉬라고 하면 여기서 걸린다(그때는 '어제').
     *
     * 나이를 넘긴다 — 만 14세 이하는 어린 휴식표(투구 계획 plan.ts · 오늘 상태 한 장과 같은 값, 2판 P4 검토). 2판 P4 커밋 F 로 어제 던진
     * 다음 날의 회복이 세게 던진 날 · 힘듦 급증 때만 걸리게 되면서 이 휴식표가 바닥을 지키는데, 나이 없이 부르면 13세가 어제 불펜 50구 50%
     * 를 던진 날 투구 계획은 쉬는 날인데 암케어만 강화 루틴을 냈다.
     */
    const owed = pendingOuting(p, 0, facts.profile.age);
    if (owed) {
      const when = owed.elapsed === 1 ? '어제' : `${owed.elapsed}일 전`;
      signals.push(`${when} ${owed.pitches}구 · 아직 쉬는 기간`);
    }
  }
  if (armFatigue != null && armFatigue >= HIGH_ARM_FATIGUE) {
    signals.push(`팔 피로 '${armFatigueWord(armFatigue) ?? armFatigue}'`);
  }
  if (facts.load.zone === 'danger') signals.push('투구 부하 위험 구간');
  else if (facts.load.zone === 'caution') signals.push('투구 부하 주의 구간');
  const condition = facts.condition.today?.condition;
  if (condition != null && condition <= LOW_CONDITION) {
    signals.push(`컨디션 ${condition}/10`);
  }
  /*
   * 전신 근육통 '심함' — 그날은 트레이닝도 회복·재생 데이다(lib/report/theme.ts). 팔만 제대로
   * 강화하면 두 화면이 다른 말을 한다.
   *
   * '많이'는 넘긴다 — 온몸 값이라 팔이 어떤지는 모르고, 팔은 팔 피로가 본다. 안 적은 날도,
   * 1~5 밖의 값(말이 없는 값 — 까닭에 'null' 이 찍힌다)도 넘긴다.
   */
  const soreness = facts.condition.today?.soreness;
  const soreWord = sorenessWord(soreness);
  if (soreness != null && soreWord && soreness >= SEVERE_SORENESS) {
    signals.push(`전신 근육통 '${soreWord}'`);
  }
  if (plan.recovering) signals.push('최근 통증 기록');
  if (todayPrefsOf(facts).preferredWorkout === '회복') {
    signals.push('오늘은 회복을 고르심');
  }
  /* 강화 횟수는 맨 뒤 — 몸 상태 까닭이 있으면 그것이 먼저 읽힌다 */
  if (recentStrength?.today) signals.push('오늘 어깨·팔 강화를 이미 수행');
  else if (recentStrength?.yesterday) signals.push('어제 강화 루틴');
  else if (recentStrength && recentStrength.last7 >= STRENGTH_PER_WEEK) {
    signals.push(`최근 7일 강화 ${recentStrength.last7}번`);
  }

  if (signals.length > 0) {
    return {
      kind: 'recovery',
      reason: `${signals.slice(0, 2).join(' · ')} → 회복 루틴`,
      ...(afterThrowing ? { afterThrowing: true as const } : {}),
    };
  }
  if (tomorrowOuting) return { kind: 'light', reason: '내일 등판 → 보통 루틴' };
  return {
    kind: 'strength',
    reason:
      p.restDays == null
        ? '최근 투구 기록이 없어요 → 강화 루틴'
        : p.restDays === 1
          ? /* 어제 던졌는데 팔 부담이 작은 날(2판 P4 커밋 F 전에는 회복이었다) — '1일 전'이 아니라 왜 강화인지 */
            `어제 ${pitches}구 · 팔 부담 적음 → 강화 루틴`
          : `마지막 투구 ${p.restDays}일 전 → 강화 루틴`,
  };
}

/* --------------------------------- 루틴 짜기 --------------------------------- */

/**
 * 던진 뒤 며칠 어깨 뒤 풀기(2026-11-24, ArmCare — 던진 다음 며칠은 안쪽 회전 범위를 되찾는 운동을 넣는다). 던지는 팔은 감속을
 * 되풀이하며 어깨 뒤가 굳어 안쪽으로 덜 돈다(lib/armcare/anatomy.ts 의 '어깨 후방' 설명). 운동은 '모빌리티' 분류에 있는 둘 —
 * 크로스바디 스트레치를 먼저 쓴다(어깨를 덜 비트는 쪽). 이름으로 찾는다(재활 표 rehab-regions.ts 와 같은 방식).
 */
export const POST_THROW_MOBILITY_TITLES = ['크로스바디 스트레치', '슬리퍼 스트레치'] as const;
/** 던진 날부터 며칠까지 넣나(0 = 오늘 던짐) */
export const POST_THROW_MOBILITY_DAYS = 3;
/** 이만큼(전력 환산 투구수) 넘게 던진 날만 — 가벼운 캐치볼 다음 날까지 넣지 않는다 */
export const POST_THROW_MOBILITY_MIN_PITCHES = 30;

export function isPostThrowMobility(ex: { title?: string | null }): boolean {
  return (POST_THROW_MOBILITY_TITLES as readonly string[]).includes(ex.title ?? '');
}

/** 던진 뒤 어깨 뒤 풀기를 넣을 날인가 — 넣을 날이면 던진 지 며칠(0~3), 아니면 null */
export function postThrowMobilityDays(facts: ReportFacts): number | null {
  const p = facts.patterns;
  const pitches = p.lastOutingAdjusted ?? p.lastOutingPitches ?? 0;
  if (p.restDays == null || p.restDays > POST_THROW_MOBILITY_DAYS) return null;
  return pitches >= POST_THROW_MOBILITY_MIN_PITCHES ? p.restDays : null;
}

/** 루틴에 넣을 수 있는 운동 — 라이브러리 줄에서 이만큼만 본다 */
export type ArmcareCandidate = {
  id: string;
  category: string;
  /** 이름 — 던진 뒤 어깨 뒤 풀기(isPostThrowMobility)를 알아볼 때만 본다 */
  title?: string;
  intensity: string;
  /** 암케어 단계(ArmcareTier) — 안 적혔으면 강도로 어림한다(armcareTierOf) */
  armcareTier?: string | null;
  equipment: string[];
  /** 키우는 근육, 크게 쓰는 차례로 (lib/armcare/anatomy.ts) */
  targetMuscles: string[];
  sets: number | null;
  reps: number | null;
  holdSeconds: number | null;
  restSeconds: number | null;
  perSide: boolean;
};

export type ArmcareItem = {
  exerciseId: string;
  /** 어느 부위 자리로 들어왔나 — 화면이 부위별로 묶는다 */
  area: ArmcareAreaKey;
  /** 오늘 할 세트. 횟수·버티는 시간은 운동에 적힌 대로 한다. */
  sets: number;
  /** 짝 운동의 exerciseId(pairTitleOf) — 둘은 목록에서 붙어 있고 따라 하기는 한 세트씩 번갈아 한다. 없으면 혼자 하는 운동 */
  pair?: string;
};

/**
 * 짝 운동(2026-12-08 김민) — 같은 도구 · 거의 같은 자세로 반대 근육을 쓰는 둘. 이름의 반대말을 바꿔 찾는다: 튜빙 외회전 0도 ↔ 튜빙 내회전 0도,
 * 튜빙 전완 프로네이션 ↔ 수피네이션 … 새 운동도 이 이름대로 지으면 저절로 짝이 된다. 바꾼 이름의 운동이 없으면 짝이 없다.
 */
const PAIR_WORDS: readonly (readonly [string, string])[] = [
  ['외회전', '내회전'],
  ['프로네이션', '수피네이션'],
  ['플렉션', '익스텐션'],
  ['울나', '래디얼'],
  ['리버스 스로우', '대각선 스로우'],
];

/** 짝 운동의 이름 — 반대말이 없으면 null */
export function pairTitleOf(title: string): string | null {
  for (const [a, b] of PAIR_WORDS) {
    if (title.includes(a)) return title.replace(a, b);
    if (title.includes(b)) return title.replace(b, a);
  }
  return null;
}

/** 저장해 두는 하루치 루틴. DailyArmcare.plan 에 그대로 들어간다. */
export type ArmcareRoutine = {
  /** 모양이 바뀌면 올린다. 옛 기록은 못 읽는 것으로 보고 다시 만들게 한다. */
  version: 1 | 2;
  kind: ArmcareKind;
  reason: string;
  /**
   * 사용자가 권한 것과 다른 것을 골랐으면 그때 권한 종류(2026-11-24). 없으면 권한 대로 만든 루틴이다. 고른 것이 지금도 고를 수 있는
   * 것이면(armcareChoices) 화면은 '구성이 바뀜'으로 보지 않는다.
   */
  recommended?: ArmcareKind;
  /** 쉬기를 고른 날 — items 는 비어 있다(kind 는 권한 종류 그대로) */
  off?: true;
  /** 짧게 짠 루틴(ArmcareLength) — 없으면 보통 */
  length?: 'quick';
  /** 무엇 때문에 무엇을 바꿨는지 — '어깨가 뻐근해 …' */
  notes: string[];
  items: ArmcareItem[];
  /** 대략 걸리는 시간(분) */
  estimatedMinutes: number;
};

/**
 * 채우는 자리(2026-12-12 김민 '전체적으로 너무 적어 · 부위가 골고루') — 첫 바퀴에 여덟 부위를 하나씩 모두 채우고, 시간이 남으면 투수에게 가장
 * 중요한 부위(어깨 뒤쪽 · 견갑 · 팔꿈치 안쪽)를 하나씩 더 넣는다. 시간 한도(BUDGET_MINUTES)를 넘는 뒤 자리는 넣지 않는다.
 */
const ALL_AREAS: readonly ArmcareAreaKey[] = [
  'shoulder-back',
  'scapula',
  'elbow-inner',
  'shoulder-front',
  'elbow-outer',
  'shoulder-top',
  'elbow-front',
  'elbow-back',
];
const SLOTS: Record<FixedKind, readonly ArmcareAreaKey[]> = {
  strength: [...ALL_AREAS, 'shoulder-back', 'scapula', 'elbow-inner'],
  /* 회복 — 견갑부터(던진 다음 날 어깨 뒤보다 견갑을 먼저 깨운다) */
  recovery: ['scapula', 'shoulder-back', ...ALL_AREAS.slice(2), 'scapula', 'shoulder-back'],
  light: [...ALL_AREAS, 'shoulder-back', 'scapula', 'elbow-inner'],
};

/** 강화 루틴 — 한 부위에 강화 단계 운동이 이만큼 안 되면 보통 단계까지 같이 돌려 쓴다(2026-12-12 김민 '부족한 부위는 보통에서') */
const STRONG_MIN = 3;

/**
 * 자리의 뜻에 맞는 주 근육 — 어깨 전방 자리는 외회전과 짝을 이루는 내회전(견갑하근) 자리다.
 *
 * 2026-09-26 어깨 앞의 전면 삼각근·대흉근을 근육 목록에 더하면서, 프론트 레이즈·크로스바디
 * 인처럼 그 둘이 주 근육인 운동도 '어깨 전방' 운동이 됐다. 그대로 두면 이 자리에 프론트
 * 레이즈가 들어와 그날 루틴에서 내회전이 빠진다. 그 운동들은 부위별 보강과 내 루틴에서
 * 그대로 쓴다.
 */
const SLOT_MUSCLES: Partial<Record<ArmcareAreaKey, readonly string[]>> = {
  'shoulder-front': ['견갑하근'],
};

/** 첫 바퀴(여덟 부위) — 시간과 상관없이 채운다(부위가 골고루, 2026-12-12). 두 바퀴째는 시간 한도 안에서만 */
const CORE_SLOTS: Record<FixedKind, number> = { strength: 8, light: 8, recovery: 8 };

/** 개별 기관의 검증된 처방이 아닌 시작 예시. 정리는 한 세트씩만. */
const SLOT_SETS: Record<FixedKind, readonly number[]> = {
  /* 강화 — 어깨 뒤쪽 · 견갑 · 팔꿈치 안쪽 · 어깨 앞쪽은 2세트, 나머지 부위와 두 바퀴째는 1세트 */
  strength: [2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
  recovery: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  light: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
};
/** 필수 자리가 넘겨도 되는 시간 */
const CORE_SLACK_MINUTES = 5;

/**
 * 짧게(2026-11-24, ArmCare 의 Full 30분 / Quick 15분) — 앞 자리만 남기고 시간 한도를 줄인다. 강화는 기본 세 자리(어깨 뒤 · 견갑 ·
 * 팔꿈치 안), 보통 · 회복은 앞 둘. 통증 루틴은 이미 짧아 그대로다.
 */
export type ArmcareLength = 'full' | 'quick';
const QUICK_SLOTS: Record<FixedKind, number> = { strength: 3, light: 2, recovery: 2 };
const QUICK_BUDGET_MINUTES: Record<FixedKind, number> = { strength: 9, light: 5, recovery: 5 };

/** 시간 상한 — 2026-12-12 김민: 코스마다 10분씩 더(강화 15 → 25 · 보통 10 → 20 · 회복 8 → 18). 수행 완료를 위해 억지로 채우지 않는다. */
const BUDGET_MINUTES: Record<ArmcareKind, number> = {
  strength: 25,
  light: 20,
  recovery: 18,
  pain: 10,
};
const SETS: Record<ArmcareKind, number> = { strength: 2, light: 1, recovery: 1, pain: 1 };
/** 넘겨도 되는 시간 — 딱 맞아떨어지는 일이 거의 없다 */
const SLACK_MINUTES = 2;
/** 운동을 바꾸는 데 드는 시간. 밴드를 옮겨 거는 정도라 일정(3분)보다 짧다. */
const SWITCH_MINUTES = 0.5;

/* 회복날에 빼는 장비 — 무게를 싣는 것. 목록은 lib/exercise-meta.ts 의 HEAVY_EQUIPMENT(theme.ts 의 isRecoveryLight 와 같다) */

/**
 * 통증 루틴에서 더 빼는 장비 — 철봉. 매달리기(데드행)는 버티기지만 몸무게가 통째로 팔에 걸린다.
 * 팔꿈치 안쪽이 아픈 날 그 자리의 버티기로 데드행이 들어오면 안 된다(회복날 팔꿈치 자리에서 데드행을
 * 앞세우지 않은 것과 같은 까닭 — 아래 order).
 */
const PAIN_BLOCKED_EQUIPMENT = [...HEAVY_EQUIPMENT, '철봉'];

/**
 * 버티기 — 시간으로 버티고 횟수가 없는 운동. 통증 루틴은 아픈 자리에 이것을 먼저 넣는다(관절을 움직이지
 * 않고 힘을 쓰니 아픈 날에도 하기 쉽다).
 */
function isHold(ex: { holdSeconds?: number | null; reps?: number | null }) {
  return ex.holdSeconds != null && ex.reps == null;
}

/**
 * 루틴에 넣지 않는 운동 — 주 근육이 완요골근이면 해머컬 계열이다. 빼지 않았더니 해머컬이 '팔꿈치 외측' 자리(완요골근의 부위)로
 * 들어왔다 — 그 자리는 손목 젖히기·아래팔 돌리기의 몫이다. 부위별 보강에서는 그대로 보인다.
 *
 * 이두 · 삼두(컬 · 푸시다운)는 2026-12-12 부터 넣는다(김민 '부위가 골고루') — 팔꿈치 앞쪽 · 뒤쪽 자리에만 들어간다(주 근육의 부위).
 */
const ARM_STRENGTH_MUSCLES = ['완요골근'];

const SHOULDER_AREAS: readonly ArmcareAreaKey[] = [
  'shoulder-back',
  'shoulder-front',
  'shoulder-top',
];
const ELBOW_AREAS: readonly ArmcareAreaKey[] = ['elbow-inner', 'elbow-outer'];

/** armcareBlock 이 보는 오늘 체크인의 부위 상태 */
type TodayParts =
  { shoulder?: string; elbow?: string; wrist?: string } | null | undefined;

/**
 * 이 운동을 오늘 루틴에 넣으면 안 되는 까닭 — 넣어도 되면 null.
 *
 * 만들 때(buildArmcareRoutine)와, 만든 뒤에 체크인이 바뀌었는지 볼 때(트레이닝의
 * 암케어 화면) 같은 규칙을 쓴다. 따로 두면 언젠가 어긋난다 — 만들 때라면 뺐을
 * 운동이 몸 상태가 바뀐 뒤에도 말없이 남는다.
 *
 *   arm-strength  해머컬 같은 완요골근 운동 (ARM_STRENGTH_MUSCLES)
 *   tier          회복 루틴에 강화 · 보통 단계(ArmcareTier)
 *   intensity     강화 · 보통은 '중간'까지, 회복은 '낮음'까지, 통증은 버티기면 '중간'까지 · 아니면 '낮음'까지
 *   heavy         회복날에 덤벨·케이블처럼 무게를 싣는 장비 — 90구를 던진 다음 날
 *                 팔꿈치에 덤벨을 드는 운동이 나오면 안 된다. 통증 루틴은 철봉까지 뺀다
 *   stiff         뻐근한 관절을 쓰는, '낮음'을 넘는 운동
 *
 * 뻐근함은 운동이 들어갈 자리가 아니라 운동이 쓰는 관절로 본다. 자리로 봤더니
 * 어깨가 뻐근한 날 견갑 자리에 머리 위 케틀벨 캐리('중간')가 들어왔고, 어깨를 함께
 * 쓰는 케틀벨 바텀업 캐리가 팔꿈치 자리로 들어왔다.
 */
export function armcareBlock(
  ex: ArmcareCandidate,
  kind: ArmcareKind,
  today: TodayParts
): 'not-armcare' | 'arm-strength' | 'tier' | 'intensity' | 'heavy' | 'stiff' | null {
  if (ex.category !== ARMCARE_CATEGORY && !isPostThrowMobility(ex)) return 'not-armcare';
  if (ARM_STRENGTH_MUSCLES.includes(ex.targetMuscles[0] ?? '')) return 'arm-strength';
  /*
   * 단계(ArmcareTier) — 회복 루틴은 회복 단계만(던진 다음 날 같은 날이라 막는다). 강화 · 보통은 막지 않고 자리마다 고른다(tierPool) —
   * 강화 운동이 없으면 보통, 그것도 없으면 회복으로 채워 루틴이 비지 않게. 던진 뒤 어깨 뒤 풀기는 단계와 상관없이 넣는다.
   */
  if (kind === 'recovery' && !isPostThrowMobility(ex) && armcareTierOf(ex) !== '회복') return 'tier';
  /* 강화날에도 '높음'은 넣지 않는다 — 과부하 내리기는 보조가 받아 줘야 하는 방식이라 맞춤 루틴이 저절로 넣지 않는다(lib/armcare/methods.ts) */
  if (kind !== 'recovery' && intensityLevel(ex.intensity) > intensityLevel('중간')) {
    return 'intensity';
  }
  return bodyStateBlock(ex, kind, today);
}

/**
 * 지금 몸 상태로 보면 무리인 까닭 — 괜찮으면 null.
 *
 * armcareBlock 에서 '몸 상태' 몫만 떼어 낸 것이다. 내 루틴(사용자가 직접 고른 운동)에
 * 표시를 달 때 쓴다(2026-09-26 검토). armcareBlock 을 그대로 쓰면 두 가지가 틀렸다 —
 *   · 팔 근력 운동(컬 등)은 'arm-strength'에서 먼저 끝나, 90구 다음 날 무거운 덤벨 컬에도
 *     표시가 안 붙었다.
 *   · 강화날의 '높음' 한도(맞춤 루틴이 정한 것)가 몸 상태처럼 읽혀, 과부하 내리기를 담아 둔
 *     사람에게 아무 일 없는 날에도 매일 '권하지 않는 운동'이 붙었다.
 *
 *   intensity  회복날에 '낮음'을 넘는 운동. 통증 루틴 날에 버티기가 아니면서 '낮음'을 넘는 운동
 *   heavy      회복날에 덤벨·케이블처럼 무게를 싣는 장비. 통증 루틴 날에는 철봉까지
 *   stiff      뻐근한 관절을 쓰는, '낮음'을 넘는 운동
 *
 * 버티기인지는 횟수 · 버티는 시간으로 본다 — 둘을 안 준 운동은 버티기가 아닌 것으로 본다(가벼운 것만 남는다).
 */
export function bodyStateBlock(
  ex: Pick<ArmcareCandidate, 'intensity' | 'equipment' | 'targetMuscles'> &
    Partial<Pick<ArmcareCandidate, 'holdSeconds' | 'reps'>>,
  kind: ArmcareKind,
  today: TodayParts
): 'intensity' | 'heavy' | 'stiff' | null {
  const level = intensityLevel(ex.intensity);
  const light = intensityLevel('낮음');
  if (kind === 'recovery' && level > light) return 'intensity';
  /*
   * 통증 루틴 — 버티기이거나 '낮음' 이하, 그리고 무게를 싣는 장비 없음(2026-10-03 정함). 버티기의 위 한도
   * ('중간')는 armcareBlock 이 강화날과 같이 막는다.
   */
  if (kind === 'pain') {
    if (ex.equipment.some((q) => PAIN_BLOCKED_EQUIPMENT.includes(q))) return 'heavy';
    if (level > light && !isHold(ex)) return 'intensity';
  }
  if (level > light) {
    const joints = areasOf(ex.targetMuscles).map((a) => a.joint);
    if (today?.shoulder === '뻐근' && joints.includes('어깨')) return 'stiff';
    if (
      (today?.elbow === '뻐근' || today?.wrist === '뻐근') &&
      joints.includes('팔꿈치')
    ) {
      return 'stiff';
    }
  }
  return null;
}

/** 운동 하나를 이 세트만큼 했을 때 걸리는 시간(분) */
export function armcareMinutes(ex: ArmcareCandidate, sets: number): number {
  return (minutesForSets(ex, sets) ?? 3 * sets) + SWITCH_MINUTES;
}

/** 같은 입력이면 같은 숫자 — 만든 루틴이 새로고침에 바뀌지 않게 (FNV-1a) */
function mix(id: string, seed: string): number {
  let h = 0x811c9dc5;
  const text = `${seed}:${id}`;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** 루틴의 자리 하나 — 채우는 차례대로 늘어놓는다 */
type Slot = {
  area: ArmcareAreaKey;
  /** 필수 자리 — 시간을 조금 넘겨서라도 채운다(CORE_SLACK_MINUTES) */
  core: boolean;
  /** '낮음' 이하만 — 통증 루틴의 견갑 · 주변 자리 */
  lightOnly: boolean;
  /** 이 자리의 세트 — 없으면 종류의 세트(SETS) */
  sets?: number;
};

/**
 * 통증 루틴의 자리 — 아픈 자리에 따라 그때그때 만든다(2026-10-03 정함).
 *
 *   ① 견갑 하나 + 아픈 자리마다 하나        필수 — 시간을 조금 넘겨도 채운다
 *   ② 아픈 자리마다 하나 더 + 견갑 하나 더   아픈 자리는 최대 둘, 견갑도 둘
 *   ③ 주변 하나 — 어깨가 아프면 어깨의 다른 자리(후방 → 전방 → 상부 중 안 아픈 곳),
 *      팔꿈치가 아프면 어깨 후방. 둘이 같으면 하나만
 *
 * 견갑은 아픈 곳의 부담을 나눠 받는 자리라 맨 앞에 둔다 — 아픈 자리를 여럿 골라 시간이 모자라도
 * 견갑은 빠지지 않는다. 견갑 · 주변은 '낮음' 이하만(lightOnly), 아픈 자리는 버티기면 '중간'까지.
 * 견갑이 아픈 자리면 견갑 자리를 따로 두지 않는다(아픈 자리 몫으로 이미 둘). 시간은 약 10분이라
 * 아픈 자리를 많이 고르면 뒤의 것부터 빠진다. 운동이 모자라면 있는 만큼만 — 무거운 것으로 채우지 않는다.
 */
function painSlots(spots: readonly ArmcareAreaKey[]): Slot[] {
  const pain = ARMCARE_AREAS.filter((a) => spots.includes(a.key));
  const keys = pain.map((a) => a.key);
  const scapula = !keys.includes('scapula');
  const slots: Slot[] = [];
  if (scapula) slots.push({ area: 'scapula', core: true, lightOnly: true });
  for (const area of keys) slots.push({ area, core: true, lightOnly: false });
  for (const area of keys) slots.push({ area, core: false, lightOnly: false });
  if (scapula) slots.push({ area: 'scapula', core: false, lightOnly: true });

  const around = new Set<ArmcareAreaKey>();
  if (pain.some((a) => a.joint === '어깨')) {
    const other = SHOULDER_AREAS.find((key) => !keys.includes(key));
    if (other) around.add(other);
  }
  if (pain.some((a) => a.joint === '팔꿈치') && !keys.includes('shoulder-back')) {
    around.add('shoulder-back');
  }
  for (const area of around) slots.push({ area, core: false, lightOnly: true });
  return slots;
}

export function buildArmcareRoutine({
  decision,
  candidates,
  facts,
  lastDone = new Map(),
  doneToday = new Set(),
  known,
  previous = null,
  seed,
  painSpots = [],
  length = 'full',
  mobility = [],
}: {
  decision: Extract<ArmcareDecision, { kind: ArmcareKind }>;
  /** 장비·경력을 거른 암케어 운동 */
  candidates: ArmcareCandidate[];
  facts: ReportFacts;
  /** 운동마다 마지막으로 한 날(YYYY-MM-DD) — 오래 안 한 것부터 */
  lastDone?: Map<string, string>;
  /** 오늘 이미 체크한 것 — 다시 만들어도 목록에 남긴다 */
  doneToday?: Set<string>;
  /**
   * 오늘 체크한 것을 찾을 목록 — 장비·경력으로 거르기 전의 암케어 전체.
   *
   * 거른 목록(candidates)에서만 찾았더니, 만든 뒤 트레이닝 설정에서 덤벨을 빼고
   * 다시 만들면 아까 체크한 덤벨 운동이 루틴에서 사라져 체크를 풀 수도 없었다.
   * 안 주면 candidates 에서 찾는다.
   */
  known?: ArmcareCandidate[];
  /** 지금 저장된 루틴 — 근육이 안 적힌 운동은 여기 있던 자리를 이어받는다 */
  previous?: ArmcareRoutine | null;
  /** 순서를 섞는 씨앗. 보통은 날짜, 다시 만들 때는 지금 목록을 섞어 넣는다. */
  seed: string;
  /**
   * 통증 루틴의 아픈 자리 — 오늘 체크인에서 고른 것(lib/checkin.ts 의 armPainSpotsFor 로 거른 것).
   * 다른 루틴은 보지 않는다.
   */
  painSpots?: readonly ArmcareAreaKey[];
  /** 짧게면 앞 자리만 · 시간 한도를 줄여 짠다(QUICK_SLOTS). 통증 루틴은 보지 않는다 */
  length?: ArmcareLength;
  /** 던진 뒤 어깨 뒤 풀기 운동(POST_THROW_MOBILITY_TITLES 차례). 던진 지 3일 안이면 하나를 맨 앞에 넣는다 */
  mobility?: ArmcareCandidate[];
}): ArmcareRoutine {
  const kind = decision.kind;
  const notes: string[] = [];
  const today = facts.condition.today;
  const stiffShoulder = today?.shoulder === '뻐근';
  const stiffElbow = today?.elbow === '뻐근' || today?.wrist === '뻐근';

  const areaOf = (ex: ArmcareCandidate) => primaryArea(ex.targetMuscles)?.key ?? null;
  /* 넣어도 되는가 — 만든 뒤에 몸 상태가 바뀌었는지 볼 때도 같은 규칙(armcareBlock) */
  const allowed = (ex: ArmcareCandidate) => armcareBlock(ex, kind, today) == null;

  /*
   * 부위 안에서 무엇부터 볼지.
   *
   *   ① 버티기 먼저 — 어깨 부위만, 회복날과 어깨가 뻐근한 날에
   *   ② 오래 안 한 것부터 — 한 번도 안 한 것이 가장 앞, 날마다 다른 순서로 섞어서
   *
   * 버티기는 어깨에만 앞세운다. 팔꿈치까지 그렇게 했더니 회복날 팔꿈치 자리에
   * 철봉 매달리기(데드행)가 들어왔다 — 버티기이긴 하지만 가벼운 밴드 손목 굽히기가
   * 그 자리의 뜻에 맞다.
   *
   * 통증 루틴은 모든 자리에서 버티기(횟수 없이 시간만)를 앞세운다 — 아픈 날에는 관절을 움직이지 않고
   * 힘을 쓰는 편이 하기 쉽다. 데드행은 철봉이라 이 루틴에 아예 안 들어온다(PAIN_BLOCKED_EQUIPMENT).
   *
   * 같은 날에는 늘 같은 순서다(씨앗이 날짜). 새로고침에 루틴이 바뀌면 안 된다.
   */
  const preferHold = (area: ArmcareAreaKey) =>
    kind === 'pain' ||
    (SHOULDER_AREAS.includes(area) &&
      (kind === 'recovery' || kind === 'light' || stiffShoulder));
  const holds = (ex: ArmcareCandidate) =>
    kind === 'pain' ? isHold(ex) : ex.holdSeconds != null;
  /*
   * 짝 운동 — 통증 루틴은 아픈 자리만 짜서 묶지 않는다. 뻐근한 관절은 버티기 · 하나만 규칙이 먼저라 그 관절 자리도 묶지 않는다.
   * 짝도 오늘 넣어도 되는 운동이어야 한다(장비 · 오늘 한 근육 · 몸 상태 — candidates · allowed).
   */
  const byTitle = new Map(candidates.flatMap((ex) => (ex.title ? [[ex.title, ex] as const] : [])));
  const pairsAt = (area: ArmcareAreaKey) =>
    kind !== 'pain' &&
    !(stiffShoulder && SHOULDER_AREAS.includes(area)) &&
    !(stiffElbow && ELBOW_AREAS.includes(area));
  const partnerOf = (ex: ArmcareCandidate): ArmcareCandidate | null => {
    const title = ex.title ? pairTitleOf(ex.title) : null;
    const p = title ? byTitle.get(title) : undefined;
    return p && !taken.has(p.id) && allowed(p) && areaOf(p) ? p : null;
  };
  /*
   * 오래 안 한 차례가 먼저 — 짝은 둘 중 늦게 한 날로 본다(2026-12-12: 짝이 늘 앞서 같은 운동만 나오고 혼자 하는 운동은 차례가 안 왔다).
   * 같으면 짝 먼저(2026-12-08 김민), 그다음 버티기. 아픈 날 · 어깨가 뻐근한 날의 버티기 먼저는 몸 상태라 차례보다 앞선다.
   */
  const recency = (area: ArmcareAreaKey, ex: ArmcareCandidate) => {
    const own = lastDone.get(ex.id) ?? '';
    const mate = pairsAt(area) ? partnerOf(ex) : null;
    const other = mate ? (lastDone.get(mate.id) ?? '') : '';
    return own > other ? own : other;
  };
  const order = (area: ArmcareAreaKey) => (a: ArmcareCandidate, b: ArmcareCandidate) => {
    const bodyHold = kind === 'pain' || (stiffShoulder && SHOULDER_AREAS.includes(area));
    if (bodyHold) {
      const holdA = holds(a) ? 0 : 1;
      const holdB = holds(b) ? 0 : 1;
      if (holdA !== holdB) return holdA - holdB;
    }
    const lastA = recency(area, a);
    const lastB = recency(area, b);
    if (lastA !== lastB) return lastA < lastB ? -1 : 1;
    if (pairsAt(area)) {
      const pairA = partnerOf(a) ? 0 : 1;
      const pairB = partnerOf(b) ? 0 : 1;
      if (pairA !== pairB) return pairA - pairB;
    }
    if (!bodyHold && preferHold(area)) {
      const holdA = holds(a) ? 0 : 1;
      const holdB = holds(b) ? 0 : 1;
      if (holdA !== holdB) return holdA - holdB;
    }
    return mix(a.id, seed) - mix(b.id, seed);
  };
  /*
   * 자리마다 넣을 단계(2026-12-12) — 강화는 강화 단계로 채우고, 강화 단계가 STRONG_MIN 개 안 되는 부위는 보통까지 같이 돌린다
   * (밴드만 가진 사람 · 견갑처럼 강화 운동이 적은 부위). 그것도 없으면 회복 단계로라도 채운다. 보통은 자리마다 센 쪽(강화 · 보통) ·
   * 가벼운 쪽(회복 · 보통)을 번갈아 섞는다. 회복은 armcareBlock 이 이미 회복 단계만 남긴다.
   */
  const tierPool = (pool: ArmcareCandidate[], unit: number, area: ArmcareAreaKey) => {
    if (kind === 'strength') {
      /* 부위가 넉넉한가는 오늘 이미 넣은 것까지 센다 — 두 바퀴째 자리가 남은 수만 보고 보통으로 내려가지 않게 */
      const rich =
        candidates.filter((ex) => areaOf(ex) === area && fitsSlot(ex, area) && allowed(ex) && armcareTierOf(ex) === '강화').length >= STRONG_MIN;
      const strong = pool.filter((ex) => armcareTierOf(ex) === '강화');
      if (rich && strong.length > 0) return strong;
      const notLight = pool.filter((ex) => armcareTierOf(ex) !== '회복');
      return notLight.length > 0 ? notLight : pool;
    }
    if (kind === 'light') {
      const skip: ArmcareTier = unit % 2 === 0 ? '회복' : '강화';
      const half = pool.filter((ex) => armcareTierOf(ex) !== skip);
      return half.length > 0 ? half : pool;
    }
    return pool;
  };

  const sets = SETS[kind];
  const quick = length === 'quick' && kind !== 'pain';
  const budget = quick ? QUICK_BUDGET_MINUTES[kind] : BUDGET_MINUTES[kind];
  const items: ArmcareItem[] = [];
  const taken = new Set<string>();
  const usedMuscles = new Set<string>();
  let used = 0;
  let elbowCount = 0;
  const byId = new Map((known ?? candidates).map((ex) => [ex.id, ex]));
  const previousArea = new Map(
    (previous?.items ?? []).map((it) => [it.exerciseId, it.area])
  );

  const put = (ex: ArmcareCandidate, area: ArmcareAreaKey, n = sets) => {
    items.push({ exerciseId: ex.id, area, sets: n });
    taken.add(ex.id);
    if (ex.targetMuscles[0]) usedMuscles.add(ex.targetMuscles[0]);
    used += armcareMinutes(ex, n);
    if (ELBOW_AREAS.includes(area)) elbowCount++;
  };

  /*
   * 오늘 이미 체크한 것은 먼저 넣는다. 다시 만들었더니 방금 한 운동이 사라지면
   * 체크를 풀 수도 없고, 한 것을 또 하게 된다.
   *
   * 자리의 뜻(SLOT_MUSCLES)에 안 맞는 운동은 넣기만 하고 자리를 차지하지 않는다. 내
   * 루틴에서 프론트 레이즈를 체크한 날 맞춤 루틴을 만들었더니, 그 운동이 어깨 전방
   * 자리를 가져가 내회전이 빠졌다(2026-09-27 검토).
   */
  const fitsSlot = (ex: ArmcareCandidate, area: ArmcareAreaKey) => {
    const muscles = SLOT_MUSCLES[area];
    return !muscles || muscles.includes(ex.targetMuscles[0] ?? '');
  };
  const slots: Slot[] =
    kind === 'pain'
      ? painSlots(painSpots)
      : SLOTS[kind].slice(0, quick ? QUICK_SLOTS[kind] : undefined).map((area, i) => ({
          area,
          core: i < CORE_SLOTS[kind],
          sets: SLOT_SETS[kind][i],
          lightOnly: false,
        }));
  for (const id of doneToday) {
    const ex = byId.get(id);
    const area = ex ? (areaOf(ex) ?? previousArea.get(id) ?? null) : null;
    if (!ex || !area) continue;
    const at = fitsSlot(ex, area) ? slots.findIndex((s) => s.area === area) : -1;
    if (at >= 0) slots.splice(at, 1);
    put(ex, area);
  }

  /*
   * 던진 뒤 며칠 — 어깨 뒤 풀기 하나를 맨 앞에(1세트, 어깨 뒤 자리를 차지하지 않는다). 오늘 이미 한 것이 있으면 그것을 남긴다.
   * 통증 루틴은 아픈 자리를 늘이지 않게 넣지 않는다.
   */
  const thrownDays = kind === 'pain' ? null : postThrowMobilityDays(facts);
  if (thrownDays != null) {
    const usable = mobility.filter((ex) => isPostThrowMobility(ex) && allowed(ex));
    const pick = usable.find((ex) => doneToday.has(ex.id)) ?? usable[0];
    if (pick && !taken.has(pick.id)) {
      put(pick, 'shoulder-back', 1);
      notes.push(
        `${thrownDays === 0 ? '오늘' : `${thrownDays}일 전`} 던져서 어깨 뒤를 푸는 스트레치를 넣었어요. 안쪽으로 도는 범위를 되찾아요.`
      );
    }
  }

  /*
   * 부위가 빈 까닭을 가른다 — 가진 장비·경력에 그 부위 운동이 아예 없는가(noGear),
   * 있는데 오늘 규칙(회복날의 가벼운 것만·뻐근한 관절)에 걸렸는가(byRule). 둘을
   * 한 말로 적었더니, 덤벨을 가진 사람에게 회복날마다 '가진 장비로 할 수 있는
   * 운동이 없어'라고 했다.
   */
  const noGear = new Set<ArmcareAreaKey>();
  const byRule = new Set<ArmcareAreaKey>();
  /* 짝이 채운 자리 — 그 부위의 다음 자리 하나를 건너뛴다(외회전을 넣으면 내회전이 어깨 앞쪽 자리를 채운다) */
  const claimed: ArmcareAreaKey[] = [];
  for (const [unit, { area, core, lightOnly, sets: slotSets = sets }] of slots.entries()) {
    const filled = claimed.indexOf(area);
    if (filled >= 0) {
      claimed.splice(filled, 1);
      continue;
    }
    /* 팔꿈치가 뻐근하면 전완은 하나만 */
    if (stiffElbow && ELBOW_AREAS.includes(area) && elbowCount >= 1) continue;

    const inArea = candidates.filter(
      (ex) => !taken.has(ex.id) && areaOf(ex) === area && fitsSlot(ex, area)
    );
    /* 통증 루틴의 견갑 · 주변 자리는 버티기여도 '낮음' 이하만(painSlots) */
    const pool = tierPool(
      inArea.filter(
        (ex) =>
          allowed(ex) &&
          (!lightOnly || intensityLevel(ex.intensity) <= intensityLevel('낮음'))
      ),
      unit,
      area
    ).sort(order(area));
    if (pool.length === 0) {
      (inArea.length === 0 ? noGear : byRule).add(area);
      continue;
    }
    /*
     * 같은 근육이 겹치지 않게 한 바퀴 미룬다 — 견갑 둘이 둘 다 Y 레이즈 계열
     * (하부 승모근)이면 전거근이 빠진다. 겹치지 않는 것이 없으면 겹쳐도 넣는다.
     */
    const fresh = pool.filter((ex) => !usedMuscles.has(ex.targetMuscles[0] ?? ''));
    /* 첫 바퀴(여덟 부위)는 시간과 상관없이 하나씩 꼭 넣는다 — 부위가 골고루(2026-12-12). 통증 루틴은 약 10분 그대로(아픈 자리를 많이 고르면 뒤부터 빠진다) */
    const cap = core && kind !== 'pain' ? Infinity : budget + (core ? CORE_SLACK_MINUTES : SLACK_MINUTES);
    /* 짝이 있으면 둘의 시간을 함께 본다 — 둘이 넘치면 짝 없이 하나만 들어갈 운동을 찾는다 */
    const partnerFor = (ex: ArmcareCandidate) => (pairsAt(area) ? partnerOf(ex) : null);
    const cost = (ex: ArmcareCandidate, partner: ArmcareCandidate | null) =>
      armcareMinutes(ex, slotSets) + (partner ? armcareMinutes(partner, slotSets) : 0);
    let next: ArmcareCandidate | undefined;
    let partner: ArmcareCandidate | null = null;
    for (const ex of [...fresh, ...pool]) {
      const p = partnerFor(ex);
      if (used + cost(ex, p) <= cap) {
        next = ex;
        partner = p;
        break;
      }
      if (!next && used + cost(ex, null) <= cap && !p) next = ex;
    }
    if (next) {
      put(next, area, slotSets);
      if (partner) {
        const at = areaOf(partner)!;
        put(partner, at, slotSets);
        claimed.push(at);
      }
    }
  }

  if (kind === 'pain') {
    notes.push(
      '아픈 자리는 버티기와 가벼운 운동만, 모두 1세트예요. 통증 없는 범위에서 하고, 하다가 아프면 바로 멈추세요.'
    );
  }
  if (stiffShoulder) {
    notes.push(
      '어깨가 뻐근해서 어깨를 쓰는 운동은 가벼운 것과 버티기 위주로 골랐어요.'
    );
  }
  if (stiffElbow) {
    notes.push('팔꿈치·손목이 뻐근해서 전완 운동은 가벼운 것 하나만 넣었어요.');
  }
  /* 조사는 붙는 낱말에 맞춘다 — '어깨 상부은'이 실제로 나왔다(lib/korean) */
  const emptyLabels = (keys: Set<ArmcareAreaKey>) =>
    ARMCARE_AREAS.filter(
      (a) => keys.has(a.key) && !items.some((it) => it.area === a.key)
    ).map((a) => a.label);
  const gearGaps = emptyLabels(noGear);
  if (gearGaps.length > 0) {
    notes.push(
      `가진 장비로 할 수 있는 운동이 없어 ${withJosa(gearGaps.join('·'), '은/는')} 뺐어요.`
    );
  }
  const ruleGaps = emptyLabels(byRule).filter((label) => !gearGaps.includes(label));
  if (ruleGaps.length > 0) {
    const list = withJosa(ruleGaps.join('·'), '은/는');
    notes.push(
      kind === 'pain'
        ? `아픈 날에 맞는 버티기 · 가벼운 운동이 없어 ${list} 뺐어요.`
        : `${ARMCARE_KIND_TEXT[kind].label}에 맞는 운동이 없어 ${list} 뺐어요.`
    );
  }

  /*
   * 화면에는 부위 차례로 — 어깨에서 팔꿈치로. 부위별 보강과 같은 차례(ARMCARE_AREAS)
   * 라 부위마다 자리가 하나씩이다. 채우는 차례(SLOTS)로 늘어놓았더니 어깨 사이에
   * 팔꿈치가 끼었고, 팔꿈치 후방·전방이 같은 자리가 되어 제목이 두 번 나왔다.
   */
  const areaRank = (key: ArmcareAreaKey) =>
    ARMCARE_AREAS.findIndex((a) => a.key === key);
  items.sort((a, b) => areaRank(a.area) - areaRank(b.area));

  return {
    version: 2,
    kind,
    reason: decision.reason,
    notes,
    items: kind === 'pain' ? items : linkPairs(items, (id) => byId.get(id)?.title),
    estimatedMinutes: Math.round(used),
    ...(quick ? { length: 'quick' as const } : {}),
  };
}

/**
 * 루틴에 둘 다 든 짝을 잇고 붙여 놓는다 — 앞 운동(부위 차례로 먼저인 쪽: 외회전 · 안쪽 전완) 바로 뒤에 짝. 짝이 아닌 운동의 차례는 그대로.
 * 오늘 이미 한 운동 · 던진 뒤 풀기처럼 자리 밖에서 들어온 둘도 짝이면 잇는다.
 */
export function linkPairs(items: ArmcareItem[], titleOf: (id: string) => string | undefined): ArmcareItem[] {
  const byTitle = new Map(items.flatMap((it) => {
    const t = titleOf(it.exerciseId);
    return t ? [[t, it] as const] : [];
  }));
  const partner = new Map<ArmcareItem, ArmcareItem>();
  for (const it of items) {
    const t = titleOf(it.exerciseId);
    const other = t ? byTitle.get(pairTitleOf(t) ?? '') : undefined;
    if (other && other !== it && !partner.has(other)) {
      partner.set(it, other);
      partner.set(other, it);
    }
  }
  /* 예전 짝 표시는 버리고 지금 짝으로만 */
  const as = (it: ArmcareItem, mate?: ArmcareItem): ArmcareItem => ({
    exerciseId: it.exerciseId,
    area: it.area,
    sets: it.sets,
    ...(mate ? { pair: mate.exerciseId } : {}),
  });
  const out: ArmcareItem[] = [];
  const placed = new Set<ArmcareItem>();
  for (const it of items) {
    if (placed.has(it)) continue;
    const p = partner.get(it);
    out.push(as(it, p));
    placed.add(it);
    if (p && !placed.has(p)) {
      out.push(as(p, it));
      placed.add(p);
    }
  }
  return out;
}

/**
 * 목록에서 짝의 자리 — 붙어 있는 둘이 서로를 짝으로 가리킬 때만 앞은 'first', 뒤는 'second'. 하나가 빠졌거나(숨김 · 몸 상태) 바뀌었으면 혼자 하는 운동.
 * 목록 화면(lib/armcare/today-load.ts)과 따라 하기(lib/armcare/play-load.ts)가 거른 뒤의 목록으로 같이 셈한다.
 */
export function pairRoles(list: readonly { exerciseId: string; pair?: string }[]): ('first' | 'second' | undefined)[] {
  const roles: ('first' | 'second' | undefined)[] = list.map(() => undefined);
  for (let i = 0; i + 1 < list.length; i++) {
    if (!roles[i] && list[i].pair === list[i + 1].exerciseId && list[i + 1].pair === list[i].exerciseId) {
      roles[i] = 'first';
      roles[i + 1] = 'second';
    }
  }
  return roles;
}

/**
 * 저장해 둔 루틴을 읽는다. 모양이 다르면 없는 것으로 본다 — 억지로 읽다 화면
 * 곳곳에서 값이 비어 터지는 것보다 다시 만들게 하는 편이 낫다.
 */
export function readArmcareRoutine(value: unknown): ArmcareRoutine | null {
  if (!value || typeof value !== 'object') return null;
  const routine = value as Partial<ArmcareRoutine>;
  if ((routine.version !== 1 && routine.version !== 2) || !Array.isArray(routine.items)) return null;
  if (
    routine.kind !== 'recovery' &&
    routine.kind !== 'light' &&
    routine.kind !== 'strength' &&
    routine.kind !== 'pain'
  ) {
    return null;
  }
  return routine as ArmcareRoutine;
}

/**
 * 루틴 종류의 이름 — 화면(맞춤 루틴 · 따라하기)이 같은 말을 쓴다.
 *
 * 한 줄 설명(desc)도 있었는데 어느 화면에도 나오지 않아 뺐다(2026-09-26 검토). 왜 그
 * 루틴인지는 그날의 까닭(decision.reason)이 말한다.
 */
export const ARMCARE_KIND_TEXT: Record<ArmcareKind, { label: string }> = {
  recovery: { label: '회복 루틴' },
  light: { label: '보통 루틴' },
  strength: { label: '강화 루틴' },
  pain: { label: '통증 루틴' },
};
