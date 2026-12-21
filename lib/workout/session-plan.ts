import 'server-only';
import { resolveRecordingContract, type RecordingContract } from '@/lib/workout/load/contract';
import { overridesFor } from '@/lib/workout/load/overrides';
import { formatPrescription } from '@/lib/exercise-meta';
import { planPrescription, readPlanVolume, type PlanVolume } from '@/lib/report/volume';
import { SLOT_ORDER, type SlotKey, type ThemeKey } from '@/lib/report/theme';
import { orderSession } from '@/lib/report/exercise-order';
import { readPlanSwaps, type PlanSwap } from '@/lib/report/plan-swaps';
import type { UserTarget } from '@/lib/workout/target-override';
import {
  itemRx,
  lighterRx,
  parseProgram,
  withSets,
  prescriptionLine,
  readSessionProgram,
  type ItemRx,
  type SessionProgramTag,
  type SlotKind,
  type VariantKey,
  type WeightMode,
} from '@/lib/program/program';

/**
 * 세션을 시작할 때 찍어 두는 오늘 목록.
 *
 * 왜 찍어 두는가. 운동 중에 목록이 바뀌는 길이 넷 있다 — 홈에서 컨디션을
 * 고치면 안전 재검사가 다시 돌고, 통증을 입력하면 목록이 통째로 사라지고,
 * 다른 탭에서 '일정 다시 만들기'를 누르면 같은 날 줄을 덮어쓰고, 목록에서
 * 운동을 빼면 그날 기록까지 지워진다. 스쿼트 3세트 중에 화면에서 스쿼트가
 * 사라지는 일을 막는다.
 *
 * 미리보기 주소는 담지 않는다. 서명 주소는 한 시간이면 죽는데 세션은 그보다
 * 오래 열려 있을 수 있다. 경로만 담고 화면을 그릴 때마다 새로 발급한다.
 */

