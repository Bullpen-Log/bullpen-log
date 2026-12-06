import { exactOutingDay, nextOutingDays, todayOutingRole } from '@/lib/checkin';
import {
  restsAfterOuting,
  type YesterdayArmLoad,
  type YesterdayArmLoadKind,
} from '@/lib/engine/arm-load';
import type { DayState } from '@/lib/engine/day-state';
import {
  LOWER_POWER_KEY,
  UPPER_POWER_KEY,
  movementKeyOf,
  type ClassifiableExercise,
} from '@/lib/engine/exercise-class';
import { ALSO_IN, inCategory } from '@/lib/categories';
import { intensityLevel } from '@/lib/exercise-meta';
import { canDo } from '@/lib/report/equipment';
import { filterByLevel } from '@/lib/report/personalize';
import { YOUTH_AGE_THRESHOLD } from '@/lib/report/plan';
import { withJosa } from '@/lib/korean';

/**
 * 근력 · 파워 프로그램 — 프로그램 목록 · 시작 자격 · 운동 고정 · 오늘 판정 · 일차 넘기기. 순수 함수만(DB 를 모른다).
 *
 * 안전 · 화면 규칙: docs/designs/pitcher-strength-power-programs.md. 프로그램 목록은 이 파일의 PROGRAMS.
 * 2026-12-05 김민: 다섯으로 — 입문 하나(기본기 4주) · 근력 둘(5/3/1 7주 · 저거넛 12주) · 파워 둘(웨스트사이드 4주 · 트라이페이직 8주).
 * 기간은 프로그램마다 원본 짜임대로(4주 고정 없앰), 근력 · 파워는 짧은 것 하나 · 긴 것 하나. 유명 프로그램을 바탕으로 투수에 맞춰 고쳤고,
 * 원본과 다르게 한 곳에는 '투수 맞춤' 주석을 단다. 던지기는 파워 프로그램에만, 머리 위 밀기는 보조로만(같은 날 김민).
 * 그때 진행 중인 줄이 없어(DB) 옛 프로그램(스트롱리프트 · 투수 파워 · 비시즌 8주)은 남기지 않았다 — 옛 키는 parseProgram 이 null.
 *
 * 무게는 따로 둔다(lib/program/next-weight.ts). 화면 글은 해요체 · 줄표 없이(HANDOFF 2026-10-04).
 */

/** 기능 전체의 스위치 — 끄면 트레이닝 화면의 입구 · 카드가 사라진다. 진행 중이던 줄은 그대로 남는다. */
export const PROGRAMS_ENABLED = true;

/* ─────────────────────────────── 이름들 ─────────────────────────────── */

export type SlotKind = 'power' | 'bigLower' | 'pushPull' | 'singleLeg' | 'core';
/** 고정하는 단위(U6) — 운동 하나가 하나의 변형에 고정된다 */
export type VariantKey =
  | 'squat'
  | 'hinge'
  | 'push'
  /* 머리 위 밀기 — 보조 칸으로만(2026-12-05 김민: 본운동으로는 안 됨). 덤벨 · 랜드마인 */
  | 'ohp'
  | 'pull'
  | 'singleLeg'
  | 'jump'
  | 'medball'
  | 'antiRotation'
  | 'rotationalThrow'
  /* 플라이오 푸시업 — 상체를 빠르게 미는 맨몸 파워(웨스트사이드 파워 상체 반복 날, 2026-10-16 김민 '파워 비중 늘리기') */
  | 'plyoPush'
  /* 보조 메뉴 칸(ACCESSORY_KEYS) — 고정하지 않고 세션마다 후보를 돌며 고른다(accessoryPick) */
  /* 몸통 안정(플랭크 · 데드버그 · 버드독 · 캐리) — 몸통 버티기(돌지 않게)와 한 쌍으로 날마다 둘(2026-10-16 김민) */
  | 'coreStab'
  | 'hpull'
  | 'vpull'
  | 'pushAcc'
  | 'hamstring'
  | 'scap'
  | 'triceps'
  | 'biceps'
  | 'forearm';

export const VARIANT_KEYS: readonly VariantKey[] = [
  'squat',
  'hinge',
  'push',
  'pull',
  'singleLeg',
  'jump',
  'medball',
  'antiRotation',
  'rotationalThrow',
  'plyoPush',
];

export const VARIANT_LABELS: Record<VariantKey, string> = {
  squat: '스쿼트',
  hinge: '힌지',
  push: '밀기',
  ohp: '머리 위 밀기',
  pull: '당기기',
  singleLeg: '한 다리',
  jump: '점프',
  medball: '메디신볼',
  antiRotation: '몸통 버티기',
  coreStab: '몸통 안정',
  rotationalThrow: '회전 던지기',
  plyoPush: '플라이오 푸시업',
  hpull: '가로 당기기',
  vpull: '세로 당기기',
  pushAcc: '보조 밀기',
  hamstring: '햄스트링 · 둔근',
  scap: '어깨 뒤쪽',
  triceps: '삼두',
  biceps: '이두',
  forearm: '전완',
};

/**
 * 보조 메뉴 칸 — 시작할 때 고정하지 않는다(VARIANT_KEYS 에 없어 고르기 화면 · pickPinned 가 안 본다). 세션마다 그 칸 후보 전체를
 * 사람마다 섞은 차례로 돌아 한 바퀴 전에는 같은 운동이 다시 안 나온다(accessoryPick). 2026-10-14 사용자: "보조운동은 다양하고 세션마다
 * 다른 걸로 · 바벨 로우만 나오면 안 된다".
 */
export const ACCESSORY_KEYS: readonly VariantKey[] = [
  /* 머리 위 밀기 — 보조로만(2026-12-05 김민) */
  'ohp',
  'coreStab',
  'hpull',
  'vpull',
  'pushAcc',
  'hamstring',
  'scap',
  'triceps',
  'biceps',
  'forearm',
];

/** 변형 → 칸 종류. 그날 조정(가볍게 · 빼기 · 대체)과 '몇 개 더?'는 칸 종류로 정한다. */
export const SLOT_OF: Record<VariantKey, SlotKind> = {
  squat: 'bigLower',
  hinge: 'bigLower',
  push: 'pushPull',
  ohp: 'pushPull',
  pull: 'pushPull',
  singleLeg: 'singleLeg',
  jump: 'power',
  medball: 'power',
  antiRotation: 'core',
  coreStab: 'core',
  rotationalThrow: 'core',
  plyoPush: 'power',
  /* 팔 · 어깨 보조도 상체 칸 — 그날 조정(팔 피로 · 통증으로 가볍게 · 빼기)을 같이 받는다 */
  hpull: 'pushPull',
  vpull: 'pushPull',
  pushAcc: 'pushPull',
  hamstring: 'singleLeg',
  scap: 'pushPull',
  triceps: 'pushPull',
  biceps: 'pushPull',
  forearm: 'pushPull',
};

/** 무게를 드는 칸 */
export const WEIGHTED_SLOTS: readonly SlotKind[] = [
  'bigLower',
  'pushPull',
  'singleLeg',
];

/**
 * 시작에 꼭 있어야 하는 장비(§1) — 모든 성인 프로그램이 같다. 트랩바는 '바벨'에 들어간다(§13-21).
 * 2026-10-16 김민: 바벨 · 덤벨만으로는 너무 적다 → 일반 헬스장 장비(바벨 · 원판 · 덤벨 · 벤치 · 철봉 · 밴드 · 케이블). 실제 운동 표로 세니
 * 바벨 · 덤벨만이면 세로 당기기 · 삼두 후보가 0, 회전 던지기가 1(세션마다 같은 운동)이었고, 이 일곱이면 모든 칸이 둘 넘게(햄스트링 2 ·
 * 메디신볼 칸은 아래 대체) 되어 같은 운동이 연달아 안 나온다. 박스 · 메디신볼은 헬스장에 없는 곳이 많아 넣지 않았다.
 * 메디신볼은 2026-10-14 에 뺐다(김민 — 못 던지는 환경일 수 있다). 없으면 메디신볼 칸은 플라이오 푸시업으로, 있어도 선택 운동이다(isOptionalProgramExercise).
 * 이미 진행 중인 프로그램은 막지 않는다 — 시작할 때만 본다(checkEligibility).
 */
export const REQUIRED_EQUIPMENT: readonly string[] = [
  '바벨',
  '원판',
  '덤벨',
  '벤치',
  '철봉',
  '밴드',
  '케이블',
];
/**
 * 스트렝스 파운데이션의 필수 장비 — 세션표(FOUNDATION_SESSIONS)의 운동이 다 되는 보통 헬스장 장비(2026-12-05 김민: 시작할 때 알리고 중간에 바꾸지
 * 않는다). 성인 프로그램 목록에서 철봉만 빠진다(인버티드 로우는 랙의 바벨로).
 */
export const BASICS_REQUIRED_EQUIPMENT: readonly string[] = ['바벨', '원판', '덤벨', '벤치', '케이블', '밴드'];

/**
 * 있으면 좋은 장비(필수 아님) — 메디신볼이 있으면 메디신볼 · 회전 던지기 칸이 실제 던지기로, 박스가 있으면 점프가 다양해진다(2026-10-16,
 * 벤치 · 밴드는 필수로 올림). 시작 시트가 '권장'으로 보여 준다.
 */
export const RECOMMENDED_EQUIPMENT: readonly string[] = ['메디신볼', '박스'];

/**
 * 선택 운동 — 메디신볼을 던지는 칸(메디신볼 · 회전 던지기)은 건너뛰어도 된다(2026-10-14 김민: 못 던지는 환경일 수 있다).
 * 카드 · 운동 화면이 '선택'으로 적고, 세션을 마쳤다고 세는 세트(절반)에 넣지 않는다. 메디신볼이 없어 점프 · 돌리는 코어로 채운 칸은 그대로 센다.
 */
export function isOptionalProgramExercise(ex: {
  programSlot?: { variant: VariantKey } | null;
  equipment: readonly string[];
}): boolean {
  return (
    ex.programSlot != null &&
    (ex.programSlot.variant === 'medball' || ex.programSlot.variant === 'rotationalThrow') &&
    ex.equipment.includes('메디신볼')
  );
}

/** 기준 무게(TM) = 추정 최대 × 0.9 — 5/3/1 · 저거넛 원본 규칙 */
export const TM_RATIO = 0.9;

/** '+' 세트에서 남기는 개수 — 투수 맞춤: 원본처럼 끝까지 가지 않는다 */
export const PLUS_RESERVE = 2;

/** 기준 무게를 정할 때 보는 시작 전 기간(일) */
export const TM_LOOKBACK_DAYS = 42;

/* ─────────────────────────────── 프로그램 모양 ─────────────────────────────── */

export type ProgramId =
  | '531'
  | 'juggernaut-5s'
  | 'ws4sb'
  | 'triphasic'
  | 'basics-4w';
export type ProgramGoal = 'base' | 'strength' | 'power';
/**
 * 누구의 프로그램인가 — adult: 만 18세 이상 · 입문 아님(설계 D10), basics: 만 13세부터 · 경력 상관없이(기본기 4주).
 * 고르기 화면 · 시작 자격 · 운동 고르기 규칙이 이것으로 갈린다.
 */
export type ProgramAudience = 'adult' | 'basics';
export type PerWeek = 2 | 3;

export const GOAL_LABELS: Record<ProgramGoal, string> = {
  base: '기초',
  strength: '근력',
  power: '파워',
};

/**
 * 무게를 정하는 방식(lib/program/next-weight.ts).
 *   pct     — 기준 무게(TM)의 몇 %. TM 은 시작 전 기록으로 정하고 사이클마다 정해진 만큼 올린다(5/3/1 · 저거넛, Item.cycle)
 *   linear  — 다 채우면 다음 회차 한 칸(스트롱리프트)
 *   reserve — '몇 개 남기고' + 지난 기록(보조 운동 · 최고까지 올리기 · 옛 프로그램)
 *   none    — 무게 없음(점프 · 메디신볼 · 몸통)
 */
export type WeightMode = 'pct' | 'linear' | 'reserve' | 'none';

export type SetRx = {
  reps: number;
  /** pct 방식 — TM 비율(0.65 = 65%). reserve 방식의 최고 세트(top)에선 본 세트 무게의 비율(백오프 0.9 — weighItem 이 세트마다 무게를 낸다) */
  pct?: number;
  /** reserve 방식 — 목표 여유(몇 개 남기고) */
  reserve?: number | null;
  /** '+' — 할 수 있는 만큼, 단 PLUS_RESERVE 개 남기고 */
  plus?: boolean;
};

type Item = {
  variant: VariantKey;
  mode: WeightMode;
  sets: readonly SetRx[];
  /** 세트 사이 쉬는 시간(초) */
  rest: number;
  /** 앞 운동과 묶음 — 한 세트씩 번갈아 바로 이어서(지금 쓰는 프로그램은 없다 — 2026-10-16 프렌치 컨트라스트를 지움) */
  group?: boolean;
  /** 준비 세트로 올라가 본 세트 하나(WS4SB 최대 노력) */
  top?: boolean;
  /** 보조 운동 — 세션마다 같은 칸 후보에서 돌아가며 고른다(assistFor). 본운동은 고정 그대로 */
  assist?: boolean;
  /** % 방식 — 기준 무게를 올린 사이클 수(5/3/1 앵커 · 저거넛 다음 파도). next-weight.ts tmStepKg */
  cycle?: number;
  /** 템포(트라이페이직) — 처방 줄에 붙는다 */
  tempo?: Tempo;
  /**
   * 정해 둔 운동(이름, 앞이 먼저) — 스케줄대로 가는 프로그램(파운데이션). 있으면 고정 · 돌리기 · 장비 규칙 대신 이 운동(load.ts pickedOf).
   * 라이브러리에 없거나 성장기에 '매우 높음'이면 다음 이름, 다 없으면 변형 규칙으로.
   */
  pick?: readonly string[];
};

/** 템포 — ecc 천천히 내리기 · iso 밑에서 멈추기 · fast 빠르게 올리기(트라이페이직) */
export type Tempo = 'ecc' | 'iso' | 'fast';

type DayBuild = { label: string | null; items: readonly Item[] };

export type ProgramDef = {
  id: ProgramId;
  goal: ProgramGoal;
  name: string;
  /**
   * 짜임 한 줄(목록 · 소개에 보임). 원작 프로그램 이름 · 원작자는 넣지 않는다 — 상표라서(2026-12-05 김민 확인). 바탕은 각 프로그램 주석에.
   */
  origin: string;
  /** 카드 한 줄 — 무엇을 어떻게 하나 */
  summary: string;
  /** 상세 화면 첫 문단 — 어떤 프로그램인지. 없으면 summary · how */
  intro?: string;
  /** 상세 화면의 흐름 — 주차 묶음마다 이름과 한 줄(2026-12-05 김민: 설명 먼저, 세션은 하나씩) */
  phases?: readonly { when: string; title: string; text: string }[];
  /**
   * 고르기 목록의 두 줄 — 왜 하나(무엇이 좋아지나) · 이런 분께(2026-10-16 김민: "고를 때 이게 뭔지 알기 쉽지 않다 — 길게 말고 핵심만,
   * 뭘 왜 하는 건지"). 옛 프로그램(목록에서 숨김)은 없다.
   */
  why?: string;
  fit?: string;
  /** 하루가 어떻게 짜이나 — 목록 · 소개의 한 줄(같은 날 '조금만 더 자세히') */
  how?: string;
  /** '자세히' — 원본에서 가져온 것 · 투수라서 바꾼 것 */
  detail: readonly string[];
  weeks: number;
  /** 고를 수 있는 주당 횟수 — 원본을 따른다 */
  perWeek: readonly PerWeek[];
  lightWeeks: readonly number[];
  /** 그 주로 넘어가는 날 끝 화면의 한 줄(옛 프로그램의 5주 '파워 블록') */
  weekNotes?: Readonly<Record<number, string>>;
  /** day = 프로그램 안 일차(1부터), light = 가벼운 주(lightWeeks) */
  build: (day: number, week: number, perWeek: PerWeek, light: boolean) => DayBuild;
  /** 없으면 adult */
  audience?: ProgramAudience;
  /** 시작에 꼭 있어야 하는 장비 — 없으면 REQUIRED_EQUIPMENT(바벨 · 덤벨) */
  required?: readonly string[];
};

export const audienceOf = (def: Pick<ProgramDef, 'audience'>): ProgramAudience =>
  def.audience ?? 'adult';
export const requiredOf = (def: Pick<ProgramDef, 'required'>): readonly string[] =>
  def.required ?? REQUIRED_EQUIPMENT;

/* ─────────────────────────────── 만드는 도구 ─────────────────────────────── */

const reps = (n: number, count: number, reserve: number | null = null): SetRx[] =>
  Array.from({ length: n }, () => ({ reps: count, reserve }));
const pctSets = (n: number, count: number, pct: number): SetRx[] =>
  Array.from({ length: n }, () => ({ reps: count, pct }));
const at = (count: number, pct: number, plus = false): SetRx =>
  plus ? { reps: count, pct, plus } : { reps: count, pct };
const cycle = <T>(list: readonly T[], day: number): T => list[(day - 1) % list.length];
const item = (
  variant: VariantKey,
  mode: WeightMode,
  sets: readonly SetRx[],
  rest: number,
  extra: { group?: boolean; top?: boolean; assist?: boolean; cycle?: number; tempo?: Tempo; pick?: readonly string[] } = {}
): Item => ({ variant, mode, sets, rest, ...extra });

/** 보조 메뉴 한 칸의 횟수 — 큰 동작은 8~10회, 팔 · 어깨 뒤쪽 · 전완은 12~15회 */
const ACC_REPS: Partial<Record<VariantKey, number>> = {
  hpull: 10,
  vpull: 8,
  pushAcc: 10,
  ohp: 10,
  hamstring: 8,
  singleLeg: 8,
  scap: 12,
  triceps: 12,
  biceps: 12,
  forearm: 15,
};

/* 가벼운 주(TM %) — 5/3/1 · 저거넛 원본 */
const DELOAD: readonly SetRx[] = [at(5, 0.4), at(5, 0.5), at(5, 0.6)];

/* ─────────────────────────────── 입문 ─────────────────────────────── */

/**
 * 스트렝스 파운데이션 — 입문 하나(2026-12-05 김민). 세션마다 할 운동을 정해 둔다(Item.pick) — 한 번 한 동작은 다음에 한 단계 어려운 응용으로
 * 넘어가고(고블렛 → 덤벨 프론트 → 바벨 백 스쿼트, 덤벨 RDL → 바벨 RDL → 데드리프트), 당기기 · 한 다리 · 몸통은 세션마다 다른 운동이다
 * ("같은 운동만 하면 지루하다"). 목표 동작(바벨 백 스쿼트 · 벤치 프레스 · 데드리프트)에 닿은 뒤에는 그 동작으로 무게를 쌓고 마지막에 기록.
 *   1주(1~3)   자세 — 여섯 동작 2×8, 무게 추천 없이
 *   2~4주      A 날(스쿼트 · 밀기 · 당기기 · 몸통) / B 날(힌지 · 한 다리 · 당기기 · 머리 위 밀기 · 몸통) 번갈아, 본운동 3×8 → 3×6 → 3×5
 * 장비는 보통 헬스장에 다 있는 것만(바벨 · 원판 · 덤벨 · 벤치 · 케이블 · 밴드 — 랜드마인 · 트랩바 · 박스 · TRX 빼고, 같은 날 김민) — 시작할 때 막고,
 * 시작한 뒤에는 장비로 운동을 바꾸지 않는다(스케줄대로). 박스 스쿼트는 벤치에 앉았다 일어난다.
 * 바탕: Starting Strength · StrongLifts 5×5 의 A/B 번갈아 · 큰 운동 위주(상표라 화면엔 이름을 안 쓴다). 투수 맞춤: 스쿼트는 A 날만, 당기기는 매번,
 * 끝까지 가지 않고 2개 남기고, 머리 위 밀기는 보조로만, 던지기 없음. 만 16세 전은 3개 남기고(youthRx), 강도 '매우 높음'(데드리프트)은
 * 다음 후보(바벨 RDL)로(load.ts pickedOf).
 */
type FoundationSlot = readonly [VariantKey, ...string[]];
const FOUNDATION_SESSIONS: readonly (readonly FoundationSlot[])[] = [
  /* 1주 · 자세 */
  [['squat', '템포 맨몸 스쿼트'], ['push', '인클라인 푸시업'], ['hinge', '양발 글루트 브리지'], ['pull', '하프닐링 밴드 로우'], ['singleLeg', '레터럴 런지'], ['coreStab', '데드버그']],
  [['squat', '고블렛 스쿼트'], ['push', '푸시업'], ['hinge', '밴드 스모 데드리프트'], ['pull', '하프닐링 밴드 풀다운'], ['singleLeg', '고블렛 리버스 런지'], ['antiRotation', '스탠딩 밴드 팔로프 프레스']],
  [['squat', '덤벨 프론트 스쿼트'], ['push', '덤벨 플로어 프레스'], ['hinge', '덤벨 RDL'], ['pull', '덤벨 벤트오버 로우'], ['singleLeg', '덤벨 스플릿 스쿼트'], ['coreStab', '버드독']],
  /* 2주 */
  [['squat', '고블렛 스쿼트'], ['push', '덤벨 벤치 프레스'], ['pull', '체스트 서포티드 덤벨 로우'], ['antiRotation', '고관절 외전 사이드 플랭크']],
  [['hinge', '덤벨 RDL'], ['singleLeg', '덤벨 리버스 런지'], ['pull', '시티드 케이블 로우'], ['ohp', '싱글암 덤벨 숄더 프레스'], ['coreStab', '베어 플랭크 숄더 탭']],
  [['squat', '덤벨 프론트 스쿼트'], ['push', '인클라인 덤벨 프레스'], ['pull', '싱글암 케이블 풀다운'], ['antiRotation', '하프닐링 밴드 팔로프 프레스']],
  /* 3주 */
  [['hinge', '바벨 RDL'], ['singleLeg', '덤벨 워킹 런지'], ['pull', '싱글암 덤벨 로우'], ['ohp', '덤벨 숄더 프레스'], ['antiRotation', '밴드 사이드 플랭크']],
  [['squat', '바벨 백 스쿼트'], ['push', '벤치 프레스'], ['pull', '인버티드 로우'], ['coreStab', '데드버그']],
  [['hinge', '데드리프트', '바벨 RDL'], ['singleLeg', '덤벨 레터럴 런지'], ['pull', '스탠딩 로우 투 하이 케이블 로우'], ['ohp', '싱글암 덤벨 숄더 프레스'], ['antiRotation', '스탠딩 밴드 팔로프 프레스']],
  /* 4주 */
  [['squat', '박스 스쿼트'], ['push', '인클라인 벤치 프레스'], ['pull', '싱글암 케이블 로우'], ['coreStab', '버드독']],
  [['hinge', '데드리프트', '바벨 RDL'], ['singleLeg', '불가리안 스플릿 스쿼트'], ['pull', '덤벨 풀오버'], ['ohp', '덤벨 숄더 프레스'], ['antiRotation', '고관절 외전 사이드 플랭크']],
  [['squat', '바벨 백 스쿼트'], ['push', '벤치 프레스'], ['pull', '바벨 로우'], ['coreStab', '베어 플랭크 숄더 탭']],
];
/** 마지막 세트를 할 수 있는 만큼(2개 남기고) 하는 기록 — 데드리프트는 11번째, 스쿼트 · 벤치는 12번째 */
const FOUNDATION_RECORD: Readonly<Record<number, readonly VariantKey[]>> = { 11: ['hinge'], 12: ['squat', 'push'] };
const FOUNDATION_MAIN: readonly VariantKey[] = ['squat', 'push', 'hinge'];

