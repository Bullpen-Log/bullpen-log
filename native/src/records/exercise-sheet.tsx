import { type Href, router } from 'expo-router';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import {
  METRIC_LABEL,
  careRow,
  compactText,
  dayRow,
  daySegs,
  daySeries,
  detailMetrics,
  growthOf,
  metricSegs,
  segsText,
  setCells,
  shortDate,
  summaryCells,
  type DayPoint,
  type DetailMetric,
} from '@/lib/records/exercise-detail';
import { toDateKey } from '@/lib/pitch-stats';
import { round1, toWeight, type WeightUnit } from '@/lib/units';
import type { ExerciseHistory, HistoryDay } from '@/lib/workout/history';
import { act } from '~/mechanics/parts';
import { usePrefs } from '~/lib/prefs';
import { sessionChanging, sessionRevision, subscribeToSession } from '~/lib/rpc';
import { RADIUS, SPACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { READABLE_WIDE } from '~/lib/layout';
import { Bar, BarButton } from '~/community/parts';
import { useDockBottom } from '~/coach/dock-room';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { Pulse } from '~/shell/motion';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { RecordNotice } from '~/training/record-ui';
import { weekdayKo } from '~/home/plan-model';
import { Block, Label, Months, monthOf, nextMonth, Rule, Stats } from './dash/cards';
import { dayDiff, thrown } from './dash/model';
import { SEGMENT_COLOR, Well } from './dash/parts';
import { KIND_ICON } from './day';
import { useRecords, useRecordsStatsItems } from './store';

/**
 * 기록 탭 › 운동 상세(2026-12-19 김민 확정 시안 23 · 24) — 날짜 기록 상세(./detail)와 같은 말씨: 제목 카드의 수치 세 칸 → 세부 카드.
 * 차례: 이름 · 수치(최고 · 1RM · 운동한 날) → 추이(운동한 날마다 한 점) → 횟수별 최고 → 기록 표(날짜 · 최고 세트 · 볼륨, 누르면 그날 세트) → 메모.
 * 자료: exercise-history.exerciseHistory(운동 화면 '내 기록'과 같은 셈 · 같은 관문 · 같은 신기록 잣대). 셈은 lib/records/exercise-detail.ts.
 * 암케어 동작(care, 시안 29)은 최고 · 추이를 견주지 않는다 — 한 날 수 · 던진 날/쉰 날 · 날짜별 한 양(그날 투구 · 무게)만.
 * 글자는 20 제목 · 18 값 · 15 본문 · 13 이름표, 숫자는 본문과 같은 글꼴. 날짜 기록의 운동 줄 · 통계 › 최고 기록에서 연다.
 */

const ROUTE = '/records/exercise';
/** 기록 표에 처음 몇 날 보일까 — 나머지는 '더 보기' */
const FIRST_PAGE = 5;
const SKY = SEGMENT_COLOR.pitch;
const CARE = SEGMENT_COLOR.armcare;

/** 기록 탭 날짜 기록 · 통계에서 운동 상세를 연다. date 를 주면 그날을 펼쳐 둔다. care — 암케어 기록에서 연 동작 */
export function openExerciseDetail(p: { id: string; title: string; date?: string; care?: boolean }) {
  pushOpen({ pathname: ROUTE as Href as never, params: { id: p.id, title: p.title, ...(p.date ? { date: p.date } : {}), ...(p.care ? { care: '1' } : {}) } });
}

export function ExerciseDetailScreen({ id, title, date, care = false }: { id: string; title: string; date?: string; care?: boolean }) {
  /* 계정이 바뀌면 앞 계정의 답을 버리고 새로 받는다 */
  const revision = useSyncExternalStore(subscribeToSession, sessionRevision);
  return sessionChanging() ? null : <Screen key={`${revision}|${id}`} id={id} title={title} date={date} care={care} />;
}

type Loaded = { history: ExerciseHistory; note?: string | null };
type Got = Loaded | { error: string };

function Screen({ id, title, date, care }: { id: string; title: string; date?: string; care: boolean }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom(inset.bottom + 35);
  const release = useRelease();
  const { weight: unit } = usePrefs();
  const [tries, setTries] = useState(0);
  const [got, setGot] = useState<{ tries: number; r: Got } | null>(null);
  useEffect(() => {
    let alive = true;
    void act<Loaded>('exercise-history.exerciseHistory', { exerciseId: id }).then((r) => {
      if (alive) setGot({ tries, r });
    });
    return () => {
      alive = false;
    };
  }, [id, tries]);
  const loaded = got?.tries === tries ? got.r : null;
  const guide = `/library/exercise/${id}`;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar title="운동 기록" back="뒤로" c={c} onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
        right={canOpen(guide, release) ? <BarButton label="운동 방법" onPress={() => pushOpen(guide as Href)} c={c} /> : null} />
      <ScrollView contentContainerStyle={[st.content, { paddingBottom: dockPad }, READABLE_WIDE]}>
        {!loaded ? (
          <View accessibilityLabel="운동 기록을 불러오는 중" style={st.loading}>
            {[150, 230, 200].map((h) => <Pulse key={h} style={{ height: h, borderRadius: RADIUS.card, backgroundColor: c.chip }} />)}
          </View>
        ) : 'error' in loaded ? (
          <RecordNotice c={c} retry={() => setTries((t) => t + 1)}>기록을 불러오지 못했어요.</RecordNotice>
        ) : care ? (
          <CareDetail history={loaded.history} note={loaded.note ?? null} title={title} date={date} unit={unit} c={c} />
        ) : (
          <Detail history={loaded.history} note={loaded.note ?? null} title={title} date={date} unit={unit} c={c} />
        )}
      </ScrollView>
    </View>
  );
}

