/**
 * 레슨 질문 칸으로 커서를 옮기는 길(PITCH-LESSON-01 R1) — 레슨 칸 위의 '투구할 때 어떤 점이 궁금하세요?'를 눌렀을 때만 쓴다.
 * 들어올 때 저절로 자판을 띄우지 않는다. 질문 칸(field.tsx)이 보일 때만 받는다. 글을 보내지 않는다.
 */
let focusTo: (() => void) | null = null;
export function onLessonFocus(run: () => void) {
  focusTo = run;
  return () => {
    if (focusTo === run) focusTo = null;
  };
}
export const requestLessonFocus = () => focusTo?.();