const BASICS: ProgramDef = {
  id: 'basics-4w',
  goal: 'base',
  audience: 'basics',
  required: BASICS_REQUIRED_EQUIPMENT,
  name: '스트렝스 파운데이션',
  origin: '자세 1주 · 한 단계씩 바벨까지',
  summary: '1주는 자세를 익히고, 2~4주는 한 단계씩 어려운 동작으로 바벨까지 가요',
  intro: '근력운동을 처음 시작하는 분을 위한 4주 프로그램이에요. 맨몸과 덤벨로 자세를 먼저 익히고, 한 단계씩 바벨까지 올라가요.',
  phases: [
    { when: '1주', title: '기본 동작 익히기', text: '맨몸 · 밴드 · 덤벨로 스쿼트 · 힌지 · 밀기 · 당기기 동작을 익혀요' },
    { when: '2주', title: '덤벨로 무게 올리기', text: '고블렛 스쿼트 · 덤벨 벤치 · 덤벨 RDL로 무게를 싣기 시작해요' },
    { when: '3주', title: '바벨로 넘어가기', text: '바벨 스쿼트 · 벤치 프레스 · 데드리프트를 가벼운 무게로 시작해요' },
    { when: '4주', title: '기준 기록 재기', text: '마지막 세트를 할 수 있는 만큼 해서 다음 프로그램의 기준 무게를 잡아요' },
  ],
  how: '1주는 여섯 동작을 가볍게 해요. 2주부터 A 날과 B 날을 번갈아 하고, 할 때마다 운동이 바뀌어요',
  why: '큰 운동을 쉬운 동작부터 바벨까지 차례로 배워요. 마지막에 스쿼트 · 벤치 · 데드리프트 기록을 남겨요',
  fit: '웨이트가 처음인 분',
  detail: [
    '1주는 스쿼트 · 밀기 · 힌지 · 당기기 · 한 다리 · 몸통을 2세트 × 8회로 가볍게 익혀요.',
    '2~4주는 A 날(스쿼트 · 밀기 · 당기기)과 B 날(힌지 · 한 다리 · 당기기 · 머리 위 밀기)을 번갈아 해요. 고블렛 스쿼트에서 바벨 백 스쿼트, 덤벨 RDL에서 데드리프트까지 한 단계씩 올라가요.',
    '본운동은 3세트 × 8회에서 6회, 5회로 줄고 무게는 올라가요. 모두 2개 남기고, 만 16세 전이면 3개 남겨요.',
    '당기기 · 한 다리 · 몸통은 할 때마다 다른 운동이에요. 마지막 주에 스쿼트 · 벤치 · 데드리프트 기록을 남겨요.',
    '바벨 · 원판 · 덤벨 · 벤치 · 케이블 · 밴드가 있어야 해요. 박스 스쿼트는 벤치에 앉았다 일어나요.',
  ],
  weeks: 4,
  perWeek: [3],
  lightWeeks: [],
  build: (day, week) => {
    const slots = FOUNDATION_SESSIONS[day - 1] ?? FOUNDATION_SESSIONS[FOUNDATION_SESSIONS.length - 1];
    const record = FOUNDATION_RECORD[day] ?? [];
    const items = slots.map(([v, ...pick]): Item => {
      const core = SLOT_OF[v] === 'core';
      if (week === 1) return item(v, 'none', core ? reps(2, 8) : reps(2, 8, 2), core ? 45 : 60, { pick });
      if (core) return item(v, 'none', reps(2, 10), 45, { pick });
      if (FOUNDATION_MAIN.includes(v)) {
        const n = [8, 6, 5][week - 2];
        const sets = record.includes(v) ? [...reps(2, n, 2), { reps: n, reserve: 2, plus: true }] : reps(3, n, 2);
        return item(v, 'reserve', sets, v === 'push' ? 120 : 150, { pick });
      }
      if (v === 'pull') return item(v, 'reserve', reps(3, 10, 2), 90, { pick });
      if (v === 'ohp') return item(v, 'reserve', reps(2, ACC_REPS.ohp ?? 10, 2), 75, { pick, assist: true });
      return item(v, 'reserve', reps(2, 8, 2), 75, { pick });
    });
    /* 2주 첫 세션(4번)이 A 날 */
    const label = week === 1 ? '자세' : day === 12 ? '기록' : day % 2 === 0 ? 'A 날' : 'B 날';
    return { label, items };
  },
};

/* ─────────────────────────────── 근력 ─────────────────────────────── */

/**
 * 5/3/1 리더 — 5s PRO(5회만, + 세트 없음) + 첫 세트 무게로 보충 5×5(FSL). 원본 셋째 주 95% × 5회는 끝까지 가는 무게라 투수 맞춤으로 90%까지.
 * 보충 세트는 같은 칸에 이어 붙인다(한 날에 같은 변형은 하나 — itemRx). 본 세트(topSetIndex)는 % 가 가장 높은 세트 그대로다.
 */
const LEADER_531: readonly (readonly SetRx[])[] = [
  [at(5, 0.65), at(5, 0.75), at(5, 0.85)],
  [at(5, 0.7), at(5, 0.8), at(5, 0.875)],
  [at(5, 0.75), at(5, 0.825), at(5, 0.9)],
];
/** 5/3/1 앵커 — 원래 5/3/1(마지막 세트 +, PLUS_RESERVE 개 남기고) */
const ANCHOR_531: readonly (readonly SetRx[])[] = [
  [at(5, 0.65), at(5, 0.75), at(5, 0.85, true)],
  [at(3, 0.7), at(3, 0.8), at(3, 0.9, true)],
  [at(5, 0.75), at(3, 0.85), at(1, 0.95, true)],
];

/*
 * 스트렝스 빌드업 · 웨이브 — 파운데이션과 같은 틀(2026-12-05 김민: 주 3회 · 세션마다 정해 둔 운동). A 스쿼트 · B 벤치 · C 데드리프트 날을 차례로,
 * 본운동은 7주 같은 운동(기준 무게를 이어 올린다), 보조는 할 때마다 다른 운동(Item.pick — 목록을 날 차례로 돈다).
 * 같은 날 김민과 정한 것: 데드리프트 보충은 3×5(허리), 어깨 뒤쪽은 벤치 · 데드 날만(암케어가 따로 챙긴다), 몸통은 하루 하나, 쌓기 주에도 당기기 3세트,
 * 데드 날 당기기는 허리를 기대는 로우만, 전완 칸은 뺐다. 장비는 바벨 · 원판 · 덤벨 · 벤치 · 철봉 · 케이블 · 밴드(랜드마인 · 트랩바 빼고).
 */
const STRENGTH_PICKS = {
  hpullA: ['체스트 서포티드 덤벨 로우', '시티드 케이블 로우', '싱글암 덤벨 로우', '인버티드 로우'],
  hpullC: ['싱글암 케이블 로우', '체스트 서포티드 덤벨 로우', '스탠딩 로우 투 하이 케이블 로우', '시티드 케이블 로우'],
  vpull: ['친업', '싱글암 케이블 풀다운', '뉴트럴 그립 풀업', '풀업'],
  hamstring: ['싱글렉 덤벨 RDL', '케이블 풀 스루', '킥스탠드 RDL', '덤벨 RDL'],
  triceps: ['케이블 트라이셉스 푸시다운', '덤벨 라잉 트라이셉스 익스텐션', '케이블 트라이셉스 오버헤드 익스텐션'],
  singleLeg: ['덤벨 리버스 런지', '덤벨 스플릿 스쿼트', '덤벨 레터럴 런지', '불가리안 스플릿 스쿼트', '덤벨 워킹 런지', '고블렛 레터럴 런지'],
  ohp: ['덤벨 숄더 프레스', '싱글암 덤벨 숄더 프레스'],
  /* 벤치 날 · 데드 날이 한 주에 다른 운동이 되게 둘씩 짝 */
  scap: ['톨닐링 밴드 페이스 풀', '프론 Y 레이즈', '밴드 풀 어파트', '쿼드러펫 덤벨 T 레이즈', '프론 인클라인 리어델트 레이즈', '스플릿 스탠스 페이스 풀', '쿼드러펫 덤벨 Y 레이즈', '사이드라잉 T 레이즈'],
} as const;
/* 몸통은 하루 하나 — 돌지 않게 버티기와 몸통 안정을 번갈아 */
const STRENGTH_CORE: readonly (readonly [VariantKey, string])[] = [
  ['antiRotation', '스탠딩 밴드 팔로프 프레스'],
  ['coreStab', '데드버그'],
  ['antiRotation', '하프닐링 케이블 찹'],
  ['coreStab', '베어 플랭크 숄더 탭'],
  ['antiRotation', '케이블 안티 로테이션 홀드'],
  ['coreStab', '고관절 외전 사이드 플랭크'],
  ['antiRotation', '하프닐링 케이블 리프트'],
  ['coreStab', '버드독'],
  ['antiRotation', '하프닐링 밴드 팔로프 프레스'],
  ['coreStab', '밴드 저항 데드버그'],
];

/* 블라스트 데드리프트 뒤 점프(5~8주) — 같은 주 스쿼트 날 · 바로 앞뒤 세션과 겹치지 않게 앞으로 뛰는 것 셋을 돈다 */
const HINGE_JUMPS = ['발 넓게 벌려 제자리 멀리뛰기 (와이드 스탠스 브로드 점프)', '제자리 멀리뛰기 (브로드 점프)', '싱글렉 브로드 점프'];

/* 몸통 안정만 — 회전 던지기를 날마다 하는 블라스트(돌리는 몸통은 던지기가 맡는다) */
const CORE_STAB = STRENGTH_CORE.filter(([v]) => v === 'coreStab').map(([, name]) => name);

/**
 * 빌드업 · 웨이브의 하루 — A 스쿼트 · B 벤치 · C 데드리프트 날(day % 3)과 그날 보조(세션마다 정해 둔 운동, 같은 날 차례 n 으로 목록을 돈다).
 * 본운동 세트는 프로그램마다 main 이 정한다. 당기기는 늘 3세트, 나머지 보조는 accSets, 가벼운 주는 2세트 · 4개 남기고.
 */
function strengthDay(
  day: number,
  light: boolean,
  accSets: number,
  main: (v: VariantKey, pick: readonly string[], rest: number) => Item
): Item[] {
  const n = Math.floor((day - 1) / 3);
  const acc = (v: VariantKey, pick: string, sets = accSets) =>
    item(v, 'reserve', light ? reps(2, ACC_REPS[v] ?? 10, 4) : reps(sets, ACC_REPS[v] ?? 10, 2), 75, { pick: [pick] });
  const pull = (v: VariantKey, pick: string) => acc(v, pick, 3);
  const [cv, cname] = cycle(STRENGTH_CORE, day);
  const core = item(cv, 'none', reps(2, 10), 60, { pick: [cname] });
  const P = STRENGTH_PICKS;
  const pickAt = <T,>(list: readonly T[], i: number) => list[i % list.length];
  if (day % 3 === 1) return [main('squat', ['바벨 백 스쿼트'], 180), pull('hpull', pickAt(P.hpullA, n)), acc('hamstring', pickAt(P.hamstring, n)), core];
  if (day % 3 === 2)
    return [main('push', ['벤치 프레스'], 150), pull('vpull', pickAt(P.vpull, n)), acc('triceps', pickAt(P.triceps, n)), acc('scap', pickAt(P.scap, n * 2)), core];
  return [
    /* 성장기 '매우 높음'이면 바벨 RDL(load.ts pickedOf) */
    main('hinge', ['데드리프트', '바벨 RDL'], 180),
    pull('hpull', pickAt(P.hpullC, n)),
    acc('singleLeg', pickAt(P.singleLeg, n)),
    { ...acc('ohp', pickAt(P.ohp, n)), assist: true },
    acc('scap', pickAt(P.scap, n * 2 + 1)),
    core,
  ];
}

const W531: ProgramDef = {
  id: '531',
  goal: 'strength',
  name: '스트렝스 빌드업',
  origin: '5회 · 3회 · 1회 주기 · 쌓기 3주 → 기록 3주',
  summary: '쌓기 3주, 가볍게 1주, 기록 3주로 7주를 가요',
  intro: '웨이트를 해 본 선수를 위한 7주 근력 프로그램이에요. 3주 동안 운동량을 쌓고, 1주 회복한 뒤, 마지막 3주에 강도를 높여 기록을 올려요.',
  phases: [
    { when: '1~3주', title: '운동량으로 근력 기반 쌓기', text: '5회 본 세트 뒤 같은 운동을 5회씩 더 해 운동량을 쌓아요' },
    { when: '4주', title: '회복 주', text: '무게와 양을 낮춰 쌓인 피로를 풀어요' },
    { when: '5~7주', title: '최대 근력 끌어올리기', text: '5회 · 3회 · 1회로 강도를 높이고, 마지막 세트로 기록을 확인해요' },
  ],
  how: '스쿼트 · 벤치 · 데드리프트를 하루에 하나씩 돌아가며 해요. 본운동 뒤 같은 운동을 더 하고, 보조 운동은 할 때마다 바뀌어요',
  why: '무게를 천천히 올리는 대신 꾸준히 늘어요. 짧게 근력을 올리고 싶을 때 맞아요',
  fit: '웨이트를 해 봤고 7주 안에 근력을 올리고 싶은 분',
  detail: [
    'A 날 스쿼트 · B 날 벤치 · C 날 데드리프트를 차례로 해요. 본운동은 7주 동안 같은 운동으로 무게를 올려요.',
    '1~3주는 5회 3세트 뒤에 첫 세트 무게로 스쿼트 · 벤치는 5세트 × 5회, 데드리프트는 3세트 × 5회를 더 해요.',
    '4주는 가볍게 하고, 5~7주는 주마다 5회 · 3회 · 5·3·1회예요. 마지막 세트(+)는 할 수 있는 만큼 하되 2개 남기고 멈춰요.',
    '%는 기준 무게(추정 최대의 90%)의 비율이에요. 기록 주에 들어가면 기준 무게가 상체 2.5kg · 하체 5kg 올라가요.',
    '보조 운동은 할 때마다 바뀌어요. 당기기는 날마다, 어깨 뒤쪽은 벤치 · 데드리프트 날에 해요.',
    '바벨 · 원판 · 덤벨 · 벤치 · 철봉 · 케이블 · 밴드가 있어야 해요.',
  ],
  weeks: 7,
  perWeek: [3],
  lightWeeks: [4],
  build: (day, week, _perWeek, light) => {
    const leader = week <= 3;
    const wave = light ? DELOAD : leader ? LEADER_531[week - 1] : ANCHOR_531[week - 5];
    /* 앵커(5주부터)는 기준 무게 한 사이클 올림 — 원본 규칙(사이클마다 상체 5lb · 하체 10lb) */
    const tm = week >= 5 ? 1 : 0;
    /* 본 세트 뒤 첫 세트 무게로 보충 — 스쿼트 · 벤치는 쌓기 주 5세트, 데드리프트는 늘 3세트(허리) */
    const items = strengthDay(day, light, leader ? 2 : 3, (v, pick, rest) =>
      item(v, 'pct', light ? wave : [...wave, ...pctSets(v !== 'hinge' && leader ? 5 : 3, 5, wave[0].pct ?? 0)], rest, { cycle: tm, pick })
    );
    return { label: light ? '가볍게' : leader ? '쌓기' : '기록', items };
  },
};

/**
 * 저거넛 파도(TM %) — 쌓기 · 세게 · 기록 · 가볍게. 8회 · 5회 · 3회 파도를 4주씩(원본 Juggernaut Method 2.0 은 10회 파도부터 16주 —
 * 투수 맞춤: 고반복 하체 피로가 투구와 겹쳐 10회 파도를 뺐다). 기록 세트(+)는 PLUS_RESERVE 개 남기고. 파도가 끝날 때마다 기준 무게를 올린다.
 */
const JUGGERNAUT_WAVES: readonly (readonly (readonly SetRx[])[])[] = [
  [
    [...pctSets(4, 8, 0.65), at(8, 0.65, true)],
    [at(8, 0.6), at(8, 0.675), at(8, 0.725), at(8, 0.725), at(8, 0.725, true)],
    [at(5, 0.5), at(3, 0.6), at(2, 0.7), at(1, 0.75), at(8, 0.8, true)],
    DELOAD,
  ],
  [
    [...pctSets(4, 5, 0.7), at(5, 0.7, true)],
    [at(5, 0.625), at(5, 0.7), at(5, 0.775), at(5, 0.775), at(5, 0.775, true)],
    [at(3, 0.6), at(2, 0.7), at(1, 0.775), at(5, 0.85, true)],
    DELOAD,
  ],
  [
    [...pctSets(5, 3, 0.75), at(3, 0.75, true)],
    [at(3, 0.675), at(3, 0.75), at(3, 0.825), at(3, 0.825), at(3, 0.825, true)],
    [at(3, 0.6), at(2, 0.7), at(1, 0.8), at(3, 0.9, true)],
    DELOAD,
  ],
];

const JUGGERNAUT: ProgramDef = {
  id: 'juggernaut-5s',
  goal: 'strength',
  name: '스트렝스 웨이브',
  origin: '8회 · 5회 · 3회 · 4주씩 · 주 3회',
  summary: '8회 · 5회 · 3회로 4주씩, 12주를 가요',
  intro: '웨이트를 해 본 선수를 위한 12주 근력 프로그램이에요. 4주마다 횟수를 8회, 5회, 3회로 줄이면서 무게를 올려요.',
  phases: [
    { when: '1~4주', title: '운동량으로 기반 만들기', text: '8회 여러 세트로 근육과 버티는 힘을 키워요. 4주째는 회복 주예요' },
    { when: '5~8주', title: '근력 키우기', text: '5회로 강도를 높여 쌓은 기반을 근력으로 바꿔요. 8주째는 회복 주예요' },
    { when: '9~12주', title: '최대 근력 끌어올리기', text: '3회 고강도로 최대 근력을 끌어올리고, 12주째에 회복하며 마무리해요' },
  ],
  how: '스쿼트 · 벤치 · 데드리프트를 하루에 하나씩 돌아가며 해요. 4주마다 횟수는 줄고 무게는 올라가요',
  why: '운동량이 많은 편이에요. 비시즌에 길게 몸을 만들면서 힘을 올리기 좋아요',
  fit: '비시즌이 길게 남았고 운동량을 견딜 수 있는 분',
  detail: [
    'A 날 스쿼트 · B 날 벤치 · C 날 데드리프트를 차례로 해요. 본운동은 12주 동안 같은 운동으로 무게를 올려요.',
    '4주 한 묶음은 1주 세트 쌓기, 2주 무게 올리기, 3주 마지막 세트를 할 수 있는 만큼, 4주 가볍게 순서예요.',
    '8회, 5회, 3회 순서로 가요. 4주가 끝날 때마다 기준 무게가 상체 2.5kg · 하체 5kg 올라가요.',
    '%는 기준 무게(추정 최대의 90%)의 비율이에요. 마지막 세트(+)는 2개 남기고 멈춰요.',
    '보조 운동은 할 때마다 바뀌어요. 당기기는 날마다, 어깨 뒤쪽은 벤치 · 데드리프트 날에 해요.',
    '바벨 · 원판 · 덤벨 · 벤치 · 철봉 · 케이블 · 밴드가 있어야 해요.',
  ],
  weeks: 12,
  perWeek: [3],
  lightWeeks: [4, 8, 12],
  /* 2026-12-06 김민: 빌드업과 같은 틀 — 주 3회 · 세션마다 정해 둔 운동(strengthDay). 본운동 세트만 4주 묶음(JUGGERNAUT_WAVES) */
  build: (day, week, _perWeek, light) => {
    const block = Math.floor((week - 1) / 4);
    const sets = JUGGERNAUT_WAVES[block][(week - 1) % 4];
    /* 데드리프트는 마지막 세 세트만(본 세트 · 기록 세트), 5회까지 — 허리. 8회는 뒤쪽 반복에서 자세가 흐트러지기 쉽다(2026-12-06 김민) */
    const hingeSets = sets.slice(-3).map((x) => ({ ...x, reps: Math.min(x.reps, 5) }));
    const items = strengthDay(day, light, 3, (v, pick, rest) => item(v, 'pct', v === 'hinge' ? hingeSets : sets, rest, { cycle: block, pick }));
    return { label: ['쌓기', '올리기', '기록', '가볍게'][(week - 1) % 4], items };
  },
};

/* ─────────────────────────────── 파워 ─────────────────────────────── */

/*
 * 파워 스퍼트 — 빌드업과 같은 틀(2026-12-06 김민: 주 3회 · 세션마다 정해 둔 운동). A 무거운 날 · B 점프 날 · C 상체 날을 차례로.
 * 점프 · 메디신볼은 A · B 날이 한 주에 다른 운동이 되게 따로 둔다. 메디신볼 던지기는 선택 운동 그대로(2026-10-14 — 못 던지는 환경일 수 있다).
 * 박스 점프는 넣지 않았다(박스가 없는 곳이 많다). 당기기 · 몸통은 빌드업 목록(STRENGTH_PICKS · STRENGTH_CORE)을 같이 쓴다.
 */
