import { courseMedia, type LectureKey } from './course';

/**
 * 강의 영상(PITCH-LESSON-01 R1) — 지금은 모든 강의가 앱 안 시험 영상 하나(1280 × 720 · 30fps · 30초 · 소리 없음)를 쓴다. 강의마다 따로 재생 · 진도.
 * 화면에는 늘 '테스트 영상'이라고 밝히고 실제 강의 제목은 영상 밖에 둔다. 정식 영상이 오면 그 강의 키의 이름 · 판(course.ts courseMedia)과
 * 여기의 영상을 함께 바꾼다 — 시험 영상 진도는 정식 영상에 세지 않는다. 시험 영상을 실제 강의처럼 내보내지 않는다.
 */
const DEMO_ASSET: number = require('../../../assets/lessons/sinker-lesson-test.mp4');
/** 정식 영상(강의 키 → 영상) — 비어 있으면 시험 영상 */
const LECTURE_ASSETS: Partial<Record<LectureKey, number>> = {};

export type LectureSource = { asset: number; demo: boolean; revision: string; label: string | null };
export const DEMO_LABEL = '테스트 영상';
export function lectureSource(key: LectureKey): LectureSource {
  const m = courseMedia(key);
  const own = m.demo ? undefined : LECTURE_ASSETS[key];
  return own != null ? { asset: own, demo: false, revision: m.revision, label: null } : { asset: DEMO_ASSET, demo: true, revision: m.revision, label: DEMO_LABEL };
}