export type FrozenExercise = {
  id: string;
  title: string;
  category: string;
  slot: SlotKey;
  /**
   * '3세트 × 10회 · 세트 사이 2분 휴식' 같은 한 줄. 안 채운 운동은 없다. 성장기 · 입문의 무게 운동은 '· 3개 남기고'가 붙는다
   * (lib/workout/free-weight-load.ts, 2판 P5-g).
   */
  prescription: string | null;
  /** 처방 세트 수. 화면에 '3세트 중 2세트째'로 쓴다. */
  plannedSets: number | null;
  /** 교체로 나뉜 목표는 원래 세트 수를 채워야 다음 중량을 올릴 수 있다. */
  progressionSets?: number;
  plannedReps: number | null;
  plannedHoldSeconds: number | null;
  /**
   * 세트 사이 쉬는 시간(초) — 운동 화면의 쉬는 시간 링이 이만큼에서 다 찬다. 처방 줄의
   * '세트 사이 2분 휴식'과 같은 값. 2026-10-01 에 더해, 그 앞에 찍은 판에는 없다(undefined) —
   * 그때는 라이브러리 값을 쓴다(lib/workout/run-exercises.ts).
   */
  restSeconds?: number | null;
  perSide: boolean;
  /** 바벨·덤벨처럼 무게를 안 적으면 완료로 남길 수 없는 운동인가 */
  needsWeight: boolean;
  /** 시간형 운동인가 — 횟수 대신 버틴 시간을 받는다 */
  isHold: boolean;
  equipment: string[];
  bodyParts: string[];
  intensity: string;
  thumbPath: string | null;
  /**
   * 근력 · 파워 프로그램의 칸(lib/program/program.ts) — 프로그램 날에 얼린 운동과, 그날 [교체]로 바꿔 넣은 운동(U3)에만 있다.
   * 일차 넘기기의 '처방 세트 절반' 셈과 '몇 개 더?' 물음이 이것을 본다. 프로그램이 아닌 날에는 없다(undefined).
   */
  programSlot?: FrozenProgramSlot | null;
  /**
   * 프로그램이 아닌 날에도 마지막 세트 뒤에 '몇 개 더?'를 묻는 운동인가(2026-11-23 — 무게를 드는 근력 본운동, free-weight-load.ts).
   * 답은 다음번 무게 올림을 앞당긴다(free-weight.ts ③). 옛 판 · 그 밖의 운동에는 없다.
   */
  askReserve?: true;
  /** 덤벨 반복 단계를 올리기 전의 목표. 다른 처방의 같은 횟수와 구분한다. */
  progressionBaseReps?: number | null;
  /** 바벨 근력 본운동의 워밍업 계단 한 줄(free-weight.ts warmupLineOf, 2026-11-23) — 추천 무게가 있을 때만. 옛 판에는 없다 */
  warmupNote?: string;
  /**
   * 운동 시작 때 얼린 추천 무게(kg) — 세트 기록의 '추천 담기'와 '추천 vs 실제'에 쓴다. 숫자 없이 안내하는 날은 null.
   * 프로그램 날은 next-weight.ts, 그 밖의 무게 운동은 free-weight.ts(2026-10-09 — 그 앞에 찍은 판에는 프로그램 칸에만 있다).
   */
  suggestedKg?: number | null;
  /** 프로그램이 아닌 운동의 추천 까닭 한 줄('60kg × 8회 3세트를 두 번 이어 채워서 2.5kg 올렸어요') — free-weight.ts */
  suggestNote?: string | null;
  /**
   * 세트마다 다른 처방(% 방식 — 5/3/1 의 65 · 75 · 85%+ 같은 것). 운동 화면이 그 세트의 무게 · 횟수를 보여 준다.
   * 2026-10-07 에 더했다. 모든 세트가 같은 날 · 그 앞에 찍은 판에는 없다.
   */
  setTargets?: SetTarget[] | null;
  /**
   * 코치가 팀 · 레슨장에서 대신 남긴 운동(2026-10-26 3단계 준비, lib/org/team-work.ts) — 선수가 이 판에서 고른 운동이 아니라 코치 세트로 붙었다.
   * 코치 세트를 지워 세트가 남지 않으면 판에서도 뺀다. 선수 운동에는 없다(undefined).
   */
  fromOrg?: boolean;
  /**
   * 사용자가 이 판에서만 바꾼 내 목표(EX-RX01, lib/workout/target-override.ts) — 바꾼 칸만 있다. 위의 planned* · restSeconds ·
   * suggestedKg 는 '오늘 추천'으로 그대로 두고(프로그램 넘기기 · 다음 무게가 읽는다), 운동 화면만 이 칸을 먼저 따른다.
   * 판 JSON 안 운동 하나에 붙어 있어 순서 바꾸기 · 다시 열기 · 코치 기록이 그대로 옮긴다. 읽을 때 늘 readUserTarget 으로 다시 거른다.
   * 바꾼 적 없는 운동 · 옛 판에는 없다(undefined).
   * EX-LOAD01-R1 — userTarget.load 에 장비 목표(밴드 · 섞임 · 고른 변형 · 기구 이름 · 양손 다른 무게)가 함께 산다(판 JSON 이라 새 DB 칸이
   * 없어도 된다). 남긴 세트(한 것)와 다른 것이고, 목표를 바꿔도 남긴 세트는 그대로다.
   */
  userTarget?: UserTarget;
  /**
   * EX-LOAD01 — 이 판을 열 때 얼린 장비 기록 계약(lib/workout/load/contract.ts). 운동 화면의 입력 칸(kg · 한 손 · 기구 설정값 · 밴드 ·
   * 없음)과 서버의 세트 검사가 이것을 본다. 판을 연 뒤 라이브러리 장비가 바뀌어도 이 판의 세트는 이 계약으로 읽는다.
   * 그 앞에 찍은 판에는 없다(undefined) — 그 판에 얼린 equipment 로 같은 규칙을 다시 푼다(contractOfFrozen).
   */
  load?: RecordingContract;
};

