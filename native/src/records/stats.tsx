import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { RecordsRangeSheet } from './range-sheet';
import { korDay, recordsRange, recordsStats, searchRecords, statsRecords, type RecordFilter, type RecordsPeriod, type RecordsPreset, type TrainingFilter } from './model';

const PRESETS: readonly RecordsPreset[] = ['7', '30', '90'];
const TRAINING: { key: TrainingFilter; title: string }[] = [
  { key: 'all', title: '모두' },
  { key: 'training', title: '운동' },
  { key: 'armcare', title: '암케어' },
  { key: 'drill', title: '드릴' },
];
const PAGE_SIZE = 30;
const duration = (minutes: number) =>
  [minutes >= 60 ? `${Math.floor(minutes / 60)}시간` : '', minutes % 60 ? `${minutes % 60}분` : ''].filter(Boolean).join(' ');

export function RecordsStats({
  items, error, today, period, filter, query, onPeriod, onRetry, renderRow, c,
}: {
  items: readonly RecordItem[] | null;
  error: string | null;
  today: string;
  period: RecordsPeriod;
  filter: RecordFilter;
  query: string;
  onPeriod: (value: RecordsPeriod) => void;
  onRetry: () => void;
  renderRow: (row: RecordItem, first: boolean) => ReactNode;
  c: Palette;
}) {
  const [picking, setPicking] = useState(false);
  const [training, setTraining] = useState<TrainingFilter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const range = recordsRange(period, today);
  const { from, to } = range;
  const displayYear = from.slice(0, 4) !== today.slice(0, 4) || to.slice(0, 4) !== today.slice(0, 4);
  const displayDate = (date: string) => displayYear ? `${date.slice(0, 4)}년 ${korDay(date)}` : korDay(date);
  const summary = useMemo(() => {
    if (!items) return null;
    const filtered = statsRecords(items, { from, to }, filter, training);
    const counts = recordsStats(filtered, today, { from, to }, filter);
    const matched = query.trim() ? searchRecords(filtered, query, filter) : filtered;
    return { counts, matched };
  }, [items, from, to, filter, training, query, today]);
  const changePeriod = (value: RecordsPeriod) => {
    setLimit(PAGE_SIZE);
    onPeriod(value);
  };
  const s = summary?.counts;
  const overview = !s || !summary ? null
    : query.trim() ? `검색 결과 ${summary.matched.length}개`
    : filter === 'pitch' ? `투구 ${s.pitchSessions}회 · ${s.pitches.toLocaleString('ko-KR')}구${s.restDays ? ` · 휴식 ${s.restDays}일` : ''}${s.measurementSessions ? ` · 측정 ${s.measurementSessions}회` : ''}`
    : filter === 'condition' ? `체크인 ${s.checkins}회${s.averageCondition == null ? '' : ` · 평균 ${s.averageCondition.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}/10`}`
    : filter === 'training' ? [
      training === 'all' || training === 'training' ? `운동 ${s.workoutSessions}회` : null,
      s.workoutMinutes != null && s.workoutMinutes > 0 ? duration(s.workoutMinutes) : null,
      training === 'armcare' || (training === 'all' && s.armcareDays > 0) ? `암케어 ${s.armcareDays}일` : null,
      training === 'drill' || (training === 'all' && s.drillDays > 0) ? `드릴 ${s.drillDays}일` : null,
    ].filter(Boolean).join(' · ')
    : `기록 ${summary.matched.length}개`;

  return (
    <>
      <View style={styles.period}>
        <View accessibilityRole="radiogroup" accessibilityLabel="기록 집계 기간" style={styles.options}>
          {PRESETS.map((value) => (
            <Press key={value} select selected={period === value} accessibilityRole="radio" accessibilityState={{ checked: period === value }}
              onPress={() => changePeriod(value)} style={[styles.chip, { backgroundColor: period === value ? c.action : c.card }]}>
              <Text style={[TYPE.buttonCompact, { color: period === value ? c.onAction : c.ink }]}>{value}일</Text>
            </Press>
          ))}
          <Press accessibilityRole="button" accessibilityLabel="기간 직접 선택" accessibilityState={{ expanded: picking }}
            onPress={() => setPicking(true)} style={[styles.chip, { backgroundColor: typeof period === 'string' ? c.card : c.action }]}>
            <Icon name="calendar-days" size={15} color={typeof period === 'string' ? c.link : c.onAction} />
            <Text style={[TYPE.buttonCompact, { color: typeof period === 'string' ? c.ink : c.onAction }]}>기간</Text>
          </Press>
        </View>
        <Text accessibilityLiveRegion="polite" style={[TYPE.sub, styles.range, { color: c.muted }]}>
          {from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`}
        </Text>
      </View>

      {filter === 'training' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="트레이닝 종류" style={styles.options}>
          {TRAINING.map(({ key, title }) => (
            <Press key={key} select selected={training === key} accessibilityRole="radio" accessibilityState={{ checked: training === key }}
              onPress={() => { setTraining(key); setLimit(PAGE_SIZE); }}
              style={[styles.smallChip, { backgroundColor: training === key ? c.skyTint : c.card }]}>
              <Text style={[TYPE.buttonCompact, { color: training === key ? c.link : c.muted }]}>{title}</Text>
            </Press>
          ))}
        </View>
      ) : null}

      {error ? (
        <Press accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} style={[styles.state, { backgroundColor: c.card }]}>
          <Text style={[TYPE.body, { color: c.ink }]}>{error}</Text>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
        </Press>
      ) : !summary ? (
        <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />
      ) : summary.matched.length ? (
        <>
          <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>{overview}</Text>
          <View style={[styles.list, { backgroundColor: c.card, boxShadow: c.float }]}>
            {summary.matched.slice(0, limit).map((row, index) => renderRow(row, index === 0))}
          </View>
          {summary.matched.length > limit ? (
            <Press accessibilityRole="button" style={[styles.state, { backgroundColor: c.card }]} onPress={() => setLimit((n) => n + PAGE_SIZE)}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>기록 더 보기</Text>
            </Press>
          ) : null}
        </>
      ) : (
        <Text style={[TYPE.body, styles.state, { color: c.muted, backgroundColor: c.card }]}>
          {query.trim() ? '검색 결과 없음' : '이 기간에 기록 없음'}
        </Text>
      )}
      {picking ? <RecordsRangeSheet initial={range} today={today} c={c} onClose={() => setPicking(false)}
        onApply={(value) => { setPicking(false); changePeriod(value); }} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  period: { gap: 7 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexGrow: 1, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5, borderRadius: 14 },
  smallChip: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  range: { textAlign: 'center' },
  list: { borderRadius: 19, overflow: 'hidden' },
  state: { padding: 16, borderRadius: 16, textAlign: 'center', alignItems: 'center', gap: 6 },
});
