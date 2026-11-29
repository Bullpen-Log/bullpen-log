import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type FlatList } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import Animated, {
  Easing, cancelAnimation, runOnUI, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler,
  useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { calendarDayTone, koreanHolidayOf } from '@/lib/korean-holidays';
import { shiftDateKey, weekStartKey } from '@/lib/pitch-stats';
import { withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { korDate, weekdayKo } from '~/home/plan-model';

const DAYS_BEFORE = 4 * 52 * 7;
const DAYS_AFTER = 2 * 52 * 7;
const INDICES = Array.from({ length: DAYS_BEFORE + DAYS_AFTER + 7 }, (_, index) => index);
const DAY_MS = 86_400_000;
const GAP = 3;
const VISIBLE_DAYS = 7;
const SIDE_DAYS = Math.floor(VISIBLE_DAYS / 2);
const SCROLL_EASING = Easing.out(Easing.cubic);
const dayIndex = (start: string, day: string) => (Date.parse(day) - Date.parse(start)) / DAY_MS;
const fitsRail = (start: string, firstDay: string) => {
  const index = dayIndex(start, firstDay);
  return index >= 0 && index + VISIBLE_DAYS <= INDICES.length;
};

export function WeekDateRail({
  date,
  today,
  markedDays,
  competingPan,
  resetKey,
  weekJump,
  onSelect,
  c,
}: {
  date: string;
  today: string;
  markedDays?: ReadonlySet<string>;
  competingPan?: GestureType | null;
  resetKey?: number;
  weekJump?: { date: string } | null;
  onSelect: (key: string) => void;
  c: Palette;
}) {
  const [width, setWidth] = useState(0);
  const rail = useAnimatedRef<FlatList<number>>();
  const mountedRange = useRef<string | null>(null);
  const currentOffset = useSharedValue(0);
  const travel = useSharedValue(0);
  const moving = useSharedValue(false);
  const tappedDate = useRef<string | null>(null);
  const reduceMotion = useReducedMotion();
  const alignedWeek = weekJump?.date === date;
  const firstDay = alignedWeek ? weekStartKey(date, 0) : shiftDateKey(date, -SIDE_DAYS);
  const nearby = shiftDateKey(weekStartKey(today), -DAYS_BEFORE);
  const fallbackStart = shiftDateKey(date, -DAYS_BEFORE);
  const [start, setStart] = useState(() => {
    return fitsRail(nearby, firstDay) ? nearby : fallbackStart;
  });
  const rangeFits = fitsRail(start, firstDay);
  if (!rangeFits) setStart(fallbackStart);
  const targetIndex = dayIndex(rangeFits ? start : fallbackStart, firstDay);
  const stride = (width + GAP) / VISIBLE_DAYS;
  const gesture = Gesture.Native();
  if (competingPan) gesture.blocksExternalGesture(competingPan);

  const onScroll = useAnimatedScrollHandler({
    onScroll: ({ contentOffset }) => currentOffset.set(contentOffset.x),
    onBeginDrag: ({ contentOffset }) => {
      cancelAnimation(travel);
      moving.set(false);
      currentOffset.set(contentOffset.x);
    },
  });
  useAnimatedReaction(
    () => moving.get() ? travel.get() : null,
    (offset) => { if (offset != null) scrollTo(rail, offset, 0, false); }
  );

  const moveRail = useCallback((index: number, animate: boolean) => {
    runOnUI((target: number, maxTravel: number, animated: boolean) => {
      'worklet';
      const from = moving.get() ? travel.get() : currentOffset.get();
      cancelAnimation(travel);
      if (!animated || Math.abs(target - from) < 1) {
        moving.set(false);
        currentOffset.set(target);
        scrollTo(rail, target, 0, false);
        return;
      }
      // Long jumps use only the last screen of motion, so Today is quick
      // even after scrolling several months away.
      const nearby = Math.max(target - maxTravel, Math.min(target + maxTravel, from));
      travel.set(nearby);
      moving.set(true);
      travel.set(withTiming(target, { duration: 165, easing: SCROLL_EASING }, (finished) => {
        if (!finished) return;
        scrollTo(rail, target, 0, false);
        currentOffset.set(target);
        moving.set(false);
      }));
    })(index * stride, width, animate && !reduceMotion);
  }, [currentOffset, moving, rail, reduceMotion, stride, travel, width]);

  useEffect(() => {
    const tapped = tappedDate.current === date;
    tappedDate.current = null;
    if (width <= 0) return;
    if (mountedRange.current !== start) {
      mountedRange.current = start;
      cancelAnimation(travel);
      moving.set(false);
      currentOffset.set(targetIndex * stride);
      return;
    }
    moveRail(targetIndex, tapped || alignedWeek);
  }, [alignedWeek, currentOffset, date, moveRail, moving, resetKey, start, stride, targetIndex, travel, weekJump, width]);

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
          <Animated.FlatList
            key={start}
            ref={rail}
            horizontal
            directionalLockEnabled
            scrollsToTop={false}
            style={styles.list}
            showsHorizontalScrollIndicator={false}
            data={INDICES}
            initialScrollIndex={targetIndex}
            initialNumToRender={12}
            onScroll={onScroll}
            scrollEventThrottle={16}
            getItemLayout={(_, index) => ({ length: stride, offset: stride * index, index })}
            keyExtractor={String}
            renderItem={({ item, index }) => {
              const day = shiftDateKey(start, item);
              return (
                <View style={{ width: stride, paddingRight: index === INDICES.length - 1 ? 0 : GAP }}>
                  <DateCell day={day} date={date} today={today} marked={markedDays?.has(day)} c={c} onSelect={(key) => {
                    if (key === date && !alignedWeek) moveRail(targetIndex, true);
                    else tappedDate.current = key;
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
      style={[
        styles.day,
        marked && { backgroundColor: c.skyTint, borderColor: withAlpha(c.link, 0.55) },
        active && { backgroundColor: '#a5e1f7', borderColor: '#a5e1f7' },
      ]}
    >
      {weekdays ? <Text maxFontSizeMultiplier={1.45} style={[styles.weekday, { color: active ? '#102c40' : c.muted }]}>{weekdayKo(day)}</Text> : null}
      <Text maxFontSizeMultiplier={1.45} style={[styles.date, { color, opacity: tone === 'normal' && !active && day > today ? 0.68 : 1 }]}>
        {Number(day.slice(8))}
      </Text>
      <View style={styles.mark} accessible={false}>
        {marked ? <Icon name="check" size={13} strokeWidth={3} color={active ? '#104a9b' : c.link} /> : null}
      </View>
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  weekday: { fontSize: 11, fontWeight: '500' },
  date: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  mark: { width: 14, height: 13, alignItems: 'center', justifyContent: 'center' },
});