export type SetTarget = {
  reps: number;
  /** 숫자 없이 안내하는 날(기준 무게가 아직 없음)은 null */
  kg: number | null;
  /** 할 수 있는 만큼, 단 2개 남기고 */
  plus?: boolean;
};

export type FrozenProgramSlot = {
  slot: SlotKind;
  variant: VariantKey;
  /** 그 주 목표 여유(T). 파워 · 몸통은 null */
  reserve: number | null;
  light: boolean;
  /** 고정 운동 대신 그날 대체한 운동인가 — 고정 운동의 무게 흐름에 넣지 않는다(§3) */
  substitute?: boolean;
  /** 그날 −10% · 세트 −1 조정(D19)을 했는가 — 다음 추천의 기준에서 뺀다(U1.4) */
  adjusted?: boolean;
  /** 무게 방식(program.ts 의 WeightMode). 2026-10-07 앞에 찍은 판에는 없다 — 무게 칸이면 reserve 로 본다 */
  mode?: WeightMode;
  /** 앞 운동과 묶음(바로 이어서) */
  group?: boolean;
};

/** 판의 날 종류 — 매일 일정 · 프로그램(ThemeKey)에 더해, 코치 운동만 있는 판은 'org'(lib/org/team-work.ts ORG_THEME_KEY) */
export type SessionThemeKey = ThemeKey | 'org';

export type FrozenPlan = {
  themeKey: SessionThemeKey;
  themeLabel: string;
  /**
   * 오늘 목표(근력 향상 …) — 운동 중에 바꿔 넣는 운동도 같은 횟수로 찍으려고 둔다(goal-prescription.ts).
   * 2026-10-03 에 더했다. 그 앞에 찍은 판에는 없다(null) — 그때는 오늘 일정의 목표를 쓴다.
   */
  goal?: string | null;
  /**
   * 근력 · 파워 프로그램 날이면 그 일차(U2). 다시 열기 · 운동 중 바꾸기에서도 지켜야 일차를 한 번만 넘긴다.
   * 프로그램이 아닌 날은 없다(null).
   */
  program?: SessionProgramTag | null;
  /**
   * 그날 양 조절(lib/report/volume.ts — 본운동 세트 −1 등, 2판 P5). 운동 시작 때 일정의 것을 얼려 두고, 운동 중에 바꿔 넣는 운동도
   * 같은 조절로 찍는다(목표와 같은 까닭). 줄인 것이 없는 판 · 그 앞에 찍은 판에는 없다(undefined) — 옛 판과 똑같은 모양(RG).
   */
  volume?: PlanVolume;
  exercises: FrozenExercise[];
  /**
   * 운동 중에 뺀 · 바꾼 기록(lib/report/plan-swaps.ts, 2026-10-12 P2). 그날 일정에도 같이 적히지만, 일정 줄이 없는
   * 프로그램 날은 이것이 유일한 기록이다. 기록이 없는 판에는 없다(undefined) — 옛 판과 똑같은 모양(RG).
   */
  swaps?: PlanSwap[];
};

type SourceExercise = {
  id: string;
  title: string;
  category: string;
  bodyParts: string[];
  intensity: string;
  /** 하는 차례를 정할 때 본다(lib/report/exercise-order.ts) — 없으면 보조 운동으로 친다 */
  movementPattern?: string | null;
  equipment: string[];
  sets: number | null;
  reps: number | null;
  holdSeconds: number | null;
  restSeconds: number | null;
  perSide: boolean;
  thumbPath: string | null;
};

/**
 * 운동 하나를 세션이 쓸 모양으로 찍는다.
 *
 * 시작할 때 목록 전체를 찍는 freezePlan 과, 운동 중에 바꾸거나 더하는 운동
 * (app/actions/workout.ts 의 changeSessionExercise)이 같이 쓴다. 둘이 따로
 * 찍으면 바꿔 넣은 운동만 처방 줄이나 무게 필수 여부가 다르게 나온다.
 */
