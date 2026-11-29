import { useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import { calendarDayTone, koreanHolidayOf } from '@/lib/korean-holidays';
import { shiftDateKey, weekStartKey } from '@/lib/pitch-stats';
import type { Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { korDate, weekdayKo } from '~/home/plan-model';

const DAYS_BEFORE = 4 * 52 * 7;
const DAYS_AFTER = 2 * 52 * 7;
const INDICES = Array.from({ length: DAYS_BEFORE + DAYS_AFTER + 7 }, (_, index) => index);
const DAY_MS = 86_400_000;
const GAP = 3;
const dayIndex = (start: string, day: string) => (Date.parse(day) - Date.parse(start)) / DAY_MS;
const containsWeek = (start: string, week: string) => {
  const index = dayIndex(start, week);
  return index >= 0 && index + 7 <= INDICES.length;
};

export function WeekDateRail({
  date,
  today,
  markedDays,
  competingPan,
  resetKey,
  onSelect,
  c,
}: {
  date: string;
  today: string;
  markedDays?: ReadonlySet<string>;
  competingPan?: GestureType | null;
  resetKey?: number;
  onSelect: (key: string) => void;
  c: Palette;
}) {
  const [width, setWidth] = useState(0);
  const rail = useRef<FlatList<number>>(null);
  const tappedDate = useRef<string | null>(null);
  const week = weekStartKey(date);
  const [start, setStart] = useState(() => {
    const nearby = shiftDateKey(weekStartKey(today), -DAYS_BEFORE);
    return containsWeek(nearby, week) ? nearby : shiftDateKey(week, -DAYS_BEFORE);
  });
  if (!containsWeek(start, week)) setStart(shiftDateKey(week, -DAYS_BEFORE));
  const selectedWeekIndex = dayIndex(start, week);
  const stride = (width + GAP) / 7;
  const gesture = Gesture.Native();
  if (competingPan) gesture.blocksExternalGesture(competingPan);

  useEffect(() => {
    // Tapping a visible date leaves the rail in place. An external date jump
    // (Today, history link, month navigation) brings its week back into view.
    const tapped = tappedDate.current === date;
    tappedDate.current = null;
    if (width > 0 && !tapped) rail.current?.scrollToIndex({ index: selectedWeekIndex, animated: false });
  }, [date, resetKey, selectedWeekIndex, start, width]);

  return (
    <View
      accessibilityActions={[
        { name: 'decrement', label: '이전 날짜' },
        { name: 'increment', label: '다음 날짜' },
      ]}
      onAccessibilityAction={(event) => onSelect(shiftDateKey(date, event.nativeEvent.actionName === 'increment' ? 1 : -1))}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={styles.rail}
    >
      {width > 0 ? (
        <GestureDetector gesture={gesture}>
          <FlatList
            key={start}
            ref={rail}
            horizontal
            directionalLockEnabled
            scrollsToTop={false}
            style={styles.list}
            showsHorizontalScrollIndicator={false}
            data={INDICES}
            initialScrollIndex={selectedWeekIndex}
            initialNumToRender={12}
            getItemLayout={(_, index) => ({ length: stride, offset: stride * index, index })}
            keyExtractor={String}
            renderItem={({ item, index }) => {
              const day = shiftDateKey(start, item);
              return (
                <View style={{ width: stride, paddingRight: index === INDICES.length - 1 ? 0 : GAP }}>
                  <DateCell day={day} date={date} today={today} marked={markedDays?.has(day)} c={c} onSelect={(key) => {
                    if (key !== date) tappedDate.current = key;
                    onSelect(key);
                  }} />
                </View>
              );
            }}
          />
        </GestureDetector>
      ) : null}
    </View>
  );
}

export function WeekDateCells({ days, date, today, markedDays, onSelect, c, weekdays = true }: {
  days: readonly (string | null)[];
  date: string;
  today: string;
  markedDays?: ReadonlySet<string>;
  onSelect: (day: string) => void;
  c: Palette;
  weekdays?: boolean;
}) {
  return (
    <View style={styles.dates}>
      {days.map((day, index) => (
        day
          ? <DateCell key={day} day={day} date={date} today={today} marked={markedDays?.has(day)} onSelect={onSelect} c={c} weekdays={weekdays} />
          : <View key={index} style={styles.day} />
      ))}
    </View>
  );
}

function DateCell({ day, date, today, marked, onSelect, c, weekdays = true }: {
  day: string;
  date: string;
  today: string;
  marked?: boolean;
  onSelect: (day: string) => void;
  c: Palette;
  weekdays?: boolean;
}) {
  const active = day === date;
  const tone = calendarDayTone(day);
  const holiday = koreanHolidayOf(day);
  const color = tone === 'red' ? (active ? '#8c233b' : c.danger)
    : tone === 'blue' ? (active ? '#104a9b' : c.link)
    : active ? '#102c40' : c.ink;
  const spoken = [`${korDate(day)} ${weekdayKo(day)}요일`, holiday, day === today ? '오늘' : null, marked ? '기록 있음' : null].filter(Boolean).join(', ');
  return (
    <Press
      select
      selected={active}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={spoken}
      onPress={() => onSelect(day)}
      style={[styles.day, active && { backgroundColor: '#a5e1f7' }]}
    >
      {weekdays ? <Text maxFontSizeMultiplier={1.45} style={[styles.weekday, { color: active ? '#102c40' : c.muted }]}>{weekdayKo(day)}</Text> : null}
      <Text maxFontSizeMultiplier={1.45} style={[styles.date, { color, opacity: tone === 'normal' && !active && day > today ? 0.68 : 1 }]}>
        {Number(day.slice(8))}
      </Text>
      <View style={[styles.dot, { backgroundColor: marked && !active ? c.sky : 'transparent' }]} />
    </Press>
  );
}

const styles = StyleSheet.create({
  rail: { marginHorizontal: -7, paddingVertical: 10, minHeight: 76 },
  list: { flexGrow: 0 },
  dates: { flexDirection: 'row', gap: GAP },
  day: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  weekday: { fontSize: 11, fontWeight: '500' },
  date: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dot: { width: 4, height: 4, borderRadius: 2 },
});