const POWER_PICKS = {
  /* 수직 점프는 '매우 높음' — 성장기는 다음 이름(브로드 점프)으로(pickScheduled) */
  jumpA: [['제자리 멀리뛰기 (브로드 점프)'], ['제자리 수직 점프 (버티컬 점프)', '제자리 멀리뛰기 (브로드 점프)'], ['발 넓게 벌려 제자리 멀리뛰기 (와이드 스탠스 브로드 점프)'], ['로우 포고 홉']],
  jumpB: ['연속 레터럴 바운드', '싱글렉 브로드 점프', '레터럴 점프 스틱 랜딩', '싱글렉 로우 포고 홉'],
  medballA: ['헤비 메디신볼 폭발적 힌지 토스 (큰 공)', '힌지 오버더톱 슬램 (큰 공)', '메디신볼 머리 위 내리치기 (오버헤드 슬램)', '헤비 메디신볼 폭발적 힌지 토스 (큰 공)'],
  medballB: ['무릎 꿇고 메디신볼 오버헤드 스로우', '스플릿 스탠스 메디신볼 슬램 (큰 공)'],
  medballC: ['무릎 꿇고 메디신볼 체스트 패스', '메디신볼 밀어 내리치기 (푸시 슬램)'],
  rotational: ['드롭스텝 메디신볼 회전 토스', '크로스언더 메디신볼 회전 토스', '스플릿 스탠스 스로우 (큰 공)', '레터럴 셔플 스로우 (큰 공)'],
  plyoPush: ['인클라인 플라이오 푸시업', '플라이오 푸시업', '박수 푸시업', '플라이오 푸시업'],
  pushA: ['덤벨 벤치 프레스', '싱글암 덤벨 벤치 프레스', '인클라인 덤벨 프레스', '덤벨 플로어 프레스'],
  pushC: ['덤벨 헥스 프레스', '싱글암 케이블 프레스', '덤벨 스퀴즈 푸시업', '중량 푸시업'],
  singleLegA: ['덤벨 레터럴 런지', '고블렛 레터럴 런지'],
  singleLegB: ['불가리안 스플릿 스쿼트', '덤벨 워킹 런지', '덤벨 스플릿 스쿼트', '덤벨 리버스 런지'],
  biceps: ['덤벨 해머 컬', '인클라인 덤벨 컬'],
} as const;

const WS4SB: ProgramDef = {
  id: 'ws4sb',
  goal: 'power',
  name: '파워 스퍼트',
  origin: '3~5회 최고 무게 · 점프 · 던지기 · 주 3회',
  summary: '무거운 날 · 점프 날 · 상체 날로 4주 동안 힘과 탄력을 같이 길러요',
  intro: '근력 바탕이 있는 선수를 위한 4주 파워 프로그램이에요. 점프와 메디신볼 던지기로 몸을 빠르게 쓰고, 무거운 날엔 3~5회 최고 무게까지 들어요.',
  phases: [
    { when: '1~2주', title: '근력 기반 다지기', text: '스쿼트 5회 최고 무게로 하체 근력을 다지고, 점프 · 메디신볼로 순발력을 함께 올려요' },
    { when: '3주', title: '파워로 전환하기', text: '데드리프트 3회로 강도를 높이고, 쌓은 근력을 점프 · 던지기의 폭발력으로 바꿔요' },
    { when: '4주', title: '최고 상태로 끌어올리기', text: '훈련량을 줄여 피로를 빼고, 데드리프트 최고 무게로 근력을 확인해요' },
  ],
  how: '무거운 날 · 점프 날 · 상체 날을 차례로 해요. 매번 점프나 메디신볼 던지기로 몸을 먼저 빠르게 써요',
  why: '무겁게 드는 힘과 빠르게 쓰는 힘을 같이 키워요. 시즌 전에 짧게 구속을 끌어올릴 때 맞아요',
  fit: '근력 바탕이 있고 폭발력을 짧게 키우고 싶은 분',
  detail: [
    'A 무거운 날 · B 점프 날 · C 상체 날을 차례로 해요. 날마다 점프나 메디신볼 던지기를 먼저 해요.',
    '무거운 날은 준비 세트로 올라가 본 세트 하나를 1개 남기고 한 뒤, 10% 줄여 2세트 더 해요. 1~2주는 스쿼트 5회, 3~4주는 데드리프트 3회예요.',
    '점프 · 던지기는 3주에 한 세트 늘리고 4주에 한 세트 줄여요. 점프 날 던지기는 회전 던지기와 앞으로 던지기예요.',
    '상체로 최고 무게를 드는 날은 없어요. 머리 위 밀기는 보조로만 가볍게 해요.',
    '메디신볼 던지기는 선택이에요. 공이 없으면 건너뛰어도 돼요.',
    '바벨 · 원판 · 덤벨 · 벤치 · 철봉 · 케이블 · 밴드가 있어야 해요.',
  ],
  weeks: 4,
  perWeek: [3],
  lightWeeks: [],
  build: (day, week) => {
    /*
     * 파워 비중(2026-10-16 김민) — 던지기 · 점프 · 플라이오 푸시업이 한 주 40%쯤. 주마다: 3주 파워 세트 +1(파워로 전환), 4주 -1(2026-12-06 김민 — 1~2주는 근력 기반).
     * 점프 날 던지기는 한 번에 28개(회전 좌우 3 × 3 + 앞으로 2 × 5) — 30개 안팎.
     */
    const plus = [0, 0, 1, -1][week - 1];
    const pw = (n: number) => Math.max(2, n + plus);
    const n = week - 1;
    const P = POWER_PICKS;
    const S = STRENGTH_PICKS;
    const pickAt = <T,>(list: readonly T[], i: number) => list[i % list.length];
    const acc = (v: VariantKey, pick: string, sets: number, count: number, rest = 75) => item(v, 'reserve', reps(sets, count, 2), rest, { pick: [pick] });
    const [cv, cname] = cycle(STRENGTH_CORE, day);
    const core = item(cv, 'none', reps(2, 10), 60, { pick: [cname] });
    const squatWeeks = week <= 2;
    /* 본 세트 하나 뒤 10% 줄여 2세트(백오프) — 본 세트 하나로는 한 주 큰 하체 자극이 모자라다(2026-12-06 김민) */
    const topSets = (n: number): SetRx[] => [{ reps: n, reserve: 1, pct: 1 }, { reps: n, reserve: 3, pct: 0.9 }, { reps: n, reserve: 3, pct: 0.9 }];
    if (day % 3 === 1)
      return {
        label: '무거운 날',
        items: [
          item('jump', 'none', reps(pw(3), 3), 90, { pick: pickAt(P.jumpA, n) }),
          item('medball', 'none', reps(pw(3), 3), 90, { pick: [pickAt(P.medballA, n)] }),
          squatWeeks
            ? item('squat', 'reserve', topSets(5), 180, { top: true, pick: ['바벨 백 스쿼트'] })
            : /* 성장기 '매우 높음'이면 바벨 RDL(load.ts pickedOf) */
              item('hinge', 'reserve', topSets(3), 180, { top: true, pick: ['데드리프트', '바벨 RDL'] }),
          acc('hpull', pickAt(S.hpullA, n), 3, 10),
          acc('pushAcc', pickAt(P.pushA, n), 3, 10),
          squatWeeks ? acc('hamstring', pickAt(S.hamstring, n), 3, 8) : acc('singleLeg', pickAt(P.singleLegA, n), 3, 8),
          core,
        ],
      };
    if (day % 3 === 2)
      return {
        label: '점프 날',
        items: [
          item('jump', 'none', reps(pw(5), 3), 90, { pick: [pickAt(P.jumpB, n)] }),
          /* 회전 던지기 — 투구는 회전이라 주 1번 이상(2026-10-14). 이날의 몸통 칸 */
          item('rotationalThrow', 'none', reps(3, 3), 90, { pick: [pickAt(P.rotational, n)] }),
          item('medball', 'none', reps(2, 5), 90, { pick: [pickAt(P.medballB, n)] }),
          acc('singleLeg', pickAt(P.singleLegB, n), 3, 10),
          acc('vpull', pickAt(S.vpull, n), 3, 8),
        ],
      };
    return {
      label: '상체 날',
      items: [
        item('medball', 'none', reps(pw(3), 5), 90, { pick: [pickAt(P.medballC, n)] }),
        item('plyoPush', 'none', reps(pw(3), 5), 90, { pick: [pickAt(P.plyoPush, n)] }),
        /* 당기기를 밀기보다 많이(가로 · 세로 둘), 머리 위 밀기는 보조 하나, 팔은 주마다 삼두 · 이두 번갈아 */
        acc('pushAcc', pickAt(P.pushC, n), 3, 12),
        acc('hpull', pickAt(S.hpullC, n), 3, 10),
        acc('vpull', pickAt(S.vpull, n + 2), 3, 8),
        { ...acc('ohp', pickAt(S.ohp, n), 2, ACC_REPS.ohp ?? 10), assist: true },
        /* 팔은 격주라 2 · 4주 이두가 같은 운동이 되지 않게 그 차례(0 · 1)로 */
        week % 2 === 1 ? acc('triceps', pickAt(S.triceps, n), 2, 12, 60) : acc('biceps', pickAt(P.biceps, Math.floor(n / 2)), 2, 12, 60),
        core,
      ],
    };
  },
};

/**
 * 트라이페이직(칼 디에츠) — 근육이 힘을 받는 세 단계를 2주씩: 내리기(에센트릭) → 버티기(아이소) → 빠르게(콘센트릭), 끝 2주는 가볍고 빠르게.
 * 원본의 % 대신 '몇 개 남기고'로(무게는 next-weight.ts reserve). 투수 맞춤(2026-12-05): 날마다 메디신볼 던지기를 먼저(한 번에 30개 안팎),
 * 버티기 단계의 한 다리는 앞다리 착지 자세(스플릿 스쿼트 밑에서 멈추기), 빠르게 단계는 큰 하체 뒤에 점프를 바로 이어서(원본의 대비),
 * 최대 근처 무게는 안 쓴다(3개 남기고부터). 벤치는 본운동, 머리 위 밀기는 힌지 날 보조.
 * 2026-12-06 김민: 빌드업과 같은 틀 — 주 3회 · 세션마다 정해 둔 운동(strengthDay). 던지기 · 점프는 스퍼트 목록(POWER_PICKS)을 같이 쓴다.
 */
const TRIPHASIC_PHASES: readonly { tempo: Tempo; sets: number; reps: number; reserve: number; throws: number }[] = [
  { tempo: 'ecc', sets: 4, reps: 3, reserve: 3, throws: 2 },
  { tempo: 'iso', sets: 4, reps: 3, reserve: 3, throws: 2 },
  { tempo: 'fast', sets: 4, reps: 3, reserve: 2, throws: 3 },
  { tempo: 'fast', sets: 5, reps: 2, reserve: 4, throws: 3 },
];

const TRIPHASIC: ProgramDef = {
  id: 'triphasic',
  goal: 'power',
  name: '파워 블라스트',
  origin: '내리기 · 버티기 · 빠르게 · 속도, 2주씩 · 주 3회',
  summary: '내리기 · 버티기 · 빠르게 · 속도를 2주씩, 8주를 가요',
  intro: '근력 바탕이 있는 선수를 위한 8주 파워 프로그램이에요. 내리기 · 버티기 · 올리기 순서로 근육이 힘을 쓰는 방식을 하나씩 단련하고, 마지막 2주는 속도에 집중해요.',
  phases: [
    { when: '1~2주', title: '감속 능력 키우기', text: '5초 동안 천천히 내리며 빠른 움직임을 받아 멈추는 힘을 길러요' },
    { when: '3~4주', title: '버티는 힘 기르기', text: '맨 밑에서 3초 멈춰 방향을 바꾸는 힘을 길러요. 한 다리 운동은 앞다리 착지 자세로 버텨요' },
    { when: '5~6주', title: '파워로 전환하기', text: '내리자마자 빠르게 올리고 바로 점프나 플라이오 푸시업으로 이어, 쌓은 근력을 폭발력으로 바꿔요' },
    { when: '7~8주', title: '최고 속도 끌어올리기', text: '무게를 낮추고 최대한 빠르게 들어, 시즌 전에 가장 빠른 상태로 만들어요' },
  ],
  how: '매번 메디신볼 던지기로 시작해요. 큰 운동은 단계마다 내리는 속도와 멈추는 법이 바뀌어요',
  why: '힘을 받아 내는 힘부터 빠르게 쓰는 힘까지 차례로 길러요. 착지할 때 앞다리로 버티는 힘에도 좋아요',
  fit: '근력 바탕이 있고 시즌 전 두 달을 파워에 쓰고 싶은 분',
  detail: [
    'A 날 스쿼트 · B 날 벤치 · C 날 데드리프트(1~4주는 바벨 RDL)를 차례로 해요. 날마다 메디신볼 던지기를 먼저 해요.',
    '1~2주는 5초 동안 천천히 내리고, 3~4주는 맨 밑에서 3초 멈췄다 올려요. 데드리프트는 바닥에서 시작해 이 둘이 맞지 않아 RDL로 해요.',
    '5~8주는 내리자마자 빠르게 올리고, 본운동 바로 뒤에 점프(스쿼트 · 데드리프트)나 플라이오 푸시업(벤치)을 이어서 해요. 7~8주는 무게를 낮춰요.',
    '5주부터 던지기 세트가 하나 늘어요. 데드리프트 · RDL은 허리 때문에 3세트예요.',
    '버티기 단계의 한 다리 운동은 앞다리 착지 자세로 멈춰요. 머리 위 밀기는 C 날 보조로 해요.',
    '메디신볼 던지기는 선택이에요. 공이 없으면 건너뛰어도 돼요.',
    '바벨 · 원판 · 덤벨 · 벤치 · 철봉 · 케이블 · 밴드가 있어야 해요.',
  ],
  weeks: 8,
  perWeek: [3],
  lightWeeks: [],
  build: (day, week, _perWeek, light) => {
    const p = TRIPHASIC_PHASES[Math.floor((week - 1) / 2)];
    const contrast = p.tempo === 'fast';
    const n = week - 1;
    const P = POWER_PICKS;
    const pickAt = <T,>(list: readonly T[], i: number) => list[i % list.length];
    /* 던지기 — 회전은 세션마다 다음 것(좌우 각각), 앞으로 던지기는 그날 본운동에 맞춰(스쿼트 날 힌지 토스 · 벤치 날 체스트 패스 · 데드 날 머리 위). 한 번에 22 → 33개 */
    /* 스쿼트 날은 앞 셋만 — 스퍼트 목록의 넷째는 첫째와 같아 8주 동안 돌면 바로 다음 스쿼트 날에 겹친다 */
    const forward = day % 3 === 1 ? P.medballA.slice(0, 3) : day % 3 === 2 ? P.medballC : P.medballB;
    const throws = [
      item('rotationalThrow', 'none', reps(p.throws, 3), 60, { pick: [pickAt(P.rotational, day - 1)] }),
      item('medball', 'none', reps(p.throws, 5), 60, { pick: [pickAt(forward, n)] }),
    ];
    /* 빠르게 · 속도 단계(5~8주)는 본운동마다 바로 뒤에 빠른 동작(대비, 원본 그대로 — 2026-12-06 김민): 스쿼트 · 데드 뒤 점프, 벤치 뒤 플라이오 푸시업.
     * 앞 단계는 스쿼트 날에만 들기 전에 가볍게 점프 */
    const jump = item('jump', 'none', reps(3, 3), 75, { pick: pickAt(P.jumpA, n), ...(contrast ? { group: true } : {}) });
    const contrastOf = (v: VariantKey): Item[] =>
      !contrast
        ? []
        : v === 'squat'
          ? [jump]
          : v === 'push'
            ? [item('plyoPush', 'none', reps(3, 3), 75, { pick: [pickAt(P.plyoPush, n)], group: true })]
            : [item('jump', 'none', reps(3, 3), 75, { pick: [pickAt(HINGE_JUMPS, n - 4)], group: true })];
    /* 데드리프트 날 — 1~4주(내리기 · 버티기)는 바벨 RDL(데드리프트는 바닥에서 시작해 천천히 내리기 · 밑에서 멈추기가 안 맞는다), 세트는 늘 3(허리, 웨이브와 같게) */
    const items = strengthDay(day, light, 2, (v, pick, rest) =>
      item(v, 'reserve', reps(v === 'hinge' ? 3 : p.sets, p.reps, p.reserve), rest, {
        tempo: p.tempo,
        pick: v === 'hinge' && !contrast ? ['바벨 RDL'] : pick,
      })
    );
    /* 버티기 단계는 데드 날 한 다리도 착지 자세로 멈춘다. 몸통은 회전 던지기가 돌리는 몸통이라 몸통 안정만(세션마다 다음 것) */
    const held = items.map((x) =>
      x.variant === 'singleLeg' && p.tempo === 'iso'
        ? { ...x, tempo: 'iso' as const }
        : x.variant === 'antiRotation' || x.variant === 'coreStab'
          ? item('coreStab', 'none', reps(2, 10), 60, { pick: [pickAt(CORE_STAB, day - 1)] })
          : x
    );
    const [main, ...others] = held;
    const lifts = contrast ? [main, ...contrastOf(main.variant)] : day % 3 === 1 ? [jump, main] : [main];
    return { label: ['내리기', '버티기', '빠르게', '속도'][Math.floor((week - 1) / 2)], items: [...throws, ...lifts, ...others] };
  },
};

/** 고르기 화면의 차례 — 기본기는 화면이 따로 맨 위에 둔다(audience). 근력 · 파워는 짧은 것 → 긴 것 */
export const PROGRAMS: readonly ProgramDef[] = [W531, JUGGERNAUT, WS4SB, TRIPHASIC, BASICS];

/* ─────────────────────────── 키 · 하루 만들기 ─────────────────────────── */

/** 진행 중인 줄의 프로그램 — DB 의 programKey 를 읽은 것 */
export type ProgramPlan = {
  key: string;
  def: ProgramDef;
  perWeek: PerWeek;
  totalWeeks: number;
  totalDays: number;
};

/** DB 의 programKey — 주 3번은 id 그대로, 주 2번은 'id:2'(DB 구조를 바꾸지 않으려고 키에 싣는다) */
export function programKeyOf(id: ProgramId, perWeek: PerWeek): string {
  return perWeek === 3 ? id : `${id}:2`;
}

/** programKey 를 읽는다. 모르는 키 · 그 프로그램에 없는 주당 횟수면 null */
export function parseProgram(key: string): ProgramPlan | null {
  const [id, suffix, ...rest] = key.split(':');
  if (rest.length > 0 || (suffix !== undefined && suffix !== '2')) return null;
  const def = PROGRAMS.find((p) => p.id === id);
  const perWeek: PerWeek = suffix === '2' ? 2 : 3;
  if (!def || !def.perWeek.includes(perWeek)) return null;
  return {
    key,
    def,
    perWeek,
    totalWeeks: def.weeks,
    totalDays: def.weeks * perWeek,
  };
}

export function programDef(id: string): ProgramDef | null {
  return PROGRAMS.find((p) => p.id === id) ?? null;
}

/** 카드 부제 — '세션 12번 · 주 3번이면 4주'(세션은 몸 상태에 따라 당기거나 미룬다 — dayLabel) */
export function planSubtitle(plan: ProgramPlan): string {
  return `세션 ${plan.totalDays}번 · 주 ${plan.perWeek}번이면 ${plan.totalWeeks}주`;
}

export function weekOfDay(plan: ProgramPlan, day: number): number {
  return Math.min(plan.totalWeeks, Math.max(1, Math.ceil(day / plan.perWeek)));
}

export function isLightWeek(plan: ProgramPlan, week: number): boolean {
  return plan.def.lightWeeks.includes(week);
}

/** 운동 하나의 그날 처방 — 운동 중 [교체]도 이 값을 쓴다(U3) */
export type ItemRx = {
  slot: SlotKind;
  variant: VariantKey;
  mode: WeightMode;
  sets: readonly SetRx[];
  /** 본 세트(가장 무거운 세트)의 횟수 — 카드의 '세트 × 횟수' · 무게 기록의 기준 */
  reps: number;
  /** reserve 방식의 목표 여유. 그 밖은 null */
  reserve: number | null;
  restSeconds: number;
  light: boolean;
  /** 앞 운동과 묶음(바로 이어서) */
  group: boolean;
  /** 최고까지 올리기(준비 세트 + 본 세트 하나) */
  top: boolean;
  /** 보조 운동 — 그날 운동을 돌아가며 고른다(assistFor) */
  assist: boolean;
  /** % 방식 — 기준 무게를 올린 사이클 수 */
  tmCycle: number;
  tempo: Tempo | null;
  /** 정해 둔 운동 이름(Item.pick). 없으면 null */
  pick: readonly string[] | null;
};

/** 본 세트 — % 가 가장 높은 세트 중 마지막(5/3/1 의 + 세트). % 가 없으면 마지막 세트 */
export function topSetIndex(sets: readonly SetRx[]): number {
  let best = 0;
  sets.forEach((s, i) => {
    if ((s.pct ?? 0) >= (sets[best].pct ?? 0)) best = i;
  });
  return best;
}

function toRx(x: Item, light: boolean): ItemRx {
  const top = x.sets[topSetIndex(x.sets)];
  return {
    slot: SLOT_OF[x.variant],
    variant: x.variant,
    mode: x.mode,
    sets: x.sets,
    reps: top.reps,
    /* 기본기 직선 증량도 '2개 남기고'를 보인다(무게 셈은 LINEAR_FIRST_RESERVE · 다 채웠는지만 본다) */
    reserve: x.mode === 'reserve' || x.mode === 'linear' ? (top.reserve ?? null) : null,
    restSeconds: x.rest,
    light,
    group: x.group === true,
    top: x.top === true,
    assist: x.assist === true,
    tmCycle: x.cycle ?? 0,
    tempo: x.tempo ?? null,
    pick: x.pick && x.pick.length > 0 ? x.pick : null,
  };
}

/** 그날 하는 것 — 차례대로. 일차는 1~totalDays 로 자른다. */
export function dayPlan(
  plan: ProgramPlan,
  day: number
): { label: string | null; items: ItemRx[] } {
  const d = Math.min(plan.totalDays, Math.max(1, day));
  const week = weekOfDay(plan, d);
  const light = isLightWeek(plan, week);
  const built = plan.def.build(d, week, plan.perWeek, light);
  return { label: built.label, items: built.items.map((x) => toRx(x, light)) };
}

/** 그날 그 변형의 처방(없으면 null) — 한 날에 같은 변형은 하나뿐이다(셀프테스트) */
export function itemRx(plan: ProgramPlan, day: number, variant: VariantKey): ItemRx | null {
  return dayPlan(plan, day).items.find((x) => x.variant === variant) ?? null;
}

/**
 * 변형이 쓰는 동작 열쇠(lib/engine/exercise-class.ts movementKeyOf 와 같은 말) — 고정 운동을 모를 때 쓰는 기본값.
 *
 * 변형 규칙(VARIANT_RULES)이 고르는 운동의 열쇠와 같다: 큰 하체 · 한 다리 · 밀기 · 당기기는 그 계열(하체 · 상체 스트렝스만 고르므로),
 * 점프는 하체 파워(파워 · 스쿼트 · 런지), 메디신볼 · 회전 던지기는 상체 파워(먼저 고르는 것이 던지기 — 밀기 · 당기기 · 회전).
 * 몸통 버티기는 코어라 열쇠가 없다(null). 기본기의 메디신볼 칸은 공이 없으면 맨몸 점프로 채운다 — 그런 칸 · 뛰며 던지는 것을 고정한
 * 칸은 기본값이 틀리니, 고정 운동을 아는 쪽은 patternsOfProgramDay 의 exerciseOf 로 넘긴다.
 */
