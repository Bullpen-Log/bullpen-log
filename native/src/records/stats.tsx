import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import { TYPE, type Palette } from '~/lib/ui';
import { weekdayKo } from '~/home/plan-model';
import { Press } from '~/shell/press';
import { RecordsRangeSheet } from './range-sheet';
import { groupByDate, korDay, recordsRange, recordsStats, searchRecords, statsRecords, type RecordFilter, type RecordsPeriod, type RecordsPreset, type TrainingFilter } from './model';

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
  items, error, today, period, filter, query, categories, onPeriod, onRetry, renderRow, c,
}: {
  items: readonly RecordItem[] | null;
  error: string | null;
  today: string;
  period: RecordsPeriod;
  filter: RecordFilter;
  query: string;
  /** 묶음 넷(기록 탭과 같은 고르개) — 기간 다음 자리 */
  categories: ReactNode;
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
  /* 요약 — 큰 값 하나와 보조 숫자 몇 개(셈 규칙은 그대로 recordsStats) */
  const num = (n: number) => n.toLocaleString('ko-KR');
  const overview: { primary: string; label: string; more: string[] } | null = !s || !summary ? null
    : query.trim() ? { primary: `${num(summary.matched.length)}개`, label: '검색 결과', more: [] }
    : filter === 'pitch' ? { primary: `${num(s.pitches)}구`, label: '투구', more: [
      `${num(s.pitchSessions)}회`, s.restDays ? `휴식 ${s.restDays}일` : '', s.measurementSessions ? `측정 ${s.measurementSessions}회` : '',
    ].filter(Boolean) }
    : filter === 'condition' ? {
      primary: s.averageCondition == null ? `${num(s.checkins)}회` : `${s.averageCondition.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}/10`,
      label: s.averageCondition == null ? '체크인' : '평균 컨디션',
      more: s.averageCondition == null ? [] : [`체크인 ${num(s.checkins)}회`],
    }
    : filter === 'training' ? (() => {
      const parts = [
        training === 'all' || training === 'training' ? { v: `${num(s.workoutSessions)}회`, l: '운동' } : null,
        training === 'armcare' || (training === 'all' && s.armcareDays > 0) ? { v: `${s.armcareDays}일`, l: '암케어' } : null,
        training === 'drill' || (training === 'all' && s.drillDays > 0) ? { v: `${s.drillDays}일`, l: '드릴' } : null,
      ].filter((x): x is { v: string; l: string } => x != null);
      const [head, ...rest] = parts.length ? parts : [{ v: `${num(summary.matched.length)}개`, l: '기록' }];
      return { primary: head.v, label: head.l, more: [
        ...(s.workoutMinutes != null && s.workoutMinutes > 0 && head.l === '운동' ? [duration(s.workoutMinutes)] : []),
        ...rest.map((x) => `${x.l} ${x.v}`),
      ] };
    })()
    : { primary: `${num(summary.matched.length)}개`, label: '기록', more: [] };
  const custom = typeof period !== 'string';
  const rangeText = from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;
  const groups = summary ? groupByDate(summary.matched.slice(0, limit)) : [];
  const groupDate = (date: string) => `${date.slice(0, 4) !== today.slice(0, 4) ? `${date.slice(0, 4)}년 ` : ''}${korDay(date)} ${weekdayKo(date)}`;

  return (
    <>
      {/* 기간 → 묶음 → (트레이닝이면) 종류 */}
      <View style={styles.period}>
        <View accessibilityRole="radiogroup" accessibilityLabel="기록 집계 기간" style={styles.options}>
          {PRESETS.map((value) => (
            <Press key={value} select selected={period === value} accessibilityRole="radio" accessibilityState={{ checked: period === value }}
              onPress={() => changePeriod(value)} style={styles.chip}>
              <Text maxFontSizeMultiplier={1.45} style={[styles.chipText, { color: period === value ? c.link : c.muted, fontWeight: period === value ? '700' : '600' }]}>{value}일</Text>
            </Press>
          ))}
        </View>
        {/* 직접 고르는 단 하나의 입구 — 시작 · 종료일은 시트에서, 직접 고른 기간이면 이 줄이 선택 표시 */}
        <Press accessibilityRole="button" accessibilityLabel={`기간 ${rangeText}${custom ? ', 직접 고른 기간' : ''}, 시작일과 종료일 바꾸기`}
          accessibilityState={{ expanded: picking, selected: custom }}
          onPress={() => setPicking(true)} style={[styles.rangeBtn, custom && { backgroundColor: c.skyTint }]}>
          <Text accessibilityLiveRegion="polite" lineBreakStrategyIOS="hangul-word" style={[TYPE.body, styles.range, { color: custom ? c.link : c.ink }]}>{rangeText}</Text>
          <Text style={[TYPE.sub, { color: c.link }]}>바꾸기</Text>
        </Press>
      </View>
      {categories}

      {filter === 'training' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="트레이닝 종류" style={styles.options}>
          {TRAINING.map(({ key, title }) => (
            <Press key={key} select selected={training === key} accessibilityRole="radio" accessibilityState={{ checked: training === key }}
              onPress={() => { setTraining(key); setLimit(PAGE_SIZE); }}
              style={styles.smallChip}>
              <Text maxFontSizeMultiplier={1.45} style={[styles.chipText, { color: training === key ? c.link : c.muted, fontWeight: training === key ? '700' : '600' }]}>{title}</Text>
            </Press>
          ))}
        </View>
      ) : null}

      {error ? (
        <Press accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} style={styles.state}>
          <Text style={[TYPE.body, { color: c.ink }]}>{error}</Text>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
        </Press>
      ) : !summary ? (
        <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />
      ) : summary.matched.length ? (
        <>
          {overview ? (
            <View accessible accessibilityLabel={[overview.label, overview.primary, ...overview.more].join(', ')} style={styles.summary}>
              <Text style={[TYPE.sub, { color: c.muted }]}>{overview.label}</Text>
              <Text maxFontSizeMultiplier={1.4} style={[styles.primary, { color: c.ink }]}>{overview.primary}</Text>
              {overview.more.length ? <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.muted }]}>{overview.more.join(' · ')}</Text> : null}
            </View>
          ) : null}
          {groups.map((g, gi) => (
            <Fragment key={`${g.date}:${gi}`}>
              <Text accessibilityRole="header" style={[styles.groupDate, { color: c.muted }]}>{groupDate(g.date)}</Text>
              <View style={[styles.group, { borderColor: c.line }]}>
                {g.rows.map((row, index) => renderRow(row, index === 0))}
              </View>
            </Fragment>
          ))}
          {summary.matched.length > limit ? (
            <Press accessibilityRole="button" style={styles.more} onPress={() => setLimit((n) => n + PAGE_SIZE)}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>기록 더 보기</Text>
            </Press>
          ) : null}
        </>
      ) : (
        <Text style={[TYPE.body, styles.state, { color: c.muted }]}>
          {query.trim() ? '검색 결과 없음' : '이 기간에 기록 없음'}
        </Text>
      )}
      {picking ? <RecordsRangeSheet initial={range} today={today} c={c} onClose={() => setPicking(false)}
        onApply={(value) => { setPicking(false); changePeriod(value); }} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  period: { gap: 2 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  chip: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  smallChip: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 15 },
  rangeBtn: { minHeight: 44, borderRadius: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2, paddingHorizontal: 10 },
  range: { fontWeight: '600', flexShrink: 1 },
  summary: { gap: 2, paddingVertical: 4 },
  primary: { fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'] },
  groupDate: { fontSize: 14, fontWeight: '600', marginTop: 6 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  state: { padding: 16, textAlign: 'center', alignItems: 'center', gap: 6 },
});
