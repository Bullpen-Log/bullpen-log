/**
 * 코치 창 높이(2026-12-07 R3 → 12-09) — 한 창, 두 높이.
 * - 보통 진입은 낮게(약 48%, 지금 화면이 위에 보인다) — 대화가 있어도. 낮은 창 안에서 읽고 · 쓰고 · 보낸다(보내도 커지지 않는다).
 *   손잡이 · 머리를 끌어 올리거나 목록을 열면 같은 창이 그 자리에서 높아진다.
 * - 가로 · 낮은 화면(높이 600pt 밑)은 늘 높게(낮은 창에 입력 칸만 남지 않게).
 * 기억은 이 앱이 켜져 있는 동안 계정마다 '비었음 · 있음' 한 가지뿐 — 대화 내용 · 쓰던 글은 여기 남기지 않는다(대화 미리 받기는 coach/chat-cache.ts).
 * RN 없는 파일 — node 시험(scripts/native-coach-dock-selftest.mts)이 그대로 읽는다.
 */

export type CoachHistory = 'empty' | 'some';
export type CoachSheetSize = 'compact' | 'full';

/** 낮은 높이 — 창이 오를 수 있는 높이의 비율(시안 48%, 44~52% 안에서 고친다) */
export const COACH_COMPACT = 0.48;
/** 이 높이보다 낮은 창(가로 · 작은 화면)은 늘 높게 */
export const COACH_COMPACT_MIN_WINDOW = 600;

const known = new Map<string, CoachHistory>();

/** 대화를 읽거나 보냈을 때 — 마디 수로 '비었음 · 있음'. 계정이 바뀌면 다른 계정 것은 버린다 */
export function noteCoachHistory(owner: string | null | undefined, messages: number): void {
  if (!owner) return;
  for (const k of known.keys()) if (k !== owner) known.delete(k);
  known.set(owner, messages > 0 ? 'some' : 'empty');
}

export const coachHistoryOf = (owner: string | null | undefined): CoachHistory | null => (owner ? (known.get(owner) ?? null) : null);

/** 로그아웃 · 계정 바뀜 */
export function forgetCoachHistory(): void {
  known.clear();
}

/**
 * 여는 높이(12-09) — 낮은 창이 일하는 대화(읽기 · 쓰기 · 보내기 · 다시 보내기)라 보통 진입은 대화가 있어도 낮게 연다.
 * 화면이 높게 정해 넘긴 값(size)과 가로 · 낮은 창(높게)이 먼저. history 는 예전 판단(빈 대화만 낮게)의 기억 — 이제 높이를 바꾸지 않는다
 */
export function coachSheetSize(param: string | undefined, _history: CoachHistory | null, windowHeight: number): CoachSheetSize {
  if (windowHeight < COACH_COMPACT_MIN_WINDOW) return 'full';
  if (param === 'compact' || param === 'full') return param;
  return 'compact';
}

/** 창 높이 목록 — 낮게 열면 [낮게, 높게](끌어 올릴 수 있다), 높게 열면 [높게] 하나(낮게 내려가지 않는다) */
export const coachSheetDetents = (size: CoachSheetSize): number[] => (size === 'compact' ? [COACH_COMPACT, 1] : [1]);