export const VARIANT_MOVEMENT_KEY: Record<VariantKey, string | null> = {
  squat: '스쿼트',
  hinge: '힌지',
  push: '밀기',
  ohp: '밀기',
  pull: '당기기',
  singleLeg: '런지',
  jump: LOWER_POWER_KEY,
  medball: UPPER_POWER_KEY,
  antiRotation: null,
  coreStab: null,
  rotationalThrow: UPPER_POWER_KEY,
  /* 플라이오 푸시업도 팔 플라이오(isArmPlyo — 파워 · 밀기) — 팔을 다 쓴 날 던지기와 같이 미룬다(ARM_THROW_VARIANTS) */
  plyoPush: UPPER_POWER_KEY,
  hpull: '당기기',
  vpull: '당기기',
  pushAcc: '밀기',
  hamstring: '힌지',
  scap: null,
  triceps: null,
  biceps: null,
  forearm: null,
};

/**
 * 그날(일차) 프로그램이 쓰는 동작 열쇠 — 매일 일정이 같은 동작을 겹쳐 내지 않게 고르기 점수(2판 P5)가 읽는다. 예: 내일 프로그램
 * 일차에 스쿼트 · 밀기 칸이 있으면 오늘 일정의 바벨 스쿼트 · 벤치 프레스를 뒤로 민다.
 *
 * 순수 도우미다 — 무엇을 할지(dayPlan)만 읽고 몸 상태 · 그날 조정(decideToday)은 보지 않는다(그날 빠지는 칸이 있어도 '하기로 한 것'을
 * 센다). plan 이 null(모르는 키 — parseProgram 실패)이면 빈 집합. exerciseOf 로 변형마다 고정한 운동을 넘기면 그 운동의 열쇠를 쓰고
 * (movementKeyOf — 기본값보다 정확하다), 운동을 모르는 변형은 VARIANT_MOVEMENT_KEY 로. 열쇠가 없는 칸(코어)은 넣지 않는다.
 * 같은 plan · day · 고정이면 늘 같은 집합이다.
 */
export function patternsOfProgramDay(
  plan: ProgramPlan | null,
  day: number,
  exerciseOf?: (variant: VariantKey) => (ClassifiableExercise & { title?: string }) | null | undefined
): Set<string> {
  const out = new Set<string>();
  if (!plan) return out;
  for (const x of dayPlan(plan, day).items) {
    const ex = exerciseOf?.(x.variant);
    /* 두 분류에 드는 운동(박스 스쿼트 — 파워)은 그 칸의 열쇠로 — 본운동 칸에서는 스트렝스 계열이다 */
    const key = ex && !(ex.title && ALSO_IN[ex.title]) ? movementKeyOf(ex) : VARIANT_MOVEMENT_KEY[x.variant];
    if (key != null) out.add(key);
  }
  return out;
}

/** 칸 이름 — 기본기의 첫 칸은 메디신볼이 없으면 점프로 채워 '던지기 · 점프'라 부른다 */
export function variantLabel(v: VariantKey, audience: ProgramAudience = 'adult'): string {
  return audience === 'basics' && v === 'medball' ? '던지기 · 점프' : VARIANT_LABELS[v];
}

/**
 * 이 프로그램이 쓰는 변형 — 시작 시트 · 고정 운동 바꾸기는 이것만 보여 준다. perWeek 를 주면 그 주당 횟수에서 쓰는 것만(운동 구성 확인 — 시안 03,
 * 주 2번과 3번의 합집합을 한 사람의 구성처럼 보이지 않게).
 */
export function usedVariants(def: ProgramDef, perWeekOnly?: PerWeek): VariantKey[] {
  const used = new Set<VariantKey>();
  for (const perWeek of perWeekOnly && def.perWeek.includes(perWeekOnly) ? [perWeekOnly] : def.perWeek) {
    for (let day = 1; day <= def.weeks * perWeek; day++) {
      const week = Math.ceil(day / perWeek);
      for (const x of def.build(day, week, perWeek, def.lightWeeks.includes(week)).items)
        used.add(x.variant);
    }
  }
  return VARIANT_KEYS.filter((v) => used.has(v));
}

/**
 * 칸의 성격 — 프로그램 상세 · 운동 구성 확인(2026-10-30 확정 시안 01 · 03)이 '고정 주요 운동'과 '세션마다 바뀌는 운동'을 가르는 데 쓴다.
 *   main     — 프로그램 내내 같은 운동(무게 흐름 — 스쿼트 · 힌지 · 밀기 · 당기기 본운동). 고른 것이 고정된다.
 *   rotating — 같은 칸 후보를 그 칸이 나올 때마다 돌린다(ROTATING_VARIANTS · 기본기 전부). 고른 것은 '첫 운동'일 뿐이다(rotatedPick).
 *   assist   — 보조 칸. 장비 · 사람마다 세션에서 정한다(accessoryPick) — 고를 수 없다.
 *   scheduled — 세션마다 정해 둔 운동(Item.pick, 파운데이션) — 고를 수 없다.
 * 한 프로그램 안에서 같은 칸이 날마다 성격이 다르면 고정(main) 쪽으로 본다(고른 것이 실제로 쓰이므로).
 */
export type VariantKind = 'main' | 'rotating' | 'assist' | 'scheduled';

export function variantKindOf(def: ProgramDef, variant: VariantKey, perWeek?: PerWeek): VariantKind {
  /* 세션마다 정해 둔 운동(Item.pick)만 나오는 칸 — 고를 것이 없다 */
  let scheduled = true;
  let seen = false;
  for (const pw of perWeek ? [perWeek] : def.perWeek)
    for (let day = 1; day <= def.weeks * pw; day++) {
      const week = Math.ceil(day / pw);
      for (const x of def.build(day, week, pw, def.lightWeeks.includes(week)).items)
        if (x.variant === variant) {
          seen = true;
          if (!x.pick?.length) scheduled = false;
        }
    }
  if (seen && scheduled) return 'scheduled';
  /* 보조 메뉴 칸은 고정하지 않는다(VARIANT_KEYS 밖 — pickPinned 가 안 본다) */
  if (ACCESSORY_KEYS.includes(variant)) return 'assist';
  let assist = false;
  let plain = false;
  /* 기본기 — 무게를 올리는 칸(2~4주 linear)은 고정, 나머지는 돌린다 */
  let linear = false;
  for (const pw of perWeek ? [perWeek] : def.perWeek) {
    for (let day = 1; day <= def.weeks * pw; day++) {
      const week = Math.ceil(day / pw);
      for (const x of def.build(day, week, pw, def.lightWeeks.includes(week)).items) {
        if (x.variant !== variant) continue;
        if (x.assist) assist = true;
        else plain = true;
        if (x.mode === 'linear') linear = true;
      }
    }
  }
  if (audienceOf(def) === 'basics') return linear ? 'main' : 'rotating';
  if (plain) return ROTATING_VARIANTS.includes(variant) ? 'rotating' : 'main';
  return assist ? 'assist' : 'main';
}

/** 프로그램 개요의 운동 한 줄 — 칸 이름 · 처방 한 줄(무게는 사람마다라 % 그대로) */
export type OutlineItem = {
  variant: VariantKey;
  label: string;
  /** 세션마다 정해 둔 운동(Item.pick)의 첫 이름 — 미리보기용, 실제는 라이브러리 · 나이로 정한다(pickScheduled) */
  title: string | null;
  /** 양 한 줄 — doseText */
  dose: string;
  kind: VariantKind;
  /** 메디신볼 던지기 칸 — 공이 있으면 선택 운동(isOptionalProgramExercise) */
  optionalSlot: boolean;
  /** 앞 운동과 묶음 */
  group: boolean;
};

export type ProgramOutline = {
  perWeek: PerWeek;
  totalDays: number;
  weeks: number;
  /** 첫 주의 세션들(A · B · C) — '대표 구성'. 실제 운동은 장비 · 경력으로 정해진다 */
  sessions: { day: number; label: string; items: OutlineItem[] }[];
  /** 주차마다 그 주 세션들의 운동(assist = 보조 칸) — 주차 고르기는 미리보기다 */
  weekRows: { week: number; light: boolean; note: string | null; days: { day: number; label: string; items: (OutlineItem & { assist: boolean })[] }[] }[];
};

/**
 * 프로그램 상세(시안 01)의 개요 — 고른 주당 횟수로 같은 기준(dayPlan)에서 만든다. 화면이 같은 셈을 따로 하지 않게 순수 함수로 둔다.
 * 프로그램마다 단계 이름(준비 · 성장 …)을 지어내지 않는다 — 가벼운 주 · 주차 메모(weekNotes)만 정의 그대로.
 */
export function programOutline(def: ProgramDef, perWeek: PerWeek): ProgramOutline | null {
  if (!def.perWeek.includes(perWeek)) return null;
  const plan: ProgramPlan = {
    key: programKeyOf(def.id, perWeek),
    def,
    perWeek,
    totalWeeks: def.weeks,
    totalDays: def.weeks * perWeek,
  };
  const audience = audienceOf(def);
  const kinds = new Map<VariantKey, VariantKind>();
  const kindOf = (v: VariantKey) => {
    if (!kinds.has(v)) kinds.set(v, variantKindOf(def, v, perWeek));
    return kinds.get(v) as VariantKind;
  };
  const labelOfDay = (day: number, i: number) => dayPlan(plan, day).label ?? `${i + 1}번 세션`;
  const itemsOf = (day: number) =>
    dayPlan(plan, day).items.map((x) => ({
      variant: x.variant,
      label: variantLabel(x.variant, audience),
      title: x.pick?.[0] ?? null,
      dose: doseText(x),
      kind: kindOf(x.variant),
      optionalSlot: x.variant === 'medball' || x.variant === 'rotationalThrow',
      group: x.group,
      assist: !!x.assist,
    }));
  const sessions = Array.from({ length: perWeek }, (_, i) => ({ day: i + 1, label: labelOfDay(i + 1, i), items: itemsOf(i + 1) }));
  const weekRows = Array.from({ length: def.weeks }, (_, w) => {
    const week = w + 1;
    return {
      week,
      light: isLightWeek(plan, week),
      note: def.weekNotes?.[week] ?? null,
      days: Array.from({ length: perWeek }, (_, i) => {
        const day = w * perWeek + i + 1;
        return {
          day,
          label: labelOfDay(day, i),
          items: itemsOf(day),
        };
      }),
    };
  });
  return { perWeek, totalDays: plan.totalDays, weeks: def.weeks, sessions, weekRows };
}

/*
 * 이름표 — '5번 세션'(2026-12-05 김민: "1주차-1번세션-자세 이거 다 그냥 1번세션 이런식으로"). 프로그램은 달력이 아니라 차례로 나아간다(마친
 * 세션만큼 넘어가고, 막는 날은 통증 · 경기 앞뒤 · 어제 했을 때뿐 — decideToday). 그래서 회복이 빠르면 당겨 하고(그래도 하기), 느리면 쉰 만큼 그
 * 세션에서 이어 한다(무게는 쉰 기간만큼 낮춤 — next-weight.ts ④). 주차 · 날 이름(A 날 · 스쿼트 날 · 8회 파도)은 세부 화면(programOutline)에만.
 */
export function dayLabel(_plan: ProgramPlan, day: number): string {
  return `${day}번 세션`;
}

/**
 * 프로그램 카드 머리에 쓰는 세션 이름 — dayLabel 의 '2주차 · 1번째 세션 · A 날'을 '2주차 · 1번째 세션(A)'로(2026-10-20 김민: "'오늘 해요-2번 세션-B날'이
 * 부자연스럽다"). 다른 글(건너뛰기 확인 · 중재 까닭)은 dayLabel 그대로다.
 */
export function sessionTitle(label: string): string {
  return label.replace(/ · ([A-Z]) 날$/, '($1)');
}

/** 세트만 바꾼 처방 — 본 세트 횟수 · 여유를 남은 세트로 다시 정한다(가볍게 · 운동 중 교체) */
export function withSets(rx: ItemRx, sets: readonly SetRx[]): ItemRx {
  const top = sets[topSetIndex(sets)];
  return {
    ...rx,
    sets,
    reps: top.reps,
    reserve: rx.mode === 'reserve' || rx.mode === 'linear' ? (top.reserve ?? null) : null,
  };
}

/** 세트를 하나 줄인 처방 — 그날 '가볍게'(D19) */
export function lighterRx(rx: ItemRx): ItemRx {
  return withSets(rx, rx.sets.slice(0, Math.max(1, rx.sets.length - 1)));
}

/**
 * 운동 화면이 마지막 세트 뒤에 '몇 개 더?'를 묻는가 — 무게 칸 · '몇 개 남기고' 방식 · 가벼운 주가 아닐 때만.
 * % 방식은 기준 무게가 정해져 있고(사이클마다 올림), 직선 증량(기본기)은 다 채웠는지만 본다. mode 가 없는 옛 판은 '몇 개 남기고'다.
 */
export function asksReserve(
  slot: { slot: SlotKind; light: boolean; mode?: WeightMode } | null | undefined,
  plannedSets: number | null
): boolean {
  return (
    slot != null &&
    (slot.mode ?? 'reserve') === 'reserve' &&
    WEIGHTED_SLOTS.includes(slot.slot) &&
    !slot.light &&
    plannedSets != null
  );
}

/** 시작할 때 저장하는 키 — 목록에 없는 프로그램(옛 프로그램 포함) · 그 프로그램에 없는 주당 횟수면 null */
export function startProgramKey(programId: string, perWeek: number): string | null {
  const def = programDef(programId);
  const pw = perWeek === 2 ? 2 : perWeek === 3 ? 3 : null;
  if (!def || pw == null || !def.perWeek.includes(pw)) return null;
  return programKeyOf(def.id, pw);
}

const pctText = (pct: number) => `${Math.round(pct * 200) / 2}%`;
const kgText = (kg: number) => `${Number.isInteger(kg) ? kg : kg.toFixed(1)}kg`;

/**
 * 처방 한 줄(§13-3) — '4세트 × 5회 · 2개 남기고', 가벼운 주는 '가볍게 · 4개 남기고', 파워는 '최대 속도 · 충분히 쉬고'.
 * % 방식은 같은 세트끼리 묶어 '5회 65% → 5회 75% → 5회+ 85%', 무게(kgs)를 알면 % 대신 kg.
 */
const TEMPO_TEXT: Record<Tempo, string> = {
  ecc: '5초 동안 내리기',
  iso: '맨 밑에서 3초 멈추기',
  fast: '최대한 빠르게 올리기',
};

export function prescriptionLine(
  rx: ItemRx,
  opts: { perSide?: boolean; kgs?: readonly (number | null)[] } = {}
): string {
  const line = baseLine(rx, opts);
  return rx.tempo ? `${line} · ${TEMPO_TEXT[rx.tempo]}` : line;
}

function baseLine(rx: ItemRx, opts: { perSide?: boolean; kgs?: readonly (number | null)[] }): string {
  const side = opts.perSide ? ' (좌우 각각)' : '';
  const n = rx.sets.length;
  if (rx.mode === 'none') {
    /* 기본기 점검 세트('+') — 앞 세트는 그대로, 마지막은 자세가 무너지기 전까지 */
    if (rx.sets[n - 1].plus) {
      return n > 1
        ? `${n - 1}세트 × ${rx.sets[0].reps}회 · 마지막 세트는 자세가 무너지기 전까지${side}`
        : `1세트 · 자세가 무너지기 전까지${side}`;
    }
    const base = `${n}세트 × ${rx.sets[0].reps}회${side}`;
    if (rx.slot === 'power') return `${base} · 최대 속도 · 충분히 쉬고`;
    /* 무게 없이도 여유는 알려 준다(기본기, SetRx.reserve) */
    return rx.sets[0].reserve != null ? `${base} · ${rx.sets[0].reserve}개 남기고` : base;
  }
  if (rx.top) {
    const head = `준비 세트로 올려 ${rx.reps}회 1세트${side} · ${rx.reserve ?? 1}개 남기고`;
    if (n < 2) return head;
    const back = rx.sets[1];
    const kg = opts.kgs?.[1];
    return `${head} → ${kg != null ? kgText(kg) : `${Math.round((1 - (back.pct ?? 1)) * 100)}% 줄여`} ${back.reps}회 ${n - 1}세트`;
  }
  if (rx.mode === 'reserve') {
    /* 기록 세트 — 마지막 세트만 할 수 있는 만큼(파운데이션 마지막 주) */
    if (n > 1 && rx.sets[n - 1].plus)
      return `${n - 1}세트 × ${rx.reps}회${side} → 마지막 세트는 ${rx.reserve ?? PLUS_RESERVE}개 남기고 할 수 있는 만큼`;
    const base = `${n}세트 × ${rx.reps}회${side}`;
    if (rx.reserve == null) return base;
    return rx.light
      ? `${base} · 가볍게 · ${rx.reserve}개 남기고`
      : `${base} · ${rx.reserve}개 남기고`;
  }
  if (rx.mode === 'linear')
    return `${n}세트 × ${rx.reps}회${side} · ${rx.reserve != null ? `${rx.reserve}개 남기고 · ` : ''}다 채우면 다음에 올려요`;
  const kgs = opts.kgs;
  const same = (i: number, j: number) =>
    rx.sets[i].reps === rx.sets[j].reps &&
    rx.sets[i].pct === rx.sets[j].pct &&
    !rx.sets[i].plus &&
    !rx.sets[j].plus &&
    (kgs?.[i] ?? null) === (kgs?.[j] ?? null);
  const parts: string[] = [];
  for (let i = 0; i < n; ) {
    let j = i;
    while (j + 1 < n && same(j + 1, i)) j++;
    const s = rx.sets[i];
    const kg = kgs?.[i];
    const amount = kg != null ? kgText(kg) : pctText(s.pct ?? 0);
    const count = j > i ? `${j - i + 1}세트 × ${s.reps}회` : `${s.reps}회${s.plus ? '+' : ''}`;
    parts.push(`${count} ${amount}`);
    i = j + 1;
  }
  /* 성장기(youthRx)면 reserve 가 + 세트의 남김이다 */
  const plus = rx.sets.some((s) => s.plus) ? ` · +는 ${rx.reserve ?? PLUS_RESERVE}개 남기고` : '';
  return `${parts.join(' → ')}${side}${plus}`;
}

/**
 * 미리보기의 양 한 줄(상세 · 시작 준비) — '5회 × 8세트'. 횟수가 세트마다 다르면 '1~5회 × 6세트'.
 * 무게 · % · 남기기 같은 꼬리말은 빼고 늘 한 줄(2026-12-06 김민 "몇 줄로 하지 마").
 */
export function doseText(rx: Pick<ItemRx, 'sets'>): string {
  const reps = rx.sets.map((s) => s.reps);
  const lo = Math.min(...reps);
  const hi = Math.max(...reps);
  return `${lo === hi ? lo : `${lo}~${hi}`}회 × ${reps.length}세트`;
}

/** 모든 칸이 세션마다 정해 둔 운동이라 고를 것이 없는 프로그램(스트렝스 파운데이션) — 시작 준비가 한 화면이다 */
export function isScheduledOnly(def: ProgramDef, perWeek: PerWeek): boolean {
  return usedVariants(def, perWeek).every((v) => variantKindOf(def, v, perWeek) === 'scheduled');
}

/* ─────────────────────────── 고르기 화면 ─────────────────────────── */

/** 고르기 화면(program-start.tsx)에 넘기는 것 — 글과 숫자만 */
export type ProgramChoice = Pick<
  ProgramDef,
  'id' | 'goal' | 'name' | 'origin' | 'summary' | 'detail' | 'perWeek'
> & {
  why: string | null;
  fit: string | null;
  how: string | null;
  /** 주마다 본 운동 한 줄 — '1주 · 스쿼트 5회 65% → 5회 75% → 5회+ 85%' */
  weeks: string[];
  /** 기준 무게(% 방식)를 쓰는가 — 요약의 무게 안내가 다르다 */
  usesPct: boolean;
  audience: ProgramAudience;
  /** 꼭 있어야 하는 장비 — 기본기는 없음(맨몸) */
  required: string[];
};

export function programChoiceList(): ProgramChoice[] {
  return PROGRAMS.map((def) => {
    const perWeek = def.perWeek.includes(3) ? 3 : 2;
    const plan = parseProgram(programKeyOf(def.id, perWeek)) as ProgramPlan;
    const weeks = Array.from({ length: def.weeks }, (_, i) => {
      const week = i + 1;
      const items = dayPlan(plan, i * perWeek + 1).items;
      /* 무게 없는 프로그램(기본기)은 큰 하체 칸으로 보인다 */
      const main =
        items.find((x) => x.mode !== 'none') ?? items.find((x) => x.slot === 'bigLower');
      const light = isLightWeek(plan, week) ? ' (가볍게)' : '';
      return main
        ? `${week}주${light} · ${VARIANT_LABELS[main.variant]} ${prescriptionLine(main)}`
        : `${week}주${light}`;
    });
    return {
      id: def.id,
      goal: def.goal,
      name: def.name,
      origin: def.origin,
      summary: def.summary,
      why: def.why ?? null,
      fit: def.fit ?? null,
      how: def.how ?? null,
      detail: def.detail,
      perWeek: def.perWeek,
      weeks,
      usesPct: Array.from({ length: plan.totalDays }, (_, d) => dayPlan(plan, d + 1)).some(
        (p) => p.items.some((x) => x.mode === 'pct')
      ),
      audience: audienceOf(def),
      required: [...requiredOf(def)],
    };
  });
}

/* ─────────────────────────── 시작 자격(§1) ─────────────────────────── */

/**
 * 근력 · 파워 프로그램의 아래 끝 — 2026-10-14 사용자: "중학생들도 다 웨이트 할 수 있어"(예전 18). 만 16세 미만은 성장기 규칙을 같이 건다
 * (매일 일정과 같은 선 lib/report/plan.ts YOUTH_AGE_THRESHOLD): 강도 '매우 높음' 운동은 안 고르고(variantCandidates youth), 본 세트 ·
 * + 세트 · 직선 증량도 YOUTH_RESERVE 개 남기고(youthRx).
 */
export const PROGRAM_MIN_AGE = 13;

/** 성장기 처방에서 남기는 개수 — 매일 일정의 CAUTIOUS_RESERVE(lib/workout/free-weight.ts)와 같다 */
export const YOUTH_RESERVE = 3;

/** 성장기인가 — 매일 일정과 같은 선(만 16세 미만). 나이를 모르면 아니다 */
export function isYouthAge(age: number | null | undefined): boolean {
  return age != null && age < YOUTH_AGE_THRESHOLD;
}

