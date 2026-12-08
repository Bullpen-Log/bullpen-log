import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import { RADIUS, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { weekdayKo } from '~/home/plan-model';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { Sheet } from '~/workout/sheets';
import { RecordsRangeSheet } from './range-sheet';
import { StatsChart } from './stats-chart';
import {
  bucketSizeOf, CATEGORY_LABEL, compareSeries, FILTERS, groupByDate, korDay, periodLabel, recordsRange, statsPreview, statsRows, statsView, STATS_METRICS,
  type BucketSize, type RecordFilter, type RecordsPeriod, type RecordsPreset, type RecordsRange, type StatsBucket, type StatsMetric, type StatsRow, type StatsSeries, type TrainingFilter,
} from './model';

const PRESETS: readonly RecordsPreset[] = ['7', '30', '90'];
const TRAINING: { key: TrainingFilter; title: string }[] = [
  { key: 'all', title: '모두' },
  { key: 'training', title: '운동' },
  { key: 'armcare', title: '암케어' },
  { key: 'drill', title: '드릴' },
];
const PAGE_SIZE = 30;

const specOf = (metric: StatsMetric) => STATS_METRICS.find((m) => m.value === metric) ?? STATS_METRICS[0];

/** 지표 값 — 표 · 그래프 · 읽어 주기가 같은 글을 쓴다(운동 시간은 다 더한 뒤 여기서만 반올림) */
export function formatMetric(metric: StatsMetric, value: number): string {
  if (metric === 'condition') return `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}/10`;
  const n = Math.round(value).toLocaleString('ko-KR');
  return metric === 'pitches' ? `${n}구` : metric === 'pitchSessions' ? `${n}회` : `${n}분`;
}
/** 관측 없는 칸은 '—'(0 이 아니다) */
export const metricCell = (metric: StatsMetric, value: number | null) => (value == null ? '—' : formatMetric(metric, value));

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
const shortLabel = (b: Pick<StatsBucket, 'from'>, size: BucketSize) =>
  size === 'month' ? `${yearOf(b.from).slice(2)}.${Number(b.from.slice(5, 7))}` : `${Number(b.from.slice(5, 7))}.${Number(b.from.slice(8))}`;
/** 범례의 기간 — 'M.D – M.D'(해가 올해와 다르면 'YY. ') */
const spanText = ({ from, to }: RecordsRange, today: string) => {
  const show = (d: string) => `${yearOf(d) !== yearOf(today) ? `${yearOf(d).slice(2)}. ` : ''}${Number(d.slice(5, 7))}.${Number(d.slice(8))}`;
  return from === to ? show(from) : `${show(from)} – ${show(to)}`;
};

type Chooser = 'period' | 'metric' | null;

/**
 * 통계 위 고정 줄(RECORDS-HOME-QUICK-ENTRY-STATS) — 기간 하나 · 지표 하나. 고른 값이 글로 보이고, 누르면 그 자리에서 고르기가 펴진다(창을 겹쳐 띄우지 않는다).
 * 기간: 7일 · 30일 · 90일 · 직접 선택(시작 · 종료일 시트). 지표를 바꿔도 기간 · 목록은 그대로, 기간은 그래프 · 표 · 목록에 같이 든다.
 */
export function StatsControls({ today, period, metric, onPeriod, onMetric, c }: {
  today: string;
  period: RecordsPeriod;
  metric: StatsMetric;
  onPeriod: (value: RecordsPeriod) => void;
  onMetric: (value: StatsMetric) => void;
  c: Palette;
}) {
  const [open, setOpen] = useState<Chooser>(null);
  const [picking, setPicking] = useState(false);
  const range = recordsRange(period, today);
  const custom = typeof period !== 'string';
  const periodText = periodLabel(period, today);
  const spec = specOf(metric);
  const toggle = (which: Exclude<Chooser, null>) => setOpen((cur) => (cur === which ? null : which));
  return (
    <View style={[styles.controls, { backgroundColor: c.page, borderBottomColor: c.line }]}>
      <View style={styles.controlRow}>
        <DropButton label={periodText} spoken={`기간 ${periodText}`} open={open === 'period'} onPress={() => toggle('period')} c={c} />
        <DropButton label={spec.label} spoken={`지표 ${spec.label}`} open={open === 'metric'} onPress={() => toggle('metric')} c={c} />
      </View>
      {open === 'period' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="기간" style={styles.choices}>
          {PRESETS.map((value) => (
            <Choice key={value} label={`${value}일`} on={period === value} c={c} onPress={() => { onPeriod(value); setOpen(null); }} />
          ))}
          <Choice label="직접 선택" on={custom} c={c} onPress={() => setPicking(true)} />
        </View>
      ) : null}
      {open === 'metric' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="지표" style={styles.choices}>
          {STATS_METRICS.map((m) => (
            <Choice key={m.value} label={m.label} on={metric === m.value} c={c} onPress={() => { onMetric(m.value); setOpen(null); }} />
          ))}
        </View>
      ) : null}
      {picking ? (
        <RecordsRangeSheet initial={range} today={today} c={c} onClose={() => setPicking(false)}
          onApply={(value) => { setPicking(false); setOpen(null); onPeriod(value); }} />
      ) : null}
    </View>
  );
}

