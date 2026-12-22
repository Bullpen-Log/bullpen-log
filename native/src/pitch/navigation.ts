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
  guide: { href: 'pitch:guide', label: '가이드', icon: 'book' },
  fix: { href: 'pitch:fix', label: '교정', icon: 'pitcher' },
  videos: { href: PITCH_VIDEO, label: '투구 영상', icon: 'video' },
};
export type PitchPane = Exclude<keyof typeof panes, 'videos'>;
export const pitchHref = (pane: PitchPane) => panes[pane].href;

export function pitchTabs(videoAllowed: boolean): ShellTab[] {
  return [panes.home, panes.guide, panes.fix, videoAllowed ? panes.videos :
    { ...panes.videos, locked: true, lockReason: 'beta' }];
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
