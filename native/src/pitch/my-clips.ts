import { compareItems, type MyVideoItem } from '@/lib/my-videos';

/** 투구 '내 영상'에 보일 것 — 내 투구 촬영본만(타격 · 드릴 영상 제외), 같은 경로는 하나, 최신 날짜부터(날짜 모름은 맨 끝). 순수 파일 */
export function pitchClips(items: readonly MyVideoItem[], pending: readonly MyVideoItem[]): MyVideoItem[] {
  const byPath = new Map<string, MyVideoItem>();
  for (const v of [...items, ...pending]) if (v.sport === 'pitch' && !byPath.has(v.path)) byPath.set(v.path, v);
  return [...byPath.values()].sort(compareItems);
}

/** 날짜 옆에 붙일 말 — 그날 영상이 붙은 투구 기록의 종류가 하나일 때만 */
export function dayKind(items: readonly MyVideoItem[]): string | null {
  const kinds = new Set(items.flatMap((v) => v.logs.filter((l) => l.kind === 'pitch' && l.date === v.date).map((l) => l.type)));
  return kinds.size === 1 ? [...kinds][0] : null;
}