/** 성장기 처방 — 무게를 드는 칸은 YOUTH_RESERVE 개 남기고(% 방식의 + 세트 · 직선 증량 포함). 무게 없는 칸(none)은 그대로 */
export function youthRx(rx: ItemRx): ItemRx {
  if (rx.mode === 'none') return rx;
  return { ...rx, reserve: Math.max(rx.reserve ?? 0, YOUTH_RESERVE) };
}
/** 기본기 4주의 아래 끝(2026-10-09 사용자) */
export const BASICS_MIN_AGE = 13;

export type EligibilityInput = {
  /** 어느 프로그램의 자격인가 — 없으면 adult */
  audience?: ProgramAudience;
  /** 만 나이. 생년월일이 없으면 null */
  age: number | null;
};

export type EligibilityStep = 'birth';

export type Eligibility =
  | { ok: true }
  /** 시작 흐름에서 마저 받으면 되는 것 */
  | { ok: false; kind: 'ask'; step: EligibilityStep; message: string }
  /** 이 프로그램은 안 되는 사람 — 까닭 한 줄 + 할 일 하나 */
  | { ok: false; kind: 'blocked'; reason: string; action: string };

export type ProgramBlock = { reason: string; action: string };

/**
 * 프로필(나이)로 이미 아는 막힘 — 고르기 화면(training/page.tsx)과 시작 자격이 같은 글을 쓴다. 나이를 모르면 나이는 안 본다
 * (시작 흐름이 묻는다). 성인 프로그램: 만 13세 미만. 기본기: 만 13세 미만. 경력(trainingLevel · basicsDone)은 2026-12-06 부터 안 본다 —
 * 옛 호출이 넘겨도 그대로 둔다.
 */
export function profileBlock(input: {
  audience?: ProgramAudience;
  age: number | null;
  trainingLevel?: string | null;
  basicsDone?: boolean;
}): ProgramBlock | null {
  const basics = input.audience === 'basics';
  if (input.age != null) {
    if (basics && input.age < BASICS_MIN_AGE) {
      return {
        reason: `스트렝스 파운데이션은 만 ${BASICS_MIN_AGE}세부터 해요.`,
        action: '오늘 운동 만들기의 가벼운 운동으로 몸을 익혀요.',
      };
    }
    if (!basics && input.age < PROGRAM_MIN_AGE) {
      return {
        reason: `이 프로그램은 만 ${PROGRAM_MIN_AGE}세부터 해요.`,
        action:
          input.age >= BASICS_MIN_AGE
            ? '스트렝스 파운데이션으로 자세부터 익혀요.'
            : '오늘 운동 만들기의 가벼운 운동으로 자세부터 익혀요.',
      };
    }
  }
  /* 웨이트 경력은 막지 않는다 — 입문도 어느 프로그램이든 시작할 수 있다(2026-12-06 김민) */
  return null;
}

/**
 * 시작할 수 있는가. 묻는 차례는 시작 시트의 차례(§13-12)와 같다 — 생년월일 · 경력 · 장비.
 * 시즌은 2026-10-10 에 묻지 않기로 했다(사용자: "시즌 정하는 건 다 빼").
 * 고르기 카드는 프로필로 이미 아는 막힘만 보고(나이 · 경력 — profileBlock), 나머지는 시트에서 받는다.
 * 기본기는 덤벨 · 밴드(BASICS_REQUIRED_EQUIPMENT).
 */
export function checkEligibility(input: EligibilityInput): Eligibility {
  if (input.age == null) {
    return { ok: false, kind: 'ask', step: 'birth', message: '생년월일을 알려 주세요' };
  }
  const block = profileBlock(input);
  if (block) return { ok: false, kind: 'blocked', ...block };
  /* 경력 · 장비는 묻지도 막지도 않는다 — 바로 시작할 수 있게(2026-12-06 김민) */
  return { ok: true };
}

export function missingEquipment(
  owned: readonly string[],
  required: readonly string[] = REQUIRED_EQUIPMENT
): string[] {
  const has = new Set(owned);
  return required.filter((e) => !has.has(e));
}

/**
 * 저장된 장비로 막힘 — 시작 자격과 고르기 화면의 소개 쪽이 같은 글을 쓴다(2026-10-09 검토: 장비가 이미 저장된 사람은 시트에서
 * 장비 칸을 건너뛰어, 빠진 장비를 마지막 [시작]에서야 알았다 — 기본기를 맨몸으로 마친 성인 입문이 바로 그 길이다).
 */
export function equipmentBlock(
  owned: readonly string[],
  required: readonly string[] = REQUIRED_EQUIPMENT
): ProgramBlock | null {
  const missing = missingEquipment(owned, required);
  if (missing.length === 0) return null;
  return {
    reason: `${withJosa(missing.join(', '), '이/가')} 있어야 할 수 있어요.`,
    action: '장비 칸에서 더 고르거나, 장비가 생기면 다시 시작해요.',
  };
}

/**
 * 기본기를 '마쳤다'고 칠 만큼 했나 — 일차 절반(올림) 넘게 실제로 한 날(건너뛴 날 빼고). 프로그램의 '다 마침'(status done)은
 * 완료 + 건너뜀으로 끝까지 간 것이라(설계 §9), 열두 날을 다 건너뛰어도 done 이 된다. 성인 입문의 막힘을 푸는 데는 그것으로
 * 모자란다(2026-10-09 검토).
 */
export function basicsDoneEnough(plan: ProgramPlan, nextDay: number, skippedDays: number): boolean {
  const did = Math.min(plan.totalDays, nextDay - 1) - skippedDays;
  /* 12번 중 10번(2026-10-16 검토 ③ — 예전 절반 6번은 화면 글 '다 마치면'과 어긋났다) */
  return did >= plan.totalDays - 2;
}

/* ─────────────────────────── 운동 고정(§3 · U6) ─────────────────────────── */

export type PinnableExercise = {
  id: string;
  title: string;
  category: string;
  movementPattern: string | null;
  equipment: string[];
  intensity: string;
  difficulty: string | null;
  perSide: boolean;
};

/*
 * 몸통 칸은 라이브러리에 동작 계열이 없다(코어는 movementPattern 이 비어 있다). 그래서 이름으로 고른다.
 * 항회전 = 돌아가지 않게 버티기, 회전 던지기 = 메디신볼로 돌려 던지기(없으면 돌리는 코어로 대신).
 */
const ANTI_ROTATION_WORDS = ['팔로프', '안티 로테이션', '찹', '리프트'];
/* 밴드 · 케이블이 없는 사람의 대신 — 한쪽으로 들고 걷기(돌아가지 않게 버틴다) · 플랭크 계열 */
const ANTI_ROTATION_FALLBACK_WORDS = ['캐리', '사이드 플랭크', '버드독', '데드버그'];
const ROTATION_WORDS = ['로테이션', '트위스트', '회전'];

const BARBELL_FIRST = (ex: PinnableExercise) => (ex.equipment.includes('바벨') ? 0 : 1);
/** 머리 위로 미는 운동 — 투수 어깨라 밀기 칸에서 맨 뒤 */
const OVERHEAD_PRESS = /숄더 프레스|밀리터리|푸시 프레스|오버헤드/;

type VariantRule = {
  /** 후보인가 */
  match: (ex: PinnableExercise) => boolean;
  /** 앞에 올수록 먼저 고른다(작을수록 앞) */
  rank: (ex: PinnableExercise) => number[];
};

const isWeighted = (ex: PinnableExercise) =>
  ex.equipment.some((e) => ['바벨', '덤벨', '케틀벨', '원판', '케이블'].includes(e));
/*
 * 근력 보조(당기기 · 보조 밀기 · 햄스트링) — 무게를 올려 갈 수 있는 것만. 풀업 · 친업은 맨몸이라도 든다. 2026-10-16 김민: 밴드 · 튜빙 ·
 * 맨몸 회복형(하프닐링 밴드 풀다운 · 인클라인 푸시업 · 햄스트링 다이버 · 보수볼 RDL)이 근력 프로그램 보조로 나왔다 — 그건 암케어 · 회복 몫.
 */
/* 머신(랫 풀다운 · 45° 백 익스텐션 …)은 보조 칸에만 든다 — isWeighted 에 넣으면 레그 프레스 · 핵 스쿼트가 본운동 스쿼트 후보가 된다(2026-11-08) */
const loadableAccessory = (ex: PinnableExercise) =>
  (isWeighted(ex) || ex.equipment.includes('머신') || /풀업|친업/.test(ex.title)) &&
  intensityLevel(ex.intensity) >= 3 &&
  !/보수볼/.test(ex.title);

const VARIANT_RULES: Record<VariantKey, VariantRule> = {
  /* 큰 하체는 두 발로, 무게를 들고, 강도 '높음' 이상 — 바벨을 먼저 */
  squat: {
    match: (ex) =>
      inCategory(ex, '하체 스트렝스') &&
      ex.movementPattern === '스쿼트' &&
      !ex.perSide &&
      isWeighted(ex) &&
      intensityLevel(ex.intensity) >= 4,
    rank: (ex) => [BARBELL_FIRST(ex)],
  },
  hinge: {
    match: (ex) =>
      inCategory(ex, '하체 스트렝스') &&
      ex.movementPattern === '힌지' &&
      !ex.perSide &&
      isWeighted(ex) &&
      intensityLevel(ex.intensity) >= 4,
    /* 데드리프트 · RDL 이 큰 힌지다 — 힙 쓰러스트는 보조라 뒤로 */
    /* 원본(5×5 · 5/3/1)의 큰 힌지는 데드리프트 — RDL 은 그다음(2026-10-14) */
    /* 트랩바 데드리프트(2026-11-16 라이브러리에 더함)는 일반 데드리프트 뒤 — 트랩바는 '바벨'로 쳐서 바벨만 있는 집에서도 후보가 된다 */
    rank: (ex) => [/데드리프트/.test(ex.title) ? 0 : /RDL/.test(ex.title) ? 1 : 2, /트랩바/.test(ex.title) ? 1 : 0, BARBELL_FIRST(ex)],
  },
  /*
   * 밀기는 바벨 벤치 프레스를 먼저(2026-10-14 김민: "벤치를 덤벨 프레스로 바꿀 필요 없다 — 벤치도 중요하다". 예전엔 어깨 보호로 덤벨을 먼저 골랐다).
   * 퍼센트 · 직선 증량 프로그램은 2.5kg 씩 오르는 바벨이 맞다(덤벨은 한 걸음이 짝마다 2.5kg 라 너무 크다). 투수 맞춤은 그대로 — 머리 위로 미는 것은
   * 맨 뒤, 느리게 내리기 · 인클라인은 그 앞. 바벨 · 벤치가 없으면 덤벨 벤치 프레스 · 중량 푸시업으로.
   */
  push: {
    match: (ex) =>
      inCategory(ex, '상체 스트렝스') &&
      ex.movementPattern === '밀기' &&
      !ex.perSide &&
      isWeighted(ex) &&
      intensityLevel(ex.intensity) >= 4,
    rank: (ex) => [
      OVERHEAD_PRESS.test(ex.title) ? 1 : 0,
      ex.title.includes('에센트릭') ? 1 : 0,
      ex.title.includes('인클라인') ? 1 : 0,
      /* 클로즈그립 벤치 프레스(2026-11-16)는 삼두 보조 — 본운동 벤치 프레스를 밀어내지 않게 */
      ex.title.includes('클로즈그립') ? 1 : 0,
      BARBELL_FIRST(ex),
    ],
  },
  /*
   * 머리 위 밀기 — 보조 칸(2026-12-05 김민: 본운동으로는 안 됨). 덤벨 숄더 프레스 · 하프닐링 랜드마인 프레스처럼 어깨에 덜 무리 가는 것만 —
   * 바벨 밀리터리 프레스는 뺀다(랜드마인은 바벨을 써도 든다). 보조 칸은 차례를 섞어 rank 가 안 막는다.
   */
  ohp: {
    match: (ex) =>
      inCategory(ex, '상체 스트렝스') &&
      ex.movementPattern === '밀기' &&
      (OVERHEAD_PRESS.test(ex.title) || /랜드마인 프레스/.test(ex.title)) &&
      (!ex.equipment.includes('바벨') || /랜드마인/.test(ex.title)) &&
      loadableAccessory(ex),
    rank: () => [],
  },
  /*
   * 당기기(로우) — 스트롱리프트 본운동. 바벨 로우를 먼저(원본 그대로 — 2026-10-15 사용자: '허리 부담이라 바벨 로우는 맨 뒤' 규칙을 없앰).
   * 무거운 것이 적어 '중간'까지 받는다. 버티기(아이소) · 빠르게(스피드) · 풀오버 · 풀다운(세로 당기기 칸의 것)은 뒤로.
   */
  pull: {
    match: (ex) =>
      inCategory(ex, '상체 스트렝스') &&
      ex.movementPattern === '당기기' &&
      isWeighted(ex) &&
      intensityLevel(ex.intensity) >= 3,
    rank: (ex) => [
      /로우/.test(ex.title) && !/아이소|스피드/.test(ex.title) ? 0 : 1,
      BARBELL_FIRST(ex),
      ex.perSide ? 1 : 0,
      -intensityLevel(ex.intensity),
    ],
  },
  singleLeg: {
    match: (ex) =>
      inCategory(ex, '하체 스트렝스') &&
      ex.movementPattern === '런지' &&
      loadableAccessory(ex),
    /* 스플릿 스쿼트 · 리버스 런지가 무게를 올려 가기 좋은 한쪽 하체다. 불안정 지면(보수볼)은 빠진다(보조 칸은 차례를 섞어 rank 가 안 막는다) */
    rank: (ex) => [
      /보수볼/.test(ex.title) ? 1 : 0,
      /스플릿 스쿼트|리버스 런지/.test(ex.title) ? 0 : 1,
      ex.equipment.includes('덤벨') ? 0 : 1,
      -intensityLevel(ex.intensity),
    ],
  },
  /* 파워 점프는 맨몸 · 박스로 뛰는 것 — 두 발 점프를 먼저 */
  jump: {
    match: (ex) =>
      inCategory(ex, '파워') &&
      (ex.movementPattern === '스쿼트' || ex.movementPattern === '런지') &&
      ex.equipment.every((e) => e === '맨몸' || e === '박스' || e === '스텝박스'),
    rank: (ex) => [ex.perSide ? 1 : 0, ex.title.includes('점프') ? 0 : 1],
  },
  medball: {
    /* 앞 · 위로 던지기 — 돌려 던지기(회전)는 회전 던지기 칸 몫이라 뺀다(2026-10-16: 투수 파워에서 두 칸이 같은 회전 토스를 고르던 것) */
    match: (ex) =>
      inCategory(ex, '파워') &&
      ex.equipment.includes('메디신볼') &&
      /* 뛰며 던지는 것(바운드 + 슬램)도 뺀다 — 점프는 점프 칸 몫(투수 파워 밀기 날에 다리를 또 뛰던 것) */
      /* 힌지 = 엉덩이를 펴며 앞으로 던지기(헤비 메디신볼 힌지 토스, 2026-10-16 — 이 칸이 운동 둘만 번갈아 나와 큰 공 드릴을 옮겼다) */
      (ex.movementPattern === '밀기' || ex.movementPattern === '당기기' || ex.movementPattern === '힌지'),
    /* 던지기(밀기 · 당기기 · 힌지 계열)를 먼저, 뛰며 던지는 것은 맨 뒤 */
    rank: (ex) => [
      ex.movementPattern === '밀기' || ex.movementPattern === '당기기' || ex.movementPattern === '힌지'
        ? 0
        : ex.movementPattern === '회전'
          ? 1
          : 2,
    ],
  },
  antiRotation: {
    match: (ex) =>
      inCategory(ex, '코어') &&
      [...ANTI_ROTATION_WORDS, ...ANTI_ROTATION_FALLBACK_WORDS].some((w) =>
        ex.title.includes(w)
      ),
    rank: (ex) => [
      ANTI_ROTATION_WORDS.some((w) => ex.title.includes(w)) ? 0 : 1,
      ex.title.includes('팔로프') ? 0 : ex.title.includes('캐리') ? 1 : 2,
    ],
  },
  /* 회전 던지기 — 메디신볼을 먼저, 없으면 돌리는 코어 */
  /*
   * 회전 던지기 — 이름에 회전 동작이 든 메디신볼 던지기(스쿱 · 사이드 · 로테이셔널)를 먼저. 2026-10-14 라이브러리에는 그런 던지기가 없고
   * 오버헤드 · 푸시 슬램이 '회전'으로 적혀 이 칸에 들어왔다(위아래로 던지는 것이라 회전이 아니다) — 그래서 이름도 본다. 없으면 돌리는 코어
   * (케이블 · 랜드마인 로테이션을 앉아서 비트는 러시안 트위스트보다 먼저).
   * 2026-10-15 투구 드릴의 회전 던지기 6개를 파워로 복사했다(scripts/library-power-plyo-2026-10-15.mjs) — 이름이 '… 스로우 · 토스 · 숏풋'이라
   * 그 낱말도 본다(슬램은 여전히 빠진다).
   */
  /* 플라이오 푸시업 — 바닥(맨몸)을 먼저, 없으면 인클라인(박스). 밴드 보조(매우 높음)는 뺀다 */
  plyoPush: {
    match: (ex) =>
      inCategory(ex, '파워') &&
      ex.movementPattern === '밀기' &&
      /* 박수 · 드롭 푸시업도 같은 맨몸 상체 플라이오(2026-10-26 김민이 더함) */
      /플라이오 푸시업|박수 푸시업|드롭 푸시업/.test(ex.title) &&
      intensityLevel(ex.intensity) <= intensityLevel('높음'),
    rank: (ex) => [ex.title.includes('인클라인') ? 1 : 0],
  },
  rotationalThrow: {
    match: (ex) =>
      (inCategory(ex, '파워') &&
        ex.equipment.includes('메디신볼') &&
        ex.movementPattern === '회전' &&
        /로테이션|로테이셔널|회전|스쿱|사이드|쉿|스로우|토스|숏풋/.test(ex.title)) ||
      /* 메디신볼 없이 빠르게 도는 파워(랜드마인 회전 펀치 · 케이블 · 밴드 스피드 로테이션, 2026-10-26 김민이 더함) — 공 다음, 돌리는 코어 앞 */
      (inCategory(ex, '파워') && !ex.equipment.includes('메디신볼') && ex.movementPattern === '회전') ||
      (inCategory(ex, '코어') &&
        ROTATION_WORDS.some((w) => ex.title.includes(w)) &&
        !ANTI_ROTATION_WORDS.some((w) => ex.title.includes(w))),
    rank: (ex) => [
      ex.equipment.includes('메디신볼') ? 0 : inCategory(ex, '파워') ? 1 : 2,
      /트위스트/.test(ex.title) ? 1 : 0,
    ],
  },
  /*
   * 보조 메뉴 칸(ACCESSORY_KEYS) — 고르기 차례(rank)는 쓰지 않는다(accessoryPick 이 사람마다 섞는다). 버티기(아이소 · 홀드)는 처방이
   * '세트 × 회'라 빠진다. 팔 · 어깨 뒤쪽은 암케어 운동도 쓴다 — 무게 · 횟수로 하는 것만(에센트릭 오버로드 · 아이소메트릭 프레스는 암케어 몫).
   */
  /* 몸통 안정 — 앞 · 옆으로 버티는 것(플랭크 · 데드버그 · 버드독 · 캐리 · 베어). 돌거나 돌지 않게 버티는 것(몸통 버티기 칸)은 뺀다 */
  coreStab: {
    match: (ex) =>
      inCategory(ex, '코어') &&
      /플랭크|데드버그|버드독|캐리|베어|바디 소|겟업|레그 드롭|스터 더 팟/.test(ex.title) &&
      !ANTI_ROTATION_WORDS.some((w) => ex.title.includes(w)) &&
      !ROTATION_WORDS.some((w) => ex.title.includes(w)),
    rank: () => [],
  },
  hpull: {
    match: (ex) =>
      inCategory(ex, '상체 스트렝스') &&
      ex.movementPattern === '당기기' &&
      !VERTICAL_PULL.test(ex.title) &&
      !ex.title.includes('풀오버') &&
      loadableAccessory(ex),
    rank: () => [],
  },
  vpull: {
    match: (ex) =>
      inCategory(ex, '상체 스트렝스') && ex.movementPattern === '당기기' && VERTICAL_PULL.test(ex.title) && loadableAccessory(ex),
    rank: () => [],
  },
  /*
   * 보조 밀기 — 덤벨 · 케이블 · 푸시업 종류(바벨은 본운동 몫). 머리 위 프레스도 든다(2026-10-14 사용자: 투수도 머리 위 운동을 한다).
   * 랜드마인 프레스는 바벨을 쓰지만 한 팔 보조 운동이라 든다(2026-10-26 김민이 라이브러리에 더함).
   */
  /* 보조 밀기 — 머리 위로 미는 것은 따로(ohp 칸) */
  pushAcc: {
    match: (ex) =>
      inCategory(ex, '상체 스트렝스') &&
      ex.movementPattern === '밀기' &&
      (!ex.equipment.includes('바벨') || /랜드마인/.test(ex.title)) &&
      !OVERHEAD_PRESS.test(ex.title) &&
      !/랜드마인 프레스/.test(ex.title) &&
      loadableAccessory(ex),
    rank: () => [],
  },
  hamstring: {
    match: (ex) =>
      inCategory(ex, '하체 스트렝스') && ex.movementPattern === '힌지' && !ex.equipment.includes('바벨') && loadableAccessory(ex),
    rank: () => [],
  },
  scap: {
    match: (ex) => ARM_ACCESSORY_CATEGORIES.includes(ex.category) && SCAP_WORDS.test(ex.title),
    rank: () => [],
  },
  triceps: {
    match: (ex) =>
      ARM_ACCESSORY_CATEGORIES.includes(ex.category) &&
      /트라이셉스|푸시다운|킥백/.test(ex.title) &&
      !/리스트|힙|레그/.test(ex.title) &&
      /* 강도 '낮음'(덤벨 킥백 · 밴드 푸시다운)은 프로그램에 안 넣는다 — 2026-10-16 김민 */
      intensityLevel(ex.intensity) >= 3,
    rank: () => [],
  },
  biceps: {
    match: (ex) =>
      ARM_ACCESSORY_CATEGORIES.includes(ex.category) &&
      /컬/.test(ex.title) &&
      !/노르딕|레그|핑거|리스트|드롭 캐치|에센트릭/.test(ex.title),
    rank: () => [],
  },
  forearm: {
    match: (ex) =>
      ARM_ACCESSORY_CATEGORIES.includes(ex.category) &&
      /리스트 (익스텐션|플렉션)|전완|디비에이션|파머스|바텀업/.test(ex.title) &&
      !/에센트릭|아이소메트릭/.test(ex.title),
    rank: () => [],
  },
};

