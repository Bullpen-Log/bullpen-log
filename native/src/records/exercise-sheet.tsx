import { type Href, router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  METRIC_LABEL,
  dayTopSegs,
  daySegs,
  daySetCount,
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
} from '@/lib/records/exercise-detail';
import { toDateKey } from '@/lib/pitch-stats';
import { round1, toWeight, type WeightUnit } from '@/lib/units';
import type { ExerciseHistory, HistoryDay } from '@/lib/workout/history';
import { act } from '~/mechanics/parts';
import { usePrefs } from '~/lib/prefs';
import { sessionChanging, sessionRevision, subscribeToSession } from '~/lib/rpc';
import { SPACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { pushOpen } from '~/shell/release';
import { StatsPlot } from './stats-chart';
import { weekdayKo } from '~/home/plan-model';
import type { ChartSeries, Readout, StatsChart } from './pitcher-stats';
import { niceMax } from './model';
import { Badge, Chevron, HeroCard, ListCard, ListRow, Section, SegLine, useWeightColumn, WeightLine } from './list-ui';

/**
 * 기록 탭 › 운동 상세(2026-12-17, 시안 .claude/shots/records-hevy-v5.png) — 아래에서 올라오는 시트. 트레이닝 탭 상세와 같은 모양(list-ui.tsx).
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
  const records = new Set(h.recordDates ?? []);
  const recordSets = h.recordSets ?? {};
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(date ?? null);
  if (!h.days.length) {
    return <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.empty, { color: c.muted }]}>최근 1년에 기록한 운동이 없어요</Text>;
  }
  const hero = heroOf(h, unit);
  const [recent, ...previous] = h.days;
  /* 예전 날짜에서 열었으면 그날이 접힌 쪽에 있어도 보이게 */
  const target = date ? previous.findIndex((d) => d.date === date) : -1;
  const shown = more || target >= FIRST_PAGE ? previous : previous.slice(0, FIRST_PAGE);
  const recentSets = daySetCount(recent);
  return (
    <View style={styles.stack}>
      {hero ? (
        <HeroCard icon="trophy" c={c}>
          <View accessible accessibilityLabel={`${hero.label}, ${segsText(hero.segs)}, ${dayName(hero.date)}`} style={styles.heroText}>
            <Text maxFontSizeMultiplier={1.5} style={[styles.eyebrow, { color: c.muted }]}>{hero.label}</Text>
            <View style={styles.heroValue}><SegLine segs={hero.segs} size={34} weight="800" c={c} /></View>
            <Text maxFontSizeMultiplier={1.5} style={[styles.heroSub, { color: c.muted }]}>{dayName(hero.date)}</Text>
          </View>
        </HeroCard>
      ) : null}

      <Section title="최근 운동" sub={[dayName(recent.date), recentSets ? `${recentSets}세트` : null].filter(Boolean).join(' · ')} c={c} />
      <ListCard c={c}>
        <DaySets day={recent} kind={h.kind} unit={unit} record={records.has(recent.date) ? recordSets[recent.date] ?? 0 : null} c={c} />
      </ListCard>

      <Trend history={h} unit={unit} c={c} />

      {previous.length ? (
        <>
          <Section title="이전 운동" sub={`${previous.length}번 했어요`} c={c} />
          <ListCard c={c}>
            {shown.map((d, i) => {
              const month = monthName(d.date);
              const head = i === 0 || monthName(shown[i - 1].date) !== month;
              return (
                <View key={d.date}>
                  {head ? <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.month, { color: c.muted }, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>{month}</Text> : null}
                  <PreviousDay day={d} first={head} lit={d.date === date} open={open === d.date} onToggle={() => setOpen((o) => (o === d.date ? null : d.date))}
                    record={records.has(d.date)} kind={h.kind} unit={unit} c={c} />
                </View>
              );
            })}
            {previous.length > shown.length ? (
              <Press accessibilityRole="button" accessibilityLabel={`이전 운동 ${previous.length - shown.length}번 더 보기`} onPress={() => setMore(true)}
                style={[styles.more, { borderTopColor: c.line }]}>
                <Text maxFontSizeMultiplier={1.5} style={[TYPE.buttonCompact, { color: c.link }]}>더 보기</Text>
              </Press>
            ) : null}
          </ListCard>
        </>
      ) : null}
    </View>
  );
}

