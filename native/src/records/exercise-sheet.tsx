import { type Href, router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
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
} from '@/lib/records/exercise-detail';
import { toDateKey } from '@/lib/pitch-stats';
import { round1, toWeight, type WeightUnit } from '@/lib/units';
import type { ExerciseHistory, HistoryDay } from '@/lib/workout/history';
import { act } from '~/mechanics/parts';
import { usePrefs } from '~/lib/prefs';
import { sessionChanging, sessionRevision, subscribeToSession } from '~/lib/rpc';
import { RADIUS, TYPE, usePalette, type Palette } from '~/lib/ui';
import { READABLE } from '~/lib/layout';
import { Bar } from '~/community/parts';
import { useDockBottom } from '~/coach/dock-room';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { Pulse } from '~/shell/motion';
import { pushOpen } from '~/shell/release';
import { RecordLink, RecordNotice } from '~/training/record-ui';
import { Segmented, SectionHead } from '~/shell/heading';
import { StatsPlot } from './stats-chart';
import { weekdayKo } from '~/home/plan-model';
import type { ChartSeries, Readout, StatsChart } from './pitcher-stats';
import { niceMax } from './model';

/**
 * 기록 탭 › 운동 상세(2026-12-17 시안 8) — 트레이닝 탭 프로그램 상세(app/training/program/[id].tsx)와 같은 말투:
 * 구역 제목(SectionHead) → 카드 하나에 줄들(본문 15 보통 굵기 · 밑에 옅은 13), 고르개는 Segmented, 세트는 옅은 상자 안 줄.
 * 차례: 이름 → 최고 기록 → 최근 운동 → 최근 12주 → 이전 운동(누르면 그날 세트).
 * 자료: exercise-history.exerciseHistory(운동 화면 '내 기록'과 같은 셈 · 같은 관문 · 같은 신기록 잣대). 셈은 lib/records/exercise-detail.ts.
 * 기록 탭 날짜 기록의 운동 줄 · 통계 › 운동별 기록에서 연다. 뒤로 가면 기록 탭의 날짜 · 스크롤은 그대로.
 */

const ROUTE = '/records/exercise';
/** 이전 운동을 처음에 몇 날 보일까 — 나머지는 '더 보기' */
const FIRST_PAGE = 12;

/** 기록 탭 날짜 기록 · 통계에서 운동 상세를 연다. date 를 주면 그날을 펼쳐 둔다 */
export function openExerciseDetail(p: { id: string; title: string; date?: string }) {
  pushOpen({ pathname: ROUTE as Href as never, params: { id: p.id, title: p.title, ...(p.date ? { date: p.date } : {}) } });
}

export function ExerciseDetailScreen({ id, title, date }: { id: string; title: string; date?: string }) {
  /* 계정이 바뀌면 앞 계정의 답을 버리고 새로 받는다 */
  const revision = useSyncExternalStore(subscribeToSession, sessionRevision);
  return sessionChanging() ? null : <Screen key={`${revision}|${id}`} id={id} title={title} date={date} />;
}

type Got = { history: ExerciseHistory } | { error: string };