const VERTICAL_PULL = /풀업|친업|풀다운/;
const ARM_ACCESSORY_CATEGORIES = ['상체 스트렝스', '암케어'];
const SCAP_WORDS = /페이스 ?풀|풀 어파트|리버스 플라이|리어델트|[YTW] 레이즈|튜빙 W/;

/*
 * 기본기(성장기 · 입문)의 고르기 — 바벨 · 원판 · 케이블 없이, 강도 '매우 높음' · 난이도 상급은 빼고. 2026-10-09 라이브러리를
 * 읽어 보고 정했다: 맨몸만 있어도 일곱 칸이 다 찬다(템포 맨몸 스쿼트 · 푸시업 · 양발 글루트 브리지 · 레터럴 런지 · 데드버그 · 포고 홉,
 * 당기기만 맨몸이 없어 철봉 · 밴드 · TRX · 덤벨 중 하나가 있어야 한다).
 */
const BASICS_EQUIPMENT = new Set([
  '맨몸',
  '밴드',
  '덤벨',
  '케틀벨',
  '메디신볼',
  '박스',
  '스텝박스',
  '벤치',
  '철봉',
  'TRX',
]);
const basicFit = (ex: PinnableExercise) =>
  ex.equipment.every((e) => BASICS_EQUIPMENT.has(e)) &&
  intensityLevel(ex.intensity) <= 4 &&
  ex.difficulty !== '상급';
/** 이름에 든 말의 차례 — 앞에 있을수록 먼저, 없으면 맨 뒤 */
const wordRank = (title: string, words: readonly string[]) => {
  const at = words.findIndex((w) => title.includes(w));
  return at === -1 ? words.length : at;
};
/* 버티기(아이소) · 불안정 지면(보수볼) · 느리게 내리기 · 한쪽 커시는 처음 배우는 동작으로 두지 않는다 — 맨 뒤 */
const LATER = /아이소|보수볼|에센트릭|커시/;
const later = (ex: PinnableExercise) => (LATER.test(ex.title) ? 1 : 0);

const BASICS_RULES: Record<VariantKey, VariantRule> = {
  ...VARIANT_RULES,
  /* 맨몸 → 고블렛(설계 메모) — 덤벨이 있으면 고블렛 스쿼트, 없으면 템포 맨몸 스쿼트 */
  squat: {
    match: (ex) =>
      ex.category === '하체 스트렝스' &&
      ex.movementPattern === '스쿼트' &&
      !ex.perSide &&
      basicFit(ex),
    rank: (ex) => [
      later(ex),
      wordRank(ex.title, ['고블렛 스쿼트', '맨몸 스쿼트', '스쿼트']),
      intensityLevel(ex.intensity),
    ],
  },
  hinge: {
    match: (ex) =>
      ex.category === '하체 스트렝스' &&
      ex.movementPattern === '힌지' &&
      !ex.perSide &&
      basicFit(ex),
    rank: (ex) => [
      later(ex),
      wordRank(ex.title, ['RDL', '굿모닝', '스모 데드리프트', '글루트 브리지']),
      intensityLevel(ex.intensity),
    ],
  },
  /*
   * 2~4주는 무게를 올리는 칸이라 덤벨 프레스를 먼저(2026-12-05 — 예전 기본기는 푸시업 먼저). 1주 자세는 쉬운 동작만 돌린다(basicsPool).
   * 어려운 푸시업(파이크 · 다이아몬드 · 저항)과 머리 위로 미는 것은 뒤로(투수 어깨 — 머리 위는 보조 칸 ohp)
   */
  push: {
    match: (ex) =>
      ex.category === '상체 스트렝스' &&
      ex.movementPattern === '밀기' &&
      !ex.perSide &&
      basicFit(ex) &&
      !OVERHEAD_PRESS.test(ex.title),
    rank: (ex) => [
      later(ex),
      /파이크|다이아몬드|핸드 릴리스|스퀴즈|저항|헥스/.test(ex.title) ? 1 : 0,
      isWeighted(ex) ? 0 : 1,
      wordRank(ex.title, ['덤벨 벤치 프레스', '플로어 프레스', '벤치 프레스', '푸시업']),
    ],
  },
  pull: {
    match: (ex) =>
      ex.category === '상체 스트렝스' && ex.movementPattern === '당기기' && basicFit(ex),
    /* 무게를 올리는 칸(2~4주)이라 덤벨 로우를 먼저 */
    rank: (ex) => [
      later(ex),
      /풀오버|중량/.test(ex.title) ? 1 : 0,
      isWeighted(ex) ? 0 : 1,
      wordRank(ex.title, ['덤벨 로우', 'TRX 로우', '밴드 로우', '보조 친업', '보조 풀업', '풀업', '친업']),
      ex.perSide ? 1 : 0,
    ],
  },
  ohp: {
    match: (ex) => VARIANT_RULES.ohp.match(ex) && basicFit(ex),
    rank: VARIANT_RULES.ohp.rank,
  },
  singleLeg: {
    match: (ex) =>
      ex.category === '하체 스트렝스' && ex.movementPattern === '런지' && basicFit(ex),
    rank: (ex) => [
      later(ex),
      wordRank(ex.title, ['리버스 런지', '스플릿 스쿼트', '스텝업', '레터럴 런지', '박스 스쿼트']),
      intensityLevel(ex.intensity),
    ],
  },
  /* 던지기를 먼저, 메디신볼이 없으면 맨몸 점프(포고 홉이 가장 가볍다) */
  medball: {
    match: (ex) =>
      ex.category === '파워' &&
      basicFit(ex) &&
      (ex.equipment.includes('메디신볼') ||
        (ex.movementPattern === '스쿼트' && ex.equipment.every((e) => e === '맨몸'))),
    rank: (ex) => [
      ex.equipment.includes('메디신볼') ? 0 : 1,
      ex.movementPattern === '밀기' || ex.movementPattern === '당기기'
        ? 0
        : ex.movementPattern === '회전'
          ? 1
          : 2,
      wordRank(ex.title, ['포고', '버티컬 점프', '브로드 점프']),
    ],
  },
  /* 캐리는 뺀다 — 처방이 '세트 × 회'라 '파머스 캐리 8회'가 됐다(거리 · 시간이 맞다, 2026-10-16 검토 ⑥) */
  antiRotation: {
    match: (ex) => VARIANT_RULES.antiRotation.match(ex) && basicFit(ex) && !ex.title.includes('캐리'),
    rank: VARIANT_RULES.antiRotation.rank,
  },
};

function compareRank(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * 한 변형의 후보 — 가진 장비로 할 수 있고, 경력에 맞는 것을 고를 차례대로.
 * 시작 시트의 '바꾸기'와 '고정 운동 바꾸기'(§13-17)가 이 목록을 보여 준다.
 * 그날 몸 상태 규칙은 쓰지 않는다(§3 — 고정은 장비 · 경력만으로).
 */
export function variantCandidates<T extends PinnableExercise>(
  variant: VariantKey,
  library: readonly T[],
  owned: readonly string[],
  trainingLevel: string | null,
  /** 기본기는 다른 규칙(BASICS_RULES) — 바벨 없이, 가벼운 것부터 */
  audience: ProgramAudience = 'adult',
  /** 성장기(isYouthAge) — 강도 '매우 높음'은 빼고 고른다 */
  youth = false
): T[] {
  const ownedSet = new Set(owned);
  const rule = (audience === 'basics' ? BASICS_RULES : VARIANT_RULES)[variant];
  const usable = library.filter(
    (ex) =>
      rule.match(ex) &&
      canDo(ex, ownedSet) &&
      (!youth || intensityLevel(ex.intensity) < intensityLevel('매우 높음'))
  );
  /*
   * 메디신볼이 없어 메디신볼 칸 후보가 하나도 없으면 상체를 빠르게 밀고 당기는 파워로 — 같은 '상체를 빠르게 쓰는' 동작이라 그날 목적에
   * 맞는다(2026-10-16 김민, 아래 거르기). 기본기는 제 규칙(맨몸 점프)이 있다.
   */
  /*
   * 기본기 당기기 — 맨몸뿐이면 당기기 후보가 없어 4주 내내 당기기 0번(푸시업만)이었다(2026-10-16 검토 ①). 등 · 견갑을 맨몸으로 끄는
   * 암케어 운동으로 채운다.
   */
  if (usable.length === 0 && variant === 'pull' && audience === 'basics') {
    usable.push(
      ...library.filter(
        (ex) =>
          inCategory(ex, '암케어') && /쿼드러펫 [YT] 레이즈|프론 슈퍼맨/.test(ex.title) && canDo(ex, ownedSet)
      )
    );
  }
  /*
   * 메디신볼이 없으면 상체를 빠르게 밀고 당기는 파워(바벨 없이) — 플라이오 푸시업 · 밴드 스피드 벤치 프레스 · 스피드 밴드 로우. 예전엔 플라이오
   * 푸시업만이라 박스 없는 초급은 하나뿐이었다(2026-10-16 트레이닝 50명 — 12세션 내내 같은 운동). 바벨 로우(펜들레이)는 무게 운동이라 뺀다.
   */
  if (usable.length === 0 && variant === 'medball' && audience !== 'basics') {
    usable.push(
      ...library.filter(
        (ex) =>
          inCategory(ex, '파워') &&
          (ex.movementPattern === '밀기' || ex.movementPattern === '당기기') &&
          !ex.equipment.includes('메디신볼') &&
          !ex.equipment.includes('바벨') &&
          canDo(ex, ownedSet)
      )
    );
  }
  const leveled = filterByLevel(usable, trainingLevel).pool;
  /* filterByLevel 이 경력 순으로 세운 것을 지키며, 같은 경력 안에서 변형 규칙의 차례로 */
  const levelRank = new Map(leveled.map((ex, i) => [ex.id, i]));
  return [...leveled].sort(
    (a, b) =>
      compareRank(rule.rank(a), rule.rank(b)) ||
      (levelRank.get(a.id) ?? 0) - (levelRank.get(b.id) ?? 0)
  );
}

/**
 * 그날 대체 운동 — 같은 칸 후보에서 고정 운동 · 같은 날 다른 칸이 이미 고른 운동을 빼고 오늘 할 수 있는 첫 것(2026-10-16 검토 8:
 * 대체가 다른 칸의 운동과 겹쳐 한 날에 같은 운동이 두 번 나왔다). 없으면 null.
 */
export function pickSubstitute<T extends { id: string }>(
  candidates: readonly T[],
  skipIds: ReadonlySet<string>,
  safeIds: ReadonlySet<string>
): T | null {
  return candidates.find((c) => !skipIds.has(c.id) && safeIds.has(c.id)) ?? null;
}

export type Pinned = Partial<Record<VariantKey, string>>;

/*
 * 오늘만 바꾼 운동(2026-10-21 김민: "목록에서 바로 바꾸게 · 직접 고르게") — 칸 → 운동 id 를 고정 운동과 같은 Json(UserTrainingProgram.pinned)의
 * 이 열쇠에 날짜와 함께 둔다. 칸 열쇠(VARIANT_KEYS)와 겹치지 않아 readPinned 는 못 본다. 날짜가 지나면 읽지 않는다.
 */
const DAY_SWAPS_KEY = '_today';

/** 바꿀 수 있는 칸 — 고정하는 칸(VARIANT_KEYS)과 보조 메뉴 칸(ACCESSORY_KEYS). 파운데이션은 몸통 칸(coreStab)도 세션마다 정해 둔 운동이다 */
export const SWAP_KEYS: readonly VariantKey[] = [...VARIANT_KEYS, ...ACCESSORY_KEYS];

/** 그날(dateKey) 바꾼 운동 */
export function readDaySwaps(value: unknown, dateKey: string): Pinned {
  const box = value && typeof value === 'object' ? (value as Record<string, unknown>)[DAY_SWAPS_KEY] : null;
  if (!box || typeof box !== 'object') return {};
  const { date, swaps } = box as { date?: unknown; swaps?: unknown };
  if (date !== dateKey || !swaps || typeof swaps !== 'object') return {};
  const out: Pinned = {};
  for (const v of SWAP_KEYS) {
    const id = (swaps as Record<string, unknown>)[v];
    if (typeof id === 'string' && id) out[v] = id;
  }
  return out;
}

/*
 * 앞으로 계속 바꾼 운동(2026-12-05 김민: "고정운동 원하면 바꿀수도 있게") — 원래 나올 운동 id → 대신 할 운동 id. 칸이 아니라 운동으로 묶어서
 * 세션마다 운동이 정해진 프로그램(파운데이션)에서도 그 운동이 나오는 세션마다 바뀐다. 같은 Json 의 이 열쇠에 둔다.
 */
const KEEP_SWAPS_KEY = '_keep';

export type KeepSwaps = Record<string, string>;

export function readKeepSwaps(value: unknown): KeepSwaps {
  const box = value && typeof value === 'object' ? (value as Record<string, unknown>)[KEEP_SWAPS_KEY] : null;
  if (!box || typeof box !== 'object') return {};
  const out: KeepSwaps = {};
  for (const [from, to] of Object.entries(box as Record<string, unknown>)) if (typeof to === 'string' && to && to !== from) out[from] = to;
  return out;
}

/**
 * pinned Json 에 쓸 값 — 고정 운동(pinned)과 그날 바꾼 운동을 한 상자로. 고정 운동을 고칠 때도 이것으로 써야 오늘 바꾼 것이 안 날아간다.
 * daySwaps 를 안 주면 원래 값의 것을 그대로 둔다.
 */
export function pinnedJson(
  value: unknown,
  pinned: Pinned,
  day?: { dateKey: string; swaps: Pinned },
  keep?: KeepSwaps
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...pinned };
  const kept = keep ?? readKeepSwaps(value);
  if (Object.keys(kept).length > 0) out[KEEP_SWAPS_KEY] = kept;
  const box = day
    ? Object.keys(day.swaps).length > 0
      ? { date: day.dateKey, swaps: day.swaps }
      : null
    : value && typeof value === 'object'
      ? ((value as Record<string, unknown>)[DAY_SWAPS_KEY] ?? null)
      : null;
  if (box) out[DAY_SWAPS_KEY] = box;
  return out;
}

/**
 * 세션마다 돌리는 보조 칸(2026-10-14 김민: "4주 고정이면 안 돼 — 세션마다 다르게"). 본 운동(스쿼트 · 힌지 · 밀기)은 무게 흐름(TM · 직선 증량)
 * 때문에 그대로 두고, 나머지는 같은 칸의 후보를 그 칸이 나올 때마다 다음 것으로 바꾼다. 고정 운동(pinned)이 첫째. 기본기는 일곱 칸 모두 돌린다(BASICS_ROTATION).
 */
export const ROTATING_VARIANTS: readonly VariantKey[] = [
  /* 당기기(pull)는 뺀다 — 이제 스트롱리프트의 본운동(바벨 로우 5×5 직선 증량)뿐이라 돌리면 무게 흐름이 끊긴다. 보조 당기기는 hpull · vpull(accessoryPick) */
  'singleLeg',
  'jump',
  'medball',
  'antiRotation',
  'rotationalThrow',
];
/** 한 칸에서 돌리는 운동 수 — 후보 순서(변형 규칙)의 앞에서 이만큼 */
export const ROTATION_MAX = 6;
/**
 * 기본기에서 돌리는 칸 — 1주 자세는 여섯 칸 모두, 2~4주는 무게를 올리지 않는 칸(한 다리 · 몸통)만 세션마다 돌린다(load.ts pinnedOf).
 * 무게를 올리는 칸(linear)은 고정 운동 그대로 — 바꾸면 직선 증량 흐름이 끊긴다. 셋만 돌려 사흘에 한 번 같은 동작이 돌아온다.
 */
export const BASICS_ROTATION = 3;

/**
 * 기본기의 돌리는 후보 — 1주(자세)는 쉬운 동작(난이도 초급 · 강도 중간 이하 — 인클라인 푸시업 · 글루트 브리지 · 맨몸 스쿼트)을 쉬운 것부터,
 * 맞는 것이 없으면 후보 그대로. 2주부터는 강도 중간까지(높음 — 불가리안 스플릿 스쿼트 같은 것은 입문에 아직 이르다), 없으면 그대로.
 */
export function basicsPool<T extends PinnableExercise>(pool: readonly T[], week: number): T[] {
  if (week <= 1) {
    const easy = pool.filter(
      (ex) => ex.difficulty === '초급' && intensityLevel(ex.intensity) <= intensityLevel('중간')
    );
    const list = easy.length > 0 ? easy : [...pool];
    return list
      .map((ex, i) => ({ ex, i }))
      .sort((a, b) => intensityLevel(a.ex.intensity) - intensityLevel(b.ex.intensity) || a.i - b.i)
      .map((x) => x.ex);
  }
  const mid = pool.filter((ex) => intensityLevel(ex.intensity) <= intensityLevel('중간'));
  return mid.length > 0 ? mid : [...pool];
}

/**
 * 정해 둔 운동(Item.pick)에서 그날 할 것 — 이름 차례대로 라이브러리에 있는 첫 운동(성장기는 '매우 높음'을 건너뛴다). 장비는 보지 않는다 —
 * 시작할 때 필수 장비로 막았고, 스케줄대로 간다(2026-12-05 김민). 없으면 null(변형 규칙으로).
 */
export function pickScheduled<T extends { title: string; intensity: string }>(
  pick: readonly string[] | null | undefined,
  library: readonly T[],
  youth = false
): T | null {
  if (!pick?.length) return null;
  for (const title of pick) {
    const ex = library.find((e) => e.title === title);
    if (ex && (!youth || intensityLevel(ex.intensity) < intensityLevel('매우 높음'))) return ex;
  }
  return null;
}

/** 이 세션 앞에서 그 칸이 나온 세션 수 — 돌리는 차례 */
export function variantTurn(plan: ProgramPlan, day: number, variant: VariantKey): number {
  let n = 0;
  for (let d = 1; d < day; d++) if (dayPlan(plan, d).items.some((x) => x.variant === variant)) n++;
  return n;
}

/** 그 차례의 운동 — 고정 운동을 첫째로, 같은 칸 후보를 차례로(앞에서 ROTATION_MAX 개). 후보가 없으면 고정 운동 */
export function rotatedPick<T extends { id: string }>(
  anchor: T | null,
  candidates: readonly T[],
  turn: number,
  max = ROTATION_MAX
): T | null {
  const list = [...(anchor ? [anchor] : []), ...candidates.filter((c) => c.id !== anchor?.id)].slice(
    0,
    max
  );
  return list.length ? list[turn % list.length] : null;
}

/**
 * 그날 돌리지 않는 칸(본운동 · 플라이오 푸시업)에 나온 운동 — 돌리는 칸은 이것을 빼고 고른다(2026-10-16 트레이닝 50명: 메디신볼이 없으면
 * 메디신볼 칸 대체가 플라이오 푸시업이라 웨스트사이드 파워의 플라이오 푸시업 칸과 같은 날 두 번 나왔다). 보조 메뉴 칸은 따로 막는다(accessoryWithFallback).
 */
export function fixedIdsOnDay(
  plan: ProgramPlan,
  day: number,
  exerciseOf: (v: VariantKey) => { id: string } | null
): Set<string> {
  const out = new Set<string>();
  for (const x of dayPlan(plan, day).items) {
    if (x.assist || ROTATING_VARIANTS.includes(x.variant)) continue;
    const ex = exerciseOf(x.variant);
    if (ex) out.add(ex.id);
  }
  return out;
}

/** 돌리는 칸 후보에서 그날 고정 칸 운동을 뺀다 — 다 빠지면 그대로 둔다(칸을 비우지 않는다) */
export function withoutFixed<T extends { id: string }>(
  anchor: T | null,
  pool: readonly T[],
  fixed: ReadonlySet<string>
): { anchor: T | null; pool: T[] } {
  const rest = pool.filter((e) => !fixed.has(e.id));
  if (rest.length === 0) return { anchor, pool: [...pool] };
  return { anchor: anchor && fixed.has(anchor.id) ? null : anchor, pool: rest };
}

/**
 * 점프 단계(2026-10-16) — 1~2주는 착지 충격이 작은 점프만(뎁스 · 드롭 · 바운드 · 강도 '매우 높음' 빼고), 3주부터 다. 돌리는 점프 칸(load.ts pinnedOf)이 본다.
 */
const ADVANCED_JUMP = /뎁스|드롭|바운드/;
export function jumpFitsWeek(ex: { title: string; intensity: string }, week: number): boolean {
  return week >= 3 || (!ADVANCED_JUMP.test(ex.title) && intensityLevel(ex.intensity) < 5);
}

/** 시작할 때 9개를 고른다. 후보가 없는 변형은 비워 둔다 — 그 칸은 그날 대체 규칙으로 간다. */
export function pickPinned<T extends PinnableExercise>(
  library: readonly T[],
  owned: readonly string[],
  trainingLevel: string | null,
  keep: Pinned = {},
  audience: ProgramAudience = 'adult',
  youth = false
): Pinned {
  const out: Pinned = {};
  for (const v of VARIANT_KEYS) {
    const candidates = variantCandidates(v, library, owned, trainingLevel, audience, youth);
    const kept = keep[v];
    if (kept && candidates.some((c) => c.id === kept)) {
      out[v] = kept;
      continue;
    }
    if (candidates[0]) out[v] = candidates[0].id;
  }
  return out;
}

/** 문자열 → 32비트 수(FNV-1a) — 보조 칸을 사람마다 다른 차례로 섞을 때 */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * 보조 칸의 그날 운동 — 그 칸 후보 전체를 사람(seed)마다 섞은 차례에서 occurrence 번째(0부터). 한 바퀴를 다 돌기 전에는 같은 운동이
 * 다시 안 나온다. 버티기(아이소 · 홀드)는 '세트 × 회' 처방이라 빼고(몸통 칸은 둔다), 그날 본운동(exclude)과 같은 운동도 뺀다.
 * 같은 입력이면 늘 같은 답 — 운동 화면 · 다시 열기 · 미리보기가 어긋나지 않는다.
 */
export function accessoryPick<T extends PinnableExercise>(
  variant: VariantKey,
  candidates: readonly T[],
  seed: string,
  occurrence: number,
  exclude: ReadonlySet<string> = new Set()
): T | null {
  const holdsOk = variant === 'antiRotation';
  const pool = candidates
    .filter((c) => !exclude.has(c.id) && (holdsOk || !/아이소|홀드/.test(c.title)))
    .map((c) => ({ c, k: hash32(`${seed}|${c.id}`) }))
    .sort((a, b) => a.k - b.k || a.c.id.localeCompare(b.c.id))
    .map((x) => x.c);
  return pool.length > 0 ? pool[Math.max(0, occurrence) % pool.length] : null;
}

