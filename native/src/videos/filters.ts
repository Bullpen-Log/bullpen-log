import { useSyncExternalStore } from 'react';
import { EMPTY_VIDEO_FILTER, type VideoFilter, type VideoOrder } from '@/lib/my-videos';
import { loadJson, saveJson } from '~/lib/store';
import type { PickStart } from './pick-scope';

/**
 * 내 영상의 찾기 조건 · 정렬 · 보기 방식 — 화면 밖에 둔다. 목록 → 상세 → 뒤로, 상세 → 비교 → 다시 고르기에서 같은 조건이 이어진다.
 * - 'pitch' = 투구 탭의 내 영상(투구만, PITCH-FOUR-02-R1) — 홈에서 연 목록의 조건과 서로 바꾸지 않는다.
 * - 'main' = 홈에서 연 목록(하나). 'pick' = 비교할 영상 고르기 — 지금 목록의 조건으로 시작하되, 고르며 바꾼 조건은 목록에 안 옮긴다
 *   (뒤로 돌아왔을 때 목록이 바뀌어 맨 위로 튀지 않게).
 * - 보기 방식(그리드 · 목록)만 폰에 남긴다(개인 정보 없음). 검색어 · 조건은 앱을 켠 동안만 — 로그아웃하면 지운다(다음 사람에게 안 보이게).
 */
export type ViewMode = 'grid' | 'list';
export type GalleryScope = 'main' | 'pick' | 'pitch';
export type GalleryUi = { filter: VideoFilter; order: VideoOrder; mode: ViewMode };

const MODE_KEY = 'bullpen-my-videos:mode:v1';
let main: GalleryUi = { filter: EMPTY_VIDEO_FILTER, order: 'new', mode: 'grid' };
let pitch: GalleryUi = main;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
void loadJson(MODE_KEY).then((v) => {
  if ((v === 'grid' || v === 'list') && v !== main.mode) {
    main = { ...main, mode: v };
    emit();
  }
});

/*
 * 비교할 B 고르기의 조건 — 비교 한 번(상세에서 [다른 영상과 비교]를 누른 때) 동안 이어진다: 처음엔 지금 목록 조건을 베끼고(startPickUi),
 * 비교 화면에서 B 를 다시 고를 때는 고르기에서 바꾼 조건 · 보던 자리 그대로. 목록(main)에는 옮기지 않는다.
 */
let pick: GalleryUi | null = null;
/**
 * 고르기 화면이 처음 읽기 전에 부른다 — 누른 때, 또는 고르기를 그리는 부모의 첫 그림에서(효과에서 부르면 자식 입력칸이 옛 글로 만들어져 새 조건을 덮는다).
 * from — 어느 목록의 조건으로 시작하나. 투구 탭의 내 영상에서 열면 그 목록의 것, 투구 홈처럼 목록 없이 열면 빈 조건(videos/pick-scope.ts pickStart)
 */
export function startPickUi(from: PickStart = 'main') {
  pick = from === 'pitch' ? { ...pitch } : from === 'empty' ? { filter: EMPTY_VIDEO_FILTER, order: 'new', mode: 'grid' } : { ...main };
  anchors.pick = null;
  emit();
}

/** 보던 영상(경로) — 목록이 다시 그려지거나(고르기 → 맞추기 → 다시 고르기) 열 수 · 글자 크기가 바뀌어도 그 근처로 */
const anchors: Record<GalleryScope, string | null> = { main: null, pick: null, pitch: null };
export const galleryAnchor = (scope: GalleryScope) => anchors[scope];
export const setGalleryAnchor = (scope: GalleryScope, path: string | null) => {
  anchors[scope] = path;
};

export function useGalleryUi(scope: GalleryScope): [GalleryUi, (next: Partial<GalleryUi>) => void] {
  const snap = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (scope === 'pick' ? (pick ?? main) : scope === 'pitch' ? pitch : main)
  );
  return [
    snap,
    (next) => {
      if (scope === 'pick') pick = { ...(pick ?? main), ...next };
      else if (scope === 'pitch') pitch = { ...pitch, ...next };
      else {
        main = { ...main, ...next };
        if (next.mode) void saveJson(MODE_KEY, next.mode);
      }
      emit();
    },
  ];
}

/** 로그아웃 — 앞사람의 검색어 · 조건 · 보던 자리를 지운다(보기 방식은 기기 선호라 둔다) */
export function resetGalleryUi() {
  main = { ...main, filter: EMPTY_VIDEO_FILTER, order: 'new' };
  pick = null;
  pitch = { filter: EMPTY_VIDEO_FILTER, order: 'new', mode: 'grid' };
  anchors.main = null;
  anchors.pick = null;
  anchors.pitch = null;
  emit();
}
