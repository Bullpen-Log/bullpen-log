import {
  LONG_BREAK_DAYS,
  roundToUnit,
  UNIT_KG,
  weightKindOf,
} from '@/lib/program/next-weight';
import { TARGET_LIMITS } from '@/lib/workout/target-override';
import { BEGINNER_LEVEL_NAME } from '@/lib/report/personalize';
import { YOUTH_AGE_THRESHOLD } from '@/lib/report/plan';

/**
 * 자유 운동 무게 추천. 과거와 오늘의 세트·반복 목표를 모두 채운 본 세트만 증량에 쓴다.
 * 중량과 수행 여유는 같은 운동의 최근 두 기록에서, 실제 휴식은 모든 훈련일 사이의 최대 공백에서 읽는다.
 * 8~14일, 15~28일 공백에는 장비 단위로 낮춘다. 29일 이상 지난 종목은 자동 추천하지 않는다.
 * 처방 하한 미달은 바로 낮추되 목표가 달라졌으면 당시와 오늘 중 낮은 쪽으로 판단한다.
 * 일반 훈련자는 여유 2개 이상이면 한 번으로도 진행한다. 성장기·입문은 항상 두 번 완수하고 한 단위만 올린다.
 * 응답이 없으면 두 번 완수로 판단한다. 응답이 있으면 두 기록 모두 기준에 맞아야 연속 완수다.
 * 10%를 넘는 덤벨은 반복 수부터 올린다. 상한 두 번과 최근 여유 응답이 있어야 무게를 바꾼다.
 * 양 조절·영양 추세로 올림을 멈춘 날에는 반복 수도 늘리지 않는다. 프로그램은 next-weight.ts가 맡는다.
 */

export type FreeLast = {
  /** 'YYYY-MM-DD' */
  date: string;
  /** 그날 세트(순서대로) — 무게 · 횟수 */
  sets: readonly { weightKg: number | null; reps: number | null }[];
  /** 지난번에 확정한 추천 목표. 판에 없으면 오늘 목표를 기준으로 본다. */
  plannedReps?: number | null;
  plannedSets?: number | null;
  /** 덤벨 진행으로 반복을 늘린 세션의 원래 목표. */
  progressionBaseReps?: number | null;
  /** 마지막 본 세트의 여유 횟수(0~4). */
  rir?: number | null;
};

export type FreeSuggestion = {
  /** 다음 덤벨까지 간격이 크면 무게보다 먼저 늘릴 반복 수 */
  reps?: number;
  kg: number;
  /** 왜 이 무게인가 — 운동 화면이 추천 단추 밑에 한 줄로 적는다 */
  note: string;
};

/** 올리는 비율 — 프로그램(next-weight.ts ②)과 같다 */
export const RAISE_BIG_LOWER = 1.05;
export const RAISE_OTHER = 1.025;
/** 내리는 비율(④) — 프로그램의 '두 번 연속 못 채움'(next-weight.ts missTwice)과 같은 5% */
export const LOWER_RATIO = 0.95;
/** 쉰 기간 낮춤(⑤) — 8~14일 · 15~28일 */
export const BREAK_SHORT_RATIO = 0.9;
export const BREAK_LONG_RATIO = 0.85;
export const BREAK_SHORT_FROM_DAYS = 8;
export const BREAK_LONG_FROM_DAYS = 15;

/** 횟수 범위의 아래 끝 = 처방 횟수(위 끝)의 이만큼(올림) — 8회 → 6, 5회 → 4, 10회 → 8, 15회 → 12 */
export const REP_FLOOR_RATIO = 0.75;

/** 연속 완수를 끊는 실제 훈련 공백. 종목이 돌아오기까지 걸린 기간과 구분한다. */
export const STREAK_MAX_GAP_DAYS = BREAK_SHORT_FROM_DAYS;
export const EXTRA_REPS = 2;
/** 8→10kg까지 허용하되 4→6kg처럼 간격이 큰 경우에는 반복 단계에서 멈춘다. */
export const MAX_DUMBBELL_RATIO = 1.25;