/**
 * 보조 칸의 그날 운동 — 그 칸에서 고르고(accessoryPick), 가진 장비로 할 것이 없으면 비슷한 칸(ACCESSORY_FALLBACK)에서 차례로. 대신 골랐으면
 * substituted 가 참(화면 '대체 · 장비'). 고른 운동은 used 에 넣는다 — 같은 날 두 칸에 같은 운동이 안 나오게.
 */
export function accessoryWithFallback<T extends PinnableExercise>(
  variant: VariantKey,
  candidatesOf: (v: VariantKey) => readonly T[],
  seed: string,
  occurrence: number,
  used: Set<string>
): { ex: T | null; substituted: boolean } {
  const tries = [{ variant, only: ACCESSORY_ONLY[variant] }, ...(ACCESSORY_FALLBACK[variant] ?? [])];
  for (const [i, { variant: v, only }] of tries.entries()) {
    const pool = candidatesOf(v).filter((c) => !only || only.test(c.title));
    const ex = accessoryPick(v, pool, seed, occurrence, used);
    if (ex) {
      used.add(ex.id);
      return { ex, substituted: i > 0 };
    }
  }
  return { ex: null, substituted: false };
}

/**
 * 보조를 같은 운동으로 이어 가는 주 수 — 2주 동안 같은 운동으로 무게를 올리고, 다음 2주에 그 칸 다음 운동으로 바꾼다(2026-10-16 김민 —
 * 세션마다 바꾸면 무게를 못 올린다).
 */
export const ACCESSORY_BLOCK_WEEKS = 2;

/**
 * 그날 그 칸의 차례(accessoryPick 의 occurrence). 2주 묶음마다 하나씩 나아가고, 같은 묶음 안에서도 본운동이 다른 날(5/3/1 의 스쿼트 날 ·
 * 데드 날 가로 당기기)은 다른 차례라 다른 운동이 나온다 — 같은 날 종류는 2주 동안 같은 운동.
 */
export function accessoryOccurrence(plan: ProgramPlan, day: number, variant: VariantKey): number {
  const mainsOf = (d: number) =>
    dayPlan(plan, d)
      .items.filter((x) => !x.assist)
      .map((x) => x.variant)
      .join();
  const kinds: string[] = [];
  for (let d = 1; d <= plan.totalDays; d++) {
    if (!dayPlan(plan, d).items.some((x) => x.assist && x.variant === variant)) continue;
    const k = mainsOf(d);
    if (!kinds.includes(k)) kinds.push(k);
  }
  const block = Math.floor((weekOfDay(plan, day) - 1) / ACCESSORY_BLOCK_WEEKS);
  return block * kinds.length + Math.max(0, kinds.indexOf(mainsOf(day)));
}

/** 저장된 pinned 를 읽는다(Json). 모르는 키 · 문자열이 아닌 값은 버린다. */
export function readPinned(value: unknown): Pinned {
  if (!value || typeof value !== 'object') return {};
  const out: Pinned = {};
  for (const v of VARIANT_KEYS) {
    const id = (value as Record<string, unknown>)[v];
    if (typeof id === 'string' && id) out[v] = id;
  }
  return out;
}

/* ─────────────────────────── 오늘 판정(§4~6 · §13) ─────────────────────────── */

/** 회복 데이로 바뀐 까닭(지금 규칙의 이름을 이 모양으로 옮겨 받는다) */
export type RecoveryReason = 'loadRisk' | 'soreSevere' | 'lowCondition';

export type TodaySignals = {
  /** 다음에 할 일차(1~totalDays, 넘으면 다 끝남) */
  nextDay: number;
  /** 오늘 · 마지막 프로그램 세션 날짜 'YYYY-MM-DD' */
  today: string;
  lastProgramDate: string | null;
  /** 오늘 체크인이 있는가 — 없으면 일정을 만들지 않는다(지금 규칙) */
  checkedIn: boolean;
  /** 오늘 다른 방식(자동 맞춤 · 직접 고르기)으로 이미 운동을 시작했는가 */
  otherWorkoutStarted: boolean;
  /** 오늘 통증으로 운동이 멈췄는가(halted) */
  halted: boolean;
  /** 던지는 일정 — 아래 programSignalsOf 가 등판 답 · 투구 기록으로 만든다 */
  gameToday: boolean;
  gameTomorrow: boolean;
  /**
   * 어제 던진 것에 운동 피로까지 쌓였다 — 이름은 예전 그대로지만 2026-11-16 부터 어제 중간 부하 이상 + 최근 운동 힘듦 급증일 때만 참이다
   * (lib/engine/arm-load.ts restsAfterOuting). 어제 세게 던졌어도 힘듦 급증이 없으면 등판 다음 날의 운동 날이라 거짓이다.
   */
  gameYesterday: boolean;
  bullpenToday: boolean;
  /**
   * 오늘 · 어제 세게 던진 날이 있다 — 매일 일정과 같은 판정(lib/report/theme.ts hardOuting = 오늘 상태 한 장의 load.hardOuting,
   * 문턱은 lib/report/facts.ts isHardOuting: Σ 투구수 × 체감 강도 ≥ 2,700, 경기는 100%, 2판 D2). 프로그램이 따로 세지 않는다.
   * 앱은 오늘 세게 던진 날을 hardToday 로 먼저 쉬고(2판 P6-2), 2026-11-16 부터 어제 세게 던진 날은 힘듦 급증이 없으면 쉬지 않는다(등판 다음 날의
   * 운동 날) — 그래서 이 주의는 등판 다음 날에 붙는다. 실제로 가볍게 바꾼 까닭(등판 3일 안 · 어제 하체)이 있으면 그것이 먼저다(pickCaution).
   */
  hardThrowRecent: boolean;
  /** 경기 때문에 쉬는 날을 '그래도 오늘 할래요'로 넘겼는가(D24) */
  override: boolean;
  /** 안전 신호 */
  recovery: RecoveryReason | null;
  loadCaution: boolean;
  soreMany: boolean;
  sleepShort: boolean;
  /** 부하 지수 모름 · 메모 통증 확인 전 · 상하체 함께 통증(D22) */
  uncertain: boolean;
  /** 특정 부위 통증 · 뻐근 · 재활 관절 · 팔 피로 '심함'으로 그날 대체할 칸 */
  painSlots: readonly SlotKind[];
  /**
   * 대체할 칸의 까닭(painSlotsOf 가 만든다) — 없는 칸은 '통증 부위'. 팔 피로 '심함'(안전 거르기 5-2)만으로 고정 운동이 빠진 칸은 '팔 피로'다
   * (2판 P4 검토 — 통증을 안 적은 날 '대체 · 통증 부위'가 보였다). 선택 칸이라 옛 입력 · 시험의 신호는 그대로 '통증 부위'.
   */
  slotReasons?: Partial<Record<SlotKind, string>>;
  /*
   * ── 중재 신호(트레이닝 추천 2판 P6-2, 2026-10-13) ── 모두 선택 칸이다. 안 주면 판정이 예전과 글자 하나 같다(옛 입력 · 시험 그대로).
   * 앱(lib/program/load.ts) · 자체 시험 · 기준선 도구는 lib/engine/arbiter.ts 의 programArbiterSignals 하나로 만든다. 이 파일이 중재를
   * 부르면 중재가 이 파일을 부르므로 순환이라, 신호는 부르는 쪽이 만들어 넘긴다(비판 1 빈틈 3).
   */
  /**
   * 오늘 팔을 다 썼다(중재 armBudget.spent — 오늘 등판 · 오늘 경기 기록 · 오늘 세게 던진 날). 오늘 일차의 팔로 던지는 변형(armThrows)을
   * 그날 뺀다(go 의 deferVariants) — 칸이 아니라 변형으로 빼서 같은 파워 칸의 점프는 남는다. '그래도 오늘 할래요'로도 안 풀린다(중재의
   * 등판 보호 층 — 쉬는 날을 넘겨도 팔은 아낀다).
   */
  armSpent?: boolean;
  /** 팔로 던지는 변형 — 고정 운동으로 가른 것(programArbiterSignals). 없으면 ARM_THROW_VARIANTS 로 짐작한다 */
  armThrows?: readonly VariantKey[];
  /**
   * 어제 하체 날이었다(프로그램 날이 아닌 매일 일정의 하체 — 중재 lowerBudget.programLighter). 오늘 일차에 큰 하체가 있으면 빼지 않고
   * 가볍게 한다(D6 '그날의 프로그램 운동 그대로'를 지킨다, 무거운 하체가 48시간 안에 두 번 없게). '그래도 오늘 할래요'면 그대로(중재와 같은 규칙).
   */
  heavyLowerYesterday?: boolean;
  /**
   * 오늘 세게 던진 날(오늘 상태 한 장 load.hardOuting 이 오늘 — facts.ts isHardOuting). 쉬는 날(rest 'hardToday')이다. 같은 날 매일 일정은
   * 회복(날 종류 R1)이고 중재도 프로그램을 쉬게 해서(비판 1 빈틈 28), 프로그램 카드만 '하는 날'이라 말하지 않게 맞춘다. 넘길 수 있다.
   */
  hardToday?: boolean;
  /** 오늘 체크인에서 운동 종류 '회복'을 골랐다 — 쉬는 날(rest 'chooseRecovery'). 넘길 수 있다(중재의 사용자 선택 층과 같은 날) */
  choseRecovery?: boolean;
  /**
   * 다음 등판 창의 끝이 3일 안이다(중재 outingNearOf.soon — 매일 일정 안전 거르기 2-2 와 같은 창, 짐작한 출처 포함, 2판 P6 검토). 그날 큰 하체를
   * 빼지 않고 가볍게 한다 — 매일 일정은 이날 무거운 하체를 빼는데 프로그램만 처방대로 내던 것을 맞춘다. '그래도 오늘 할래요'로 넘겨도 가볍게
   * (매일 일정의 등판 창 거르기가 '그래도 하기'로 안 풀리는 것과 같다).
   */
  outingSoon?: boolean;
  /**
   * 짐작한(달력 · 같은 요일) 다음 등판이 오늘이나 내일이다(중재 outingNearOf.softNear — 날 종류 R4' 와 같은 조건, 2판 P6 검토). 큰 하체 · 파워를
   * 가볍게 한다 — P4 결정 '짐작은 가볍게 하는 쪽에만'(쉬게 하지 않는다).
   */
  softOutingNear?: boolean;
};

/**
 * 팔로 던지는 프로그램 변형 — 메디신볼 · 회전 던지기. 둘 다 메디신볼을 던지는 상체 파워다(VARIANT_MOVEMENT_KEY 가 상체 파워로 적고, 고정
 * 운동은 exercise-class.ts isArmPlyo 가 참 — 메디신볼 장비). 점프(하체 파워)는 같은 파워 칸이지만 팔을 안 쓴다 — 그래서 칸(SlotKind)이
 * 아니라 변형 단위로 뺀다(칸 단위로 빼면 점프까지 지운다, 비판 1 빈틈 35). 기본기의 메디신볼 칸에 맨몸 점프를, 회전 던지기 칸에 돌리는
 * 코어를 고정했으면 던지지 않는다 — 고정 운동을 알면 programArbiterSignals 가 그 운동으로 가른다(armThrows).
 * lib/engine/arbiter.ts 가 같은 상수를 다시 내보낸다(한 곳 — 중재가 이 파일을 부르므로 여기 둔다).
 */
/** 팔 보조 — 오늘 팔을 다 쓴 날(던지는 변형을 뺀 날) 같이 빠진다 */
export const ARM_ACCESSORIES: readonly VariantKey[] = ['triceps', 'biceps', 'forearm'];

/**
 * 오늘 이 변형을 빼나 — 뺀 던지는 변형(deferVariants)은 늘, 팔 보조(삼두 · 이두 · 전완)는 오늘 팔을 다 쓴 날(오늘 등판 · 경기 · 세게 던짐 —
 * 중재 arm.spent)에만. 등판 다음 날은 던지는 변형만 뺀다(2026-11-16 결정) — 예전에는 던지기 칸이 있는 일차에서만 팔 보조까지 빠져, 같은
 * 등판 다음 날인데 일차마다 달랐다(2026-11-17 검토 [11]).
 */
export function armDeferredVariant(
  variant: VariantKey,
  deferred: readonly VariantKey[],
  armSpentToday: boolean
): boolean {
  return deferred.includes(variant) || (armSpentToday && deferred.length > 0 && ARM_ACCESSORIES.includes(variant));
}

export const ARM_THROW_VARIANTS: readonly VariantKey[] = ['medball', 'rotationalThrow', 'plyoPush'];

/** 팔을 아끼는 날 뺀 변형의 줄 표시 — 카드의 '오늘 뺌: 메디신볼 체스트 패스 · 팔 아끼는 날' */
export const ARM_DEFER_REASON = '팔 아끼는 날';

/** 그날 대체한 칸 · 운동의 까닭 — 화면 꼬리표 '대체 · …'에 그대로 붙는다 */
export const SUBSTITUTE_REASON = { pain: '통증 부위', armFatigue: '팔 피로', gear: '장비' } as const;

/**
 * 보조 칸에 가진 장비로 할 운동이 하나도 없을 때 대신 고르는 비슷한 칸 — 앞에서부터 본다(2026-10-15 사용자: "프로그램은 본운동 장비만 있으면
 * 되게, 보조는 장비가 없으면 비슷한 걸로"). 바벨 · 덤벨만 있으면 세로 당기기(철봉 · 케이블 · 밴드)와 삼두(케이블 · 벤치 · 밴드)가 빈다.
 * 화면에는 '대체 · 장비'와 '오늘은 세로 당기기 대신이에요'가 붙는다.
 */
/* 보조 칸에서 먼저 고르는 것 — 몸통 버티기는 팔로프 · 찹 · 리프트(밴드 · 케이블)를 먼저, 없으면 대신(ACCESSORY_FALLBACK) */
const ACCESSORY_ONLY: Partial<Record<VariantKey, RegExp>> = {
  antiRotation: new RegExp(ANTI_ROTATION_WORDS.join('|')),
};

export const ACCESSORY_FALLBACK: Partial<
  Record<VariantKey, readonly { variant: VariantKey; only?: RegExp }[]>
> = {
  /* 로우까지 다 쓰면 어깨 뒤쪽(덤벨 레이즈) — 등 위쪽을 같이 쓴다 */
  vpull: [{ variant: 'hpull' }, { variant: 'scap' }],
  hpull: [{ variant: 'vpull' }, { variant: 'scap' }],
  scap: [{ variant: 'hpull' }],
  /* 삼두는 삼두를 많이 쓰는 푸시업 종류부터, 없으면 보조 밀기 */
  triceps: [{ variant: 'pushAcc', only: /푸시업/ }, { variant: 'pushAcc' }],
  biceps: [{ variant: 'hpull' }, { variant: 'vpull' }],
  forearm: [{ variant: 'biceps' }],
  pushAcc: [{ variant: 'triceps' }],
  hamstring: [{ variant: 'singleLeg' }],
  /* 밴드 · 케이블이 없으면 캐리 · 사이드 플랭크 같은 몸통 버티기 대신(같은 날 몸통 안정과 겹치지 않는 것) */
  antiRotation: [{ variant: 'antiRotation' }],
  coreStab: [{ variant: 'antiRotation' }],
  singleLeg: [{ variant: 'hamstring' }],
};

/**
 * 그날 대체할 칸 — 고정 운동(pinnedOf)이 안전 거르기(partsOnly)를 못 지난 칸과 그 까닭. 앱(lib/program/load.ts)과 자체 시험이 이 함수
 * 하나를 부른다(2판 P4 검토 — 시험이 painSlots 를 빈 목록으로 두어 앱과 다른 모양을 쟀다).
 *
 * 까닭은 팔 피로 '심함'만으로 빠진 운동(lib/report/prescription.ts droppedOnlyForArmFatigue)이면 '팔 피로', 그 밖은 '통증 부위'. 한 칸에
 * 둘이 섞이면(스쿼트 · 힌지처럼 한 칸에 둘) '통증 부위'가 이긴다 — 더 조심할 까닭을 말한다.
 */
export function painSlotsOf(
  items: readonly { slot: SlotKind; variant: VariantKey }[],
  pinnedOf: (variant: VariantKey) => { id: string } | null,
  safeIds: ReadonlySet<string>,
  armFatigueOnlyIds: ReadonlySet<string>
): { painSlots: SlotKind[]; slotReasons: Partial<Record<SlotKind, string>> } {
  const painSlots: SlotKind[] = [];
  const slotReasons: Partial<Record<SlotKind, string>> = {};
  for (const x of items) {
    const ex = pinnedOf(x.variant);
    if (!ex || safeIds.has(ex.id)) continue;
    const reason = armFatigueOnlyIds.has(ex.id)
      ? SUBSTITUTE_REASON.armFatigue
      : SUBSTITUTE_REASON.pain;
    if (!painSlots.includes(x.slot)) painSlots.push(x.slot);
    if (slotReasons[x.slot] !== SUBSTITUTE_REASON.pain) slotReasons[x.slot] = reason;
  }
  return { painSlots, slotReasons };
}

/** 프로그램이 읽는 던지는 신호 — TodaySignals 의 넷 칸 그대로 */
export type ProgramSignals = Pick<
  TodaySignals,
  'gameToday' | 'gameTomorrow' | 'gameYesterday' | 'bullpenToday'
>;

export type ProgramSignalsInput = {
  /** 오늘 · 어제 등판 답 — 오늘 상태 한 장(lib/engine/day-state.ts)의 outing 칸 그대로(목록 밖 글자는 이미 null) */
  outing: Pick<DayState['outing'], 'answerToday' | 'answerYesterday'>;
  /** 오늘 투구 기록의 세션 종류 — 투구수는 보지 않는다(0구 '경기' 줄도 오늘은 경기로 읽는다) */
  typesToday: readonly string[];
  /**
   * 어제 팔 부담(lib/engine/arm-load.ts yesterdayArmLoadOf(facts) 그대로) — 세게 던진 날 · 중간 부하 + 힘듦 급증 · 기록 없는 등판, 아니면 null.
   * 2판 P4 커밋 F 전에는 어제 기록의 세션 종류(typesYesterday)를 받아 '경기'면 쉬었다.
   */
  yesterdayArmLoad: (Pick<YesterdayArmLoad, 'kind'> & { spike?: boolean }) | null;
};

/**
 * 프로그램의 던지는 신호 — 경기 날 · 전날, 어제 팔 부담이 큰 날은 쉬고(넘기기 가능), 불펜 날은 회전 던지기 칸을 뺀다(decideToday).
 *
 * 왜 여기 두는가. 2판 P3(2026-10-12) 전에는 lib/program/load.ts 의 throwSignals 가 체크인 두 줄을 따로 읽어 '오늘 등판' 같은
 * 글자를 직접 견줬고, 자체 시험 엇갈림 표가 그 식을 베껴 두었다(앱이 바뀌면 시험이 옛 식을 재는 셈). 이제 답은 오늘 상태 한
 * 장에서 받고, 답을 날로 읽는 것은 lib/checkin.ts 의 nextOutingDays · exactOutingDay · todayOutingRole 로만 한다 — 앱(load.ts)과 시험이 이
 * 함수 하나를 부른다.
 *
 *   gameToday     오늘 '오늘 등판' · 어제 '내일 등판' · 오늘 '경기' 기록
 *   gameTomorrow  오늘 '내일 등판'
 *   gameYesterday 어제 던진 것에 운동 피로까지 쌓였다(arm-load.ts restsAfterOuting — 어제 중간 부하 이상 + 최근 운동 힘듦 급증).
 *                 2026-11-16(김민 결정)부터 그 밖의 등판 다음 날(어제 세게 던진 날 · 기록 없는 등판)은 쉬지 않고 그날 일차를 한다 —
 *                 팔로 던지는 변형만 뺀다(중재 programArbiterSignals 의 armSpent)
 *   bullpenToday  오늘 '오늘 불펜' · 오늘 불펜 · 라이브 기록
 *   '2~3일 뒤' · '4일 이상 뒤' · '없음'은 날을 못 박지 못하니 앞의 둘 · 불펜은 false.
 *
 * 2판 P4 커밋 F(D3, 2026-10-12)에서 gameYesterday 를 달력에서 부하로 바꿨다. 예전에는 어제 '경기' 기록이면 0구 · 15구라도, 어제 '오늘
 * 등판' 답이면 가볍게 던진 기록이 있어도 '경기 다음 날'로 쉬었고, 어제 불펜 40구 90% 처럼 세게 던진 날은 주의 한 줄만 달고 했다. 이제
 * 매일 일정의 날 종류(R1 의 어제 쪽 · R2 · R3') · 암케어의 회복 루틴과 같은 함수(yesterdayArmLoadOf)로 같은 어제를 같게 읽는다.
 *
 * 다른 독자와 다른 곳 하나(지금 값 그대로 — 맞출지는 사용자 확인 뒤):
 *   - 어제 '내일 등판'은 오늘 답과 상관없이 경기 날이다. 매일 일정 · 영양 · 투구 계획은 오늘 답이 이긴다(nextOutingWindow) —
 *     오늘 '없음'으로 고친 날 프로그램만 '경기 날이에요'로 쉬고, 비로 밀려 오늘 다시 '내일 등판'이면 '내일 경기예요'가 아니라
 *     '경기 날이에요'가 앞선다(쉬는 것은 같다).
 */
export function programSignalsOf(x: ProgramSignalsInput): ProgramSignals {
  const today = exactOutingDay(nextOutingDays(x.outing.answerToday));
  /* 어제 답을 어제 기준으로 — 1 은 오늘이 등판 날(어제 '오늘 등판'은 이제 yesterdayArmLoad 가 부하로 본다) */
  const yesterday = exactOutingDay(nextOutingDays(x.outing.answerYesterday));
  return {
    gameToday: today === 0 || yesterday === 1 || x.typesToday.includes('경기'),
    gameTomorrow: today === 1,
    gameYesterday: restsAfterOuting(x.yesterdayArmLoad),
    /* 불펜은 오늘 답만(어제 답은 불펜을 이월하지 않는다) — 투구 계획 · 암케어와 같은 함수 */
    bullpenToday:
      todayOutingRole(x.outing.answerToday, x.outing.answerYesterday) === 'bullpen' ||
      x.typesToday.some((t) => t === '불펜' || t === '라이브'),
  };
}

/**
 * 쉬는 까닭 — 경기 날 · 전날 · 어제 팔 부담, 그리고 2판 P6-2 부터 오늘 세게 던진 날(hardToday) · 오늘 '회복'을 고름(chooseRecovery).
 * 뒤의 둘은 그 신호를 넘긴 부르는 쪽에서만 나온다.
 */
