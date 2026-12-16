import { type Href, router } from 'expo-router';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  METRIC_LABEL,
  daySegs,
  detailMetrics,
  drawable,
  heroOf,
  isPeakMetric,
  metricSegs,
  segsText,
  setCells,
  weekSeries,
  type DetailMetric,
  type Seg,
  type SetCells,
} from '@/lib/records/exercise-detail';
import { toDateKey } from '@/lib/pitch-stats';
import { round1, toWeight, type WeightUnit } from '@/lib/units';
import type { ExerciseHistory, HistoryDay } from '@/lib/workout/history';
import { act } from '~/mechanics/parts';
import { usePrefs } from '~/lib/prefs';
import { sessionChanging, sessionRevision, subscribeToSession } from '~/lib/rpc';
import { SPACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { GlassPress } from '~/shell/glass-press';
import { pushOpen } from '~/shell/release';
import { StatsPicker } from './stats-picker';
import { StatsPlot } from './stats-chart';
import { weekdayKo } from '~/home/plan-model';
import type { ChartSeries, Readout, StatsChart } from './pitcher-stats';
import { niceMax } from './model';

/**
 * 기록 탭 › 운동 상세(2026-12-17, 시안 .claude/shots/records-hevy-v3.png · 코덱스 검토 반영) — 아래에서 올라오는 시트.
 * 차례: 운동 이름 → 최고 기록 → 최근 운동 → 최근 12주 그래프 → 이전 운동. 숫자 · 날짜 · 실제 세트로만 말한다(설명 · 평가 문장 없음).
 * 자료: exercise-history.exerciseHistory(운동 화면 '내 기록'과 같은 셈 · 같은 관문 · 같은 신기록 잣대). 셈은 lib/records/exercise-detail.ts.
 * 기록 탭 날짜 기록의 운동 이름 · 통계 › 운동별 기록에서 연다. 닫으면 기록 탭의 날짜 · 스크롤은 그대로(밑에 쌓인 화면이 남는다).
 */

const ROUTE = '/records/exercise';
/** 이전 운동을 처음에 몇 날 보일까 — 나머지는 '더 보기' */
const FIRST_PAGE = 12;

/** 기록 탭 날짜 기록 · 통계에서 운동 상세를 연다. date 를 주면 그날 줄을 밝혀 둔다 */
export function openExerciseDetail(p: { id: string; title: string; date?: string }) {
  pushOpen({ pathname: ROUTE as Href as never, params: { id: p.id, title: p.title, ...(p.date ? { date: p.date } : {}) } });
}

export function ExerciseDetailSheet({ id, title, date }: { id: string; title: string; date?: string }) {
  /* 계정이 바뀌면 앞 계정의 답을 버리고 새로 받는다 */
  const revision = useSyncExternalStore(subscribeToSession, sessionRevision);
  return sessionChanging() ? null : <Sheet key={`${revision}|${id}`} id={id} title={title} date={date} />;
}

type Got = { history: ExerciseHistory } | { error: string };

function Sheet({ id, title, date }: { id: string; title: string; date?: string }) {
  const c = usePalette();
  const { weight: unit } = usePrefs();
  const [tries, setTries] = useState(0);
  const [got, setGot] = useState<{ tries: number; r: Got } | null>(null);
  useEffect(() => {
    let alive = true;
    void act<{ history: ExerciseHistory }>('exercise-history.exerciseHistory', { exerciseId: id }).then((r) => {
      if (alive) setGot({ tries, r });
    });
    return () => {
      alive = false;
    };
  }, [id, tries]);
  const loaded = got?.tries === tries ? got.r : null;

  /* 시트 바탕은 테마 바탕 — 시트가 주는 기본 바탕(시스템 흰색)을 쓰지 않는다. 바깥 틀은 접지 않는다(notifications/screen.tsx 와 같은 까닭) */
  return (
    <View collapsable={false} style={{ flex: 1, backgroundColor: c.page }}>
    <ScrollView contentContainerStyle={styles.page} contentInsetAdjustmentBehavior="never">
      <View style={styles.head}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[styles.title, { color: c.ink }]}>{title}</Text>
        <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={() => router.back()} style={[styles.close, { backgroundColor: c.chip }]}>
          <Icon name="x" size={17} color={c.muted} />
        </Press>
      </View>
      {!loaded ? (
        <ActivityIndicator color={c.muted} style={styles.loading} />
      ) : 'error' in loaded ? (
        <View style={styles.state}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.ink }]}>기록을 불러오지 못했어요</Text>
          <Press accessibilityRole="button" onPress={() => setTries((t) => t + 1)} style={styles.retry}>
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다시 시도</Text>
          </Press>
        </View>
      ) : (
        <Detail history={loaded.history} date={date} unit={unit} c={c} />
      )}
    </ScrollView>
    </View>
  );
}

