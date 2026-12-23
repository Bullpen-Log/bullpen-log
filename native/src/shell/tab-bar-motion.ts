/** App Store 참고 영상: 평상시 52pt 선택판, 잡으면 약 1.2 x 1.5배 유리 렌즈. */
export const TAB_MOTION = {
  height: 52,
  pillPadding: 4,
  // The 60pt row paints a 56pt bar, matching the Coach button.
  iconBarGlassInsetY: 2,
  iconGlassInsetY: 5,
  compactMinScale: 0.96,
  bottomRaise: 4,
  compactSpring: { stiffness: 205, damping: 28, mass: 1 },
  followSpring: { stiffness: 600, damping: 41, mass: 0.75 },
  dragThreshold: 6,
  liftDuration: 140,
  liftX: 0.22,
  liftY: 0.46,
  releaseMargin: 32,
  acknowledgeMs: 1800,
  positionSpring: { stiffness: 340, damping: 32, mass: 1 },
  releaseSpring: { stiffness: 325, damping: 30, mass: 1 },
  liftSpring: { stiffness: 340, damping: 31, mass: 1 },
} as const;

/** row의 좌표다. 바깥 알약의 padding을 다시 빼면 끝 칸에서 어긋난다. */
export function tabIndexAt(x: number, cell: number, count: number): number {
  'worklet';
  if (!Number.isFinite(x) || cell <= 0 || count <= 0) return -1;
  return Math.max(0, Math.min(count - 1, Math.floor(x / cell)));
}

/** 손가락을 댄 자리와 칸 중심의 차이를 보존해서, 끌기 시작할 때 렌즈가 튀지 않는다. */
export function tabDragPosition(x: number, grabOffset: number, cell: number, count: number): number {
  'worklet';
  if (!Number.isFinite(x) || cell <= 0 || count <= 0) return 0;
  const raw = (x - grabOffset) / cell - 0.5;
  const clamped = Math.max(0, Math.min(count - 1, raw));
  // 양 끝에서는 조금만 늘어나며 저항한다. 아무리 멀리 끌어도 0.2칸을 넘지 않는다.
  const extra = raw - clamped;
  return clamped + (extra / (1 + Math.abs(extra) * 5)) * 0.8;
}

/** 크게 벗어나 놓거나 제스처가 취소되면 화면을 바꾸지 않는다. */
export function tabReleaseIndex(x: number, y: number, position: number, cell: number, count: number, height: number = TAB_MOTION.height): number {
  'worklet';
  const margin = TAB_MOTION.releaseMargin;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(position) || cell <= 0 || count <= 0) return -1;
  /* height = the touch surface actually under the finger (the Sinker rail is 62 pt, or less when compact) */
  if (x < -margin || x > cell * count + margin || y < -margin || y > height + margin) return -1;
  return Math.max(0, Math.min(count - 1, Math.round(position)));
}

/** Keep every compact icon at least 44 points wide, including the bar beside Coach. */
export function compactBarScale(cell: number): number {
  return Math.min(1, Math.max(TAB_MOTION.compactMinScale, 44 / Math.max(1, cell)));
}

/**
 * Sinker main icon-only rail and the Coach disc beside it (SINKER-TAB-GLASS r1, 2026-12-10).
 * Painted sizes, not layout rows. Labeled and sport bars keep TAB_MOTION.
 * - painted: rail height and Coach diameter at rest (reference recording: 186 px / 3 = 62 pt).
 * - pad: resting selection inset on all sides (54 pt selection = 87% of the rail).
 * - raise: no additional offset above the native tab baseline (63 px at 3x with a 34 pt home inset).
 * - compact: visible width and height ratio after scrolling down (clamped horizontally for 44 pt cells).
 * - hold: lifted lens size relative to the resting selection, and the quieter rail growth beside Coach.
 */
export const ICON_BAR = {
  painted: 62,
  pad: 4,
  raise: 0,
  coachGap: 8,
  compact: 0.88,
  compactGlyph: 24 / 26,
  minCell: 44,
  holdLiftX: 1.23,
  holdLiftY: 1.3,
  holdGrowLead: 7,
  holdGrowTrail: 2,
  // Reference held frame: rail 186 -> 194 px tall (about 2.7 pt).
  holdGrowY: 3,
  occlusionGap: 2,
} as const;

/**
 * Labeled Sinker rail (the four Pitch panes): a 26 pt glyph, a 2 pt gap and one 13 pt text line centered in the 62 pt rail.
 * Offsets from the rail midline, for the layers that stand in for the live rail during a swap or a fold.
 */
