import { dailyRole } from '@/lib/report/daily-roles';
import { movement } from '@/lib/report/daily-movements';
import {
  INTENSITY_CAP,
  intensityLevel,
  type MOVEMENT_PATTERNS,
} from '@/lib/exercise-meta';
import type { SlotKey } from '@/lib/report/theme';

/**
 * 하루 일정 안에서 운동을 어떤 차례로 하는가(2026-10-04).
 *
 * 사용자분: "운동 강도가 뒤죽박죽이다 — 처음에 강도 높은 운동이 나왔다가 다음엔 낮은 게 나온다. 운동 순서는 굉장히 중요하다."
 * 예전에는 구간(가동성 · 본운동 · 코어 …) 안의 차례가 고른 차례 그대로였다. 고르는 차례는 '오래 안 한 운동 먼저'라는
 * 돌려쓰기 규칙(theme.ts 의 orderCandidates)이라 강도 · 종류와 상관없이 섞였다. 고르는 일과 하는 차례는 다른 일이라
 * 여기서 따로 정한다 — 무엇을 고르는지는 바꾸지 않는다.
 *
 * 근거(NSCA 의 운동 순서 지침 · 운동 순서 연구들의 공통 결론): 신경을 가장 많이 쓰는 운동을 몸이 새것일 때 먼저 한다 —
 * 파워(점프 · 메디신볼 던지기) → 큰 근육을 여럿 쓰는 무거운 운동 → 한 근육만 쓰는 보조 운동. 뒤에 둔 운동일수록 할 수
 * 있는 횟수 · 힘이 떨어지고, 지친 채 빠르거나 무거운 운동을 하면 자세가 무너진다.
 * 준비(가동성 · 회복날의 가벼운 유산소)는 거꾸로 가벼운 것부터 점점 활발하게 — 몸을 데워 가는 차례다.
 *
 * 처음 판(같은 날)은 '종류(양발 · 한쪽씩 · 보조) 먼저, 강도는 그다음'이었다. 검토에서 실제 일정 120개를 돌려 보니 근력
 * 날의 절반(58개)에서 강도가 오르내렸다 — 덤벨 프론트 스쿼트(높음) → 밴드 굿모닝(낮음) → 싱글렉 스쿼트(중간)처럼, 계열
 * 이름만 큰 운동인 가벼운 드릴이 무거운 운동 사이에 끼었다. 그래서 본 운동 안에서는 강도를 먼저 보고, 가벼운 드릴은
 * 보조로 돌렸다(오르내림 58 → 3일). 사용자분이 고른 판이다.
 *
 * 파워끼리는 가벼운 것부터다(사용자분 2026-10-04) — 스냅다운 · 포고 홉 같은 착지 · 가벼운 홉으로 시작해 박스 점프 · 뎁스
 * 드롭으로 올라간다. 착지를 먼저 익히고 몸이 데워진 뒤 큰 점프를 하는 현장 관행이다(논문이 정한 차례는 아니다 — NSCA 는
 * '지치기 전에, 세션 앞쪽'까지만 분명히 말한다).
 *
 * '권하지 않음'(그날 몸 상태로는 권하지 않는 운동) 표시는 차례에 넣지 않는다 — 규칙 하나로 둔다(사용자분 2026-10-04).
 * 같은 칸 · 같은 단계끼리는 들어온 차례를 지킨다(정렬이 안정적이다) — 그래야 같은 일정이 열 때마다 같은 차례다.
 */

/** 차례를 정하는 데 보는 것 — 라이브러리 운동이면 다 있다 */
export type OrderableExercise = {
  id?: string;
  category: string;
  intensity: string;
  movementPattern?: string | null;
  /** 한쪽씩 하는 운동인가(싱글렉 RDL · 한팔 로우처럼 계열 이름은 양발 운동과 같은 것) */
  perSide?: boolean | null;
};

type PatternName = (typeof MOVEMENT_PATTERNS)[number]['name'];

