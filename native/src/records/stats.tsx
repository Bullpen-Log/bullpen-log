import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import { TYPE, type Palette } from '~/lib/ui';
import { weekdayKo } from '~/home/plan-model';
import { Press } from '~/shell/press';
import { RecordsRangeSheet } from './range-sheet';
import { StatsChart } from './stats-chart';
import {
  bucketSizeOf, CATEGORY_LABEL, groupByDate, korDay, recordsRange, statsView, STATS_METRICS,
  type BucketSize, type RecordFilter, type RecordsPeriod, type RecordsPreset, type StatsBucket, type StatsMetric, type TrainingFilter,
} from './model';

const PRESETS: readonly RecordsPreset[] = ['7', '30', '90'];
const TRAINING: { key: TrainingFilter; title: string }[] = [
  { key: 'all', title: '모두' },
  { key: 'training', title: '운동' },
  { key: 'armcare', title: '암케어' },
  { key: 'drill', title: '드릴' },
];
const PAGE_SIZE = 30;
const SIZE_LABEL: Record<BucketSize, string> = { day: '날짜별', week: '주별(일–토)', month: '달별' };

const specOf = (metric: StatsMetric) => STATS_METRICS.find((m) => m.value === metric) ?? STATS_METRICS[0];

/** 지표 값 — 표 · 그래프 · 읽어 주기가 같은 글을 쓴다(운동 시간은 다 더한 뒤 여기서만 반올림) */
export function formatMetric(metric: StatsMetric, value: number): string {
  if (metric === 'condition') return `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}/10`;
  const n = Math.round(value).toLocaleString('ko-KR');
  return metric === 'pitches' ? `${n}구` : metric === 'pitchSessions' ? `${n}회` : `${n}분`;
}

const yearOf = (key: string) => key.slice(0, 4);
const lastDayOf = (key: string) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).getUTCDate();
/** 칸 이름 — 해가 올해와 다르면 해를 붙인다. 온전한 달은 'YYYY년 M월', 잘린 칸 · 주는 'M월 D일 – D일' */
export function bucketLabel(b: Pick<StatsBucket, 'from' | 'to'>, size: BucketSize, today: string): string {
  const year = yearOf(b.from) !== yearOf(today) || yearOf(b.to) !== yearOf(today) ? `${yearOf(b.from)}년 ` : '';
  if (size === 'day' || b.from === b.to) return `${year}${korDay(b.from)} ${weekdayKo(b.from)}`;
  const sameMonth = b.from.slice(0, 7) === b.to.slice(0, 7);
  if (size === 'month' && sameMonth && b.from.endsWith('-01') && Number(b.to.slice(8)) === lastDayOf(b.to)) {
    return `${yearOf(b.from)}년 ${Number(b.from.slice(5, 7))}월`;
  }
  return `${year}${korDay(b.from)} – ${sameMonth ? `${Number(b.to.slice(8))}일` : korDay(b.to)}`;
}

/** 그래프 밑 짧은 이름(첫 · 끝 칸) */
const shortLabel = (b: StatsBucket, size: BucketSize) =>
  size === 'month' ? `${yearOf(b.from).slice(2)}.${Number(b.from.slice(5, 7))}` : `${Number(b.from.slice(5, 7))}.${Number(b.from.slice(8))}`;

/**
 * 통계 위 고정 줄(RECORDS-CHRISTMAS R1) — 기간(7 · 30 · 90일 · 직접 고른 기간 줄)과 지표. 스크롤 밖에 있어 내려가지 않고 바꿀 수 있다.
 * 기간은 그래프 · 표 · 목록 모두에, 지표는 그래프 · 표에만 든다.
 */