export function freezeExercise(ex: SourceExercise, slot: SlotKey): FrozenExercise {
  /* 버티기 초가 적혀 있고 횟수가 없으면 시간형이다 */
  const isHold = ex.holdSeconds != null && ex.reps == null;
  const load = resolveRecordingContract({
    /* 운동 번호가 있어야 검토한 1RM 허용 목록 · 검토 예외가 붙는다(GPT 서브1 사전 점검 — 빠지면 모든 판의 1RM 이 꺼졌다) */
    exerciseId: ex.id,
    equipment: ex.equipment,
    category: ex.category,
    isHold,
    movementPattern: ex.movementPattern ?? null,
    /* EX-LOAD01-R1(R1-04) — 관리자 뜻 설정(ExerciseVideo.loadSemantics, 스키마 켠 서버의 라이브러리 줄에만 있다)을 판에 함께 얼린다. 없으면 코드 예외만 */
    overrides: overridesFor(ex.id, (ex as { loadSemantics?: unknown }).loadSemantics),
  });
  return {
    id: ex.id,
    title: ex.title,
    category: ex.category,
    slot,
    prescription: formatPrescription(ex),
    plannedSets: ex.sets,
    plannedReps: ex.reps,
    plannedHoldSeconds: ex.holdSeconds,
    restSeconds: ex.restSeconds,
    perSide: ex.perSide,
    /* EX-LOAD01 — 무게 필수 여부도 계약에서(예전 needsWeight 와 같은 값의 투영) */
    needsWeight: load.massRequired,
    isHold,
    equipment: ex.equipment,
    bodyParts: ex.bodyParts,
    intensity: ex.intensity,
    thumbPath: ex.thumbPath,
    load,
  };
}

/* EX-LOAD01 — 얼린 운동의 계약 읽기는 순수 모듈에(서버 · 시험 · 앱이 같이 쓴다) */
export { contractOfFrozen, hasFrozenContract } from '@/lib/workout/load/frozen';

/**
 * 오늘 목록을 세션이 쓸 모양으로 찍는다.
 *
 * 구간 순서(SLOT_ORDER)로 다시 줄을 세운다. 직접 더한 운동은 배열 맨 뒤에
 * 붙기 때문에, 그대로 두면 암케어를 하고 나서 본운동을 하게 된다. 구간 안은
 * 하는 차례(lib/report/exercise-order.ts)로 — 트레이닝 화면 목록과 같다.
 */
export function freezePlan(
  themeKey: ThemeKey,
  themeLabel: string,
  picks: readonly { exerciseId: string; slot: SlotKey; coachOrder?: number }[],
  byId: Map<string, SourceExercise>,
  /** 오늘 목표 — 세트 · 횟수를 목표에 맞춰 찍는다(트레이닝 화면 목록과 같은 값) */
  goal: string | null = null,
  /**
   * 그날 양 조절(lib/report/volume.ts) — 목표 처방 위에 대어 찍고 판에도 싣는다(운동 중 바꿔 넣는 운동이 같은 조절을 쓰게).
   * 다시 여는 판이면 그 판의 것(volumeToFreeze). 저장된 값일 수 있어 다시 읽는다 — 깨졌으면 없는 것으로.
   */
  volume: PlanVolume | null = null
): FrozenPlan {
  const vol = readPlanVolume(volume);
  /* 구간 차례 다음 구간 안의 하는 차례 — 트레이닝 화면 목록과 같은 차례(lib/report/exercise-order.ts) */
  const found = picks
    .map((p) => ({ slot: p.slot, ex: byId.get(p.exerciseId) }))
    .filter((p): p is { slot: SlotKey; ex: SourceExercise } => p.ex != null);
  const exercises = orderSession(found, SLOT_ORDER, picks).map(({ slot, ex }) =>
    freezeExercise(planPrescription(ex, { goal, volume: vol, picks }), slot)
  );

  /* 줄인 것이 없는 판은 칸을 안 붙인다 — 예전과 똑같은 모양(회귀 시험 RG) */
  return { themeKey, themeLabel, goal, exercises, ...(vol ? { volume: vol } : {}) };
}