function Detail({ history: h, note, title, date, unit, c }: { history: ExerciseHistory; note: string | null; title: string; date?: string; unit: WeightUnit; c: Palette }) {
  const icon = KIND_ICON.workout;
  const limited = h.capped ? '최근 기록' : h.windowLimited ? '최근 1년' : null;
  return (
    <>
      <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
        <View style={st.titleRow}>
          <Well name={icon.name} tone={icon.tone} size={36} c={c} />
          <View style={st.grow}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={[st.title, { color: c.ink }]}>{title}</Text>
            {limited ? <Label c={c}>{limited}</Label> : null}
          </View>
        </View>
        {h.days.length ? (
          <>
            <Rule c={c} style={st.rule} />
            <Stats cells={summaryCells(h, unit).map((x) => ({ k: x.label, v: x.value, sub: x.sub ?? undefined }))} c={c} />
          </>
        ) : null}
      </View>
      {!h.days.length ? (
        <View style={[st.card, st.empty, { backgroundColor: c.card, boxShadow: c.float }]}>
          <Text style={[TYPE.body, { color: c.muted }]}>최근 1년에 기록한 운동이 없어요.</Text>
        </View>
      ) : (
        <>
          <Trend history={h} unit={unit} c={c} />
          {h.repBests && h.repBests.length > 1 ? <RepBests list={h.repBests} unit={unit} c={c} /> : null}
          <History history={h} date={date} unit={unit} c={c} />
        </>
      )}
      {note?.trim() ? (
        <Block title="메모" c={c}>
          <Text selectable style={[TYPE.body, { color: c.ink }]}>{note.trim()}</Text>
        </Block>
      ) : null}
    </>
  );
}

/* ---------- 암케어 동작 ---------- */

const agoText = (days: number) => (days <= 0 ? '오늘' : days === 1 ? '어제' : `${days}일 전`);