export function StatsControls({ today, period, metric, onPeriod, onMetric, c }: {
  today: string;
  period: RecordsPeriod;
  metric: StatsMetric;
  onPeriod: (value: RecordsPeriod) => void;
  onMetric: (value: StatsMetric) => void;
  c: Palette;
}) {
  const [picking, setPicking] = useState(false);
  const range = recordsRange(period, today);
  const { from, to } = range;
  const displayYear = yearOf(from) !== yearOf(today) || yearOf(to) !== yearOf(today);
  const displayDate = (date: string) => displayYear ? `${yearOf(date)}년 ${korDay(date)}` : korDay(date);
  const custom = typeof period !== 'string';
  const rangeText = from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;
  const chipText = (on: boolean) => [styles.chipText, { color: on ? c.link : c.muted, fontWeight: on ? '700' as const : '600' as const }];
  return (
    <View style={[styles.controls, { backgroundColor: c.page, borderBottomColor: c.line }]}>
      <View style={styles.row}>
        <View accessibilityRole="radiogroup" accessibilityLabel="기록 집계 기간" style={styles.options}>
          {PRESETS.map((value) => (
            <Press key={value} select selected={period === value} accessibilityRole="radio" accessibilityState={{ checked: period === value }}
              onPress={() => onPeriod(value)} style={styles.chip}>
              <Text maxFontSizeMultiplier={1.45} style={chipText(period === value)}>{value}일</Text>
            </Press>
          ))}
        </View>
        {/* 직접 고르는 단 하나의 입구 — 시작 · 종료일은 시트에서, 직접 고른 기간이면 이 줄이 선택 표시 */}
        <Press accessibilityRole="button" accessibilityLabel={`기간 ${rangeText}${custom ? ', 직접 고른 기간' : ''}, 시작일과 종료일 바꾸기`}
          accessibilityState={{ expanded: picking, selected: custom }}
          onPress={() => setPicking(true)} style={[styles.rangeBtn, custom && { backgroundColor: c.skyTint }]}>
          <Text accessibilityLiveRegion="polite" lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.45}
            style={[TYPE.buttonCompact, styles.range, { color: custom ? c.link : c.ink }]}>{rangeText}</Text>
        </Press>
      </View>
      <View accessibilityRole="tablist" accessibilityLabel="지표" style={styles.options}>
        {STATS_METRICS.map((m) => (
          <Press key={m.value} select selected={metric === m.value} accessibilityRole="tab" accessibilityState={{ selected: metric === m.value }}
            onPress={() => onMetric(m.value)}
            style={[styles.metric, metric === m.value && { backgroundColor: c.skyTint }]}>
            <Text maxFontSizeMultiplier={1.45} style={chipText(metric === m.value)}>{m.label}</Text>
          </Press>
        ))}
      </View>
      {picking ? <RecordsRangeSheet initial={range} today={today} c={c} onClose={() => setPicking(false)}
        onApply={(value) => { setPicking(false); onPeriod(value); }} /> : null}
    </View>
  );
}

/**
 * 통계 본문 — 그래프 → 숫자 표(예전 요약 자리) → 묶음 · 트레이닝 종류 → 날짜별 기록 목록.
 * 그래프 · 표는 기간의 모든 저장된 기록을 지표 하나로 묶은 statsSeries 하나에서 나온다(목록 묶음 · 종류 · 찾기와 무관).
 * 표는 관측이 있는 칸만, 최근 칸이 위(아래 목록과 같은 차례). 관측 없는 칸은 그래프에서 빈칸으로 남는다.
 */
