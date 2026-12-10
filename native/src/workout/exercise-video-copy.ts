import { createContext, useContext } from 'react';
import { youtubeErrorText } from '@/lib/exercise-video-state';

/**
 * 운동 영상 재생기(ExerciseVideo — 자체 영상 · 유튜브 · 크게 보기)의 안내 글 · 처음 재생 — 부르는 쪽이 고르는 선택(FIRST-EXERCISE-GUIDE r2).
 *
 * 기본값은 지금까지의 글 · 동작 그대로다(상세 · 운동 진행 · 암케어 · 워밍업은 아무것도 바뀌지 않는다). 첫 운동 가이드만 Provider 로
 * 평서문 글(lib/workout/guide/copy.ts GUIDE_PLAYER_COPY)과 '동작 줄이기 켜짐이면 멈춘 채 시작'을 넘긴다. 이름표(다시 불러오기 · 오류 ·
 * 불러오는 중 · 유튜브에서 보기)는 짧은 이름표라 그대로 둔다. 유튜브 재생기 안의 글 · 단추는 유튜브의 것이라 여기서 바꾸지 않는다.
 */
export type ExerciseVideoCopy = {
  /** 자체 영상 주소를 받지 못했다 */
  loadFailed: string;
  /** 자체 영상 재생 오류(작은 화면 · 크게 보기) */
  playFailed: string;
  /** 유튜브 재생기를 불러오지 못했다(오류 0) */
  youtubeLoadFailed: string;
  /** 유튜브 재생기 준비 시간 넘김 */
  youtubeNotReady: string;
  /** 유튜브 오류 번호 → 글 */
  youtubeError: (code: number) => string;
  /** 자동 재생이 막혔다(상태 이름표) */
  tapToPlay: string;
  /** 화면 밖에서 재생을 눌렀다(상태 이름표) */
  offscreenHint: string;
};

export type ExerciseVideoOptions = {
  copy: ExerciseVideoCopy;
  /** 처음 붙을 때 재생을 요청하나(누른 뒤 마운트 — 기본 true). false 면 멈춘 채 시작하고 재생 단추 · 영상 탭으로만 튼다 */
  autoPlay: boolean;
};

export const DEFAULT_EXERCISE_VIDEO_COPY: ExerciseVideoCopy = {
  loadFailed: '영상을 불러오지 못했어요.',
  playFailed: '영상을 재생하지 못했어요.',
  youtubeLoadFailed: '유튜브 재생기를 불러오지 못했어요.',
  youtubeNotReady: '유튜브 재생기가 준비되지 않았어요.',
  youtubeError: youtubeErrorText,
  tapToPlay: '재생을 눌러 주세요',
  offscreenHint: '화면에 보이게 한 뒤 재생을 눌러 주세요',
};

export const DEFAULT_EXERCISE_VIDEO_OPTIONS: ExerciseVideoOptions = { copy: DEFAULT_EXERCISE_VIDEO_COPY, autoPlay: true };

export const ExerciseVideoOptionsContext = createContext<ExerciseVideoOptions>(DEFAULT_EXERCISE_VIDEO_OPTIONS);

export const useExerciseVideoOptions = () => useContext(ExerciseVideoOptionsContext);