/** 암케어 동작 기록 — 한 날 수 · 던진 날/쉰 날 · 날짜별 한 양. 투구 기록은 기록 탭이 받는 것과 같은 길로(첫 기록 날부터) */
function CareDetail({ history: h, note, title, date, unit, c }: { history: ExerciseHistory; note: string | null; title: string; date?: string; unit: WeightUnit; c: Palette }) {
  const icon = KIND_ICON.armcare;
  const today = toDateKey(new Date());
  const base = useRecords(today);
  const oldest = h.days[h.days.length - 1]?.date ?? today;
  const { items } = useRecordsStatsItems({ from: oldest, to: today }, base, h.days.length > 0, 0);
  /* 그날 투구 — 여러 번 던졌으면 가장 많이 던진 것의 이름 */
  const pitchOf = items ? new Map(thrown(items).sort((a, b) => a.pitches - b.pitches).map((p) => [p.date, p.title])) : null;
  const pitched = pitchOf ? h.days.filter((d) => pitchOf.has(d.date)).length : 0;
  const target = date ? h.days.findIndex((d) => d.date === date) : -1;
  const [more, setMore] = useState(false);
  const shown = more || target >= FIRST_PAGE ? h.days : h.days.slice(0, FIRST_PAGE);
  const rows = shown.map((d) => ({ d, ...careRow(d, unit) }));
  const weighted = h.days.some((d) => careRow(d, unit).kg);
  return (
    <>
      <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
        <View style={st.titleRow}>
          <Well name={icon.name} tone={icon.tone} size={36} c={c} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={[st.title, st.grow, { color: c.ink }]}>{title}</Text>
        </View>
        {h.days.length ? (
          <>
            <Rule c={c} style={st.rule} />
            <Stats c={c} cells={[
              { k: '한 날', v: `${h.total}일` },
              { k: '최근 4주', v: `${h.last28}일` },
              { k: '마지막', v: agoText(dayDiff(h.days[0].date, today)) },
            ]} />
          </>
        ) : null}
      </View>
      {!h.days.length ? (
        <View style={[st.card, st.empty, { backgroundColor: c.card, boxShadow: c.float }]}>
          <Text style={[TYPE.body, { color: c.muted }]}>최근 1년에 기록한 동작이 없어요.</Text>
        </View>
      ) : (
        <>
          {pitchOf ? (
            <Block title="한 날" right={<Label c={c}>{`${h.days.length}일`}</Label>} c={c}>
              <View accessible accessibilityLabel={`던진 날 ${pitched}일, 쉰 날 ${h.days.length - pitched}일`}>
                <View style={st.split}>
                  {pitched ? <View style={{ flex: pitched, backgroundColor: CARE, borderRadius: 4 }} /> : null}
                  {h.days.length - pitched ? <View style={{ flex: h.days.length - pitched, backgroundColor: withAlpha(CARE, 0.38), borderRadius: 4 }} /> : null}
                </View>
                <View style={st.splitLegend}>
                  {([['던진 날', pitched, CARE], ['쉰 날', h.days.length - pitched, withAlpha(CARE, 0.38)]] as const).map(([k, n, color]) => (
                    <View key={k} style={st.splitItem}>
                      <View style={[st.dot, { backgroundColor: color }]} />
                      <Text maxFontSizeMultiplier={1.3} style={[st.body, { color: c.muted }]}>{k}</Text>
                      <Text maxFontSizeMultiplier={1.3} style={[st.body, st.strong, { color: c.ink }]}>{`${n}일`}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </Block>
          ) : null}
          <Block title="기록" right={<Label c={c}>{`${h.days.length}번`}</Label>} c={c}>
            <View accessible={false} importantForAccessibility="no-hide-descendants" style={st.tableHead}>
              <Label c={c} style={st.grow}>날짜</Label>
              {pitchOf ? <Label c={c} style={st.pitchCol}>투구</Label> : null}
              {weighted ? <Label c={c} style={st.kgCol}>무게</Label> : null}
              <Label c={c} style={[st.careCol, !weighted && st.careWide]}>세트 × 횟수</Label>
            </View>
            <View style={st.rows}>
              {rows.map(({ d, amount, kg }) => {
                const pitch = pitchOf?.get(d.date) ?? null;
                return (
                  <View key={d.date} accessible accessibilityLabel={`${shortDate(d.date)} ${weekdayKo(d.date)}요일${pitch ? `, ${pitch}` : ''}${kg ? `, ${kg}` : ''}, ${amount}`}
                    style={[st.tableRow, { borderTopColor: c.line }]}>
                    <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[st.body, st.grow, { color: c.muted }]}>
                      <Text style={[st.strong, { color: c.ink }]}>{rowDate(d.date)}</Text>{`  ${weekdayKo(d.date)}`}
                    </Text>
                    {pitchOf ? <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[st.body, st.pitchCol, { color: pitch ? c.ink : c.muted }]}>{pitch ?? '–'}</Text> : null}
                    {weighted ? <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[st.body, st.tnum, st.kgCol, { color: c.muted }]}>{kg ?? '–'}</Text> : null}
                    <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[st.body, st.strong, st.careCol, !weighted && st.careWide, { color: c.ink }]}>{amount}</Text>
                  </View>
                );
              })}
            </View>
            {h.days.length > shown.length ? (
              <Press accessibilityRole="button" onPress={() => setMore(true)} style={[st.more, { borderTopColor: c.line }]}>
                <Text maxFontSizeMultiplier={1.3} style={[TYPE.buttonCompact, { color: c.link }]}>{`이전 기록 ${h.days.length - shown.length}번 더 보기`}</Text>
              </Press>
            ) : null}
          </Block>
        </>
      )}
      {note?.trim() ? (
        <Block title="메모" c={c}>
          <Text selectable style={[TYPE.body, { color: c.ink }]}>{note.trim()}</Text>
        </Block>
      ) : null}
    </>
  );
}