function DropButton({ label, spoken, open, onPress, c }: { label: string; spoken: string; open: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint="눌러서 바꾸기" accessibilityState={{ expanded: open }} onPress={onPress}
      style={[styles.drop, { backgroundColor: c.card, borderColor: open ? withAlpha(c.link, 0.55) : c.line }]}>
      <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, styles.dropText, { color: c.ink }]}>{label}</Text>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
    </Press>
  );
}

/** 고르기 한 칸 — 고른 칸은 체크 · 굵은 글 · 옅은 바탕(색만으로 가르지 않는다) */
export function Choice({ label, on, onPress, c }: { label: string; on: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press select selected={on} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={[styles.choice, { backgroundColor: on ? c.skyTint : 'transparent', borderColor: on ? withAlpha(c.link, 0.45) : c.line }]}>
      {on ? <Icon name="check" size={14} color={c.link} /> : null}
      <Text maxFontSizeMultiplier={1.6} style={{ color: on ? c.link : c.ink, fontSize: 15, fontWeight: on ? '700' : '500' }}>{label}</Text>
    </Press>
  );
}

/** 비교의 이전 기간 상태 — 끔 · 받는 중 · 실패 · 관측 없음 · 있음 */
type PriorState = 'off' | 'loading' | 'failed' | 'empty' | 'ready';
const emptyText = (metric: StatsMetric) => (metric === 'workoutMinutes' ? '운동 시간 없음' : metric === 'condition' ? '컨디션 기록 없음' : '투구 기록 없음');

/**
 * 통계 본문 — 그래프 카드(합계 · 그래프 · 최근 칸 두 개 · 표 보기) → 날짜별 실제 기록(묶음 · 트레이닝 종류는 목록에만).
 * 그래프 · 표는 기간의 모든 저장된 기록을 지표 하나로 묶은 한 자료(compareSeries)에서 나온다. 비교를 켜면 바로 앞 같은 날 수 기간을 같은 칸 차례로 겹친다.
 */
