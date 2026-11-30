import type { calendarDayTone } from '@/lib/korean-holidays';
import type { Palette } from '~/lib/design-tokens';

type DayTone = ReturnType<typeof calendarDayTone>;

const SELECTED = {
  background: '#a5e1f7',
  normal: '#102c40',
  blue: '#104a9b',
  red: '#8c233b',
};

export function calendarLabelColor(c: Palette, tone: DayTone) {
  return tone === 'red' ? c.danger : tone === 'blue' ? c.link : c.muted;
}

export function calendarCellColors(c: Palette, tone: DayTone, state: {
  selected: boolean;
  today: boolean;
  marked: boolean;
  future: boolean;
}) {
  const { selected, today, marked, future } = state;
  const number = selected ? SELECTED[tone]
    : tone === 'normal' && !future ? c.ink : calendarLabelColor(c, tone);

  return {
    background: selected ? SELECTED.background : marked ? c.skyTint : c.card,
    number,
    weekday: selected || tone !== 'normal' ? number : c.muted,
    marker: selected ? SELECTED.blue : c.skyStrong,
    outline: selected && today ? SELECTED.blue : selected || today ? c.link : 'transparent',
  };
}
