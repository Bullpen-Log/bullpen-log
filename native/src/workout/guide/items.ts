import { parseGuideKey, type GuideItemInput, type GuideMedia } from '@/lib/workout/guide/contract';

/**
 * 화면이 이미 가진 줄 → 가이드 항목(FIRST-EXERCISE-GUIDE r1). 열쇠는 그 영상(운동 ExerciseVideo.id · 드릴 MechanicsGuide.id) 그대로 —
 * 공 크기처럼 영상이 다른 변형을 이름 · 묶음으로 줄이지 않는다. 서버(app-guide.loadAppGuideItem)가 같은 열쇠로 동작 유형 · 강도 정보를
 * 채워 주면 바꿔 쓴다(use-guide.tsx). 연결이 없어도 이 값으로 가이드를 열 수 있다.
 */

const mediaOf = (path: string | null | undefined, referenceVideoId: string | null | undefined, aspectRatio: number | null | undefined): GuideMedia | null =>
  path ? { kind: 'owned', path, aspectRatio: aspectRatio ?? null } : referenceVideoId ? { kind: 'reference', referenceVideoId, aspectRatio: aspectRatio ?? null } : null;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function exerciseGuideItem(x: {
  id: string;
  title: string;
  category: string;
  equipment?: readonly string[] | null;
  intensity?: string | null;
  movementPattern?: string | null;
  videoPath: string | null;
  referenceVideoId: string | null;
  aspectRatio: number | null;
}): GuideItemInput | null {
  const key = parseGuideKey({ kind: 'exercise', id: x.id });
  if (!key || !x.title) return null;
  return {
    key,
    title: x.title,
    category: x.category,
    equipment: strings(x.equipment),
    movementPattern: x.movementPattern ?? null,
    intensity: x.intensity ?? null,
    media: mediaOf(x.videoPath, x.referenceVideoId, x.aspectRatio),
  };
}

export function drillGuideItem(x: {
  id: string;
  title: string;
  category: string;
  equipment?: readonly string[] | null;
  focusPoints?: readonly string[] | null;
  stage?: string | null;
  videoPath: string | null;
  referenceVideoId: string | null;
  aspectRatio: number | null;
}): GuideItemInput | null {
  const key = parseGuideKey({ kind: 'drill', id: x.id });
  if (!key || !x.title) return null;
  return {
    key,
    title: x.title,
    category: x.category,
    equipment: strings(x.equipment),
    /* 깨진 값이 있어도 뒤 순위를 앞으로 당기지 않는다. */
    focusPoints: Array.isArray(x.focusPoints) ? x.focusPoints.map((point) => (typeof point === 'string' ? point : '')) : [],
    stage: x.stage ?? null,
    media: mediaOf(x.videoPath, x.referenceVideoId, x.aspectRatio),
  };
}

/** 서버가 채운 항목과 합치기 — 같은 열쇠일 때만. 영상은 서버가 모르면(null) 화면 것을 둔다 */
export function mergeGuideItem(local: GuideItemInput, server: GuideItemInput): GuideItemInput {
  if (local.key.kind !== server.key.kind || local.key.id !== server.key.id) return local;
  return { ...server, media: server.media ?? local.media };
}