export type RestReason =
  | 'gameToday'
  | 'gameTomorrow'
  | 'gameYesterday'
  | 'hardToday'
  | 'chooseRecovery';

export type CautionCode =
  | 'armRest'
  | 'gameOverride'
  | 'recovery'
  | 'hardThrow'
  | 'uncertain'
  | 'outingGuess'
  | 'outingSoon'
  | 'lowerBudget'
  | 'lighter'
  | 'restGap'
  | 'lightWeek';

export type SlotAdjust =
  /** 그날 칸을 뺀다 */
  | { kind: 'drop'; reason: string }
  /** 추천 −10% · 세트 −1 (D19) */
  | { kind: 'lighter' }
  /** 같은 칸 · 같은 계열로 그날 대체(§3 (a)). 그 칸이 '가볍게'였으면 lighter — 대체한 운동 · 같은 칸의 다른 운동도 가볍게 */
  | { kind: 'substitute'; reason: string; lighter?: true };

export type TodayDecision =
  | { kind: 'done' }
  | { kind: 'needCheckin'; day: number }
  | { kind: 'painWait'; day: number }
  | { kind: 'otherMode'; day: number }
  /** 더는 내지 않는다(2026-10-16 검토 4 — 어제 했어도 오늘 할 수 있다). 중재(lib/engine/arbiter.ts)가 읽는 이름이라 남긴다 */
  | { kind: 'spacing'; day: number }
  | { kind: 'rest'; day: number; reason: RestReason; canOverride: true }
  | {
      kind: 'go';
      day: number;
      week: number;
      caution: CautionCode | null;
      adjust: Partial<Record<SlotKind, SlotAdjust>>;
      /** 마지막 프로그램 세션 뒤 쉰 날 수(무게 추천의 '쉰 기간'에 쓴다) */
      gapDays: number | null;
      /**
       * 오늘 뺄 변형 — 팔을 다 쓴 날(armSpent) 오늘 일차의 팔로 던지는 변형(2판 P6-2). 칸 조정(adjust)과 따로 둔다 — 칸은 점프와 메디신볼이
       * 같은 파워 칸이라 칸으로 빼면 점프까지 빠진다. 뺄 것이 있을 때만 칸이 생긴다(옛 판정과 모양이 같게). 읽는 쪽은 `?? []`.
       */
      deferVariants?: VariantKey[];
    };

export function daysBetween(fromKey: string, toKey: string): number {
  const a = Date.parse(`${fromKey}T00:00:00.000Z`);
  const b = Date.parse(`${toKey}T00:00:00.000Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * 오늘 프로그램 날인가, 무엇을 바꾸는가.
 *
 * 프로그램은 스스로 진행한다(D22). 기다리는 것은 통증 멈춤 · 경기 앞뒤(넘길 수 있음)뿐이고,
 * 나머지 나쁜 날은 진행하되 주의 한 줄과 칸 조정으로 알린다(§4 · §5 · §6).
 *
 * 2판 P6-2(2026-10-13) — 중재(lib/engine/arbiter.ts)가 정한 하루를 프로그램 카드도 같은 말로 하게 신호 다섯을 더 받는다(모두 선택 칸,
 * 안 주면 예전과 같다. armThrows 는 armSpent 가 뺄 변형을 고정 운동으로 가르는 칸). 오늘 세게 던진 날 · 오늘 '회복'을 고른 날은 쉬는 날(넘길 수 있음 — 중재의 쉬라는 날 · 사용자 선택 층), 팔을 다 쓴
 * 날은 팔로 던지는 변형을 뺀다(넘겨도 뺀다 — 등판 보호 층), 어제 하체 날이면 큰 하체를 가볍게(넘기면 그대로 — 예산 층).
 * 2판 P6 검토(같은 날) — 둘 더(outingSoon · softOutingNear, 선택 칸): 다음 등판 창의 끝이 3일 안이면 큰 하체를, 짐작한 등판이 오늘 · 내일이면
 * 큰 하체 · 파워를 가볍게(넘겨도 — 매일 일정의 등판 창 거르기와 같은 원칙).
 */
export function decideToday(plan: ProgramPlan, s: TodaySignals): TodayDecision {
  const day = s.nextDay;
  if (day > plan.totalDays) return { kind: 'done' };
  if (s.halted) return { kind: 'painWait', day };
  if (!s.checkedIn) return { kind: 'needCheckin', day };
  if (s.otherWorkoutStarted) return { kind: 'otherMode', day };

  /* 쉰 날 수는 무게 추천(쉰 기간)에만 — 어제 했어도 오늘 다음 세션을 할 수 있다(2026-10-16 검토 4). 오늘 이미 했으면 여기 오지 않는다. */
  const gapDays = s.lastProgramDate ? daysBetween(s.lastProgramDate, s.today) : null;

  const restReason: RestReason | null = s.gameToday
    ? 'gameToday'
    : s.gameTomorrow
      ? 'gameTomorrow'
      : s.gameYesterday
        ? 'gameYesterday'
        : s.hardToday
          ? 'hardToday'
          : s.choseRecovery
            ? 'chooseRecovery'
            : null;
  if (restReason && !s.override) {
    return { kind: 'rest', day, reason: restReason, canOverride: true };
  }

  const week = weekOfDay(plan, day);
  const items = dayPlan(plan, day).items;
  const adjust: Partial<Record<SlotKind, SlotAdjust>> = {};

  /* 칸 조정 — 회복 데이(컨디션 4 이하)는 큰 하체 · 파워를 가볍게(D19 · D25) */
  if (s.recovery === 'lowCondition') {
    adjust.bigLower = { kind: 'lighter' };
    adjust.power = { kind: 'lighter' };
  }
  /* 근육통 '많이' · 잠 부족 — 가장 센 칸(큰 하체)만 가볍게 */
  if (s.soreMany || s.sleepShort) adjust.bigLower = { kind: 'lighter' };
  /*
   * 어제 하체 날(매일 일정) — 오늘 큰 하체를 빼지 않고 가볍게(무거운 하체가 48시간 안에 두 번 없게, D6 '그대로'를 지킨다). 그날 큰 하체가
   * 있을 때만 칸을 건드린다(주의 한 줄이 실제로 바뀐 것만 말하게). '그래도 오늘 할래요'로 연 날은 그대로 — 중재(arbitrate 의
   * lighterBigLower)와 같은 규칙이다.
   */
  const lowerBudget =
    s.heavyLowerYesterday === true &&
    !s.override &&
    items.some((x) => x.slot === 'bigLower');
  if (lowerBudget) adjust.bigLower = { kind: 'lighter' };
  /*
   * 다음 등판이 가깝다(2판 P6 검토) — 창의 끝이 3일 안이면 큰 하체를, 짐작한 등판이 오늘 · 내일이면 큰 하체 · 파워를 가볍게. 빼지 않는다(D6 '그대로').
   * 넘긴 날(override)에도 한다 — 매일 일정의 등판 창 거르기와 같은 원칙(쉬는 날은 넘겨도 다리는 아낀다). 파워 칸은 아래 부하 '주의'가 빼면 그쪽이 이긴다.
   */
  const hasBig = items.some((x) => x.slot === 'bigLower');
  const hasPower = items.some((x) => x.slot === 'power');
  const outingGuess = s.softOutingNear === true && (hasBig || hasPower);
  const outingSoon = !outingGuess && s.outingSoon === true && hasBig;
  if ((outingGuess || outingSoon) && hasBig) adjust.bigLower = { kind: 'lighter' };
  if (outingGuess && hasPower) adjust.power = { kind: 'lighter' };
  /* 부하 '주의' — 파워 칸을 뺀다 */
  if (s.loadCaution) adjust.power = { kind: 'drop', reason: '부하 주의' };
  /*
   * 불펜 날에 회전 던지기를 빼던 규칙은 2026-10-18 뺐다(사용자: "투구랑 메디신볼 던지기는 크게 상관없지 않아?") — 두 손으로 몸통 · 엉덩이
   * 힘을 쓰는 던지기라 팔 부담이 작다. 팔을 아끼는 날(오늘 세게 던짐 · 팔 예산)은 아래 규칙 · 중재가 그대로 뺀다.
   */
  /* 부위 통증 — 그 칸은 그날 대체(없으면 화면이 '오늘 뺌'으로) */
  for (const slot of s.painSlots) {
    if (adjust[slot]?.kind !== 'drop')
      adjust[slot] = {
        kind: 'substitute',
        reason: s.slotReasons?.[slot] ?? SUBSTITUTE_REASON.pain,
        ...(adjust[slot]?.kind === 'lighter' ? { lighter: true as const } : {}),
      };
  }
  /*
   * 팔을 다 쓴 날 — 오늘 일차의 팔로 던지는 변형을 뺀다(칸이 아니라 변형 — 점프는 남는다). 넘긴 날(override)에도 뺀다: 쉬는 날은
   * 사용자가 넘길 수 있어도 등판 · 세게 던진 날의 팔은 아낀다(중재의 등판 보호 층은 '그래도 하기'로 안 풀린다). 통증으로 대체할 칸이어도
   * 먼저 뺀다(대체 후보도 같은 변형이라 또 던진다 — 읽는 쪽 load.ts 가 뺀 변형을 대체보다 먼저 본다).
   */
  const throws = s.armThrows ?? ARM_THROW_VARIANTS;
  const deferVariants: VariantKey[] = [];
  if (s.armSpent) {
    for (const x of items) {
      if (throws.includes(x.variant) && !deferVariants.includes(x.variant))
        deferVariants.push(x.variant);
    }
  }

  return {
    kind: 'go',
    day,
    week,
    caution: pickCaution(s, isLightWeek(plan, week), gapDays, {
      armRest: deferVariants.length > 0,
      lowerBudget,
      outingGuess,
      outingSoon,
    }),
    adjust,
    gapDays,
    ...(deferVariants.length > 0 ? { deferVariants } : {}),
  };
}

/**
 * 맨 위 주의는 한 줄만 — 우선순위(§13-6). 칸에만 해당하는 것은 줄 표시로 간다.
 * 팔 아낌 > 쉬는 날 넘김 > 회복 데이 > 부하 모름 · 통증 확인 전 > 짐작한 등판 오늘 · 내일 > 등판 3일 안 > 어제 하체 > 센 불펜 · 라이브 >
 * 부하 주의 · 근육통 · 잠 > 오래 쉼 > 가벼운 주.
 *
 * 센 불펜 · 라이브(hardThrowRecent)가 바꾼 까닭(등판 · 어제 하체) 뒤인 까닭(2026-11-17): 2026-11-16 부터 등판 다음 날마다 붙는데, 앞에 두면
 * 그날 등판이 3일 안이라 큰 하체를 가볍게 해도 카드가 '많이 던졌어요'만 말해 무게를 낮춘 까닭이 안 보였다. 이때 부하 모름보다도 뒤로 갔다.
 *
 * applied 는 판정이 실제로 바꾼 것(2판 P6-2) — armRest 팔로 던지는 변형을 뺐다 · lowerBudget 어제 하체 날이라 큰 하체를 가볍게 했다. 신호만
 * 있고 바뀐 것이 없으면(그날 메디신볼 · 큰 하체가 없음) 말하지 않는다. 안 주면 예전 차례 그대로다.
 *
 * 팔 아낌이 쉬는 날 넘김보다 앞인 까닭: 앱에서 팔을 다 쓴 날(오늘 등판 · 경기 기록 · 세게 던진 날)은 모두 쉬는 날이라, 하는 날이 되는 것은
 * '그래도 오늘 할래요'로 넘긴 날뿐이다. 그날 '쉬는 게 좋은 날이에요'만 보이면 메디신볼이 왜 빠졌는지 모른다 — 팔 아낌 글에 '아프면 바로
 * 멈춰요'를 같이 적어 넘김 글의 몫도 한다. 어제 하체가 부하 모름 · 통증 확인 전 뒤인 까닭: 안전 쪽 글이 먼저고(가볍게 한 까닭은 줄 표시
 * '−10% · −1세트'가 보인다), 근육통 · 잠의 '가볍게'(lighter)보다는 까닭이 구체적이라 앞이다.
 */
export function pickCaution(
  s: TodaySignals,
  lightWeek: boolean,
  gapDays: number | null,
  applied: {
    armRest?: boolean;
    lowerBudget?: boolean;
    outingGuess?: boolean;
    outingSoon?: boolean;
  } = {}
): CautionCode | null {
  if (applied.armRest) return 'armRest';
  if (
    s.override &&
    (s.gameToday || s.gameTomorrow || s.gameYesterday || s.hardToday || s.choseRecovery)
  )
    return 'gameOverride';
  if (s.recovery) return 'recovery';
  if (s.uncertain) return 'uncertain';
  /* 등판이 가까워 가볍게 한 날(2판 P6 검토) — 어제 하체보다 앞(다음 등판이 더 가까운 까닭이다) */
  if (applied.outingGuess) return 'outingGuess';
  if (applied.outingSoon) return 'outingSoon';
  if (applied.lowerBudget) return 'lowerBudget';
  if (s.hardThrowRecent) return 'hardThrow';
  if (s.loadCaution || s.soreMany || s.sleepShort) return 'lighter';
  if (gapDays != null && gapDays >= 8) return 'restGap';
  if (lightWeek) return 'lightWeek';
  return null;
}

/**
 * 주의 한 줄 문구 — 해요체, 줄표 없이.
 *
 * gameOverride 는 쉬는 날을 넘긴 세 경우(경기 날 · 전날 · 어제 팔 부담) 모두에 붙는다. 예전 글 '경기 날이에요.'는 전날 · 다음 날에도
 * 맞지 않았고, 2판 P4 커밋 F 부터 어제 세게 던진 불펜 다음 날도 여기 들어와 더 틀린 말이 돼서 까닭을 가리지 않는 글로 바꿨다. 2판 P6-2 부터
 * 오늘 세게 던진 날 · 오늘 '회복'을 고른 날을 넘긴 때도 이 글이다(까닭을 가리지 않는 글이라 그대로 맞다).
 *
 * armRest 는 빼기만 하고 다시 넣는 날을 약속하지 않는다 — 다음 날 일정이 뺀 것을 읽는 곳이 없어서 '내일로 미뤘어요'는 거짓이 된다(비판 1
 * 빈틈 31 · 32, 중재 ARM_BUDGET_TEXT 와 같은 꼴). lowerBudget 은 중재 LOWER_BUDGET_TEXT.programLighter 가 이 글을 그대로 쓴다(한 곳).
 */
export const CAUTION_TEXT: Record<CautionCode, string> = {
  armRest: '팔을 아끼는 날이라 던지기 운동은 뺐어요. 아프면 바로 멈춰요.',
  gameOverride: '쉬는 게 좋은 날이에요. 가볍게 하고, 아프면 바로 멈춰요.',
  recovery: '몸이 지쳐 있어요. 무리하지 말고 천천히 해요.',
  hardThrow: '최근에 많이 던졌어요. 무리하지 마요.',
  uncertain: '오늘 상태를 다 알지 못해요. 조심해서 해요.',
  /* 짐작한(달력 · 같은 요일) 등판이 오늘 · 내일 — 확정이 아니라 '일 수 있어요'(2판 P6 검토) */
  outingGuess: '곧 등판일 수 있어 큰 하체와 파워는 가볍게 해요.',
  outingSoon: '등판이 가까워 큰 하체는 가볍게 해요.',
  /* 어제 하체 날(저장만 한 일정 · 가벼운 하체 날도 센다 — 중재 lowerBudget)이라 '무겁게 했어요'로 단정하지 않는다(2판 P6 검토) */
  lowerBudget: '어제가 하체 날이라 큰 하체는 가볍게 해요.',
  lighter: '오늘은 조금 가볍게 했어요.',
  restGap: '오래 쉬었어요. 무게를 낮춰 다시 시작해요.',
  lightWeek: '가볍게 하는 세션이에요. 무게가 낮은 게 맞아요.',
};

/**
 * 쉬는 까닭 — 카드 밑 한 줄과 '그래도 할까요?' 창 제목('…. 그래도 할까요?')에 쓰인다. gameYesterday 는 2판 P4 커밋 F 부터 경기가 아니라
 * 어제 팔 부담(세게 던진 날 · 중간 부하 + 운동 힘듦 급증 · 기록 없는 등판)이라 '경기 다음 날이에요'가 아니다. hardToday · chooseRecovery 는
 * 2판 P6-2 — 중재의 쉬는 글(PROGRAM_YIELD_TEXT hard · chooseRecovery)과 같은 날을 카드 한 줄 꼴로 말한다.
 */
export const REST_TEXT: Record<RestReason, string> = {
  gameToday: '경기 날이에요',
  gameTomorrow: '내일 경기예요',
  gameYesterday: '어제 팔 부담이 컸어요',
  hardToday: '오늘 많이 던졌어요',
  chooseRecovery: '오늘 회복을 골랐어요',
};

/**
 * 어제 팔 부담으로 쉬는 날의 까닭 — 까닭(yesterdayArmLoadOf 의 kind)마다 다르게(2판 P4 검토). 셋을 한 글('어제 팔 부담이 컸어요')로 쓰면
 * 기록 없는 등판(투구수를 모름)에도 '컸어요'라고 단정하고, 중간 부하 + 힘듦 급증 날엔 매일 일정('어제 N구를 던졌고 최근 운동도
 * 힘들었어요') · 암케어('어제 N구')와 다른 말을 했다. REST_TEXT.gameYesterday 는 까닭을 모를 때(옛 신호)만 쓴다.
 */
export const REST_YESTERDAY_TEXT: Record<YesterdayArmLoadKind, string> = {
  /* 2026-11-16 부터 어제 세게 던진 날은 운동 힘듦 급증이 겹칠 때만 쉰다(restsAfterOuting) — moderateSpike 와 같은 까닭 */
  hard: '어제 던졌고 최근 운동도 힘들었어요',
  moderateSpike: '어제 던졌고 최근 운동도 힘들었어요',
  /* 2026-11-16 부터 기록 없는 등판 다음 날도 운동 힘듦 급증이 겹칠 때만 쉰다(restsAfterOuting) */
  claimedNoLog: '어제 등판했고 최근 운동도 힘들었어요',
};

/** 쉬는 까닭 한 줄 — 어제 팔 부담이면 그 까닭대로, 아니면 REST_TEXT */
export function restTextOf(
  reason: RestReason,
  yesterday: YesterdayArmLoadKind | null = null
): string {
  return reason === 'gameYesterday' && yesterday
    ? REST_YESTERDAY_TEXT[yesterday]
    : REST_TEXT[reason];
}

/* ─────────────────────────── 일차 넘기기(§9 · U2 · U4) ─────────────────────────── */

export type SessionProgramTag = {
  key: string;
  day: number;
  week: number;
  /** 운동 시작 때 판정한 쉰 기간(일) — 운동 중 [교체]의 무게가 카드와 같게. 2026-10-07 앞의 판에는 없다 */
  gapDays?: number | null;
  /**
   * 이 판을 연 프로그램 회차(UserTrainingProgram.id, 2026-10-30) — 같은 프로그램을 그만두고 다시 시작해도 옛 판이 새 회차의 일차를 넘기거나
   * 완료 화면이 새 회차 결과를 읽지 않게. 그 앞에 연 판에는 없다 — 그때는 예전처럼 키 + 진행 중으로 찾는다.
   */
  rowId?: string;
};

/** 얼린 목록의 program 을 읽는다. 모양이 아니면 null(프로그램 아닌 날) */
export function readSessionProgram(value: unknown): SessionProgramTag | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<SessionProgramTag>;
  if (
    typeof v.key !== 'string' ||
    !Number.isInteger(v.day) ||
    !Number.isInteger(v.week)
  ) {
    return null;
  }
  return {
    key: v.key,
    day: v.day as number,
    week: v.week as number,
    ...(typeof v.gapDays === 'number' ? { gapDays: v.gapDays } : {}),
    ...(typeof v.rowId === 'string' && v.rowId ? { rowId: v.rowId } : {}),
  };
}

/** 다음 일차로 가려면 처방 세트의 절반(올림) 이상 */
export function setsNeeded(plannedTotal: number): number {
  return Math.ceil(plannedTotal / 2);
}

export type AdvanceInput = {
  /** 세션 얼린 목록의 program(없으면 프로그램 아닌 날) */
  program: SessionProgramTag | null;
  /** 진행 중인 프로그램의 nextDay. 진행 중이 아니면 null */
  nextDay: number | null;
  /** programSlot 이 있는 운동들의 처방 세트 합 */
  plannedSets: number;
  /** 그 운동들에 남긴 세트 수(대체 운동 세트 포함) */
  loggedSets: number;
};

/**
 * 이 세션으로 일차를 넘기는가. 넘기는 쓰기는 'nextDay = program.day 일 때만 +1'(조건부 한 번 쓰기, U2)이라
 * [종료] · 저절로 닫기 · 늦은 세트(U4) 세 곳에서 불러도 한 번만 넘어간다.
 */
export function shouldAdvance(a: AdvanceInput): boolean {
  if (!a.program || a.nextDay == null) return false;
  if (a.program.day !== a.nextDay) return false;
  if (a.plannedSets <= 0) return false;
  return a.loggedSets >= setsNeeded(a.plannedSets);
}

/* ─────────────────────────── 진행 · 끝(§13-13 · 15) ─────────────────────────── */

/**
 * 끝내기 창의 한 줄(§13-9) — '16세트 중 7세트. 8세트를 하면 다음 세션으로 가요'.
 * 넘었으면 '2번 세션을 마쳐요'.
 */
export function finishLine(
  day: number,
  plannedSets: number,
  loggedSets: number
): string {
  const need = setsNeeded(plannedSets);
  if (loggedSets >= need) return `${day}번 세션을 마쳐요`;
  return `${plannedSets}세트 중 ${loggedSets}세트. ${need}세트를 하면 다음 세션으로 가요`;
}

/** 준비 세트 한 줄(§13-8) — 바벨 큰 운동만. 빈 봉 20kg 에서 60% · 80% 를 2.5kg 단위로. */
export function warmupLine(targetKg: number | null, unit = 2.5): string | null {
  if (targetKg == null || targetKg < 40) return null;
  const round = (kg: number) => Math.round(kg / unit) * unit;
  const steps = [
    { kg: 20, reps: 8 },
    { kg: round(targetKg * 0.6), reps: 5 },
    { kg: round(targetKg * 0.8), reps: 3 },
  ].filter((s, i, all) => i === 0 || (s.kg > all[i - 1].kg && s.kg < targetKg));
  const text = steps
    .map((s, i) => (i === 0 ? `빈 봉×${s.reps}` : `${formatKg(s.kg)}×${s.reps}`))
    .join(' → ');
  return `${text} · 적지 않아도 돼요`;
}

function formatKg(kg: number): string {
  return Number.isInteger(kg) ? String(kg) : kg.toFixed(1);
}