/** 큰 근육을 여럿 쓰는 두 발 · 두 팔 운동 — 본 운동의 중심 */
const BILATERAL_PATTERNS: readonly PatternName[] = ['스쿼트', '힌지', '밀기', '당기기'];
/** 한쪽씩 하거나 몸통을 버티는 여러 관절 운동 — 같은 강도면 양발 · 양팔 운동 다음 */
const UNILATERAL_PATTERNS: readonly PatternName[] = ['런지', '회전', '운반'];

const isPattern = (list: readonly PatternName[], p: string | null | undefined) =>
  p != null && (list as readonly string[]).includes(p);

/** '중간' — 이보다 가벼운 여러 관절 운동(막대 RDL · 밴드 굿모닝 · 밴드 풀 어파트)은 본 운동이 아니라 드릴로 본다 */
const WORK_MIN_LEVEL = INTENSITY_CAP.MODERATE;

/**
 * 본운동 안의 묶음(작을수록 먼저).
 *   0 파워 — 점프 · 메디신볼 던지기
 *   1 본 운동 — 스트렝스 중 여러 관절을 쓰는 '중간' 이상(스쿼트 · 힌지 · 밀기 · 당기기 · 런지 · 회전 · 운반)
 *   2 복합 보조 — 클로즈그립 벤치프레스와 낮은 강도의 여러 관절 드릴
 *   3 그 밖의 보조 운동
 *   4 고립 운동 — 이두·삼두 포함
 *   5 사용자가 본운동에 직접 더한 코어·모빌리티 등
 */
function mainGroup(ex: OrderableExercise): number {
  const role = dailyRole(ex.id)?.role;
  if (ex.category === '파워' || role === '파워') return 0;
  // 장비가 적어 가벼운 풀다운·푸시업이 본운동이라면 보조 운동보다 먼저 한다.
  if (role === '근력 본운동') return 1;
  if (role === '안정성 보조' || role === '등척성 보조' || role === '당기기 보조') return 2;
  const profile = movement(ex.id);
  if (profile.compoundArm) return 2;
  if (!ex.category.endsWith('스트렝스')) return 5;
  if (profile.arm || ex.movementPattern === '고립') return 4;
  // 45° 백 익스텐션처럼 계열은 힌지여도 하체 보조로 등록된 운동은 뒤에 둔다.
  if (role === '하체 보조') return 3;
  const multiJoint =
    isPattern(BILATERAL_PATTERNS, ex.movementPattern) ||
    isPattern(UNILATERAL_PATTERNS, ex.movementPattern);
  if (
    multiJoint &&
    intensityLevel(ex.intensity) >= WORK_MIN_LEVEL
  ) {
    return 1;
  }
  return multiJoint ? 2 : 3;
}

/** 같은 강도의 본 운동끼리 — 양발 · 양팔(0)이 한쪽씩(1)보다 먼저 */
function sideRank(ex: OrderableExercise): number {
  return ex.perSide || isPattern(UNILATERAL_PATTERNS, ex.movementPattern) ? 1 : 0;
}

/** 가벼운 것부터 점점 활발하게 — 몸을 데우는 구간 */
const WARMING_SLOTS: readonly SlotKey[] = ['cardio', 'mobility'];

/**
 * 한 구간 안의 차례.
 *   가동성 · 유산소       강도 낮은 것 → 높은 것
 *   본운동                파워(가벼운 것 → 센 것) → 본 운동(센 것 → 가벼운 것, 같으면 양발 먼저) → 보조(센 것 → 가벼운 것)
 *   코어 · 보강 · 암케어  강도 높은 것 먼저
 *
 * 항목이 운동 그 자체면 exerciseOf 를 생략한다 — 다른 모양이면 꼭 넘긴다(넘기지 않으면 컴파일이 막는다).
 */