/**
 * 운동 시작 때 얼릴 양 조절 — 다시 여는 판(오늘 이미 마친 판, 운동이 남아 있음)이면 그 판의 것을, 아니면 오늘 일정의 것을.
 *
 * 다시 열기(mergeReopened)는 그 판의 목록 · 칸(volume 포함)을 지키고, 오늘 일정에 새로 들어온 운동만 뒤에 붙인다. 붙는 운동을 오늘
 * 일정의 조절로 찍으면 아침 판(조절 없음)에 저녁 일정(세트 −1)의 운동이 섞여 한 판 안에서 세트가 엇갈린다. 그래서 붙는 운동도
 * 지키는 판의 조절로 찍는다(목록이 빈 판은 mergeReopened 가 새 판을 그대로 쓰니 오늘 일정의 것).
 */
export function volumeToFreeze(
  kept: FrozenPlan | null,
  dayVolume: unknown
): PlanVolume | null {
  if (kept && kept.exercises.length > 0) return readPlanVolume(kept.volume);
  return readPlanVolume(dayVolume);
}

/**
 * 운동 중 [교체] 목록 · 바꿔 넣는 운동의 처방 기준 — 목표는 판의 것(옛 판은 오늘 일정의 목표), 양 조절은 판의 것만.
 *
 * 양 조절은 오늘 일정으로 떨어뜨리지 않는다. 운동을 시작한 뒤에 일정을 다시 만들어 조절이 생겨도, 이 판에 처음 찍은 운동은
 * 조절 없이 찍혔다 — 바꿔 넣는 운동만 줄이면 한 판 안에서 세트가 엇갈린다. 목표는 옛 판(2026-10-03 전, 목표 칸 없음) 때문에
 * 일정으로 떨어뜨리던 것을 그대로 둔다. app/actions/workout.ts 의 swapChoices · changeSessionExercise 가 같이 쓴다.
 */
export function sessionRxBasis(
  plan: FrozenPlan,
  dayGoal: string | null | undefined
): { goal: string | null; volume: PlanVolume | null } {
  return { goal: plan.goal ?? dayGoal ?? null, volume: readPlanVolume(plan.volume) };
}

/** 찍어 둔 것을 다시 읽는다. 모양이 아니면 null — 옛 세션일 수 있다. */
/**
 * 오늘 목록의 출처(2026-12-08 김민 — 오늘 목록은 하나) — 오늘 판(운동 중 · 마침)이 있고 목록을 읽을 수 있으면 그 판의 목록, 아니면 null(일정 picks 를 쓴다).
 * 일정 화면(lib/report/training-today-data.ts)이 운동 화면과 같은 목록을 그리게 한다. 닫힌(ABANDONED) 판 · 빈 목록은 일정으로.
 */
export function sessionListOf(session: { status: string; plan: unknown } | null | undefined): FrozenExercise[] | null {
  if (session?.status !== 'ACTIVE' && session?.status !== 'FINISHED') return null;
  const list = readFrozenPlan(session.plan)?.exercises ?? [];
  return list.length > 0 ? list : null;
}

export function readFrozenPlan(value: unknown): FrozenPlan | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<FrozenPlan>;
  if (typeof v.themeKey !== 'string' || !Array.isArray(v.exercises)) return null;
  const program = readSessionProgram(v.program);
  /* 아는 칸만 새 객체로 옮기므로, 뺀 · 바꾼 기록도 여기서 지켜야 다음 `{ ...plan, exercises }` 쓰기에서 안 사라진다 */
  const swaps = readPlanSwaps(v);
  /* 양 조절도 같은 까닭으로 여기서 지킨다 — 빠지면 첫 바꾸기 · 빼기 뒤 바꿔 넣는 운동만 세트가 하나 많아진다(2판 P5) */
  const volume = readPlanVolume(v.volume);
  return {
    themeKey: v.themeKey as SessionThemeKey,
    themeLabel: typeof v.themeLabel === 'string' ? v.themeLabel : '오늘의 운동',
    goal: typeof v.goal === 'string' ? v.goal : null,
    exercises: v.exercises as FrozenExercise[],
    /* 프로그램 날 · 기록이 있는 판 · 양을 줄인 판만 붙인다 — 그 밖의 판은 예전과 똑같은 모양으로 읽는다(회귀 시험 RG) */
    ...(program ? { program } : {}),
    ...(swaps.length > 0 ? { swaps } : {}),
    ...(volume ? { volume } : {}),
  };
}