/* ---------- 추이 ---------- */

const numText = (v: number) => v.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
/** 그래프에 쓸 값(사용자 단위) · 숫자만 적은 글 */
function scaleOf(metric: DetailMetric, unit: WeightUnit) {
  const seconds = metric === 'longest' || metric === 'hold';
  const shown = (v: number) => (metric === 'top' || metric === 'e1rm' ? round1(toWeight(v, unit)) : metric === 'volume' ? Math.round(toWeight(v, unit)) : v);
  /* 단위 없는 글 — 눈금 · 최고 점 위(초는 '1분 05초'처럼 그대로) */
  const bare = (n: number) => (seconds ? segsText(metricSegs(metric, n, unit)) : numText(n));
  return { shown, bare, whole: metric !== 'top' && metric !== 'e1rm', text: (v: number) => segsText(metricSegs(metric, v, unit)) };
}

/** 눈금 간격 — 1 · 2 · 2.5 · 5 × 10ⁿ 가운데 raw 이상인 첫 값. 횟수 · 초는 정수로만 */
function niceStep(raw: number, whole: boolean) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw && (!whole || Number.isInteger(s))) ?? raw;
  return whole ? Math.max(1, Math.ceil(step)) : step;
}

/** 추이 — 운동한 날마다 한 점. 지표는 그릴 수 있는 것(점 둘 이상)만 고르개로 */
function Trend({ history: h, unit, c }: { history: ExerciseHistory; unit: WeightUnit; c: Palette }) {
  const options = detailMetrics(h).map((m) => ({ metric: m, points: daySeries(h, m) })).filter((o) => o.points.length >= 2);
  const [picked, setPicked] = useState<DetailMetric | null>(null);
  const active = options.find((o) => o.metric === picked) ?? options[0];
  if (!active) return null;
  const scale = scaleOf(active.metric, unit);
  const grown = growthOf(active.points);
  const rise = grown ? Math.round((scale.shown(grown.best) - scale.shown(grown.first)) * 10) / 10 : 0;
  return (
    <Block title="추이" c={c}
      right={options.length > 1 ? (
        <View accessibilityRole="tablist" style={[st.pick, { backgroundColor: c.chip }]}>
          {options.map((o) => {
            const on = o.metric === active.metric;
            return (
              <Press key={o.metric} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={METRIC_LABEL[o.metric]} hitSlop={6}
                onPress={() => { void Haptics.selectionAsync(); setPicked(o.metric); }}
                style={[st.pickItem, on && { backgroundColor: c.raised }]}>
                <Text maxFontSizeMultiplier={1.3} style={[st.label, { color: on ? c.ink : c.muted, fontWeight: on ? '600' : '500' }]}>{METRIC_LABEL[o.metric]}</Text>
              </Press>
            );
          })}
        </View>
      ) : null}>
      <TrendChart key={active.metric} points={active.points} scale={scale} label={METRIC_LABEL[active.metric]} c={c} />
      {grown && rise > 0 ? (
        <View accessible accessibilityLabel={`처음 ${scale.text(grown.first)}, 최고 ${scale.text(grown.best)}, ${scale.bare(rise)} 오름`} style={[st.growth, { borderTopColor: c.line }]}>
          <Text maxFontSizeMultiplier={1.3} style={[st.body, st.grow, { color: c.muted }]}>처음 → 최고</Text>
          <Text maxFontSizeMultiplier={1.3} style={[st.body, st.strong, { color: c.ink }]}>{`${scale.bare(scale.shown(grown.first))} → ${scale.text(grown.best)}`}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[st.body, st.strong, { color: SKY }]}>{`+${scale.bare(rise)}`}</Text>
        </View>
      ) : null}
    </Block>
  );
}

