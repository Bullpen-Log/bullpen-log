/**
 * S 에서 자라는 코치 창(2026-12-07 R4) — 순수 계산. RN 없이 node 시험(scripts/native-coach-dock-selftest.mts)이 그대로 읽는다.
 *
 * 왜 직접 그리나: iOS 기본 시트(formSheet)에 expo-router Link.AppleZoom(UIKit 확대 전환)을 붙여 시뮬레이터(iPhone 18 Pro · iOS 27.2)에서 보니
 * 닫힐 때는 S 로 줄어들었지만 열릴 때는 움직임 없이 한 장면에 다 떠 있었고(확대 전환이 창을 띄운 뒤에야 붙는다), 미리 붙여 두면(prefetch) 창이 저절로
 * 닫혔다. 그래서 코치 창을 투명 창(transparentModal · 기본 움직임 없음) 위에 한 장으로 그리고, 그 한 장이 S 자리에서 자라 창이 되고 닫힐 때 S 로
 * 돌아간다. 대화 화면(app/coach-chat.tsx)은 이 한 장 안에 한 번만 붙는다.
 *
 * 좌표는 창(window) 왼쪽 위 기준 pt.
 */
import { DOCK } from '~/coach/dock-model';
import { COACH_COMPACT } from '~/coach/chat-size';

export type Rect = { x: number; y: number; width: number; height: number };
export type Insets = { top: number; bottom: number; left: number; right: number };
export type SheetRect = Rect & { radius: number };

export const COACH_SURFACE = {
  /** 낮은 창 · 높은 창의 둥글기 */
  radius: 30,
  /** 낮은 창은 화면 가장자리에서 띄운다(iOS 26 이후 낮은 시트처럼) — 양옆 · 바닥 */
  side: 8,
  bottom: 8,
  /** 안전 영역과 높은 창 사이의 여백. 낮은 창의 기본 높이도 같은 기준으로 계산한다. */
  topGap: 8,
  /*
   * 열림(약 420~440ms) — 한 장이 S 에서 자라 목표에 닿는 용수철. 감쇠비 약 0.87 이라 자라는 쪽(위 · 왼쪽)으로 조금(0.4%, 낮은 창에서 약 2pt) 넘었다가 선다
   *   (작은 방향 정착). 처음 고른 230/25 는 시뮬레이터 녹화에서 약 200ms 만에 다 열려 무엇이 어디서 자라는지 읽히지 않았다.
   * 닫힘(380ms) — 지금 모양에서 지금 S 자리로 곧게(처음 340 은 녹화에서 약 240ms 로 보였다).
   */
  openSpring: { stiffness: 120, damping: 19, mass: 1 },
  closeMs: 380,
  /** S 가 없을 때(코치 탭 · 딥링크 · 알림) — 바닥에서 올라오고 내려가는 보통 시트 움직임 */
  plainOpenMs: 380,
  plainCloseMs: 300,
  /** 움직임 줄이기 — 짧게 옅어지기만 */
  reducedMs: 160,
  /** 열림 진행 t 에서 내용이 읽히기 시작해 다 보이는 구간 — 판이 먼저 열리고 내용이 뒤따른다 */
  contentIn: [0.5, 0.92] as const,
  /** 열림 진행 t 에서 S 그림이 판에 녹아드는 구간 */
  markOut: [0, 0.24] as const,
  /** 닫힘 진행 u 에서 내용이 먼저 빠지는 구간 · S 그림이 다시 서는 구간 */
  contentOut: [0, 0.32] as const,
  markIn: [0.62, 0.96] as const,
  /** 뒤 화면 어둡게 — 낮은 창 · 높은 창 */
  dim: { compact: 0.24, full: 0.38 },
  /** 끌어 내려 닫기 — 이만큼 내리거나 이 빠르기로 놓으면 닫는다 */
  dismissDistance: 110,
  dismissVelocity: 900,
  /** 높이를 바꾸는 빠르기 */
  snapVelocity: 500,
  /** S 를 누른 뒤 이 안에 창이 붙어야 그 S 에서 자란다(늦으면 보통 시트) */
  launchTtlMs: 2000,
} as const;