export function orderWithinSlot<T extends OrderableExercise>(
  slot: SlotKey,
  items: readonly T[]
): T[];
export function orderWithinSlot<T>(
  slot: SlotKey,
  items: readonly T[],
  exerciseOf: (item: T) => OrderableExercise
): T[];
export function orderWithinSlot<T>(
  slot: SlotKey,
  items: readonly T[],
  exerciseOf?: (item: T) => OrderableExercise
): T[] {
  /* 생략할 수 있는 것은 위의 첫 꼴(T 가 운동)뿐이다 */
  const of = exerciseOf ?? ((item: T) => item as unknown as OrderableExercise);
  const warming = WARMING_SLOTS.includes(slot);
  const ranked = items.map((item, i) => {
    const ex = of(item);
    return {
      item,
      i,
      group: mainGroup(ex),
      seat: dailyRole(ex.id)?.slot,
      family: movement(ex.id).family,
      technical: movement(ex.id).technical ? 1 : 0,
      side: sideRank(ex),
      level: intensityLevel(ex.intensity),
    };
  });
  ranked.sort((a, b) => {
    if (warming) return a.level - b.level || a.i - b.i;
    if (slot === 'main') {
      if (a.group !== b.group) return a.group - b.group;
      if (a.group === 0) return a.level - b.level || b.technical - a.technical || a.i - b.i;
      if (a.group === 4 && a.seat !== b.seat) {
        if (a.seat === '측면 어깨') return -1;
        if (b.seat === '측면 어깨') return 1;
      }
      return b.level - a.level || (a.group === 1 ? a.side - b.side : 0) || a.i - b.i;
    }
    return b.level - a.level || a.i - b.i;
  });
  // 강도가 같은 평벤치와 인클라인만 묶는다. 높은 강도의 프레스를 뒤로 밀지 않는다.
  // 이미 정렬된 목록에 다시 적용해도 결과가 달라지지 않아야 한다.
  if (slot === 'main') {
    const flat = ranked.find(x => x.family === '평벤치' && x.group === 1);
    const incline = ranked.find(x => x.seat === '경사 밀기' && x.group === 1);
    if (flat && incline && flat.level === incline.level) {
      const first = ranked.findIndex(x => x === flat || x === incline ||
        (x.group === 1 && x.level === flat.level && (x.seat === '수직 밀기' || x.seat === '대각선 밀기')));
      const rest = ranked.filter(x => x !== flat && x !== incline);
      rest.splice(first, 0, flat, incline);
      return rest.map(r => r.item);
    }
  }
  return ranked.map((r) => r.item);
}

/**
 * 일정 전체의 차례 — 구간 차례(slotOrder) 다음 구간 안의 차례(orderWithinSlot).
 *
 * 일정 화면 · 운동 시작(freezePlan)이 같은 것을 쓴다. 이미 만들어 저장해 둔 일정도 열 때 이 차례로 보인다
 * (저장된 것은 고른 차례 그대로라). 운동을 시작한 뒤의 목록은 그때 찍어 둔 차례다 — 운동 중에 바꾼 차례를 지킨다.
 */
export function orderSession<T extends { slot: SlotKey; ex: OrderableExercise }>(
  items: readonly T[],
  slotOrder: readonly SlotKey[],
  picks?: readonly { exerciseId: string; coachOrder?: number }[]
): T[] {
  const rank = (slot: SlotKey) => {
    const i = slotOrder.indexOf(slot);
    return i < 0 ? slotOrder.length : i;
  };
  const slots = [...new Set(items.map((it) => it.slot))].sort(
    (a, b) => rank(a) - rank(b)
  );
  // A later edit can remove exercises. Only permute remaining ranked
  // positions inside each block. Unranked items keep the generator's order.
  const ranks = new Map<string, number>();
  for (const p of picks ?? []) {
    if (typeof p.coachOrder === 'number' && Number.isSafeInteger(p.coachOrder) && p.coachOrder >= 0)
      ranks.set(p.exerciseId, p.coachOrder);
  }
  return slots.flatMap((slot) => {
    const ordered = orderWithinSlot(
      slot,
      items.filter((it) => it.slot === slot),
      (it) => it.ex
    );
    if (!ranks.size) return ordered;
    const ranked = ordered.filter((r) => r.ex.id && ranks.has(r.ex.id));
    ranked.sort((a, b) => ranks.get(a.ex.id!)! - ranks.get(b.ex.id!)!);
    let i = 0;
    return ordered.map((r) => r.ex.id && ranks.has(r.ex.id) ? ranked[i++] : r);
  });
}