const CHART_H = 124;
function TrendChart({ points, scale, label, c }: { points: readonly DayPoint[]; scale: ReturnType<typeof scaleOf>; label: string; c: Palette }) {
  const [w, setW] = useState(0);
  const id = `e${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const from = points[0].date, to = points[points.length - 1].date;
  const days = Math.max(1, dayDiff(from, to));
  const values = points.map((p) => scale.shown(p.value));
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.3, hi * 0.02, 1);
  const x = (date: string) => 6 + (dayDiff(from, date) / days) * (w - 12);
  const y = (v: number) => 24 + (1 - (v - (lo - pad)) / (hi - lo + pad * 2)) * (CHART_H - 28);
  const pts = points.map((p, i) => [x(p.date), y(values[i])] as const);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const bi = values.indexOf(hi);
  /* 새 최고를 낸 날은 채운 점 — 첫 날은 견줄 앞 기록이 없다 */
  const rose = values.map((v, i) => i > 0 && v > Math.max(...values.slice(0, i)));
  const step = hi > lo ? niceStep((hi - lo) / 2, scale.whole) : 0;
  const grid: number[] = [];
  if (step) for (let t = Math.ceil(lo / step) * step; t <= hi + step * 0.01 && grid.length < 3; t += step) grid.push(Math.round(t * 100) / 100);
  const ticks: { at: number; text: string }[] = [];
  for (let m = from.slice(0, 8) + '01'; m <= to; m = nextMonth(m)) {
    if (m >= from) ticks.push({ at: dayDiff(from, m) / days, text: monthOf(m) });
  }
  if (!ticks.length || ticks[0].at > 0.2) ticks.unshift({ at: 0, text: monthOf(from) });
  return (
    <View accessible accessibilityLabel={`${label} 추이 ${points.length}일, 처음 ${scale.text(points[0].value)}, 최고 ${scale.text(points[bi].value)}, ${shortDate(points[bi].date)}`}
      onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      {w > 0 ? (
        <View style={{ height: CHART_H }}>
          <Svg width={w} height={CHART_H}>
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={SKY} stopOpacity={0.2} /><Stop offset="1" stopColor={SKY} stopOpacity={0} /></LinearGradient>
            </Defs>
            {grid.map((t) => <Line key={t} x1={0} x2={w} y1={y(t)} y2={y(t)} stroke={withAlpha(c.ink, 0.14)} strokeDasharray="2 4" />)}
            <Path d={`${line} L${pts[pts.length - 1][0].toFixed(1)} ${CHART_H} L${pts[0][0].toFixed(1)} ${CHART_H} Z`} fill={`url(#${id})`} />
            <Path d={line} fill="none" stroke={SKY} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {pts.length <= 40 ? pts.map(([px, py], i) => (i === bi ? null : (
              <Circle key={i} cx={px} cy={py} r={rose[i] ? 3.4 : 2.8} fill={rose[i] ? SKY : c.card} stroke={SKY} strokeWidth={1.6} />
            ))) : null}
            <Circle cx={pts[bi][0]} cy={pts[bi][1]} r={8} fill={SKY} opacity={0.3} />
            <Circle cx={pts[bi][0]} cy={pts[bi][1]} r={4.5} fill="#ffffff" />
          </Svg>
          {grid.map((t) => <Text key={t} maxFontSizeMultiplier={1.2} style={[st.gridTag, { top: y(t) - 17, color: withAlpha(c.muted, 0.7) }]}>{scale.bare(t)}</Text>)}
          <Text maxFontSizeMultiplier={1.2} style={[st.label, st.bestTag, { left: Math.max(0, Math.min(w - 64, pts[bi][0] - 32)), top: pts[bi][1] - 29, color: SKY }]}>{scale.bare(hi)}</Text>
        </View>
      ) : <View style={{ height: CHART_H }} />}
      <Months ticks={ticks} c={c} />
    </View>
  );
}

/* ---------- 횟수별 최고 ---------- */