/**
 * 프로그램 날의 운동 하나.
 *
 * 세트 · 횟수 · 휴식은 그날 처방(lib/program/program.ts 의 ItemRx — '가볍게'면 이미 세트를 줄인 것), 처방 줄은 '4세트 × 5회 · 2개 남기고'.
 * % 방식은 세트마다 목표(setTargets)를 싣는다. 버티기(초)로 하는 운동은 처방 횟수 대신 그 운동의 시간을 그대로 쓰고 세트만 맞춘다.
 * 시작할 때(app/actions/program.ts)와 운동 중 [교체](U3)가 같이 쓴다 — 둘이 따로 찍으면 바꾼 운동만 처방이 달라진다.
 */
export function freezeProgramExercise(
  ex: SourceExercise,
  rx: ItemRx,
  opts: {
    substitute?: boolean;
    adjusted?: boolean;
    suggestedKg: number | null;
    /** 세트마다 무게(% 방식) — rx.sets 와 같은 길이 */
    kgs?: readonly (number | null)[] | null;
  }
): FrozenExercise {
  const sets = rx.sets.length;
  const isHold = ex.holdSeconds != null && ex.reps == null;
  const base = freezeExercise(
    {
      ...ex,
      sets,
      reps: isHold ? null : rx.reps,
      restSeconds: rx.restSeconds,
    },
    rx.slot === 'core' ? 'core' : 'main'
  );
  return {
    ...base,
    /* 좌우 각각은 운동 화면이 따로 붙인다(perSide) — 여기 넣으면 두 번 나온다 */
    prescription: isHold ? base.prescription : prescriptionLine(rx, { kgs: opts.kgs ?? undefined }),
    programSlot: {
      slot: rx.slot,
      variant: rx.variant,
      reserve: rx.reserve,
      light: rx.light,
      mode: rx.mode,
      ...(rx.group ? { group: true } : {}),
      ...(opts.substitute ? { substitute: true } : {}),
      ...(opts.adjusted ? { adjusted: true } : {}),
    },
    suggestedKg: opts.suggestedKg,
    /* % 방식 · 최고 세트 뒤 백오프(세트마다 비율) — 무게를 아직 모르는 첫 회도 싣는다: 다음 무게의 기준이 본 세트가 되게(historyEntry) */
    ...(rx.mode === 'pct' || rx.sets.some((s) => s.pct != null)
      ? {
          setTargets: rx.sets.map((s, i) => ({
            reps: s.reps,
            kg: opts.kgs?.[i] ?? null,
            ...(s.plus ? { plus: true } : {}),
          })),
        }
      : {}),
  };
}

/**
 * 다시 여는 판의 목록 — 그 판이 쓰던 목록을 지키고, 오늘 목록에 새로 들어온 운동만 뒤에 붙인다.
 *
 * 예전에는 오늘 일정으로 새로 찍어, 바꿔 넣은 운동(과 그 세트)이 목록에서 빠져 고치지도 지우지도 못했다
 * ('오늘 목록에 없는 운동'). 쓰던 판의 program(프로그램 일차)도 그대로 남는다(U2 — 다시 열고 다시 마쳐도 일차는 한 번).
 * 양 조절(volume)도 쓰던 판의 것이 남는다 — 그래서 붙는 운동은 부르는 쪽이 그 판의 조절로 찍어 넘긴다(volumeToFreeze, 2판 P5).
 */
