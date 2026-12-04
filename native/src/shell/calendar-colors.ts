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
    /* 고른 날만 채운다 — 기록 있는 날은 작은 점, 오늘은 숫자 밑 짧은 밑줄(기록 탭만 쓴다) */
    background: selected ? SELECTED.background : c.page,
    number,
    weekday: selected || tone !== 'normal' ? number : c.muted,
    marker: marked ? (selected ? SELECTED.blue : c.skyStrong) : 'transparent',
    todayMark: today ? (selected ? SELECTED.blue : c.link) : 'transparent',
  };
}
