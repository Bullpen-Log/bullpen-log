/**
 * 기록 캘린더 검색 유리 — 닫힌 [돋보기 | 통계] 묶음 한 장이 왼쪽으로 늘어나 달 이름 자리를 덮고, 다 늘어난 뒤에야 돋보기 쪽에서
 * 작은 틈이 벌어져 [검색 칸] [닫기 | 통계] 두 장이 된다. 닫기는 같은 길을 거꾸로(틈이 먼저 닫히고 한 장이 묶음 폭으로 줄어든다).
 * 움직임은 진행 값 하나(0 닫힘 … 1 열림)로만 정해진다 — 빨리 여러 번 눌러도 지금 장면에서 방향만 바뀐다.
 * 오른쪽 끝 · 가운데 줄 · 높이는 늘 그대로(움츠림 · 위아래 출렁임 · 높이 튐 없음).
 *
 * 'liquid'(iOS 리퀴드 글라스): 두 조각을 유리 묶음(GlassContainer) 안에 두어 겹치거나 가까운 동안 하나로 녹게 한다 — 펴지는 동안
 *   왼쪽 조각의 오른쪽 끝을 묶음의 왼쪽 원 안에 묻어 두므로 보이는 모양은 늘 한 장, 잇는 자리에 테두리가 두 겹으로 보이지 않는다.
 * 'flat'(유리 없음 · 투명도 줄이기): 녹지 않으니 펴지는 동안은 한 장을 그리고, 틈이 벌어질 때 두 장으로 갈아 끼운다(겹친 테두리 없음).
 */

/** 진행 값에서 왼쪽 끝이 다 간 자리 — 그 뒤 나머지가 틈을 벌린다 */
export const SPLIT_AT = 0.7;
/** 끝까지 여는 데(진행 0 → 1) · 끝까지 닫는 데 걸리는 시간 */
export const OPEN_MS = 380;
export const CLOSE_MS = 340;

export type SearchGlassGeo = {
  /** 도구 줄 안쪽 왼쪽 끝(검색 칸이 닿는 자리) */
  start: number;
  /** 닫힌 묶음 유리의 왼쪽 x · 폭(오른쪽 끝 = pairX + pairW, 늘 고정) */
  pairX: number;
  pairW: number;
  /** 보이는 유리의 가운데 줄 · 높이(늘 고정) */
  centerY: number;
  height: number;
  /** 다 열렸을 때 검색 칸과 묶음 사이 틈 */
  gap: number;
};
export type GlassMode = 'liquid' | 'flat';
export type GlassSpan = { x: number; width: number };
export type SearchGlassFrame = {
  top: number;
  height: number;
  /** 왼쪽 조각(검색 칸이 될 유리) · 오른쪽 조각(닫힌 묶음 그대로) · 한 장(flat 의 펴지는 동안) */
  left: GlassSpan;
  right: GlassSpan;
  single: GlassSpan;
  /** 보이는 틈(0 이면 이어져 있다) */
  gap: number;
  /** 달 이름 · 검색 칸 안(돋보기 · '기록 검색') */
  leadingOpacity: number;
  contentOpacity: number;
  /** flat 에서만 쓴다 — 한 장 · 두 장의 보임(합 1). liquid 는 늘 두 조각(0 · 1) */
  singleOpacity: number;
  splitOpacity: number;
};

const clamp01 = (v: number) => {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
};
/** 펴지기 — 천천히 떠나 끝에서 멈춘다(끝에서 속도 0 이라 틈이 벌어지기 전에 왼쪽 끝이 완전히 선다) */
const easeInOut = (t: number) => {
  'worklet';
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** 틈 — 바로 벌어지기 시작해 부드럽게 멈춘다 */
const easeOut = (t: number) => {
  'worklet';
  return 1 - Math.pow(1 - t, 3);
};

export function searchGlassFrame(p: number, geo: SearchGlassGeo, mode: GlassMode): SearchGlassFrame {
  'worklet';
  const e = clamp01(p / SPLIT_AT);
  const s = clamp01((p - SPLIT_AT) / (1 - SPLIT_AT));
  const leftEdge = geo.pairX + (geo.start - geo.pairX) * easeInOut(e);
  const right = { x: geo.pairX, width: geo.pairW };
  const single = { x: leftEdge, width: geo.pairX + geo.pairW - leftEdge };
  /* liquid: 쉬는 동안 왼쪽 조각은 묶음의 왼쪽 원(지름 = 높이)과 겹친다 → 틈은 겹침이 다 빠진 뒤에야 생긴다 */
  const overlap = mode === 'liquid' ? geo.height : 0;
  const leftRight = geo.pairX + overlap - (overlap + geo.gap) * easeOut(s);
  const left = { x: leftEdge, width: Math.max(0, leftRight - leftEdge) };
  const splitOpacity = mode === 'liquid' ? 1 : easeOut(s);
  return {
    top: geo.centerY - geo.height / 2,
    height: geo.height,
    left,
    right,
    single,
    gap: Math.max(0, geo.pairX - leftRight),
    leadingOpacity: 1 - clamp01(e * 1.6),
    contentOpacity: clamp01((s - 0.35) / 0.65),
    singleOpacity: 1 - splitOpacity,
    splitOpacity,
  };
}

/**
 * 돋보기 ↔ 닫기(X) — 같은 진행 값으로 같은 자리에서 겹쳐 바꾼다(아이콘을 새로 붙이지 않아 한 장면도 비지 않는다).
 * 여는 처음에 X 가 되고, 닫을 때는 마지막에 돋보기로 돌아온다
 */
export function closeIconOpacity(p: number): number {
  'worklet';
  return clamp01(p / 0.2);
}

/** 다 열린 검색 칸의 자리(누르는 자리 · 글 상자) */
export function fieldRect(geo: SearchGlassGeo): GlassSpan {
  return { x: geo.start, width: Math.max(0, geo.pairX - geo.gap - geo.start) };
}

/** 보이는 모양의 왼쪽 · 오른쪽 끝(두 조각을 합친 것) */
export function unionSpan(f: SearchGlassFrame): { from: number; to: number } {
  return { from: Math.min(f.left.x, f.right.x), to: Math.max(f.left.x + f.left.width, f.right.x + f.right.width) };
}

/** 두 조각이 이어져 한 장으로 보이나(틈 없음 · 왼쪽 조각이 오른쪽 조각에 닿거나 겹침) */
export function connected(f: SearchGlassFrame): boolean {
  return f.gap === 0 && f.left.x + f.left.width >= f.right.x;
}

/** 남은 거리만큼만 — 중간에 거꾸로 돌리면 그 장면에서 이어 간다. 움직임 줄이기면 바로 끝 모양 */
export function durationFor(from: number, to: number, reduceMotion = false): number {
  if (reduceMotion) return 0;
  return Math.round((to > from ? OPEN_MS : CLOSE_MS) * Math.abs(to - from));
}

/** 다 열린 뒤의 초점 — 그 열기의 차례가 아직 지금이고, 열려 있고, 탭이 보이고, 캘린더일 때만(늦은 콜백이 자판을 다시 열지 않게) */
export function mayFocus(gen: number, now: { gen: number; open: boolean; active: boolean; searchable: boolean }): boolean {
  return gen === now.gen && now.open && now.active && now.searchable;
}