/** 지난번에 다 채우고 '몇 개 더?'가 이 이상이면 한 번 채운 것으로 올린다(③) */
export const RESERVE_RAISE = 2;

/** 조심해서 드는 사람(⑧ 성장기 · 입문)이 세트마다 남기는 개수 — 처방 줄 꼬리 '· 3개 남기고' */
export const CAUTIOUS_RESERVE = 3;

const RESERVE_TAIL = `${CAUTIOUS_RESERVE}개 남기고`;

/** 횟수 범위의 아래 끝 — 처방 횟수의 4분의 3(올림), 적어도 1 */
export function repFloorOf(reps: number): number {
  return Math.max(1, Math.ceil(reps * REP_FLOOR_RATIO));
}

/**
 * 조심해서 들 사람인가(⑧) — 성장기(만 16세 미만) 또는 경력 '입문'. 나이를 모르면 경력만 본다.
 * 트레이닝의 성장기 선(lib/report/plan.ts YOUTH_AGE_THRESHOLD) · 입문 선(lib/report/personalize.ts)과 같은 값을 쓴다.
 */
export function liftCautious(profile: {
  age: number | null;
  trainingLevel?: string | null;
}): boolean {
  return (
    (profile.age != null && profile.age < YOUTH_AGE_THRESHOLD) ||
    profile.trainingLevel === BEGINNER_LEVEL_NAME
  );
}

/**
 * 처방 줄에 '· 3개 남기고'를 붙인다(⑧) — '3세트 × 8회 · 3개 남기고 · 세트 사이 2분 휴식'. 횟수 바로 뒤(휴식 앞)에 두어 무엇을
 * 남기는지 읽히게 한다. 이미 붙어 있으면 그대로(두 번 불러도 한 번), 줄이 없으면 없음.
 */
export function cautiousPrescription(line: string | null): string | null {
  if (line == null || line.includes(RESERVE_TAIL)) return line;
  const at = line.indexOf(' · 세트 사이 ');
  return at < 0
    ? `${line} · ${RESERVE_TAIL}`
    : `${line.slice(0, at)} · ${RESERVE_TAIL}${line.slice(at)}`;
}

