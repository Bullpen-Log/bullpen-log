import { useSyncExternalStore } from 'react';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { newId } from '~/pitch/velocity-ui';
import { leave } from '~/mechanics/parts';
import { courseStore, resetCourse } from './course-store';
import { createLessonRoom, type LessonReplyWire } from './room';

/**
 * 레슨 상태 하나(이 폰의 메모리에만) — 투구 안에서 칸을 옮겨도 고른 고민 · 주고받은 말 · 쓰던 글이 남고, 로그아웃 · 계정이 바뀌면 비운다(app/index.tsx
 * resetShell). 서버 질문은 레슨 전용 동작 하나뿐이다(pitch-lesson.askPitchLesson — 일반 코치 대화를 부르지 않는다).
 * 아직 마치지 않은 강의 뒤의 코치 말은 다음 질문의 앞말에 싣지 않는다(open — PITCH-LESSON-01).
 */
const WAIT_MS = 25_000;
let onBlocked: (() => void) | null = null;
export const lessonRoom = createLessonRoom({
  ask: (args) => rpc<LessonReplyWire>('pitch-lesson.askPitchLesson', args),
  epoch: cacheEpoch,
  newId,
  later: (run) => {
    const t = setTimeout(run, WAIT_MS);
    return () => clearTimeout(t);
  },
  onBlocked: () => onBlocked?.(),
  onClosed: leave,
  open: (key) => courseStore.done(key),
});
export const useLesson = () => useSyncExternalStore(lessonRoom.subscribe, lessonRoom.now, lessonRoom.now);
/** 이용 조건으로 막혔을 때 이용 상태를 새로 읽을 화면 */
export function watchLessonBlock(refresh: () => void) {
  onBlocked = refresh;
  return () => {
    if (onBlocked === refresh) onBlocked = null;
  };
}

/* 쓰던 글 */
let draft = '';
const subs = new Set<() => void>();
export const useLessonDraft = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => draft,
    () => ''
  );
export function setLessonDraft(next: string) {
  if (next === draft) return;
  draft = next;
  subs.forEach((f) => f());
}

export function resetPitchLesson() {
  lessonRoom.reset();
  setLessonDraft('');
  resetCourse();
}