export const RAIL_LABEL = { icon: -7.5, text: 14, line: 13, size: 10.5 } as const;

/** Width the rail leaves for the Coach disc beside it (painted diameter plus visible gap). */
export const ICON_BAR_RESERVE = ICON_BAR.painted + ICON_BAR.coachGap;

/** Painted lower edge of the Sinker rail and Coach disc, measured from the window bottom. */
export function iconBarPaintedBottom(insetBottom: number): number {
  'worklet';
  return Math.max(insetBottom - 13, 12) + ICON_BAR.raise;
}

/** Content bottom padding under the Sinker rail. The raise is counted here once. */
export function iconBarOcclusion(insetBottom: number): number {
  return iconBarPaintedBottom(insetBottom) + ICON_BAR.painted + ICON_BAR.occlusionGap;
}

// The lifted UIKit rim extends up to 18pt past the rail. Only make room when it reaches Coach.
export function systemTabLiftOffset(gap: number, scale: number) {
  'worklet';
  return Math.max(0, 18 * scale + 4 - gap);
}

/** free: 0 = the Coach disc rests beside the rail, 1 = it moved into Lesson and the rail uses its space. */
export function systemTabLayout(line: number, count: number, beside: boolean, k: number, fold = 0, lift = 0, free = 0): IconBarLayout {
  'worklet';
  const full = Math.max(0, line - (beside ? ICON_BAR_RESERVE * (1 - free) : 0));
  const pitch = Math.max(1, full - 30) / Math.max(1, count);
  const compact = Math.min(1, Math.max(ICON_BAR.compact, ICON_BAR.minCell / pitch));
  const scrollScale = 1 + (compact - 1) * Math.max(0, Math.min(1, k));
  const margin = (full - full * scrollScale) / 2;
  const inset = beside ? (1 - free) * lift * systemTabLiftOffset(ICON_BAR.coachGap + margin, scrollScale) : 0;
  // Both UIKit and the return touch layer use this painted frame. Folding anchors at the right.
  // A pure translation clips the opposite rim during a last-tab hold. Limit left travel
  // to 4pt and absorb the rest uniformly, keeping the right edge clear of Coach.
  const travel = Math.min(4, inset);
  const scale = (scrollScale - (inset - travel) / Math.max(1, full)) * (1 - fold);
  return {
    railLeft: margin + full * scrollScale * fold - travel * (1 - fold),
    railWidth: full * scale,
    railHeight: ICON_BAR.painted * scale,
    discLeft: beside ? line - ICON_BAR.painted : line,
    discSize: beside ? ICON_BAR.painted : 0,
    pad: 15 * scale,
    cell: pitch * scale,
    selection: (ICON_BAR.painted - 2 * ICON_BAR.pad) * scale,
    glyph: (28 / 26) * scale,
    scaleX: scale,
    scaleY: scale,
  };
}

export type IconBarLayout = {
  /** Rail painted frame, relative to the line start (x) and the shared centerline (height). */
  railLeft: number;
  railWidth: number;
  railHeight: number;
  /** Coach disc painted frame on the same centerline (diameter 0 when Coach is not beside the rail). */
  discLeft: number;
  discSize: number;
  /** Selection inset, tab cell width and resting selection height. */
  pad: number;
  cell: number;
  selection: number;
  /** Uniform glyph scale for tab art. The Coach S never compacts. */
  glyph: number;
  /** Achieved width and height ratio of the rail. */
  scaleX: number;
  scaleY: number;
};

/** Horizontal compact ratio, clamped so every compact tab stays at least 44 pt wide. */
export function iconBarCompactX(railWidth: number, count: number): number {
  'worklet';
  if (railWidth <= 0 || count <= 0) return 1;
  const pad = ICON_BAR.pad * ICON_BAR.compact;
  const need = (count * ICON_BAR.minCell + 2 * pad) / railWidth;
  return Math.min(1, Math.max(ICON_BAR.compact, need));
}

/**
 * One shared geometry for the rail (shell/tab-bar.tsx) and the Coach disc (coach/dock.tsx).
 * line = row width that holds rail + gap + Coach; k = compact progress 0..1.
 * 축소할 때 하단바는 자기 중심에서 양쪽으로 줄고 코치는 자기 위치에 머문다.
 */