export function RecordsStats({
  items, error, today, period, metric, filter, query, categories, onRetry, renderRow, c,
}: {
  items: readonly RecordItem[] | null;
  error: string | null;
  today: string;
  period: RecordsPeriod;
  metric: StatsMetric;
  filter: RecordFilter;
  query: string;
  /** 묶음 넷 — 목록만 거른다 */
  categories: ReactNode;
  onRetry: () => void;
  renderRow: (row: RecordItem, first: boolean) => ReactNode;
  c: Palette;
}) {
  const [training, setTraining] = useState<TrainingFilter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const range = recordsRange(period, today);
  const { from, to } = range;
  /* 기간 · 묶음 · 종류 · 찾기가 바뀌면 목록을 처음 30개부터 */
  const listKey = `${from}:${to}:${filter}:${training}:${query.trim()}`;
  const [seenKey, setSeenKey] = useState(listKey);
  if (seenKey !== listKey) {
    setSeenKey(listKey);
    setLimit(PAGE_SIZE);
  }
  const spec = specOf(metric);
  const size = bucketSizeOf(period, range);
  const view = useMemo(() => (items ? statsView(items, { from, to }, size, metric, { filter, training, query }) : null), [items, from, to, size, metric, filter, training, query]);
  const series = view?.series ?? null;
  const matched = view?.list ?? null;
  const groups = matched ? groupByDate(matched.slice(0, limit)) : [];
  const groupDate = (date: string) => `${yearOf(date) !== yearOf(today) ? `${yearOf(date)}년 ` : ''}${korDay(date)} ${weekdayKo(date)}`;
  const format = (value: number) => formatMetric(metric, value);
  const observed = series ? series.buckets.filter((b) => b.value != null).reverse() : [];
  const totalWord = metric === 'condition' ? '평균' : '합계';

  if (error) {
    return (
      <Press accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} style={styles.state}>
        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{error}</Text>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
      </Press>
    );
  }
  if (!series || !matched) return <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />;

  return (
    <>
      {series.total != null ? (
        <>
          <StatsChart
            series={series} spec={spec} format={format} c={c}
            firstLabel={shortLabel(series.buckets[0], size)} lastLabel={shortLabel(series.buckets[series.buckets.length - 1], size)}
          />
          {/* 숫자 표 — 그래프와 같은 칸 · 같은 값 */}
          <View style={[styles.table, { borderColor: c.line }]}>
            <View style={styles.tableHead}>
              <Text maxFontSizeMultiplier={1.45} style={[TYPE.sub, { color: c.muted }]}>{SIZE_LABEL[size]}</Text>
              <Text maxFontSizeMultiplier={1.45} style={[TYPE.sub, { color: c.muted }]}>{`${spec.label}(${spec.unit})`}</Text>
            </View>
            <View accessible accessibilityLabel={`${spec.label} ${totalWord} ${format(series.total)}`} style={[styles.tableRow, styles.totalRow, { borderTopColor: c.line }]}>
              <Text maxFontSizeMultiplier={1.45} style={[TYPE.card, { color: c.ink }]}>{totalWord}</Text>
              <Text maxFontSizeMultiplier={1.35} style={[styles.total, { color: c.ink }]}>{format(series.total)}</Text>
            </View>
            {observed.map((b) => {
              const value = b.value ?? 0;
              const label = bucketLabel(b, size, today);
              return (
                <View key={b.from} accessible accessibilityLabel={`${label}, ${format(value)}${metric === 'condition' ? `, 체크인 ${b.samples}회` : ''}`}
                  style={[styles.tableRow, { borderTopColor: c.line }]}>
                  <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.45} style={[TYPE.body, styles.cell, { color: c.ink }]}>{label}</Text>
                  <Text maxFontSizeMultiplier={1.45} style={[TYPE.body, TYPE.numInline, { color: c.ink }]}>{format(value)}</Text>
                </View>
              );
            })}
          </View>
        </>
      ) : (
        <Text accessibilityLiveRegion="polite" style={[TYPE.body, styles.state, { color: c.muted }]}>{`이 기간 ${spec.label} 기록 없음`}</Text>
      )}

      {categories}
      {filter === 'training' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="트레이닝 종류" style={styles.options}>
          {TRAINING.map(({ key, title }) => (
            <Press key={key} select selected={training === key} accessibilityRole="radio" accessibilityState={{ checked: training === key }}
              onPress={() => setTraining(key)} style={styles.chip}>
              <Text maxFontSizeMultiplier={1.45} style={[styles.chipText, { color: training === key ? c.link : c.muted, fontWeight: training === key ? '700' : '600' }]}>{title}</Text>
            </Press>
          ))}
        </View>
      ) : null}

      {matched.length ? (
        <>
          {groups.map((g, gi) => (
            <Fragment key={`${g.date}:${gi}`}>
              <Text accessibilityRole="header" style={[styles.groupDate, { color: c.muted }]}>{groupDate(g.date)}</Text>
              <View style={[styles.group, { borderColor: c.line }]}>
                {g.rows.map((row, index) => renderRow(row, index === 0))}
              </View>
            </Fragment>
          ))}
          {matched.length > limit ? (
            <Press accessibilityRole="button" style={styles.more} onPress={() => setLimit((n) => n + PAGE_SIZE)}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>기록 더 보기</Text>
            </Press>
          ) : null}
        </>
      ) : (
        <Text style={[TYPE.body, styles.state, { color: c.muted }]}>
          {query.trim() ? '검색 결과 없음'
            : filter === 'training' && training !== 'all' ? `이 기간 ${TRAINING.find((t) => t.key === training)?.title ?? ''} 기록 없음`
            : filter !== 'all' ? `이 기간 ${CATEGORY_LABEL[filter]} 기록 없음` : '이 기간에 기록 없음'}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  controls: { paddingBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 4 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  chip: { minWidth: 44, minHeight: 44, paddingHorizontal: 9, alignItems: 'center', justifyContent: 'center' },
  metric: { minHeight: 44, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 15 },
  rangeBtn: { minHeight: 44, flexShrink: 1, borderRadius: 12, justifyContent: 'center', paddingHorizontal: 10 },
  range: { flexShrink: 1 },
  table: { borderBottomWidth: StyleSheet.hairlineWidth },
  tableHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, paddingBottom: 4 },
  tableRow: { minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 2, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  totalRow: { minHeight: 52 },
  total: { ...TYPE.num, fontSize: 22 },
  cell: { flexShrink: 1 },
  groupDate: { fontSize: 14, fontWeight: '600', marginTop: 6 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  state: { padding: 16, textAlign: 'center', alignItems: 'center', gap: 6 },
});