export function mergeReopened(kept: FrozenPlan | null, plan: FrozenPlan): FrozenPlan {
  if (!kept || kept.exercises.length === 0) return plan;
  /*
   * 코치 운동만 있던 판('org', 팀 훈련 날)을 선수가 운동 시작으로 다시 열면 — 판의 이름 · 프로그램 표시는 새로 시작하는 쪽 것으로
   * (그대로 두면 'org' 이름이 남고 프로그램 날이 안 넘어간다), 코치 운동은 앞에 둔다(이미 세트가 있다).
   */
  if (kept.themeKey === 'org')
    return { ...plan, exercises: [...kept.exercises, ...plan.exercises.filter((e) => !kept.exercises.some((k) => k.id === e.id))] };
  /*
   * 그 판에서 뺀 · 바꾼 운동(kept.swaps 의 remove · replace)은 다시 붙이지 않는다(P2). 운동 목록 시트가 '뺀 운동은
   * 오늘만 빠져요'라고 약속하는데, 일정 picks 에는 남아 있어 다시 열면 뒤에 되살아났다. 더하기(add)는 from 을 그대로
   * 둔 것이라 거를 것이 없다. 되살리고 싶으면 교체 창에서 넣으면 된다.
   */
  const out = new Set(
    (kept.swaps ?? []).filter((s) => s.kind !== 'add').map((s) => s.from)
  );
  return {
    ...kept,
    exercises: [
      ...kept.exercises,
      ...plan.exercises.filter(
        (e) => !out.has(e.id) && !kept.exercises.some((k) => k.id === e.id)
      ),
    ],
  };
}

/**
 * 운동 중 [교체]로 넣는 운동의 처방 — 프로그램 날의 프로그램 칸에서 바꾸면 그날 그 운동의 처방을 이어받는다(U3).
 * 세트를 남긴 뒤 바꾸면(서버가 '더하기'로 넣는다) 남은 세트만 이어 하고, 바뀐 운동의 처방 세트는 남긴 만큼으로 줄인다 —
 * 그래야 '처방 세트 절반' 셈이 늘지 않는다(§13-17). 프로그램이 아닌 날 · 프로그램 칸이 아닌 운동은 null(지금 그대로).
 */
export function programSwapRx(
  plan: FrozenPlan,
  from: FrozenExercise,
  loggedFromSets: number
): { rx: ItemRx; fromPlannedSets: number | null } | null {
  if (!plan.program || !from.programSlot) return null;
  const program = parseProgram(plan.program.key);
  const base = program ? itemRx(program, plan.program.day, from.programSlot.variant) : null;
  if (!base) return null;
  const lighter = from.programSlot.adjusted ? lighterRx(base) : base;
  /* 바꾸기 전 칸이 더 남겼으면(성장기 youthRx) 그대로 — 일정에는 나이가 없어 칸의 값을 이어 받는다 */
  const kept = from.programSlot.reserve;
  const full = kept != null && kept > (lighter.reserve ?? 0) ? { ...lighter, reserve: kept } : lighter;
  const planned = from.plannedSets ?? full.sets.length;
  const left = loggedFromSets > 0 ? Math.max(1, planned - loggedFromSets) : planned;
  /* 남은 세트는 뒤쪽 — 5/3/1 이면 아직 안 한 무거운 세트들 */
  const rx = {
    ...withSets(full, full.sets.slice(Math.max(0, full.sets.length - left))),
    restSeconds: from.restSeconds ?? full.restSeconds,
  };
  return { rx, fromPlannedSets: loggedFromSets > 0 ? loggedFromSets : null };
}

export function programSwapEntry(
  plan: FrozenPlan,
  from: FrozenExercise,
  to: SourceExercise,
  loggedFromSets: number,
  weigh: (rx: ItemRx) => {
    suggestedKg: number | null;
    kgs?: readonly (number | null)[] | null;
  }
): { entry: FrozenExercise; fromPlannedSets: number | null } | null {
  const swap = programSwapRx(plan, from, loggedFromSets);
  if (!swap || !from.programSlot) return null;
  const entry = freezeProgramExercise(to, swap.rx, {
    substitute: true,
    adjusted: from.programSlot.adjusted,
    ...weigh(swap.rx),
  });
  return { entry, fromPlannedSets: swap.fromPlannedSets };
}