const dayName = (key: string) => {
  const y = Number(key.slice(0, 4));
  const year = y !== new Date().getFullYear() ? `${y}년 ` : '';
  return `${year}${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일`;
};

function Detail({ history: h, date, unit, c }: { history: ExerciseHistory; date?: string; unit: WeightUnit; c: Palette }) {
  const records = useMemo(() => new Set(h.recordDates ?? []), [h.recordDates]);
  const [more, setMore] = useState(false);
  if (!h.days.length) {
    return <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>최근 1년에 기록한 운동이 없어요</Text>;
  }
  const hero = heroOf(h, unit);
  const [recent, ...previous] = h.days;
  /* 예전 날짜에서 열었으면 그날이 접힌 쪽에 있어도 보이게 */
  const target = date ? previous.findIndex((d) => d.date === date) : -1;
  const shown = more || target >= FIRST_PAGE ? previous : previous.slice(0, FIRST_PAGE);
  return (
    <View style={styles.stack}>
      {hero ? (
        <View accessible accessibilityLabel={`${hero.label}, ${segsText(hero.segs)}, ${dayName(hero.date)}`} style={styles.hero}>
          <View style={styles.between}>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted, flexShrink: 1 }]}>{hero.label}</Text>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted }]}>{dayName(hero.date)}</Text>
          </View>
          <SegLine segs={hero.segs} size={36} c={c} />
        </View>
      ) : null}

      <Card c={c}>
        <View style={styles.between}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.cardTitle, { color: c.ink }]}>최근 운동</Text>
          <DayMeta day={recent} record={records.has(recent.date)} c={c} />
        </View>
        <SetTable day={recent} kind={h.kind} unit={unit} c={c} />
      </Card>

      <Trend history={h} unit={unit} c={c} />

      {previous.length ? (
        <Card c={c}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.cardTitle, { color: c.ink }]}>이전 운동</Text>
          {shown.map((d, i) => (
            <PreviousDay key={d.date} day={d} first={i === 0} lit={d.date === date} record={records.has(d.date)} kind={h.kind} unit={unit} c={c} />
          ))}
          {previous.length > shown.length ? (
            <Press accessibilityRole="button" onPress={() => setMore(true)} style={styles.more}>
              <Text maxFontSizeMultiplier={1.5} style={[TYPE.buttonCompact, { color: c.link }]}>{`${previous.length - shown.length}일 더 보기`}</Text>
            </Press>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

function Card({ children, c }: { children: React.ReactNode; c: Palette }) {
  return (
    <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <HomeCardLight c={c} />
      {children}
    </View>
  );
}

/** 숫자는 굵게, 단위는 작고 옅게, × 는 옅게 — 한 줄 */
export function SegLine({ segs, size, c, muted = false }: { segs: readonly Seg[]; size: number; c: Palette; muted?: boolean }) {
  return (
    <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={size > 24 ? 1.3 : 1.6} style={{ fontSize: size, color: muted ? c.muted : c.ink }}>
      {segs.map((s, i) => {
        const gap = i > 0 && (s.t === 'text' || segs[i - 1].t === 'text' || (s.t === 'num' && segs[i - 1].t === 'unit' && segs[i - 1].v === '분')) ? ' ' : '';
        if (s.t === 'num') return <Text key={i} style={styles.num}>{gap + s.v}</Text>;
        if (s.t === 'unit') return <Text key={i} style={[styles.unit, { fontSize: Math.round(size * 0.72), color: c.muted }]}>{s.v}</Text>;
        if (s.t === 'x') return <Text key={i} style={{ fontSize: Math.round(size * 0.86), color: c.muted }}>{' × '}</Text>;
        if (s.t === 'sep') return <Text key={i} style={{ color: c.muted }}>{' · '}</Text>;
        return <Text key={i}>{gap + s.v}</Text>;
      })}
    </Text>
  );
}

function DayMeta({ day, record, c }: { day: HistoryDay; record: boolean; c: Palette }) {
  const n = day.sets ? day.sets.length : day.setsDone;
  return (
    <View accessible accessibilityLabel={[dayName(day.date), n ? `${n}세트` : null, record ? '신기록' : null].filter(Boolean).join(', ')} style={styles.meta}>
      {record ? <Icon name="trophy" size={14} color={c.link} /> : null}
      <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted }]}>{[dayName(day.date), n ? `${n}세트` : null].filter(Boolean).join(' · ')}</Text>
    </View>
  );
}