export function RecordsStats({
  items, error, today, period, metric, filter, onFilter, query, compare, onCompare, priorItems, priorError, onPriorRetry, onRetry, renderRow, c,
}: {
  items: readonly RecordItem[] | null;
  error: string | null;
  today: string;
  period: RecordsPeriod;
  metric: StatsMetric;
  filter: RecordFilter;
  onFilter: (value: RecordFilter) => void;
  query: string;
  compare: boolean;
  onCompare: (on: boolean) => void;
  /** 이전 기간 기록(비교를 켰을 때만 받는다) — 받는 중이면 null */
  priorItems: readonly RecordItem[] | null;
  priorError: string | null;
  onPriorRetry: () => void;
  onRetry: () => void;
  renderRow: (row: RecordItem, first: boolean) => ReactNode;
  c: Palette;
}) {
  const [training, setTraining] = useState<TrainingFilter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [table, setTable] = useState(false);
  const [choosing, setChoosing] = useState(false);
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
  const cmp = useMemo(() => (items ? compareSeries(items, compare ? priorItems : null, { from, to }, size, metric) : null), [items, compare, priorItems, from, to, size, metric]);
  const matched = view?.list ?? null;
  const groups = matched ? groupByDate(matched.slice(0, limit)) : [];
  const groupDate = (date: string) => `${yearOf(date) !== yearOf(today) ? `${yearOf(date)}년 ` : ''}${korDay(date)} ${weekdayKo(date)}`;

  if (error) {
    return (
      <Press accessibilityRole="button" accessibilityLabel="기간 기록 다시 불러오기" onPress={onRetry} style={styles.state}>
        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{error}</Text>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
      </Press>
    );
  }
  if (!cmp || !matched) return <ActivityIndicator accessibilityLabel="기간 기록 불러오는 중" color={c.link} style={styles.state} />;

  const priorState: PriorState = !compare ? 'off'
    : priorError && !priorItems ? 'failed'
    : !cmp.prior ? 'loading'
    : cmp.prior.total == null ? 'empty' : 'ready';
  const shownPrior = priorState === 'ready' ? cmp.prior : null;
  /* 표 · 미리 보기 줄은 그래프와 같은 칸 · 같은 값 — 이전 칸은 관측이 있을 때만 붙인다(없으면 짝 없이 '이전 기간 기록 없음') */
  const rows = statsRows(cmp.series, shownPrior);
  const preview = statsPreview(rows);
  const format = (value: number) => formatMetric(metric, value);
  const totalWord = metric === 'condition' ? '평균' : '합계';
  const hasChart = cmp.series.total != null || shownPrior != null;
  const categoryLabel = filter === 'all' ? '전체' : CATEGORY_LABEL[filter];

  return (
    <>
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
        <View style={styles.cardHead}>
          <View accessible accessibilityLabel={`${spec.label} ${totalWord} ${cmp.series.total == null ? '기록 없음' : format(cmp.series.total)}`} style={styles.total}>
            {cmp.series.total == null ? (
              <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.muted }]}>{emptyText(metric)}</Text>
            ) : (
              <>
                <Text maxFontSizeMultiplier={1.5} style={[styles.totalValue, { color: c.ink }]}>{format(cmp.series.total)}</Text>
                <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>{totalWord}</Text>
              </>
            )}
          </View>
          <Press accessibilityRole="switch" accessibilityLabel="이전 기간과 비교" accessibilityState={{ checked: compare }} onPress={() => onCompare(!compare)}
            style={[styles.compare, { backgroundColor: compare ? c.skyTint : 'transparent', borderColor: compare ? withAlpha(c.link, 0.45) : c.line }]}>
            {compare ? <Icon name="check" size={14} color={c.link} /> : null}
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: compare ? c.link : c.ink }]}>비교</Text>
          </Press>
        </View>

        {compare ? (
          <View style={styles.legend}>
            <LegendItem swatch="current" label="선택 기간" span={spanText({ from, to }, today)} value={cmp.series.total == null ? null : format(cmp.series.total)} line={spec.chart === 'line'} c={c} />
            <LegendItem swatch="prior" label="이전 기간" span={spanText(cmp.priorRange, today)} value={shownPrior?.total == null ? null : format(shownPrior.total)} line={spec.chart === 'line'} c={c} />
            {priorState === 'loading' ? (
              <View accessible accessibilityLabel="이전 기간 불러오는 중" style={styles.priorState}>
                <ActivityIndicator size="small" color={c.muted} />
              </View>
            ) : priorState === 'failed' ? (
              <Press accessibilityRole="button" accessibilityLabel="이전 기간 다시 불러오기" onPress={onPriorRetry} style={styles.priorState}>
                <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>이전 기간을 불러오지 못했어요</Text>
                <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>다시 시도</Text>
              </Press>
            ) : priorState === 'empty' ? (
              <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.priorState, { color: c.muted }]}>이전 기간 기록 없음</Text>
            ) : null}
          </View>
        ) : null}

        {hasChart ? (
          <StatsChart
            series={cmp.series} prior={shownPrior} spec={spec} format={format} c={c}
            firstLabel={shortLabel(cmp.series.buckets[0], size)} lastLabel={shortLabel(cmp.series.buckets[cmp.series.buckets.length - 1], size)}
          />
        ) : null}

        {preview.length ? (
          <View style={styles.preview}>
            {preview.map((r) => <RowLine key={r.current.from} row={r} size={size} today={today} metric={metric} compare={!!shownPrior} c={c} />)}
          </View>
        ) : null}
        {rows.length ? (
          <Press accessibilityRole="button" accessibilityLabel={`${spec.label} 표 보기, ${rows.length}줄`} onPress={() => setTable(true)} style={styles.tableBtn}>
            <Icon name="list" size={15} color={c.link} />
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>표 보기</Text>
          </Press>
        ) : null}
      </View>

      <View style={styles.listHead}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[styles.listTitle, { color: c.ink }]}>기록</Text>
        <Press accessibilityRole="button" accessibilityLabel={`목록 묶음 ${categoryLabel}`} accessibilityHint="눌러서 바꾸기" accessibilityState={{ expanded: choosing }}
          onPress={() => setChoosing((v) => !v)} style={styles.listChooser}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>{categoryLabel}</Text>
          <Icon name={choosing ? 'chevron-up' : 'chevron-down'} size={14} color={c.link} />
        </Press>
      </View>
      {choosing ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="목록 묶음" style={styles.choices}>
          {FILTERS.map((f) => (
            <Choice key={f.value} label={f.label} on={filter === f.value} c={c} onPress={() => { onFilter(f.value); setChoosing(false); }} />
          ))}
        </View>
      ) : null}
      {filter === 'training' ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="트레이닝 종류" style={styles.choices}>
          {TRAINING.map(({ key, title }) => (
            <Choice key={key} label={title} on={training === key} c={c} onPress={() => setTraining(key)} />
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
            : filter === 'training' && training !== 'all' ? `${TRAINING.find((t) => t.key === training)?.title ?? ''} 기록 없음`
            : filter !== 'all' ? `${CATEGORY_LABEL[filter]} 기록 없음` : '기간 기록 없음'}
        </Text>
      )}

      <StatsTableSheet open={table} onClose={() => setTable(false)} rows={rows} series={cmp.series} prior={shownPrior}
        size={size} today={today} metric={metric} c={c} />
    </>
  );
}