function RepBests({ list, unit, c }: { list: NonNullable<ExerciseHistory['repBests']>; unit: WeightUnit; c: Palette }) {
  return (
    <Block title="횟수별 최고" c={c}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={st.tableHead}>
        <Label c={c} style={st.grow}>횟수</Label>
        <Label c={c} style={st.repKg}>무게</Label>
        <Label c={c} style={st.repDate}>날짜</Label>
      </View>
      <View style={st.rows}>
        {list.map((r) => {
          const kg = `${round1(toWeight(r.kg, unit))}${unit}`;
          return (
            <View key={r.reps} accessible accessibilityLabel={`${r.reps}회 최고 ${kg}, ${shortDate(r.date)}`} style={[st.tableRow, { borderTopColor: c.line }]}>
              <Text maxFontSizeMultiplier={1.3} style={[st.body, st.grow, st.tnum, { color: c.ink }]}>{`${r.reps}회`}</Text>
              <Text maxFontSizeMultiplier={1.3} style={[st.body, st.strong, st.repKg, { color: c.ink }]}>{kg}</Text>
              <Text maxFontSizeMultiplier={1.3} style={[st.body, st.tnum, st.repDate, { color: c.muted }]}>{shortDate(r.date)}</Text>
            </View>
          );
        })}
      </View>
    </Block>
  );
}

/* ---------- 기록 ---------- */

const rowDate = (key: string) => (Number(key.slice(0, 4)) !== new Date().getFullYear() ? `${key.slice(2, 4)}.` : '') + shortDate(key);

/** 기록 표 — 날짜 · 최고 세트 · 그날 양. 줄을 누르면 그날 세트(한 번에 하나) */
function History({ history: h, date, unit, c }: { history: ExerciseHistory; date?: string; unit: WeightUnit; c: Palette }) {
  const records = new Set(h.recordDates ?? []);
  const recordSets = h.recordSets ?? {};
  const target = date ? h.days.findIndex((d) => d.date === date) : -1;
  const [open, setOpen] = useState<string | null>(target >= 0 ? date! : h.days[0]?.date ?? null);
  const [more, setMore] = useState(false);
  /* 예전 날짜에서 열었으면 그날이 접힌 쪽에 있어도 보이게 */
  const shown = more || target >= FIRST_PAGE ? h.days : h.days.slice(0, FIRST_PAGE);
  return (
    <Block title="기록" right={<Label c={c}>{`${h.days.length}번`}</Label>} c={c}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={st.tableHead}>
        <Label c={c} style={st.grow}>날짜</Label>
        <Label c={c} style={st.topCol}>최고 세트</Label>
        <Label c={c} style={st.amountCol}>{h.kind === 'weight' ? '볼륨' : '합계'}</Label>
        <View style={st.chevCol} />
      </View>
      <View style={st.rows}>
        {shown.map((d) => {
          const on = open === d.date;
          const row = dayRow(d, h.kind, unit);
          const record = records.has(d.date);
          return (
            <View key={d.date} style={{ borderTopWidth: hair, borderTopColor: c.line }}>
              <Press accessibilityRole="button" accessibilityState={{ expanded: on }}
                accessibilityLabel={`${shortDate(d.date)} ${weekdayKo(d.date)}요일, 최고 세트 ${row.top}, ${row.amount}${record ? ', 신기록' : ''}`}
                onPress={() => { void Haptics.selectionAsync(); setOpen(on ? null : d.date); }} style={st.dayRow}>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[st.body, st.grow, { color: c.muted }]}>
                  <Text style={[st.strong, { color: c.ink }]}>{rowDate(d.date)}</Text>{`  ${weekdayKo(d.date)}`}
                </Text>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[st.body, st.strong, st.topCol, { color: record ? SKY : c.ink }]}>{row.top}</Text>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[st.body, st.tnum, st.amountCol, { color: c.muted }]}>{row.amount}</Text>
                <View style={st.chevCol}><Icon name={on ? 'chevron-up' : 'chevron-down'} size={16} color={on ? c.link : c.muted} /></View>
              </Press>
              {on ? <SetRows day={d} kind={h.kind} unit={unit} record={record ? recordSets[d.date] ?? 0 : null} c={c} /> : null}
            </View>
          );
        })}
      </View>
      {h.days.length > shown.length ? (
        <Press accessibilityRole="button" onPress={() => setMore(true)} style={[st.more, { borderTopColor: c.line }]}>
          <Text maxFontSizeMultiplier={1.3} style={[TYPE.buttonCompact, { color: c.link }]}>{`이전 기록 ${h.days.length - shown.length}번 더 보기`}</Text>
        </Press>
      ) : null}
    </Block>
  );
}