const monthName = (key: string) => {
  const y = Number(key.slice(0, 4));
  return `${y !== new Date().getFullYear() ? `${y}년 ` : ''}${Number(key.slice(5, 7))}월`;
};

/** 그날 세트 — 한 줄에 '무게 × 횟수' 하나. 기구 이름은 그 밑 옅은 줄. record 는 신기록 세트 차례(0 = 세트를 모름, null = 신기록 아님) */
function DaySets({ day, kind, unit, record, c }: { day: HistoryDay; kind: ExerciseHistory['kind']; unit: WeightUnit; record: number | null; c: Palette }) {
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(Math.max(fontScale, 1), 1.6);
  const col = useWeightColumn();
  if (!day.sets?.length) {
    const segs = daySegs(day, kind, unit);
    return (
      <ListRow compact first title={<SegLine segs={segs} size={17} c={c} />} label={segsText(segs)} c={c}
        right={record != null ? <Icon name="trophy" size={17} color={c.link} /> : null} />
    );
  }
  return (
    <>
      {day.sets.map((set, i) => {
        const cells = setCells(set, kind, unit);
        const segs = [...(cells.kg ? [...cells.kg, { t: 'x', v: '×' } as Seg] : []), ...cells.amount];
        const best = record === i + 1;
        return (
          <ListRow key={i} compact first={i === 0}
            title={
              /* '1세트'와 값은 한 줄 · 같은 기준선(따로 세로 가운데에 두면 라벨이 떠 보였다) */
              <View>
                <WeightLine segs={segs} size={17} col={col} c={c}
                  lead={<Text maxFontSizeMultiplier={1.4} style={[styles.setNo, { width: 48 * scale, color: c.muted }]}>{`${i + 1}세트`}</Text>} />
                {cells.setup ? <Text maxFontSizeMultiplier={1.5} style={[styles.setSetup, { marginLeft: 48 * scale, color: c.muted }]}>{cells.setup}</Text> : null}
              </View>
            }
            label={`${i + 1}세트, ${[cells.setup, segsText(segs)].filter(Boolean).join(' ')}${best ? ', 신기록' : ''}`} c={c}
            right={best ? <Icon name="trophy" size={17} color={c.link} /> : null} />
        );
      })}
    </>
  );
}