function LegendItem({ swatch, label, span, value, line, c }: { swatch: 'current' | 'prior'; label: string; span: string; value: string | null; line: boolean; c: Palette }) {
  const prior = swatch === 'prior';
  return (
    <View accessible accessibilityLabel={`${label} ${span}${value ? `, ${value}` : ''}`} style={styles.legendItem}>
      {/* 그래프와 같은 모양 — 선택: 채운 막대 · 실선, 이전: 점선 */}
      {prior ? (
        <View style={[styles.legendLine, { borderColor: line ? c.muted : withAlpha(c.ink, 0.72), borderStyle: 'dashed' }]} />
      ) : line ? (
        <View style={[styles.legendLine, { borderColor: c.link, borderStyle: 'solid' }]} />
      ) : (
        <View style={[styles.legendBox, { backgroundColor: c.link }]} />
      )}
      <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.legendText, { color: c.ink }]}>
        {label}<Text style={{ color: c.muted }}>{`  ${span}`}</Text>{value ? <Text style={TYPE.numInline}>{`  ${value}`}</Text> : null}
      </Text>
    </View>
  );
}

/** 칸 한 줄 — 비교 중엔 이전 칸(민 날짜)과 값을 아래에. 관측 없는 쪽은 '—' */
function RowLine({ row, size, today, metric, compare, c }: { row: StatsRow; size: BucketSize; today: string; metric: StatsMetric; compare: boolean; c: Palette }) {
  const label = bucketLabel(row.current, size, today);
  const priorLabel = row.prior ? bucketLabel(row.prior, size, today) : null;
  const spoken = `${label}, ${row.current.value == null ? '기록 없음' : formatMetric(metric, row.current.value)}${metric === 'condition' && row.current.samples ? `, 체크인 ${row.current.samples}회` : ''}`
    + (compare && row.prior ? `. 이전 기간 ${priorLabel}, ${row.prior.value == null ? '기록 없음' : formatMetric(metric, row.prior.value)}` : '');
  return (
    <View accessible accessibilityLabel={spoken} style={styles.rowLine}>
      <View style={styles.rowMain}>
        <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.rowLabel, { color: c.ink }]}>{label}</Text>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, TYPE.numInline, { color: row.current.value == null ? c.muted : c.ink }]}>{metricCell(metric, row.current.value)}</Text>
      </View>
      {compare && row.prior ? (
        <View style={styles.rowMain}>
          <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.sub, styles.rowLabel, { color: c.muted }]}>{`이전 ${priorLabel}`}</Text>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{metricCell(metric, row.prior.value)}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** 표 보기 — 기간의 칸 전부(관측 없는 칸은 뺌, 비교 중엔 한쪽만 있어도 남김), 최근 칸이 위. 그래프와 같은 칸 · 같은 값 */