/** 세트 표 — 무게 · × · 횟수를 고정 칸으로(무게 자릿수가 달라도 × 와 횟수 끝이 세로로 맞는다). 세트 없는 날은 그날 요약 한 줄 */
function SetTable({ day, kind, unit, c }: { day: HistoryDay; kind: ExerciseHistory['kind']; unit: WeightUnit; c: Palette }) {
  if (!day.sets?.length) return <View style={styles.setRow}><SegLine segs={daySegs(day, kind, unit)} size={16} c={c} /></View>;
  return <SetRows cells={day.sets.map((s) => setCells(s, kind, unit))} c={c} />;
}

/** 세트 줄 — 기록 탭 날짜 기록의 펼친 운동(workout-preview.tsx)과 같이 쓴다 */
export function SetRows({ cells, c }: { cells: readonly SetCells[]; c: Palette }) {
  const { fontScale } = useWindowDimensions();
  const withKg = cells.some((x) => x.kg);
  const scale = Math.min(Math.max(fontScale, 1), 1.6);
  return (
    <View>
      {cells.map((x, i) => (
        <View key={i} accessible accessibilityLabel={`${i + 1}세트, ${[x.setup, x.kg ? segsText(x.kg) : null, segsText(x.amount)].filter(Boolean).join(' ')}`} style={styles.setRow}>
          <Text maxFontSizeMultiplier={1.6} style={[styles.setNo, { color: c.muted }]}>{`${i + 1}세트`}</Text>
          <View style={styles.setCells}>
            {x.setup ? <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: c.muted, flexShrink: 1, marginRight: 8 }]}>{x.setup}</Text> : null}
            {withKg ? (
              <>
                <View style={{ width: 78 * scale, alignItems: 'flex-end' }}>{x.kg ? <SegLine segs={x.kg} size={16} c={c} /> : null}</View>
                <Text maxFontSizeMultiplier={1.6} style={[styles.x, { width: 20 * scale, color: c.muted }]}>{x.kg ? '×' : ''}</Text>
              </>
            ) : null}
            <View style={{ minWidth: 40 * scale, alignItems: 'flex-end' }}><SegLine segs={x.amount} size={16} c={c} /></View>
          </View>
        </View>
      ))}
    </View>
  );
}

function PreviousDay({ day, first, lit, record, kind, unit, c }: { day: HistoryDay; first: boolean; lit: boolean; record: boolean; kind: ExerciseHistory['kind']; unit: WeightUnit; c: Palette }) {
  const segs = daySegs(day, kind, unit);
  return (
    <View
      accessible
      accessibilityLabel={`${dayName(day.date)} ${weekdayKo(day.date)}요일, ${segsText(segs)}${record ? ', 신기록' : ''}`}
      style={[styles.prev, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }, lit && { backgroundColor: c.skyTint, marginHorizontal: -10, paddingHorizontal: 10, borderRadius: 12 }]}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <Text maxFontSizeMultiplier={1.5} style={[styles.prevDate, { color: c.ink }]}>{`${dayName(day.date)} (${weekdayKo(day.date)})`}</Text>
        <SegLine segs={segs} size={15} c={c} />
      </View>
      {record ? <Icon name="trophy" size={15} color={c.link} /> : null}
    </View>
  );
}

/** 최근 12주 — 지표 고르기(이 운동에 뜻이 있는 것만) · 칸을 누르면 그날 · 값. 값이 있는 주가 둘 밑이면 그리지 않는다 */
function Trend({ history: h, unit, c }: { history: ExerciseHistory; unit: WeightUnit; c: Palette }) {
  const metrics = detailMetrics(h);
  const [metric, setMetric] = useState<DetailMetric | null>(metrics[0] ?? null);
  const active = metric && metrics.includes(metric) ? metric : metrics[0] ?? null;
  const today = toDateKey(new Date());
  const series = active ? weekSeries(h, active, today) : null;
  const lastIndex = series ? series.values.reduce<number | null>((at, v, i) => (v != null ? i : at), null) : null;
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked ?? lastIndex;
  const chart = active && series ? chartOf(active, series, unit) : null;
  if (!active || !series || !chart || !drawable(series)) return null;
  const readout = selected != null ? chart.readout(selected) : null;
  return (
    <Card c={c}>
      <View style={styles.between}>
        <StatsPicker<DetailMetric>
          title="그래프"
          label={METRIC_LABEL[active]}
          selected={active}
          options={metrics.map((m) => ({ value: m, label: METRIC_LABEL[m] }))}
          onSelect={(m) => {
            setMetric(m);
            setPicked(null);
          }}
          trigger={(open, expanded) => (
            <GlassPress c={c} compact accessibilityRole="button" accessibilityLabel={`그래프 지표 ${METRIC_LABEL[active]}`} accessibilityState={{ expanded }} onPress={open} style={styles.metric}>
              <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: c.ink }]}>{METRIC_LABEL[active]}</Text>
              <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
            </GlassPress>
          )}
          c={c}
        />
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted }]}>최근 12주</Text>
      </View>
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.readout, { color: c.muted }]}>
        {readout ? (
          <>
            {readout.title}
            {readout.lines.map((l, k) => (
              <Text key={k} style={[TYPE.numInline, { color: c.ink }]}>{`  ${l.text}`}</Text>
            ))}
          </>
        ) : ' '}
      </Text>
      <StatsPlot chart={chart} identity={`exercise-detail|${active}|${unit}`} selected={selected} onSelect={setPicked} c={c} />
    </Card>
  );
}