/** 이전 운동 한 날 — 날짜 배지 · 그날 가장 무거운 세트 한 줄 · '금요일 · 3세트'. 누르면 그날 세트가 펼쳐진다 */
function PreviousDay({ day, first, lit, open, onToggle, record, kind, unit, c }: {
  day: HistoryDay; first: boolean; lit: boolean; open: boolean; onToggle: () => void; record: boolean; kind: ExerciseHistory['kind']; unit: WeightUnit; c: Palette;
}) {
  const nestCol = useWeightColumn();
  const top = dayTopSegs(day, kind, unit);
  const n = daySetCount(day);
  const sub = [`${weekdayKo(day.date)}요일`, n ? `${n}세트` : null, record ? '최고 기록' : null].filter(Boolean).join(' · ');
  const many = (day.sets?.length ?? 0) > 1;
  return (
    <View style={lit && { backgroundColor: withAlpha(c.action, 0.12) }}>
      <ListRow first={first} badge={<Badge text={String(Number(day.date.slice(8, 10)))} on={lit} c={c} />} title={<SegLine segs={top} size={17} c={c} />} sub={sub}
        label={`${dayName(day.date)} ${weekdayKo(day.date)}요일, ${segsText(top)}${n ? `, ${n}세트` : ''}${record ? ', 신기록' : ''}`}
        onPress={many ? onToggle : undefined} expanded={many ? open : undefined} c={c}
        right={record || many ? (
          <View style={styles.right}>
            {record ? <Icon name="trophy" size={17} color={c.link} /> : null}
            {many ? <Chevron name={open ? 'chevron-up' : 'chevron-down'} on={open} c={c} /> : null}
          </View>
        ) : null} />
      {open && many ? (
        <View style={styles.nest}>
          {day.sets!.map((set, i) => {
            const cells = setCells(set, kind, unit);
            const segs = [...(cells.kg ? [...cells.kg, { t: 'x', v: '×' } as Seg] : []), ...cells.amount];
            return (
              <View key={i} accessible accessibilityLabel={`${i + 1}세트, ${[cells.setup, segsText(segs)].filter(Boolean).join(' ')}`} style={styles.nestRow}>
                <WeightLine segs={segs} size={15} col={nestCol} c={c}
                  lead={<Text maxFontSizeMultiplier={1.4} style={[styles.nestNo, { color: c.muted }]}>{i + 1}</Text>} />
                {cells.setup ? <Text maxFontSizeMultiplier={1.5} style={[styles.setSetup, { marginLeft: 28, color: c.muted }]}>{cells.setup}</Text> : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** 최근 12주 — 그릴 수 있는 지표만 알약으로(고른 것이 그릴 수 없게 되어 고르개가 사라지던 것 · 코덱스 검토 3). 칸을 누르면 그날 · 값 */
function Trend({ history: h, unit, c }: { history: ExerciseHistory; unit: WeightUnit; c: Palette }) {
  const today = toDateKey(new Date());
  const metrics = detailMetrics(h).filter((m) => drawable(weekSeries(h, m, today)));
  const [metric, setMetric] = useState<DetailMetric | null>(null);
  const active = metric && metrics.includes(metric) ? metric : metrics[0] ?? null;
  const series = active ? weekSeries(h, active, today) : null;
  const lastIndex = series ? series.values.reduce<number | null>((at, v, i) => (v != null ? i : at), null) : null;
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked ?? lastIndex;
  if (!active || !series) return null;
  const chart = chartOf(active, series, unit);
  const readout = selected != null ? chart.readout(selected) : null;
  return (
    <>
      <Section title="최근 12주" c={c} />
      {metrics.length > 1 ? (
        <View accessibilityRole="tablist" style={styles.pills}>
          {metrics.map((m) => {
            const on = m === active;
            return (
              <Press key={m} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setMetric(m); setPicked(null); }}
                style={[styles.pill, { backgroundColor: on ? c.action : c.chip }]}>
                <Text maxFontSizeMultiplier={1.4} style={[styles.pillText, { color: on ? c.onAction : c.ink }]}>{METRIC_LABEL[m]}</Text>
              </Press>
            );
          })}
        </View>
      ) : null}
      <ListCard c={c} style={styles.chartCard}>
        {/* 읽는 줄 하나 — 날짜와 값을 같은 크기로(크기가 다르면 기준선이 어긋나 보였다) */}
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5} style={[styles.readout, { color: c.muted }]}>
          {readout ? (
            <>
              {readout.title}
              {readout.lines.map((l, k) => (
                <Text key={k} style={{ color: l.muted ? c.muted : c.ink, fontWeight: l.muted ? '400' : '700' }}>{` · ${l.text}`}</Text>
              ))}
            </>
          ) : ' '}
        </Text>
        <StatsPlot chart={chart} identity={`exercise-detail|${active}|${unit}`} selected={selected} onSelect={setPicked} c={c} />
      </ListCard>
    </>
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
    /* 눈금에도 단위를 붙인다 — '145' 만으로는 kg 인지 회인지 모른다(시뮬레이터 점검) */
    format: (v) => (weightLike ? `${round1(toWeight(v, unit))}${unit}` : format(v)),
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
  heroText: { paddingRight: 62 },
  eyebrow: { fontSize: 13, fontWeight: '600' },
  heroValue: { marginTop: 6 },
  heroSub: { fontSize: 15, marginTop: 6 },
  month: { fontSize: 13, fontWeight: '700', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nest: { paddingLeft: 65, paddingRight: 16, paddingBottom: 10 },
  nestRow: { minHeight: 40, justifyContent: 'center', paddingVertical: 8 },
  nestNo: { width: 28, fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'] },
  setNo: { fontSize: 15, fontWeight: '500' },
  setSetup: { fontSize: 14, lineHeight: 19, marginTop: 1 },
  more: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { minHeight: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center' },
  pillText: { fontSize: 14, fontWeight: '600' },
  chartCard: { paddingHorizontal: 14, paddingTop: 16, paddingBottom: 10 },
  readout: { marginHorizontal: 2, marginBottom: 12, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
});