function StatsTableSheet({ open, onClose, rows, series, prior, size, today, metric, c }: {
  open: boolean; onClose: () => void; rows: StatsRow[]; series: StatsSeries; prior: StatsSeries | null; size: BucketSize; today: string; metric: StatsMetric; c: Palette;
}) {
  const spec = specOf(metric);
  const totalWord = metric === 'condition' ? '평균' : '합계';
  return (
    <Sheet fit open={open} onClose={onClose} title={`${spec.label} 표`} c={c}>
      <View accessible accessibilityLabel={`${totalWord} ${metricCell(metric, series.total)}${prior ? `, 이전 기간 ${totalWord} ${metricCell(metric, prior.total)}` : ''}`}
        style={[styles.tableTotal, { borderBottomColor: c.line }]}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink }]}>{totalWord}</Text>
        <View style={styles.tableValues}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.tableTotalValue, { color: c.ink }]}>{metricCell(metric, series.total)}</Text>
          {prior ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>{`이전 ${metricCell(metric, prior.total)}`}</Text> : null}
        </View>
      </View>
      {rows.map((r) => (
        <View key={r.current.from} style={[styles.tableRow, { borderBottomColor: c.line }]}>
          <RowLine row={r} size={size} today={today} metric={metric} compare={!!prior} c={c} />
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  controls: { paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, gap: 6 },
  controlRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  drop: { minHeight: 44, maxWidth: '100%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth },
  dropText: { flexShrink: 1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 13, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth },
  card: { borderRadius: RADIUS.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  total: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 6 },
  totalValue: { ...TYPE.num, fontSize: 30, letterSpacing: -0.8 },
  compare: { minHeight: 44, minWidth: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 14, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth },
  legend: { gap: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  legendBox: { width: 12, height: 12, borderRadius: 3 },
  legendLine: { width: 16, height: 0, borderTopWidth: 2 },
  legendText: { flexShrink: 1 },
  priorState: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, minHeight: 44 },
  preview: { gap: 2 },
  rowLine: { gap: 2, paddingVertical: 6 },
  rowMain: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 },
  rowLabel: { flexShrink: 1 },
  tableBtn: { minHeight: 44, alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 4 },
  listHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  listTitle: { fontSize: 16, fontWeight: '700', letterSpacing: -0.35 },
  listChooser: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, paddingHorizontal: 4 },
  tableTotal: { minHeight: 52, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 8 },
  tableValues: { alignItems: 'flex-end' },
  tableTotalValue: { ...TYPE.num, fontSize: 22 },
  tableRow: { borderBottomWidth: StyleSheet.hairlineWidth },
  groupDate: { fontSize: 14, fontWeight: '600', marginTop: 6 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  state: { padding: 16, textAlign: 'center', alignItems: 'center', gap: 6 },
});
