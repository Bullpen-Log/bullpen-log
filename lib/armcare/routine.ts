import {
  HIGH_ARM_FATIGUE,
  SEVERE_ARM_FATIGUE,
  SEVERE_SORENESS,
  armFatigueWord,
  sorenessWord,
} from '@/lib/checkin';
import { REHAB_PAUSED_TEXT } from '@/lib/armcare/rehab-regions';
import { yesterdayArmLoadOf } from '@/lib/engine/arm-load';
import { intensityLevel, minutesForSets } from '@/lib/exercise-meta';
import { STRONG_EFFORT_PCT } from '@/lib/pitch-effort';
import { isHardOuting, todayPrefsOf, type ReportFacts } from '@/lib/report/facts';
import { loadSignalOf } from '@/lib/report/arm-status';
import { pitchWorkload } from '@/lib/report/pitch-workload';
import { pendingOuting, type PitchPlan } from '@/lib/report/plan';
import type { DayState } from '@/lib/engine/day-state';
import { withJosa } from '@/lib/korean';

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
export type ArmcareKind = 'recovery' | 'light' | 'strength';

/**
 * 사용자가 고를 수 있는 것 — 루틴 종류 셋과 쉬기(2026-11-24, ArmCare 의 '추천 하나 + 다른 선택 둘').
 * 권한 것보다 가벼운 쪽만 고른다 — 몸 상태가 회복을 말하는 날에 강화를 고를 수는 없다(armcareChoices).
 */
export type ArmcareChoice = 'strength' | 'light' | 'recovery' | 'off';