/**
 * 그날 세트 — 날짜 기록 상세의 세트 줄과 같은 모양(번호 · '60kg × 8', 번갈아 옅은 바탕). record 는 신기록 세트 차례(0 = 세트를 모름, null = 신기록 아님).
 * 기구 이름은 세트 위 옅은 한 줄. 세트 없이 요약만 남은 날은 한 줄.
 */
function SetRows({ day, kind, unit, record, c }: { day: HistoryDay; kind: ExerciseHistory['kind']; unit: WeightUnit; record: number | null; c: Palette }) {
  const shade = { backgroundColor: withAlpha(c.ink, 0.045) };
  if (!day.sets?.length) {
    return (
      <View style={st.sets}>
        <View style={[st.setRow, shade]}>
          <Text maxFontSizeMultiplier={1.3} style={[st.body, st.setText, { color: c.ink }]}>{compactText(daySegs(day, kind, unit))}</Text>
        </View>
      </View>
    );
  }
  const cells = day.sets.map((set) => setCells(set, kind, unit));
  const setups = [...new Set(cells.map((x) => x.setup).filter((x): x is string => !!x))];
  return (
    <View style={st.sets}>
      {setups.length ? <Label c={c} style={st.setup}>{setups.join(' · ')}</Label> : null}
      {cells.map((x, i) => {
        const best = record === i + 1;
        const value = compactText([...(x.kg ? [...x.kg, { t: 'x' as const, v: '×' }] : []), ...x.amount]);
        return (
          <View key={i} accessible accessibilityLabel={`${i + 1}세트 ${value}${best ? ', 신기록' : ''}`} style={[st.setRow, i % 2 === 0 && shade]}>
            <Text maxFontSizeMultiplier={1.3} style={[st.body, st.setNo, { color: c.muted }]}>{i + 1}</Text>
            <Text maxFontSizeMultiplier={1.3} style={[st.body, st.setText, st.grow, { color: best ? SKY : c.ink }]}>{value}</Text>
            {best ? <Text maxFontSizeMultiplier={1.3} style={[st.label, st.strong, { color: SKY }]}>신기록</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const hair = StyleSheet.hairlineWidth;
const st = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  content: { paddingHorizontal: SPACE.side, paddingTop: 8, gap: 12 },
  loading: { gap: 12 },
  card: { borderRadius: RADIUS.card, padding: SPACE.pad, overflow: 'hidden' },
  empty: { minHeight: 96, justifyContent: 'center', alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  rule: { marginTop: 16, marginBottom: 16 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  strong: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  tnum: { fontVariant: ['tabular-nums'] },
  pick: { flexDirection: 'row', borderRadius: RADIUS.pill, padding: 3, marginVertical: -6 },
  pickItem: { minHeight: 28, paddingHorizontal: 12, borderRadius: RADIUS.pill, justifyContent: 'center' },
  growth: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 42, marginTop: 12, marginBottom: -10, borderTopWidth: hair },
  gridTag: { position: 'absolute', left: 0, fontSize: 11, lineHeight: 14, fontVariant: ['tabular-nums'] },
  bestTag: { position: 'absolute', width: 64, textAlign: 'center', fontWeight: '600', fontVariant: ['tabular-nums'] },
  tableHead: { flexDirection: 'row', alignItems: 'center', minHeight: 26 },
  rows: { marginBottom: -10 },
  tableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderTopWidth: hair },
  repKg: { width: 96, textAlign: 'right' },
  repDate: { width: 72, textAlign: 'right' },
  dayRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  topCol: { width: 112, textAlign: 'right' },
  amountCol: { width: 86, textAlign: 'right' },
  chevCol: { width: 24, alignItems: 'flex-end' },
  split: { flexDirection: 'row', gap: 3, height: 8 },
  splitLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  splitItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  pitchCol: { width: 64 },
  kgCol: { width: 60, textAlign: 'right' },
  careCol: { width: 104, textAlign: 'right' },
  careWide: { width: 150 },
  sets: { paddingBottom: 12 },
  setup: { paddingHorizontal: 10, paddingBottom: 6 },
  setRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', borderRadius: 8, paddingHorizontal: 10 },
  setNo: { width: 34, fontWeight: '600', fontVariant: ['tabular-nums'] },
  setText: { fontWeight: '500', fontVariant: ['tabular-nums'] },
  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 10, marginBottom: -14, borderTopWidth: hair },
});