function Screen({ id, title, date }: { id: string; title: string; date?: string }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom(inset.bottom + 35);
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
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar title="운동 기록" back="뒤로" onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))} c={c} />
      <ScrollView contentContainerStyle={[{ padding: 18, paddingBottom: dockPad }, READABLE]}>
        {!loaded ? (
          <View accessibilityLabel="운동 기록을 불러오는 중">
            <Pulse style={{ height: 120, borderRadius: 20, backgroundColor: c.chip, marginBottom: 24 }} />
            {[1, 2, 3].map((i) => (
              <Pulse key={i} style={{ height: 68, borderRadius: 20, backgroundColor: c.chip, marginBottom: 10 }} />
            ))}
          </View>
        ) : 'error' in loaded ? (
          <RecordNotice c={c} retry={() => setTries((t) => t + 1)}>기록을 불러오지 못했어요.</RecordNotice>
        ) : (
          <Detail history={loaded.history} title={title} date={date} unit={unit} c={c} />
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

function Detail({ history: h, title, date, unit, c }: { history: ExerciseHistory; title: string; date?: string; unit: WeightUnit; c: Palette }) {
  const records = new Set(h.recordDates ?? []);
  const recordSets = h.recordSets ?? {};
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(date ?? null);
  const hero = h.days.length ? heroOf(h, unit) : null;
  const [recent, ...previous] = h.days;
  /* 예전 날짜에서 열었으면 그날이 접힌 쪽에 있어도 보이게 */
  const target = date ? previous.findIndex((d) => d.date === date) : -1;
  const shown = more || target >= FIRST_PAGE ? previous : previous.slice(0, FIRST_PAGE);
  const recentSets = recent ? daySetCount(recent) : 0;
  return (
    <View style={st.stack}>
      {/* 이름 — 프로그램 상세 머리 글과 같은 26/800, 밑에 옅은 한 줄 */}
      <View style={st.head}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[st.name, { color: c.ink }]}>{title}</Text>
        <Text style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{`${h.windowLimited || h.capped ? '최근 기록' : '최근 1년'} · ${h.days.length}번 기록`}</Text>
      </View>

      {hero ? (
        <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
          <View accessible accessibilityLabel={`${hero.label}, ${segsText(hero.segs)}, ${dayName(hero.date)}`} style={[st.row, st.rowLine]}>
            <View style={st.grow}>
              <Text style={[TYPE.body, { color: c.ink }]}>{hero.label}</Text>
              <Text style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{`${dayName(hero.date)} ${weekdayKo(hero.date)}요일`}</Text>
            </View>
            <Text style={[st.best, { color: c.ink }]}>{segsText(hero.segs)}</Text>
          </View>
        </View>
      ) : null}

      {!recent ? (
        <Text style={[TYPE.body, { color: c.muted }]}>최근 1년에 기록한 운동이 없어요.</Text>
      ) : (
        <>
          <View>
            <SectionHead title="최근 운동" />
            <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
              <View style={st.row}>
                <Text style={[TYPE.body, { color: c.ink }]}>{`${dayName(recent.date)} ${weekdayKo(recent.date)}요일`}</Text>
                {recentSets ? <Text style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{`${recentSets}세트`}</Text> : null}
              </View>
              <SetRows day={recent} kind={h.kind} unit={unit} record={records.has(recent.date) ? recordSets[recent.date] ?? 0 : null} c={c} />
            </View>
          </View>

          <Trend history={h} unit={unit} c={c} />

          {previous.length ? (
            <View>
              <SectionHead title="이전 운동" />
              <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
                {shown.map((d, i) => (
                  <DayRow key={d.date} day={d} first={i === 0} open={open === d.date} record={records.has(d.date) ? recordSets[d.date] ?? 0 : null}
                    onToggle={() => {
                      void Haptics.selectionAsync();
                      setOpen((o) => (o === d.date ? null : d.date));
                    }}
                    kind={h.kind} unit={unit} c={c} />
                ))}
              </View>
              {previous.length > shown.length ? (
                <RecordLink label={`이전 운동 ${previous.length - shown.length}번 더 보기`} onPress={() => setMore(true)} c={c} />
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

/**
 * 그날 세트 — 같은 카드의 줄(선으로만 나뉨): '1세트' · '60kg × 5회'. 밝은 상자를 겹치면 카드색과 어긋났다(2026-12-17 김민).
 * record 는 신기록 세트 차례(0 = 세트를 모름, null = 신기록 아님). 기구 이름은 세트 위 옅은 한 줄
 */
function SetRows({ day, kind, unit, record, c }: { day: HistoryDay; kind: ExerciseHistory['kind']; unit: WeightUnit; record: number | null; c: Palette }) {
  const line = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line };
  if (!day.sets?.length) {
    return (
      <View style={[st.setRow, line]}>
        <Text style={[TYPE.body, TYPE.numInline, { flex: 1, color: c.ink, fontWeight: '400' }]}>{segsText(daySegs(day, kind, unit))}</Text>
        {record != null ? <Icon name="trophy" size={15} color={c.link} /> : null}
      </View>
    );
  }
  const cells = day.sets.map((set) => setCells(set, kind, unit));
  const setups = [...new Set(cells.map((x) => x.setup).filter((x): x is string => !!x))];
  return (
    <View>
      {setups.length ? <Text style={[TYPE.sub, st.setup, line, { color: c.muted }]}>{setups.join(' · ')}</Text> : null}
      {cells.map((x, i) => {
        const best = record === i + 1;
        const value = [x.kg ? segsText(x.kg) : null, segsText(x.amount)].filter(Boolean).join(' × ');
        return (
          <View key={i} accessible accessibilityLabel={`${i + 1}세트, ${value}${best ? ', 신기록' : ''}`} style={[st.setRow, line]}>
            <Text style={[TYPE.sub, TYPE.numInline, { width: 52, color: c.muted, fontWeight: '400' }]}>{`${i + 1}세트`}</Text>
            <Text style={[TYPE.body, TYPE.numInline, { flex: 1, color: c.ink, fontWeight: best ? '600' : '400' }]}>{value}</Text>
            {best ? <Icon name="trophy" size={15} color={c.link} /> : null}
          </View>
        );
      })}
    </View>
  );
}

/** 이전 운동 한 날 — 프로그램 세션 줄처럼 '12월 3일 목요일' · 밑에 '4세트 · 최고 90kg'. 누르면 그날 세트 줄 */
function DayRow({ day, first, open, record, onToggle, kind, unit, c }: {
  day: HistoryDay; first: boolean; open: boolean; record: number | null; onToggle: () => void; kind: ExerciseHistory['kind']; unit: WeightUnit; c: Palette;
}) {
  const n = daySetCount(day);
  /* 트레이닝 기록의 운동 줄과 같은 글 — '4세트 · 최고 90kg', 무게가 없으면 '2세트 · 8회' */
  const top = dayTopSegs(day, kind, unit);
  const at = top.findIndex((x) => x.t === 'x');
  const sub = [n ? `${n}세트` : null, at > 0 ? `최고 ${segsText(top.slice(0, at))}` : segsText(top)].filter(Boolean).join(' · ');
  const name = `${dayName(day.date)} ${weekdayKo(day.date)}요일`;
  return (
    <View style={!first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
      <Press onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`${name}, ${sub}${record != null ? ', 신기록' : ''}`} style={[st.row, st.rowLine]}>
        <View style={st.grow}>
          <Text style={[TYPE.body, { color: c.ink }]}>{name}</Text>
          <Text style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{sub}</Text>
        </View>
        {record != null ? <Icon name="trophy" size={16} color={c.link} /> : null}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={open ? c.link : c.muted} />
      </Press>
      {open ? <SetRows day={day} kind={kind} unit={unit} record={record} c={c} /> : null}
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
    <View>
      <SectionHead title="최근 12주" />
      {/* 고르개는 카드 밖 — 프로그램 상세의 '1주 · 2주'처럼 바탕 위, 카드는 값과 그래프만 */}
      {metrics.length > 1 ? (
        <View style={st.seg}>
          <Segmented label="운동 상세 지표" options={metrics.map((m) => ({ value: m, label: METRIC_LABEL[m] }))} value={active}
            onChange={(m) => { setMetric(m); setPicked(null); }} />
        </View>
      ) : null}
      <View style={[st.card, st.pad, { backgroundColor: c.card, boxShadow: c.float }]}>
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5} style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>
          {readout ? (
            <>
              {readout.title}
              {readout.lines.map((l, k) => (
                <Text key={k} style={{ color: l.muted ? c.muted : c.ink, fontWeight: l.muted ? '400' : '600' }}>{` · ${l.text}`}</Text>
              ))}
            </>
          ) : ' '}
        </Text>
        <StatsPlot chart={chart} identity={`exercise-detail|${active}|${unit}`} selected={selected} onSelect={setPicked} c={c} />
      </View>
    </View>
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

/* 프로그램 상세(app/training/program/[id].tsx st)와 같은 치수 — 카드 · 줄 · 옅은 세트 상자 */
const st = StyleSheet.create({
  stack: { gap: 24 },
  head: { gap: 4, paddingHorizontal: 2 },
  name: { fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7 },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  pad: { paddingHorizontal: 18, paddingVertical: 16, gap: 12 },
  row: { gap: 2, minHeight: 44, paddingHorizontal: 18, paddingVertical: 12 },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  best: { fontSize: 17, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.2 },
  seg: { marginBottom: 12 },
  setup: { paddingHorizontal: 18, paddingVertical: 10 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 18 },
});