/**
 * 권한 루틴 말고 고를 수 있는 것 — 더 가벼운 루틴과 쉬기. 쉬는 날(rest)은 고를 것이 없다.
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

// 완료 이력과 투구 후 정리 운동은 새로 구성할 운동 비율에서 제외한다.
export function tierIssue(kind: ArmcareKind, exercises: readonly ArmcareCandidate[]): string | null {
  const tiers = exercises.filter((ex) => !isPostThrowMobility(ex)).map(armcareTierOf);
  if (!tiers.length) return '새 루틴에 넣을 수 있는 운동이 없어요.';
  if (kind === 'strength' && tiers.filter((t) => t === '강화').length < 2)
    return '지금 조건에서는 강화 운동을 2개 이상 넣을 수 없어요. 장비를 확인하거나 다른 단계를 골라 주세요.';
  if (kind === 'light' && tiers.filter((t) => t === '강화').length * 4 > tiers.length)
    return '보통 단계에서 강화 운동은 전체의 4분의 1까지만 넣을 수 있어요.';
  if (kind === 'light' && tiers.filter((t) => t === '보통').length * 2 <= tiers.length)
    return '지금은 보통 단계의 운동이 부족해요. 장비를 확인하거나 다른 단계를 골라 주세요.';
  if (kind === 'recovery' && tiers.some((t) => t !== '회복')) return '회복 단계에는 회복 운동만 넣을 수 있어요.';
  return null;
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
export const ARMCARE_OFF_TEXT = { label: '쉬는 날', reason: '오늘은 쉬는 날로 정했어요.' };

type FixedKind = ArmcareKind;

/** 루틴을 고르는 까닭 — 쉬는 날에는 루틴이 없다 */
export type ArmcareDecision =
  | { kind: 'rest'; reason: string }
  | {
      kind: ArmcareKind;
      /** 화면 맨 위의 한 줄 — '어제 85구 · 팔 피로 많이 → 회복 루틴' */
      reason: string;
      /** 오늘 등판인데 아직 안 던진 날 — 루틴은 그대로, 화면에 AFTER_THROWING_TEXT 한 줄 */
      afterThrowing?: true;
      /** 연속·주간 부하 때문에 보통까지만 열릴 때는 강화 동작도 섞지 않는다. */
      excludeStrength?: true;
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

/** 암케어만 4점까지 보통을 허용한다. 일반 운동의 컨디션 기준은 별도로 유지한다. */
const NORMAL_CONDITION_MIN = 4;

// 직접 선택하는 암케어는 컨디션 7점부터 이틀 연속 강화 가능. 코치 주간 제안의 배치는 별도다.
const CONSECUTIVE_STRENGTH_MIN = 7;
export const STRENGTH_PER_WEEK = 4;

/** 오늘 포함 최근 7일. last7은 오늘 선택 전의 6일간 부하 일수이고 오늘은 이어하기와 추가 생성을 구분한다. */
export type RecentStrength = {
  yesterday: boolean;
  dayBeforeYesterday?: boolean;
  last7: number;
  today?: boolean;
};

/**
 * 몸 상태가 허용하는 가장 높은 단계를 정한다. 실제 단계는 사용자가 선택한다.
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
  strengthDays,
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
  /** 일반 웨이트의 어깨·팔 부하를 제외한 실제 암케어 강화 수행일 수 */
  strengthDays?: number;
}): ArmcareDecision {
  /*
   * 통증은 고를 수 있는 것이 아니다. 운동 일정이 멈추는 것과 같은 조건이고
   * (plan.halted), 까닭도 같은 말을 쓴다 — 두 화면이 다른 말을 하면 안 된다.
   */
  if (plan.halted && !plan.rehab) {
    return {
      kind: 'rest',
      reason:
        plan.haltReason ??
        '통증을 기록했어요. 오늘은 팔을 쉬게 해 주세요. 통증이 이어지면 전문의 진료를 받아보세요.',
    };
  }

  if (plan.rehab) return { kind: 'rest', reason: REHAB_PAUSED_TEXT };

  const p = facts.patterns;
  const pitches = p.lastOutingPitches ?? 0;
  const signals: string[] = [];

  const threwToday = pitches > 0 && p.restDays === 0;
  const afterThrowing = state?.outing.role === 'game' && !threwToday;
  if (afterThrowing) signals.push('오늘 등판');
  const tomorrowOuting = state?.outing.nextDay === 1;
  const todayLoad = p.hardOutings?.find((o) => o.daysAgo === 0);
  // 당일 가벼운 투구 기록은 그 자체로 단계를 내리지 않는다. 합계와 세션별 최고 강도는 따로 본다.
  if (threwToday) {
    if (!todayLoad || todayLoad.load == null || p.todayPeakEffortPct == null) {
      signals.push('오늘 ' + pitches + '구 · 강도 확인 필요');
    } else if (p.todayPeakEffortPct >= STRONG_EFFORT_PCT) {
      signals.push('오늘 ' + pitches + '구 · 고강도 투구');
    } else if (isHardOuting(todayLoad)) {
      signals.push('오늘 ' + pitches + '구 · 강한 투구 기록');
    }
  }

  // 오늘 가볍게 던졌어도 어제의 큰 부하와 이전 투구의 휴식 기간은 그대로 확인한다.
  const limitedByToday = threwToday && signals.length > 0;
  const yesterdayArm = yesterdayArmLoadOf(facts);
  if (yesterdayArm?.outing) signals.push('어제 ' + yesterdayArm.outing.pitches + '구');
  else if (yesterdayArm?.kind === 'claimedNoLog') signals.push('어제 등판');
  const owed = pendingOuting(p, 0, facts.profile.age);
  if (owed && !(owed.elapsed === 0 && limitedByToday) && !(owed.elapsed === 1 && yesterdayArm?.outing)) {
    const when = owed.elapsed === 0 ? '오늘' : owed.elapsed === 1 ? '어제' : owed.elapsed + '일 전';
    signals.push(when + ' ' + owed.pitches + '구 · 아직 쉬는 기간');
  }
  if (armFatigue != null && armFatigue >= HIGH_ARM_FATIGUE) {
    signals.push(`팔 피로 '${armFatigueWord(armFatigue) ?? armFatigue}'`);
  }
  // 최근 투구량은 훈련 부하 화면과 같은 값이다. 평소 대비 급증은 별도 회복 사유로 남긴다.
  const pitch = pitchWorkload(p.hardOutings).level;
  const trend = loadSignalOf(facts.load);
  if (pitch === 'high' || pitch === 'elevated') {
    if (!limitedByToday && !yesterdayArm?.outing && !owed)
      signals.push(pitch === 'high' ? '최근 투구 부하 높음' : '최근 강한 투구 기록');
  } else if (trend.level === 'danger' || trend.level === 'caution') {
    if (trend.kind === 'lowBase') signals.push('평소보다 투구량이 늘었어요');
    else if (pitch === 'unknown') {
      signals.push(trend.level === 'danger' ? '투구 부하 위험 구간' : '투구 부하 주의 구간');
    } else {
      signals.push(trend.level === 'danger' ? '평소보다 투구량이 크게 늘었어요' : '평소보다 투구량이 늘었어요');
    }
  }
  const condition = facts.condition.today?.condition;
  if (condition != null && condition < NORMAL_CONDITION_MIN) {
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
  const choseRecovery = todayPrefsOf(facts).preferredWorkout === '회복';
  if (choseRecovery) signals.push('오늘 회복 운동 선택');
  // 오늘 이미 수행한 부하와 투구·통증·피로 제한은 컨디션이 좋아도 그대로 적용한다.
  if (recentStrength?.today) signals.push('오늘 어깨·팔 강화 완료');

  if (signals.length > 0) {
    return {
      kind: 'recovery',
      reason: choseRecovery && signals.length === 1
        ? '오늘 회복 운동을 선택해서 암케어도 회복 단계로 진행해요.'
        : `${signals.slice(0, 2).join(' · ')} → 회복 루틴`,
      ...(afterThrowing ? { afterThrowing: true as const } : {}),
    };
  }
  if (recentStrength) {
    const { yesterday, dayBeforeYesterday, last7 } = recentStrength;
    const good = condition != null && condition >= CONSECUTIVE_STRENGTH_MIN;
    const weekFull = last7 >= STRENGTH_PER_WEEK;
    // 어제 하루만 했다면 주간 한도 안에서 오늘도 강화할 수 있다.
    if (weekFull || (yesterday && (!good || dayBeforeYesterday))) {
      const reason = weekFull
        ? strengthDays == null
          ? `최근 7일 강화 ${last7}번`
          : `최근 7일 어깨·팔 부하 ${last7}일 중 암케어 강화 ${strengthDays}일`
        : dayBeforeYesterday ? '이틀 연속 어깨·팔 운동 수행' : '어제 어깨·팔 운동 수행';
      return good
        ? { kind: 'light', reason: reason + ' → 보통까지 선택 가능', excludeStrength: true }
        : { kind: 'recovery', reason: reason + ' → 회복 루틴' };
    }
  }
  if (condition === NORMAL_CONDITION_MIN) return { kind: 'light', reason: '컨디션 ' + condition + '/10 → 보통 루틴' };
  if (tomorrowOuting) return { kind: 'light', reason: '내일 등판 → 보통 루틴' };
  if (recentStrength?.yesterday) return { kind: 'strength', reason: `컨디션 ${condition}/10 · 이틀 연속 강화 선택 가능` };
  if (threwToday) return { kind: 'strength', reason: '오늘 ' + pitches + '구 · 강화까지 선택 가능' };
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
  equipment?: string[];
  /** 새 구성 전에 이미 마친 항목. 이력으로만 유지하고 새 처방과 구분한다. */
  carriedIds?: string[];
  /** 쉬기를 고른 날 — items 는 비어 있다(kind 는 권한 종류 그대로) */
  off?: true;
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
  /* 회복은 견갑부터 한 바퀴만. 시간에 여유가 있어도 더 넣지 않는다. */
  recovery: ['scapula', 'shoulder-back', ...ALL_AREAS.slice(2)],
  light: [...ALL_AREAS, 'shoulder-back', 'scapula', 'elbow-inner'],
};

// 첫 여덟 부위에서 강화는 네 동작을 우선한다. 저장과 교체의 하한은 두 동작이다.
const PREFERRED_STRENGTH = 4;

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

/** 강화·보통은 첫 바퀴를 우선한다. 회복은 첫 바퀴부터 시간과 세트 상한을 지킨다. */
const CORE_SLOTS: Record<FixedKind, number> = { strength: 8, light: 8, recovery: 8 };

/** 개별 기관의 검증된 처방이 아닌 시작 예시. 정리는 한 세트씩만. */
const SLOT_SETS: Record<FixedKind, readonly number[]> = {
  /* 강화 — 어깨 뒤쪽 · 견갑 · 팔꿈치 안쪽 · 어깨 앞쪽은 2세트, 나머지 부위와 두 바퀴째는 1세트 */
  strength: [2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
  recovery: ALL_AREAS.map(() => 1),
  light: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
};

/** 시간 상한 — 2026-12-12 김민: 코스마다 10분씩 더(강화 15 → 25 · 보통 10 → 20 · 회복 8 → 18). 수행 완료를 위해 억지로 채우지 않는다. */
const BUDGET_MINUTES: Record<ArmcareKind, number> = {
  strength: 25,
  light: 20,
  recovery: 18,
};
// 회복은 짝도 각각 한 세트로 계산하고, 이미 마친 세트와 투구 후 스트레칭도 합산한다.
export const RECOVERY_MAX_SETS = ALL_AREAS.length;
export const RECOVERY_MAX_MINUTES = BUDGET_MINUTES.recovery;
export function fitsRecoveryBudget(sets: number, minutes: number): boolean {
  // 초를 분으로 환산해 더한 값의 부동소수점 오차만 허용한다.
  return sets <= RECOVERY_MAX_SETS && minutes <= RECOVERY_MAX_MINUTES + 1e-9;
}
const SETS: Record<ArmcareKind, number> = { strength: 2, light: 1, recovery: 1 };
/** 넘겨도 되는 시간 — 딱 맞아떨어지는 일이 거의 없다 */
const SLACK_MINUTES = 2;
/** 운동을 바꾸는 데 드는 시간. 밴드를 옮겨 거는 정도라 일정(3분)보다 짧다. */
const SWITCH_MINUTES = 0.5;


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
 *                 팔꿈치에 덤벨을 드는 운동이 나오면 안 된다.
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
): 'not-armcare' | 'arm-strength' | 'tier' | 'intensity' | 'stiff' | null {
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
 *   intensity  회복날에 '낮음'을 넘는 운동.
 *   stiff      뻐근한 관절을 쓰는, '낮음'을 넘는 운동
 *
 * 버티기인지는 횟수 · 버티는 시간으로 본다 — 둘을 안 준 운동은 버티기가 아닌 것으로 본다(가벼운 것만 남는다).
 */
export function bodyStateBlock(
  ex: Pick<ArmcareCandidate, 'intensity' | 'equipment' | 'targetMuscles'> &
    Partial<Pick<ArmcareCandidate, 'holdSeconds' | 'reps'>>,
  kind: ArmcareKind,
  today: TodayParts
): 'intensity' | 'stiff' | null {
  const level = intensityLevel(ex.intensity);
  const light = intensityLevel('낮음');
  if (kind === 'recovery' && level > light) return 'intensity';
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
  /** 필수 자리 — 시간을 조금 넘겨서라도 채운다 */
  core: boolean;
  /** 이 자리의 세트 — 없으면 종류의 세트(SETS) */
  sets?: number;
};

export function buildArmcareRoutine(input: ArmcareBuildInput): ArmcareRoutine {
  const first = assembleRoutine(input, false);
  if (first.kind !== 'light') return first;

  // 보통 과반을 못 채웠을 때만 섞기보다 보통 후보를 먼저 쓴다.
  // 동일한 부위·장비·몸 상태·완료 이력·시간 규칙을 적용하고, 실패하면 저장 단계에서 거절한다.
  const valid = (routine: ArmcareRoutine) => {
    const fresh = new Set(routine.items.filter((it) => !input.doneToday?.has(it.exerciseId)).map((it) => it.exerciseId));
    return !tierIssue('light', input.candidates.filter((ex) => fresh.has(ex.id)));
  };
  if (valid(first)) return first;
  const retry = assembleRoutine(input, true);
  return valid(retry) ? retry : first;
}

type ArmcareBuildInput = {
  decision: Extract<ArmcareDecision, { kind: ArmcareKind }>;
  /** 장비·경력을 거른 암케어 운동 */
  candidates: ArmcareCandidate[];
  facts: ReportFacts;
  /** 운동마다 마지막으로 한 날(YYYY-MM-DD) — 오래 안 한 것부터 */
  lastDone?: Map<string, string>;
  /** 오늘 이미 체크한 것 — 다시 만들어도 목록에 남긴다 */
  doneToday?: Set<string>;
  setsToday?: ReadonlyMap<string, number>;
  recentWork?: ReadonlyMap<string, number>;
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
  /** 던진 뒤 어깨 뒤 풀기 운동(POST_THROW_MOBILITY_TITLES 차례). 던진 지 3일 안이면 하나를 맨 앞에 넣는다 */
  mobility?: ArmcareCandidate[];
};

function assembleRoutine({
  decision,
  candidates,
  facts,
  lastDone = new Map(),
  doneToday = new Set(),
  setsToday = new Map(),
  recentWork = new Map(),
  known,
  previous = null,
  seed,
  mobility = [],
}: ArmcareBuildInput, preferNormal: boolean): ArmcareRoutine {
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
   * 같은 날에는 늘 같은 순서다(씨앗이 날짜). 새로고침에 루틴이 바뀌면 안 된다.
   */
  const preferHold = (area: ArmcareAreaKey) =>
    (SHOULDER_AREAS.includes(area) &&
      (kind === 'recovery' || kind === 'light' || stiffShoulder));
  const holds = (ex: ArmcareCandidate) =>
    ex.holdSeconds != null;
  /*
   * 짝 운동 — 뻐근한 관절은 버티기 · 하나만 규칙이 먼저라 그 관절 자리도 묶지 않는다.
   * 짝도 오늘 넣어도 되는 운동이어야 한다(장비 · 오늘 한 근육 · 몸 상태 — candidates · allowed).
   */
  const byTitle = new Map(candidates.flatMap((ex) => (ex.title ? [[ex.title, ex] as const] : [])));
  const pairsAt = (area: ArmcareAreaKey) =>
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
    const bodyHold = (stiffShoulder && SHOULDER_AREAS.includes(area));
    if (bodyHold) {
      const holdA = holds(a) ? 0 : 1;
      const holdB = holds(b) ? 0 : 1;
      if (holdA !== holdB) return holdA - holdB;
    }
    const lastA = recency(area, a);
    const lastB = recency(area, b);
    if (lastA !== lastB) return lastA < lastB ? -1 : 1;
    // 같은 날 수행한 동급 후보끼리만 비교한다. 강도 제한과 휴식 규칙보다 앞서지 않는다.
    // 완료만 표시한 운동은 수행량 0으로 간주해 우선하지 않는다.
    const workA = recentWork.get(a.id) ?? Infinity;
    const workB = recentWork.get(b.id) ?? Infinity;
    if (workA !== workB) return workA - workB;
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
  // 짝과 완료 이력을 물리적인 자리 번호로 세면 비율이 깨진다. 새로 고른 운동 수를 기준으로 한다.
  const counts: Record<ArmcareTier, number> = { 강화: 0, 보통: 0, 회복: 0 };
  const tierPool = (pool: ArmcareCandidate[], core: boolean) => {
    if (kind === 'recovery') return pool;
    const strong = pool.filter((ex) => armcareTierOf(ex) === '강화');
    const normal = pool.filter((ex) => armcareTierOf(ex) === '보통');
    const recovery = pool.filter((ex) => armcareTierOf(ex) === '회복');
    if (kind === 'strength') {
      if (strong.length && counts.강화 < PREFERRED_STRENGTH) return strong;
      // 강화가 확보되면 한 부위에 반복해서 몰리지 않도록 남은 자리를 분배한다.
      if (counts.강화 >= 2 && !counts.회복 && recovery.length && !strong.length && counts.보통 >= 2) return recovery;
      if (normal.length) return normal;
      return strong.length ? strong : recovery;
    }
    // 보통은 기본 한 바퀴에 두 번 가벼운 동작을 섞고, 추가 자리에 한 번 더 넣는다.
    if (preferNormal && normal.length) return normal;
    const lightTarget = core ? Math.min(2, Math.floor(counts.보통 / 2)) : 3;
    if (recovery.length && counts.회복 < lightTarget) return recovery;
    if (normal.length) return normal;
    if (recovery.length && (counts.강화 || counts.보통)) return recovery;
    return strong.length ? strong : recovery;
  };

  const sets = SETS[kind];
  const budget = BUDGET_MINUTES[kind];
  const items: ArmcareItem[] = [];
  const taken = new Set<string>();
  const usedMuscles = new Set<string>();
  let used = 0;
  let usedSets = 0;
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
    usedSets += n;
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
    SLOTS[kind].map((area, i) => ({
          area,
          core: i < CORE_SLOTS[kind],
          sets: SLOT_SETS[kind][i],
        }));
  const fitsRecovery = (extraSets: number, minutes: number) =>
    fitsRecoveryBudget(usedSets + extraSets, used + minutes);
  for (const id of doneToday) {
    const ex = byId.get(id);
    if (!ex) continue;
    const area = isPostThrowMobility(ex) ? 'shoulder-back' : areaOf(ex) ?? previousArea.get(id);
    if (!area) continue;
    const at = fitsSlot(ex, area) ? slots.findIndex((s) => s.area === area) : -1;
    if (at >= 0) slots.splice(at, 1);
    put(ex, area, setsToday.get(id) ?? previous?.items.find((it) => it.exerciseId === id)?.sets ?? sets);
  }

  /*
   * 던진 뒤 어깨 뒤 풀기 한 세트. 회복에서는 어깨 뒤 자리를 쓰고 강화·보통에서는 별도로 넣는다.
   */
  const thrownDays = postThrowMobilityDays(facts);
  if (thrownDays != null) {
    const usable = mobility.filter((ex) => isPostThrowMobility(ex) && allowed(ex));
    const pick = usable.find((ex) => doneToday.has(ex.id)) ?? usable[0];
    const back = slots.findIndex((s) => s.area === 'shoulder-back');
    if (pick && !taken.has(pick.id) &&
        (kind !== 'recovery' || (back >= 0 && fitsRecovery(1, armcareMinutes(pick, 1))))) {
      if (kind === 'recovery') slots.splice(back, 1);
      put(pick, 'shoulder-back', 1);
      notes.push(
        `${thrownDays === 0 ? '오늘' : `${thrownDays}일 전`} 던진 뒤 어깨가 안쪽으로 돌아가는 범위를 회복하도록 어깨 뒤쪽 스트레칭을 넣었어요.`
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
  // 회복은 뒤 부위마다 가장 짧은 한 세트의 시간을 남겨 둔다.
  // 완료분이나 몸 상태로 전부 채울 수 없는 날에도 앞 부위부터 가능한 만큼만 고른다.
  const reserve = new Map<ArmcareAreaKey, number>();
  if (kind === 'recovery') {
    for (const { area } of slots) {
      if (stiffElbow && ELBOW_AREAS.includes(area) &&
          (elbowCount || ELBOW_AREAS.some((key) => reserve.has(key)))) continue;
      const times = candidates
        .filter((ex) => !taken.has(ex.id) && areaOf(ex) === area && fitsSlot(ex, area) && allowed(ex))
        .map((ex) => armcareMinutes(ex, 1));
      if (times.length) reserve.set(area, Math.min(...times));
    }
  }
  /* 짝이 채운 자리 — 그 부위의 다음 자리 하나를 건너뛴다(외회전을 넣으면 내회전이 어깨 앞쪽 자리를 채운다) */
  const claimed: ArmcareAreaKey[] = [];
  const extraRecovery: { index: number; minutes: number }[] = [];
  for (const { area, core, sets: slotSets = sets } of slots) {
    if (kind === 'recovery' && !fitsRecovery(slotSets, 0)) break;
    reserve.delete(area);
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
    const pool = tierPool(inArea.filter(allowed), core).sort(order(area));
    if (pool.length === 0) {
      (inArea.length === 0 ? noGear : byRule).add(area);
      continue;
    }
    /*
     * 같은 근육이 겹치지 않게 한 바퀴 미룬다 — 견갑 둘이 둘 다 Y 레이즈 계열
     * (하부 승모근)이면 전거근이 빠진다. 겹치지 않는 것이 없으면 겹쳐도 넣는다.
     */
    const fresh = pool.filter((ex) => !usedMuscles.has(ex.targetMuscles[0] ?? ''));
    const remaining = [...reserve.values()].reduce((sum, min) => sum + min, 0);
    const reserved = kind === 'recovery' && fitsRecovery(1 + reserve.size, remaining + Math.min(...pool.map((ex) => armcareMinutes(ex, 1))))
      ? remaining : 0;
    const cap = core ? Infinity : budget + SLACK_MINUTES;
    /* 짝이 있으면 둘의 시간을 함께 본다 — 둘이 넘치면 짝 없이 하나만 들어갈 운동을 찾는다 */
    const partnerFor = (ex: ArmcareCandidate) => {
      const mate = pairsAt(area) ? partnerOf(ex) : null;
      if (!mate) return null;
      if (kind === 'recovery') {
        // 선행 스트레칭·완료분 등으로 이미 채운 부위를 짝으로 다시 넣지 않는다.
        const at = areaOf(mate)!;
        return at !== area && fitsSlot(mate, at) && !items.some((it) => it.area === at) ? mate : null;
      }
      // 짝으로 두 번째 부위를 채울 때도 단계와 주 근육 조건을 지킨다.
      if (!fitsSlot(mate, areaOf(mate)!)) return null;
      const tier = armcareTierOf(mate);
      if (kind === 'light' && tier !== '보통' && tier !== armcareTierOf(ex)) return null;
      if (kind === 'strength' && tier === '강화' && counts.강화 >= PREFERRED_STRENGTH) return null;
      return mate;
    };
    const cost = (ex: ArmcareCandidate, partner: ArmcareCandidate | null) =>
      armcareMinutes(ex, slotSets) + (partner ? armcareMinutes(partner, slotSets) : 0);
    let next: ArmcareCandidate | undefined;
    let partner: ArmcareCandidate | null = null;
    for (const ex of [...fresh, ...pool]) {
      const p = partnerFor(ex);
      const minutes = cost(ex, p);
      const mateTime = p && reserved ? reserve.get(areaOf(p)!) ?? 0 : 0;
      const fits = kind === 'recovery'
        ? fitsRecovery(p ? 2 * slotSets : slotSets, minutes + reserved - mateTime)
        : used + minutes <= cap;
      if (fits) {
        next = ex;
        partner = p;
        break;
      }
      // 남은 한 자리에 짝이 다 안 들어가면 단독 후보를 먼저 찾고, 없을 때만 한쪽을 넣는다.
      if (kind === 'recovery' && !next && p && fitsRecovery(slotSets, cost(ex, null) + reserved)) next = ex;
    }
    if (next) {
      put(next, area, slotSets);
      counts[armcareTierOf(next)]++;
      if (kind === 'light' && !core && !partner && armcareTierOf(next) === '회복') extraRecovery.push({ index: items.length - 1, minutes: armcareMinutes(next, slotSets) });
      if (partner) {
        const at = areaOf(partner)!;
        put(partner, at, slotSets);
        counts[armcareTierOf(partner)]++;
        reserve.delete(at);
        claimed.push(at);
      }
    }
  }

  // 어깨가 뻐근해 보통 후보가 적을 때, 두 번째 바퀴의 회복 동작 때문에 보통 과반이 깨질 수 있다.
  // 이미 유효한 구성과 첫 바퀴, 오늘 완료한 운동은 유지한다.
  while (extraRecovery.length && counts.보통 <= counts.회복 + counts.강화) {
    const removed = extraRecovery.pop()!;
    items.splice(removed.index, 1);
    used -= removed.minutes;
    counts.회복--;
  }
  if (stiffShoulder) {
    notes.push(
      '어깨가 뻐근해서 가벼운 어깨 운동과 버티기 동작 위주로 골랐어요.'
    );
  }
  if (stiffElbow) {
    notes.push('팔꿈치·손목이 뻐근해서 가벼운 아래팔 운동을 하나만 넣었어요.');
  }
  /* 조사는 붙는 낱말에 맞춘다 — '어깨 상부은'이 실제로 나왔다(lib/korean) */
  const emptyLabels = (keys: Set<ArmcareAreaKey>) =>
    ARMCARE_AREAS.filter(
      (a) => keys.has(a.key) && !items.some((it) => it.area === a.key)
    ).map((a) => a.label);
  const gearGaps = emptyLabels(noGear);
  if (gearGaps.length > 0) {
    notes.push(
      `오늘 장비와 조건에 맞는 운동이 없어 ${withJosa(gearGaps.join('·'), '은/는')} 뺐어요.`
    );
  }
  const ruleGaps = emptyLabels(byRule).filter((label) => !gearGaps.includes(label));
  if (ruleGaps.length > 0) {
    const list = withJosa(ruleGaps.join('·'), '은/는');
    notes.push(
        `${ARMCARE_KIND_TEXT[kind].label}에 맞는 운동이 없어 ${list} 뺐어요.`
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
    items: linkPairs(items, (id) => byId.get(id)?.title),
    estimatedMinutes: Math.round(used),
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
    routine.kind !== 'strength'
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
};
