import { LESSON_DOCK } from '~/coach/dock-lesson';

/**
 * 레슨 본문의 자리(PITCH-LESSON-01 R2) — 순수 셈(시험 scripts/native-pitch-course-selftest.mts '본문 자리').
 *
 * R1 은 굴리는 본문을 창 바닥까지 깔고 질문 칸을 그 위에 띄운 뒤, 본문 끝에 여백만 두었다. 여백은 끝까지 굴렸을 때만 듣는다 — 그 전에는 줄이
 * 질문 칸 뒤 · 질문 칸과 하단바 사이로 비쳤다(GPT 08 측정: 본문 115~852, 질문 칸 698.7~755, 다섯째 고민 660.3~726.3, 고민 더보기 726.3~778.3).
 * R2 는 질문 칸이 쓰는 자리를 배치에서 비운다: 본문은 질문 칸 위(above)에서 끝나고, 그 아래(질문 칸 · 틈 · 하단바)에는 본문이 없다.
 * 자리는 잰 값으로 정한다 — 하단바가 덮는 높이(cover, 안전 영역 포함) · 잰 질문 칸 높이(여러 줄 · 큰 글씨 · 막힌 까닭) · 자판이 민 높이(lift).
 */
export const LESSON_SPACE = {
  /** 본문 끝과 질문 칸 사이 */
  above: 8,
  /** 본문 끝자락이 바탕색으로 흐려지는 높이 — 잘린 줄이 칼로 벤 듯 끊기지 않게 */
  fade: 20,
  /** 끝까지 굴렸을 때 마지막 줄과 흐려지는 끝자락 사이 */
  end: 4,
  /** 질문 칸이 없을 때 하단바 위 여백 — 다른 투구 칸과 같다 */
  plain: 24,
} as const;

export type LessonSpace = {
  /** 창 바닥에서 본문 끝까지 비워 둘 높이(자판이 없을 때) — 0 이면 본문이 창 바닥까지 */
  reserve: number;
  /** 굴리는 내용의 끝 여백 */
  pad: number;
  /** 본문 끝자락을 흐릴 높이 — 0 이면 흐리지 않는다 */
  fade: number;
};

/**
 * cover — 하단바가 창 바닥에서 덮는 높이, field — 잰 질문 칸 높이(질문 칸이 없으면 null: 레슨이 잠겼거나 이용 상태를 아직 못 읽음).
 * 질문 칸이 없으면 자리를 비워 두지 않는다 — 다른 투구 칸처럼 하단바 뒤까지 굴리고 끝에 cover + 24 를 둔다.
 */
export function lessonSpace(cover: number, field: number | null): LessonSpace {
  if (field == null) return { reserve: 0, pad: cover + LESSON_SPACE.plain, fade: 0 };
  return { reserve: cover + LESSON_DOCK.gap + field + LESSON_SPACE.above, pad: LESSON_SPACE.fade + LESSON_SPACE.end, fade: LESSON_SPACE.fade };
}

/** 지금 장면에서 창 바닥부터 본문 끝까지 — 자판이 질문 칸을 민 만큼(lift) 본문 끝도 같은 장면에 함께 오른다 */
export function lessonEdge(reserve: number, lift: number): number {
  'worklet';
  return reserve > 0 ? reserve + Math.max(0, lift) : 0;
}

/**
 * 잰 질문 칸 높이를 받는다 — 0 · 잘못된 값은 버리고 앞의 높이를 쥔다. 질문 칸은 코치 S 가 오가는 동안 · 상세가 덮은 동안 접혀(display none) 0 으로 재진다:
 * 그 값을 쓰면 접힐 때마다 본문 끝이 내려갔다 올라온다.
 */
export function lessonFieldHeight(was: number, measured: number): number {
  return Number.isFinite(measured) && measured > 0 ? Math.ceil(measured) : was;
}

/**
 * 강의 화면의 고정된 '질문으로 돌아가기' 자리(R2) — 단추 위 숨 · 단추 높이 · 단추와 하단바 사이 · 그 위로 흐려지는 끝자락 · 끝자락 위 여유.
 * player.tsx 가 이 값으로 그리고, playerEnd 가 같은 값으로 굴리는 내용의 끝을 정한다.
 */
export const LESSON_FOOT = { top: 8, button: 52, gap: 12, fade: LESSON_SPACE.fade, end: LESSON_SPACE.end } as const;
/**
 * 강의 화면에서 굴리는 내용의 끝 여백 — 돌아가기 단추가 없으면 다른 투구 칸처럼 하단바가 덮는 높이 + 24.
 * 단추가 있으면 그 자리(잰 높이 foot) 위에서 끝난다. 재기 전(0)이나 덜 잰 값으로 한 장면 줄었다 늘지 않게, 아는 높이(숨 + 단추 + 하단바 + 틈)보다 작게 보지 않는다.
 * 큰 글씨로 단추가 커지면 잰 높이가 이긴다.
 */
export function playerEnd(cover: number, foot: number, back: boolean): number {
  if (!back) return cover + LESSON_SPACE.plain;
  return lessonFootHeight(cover, foot) + LESSON_FOOT.fade + LESSON_FOOT.end;
}
/** 고정된 돌아가기 자리의 높이 — 잰 값, 재기 전에는 아는 높이(숨 + 단추 + 하단바가 덮는 높이 + 틈). 흐려지는 끝자락도 이 높이 위에 선다 */
export function lessonFootHeight(cover: number, foot: number): number {
  return Math.max(foot, LESSON_FOOT.top + LESSON_FOOT.button + cover + LESSON_FOOT.gap);
}