const weekName = (from: string, to: string) => `${dayName(from)} – ${from.slice(0, 7) === to.slice(0, 7) ? `${Number(to.slice(8))}일` : dayName(to)}`;

/** 기록 탭 통계 그래프(StatsPlot)가 그리는 모양 그대로 — 주 칸 하나의 계열 */
function chartOf(metric: DetailMetric, s: ReturnType<typeof weekSeries>, unit: WeightUnit): StatsChart {
  const peak = isPeakMetric(metric);
  const xs = s.values.filter((v): v is number => v != null);
  const hi = Math.max(...xs, 0);
  const lo = Math.min(...xs, hi);
  const weightLike = metric === 'top' || metric === 'e1rm';
  const pad = weightLike ? Math.max(2.5, (hi - lo) * 0.2) : Math.max(1, (hi - lo) * 0.2);
  /* 눈금은 둥근 수에서 — 무게 · 횟수 5, 시간 10초 */
  const step = metric === 'longest' ? 10 : 5;
  const bottom = peak ? Math.max(0, Math.floor((lo - pad) / step) * step) : 0;
  const top = peak ? Math.ceil((hi + pad) / step) * step : niceMax(hi);
  const format = (v: number) => segsText(metricSegs(metric, v, unit));
  const primary: ChartSeries = {
    key: 'primary',
    label: METRIC_LABEL[metric],
    unit: weightLike || metric === 'volume' ? unit : metric === 'sets' ? '세트' : metric === 'maxReps' || metric === 'reps' ? '회' : '초',
    mark: peak ? 'dot' : 'bar',
    values: s.values,
    stacks: null,
    samples: s.dayCounts,
    rest: s.values.map(() => false),
    top: weightLike ? round1(top) : top,
    bottom,
    format: (v) => (weightLike ? `${round1(toWeight(v, unit))}` : format(v)),
    total: null,
    totalWord: '',
    bounded: peak,
  };
  const readout = (i: number): Readout => {
    const slot = s.slots[i];
    const v = s.values[i];
    const when = peak && s.peakDates[i] ? dayName(s.peakDates[i]!) : weekName(slot.from, slot.to);
    if (v == null) return { title: weekName(slot.from, slot.to), lines: [{ text: '기록 없음', muted: true }], spoken: `${weekName(slot.from, slot.to)}, 기록 없음`, partial: false };
    const days = !peak && s.dayCounts[i] > 1 ? `${s.dayCounts[i]}일 · ` : '';
    const text = days + format(v);
    return { title: when, lines: [{ text }], spoken: `${when}, ${METRIC_LABEL[metric]} ${text}`, partial: false };
  };
  return {
    key: 'exercise' as StatsChart['key'],
    size: 'week',
    grouped: false,
    slots: s.slots,
    priorSlots: null,
    priorDates: null,
    priorRange: null,
    primary,
    ownTop: primary.top,
    ownBottom: primary.bottom,
    secondary: null,
    secondaryKind: null,
    layout: 'single',
    context: '',
    contextSpoken: '',
    delta: null,
    empty: null,
    summary: null,
    readout,
    rows: [],
    recordIds: null,
    spoken: `최근 12주 ${METRIC_LABEL[metric]}`,
  };
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: SPACE.pad, paddingTop: 18, paddingBottom: 48, gap: 16 },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  title: { flex: 1, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7, paddingTop: 6 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  loading: { marginTop: 48 },
  state: { alignItems: 'center', gap: 6, marginTop: 40 },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  empty: { textAlign: 'center', marginTop: 40 },
  stack: { gap: 12 },
  hero: { gap: 2, paddingBottom: 4 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 30 },
  card: { borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, overflow: 'hidden' },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  num: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { fontWeight: '600' },
  setRow: { paddingVertical: 5, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  setNo: { fontSize: 15 },
  setCells: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end', flexShrink: 1, gap: 0 },
  x: { fontSize: 14, textAlign: 'center' },
  prev: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 12 },
  prevDate: { fontSize: 16, fontWeight: '600' },
  more: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  metric: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  readout: { marginTop: 6 },
});

