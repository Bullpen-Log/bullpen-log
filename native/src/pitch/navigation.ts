import type { ShellTab } from '../shell/tab-bar';
import type { WebLoc } from '../shell/web-route';

export function pitchEntry(tabs: ShellTab[]) {
  return tabs.find(t => t.href.split('?')[0] === '/videos/setup') ?? tabs.find(t => t.href === '/videos');
}

// The server may still send Home first, including while setup is locked.
export function orderSinkerTabs(tabs: ShellTab[]) {
  const pitch = pitchEntry(tabs);
  const home = tabs.find(t => t.href === '/today');
  if (!pitch || !home || (tabs[0] === pitch && tabs[1] === home)) return tabs;
  return [pitch, home, ...tabs.filter(t => t !== home && t !== pitch)];
}

export const PITCH_VIDEO = '/videos?view=videos';

// Web tabs remember their last query. Keep explicit native selections on top
// while still accepting redirects, records intents and incoming deep links.
export function stalePitchView(destination: string | null, loc: WebLoc) {
  if (loc.path !== '/videos') return false;
  const view = new URLSearchParams(loc.search).get('view');
  return (destination === '/videos' && view === 'videos') || (destination === PITCH_VIDEO && !view);
}

const panes = {
  home: { href: '/videos', label: '투구 홈', icon: 'baseball' },
  drills: { href: 'pitch:drills', label: '드릴 영상', icon: 'book' },
  lesson: { href: 'pitch:lesson', label: '레슨', icon: 'pitcher' },
  videos: { href: PITCH_VIDEO, label: '내 영상', icon: 'video' },
};
/** 드릴 목록 화면의 주소 — 드릴 영상 · 레슨은 이 화면과 같은 열람 권한을 쓴다 */
export const DRILL_LIBRARY = '/library/mechanics';
export type PitchPane = Exclude<keyof typeof panes, 'videos'>;
export const pitchHref = (pane: PitchPane) => panes[pane].href;

export function pitchTabs(videoAllowed: boolean, drillAllowed = true): ShellTab[] {
  const lock = (tab: ShellTab, open: boolean): ShellTab => (open ? tab : { ...tab, locked: true, lockReason: 'beta' });
  return [panes.home, lock(panes.drills, drillAllowed), lock(panes.lesson, drillAllowed), lock(panes.videos, videoAllowed)];
}

/** 투구 하단바인가 — 왼쪽에 나가기 단추가 따로 서서 하단바가 그만큼 좁다(shell/pitch-rail.tsx · coach/dock-model.ts) */
export const isPitchRow = (tabs: readonly { href: string }[]) => tabs.some((t) => t.href === panes.lesson.href);

/** 투구 안의 뒤로 — 열린 상세 · 고른 고민(inner) → 투구 홈 → 싱커 홈 */
export function pitchBackStep({ pane, videos, inner }: { pane: PitchPane; videos: boolean; inner: number }): 'inner' | 'home' | 'exit' {
  if (inner > 0) return 'inner';
  return videos || pane !== 'home' ? 'home' : 'exit';
}

/** 먼저 닫을 것 — 겹(level)이 깊은 것, 같으면 나중에 올라온 것. 올라온 차례만 보면 다른 칸에 다녀올 때 상세보다 고른 고민이 먼저 닫혔다 */
export function innerTop<T extends { level: number }>(list: readonly T[]): T | null {
  return list.reduce<T | null>((top, x) => (top && top.level > x.level ? top : x), null);
}

export function pitchPane(href: string) {
  return (Object.keys(panes) as (keyof typeof panes)[]).find(key => panes[key].href === href) ?? null;
}

function ease(ms: number, start: number, duration: number) {
  'worklet';
  const x = Math.max(0, Math.min(1, (ms - start) / duration));
  return x * x * (3 - 2 * x);
}

// The reference keeps about four fifths of the glass visible at its narrowest.
// Let the edge reverse smoothly, with a longer glide on the way out.
export const PITCH_SWAP_MS = 540;

// Start on a displayed frame. A busy mount must not skip the fold. After a
// long interruption (e.g. the app was suspended), show the destination.
export function pitchClockStep(current: number, delta: number | null, duration: number) {
  'worklet';
  if (delta === null || delta <= 0) return current;
  if (delta >= 250) return duration;
  return Math.min(duration, current + Math.min(delta, 1000 / 45));
}

// Mirror the glass and the anchored ball on exit. Both sets of icons get a
// soft landing, rather than playing the rapid fade-out backwards on return.
export function pitchSwapFrame(time: number, index: number, entering: boolean, expanding = false) {
  'worklet';
  const ms = entering ? time : PITCH_SWAP_MS - time;
  const swell = ease(ms, 0, 245) * (1 - ease(ms, 245, PITCH_SWAP_MS - 245));
  const slot = Math.max(0, Math.min(2, index - 1));
  const fade = (2 - slot) * (entering ? 10 : 15);
  const appear = (entering ? 208 : 220) + slot * 24;
  const pop = ease(time, appear, 200);
  return {
    // Expansion already supplies the rail motion. Only swap the icons in that case.
    right: expanding ? 0 : 0.16 * swell,
    ball: 1 + 0.075 * swell,
    old: 1 - ease(time, fade, 185),
    next: pop,
    settle: pop * (1 - ease(time, appear + 180, 90)),
    lens: ease(time, entering ? 94 : 166, 252),
    previousLens: 1 - ease(time, 0, 180),
  };
}
