import type { SwapPick } from '@/app/actions/workout';
import { formatPrescription } from '@/lib/exercise-meta';
import type { CachedExercise } from '@/lib/library-cache';
import { referenceThumbUrl } from '@/lib/reference-video';
import { createPlaybackUrls } from '@/lib/storage';

/** 바꾸기 창 목록 한 줄. 썸네일은 참고 영상이면 그 그림, 직접 찍은 영상이면 swapThumbs 가 만든 서명 주소 */
export const toSwapPick = (ex: CachedExercise, thumbs: Record<string, string>): SwapPick => ({
  id: ex.id,
  title: ex.title,
  category: ex.category,
  equipment: ex.equipment,
  prescription: formatPrescription(ex),
  thumbUrl: ex.referenceVideoId ? referenceThumbUrl(ex.referenceVideoId) : ex.thumbPath ? (thumbs[ex.thumbPath] ?? null) : null,
});

/* 직접 찍은 영상만 서명한다(한 번에, 만들어 둔 주소는 다시 씀 — lib/storage.ts) */
export const swapThumbs = (library: CachedExercise[]) =>
  createPlaybackUrls(library.filter((ex) => !ex.referenceVideoId && ex.thumbPath).map((ex) => ex.thumbPath as string));
