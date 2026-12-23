import type { TabSelectedEvent } from 'react-native-screens';
import type { ShellTab } from './tab-bar';

const supported = ['home', 'baseball', 'dumbbell', 'records'];
// UIKit extends the selected background 10 pt past each item. On the
// split Pitch rail, keep a 62 pt pitch between centers after its 15 pt margins.
// Below that width the glass renderer fits the highlight inside one cell.
const pitchSystemWidth = 2 * 15 + 4 * 62;
const pitching = ['baseball', 'book', 'pitcher', 'video'];

/** Keep setup/beta badges and nonstandard or unselected menus on the custom rail. */
export function canUseSystemTabs({ ios, phone, glass, portrait, width, tabs, active }: {
  ios: boolean; phone: boolean; glass: boolean; portrait: boolean; width: number; tabs: ShellTab[]; active: string | null;
}) {
  return ios && phone && glass && portrait && width >= 220 && tabs.length === 4 &&
    tabs.some(t => t.href === active) && new Set(tabs.map(t => t.href)).size === tabs.length &&
    new Set(tabs.map(t => t.icon)).size === tabs.length &&
    tabs.every(t => t.href.trim().length > 0 && !t.locked && !t.lockReason) &&
    (tabs.every(t => supported.includes(t.icon)) || (width >= pitchSystemWidth && tabs.every((t, i) => t.icon === pitching[i])));
}

/** Programmatic updates acknowledge the pager. Only native user selections initiate navigation. */
export function userTabIndex(tabs: ShellTab[], event: TabSelectedEvent, last: number) {
  if (event.actionOrigin !== 'user' || event.provenance < last) return -1;
  return tabs.findIndex(t => t.href === event.selectedScreenKey && !t.locked);
}
