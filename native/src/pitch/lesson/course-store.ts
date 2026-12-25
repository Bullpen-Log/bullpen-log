import { useSyncExternalStore } from 'react';
import { sessionEpoch } from '~/lib/rpc';
import { cacheEpoch, tryLoadJson, trySaveJson } from '~/lib/store';
import { loadMe } from '~/pitch/api';
import type { ReturnIntent } from './gate';
import { createCourseStore } from './progress';

/**
 * 이 폰의 강의 진도 하나(PITCH-LESSON-01 R1) — 계정은 서버가 확인한 번호(app.loadAppMe, 세대마다 한 번)로만 고른다. 폰 저장소(AsyncStorage)에
 * 계정마다 따로 두고, 로그아웃 · 계정이 바뀌면 메모리를 비운다(store.ts resetPitchLesson). 서버 · DB 에는 보내지 않는다.
 */
export const courseStore = createCourseStore({
  me: () => loadMe().then((m) => m.userId || null),
  /* 계정 세대(rpc) · 로그아웃 세대(store) — 둘 중 하나라도 바뀌면 앞사람 진도로 열지 않는다 */
  epoch: () => `${sessionEpoch()}.${cacheEpoch()}`,
  load: async (key) => {
    const result = await tryLoadJson(key);
    if (!result.ok) throw new Error('course read');
    return result.value;
  },
  /*
   * 폰에 못 썼으면(가득 참 등) 그렇게 알린다 — 이 세션의 진도에는 남아 있고(질문은 열린다), 재생의 저장이 다음에 다시 쓴다(progress.ts createSaver).
   * 그래도 못 쓰는 동안에는 화면이 말하고 다시 저장하게 한다(unwritten · rewrite)
   */
  save: async (key, value) => {
    if (!(await trySaveJson(key, value))) throw new Error('course save');
  },
  now: () => Date.now(),
});
/** 세대(로그인)가 바뀐 뒤에는 'idle' 로 보여 화면이 다시 읽게 한다(progress.ts snapshot) */
export const useCourse = () => useSyncExternalStore(courseStore.subscribe, courseStore.snapshot, courseStore.snapshot);

/* 강의를 본 뒤 돌아갈 질문 — 이 세션의 메모리에만 */
let intent: ReturnIntent | null = null;
const subs = new Set<() => void>();
export function setReturnIntent(next: ReturnIntent | null) {
  if (next === intent) return;
  intent = next;
  subs.forEach((f) => f());
}
export const useReturnIntent = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => intent,
    () => null
  );

/** 로그아웃 · 계정 바뀜 */
export function resetCourse() {
  courseStore.reset();
  setReturnIntent(null);
}
