import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import { weekdayKo } from '~/home/plan-model';
import { TYPE, type Palette } from '~/lib/ui';
import { Segmented } from '~/shell/heading';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { korDay, recordsStats, type RecordFilter, type RecordsPeriod } from './model';

const PERIODS = [
  { value: '7', label: '7일' },
  { value: '30', label: '30일' },
  { value: '90', label: '90일' },
] as const;

type Metric = { label: string; value: number | null; unit: string };

export function RecordsStats({
  items,
  today,
  period,
  filter,
  onPeriod,
  onDay,
  c,
}: {
  items: readonly RecordItem[];
  today: string;
  period: RecordsPeriod;
  filter: RecordFilter;
  onPeriod: (value: RecordsPeriod) => void;
  onDay: (date: string) => void;
  c: Palette;
}) {
  const s = useMemo(() => recordsStats(items, today, period, filter), [items, today, period, filter]);
  const pitch: Metric = { label: '총 투구수', value: s.pitches, unit: '구' };
  const checkins: Metric = { label: '체크인', value: s.checkins, unit: '회' };
  const metrics: Metric[] = [{ label: '기록한 날', value: s.days.length, unit: '일' }];
  if (filter === 'pitch') {
    metrics.push(pitch, { label: '투구 세션', value: s.pitchSessions, unit: '회' }, { label: '휴식일', value: s.restDays, unit: '일' });
  } else if (filter === 'training') {
    metrics.push(
      { label: '운동 시간', value: s.workoutMinutes, unit: '분' },
      { label: '암케어 일수', value: s.armcareDays, unit: '일' },
      { label: '드릴 일수', value: s.drillDays, unit: '일' },
    );
  } else if (filter === 'condition') {
    metrics.push({ label: '평균 컨디션', value: s.averageCondition, unit: '/10' });
  } else {
    metrics.push(pitch, { label: '트레이닝 기록일', value: s.trainingDays, unit: '일' }, checkins);
  }

  return (
    <>
      <View style={styles.period}>
        <Segmented options={PERIODS} value={period} onChange={onPeriod} label="최근 기록 집계 기간" size="md" />
        <Text style={[styles.range, { color: c.muted }]}>{korDay(s.from)}–{korDay(today)}</Text>
      </View>
      {s.days.length > 0 ? (
        <>
          <View style={styles.metrics}>
            {metrics.map((metric) => (
              <View key={metric.label} style={[styles.metric, { backgroundColor: c.card }]}>
                <Text style={[styles.metricLabel, { color: c.muted }]}>{metric.label}</Text>
                <Text style={[styles.value, { color: c.ink }]}>
                  {metric.value == null ? '—' : metric.value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}
                  {metric.value != null ? <Text style={[styles.unit, { color: c.muted }]}>{metric.unit}</Text> : null}
                </Text>
              </View>
            ))}
          </View>
          <Text accessibilityRole="header" style={[TYPE.section, styles.daysTitle, { color: c.ink }]}>기록한 날</Text>
          <View style={[styles.list, { backgroundColor: c.card }]}>
            {s.days.map(({ date, count, labels }, index) => (
              <Press
                key={date}
                accessibilityRole="button"
                accessibilityLabel={`${korDay(date)} ${weekdayKo(date)}요일, ${labels.join(', ')}, 기록 ${count}개`}
                accessibilityHint="캘린더에서 그날의 기록 보기"
                onPress={() => onDay(date)}
                style={[styles.day, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                <View style={styles.dayMain}>
                  <Text style={[styles.dayLabel, { color: c.ink }]}>{korDay(date)} {weekdayKo(date)}</Text>
                  <Text style={[styles.dayTypes, { color: c.muted }]}>{labels.join(' · ')}</Text>
                </View>
                <Text style={[styles.dayTypes, { color: c.muted }]}>{count}개</Text>
                <Icon name="chevron-right" color={c.muted} size={16} />
              </Press>
            ))}
          </View>
        </>
      ) : (
        <Text style={[styles.empty, { color: c.muted, backgroundColor: c.card }]}>이 기간에 기록이 없어요</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  period: { gap: 7 },
  range: { fontSize: 13, textAlign: 'center' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { flexGrow: 1, flexBasis: '45%', minHeight: 82, borderRadius: 16, padding: 13, gap: 4, justifyContent: 'center' },
  metricLabel: { fontSize: 13, fontWeight: '600' },
  value: { fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, fontWeight: '600' },
  daysTitle: { marginTop: 4 },
  list: { borderRadius: 16, overflow: 'hidden' },
  day: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  dayMain: { flex: 1, minWidth: 0, gap: 3 },
  dayLabel: { fontSize: 16, fontWeight: '700' },
  dayTypes: { fontSize: 13 },
  empty: { padding: 22, borderRadius: 16, textAlign: 'center', fontSize: 15 },
});
