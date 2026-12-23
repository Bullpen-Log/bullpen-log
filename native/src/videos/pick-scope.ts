import type { MyVideoItem } from '@/lib/my-videos';

/** 비교에 고를 영상 — 투구 탭에서 연 비교면 투구 촬영본만, 다른 길은 예전처럼 전부 */
export const pickableVideos = (items: MyVideoItem[], pitchOnly: boolean): MyVideoItem[] => (pitchOnly ? items.filter((v) => v.sport === 'pitch') : items);

/** 고르기를 어느 목록의 조건으로 시작하나 — 투구 탭의 내 영상(fromList)에서 이어졌으면 그 목록, 투구 홈처럼 목록 없이 열었으면 빈 조건, 투구 밖은 전체 목록 */
export type PickStart = 'main' | 'pitch' | 'empty';
export const pickStart = (pitchOnly: boolean, fromList: boolean): PickStart => (!pitchOnly ? 'main' : fromList ? 'pitch' : 'empty');
