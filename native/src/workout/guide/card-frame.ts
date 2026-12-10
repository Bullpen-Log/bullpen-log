/**
 * 가이드 카드의 자리(FIRST-EXERCISE-GUIDE r1) — 순수 계산이라 기기 없이 시험한다(scripts/native-guide-frame-selftest.mts).
 *  - 쓸 수 있는 높이(안전 영역 · 자판 뺀)의 가운데. 카드가 그보다 크면 위에 붙이고 높이를 그만큼으로(박스만 굴러간다).
 *  - 자판이 오르면 자판 위 공간의 위에 붙인다(단추 줄이 자판에 가리지 않게).
 *  - 넓은 배치(영상 왼쪽 · 글 오른쪽)는 카드 폭이 넉넉하고 글씨가 크지 않을 때만. 좁거나 큰 글씨면 영상 위 · 글 아래.
 */
export const GUIDE_CARD_SIDE = 12;
export const GUIDE_CARD_MAX_WIDTH = 820;
export const GUIDE_ROOMY_WIDTH = 600;
export const GUIDE_ROOMY_FONT_SCALE = 1.3;
export const GUIDE_NARROW_WIDTH = 380;
const EDGE = 8;

export type GuideFrameInput = {
  rootW: number;
  rootH: number;
  insetTop: number;
  insetBottom: number;
  keyboard: number;
  /** 잰 카드 높이 — 아직 모르면 0 */
  cardH: number;
  fontScale: number;
};

export type GuideFrame = { top: number; left: number; width: number; maxHeight: number; roomy: boolean; narrow: boolean };

export function guideCardFrame(f: GuideFrameInput): GuideFrame {
  const width = Math.max(0, Math.min(f.rootW - GUIDE_CARD_SIDE * 2, GUIDE_CARD_MAX_WIDTH));
  const left = Math.max(GUIDE_CARD_SIDE, (f.rootW - width) / 2);
  const usableTop = f.insetTop + EDGE;
  const usableBottom = f.keyboard > 0 ? f.rootH - f.keyboard - EDGE : f.rootH - Math.max(f.insetBottom, EDGE);
  const maxHeight = Math.max(0, usableBottom - usableTop);
  const cardH = Math.min(Math.max(0, f.cardH), maxHeight);
  const top = f.keyboard > 0 ? usableTop : usableTop + Math.max(0, (maxHeight - cardH) / 2);
  return {
    top,
    left,
    width,
    maxHeight,
    roomy: width >= GUIDE_ROOMY_WIDTH && f.fontScale < GUIDE_ROOMY_FONT_SCALE,
    narrow: width > 0 && width < GUIDE_NARROW_WIDTH,
  };
}