/** a..b 구간을 0..1 로(밖은 잘라냄) */
export function band(t: number, a: number, b: number): number {
  'worklet';
  if (b === a) return t >= b ? 1 : 0;
  const v = (t - a) / (b - a);
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export const lerp = (from: number, to: number, t: number): number => {
  'worklet';
  return from + (to - from) * t;
};

/**
 * 창 자리. 두 높이 모두 시트 — 양옆 · 바닥에서 8pt 띄운다(커질 때 바닥 기준이 그대로라 같은 판이 위로만 자란다).
 * 'full' 은 안전 영역 아래 8pt를 남기고, 'compact' 는 (시계 자리 + 8) 밑 높이의 48%.
 * 자판(kb)이 올라오면 낮은 창은 자판 위로 통째로 올라가고(넘치면 위에서 잘려 임시로 맞추고 자판이 내리면 돌아온다), 높은 창은 바닥만 자판 위로 줄어든다.
 */
export function coachSheetRect(size: 'compact' | 'full', win: { width: number; height: number }, inset: Insets, kb = 0): SheetRect {
  'worklet';
  const x = inset.left + COACH_SURFACE.side;
  const width = Math.max(0, win.width - x - inset.right - COACH_SURFACE.side);
  const lift = Math.max(COACH_SURFACE.bottom, kb + (kb > 0 ? COACH_SURFACE.bottom : 0));
  const fullTop = inset.top + COACH_SURFACE.topGap;
  if (size === 'full') return { x, y: fullTop, width, height: Math.max(0, win.height - lift - fullTop), radius: COACH_SURFACE.radius };
  const height = Math.round((win.height - fullTop) * COACH_COMPACT);
  const y = Math.max(fullTop, win.height - lift - height);
  return { x, y, width, height: Math.max(0, Math.min(height, win.height - lift - y)), radius: COACH_SURFACE.radius };
}

/** 대화 목록 서랍 너비(12-09) — 창의 약 84%(넓어도 440pt), 오른쪽에 흐린 대화가 비칠 자리(44pt 이상)를 남긴다 */
export function listPanelWidth(sheetWidth: number): number {
  'worklet';
  return Math.max(0, Math.min(440, Math.round(sheetWidth * 0.84), sheetWidth - 44));
}

/** 낮은 창(d 0) ↔ 높은 창(d 1) 사이 — 끌어 올리고 내리는 동안 */
export function sheetBetween(d: number, compact: SheetRect, full: SheetRect): SheetRect {
  'worklet';
  const progress = Math.max(0, Math.min(1, d));
  // 고무줄은 남은 틈의 절반까지만 늘어난다. 창의 바닥과 눌러 잡은 내용은 함께 움직인다.
  const travel = Math.max(0, d - 1) * Math.max(0, compact.y - full.y);
  const limit = COACH_SURFACE.topGap / 2;
  const stretch = limit * travel / (limit + travel);
  return {
    x: lerp(compact.x, full.x, progress),
    y: lerp(compact.y, full.y, progress) - stretch,
    width: lerp(compact.width, full.width, progress),
    height: lerp(compact.height, full.height, progress) + stretch,
    radius: lerp(compact.radius, full.radius, progress),
  };
}

/**
 * 한 장의 모양 — t 0 = from(S 동그라미), 1 = to(창). 용수철이 1 을 조금 넘으면 그대로 넘어가(자라는 쪽으로) 작은 정착이 보인다.
 * 둥글기는 동그라미(지름의 절반)에서 창 둥글기로, 늘 짧은 변의 절반을 넘지 않는다(늘 둥근 한 장).
 */
export function surfaceRect(t: number, from: Rect, to: SheetRect, safeTop = 0): SheetRect {
  'worklet';
  const width = Math.max(1, lerp(from.width, to.width, t));
  const top = lerp(from.y, to.y, t);
  const y = Math.max(safeTop, top);
  const height = Math.max(1, lerp(from.height, to.height, t) - (y - top));
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  const radius = Math.min(lerp(Math.min(from.width, from.height) / 2, to.radius, c), Math.min(width, height) / 2);
  return { x: lerp(from.x, to.x, t), y, width, height, radius };
}

/** 열림 진행 t 의 내용 — 판이 먼저 열리고, 읽히는 크기로 옅게 들어온다(작게 시작하되 0.96 밑으로는 줄이지 않는다) */
export function contentOnOpen(t: number): { opacity: number; scale: number } {
  'worklet';
  const k = band(t, COACH_SURFACE.contentIn[0], COACH_SURFACE.contentIn[1]);
  return { opacity: k, scale: lerp(0.965, 1, k) };
}

/** 닫힘 진행 u 의 내용 — 줄어들기 시작하면서 먼저 빠진다 */
export function contentOnClose(u: number): { opacity: number; scale: number } {
  'worklet';
  const k = 1 - band(u, COACH_SURFACE.contentOut[0], COACH_SURFACE.contentOut[1]);
  return { opacity: k, scale: lerp(0.965, 1, k) };
}

/** S 그림(판 위에 S 자리 그대로) — 열릴 때는 판이 자라며 녹아들고, 닫힐 때는 판이 S 에 닿기 전에 다시 선다 */
export const markOnOpen = (t: number): number => {
  'worklet';
  return 1 - band(t, COACH_SURFACE.markOut[0], COACH_SURFACE.markOut[1]);
};
export const markOnClose = (u: number): number => {
  'worklet';
  return band(u, COACH_SURFACE.markIn[0], COACH_SURFACE.markIn[1]);
};

/** 하단 버튼과 같은 원본 크기로 그린 뒤, 실제 원의 중심을 기준으로 확대 · 축소한다. */
export function surfaceMarkStyle(at: Rect | null, closing: boolean, progress: number) {
  'worklet';
  if (!at) return { opacity: 0, left: -100, top: -100, transform: [{ scale: 1 }] };
  const base = DOCK.barHeight;
  return {
    opacity: closing ? markOnClose(progress) : markOnOpen(progress),
    left: at.x + (at.width - base) / 2,
    top: at.y + (at.height - base) / 2,
    transform: [{ scale: at.width / base }],
  };
}

/** S 가 없을 때 판이 오가는 자리 — 창과 같은 크기로 화면 밑 */
export const belowScreen = (to: Rect, winHeight: number): Rect => ({ x: to.x, y: winHeight + 8, width: to.width, height: to.height });

/*
 * 끌기(손가락을 따라간다). d = 낮음(0) ~ 높음(1), drop = 가장 낮은 높이에서 더 내린 거리(닫기 쪽, pt).
 * - 낮게 열 수 있는 창: 위로 끌면 높아지고(1 을 넘으면 고무줄), 낮음 밑으로 끌면 그만큼 내려간다.
 * - 높게만 여는 창: 위로는 고무줄, 아래로 끈 만큼 내려간다.
 */
export function dragSheet(dy: number, startD: number, compactAllowed: boolean, span: number): { d: number; drop: number } {
  'worklet';
  if (compactAllowed && span > 0) {
    const raw = startD - dy / span;
    if (raw >= 0) return { d: raw > 1 ? 1 + (raw - 1) * 0.12 : raw, drop: 0 };
    return { d: 0, drop: dy - startD * span };
  }
  if (dy >= 0) return { d: 1, drop: dy };
  return { d: 1 + (span > 0 ? (-dy / span) * 0.12 : 0), drop: 0 };
}

export type SheetRelease = { kind: 'close' } | { kind: 'snap'; d: 0 | 1 };

/** 손을 놓을 때 — 닫기, 또는 가까운(빠르기를 따라) 높이로 돌아간다. 닫지 않으면 늘 같은 창 그대로(쓰던 글 · 굴린 자리 · 자판) */
export function releaseSheet(d: number, drop: number, vy: number, compactAllowed: boolean): SheetRelease {
  'worklet';
  if (drop > COACH_SURFACE.dismissDistance || (drop > 4 && vy > COACH_SURFACE.dismissVelocity)) return { kind: 'close' };
  if (!compactAllowed) return { kind: 'snap', d: 1 };
  if (drop > 0) return { kind: 'snap', d: 0 };
  if (vy < -COACH_SURFACE.snapVelocity) return { kind: 'snap', d: 1 };
  if (vy > COACH_SURFACE.snapVelocity) return { kind: 'snap', d: 0 };
  return { kind: 'snap', d: d >= 0.5 ? 1 : 0 };
}

/** 뒤 화면 어둡기 — 창 높이를 따라, 끌어 내리는 만큼 옅어진다 */
export function dimFor(d: number, drop: number, span: number): number {
  'worklet';
  const base = lerp(COACH_SURFACE.dim.compact, COACH_SURFACE.dim.full, d < 0 ? 0 : d > 1 ? 1 : d);
  return base * (1 - band(drop, 0, Math.max(1, span)));
}

/*
 * S 를 누른 순간의 자리 — 코치 버튼(dock.tsx)이 적고, 창이 붙을 때 한 번 읽는다. 오래됐거나(늦게 붙음) 이미 읽었으면 없다(보통 시트).
 * 닫힐 때의 자리는 다시 묻는다(coachSourceNow — 그사이 돌렸거나 화면 자리가 바뀌었을 수 있다).
 */
let launch: { rect: Rect; at: number } | null = null;
export function noteCoachLaunch(rect: Rect, now: number): void {
  launch = { rect, at: now };
}
export function takeCoachLaunch(now: number): Rect | null {
  const l = launch;
  launch = null;
  return l && now - l.at >= 0 && now - l.at <= COACH_SURFACE.launchTtlMs ? l.rect : null;
}

let sourceProvider: (() => Rect | null) | null = null;
/** 코치 버튼이 지금 보이는 S 자리를 알려 주는 길을 둔다(떼는 함수를 돌려준다) */
export function setCoachSourceProvider(fn: () => Rect | null): () => void {
  sourceProvider = fn;
  return () => {
    if (sourceProvider === fn) sourceProvider = null;
  };
}
/** 지금 보이는 S 자리 — 버튼이 숨었거나 없으면 null */
export const coachSourceNow = (): Rect | null => sourceProvider?.() ?? null;

/** 창이 S 로 돌아와 닿았다 — 버튼이 한 번 받아 주고(눌림 · 되튐) 선다 */
const receivers = new Set<() => void>();
export function onCoachReceived(f: () => void): () => void {
  receivers.add(f);
  return () => void receivers.delete(f);
}
export function coachReceived(): void {
  receivers.forEach((f) => f());
}

/** 두 칸이 겹치나 · 안에 드나(시험용) */
export const rectContains = (outer: Rect, inner: Rect, slop = 0.5): boolean =>
  inner.x >= outer.x - slop && inner.y >= outer.y - slop && inner.x + inner.width <= outer.x + outer.width + slop && inner.y + inner.height <= outer.y + outer.height + slop;

/**
 * 창 끌기의 주인(12-09 R3) — 낮은 창은 손잡이 · 머리에서 시작한 끌기만 창을 움직인다(본문 끌기는 대화만 굴린다: 아래로 120pt 끌어도 · 빠르게 튕겨도).
 * 높은 창은 머리 또는 대화가 맨 위일 때 아래로 끄는 것만.
 */
export function sheetDragOwner(g: { header: boolean; detent: number; scroll: number; dy: number }): boolean {
  'worklet';
  if (g.header) return true;
  if (g.detent < 1) return false;
  return g.scroll <= 0.5 && g.dy >= 0;
}

/** 목록 뒤 대화 덮개 — 보통은 흐림 + 옅은 어둠, 투명도 줄이기 · 대비 높이기 · 흐림 없음은 완전히 불투명(밑의 글 · 단추가 비치지 않게) */
export const drawerVeilFor = (quiet: boolean): { blur: boolean; alpha: number } => (quiet ? { blur: false, alpha: 1 } : { blur: true, alpha: 0.32 });

/** 위 띠(뒤 화면)의 어둠 — 흐림을 못 쓰면 높은 창일수록 읽히지 않을 만큼(0.92) 어둡게 */
export function hostDimFor(dim: number, d: number, blurOn: boolean): number {
  'worklet';
  if (blurOn) return dim;
  const k = d < 0 ? 0 : d > 1 ? 1 : d;
  return dim + (0.92 - dim) * k;
}
