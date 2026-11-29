import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { shiftDateKey, weekStartKey } from '@/lib/pitch-stats';
import type { Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { korDate, weekdayKo } from '~/home/plan-model';

export function WeekDateRail({
  date,
  today,
  markedDays,
  competingPan,
  onSelect,
  c,
}: {
  date: string;
  today: string;
  markedDays?: ReadonlySet<string>;
  competingPan?: GestureType | null;
  onSelect: (key: string) => void;
  c: Palette;
}) {
  const begin = weekStartKey(date);
  const days = Array.from({ length: 7 }, (_, index) => shiftDateKey(begin, index));
  const swipe = (direction: number) => onSelect(shiftDateKey(date, direction));
  const gesture = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onEnd((event) => {
      if (Math.abs(event.translationX) >= 35 || Math.abs(event.velocityX) >= 365) {
        runOnJS(swipe)(event.translationX < 0 ? 1 : -1);
      }
    });
  if (competingPan) gesture.blocksExternalGesture(competingPan);

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessibilityActions={[
          { name: 'decrement', label: '이전 날짜' },
          { name: 'increment', label: '다음 날짜' },
        ]}
        onAccessibilityAction={(e) =>
          swipe(e.nativeEvent.actionName === 'increment' ? 1 : -1)
        }
        style={styles.rail}
      >
        <WeekDateCells days={days} date={date} today={today} markedDays={markedDays} onSelect={onSelect} c={c} />
      </View>
    </GestureDetector>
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
      {days.map((key, index) => {
        if (!key) return <View key={index} style={styles.day} />;
        const active = key === date;
        const marked = markedDays?.has(key);
        const color = active ? '#102c40' : c.ink;
        return (
          <Press
            key={key}
            select
            selected={active}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${korDate(key)} ${weekdayKo(key)}요일${key === today ? ', 오늘' : ''}${marked ? ', 기록 있음' : ''}`}
            onPress={() => onSelect(key)}
            style={[styles.day, active && { backgroundColor: '#a5e1f7' }]}
          >
            {weekdays ? <Text maxFontSizeMultiplier={1.45} style={[styles.weekday, { color: active ? color : c.muted }]}>{weekdayKo(key)}</Text> : null}
            <Text
              maxFontSizeMultiplier={1.45}
              style={[
                styles.date,
                { color, opacity: !active && key > today ? 0.68 : 1 },
              ]}
            >
              {Number(key.slice(8))}
            </Text>
            <View
              style={[
                styles.dot,
                { backgroundColor: marked && !active ? c.sky : 'transparent' },
              ]}
            />
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { marginHorizontal: -7, paddingVertical: 10 },
  dates: { flexDirection: 'row', gap: 3 },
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