export function iconBarLayout(line: number, count: number, beside: boolean, k: number, free = 0): IconBarLayout {
  'worklet';
  const P = ICON_BAR.painted;
  const t = Math.max(0, Math.min(1, k));
  const scaleY = 1 + (ICON_BAR.compact - 1) * t;
  const railWidth0 = Math.max(0, beside ? line - ICON_BAR_RESERVE * (1 - free) : line);
  const scaleX = 1 + (iconBarCompactX(railWidth0, count) - 1) * t;
  const railWidth = railWidth0 * scaleX;
  const railHeight = P * scaleY;
  const discSize = beside ? P : 0;
  const discLeft = beside ? line - P : line;
  const railLeft = (railWidth0 - railWidth) / 2;
  const pad = ICON_BAR.pad * scaleY;
  const n = Math.max(1, count);
  return {
    railLeft,
    railWidth,
    railHeight,
    discLeft,
    discSize,
    pad,
    cell: Math.max(0, (railWidth - 2 * pad) / n),
    selection: railHeight - 2 * pad,
    glyph: 1 + (ICON_BAR.compactGlyph - 1) * t,
    scaleX,
    scaleY,
  };
}

/** Rail growth while a tab is held: mostly away from Coach so the visible gap stays at least 6 pt. */
export function iconBarHoldGrowth(lift: number) {
  'worklet';
  const l = Math.max(0, Math.min(1, lift));
  return { lead: ICON_BAR.holdGrowLead * l, trail: ICON_BAR.holdGrowTrail * l, y: ICON_BAR.holdGrowY * l };
}

/** Finger motion over the content. A negative vertical delta moves down the page. */
export function contentBarIntent(dx: number, dy: number, tapped: boolean): boolean | null {
  if (tapped && Math.hypot(dx, dy) <= 6) return true;
  if (Math.abs(dy) < 16 || Math.abs(dy) <= Math.abs(dx) * 1.25) return null;
  return dy < 0;
}

/**
 * Center of the held lens (width w) for a selection position. Beside Coach, the lens never gets closer than half the
 * visible gap (4 pt) to the Coach disc, even when the finger pushes past the last tab; the far end may overhang the rail
 * like the system tab bar does.
 */
export function iconBarLensCenter(g: IconBarLayout, position: number, w: number, beside: boolean, hasBack = false): number {
  'worklet';
  const cx = g.railLeft + g.pad + (position + 0.5) * g.cell;
  const center = hasBack ? Math.max(cx, w / 2 - ICON_BAR.coachGap / 2) : cx;
  if (!beside) return center;
  return Math.min(center, g.discLeft - ICON_BAR.coachGap / 2 - w / 2);
}

// UIKit's pressed glass already covers about a quarter of the compact-to-full
// distance (4 pt per edge on a 283 pt rail). Let the same spring finish it.
export function pitchHandoffCompact(compact: number, system: boolean, entering: boolean) {
  'worklet';
  return system && entering ? compact * 0.76 : compact;
}

/** Geometry of the temporary Pitch rail at the same size as its live counterpart. */
export function pitchSwapGeometry(width: number, count: number, system: boolean, compact: number, physicalDevice: boolean) {
  'worklet';
  const live = system ? systemTabLayout(width, count, false, compact) : iconBarLayout(width, count, false, compact);
  return {
    scaleX: live.scaleX,
    scaleY: live.scaleY,
    glyphSize: 26 * live.glyph,
    lensInset: system ? -10 : 0,
    // The captured iPhone and iOS Simulator use different artwork insets.
    // Keep these separate from the Coach return hit area in systemTabLayout.
    pad: system ? (physicalDevice ? 8.5 : 15) : live.pad / live.scaleX,
  };
}

export function pitchSwapBlend(from: ReturnType<typeof pitchSwapGeometry>, to: ReturnType<typeof pitchSwapGeometry>, progress: number) {
  'worklet';
  const weight = progress * progress * (3 - 2 * progress);
  return {
    pad: from.pad * (1 - weight) + to.pad * weight,
    scaleX: from.scaleX * (1 - weight) + to.scaleX * weight,
    scaleY: from.scaleY * (1 - weight) + to.scaleY * weight,
    glyphSize: from.glyphSize * (1 - weight) + to.glyphSize * weight,
    lensInset: from.lensInset * (1 - weight) + to.lensInset * weight,
  };
}

// Keep the four native items when possible, then fall back to the custom
// rail. Even on narrow phones the detached exit keeps a 44 pt target.
export function pitchLead(available: number) {
  'worklet';
  return Math.max(ICON_BAR.minCell + ICON_BAR.coachGap, Math.min(ICON_BAR_RESERVE, available - 220));
}

// The exit disc trails the rail edge and retracts before the rail closes.
export function pitchSplit(progress: number, entering: boolean) {
  'worklet';
  const t = entering ? progress : 1 - progress;
  const offset = t * t * (3 - 2 * t);
  return { offset, reveal: offset * offset };
}