function daysBetween(fromKey: string, toKey: string) {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** 지난 기록은 보여 줘도 된다. 자동 추천과 빈칸 저장에는 최근 기록만 쓴다. */
export function recentWeightDate(fromKey: string, todayKey: string) {
  const days = daysBetween(fromKey, todayKey);
  return days > 0 && days < LONG_BREAK_DAYS;
}

type WorkingSet = { weightKg: number; reps: number | null };

/** 그날의 기준 무게와 본 세트(①) — 무게를 적은 세트가 없으면 null */
function workingOf(day: FreeLast): { top: number; working: WorkingSet[] } | null {
  const weighted = day.sets.filter((s): s is WorkingSet => Number.isFinite(s.weightKg) && (s.weightKg ?? 0) > 0 && (s.reps == null || knownReps(s.reps) != null));
  if (weighted.length === 0) return null;
  const top = Math.max(...weighted.map((s) => s.weightKg));
  return { top, working: weighted.filter((s) => Math.abs(s.weightKg - top) < 0.01) };
}

/** 채움(②) — 본 세트가 처방 세트 수 이상이고 모두 처방 횟수 이상 */
function filled(working: readonly WorkingSet[], sets: number, reps: number): boolean {
  return (
    working.length >= sets && working.every((s) => s.reps != null && s.reps >= reps)
  );
}

function enoughReserve(rir: FreeLast['rir'], minimum: number) {
  return rir == null || (Number.isInteger(rir) && rir >= minimum && rir <= 4);
}

/** 가벼운 준비 세트는 허용한다. 마지막에 무게를 낮췄거나 확인할 수 없으면 올리지 않는다. */
function covered(day: FreeLast, work: readonly WorkingSet[], sets: number, reps: number) {
  return day.sets.at(-1)?.weightKg === work[0]?.weightKg &&
    filled(work, Math.max(sets, knownReps(day.plannedSets) ?? sets),
    Math.max(reps, knownReps(day.plannedReps) ?? reps));
}

function knownReps(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
}

function longestBreak(from: string, to: string, days: readonly string[] = []): number {
  let previous = from;
  let gap = 0;
  for (const day of days.filter((key) => from < key && key < to).sort()) {
    gap = Math.max(gap, daysBetween(previous, day));
    previous = day;
  }
  return Math.max(gap, daysBetween(previous, to));
}

export function suggestFreeWeight(input: {
  /** 운동을 바꿔 가며 한 날도 훈련일로 센다. 중량과 완수 여부는 같은 운동에서만 읽는다. */
  trainingDays?: readonly string[];
  /** 파워·보강 운동은 반복 처방을 유지한다. */
  repProgression?: boolean;
  equipment: readonly string[];
  /** 하체 큰 운동(하체 스트렝스)이면 ×1.05 */
  bigLower: boolean;
  plannedSets: number | null;
  plannedReps: number | null;
  last: FreeLast | null;
  /** 같은 종목의 직전 두 번째 기록. */
  prev?: FreeLast | null;
  /** 오늘 'YYYY-MM-DD' */
  todayKey: string;
  /** 양을 줄인 날인가(⑦) — 다 채웠어도 올리지 않는다. 안 주면 보통 날 */
  hold?: boolean;
  /** 조심해서 들 사람인가(⑧, liftCautious) — 올려도 한 단위만. 안 주면 보통 */
  cautious?: boolean;
  /**
   * 올림 멈춤의 까닭(⑨, 2판 P6-7) — 영양 추세 깃발(lib/nutrition/fuel-check.ts FUEL_HOLD_TEXT)이 선 주에 넘긴다. 두 번 이어 채워 올릴
   * 때가 와도 그대로 두고 이 글을 붙인다. 안 주거나 빈 글이면 보통.
   */
  holdProgress?: string;
}): FreeSuggestion | null {
  const kind = weightKindOf(input.equipment);
  if (kind === 'none' || !input.last) return null;

  const last = workingOf(input.last);
  if (!last || last.top > TARGET_LIMITS.weightKg) return null;

  // 오래된 종목 기록은 다른 운동을 꾸준히 했더라도 현재의 작업 중량으로 쓰지 않는다.
  if (!recentWeightDate(input.last.date, input.todayKey)) return null;
  const gap = longestBreak(input.last.date, input.todayKey, input.trainingDays);
  if (!Number.isFinite(gap) || gap <= 0 || gap >= LONG_BREAK_DAYS) return null;

  const { top, working } = last;
  const unit = UNIT_KG[kind];
  const prev = `지난번 ${top}kg`;

  /* ⑤ 쉰 기간 — 낮춰서, 올리지 않는다 */
  if (gap >= BREAK_SHORT_FROM_DAYS) {
    const ratio = gap >= BREAK_LONG_FROM_DAYS ? BREAK_LONG_RATIO : BREAK_SHORT_RATIO;
    const kg = Math.min(top, roundToUnit(top * ratio, kind));
    if (kg >= top) return { kg: top, note: `${gap}일 쉬었어요. 장비 단위에 맞춰 ${prev} 그대로예요` };
    return { kg, note: `${gap}일 쉬어서 ${prev}에서 ${kg}kg으로 낮췄어요` };
  }

  const reps = knownReps(input.plannedReps);
  const sets = knownReps(input.plannedSets);
  if (reps == null || sets == null) return { kg: top, note: `${prev} 그대로예요` };

  /* ④ 못 채움 — 바로 내린다. 아래 끝은 그날 처방과 오늘 처방 중 작은 쪽으로(머리 주석) */
  const floor = repFloorOf(Math.min(knownReps(input.last.plannedReps) ?? reps, reps));
  if (working.some((s) => s.reps != null && s.reps < floor)) {
    const lowered = roundToUnit(Math.min(top * LOWER_RATIO, top - unit), kind);
    if (lowered < top) {
      return {
        kg: lowered,
        note: `${prev}에서 ${floor}회가 안 된 세트가 있어 ${round1(top - lowered)}kg 낮췄어요`,
      };
    }
    /* 가장 가벼운 단위 — 더 내릴 무게가 없다 */
    return {
      kg: top,
      note: `${prev}에서 ${floor}회가 안 된 세트가 있었어요. 더 낮출 무게가 없어 그대로예요`,
    };
  }

  const next = nextUnitAbove(top, unit);
  const wide = next > top * 1.1 + 1e-8;
  const useReps = wide && kind === 'dumbbell' && input.repProgression !== false
    && input.equipment.includes('덤벨') && reps < TARGET_LIMITS.reps;
  const ceiling = Math.min(reps + EXTRA_REPS, TARGET_LIMITS.reps);
  // 다른 목적의 고반복 처방, 이전의 가벼운 무게에서 오른 횟수는 이어받지 않는다.
  const stage = (day: FreeLast) => useReps && day.progressionBaseReps === reps &&
    day.plannedSets === sets && day.plannedReps != null && Number.isInteger(day.plannedReps) &&
    day.plannedReps > reps && day.plannedReps <= ceiling
    ? day.plannedReps : reps;
  const goal = input.hold || input.holdProgress ? reps : stage(input.last);
  const keep = (note: string): FreeSuggestion =>
    goal > reps ? { kg: top, reps: goal, note } : { kg: top, note };

  if (!filled(working, sets, reps)) {
    if (useReps) return keep(`${top}kg으로 ${goal}회씩 ${sets}세트를 다시 해요`);
    return { kg: top, note: `${prev}에서 ${reps}회 × ${sets}세트를 두 번 이어 채우면 올려요` };
  }
  if (input.hold) {
    return { kg: top, note: `오늘은 무게를 올리지 않는 날이라 ${prev} 그대로예요` };
  }
  if (!covered(input.last, working, sets, reps)) {
    return keep(`지난번 목표를 다 채우지 못했어요. ${top}kg으로 ${goal}회씩 다시 해요`);
  }

  const reserve = input.cautious ? CAUTIOUS_RESERVE : RESERVE_RAISE;
  const rir = input.last.rir;
  if (!enoughReserve(rir, reserve)) {
    return keep(`${top}kg을 유지해요. 마지막 세트에 ${reserve}개 더 할 여유가 있는지 확인해 주세요`);
  }
  const earlier = input.prev;
  const before = earlier && workingOf(earlier);
  const twice = earlier != null && before != null &&
    recentWeightDate(earlier.date, input.last.date) &&
    longestBreak(earlier.date, input.last.date, input.trainingDays) < STREAK_MAX_GAP_DAYS &&
    Math.abs(before.top - top) < 0.01 && enoughReserve(earlier.rir, reserve) &&
    covered(earlier, before.working, sets, reps);
  // 성장기·입문은 한 번의 여유 응답만으로 단계를 건너뛰지 않는다.
  const roomy = !twice && !input.cautious && rir != null;
  if (!twice && !roomy) {
    return keep(useReps
      ? `${top}kg으로 ${goal}회씩 한 번 더 해요`
      : `${prev} × ${reps}회를 ${sets}세트 다 채웠어요. 한 번 더 채우면 올려요`);
  }
  // 애초에 올릴 수 없는 무게면 영양 추세로 증량을 멈췄다고 안내하지 않는다.
  if (wide && !useReps) {
    return { kg: top, note: `다음 무게로 올리면 10% 넘게 늘어요. ${top}kg을 유지해요` };
  }
  if (input.holdProgress) {
    const how = roomy ? '채우고 여유가 있었어요' : '두 번 이어 채웠어요';
    return { kg: top, note: `${prev} × ${reps}회를 ${sets}세트 ${how}. ${input.holdProgress}` };
  }

  if (wide) {
    if (goal < ceiling) {
      return {
        kg: top,
        reps: goal + 1,
        note: `무게는 ${top}kg으로 두고 세트마다 ${goal + 1}회로 늘려요`,
      };
    }
    if (next > top * MAX_DUMBBELL_RATIO + 1e-8) {
      return keep(`${next}kg까지 간격이 커요. ${top}kg으로 ${goal}회씩 해요`);
    }
    if (!twice || stage(earlier) !== ceiling || rir == null) {
      return keep(`${top}kg으로 ${goal}회씩 해요. 마지막 세트에 몇 개 더 할 수 있는지 남겨 주세요`);
    }
    return {
      kg: next,
      note: `${top}kg으로 ${goal}회씩 두 번 채웠어요. ${next}kg으로 ${reps}회씩 해요` +
        (input.cautious ? `. ${CAUTIOUS_RESERVE}개는 남기고 멈춰요` : ''),
    };
  }

  const done = roomy
    ? `${top}kg × ${reps}회 ${sets}세트를 채우고 여유가 있어서`
    : `${top}kg × ${reps}회 ${sets}세트를 두 번 이어 채워서`;
  if (next > TARGET_LIMITS.weightKg) return { kg: top, note: `${prev} 그대로예요` };
  if (input.cautious) {
    return {
      kg: next,
      note: `${done} ${round1(next - top)}kg만 올렸어요. ${CAUTIOUS_RESERVE}개는 남기고 멈춰요`,
    };
  }
  const ratio = input.bigLower ? RAISE_BIG_LOWER : RAISE_OTHER;
  const target = Math.max(roundToUnit(top * ratio, kind), next);
  const raised = target > top * 1.1 + 1e-8 || target > TARGET_LIMITS.weightKg ? next : target;
  return { kg: raised, note: `${done} ${round1(raised - top)}kg 올렸어요` };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** 워밍업 세트의 계단 — 작업 무게의 비율과 횟수(2026-11-23). 무거워질수록 횟수를 줄여 힘을 남긴다 */
export const WARMUP_STEPS: readonly { ratio: number; reps: number }[] = [
  { ratio: 0.5, reps: 5 },
  { ratio: 0.7, reps: 3 },
  { ratio: 0.85, reps: 1 },
];
/** 이보다 가벼운 작업 무게에는 워밍업 계단을 안 낸다 — 빈 바(20kg)와 차이가 작아 계단이 안 선다 */
export const WARMUP_MIN_KG = 40;
/* 빈 바 */
const BAR_KG = 20;

/**
 * 바벨 큰 운동의 워밍업 한 줄 — '워밍업 30kg × 5회 · 42.5kg × 3회 · 50kg × 1회'. 작업 무게(추천 무게)의 50 · 70 · 85% 를 바벨 단위로.
 * 바벨이 아니거나 작업 무게가 가벼우면(WARMUP_MIN_KG 밑) null. 같은 무게가 겹치면 한 번만, 작업 무게와 같아진 계단은 뺀다.
 */
export function warmupLineOf(kg: number | null, equipment: readonly string[]): string | null {
  if (kg == null || kg < WARMUP_MIN_KG || weightKindOf(equipment) !== 'barbell') return null;
  const steps: { kg: number; reps: number }[] = [];
  for (const step of WARMUP_STEPS) {
    const w = Math.max(BAR_KG, roundToUnit(kg * step.ratio, 'barbell'));
    if (w >= kg || steps.some((x) => x.kg === w)) continue;
    steps.push({ kg: w, reps: step.reps });
  }
  return steps.length > 0 ? `워밍업 ${steps.map((x) => `${x.kg}kg × ${x.reps}회`).join(' · ')}` : null;
}

/**
 * top 보다 무거운 가장 가까운 단위 배수(⑥) — 바벨 60 → 62.5, 61 → 62.5, 61.5 → 62.5, 덤벨 21 → 22. 세트 기록은 0.5kg 단위라 단위 밖 무게가
 * 남는다(바벨 61kg). 예전 top + unit 은 63.5kg 처럼 장비로 못 만드는 무게를 냈다(2판 P5 검토). top 이 단위 배수면 top + unit 과 같다.
 */
function nextUnitAbove(top: number, unit: number): number {
  return Math.round((Math.floor(top / unit + 1e-9) + 1) * unit * 100) / 100;
}
