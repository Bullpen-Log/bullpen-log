/**
 * 기록 › 통계 분석 카드(시안 18) — 투구 · 운동 · 암케어. 숫자 계산은 ./model, 그리기 부품은 ./parts.
 * 카드 하나 = 머리(아이콘 우물 + 제목) · 큰 숫자 하나 · 그림 · 줄(오른쪽 숫자 하나). 기록이 모자라면 카드를 그리지 않는다(부르는 쪽이 null 을 거른다).
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { round1, toSpeed, toWeight } from '@/lib/units';
import { TYPE, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { HomeCardLight } from '~/shell/home-card-light';
import { PROGRAM_COVERS } from '~/training/program-cards';
import type { Units } from '../pitcher-stats';
import {
  AREA_GROUPS, md, WEEKDAY,
  type CalendarCell, type Composition, type MixRow, type Note, type PersonalRecord, type PitchDayCare, type ProgramRow, type Rhythm, type Satisfaction,
} from './model';
import { BigNumber, Card, CardHead, Donut, Glyph, LineChart, Meter, Rating, RowValue, SegmentRing, Spark, Swatch, TONE, Well } from './parts';

const SKY_BAR = '#38bdf8';
const GREY_BAR = '#64748b';
const CARE_BAR = '#a78bfa';

/* ---------- 투구 ---------- */

/** 불펜 노트 — 만족도를 남긴 회차(최근 먼저). 옆으로 넘긴다 */
export function NotesCarousel({ notes, onOpen, c }: { notes: readonly Note[]; onOpen: (n: Note) => void; c: Palette }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={262} snapToAlignment="start"
      contentContainerStyle={styles.notes} style={styles.notesWrap}>
      {notes.slice(0, 8).map((n) => (
        <Press key={n.id} accessibilityRole="button" onPress={() => onOpen(n)}
          accessibilityLabel={`${n.type} ${+n.date.slice(5, 7)}월 ${+n.date.slice(8, 10)}일, ${n.pitches}구, 만족도 ${n.satisfaction}점${n.good.length ? `, 좋았던 감각 ${n.good.join(', ')}` : ''}${n.bad.length ? `, 아쉬운 감각 ${n.bad.join(', ')}` : ''}`}
          style={[styles.note, { backgroundColor: c.card, boxShadow: c.float }]}>
          <HomeCardLight c={c} />
          <View style={styles.noteTop}>
            <View style={styles.noteType}>
              <Glyph name="baseball" size={16} tone={TONE.sky} />
              <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: c.ink }]}>{n.type}</Text>
            </View>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400', fontSize: 14 }]}>{`${md(n.date)} ${WEEKDAY[new Date(n.date).getUTCDay()]}`}</Text>
          </View>
          <View style={{ marginTop: 10, marginBottom: 8 }}><BigNumber value={String(n.pitches)} unit="구" c={c} /></View>
          <Rating value={n.satisfaction} c={c} size={14} />
          {n.good.length || n.bad.length ? (
            <View style={styles.chips}>
              {n.good.map((g) => <Cue key={'g' + g} text={g} good c={c} />)}
              {n.bad.map((b) => <Cue key={'b' + b} text={b} good={false} c={c} />)}
            </View>
          ) : null}
        </Press>
      ))}
    </ScrollView>
  );
}

function Cue({ text, good, c }: { text: string; good: boolean; c: Palette }) {
  return (
    <View style={[styles.cue, { backgroundColor: good ? withAlpha(SKY_BAR, 0.14) : withAlpha(c.muted, 0.12) }]}>
      <Glyph name={good ? 'up' : 'down'} size={12} tone={good ? TONE.sky : TONE.white} />
      <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: good ? c.ink : c.muted }]}>{text}</Text>
    </View>
  );
}

export function SatisfactionCard({ sat, c }: { sat: Satisfaction; c: Palette }) {
  const max = Math.max(1, ...sat.good.map((g) => g[1]), ...sat.bad.map((b) => b[1]));
  const rows = (list: readonly [string, number][], color: string) => list.map(([name, n]) => (
    <View key={name} accessible accessibilityLabel={`${name} ${n}회`} style={styles.cueRow}>
      <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[TYPE.body, styles.cueName, { color: c.ink, fontSize: 16 }]}>{name}</Text>
      <Meter ratio={n / max} color={color} c={c} />
      <View style={styles.cueValue}><RowValue value={String(n)} unit="회" c={c} size={18} /></View>
    </View>
  ));
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="star" tone={TONE.amber} title="투구 만족도" c={c} />
      <View style={styles.between}>
        <BigNumber value={sat.average.toFixed(1)} unit="/ 5" c={c} />
        <Rating value={sat.average} c={c} size={16} />
      </View>
      {sat.series.length >= 3 ? (
        <LineChart values={sat.series} lo={1} hi={5} grid={[1, 3, 5]} gridLabels color="#7dd3fc" height={104} start={md(sat.first)} end={md(sat.last)}
          label={`회차별 만족도, ${md(sat.first)}부터 ${md(sat.last)}까지 ${sat.series.length}회`} c={c} />
      ) : null}
      {sat.good.length ? <GroupLabel icon="up" text="좋았던 감각" c={c} /> : null}
      {rows(sat.good, SKY_BAR)}
      {sat.bad.length ? <GroupLabel icon="down" text="아쉬운 감각" c={c} /> : null}
      {rows(sat.bad, GREY_BAR)}
    </Card>
  );
}

function GroupLabel({ icon, text, c }: { icon?: 'up' | 'down' | 'swap'; text: string; c: Palette }) {
  return (
    <View style={styles.groupLabel}>
      {icon ? <Glyph name={icon} size={14} tone={icon === 'up' ? TONE.sky : TONE.white} /> : null}
      <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted, fontWeight: '600', fontSize: 14 }]}>{text}</Text>
    </View>
  );
}

const TYPE_COLOR: Record<string, string> = { 불펜: SKY_BAR, 라이브: '#e2e8f0', 경기: '#f59e0b', 캐치볼: '#4b5d78' };
const EFFORT_COLOR: Record<string, string> = { high: SKY_BAR, mid: '#2f7fae', low: '#4b5d78', unknown: '#334155' };
const mixColor = (by: 'type' | 'effort', r: MixRow) => (by === 'type' ? (TYPE_COLOR[r.key] ?? '#334155') : EFFORT_COLOR[r.key]);

export function MixCard({ mix, by, onBy, c }: { mix: { total: number; rows: MixRow[] }; by: 'type' | 'effort'; onBy: (b: 'type' | 'effort') => void; c: Palette }) {
  const single = mix.rows.length === 1;
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="baseball" tone={TONE.sky} title="투구 구성" c={c} right={<MiniToggle value={by} onChange={onBy} c={c} />} />
      {single ? null : <BigNumber value={mix.total.toLocaleString('ko-KR')} unit="구" c={c} />}
      {single ? null : (
        <View accessible={false} style={styles.stack}>
          {mix.rows.map((r) => <View key={r.key} style={{ flex: r.pitches, backgroundColor: mixColor(by, r), borderRadius: 6 }} />)}
        </View>
      )}
      {mix.rows.map((r, k) => (
        <View key={r.key} accessible accessibilityLabel={`${r.label} ${r.pitches}구, 전체의 ${Math.round((r.pitches / mix.total) * 100)}%`}
          style={[styles.line, k > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Swatch color={mixColor(by, r)} />
          <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, styles.lineName, { color: c.ink, fontSize: 16 }]}>{r.label}</Text>
          <RowValue value={r.pitches.toLocaleString('ko-KR')} unit="구" c={c} />
        </View>
      ))}
    </Card>
  );
}

function MiniToggle({ value, onChange, c }: { value: 'type' | 'effort'; onChange: (v: 'type' | 'effort') => void; c: Palette }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="투구 구성 기준" style={[styles.toggle, { backgroundColor: c.chip }]}>
      {(['type', 'effort'] as const).map((v) => (
        <Press key={v} accessibilityRole="radio" accessibilityState={{ checked: value === v }} onPress={() => onChange(v)}
          style={[styles.toggleBtn, value === v && { backgroundColor: c.raised }]}>
          <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, { color: value === v ? c.ink : c.muted, fontWeight: '600', fontSize: 14 }]}>{v === 'type' ? '종류' : '체감 강도'}</Text>
        </Press>
      ))}
    </View>
  );
}

export function VelocityCard({ series, units, c }: { series: { date: string; kmh: number }[]; units: Units; c: Palette }) {
  const speed = (kmh: number) => round1(toSpeed(kmh, units.speed));
  const vals = series.map((s) => speed(s.kmh));
  const lo = Math.floor(Math.min(...vals) - 2), hi = Math.ceil(Math.max(...vals) + 2);
  const unit = units.speed === 'mph' ? 'mph' : 'km/h';
  const last = series[series.length - 1];
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="gauge" tone={TONE.sky} title="측정 구속" c={c} />
      <BigNumber value={String(speed(last.kmh))} unit={unit} c={c} />
      <LineChart values={vals} lo={lo} hi={hi} grid={[lo]} color="#7dd3fc" height={84} start={md(series[0].date)} end={md(last.date)}
        label={`날마다 최고 구속, ${md(series[0].date)} ${speed(series[0].kmh)}${unit}부터 ${md(last.date)} ${speed(last.kmh)}${unit}까지`} c={c} />
    </Card>
  );
}

export function RhythmCard({ rhythm, c }: { rhythm: Rhythm; c: Palette }) {
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="rhythm" tone={TONE.sky} title="던지는 리듬" c={c} />
      <View accessible accessibilityLabel={`최근 12주 던진 날 ${rhythm.weeks.reduce((a, w) => a + w.days.filter((d) => d === 'on').length, 0)}일`} style={styles.rhythm}>
        <View style={styles.rhythmDays}>
          {WEEKDAY.map((d) => <Text key={d} maxFontSizeMultiplier={1.2} style={[styles.rhythmDay, { color: c.muted }]}>{d}</Text>)}
        </View>
        <View style={styles.rhythmGrid}>
          {rhythm.weeks.map((w) => (
            <View key={w.from} style={styles.rhythmCol}>
              {w.days.map((d, i) => (
                <View key={i} style={[styles.rhythmCell, d === 'on' ? { backgroundColor: SKY_BAR, boxShadow: `0 0 8px ${withAlpha(SKY_BAR, 0.35)}` }
                  : d === 'future' ? { boxShadow: `inset 0 0 0 1px ${c.line}` } : { backgroundColor: c.chip }]} />
              ))}
            </View>
          ))}
        </View>
      </View>
      <View style={[styles.line, { marginTop: 8 }]}>
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, styles.lineName, { color: c.ink, fontSize: 16 }]}>던진 날 사이</Text>
        <RowValue value={String(rhythm.between)} unit="일" c={c} />
      </View>
      <View style={[styles.line, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, styles.lineName, { color: c.ink, fontSize: 16 }]}>가장 길게 쉰 날</Text>
        <RowValue value={String(rhythm.longest)} unit="일" c={c} />
      </View>
    </Card>
  );
}

export function DrillRow({ drill, onOpen, c }: { drill: { days: number; lastDate: string; lastName: string | null }; onOpen: () => void; c: Palette }) {
  return (
    <Card c={c} pad={false} style={styles.gapTop}>
      <Press accessibilityRole="button" accessibilityLabel={`메커니즘 드릴 ${drill.days}일, 최근 ${md(drill.lastDate)}${drill.lastName ? ` ${drill.lastName}` : ''}`}
        onPress={onOpen} style={styles.bigRow}>
        <Well name="pitcher" tone={TONE.green} size={44} c={c} />
        <View style={styles.flex}>
          <Text maxFontSizeMultiplier={1.5} style={[TYPE.card, { color: c.ink }]}>메커니즘 드릴</Text>
          <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[TYPE.sub, { color: c.muted, fontSize: 14 }]}>{`최근 ${md(drill.lastDate)}${drill.lastName ? ` · ${drill.lastName}` : ''}`}</Text>
        </View>
        <RowValue value={String(drill.days)} unit="일" c={c} />
        <Icon name="chevron-right" size={15} color={c.muted} />
      </Press>
    </Card>
  );
}

/* ---------- 운동 ---------- */

const UNIT_OF = { reps: '회', hold: '초' } as const;
export function RecordsCard({ records, units, onOpen, c }: { records: readonly PersonalRecord[]; units: Units; onOpen: (r: PersonalRecord) => void; c: Palette }) {
  const show = (r: PersonalRecord, v: number) => (r.kind === 'weight' ? String(round1(toWeight(v, units.weight))) : String(v));
  const unitOf = (r: PersonalRecord) => (r.kind === 'weight' ? units.weight : UNIT_OF[r.kind]);
  return (
    <Card c={c} pad={false} style={styles.gapTop}>
      <View style={styles.headPad}><CardHead icon="training" tone={TONE.white} title="개인 기록" c={c} /></View>
      {records.map((r) => (
        <Press key={r.id} accessibilityRole="button" onPress={() => onOpen(r)}
          accessibilityLabel={`${r.title}, 최고 ${show(r, r.best)}${unitOf(r)}${r.perHand ? ' 한 손' : ''}, ${md(r.date)}${r.isNew ? ', 이전 최고를 넘음' : r.first ? ', 첫 기록' : ''}${r.growth ? `, 기간 중 ${show(r, r.growth)}${unitOf(r)} 늘어남` : ''}`}
          style={[styles.recordRow, { borderTopColor: c.line }]}>
          <View style={styles.flex}>
            <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[TYPE.body, { color: c.ink, fontSize: 16 }]}>{r.title}</Text>
            <View style={styles.subRow}>
              {r.isNew ? <Pill text="최고 경신" color={c.link} bg={withAlpha(SKY_BAR, 0.16)} />
                : r.first ? <Pill text="첫 기록" color={c.muted} bg={c.chip} /> : null}
              <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400', fontSize: 14 }]}>{md(r.date)}{r.perHand ? ' · 한 손' : ''}</Text>
            </View>
          </View>
          <Spark values={r.series} on={r.isNew} c={c} />
          <RowValue value={show(r, r.best)} unit={unitOf(r)} sub={r.growth ? `+${show(r, r.growth)}${unitOf(r)}` : null} c={c} />
          <Icon name="chevron-right" size={15} color={c.muted} />
        </Press>
      ))}
    </Card>
  );
}

function Pill({ text, color, bg }: { text: string; color: string; bg: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.pillText, { color }]}>{text}</Text>
    </View>
  );
}

export function CompositionCard({ comp, c }: { comp: Composition; c: Palette }) {
  const parts = [
    { key: '하체', value: comp.lower, color: '#e8eef7' },
    { key: '상체', value: comp.upper, color: '#8ea2bb' },
    { key: '코어', value: comp.core, color: '#3b4a63' },
  ];
  const pp = comp.push + comp.pull;
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="layers" tone={TONE.white} title="운동 구성" c={c} />
      <View style={styles.donutRow}>
        <Donut parts={parts.map((p) => ({ value: p.value, color: p.color }))} center={
          <View accessible accessibilityLabel={`분류한 세트 ${comp.total}개`} style={{ alignItems: 'center' }}>
            <Text maxFontSizeMultiplier={1.2} style={[TYPE.num, { color: c.ink, fontSize: 28 }]}>{comp.total}</Text>
            <Text maxFontSizeMultiplier={1.2} style={[TYPE.sub, { color: c.muted }]}>세트</Text>
          </View>
        } />
        <View style={styles.flex}>
          {parts.map((p, k) => (
            <View key={p.key} accessible accessibilityLabel={`${p.key} ${p.value}세트`} style={[styles.line, k > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
              <Swatch color={p.color} round />
              <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, styles.lineName, { color: c.ink, fontSize: 16 }]}>{p.key}</Text>
              <RowValue value={String(p.value)} unit="" c={c} />
            </View>
          ))}
        </View>
      </View>
      {pp >= 4 ? (
        <>
          <GroupLabel icon="swap" text="밀기 · 당기기" c={c} />
          <View accessible={false} style={styles.stack}>
            <View style={{ flex: comp.push, backgroundColor: '#e8eef7', borderRadius: 6 }} />
            <View style={{ flex: comp.pull, backgroundColor: '#5b7391', borderRadius: 6 }} />
          </View>
          {[['밀기', comp.push, '#e8eef7'], ['당기기', comp.pull, '#5b7391']].map(([name, v, col], k) => (
            <View key={name as string} accessible accessibilityLabel={`${name} ${v}세트`} style={[styles.line, k > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
              <Swatch color={col as string} round />
              <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, styles.lineName, { color: c.ink, fontSize: 16 }]}>{name}</Text>
              <RowValue value={String(v)} unit="세트" c={c} />
            </View>
          ))}
        </>
      ) : null}
    </Card>
  );
}

export function EffortCard({ trend, c }: { trend: { values: (number | null)[]; average: number }; c: Palette }) {
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="flame" tone={TONE.amber} title="체감 강도" c={c} />
      <BigNumber value={trend.average.toFixed(1)} unit="/ 10" c={c} />
      <LineChart values={trend.values} lo={1} hi={10} color="#fbbf24" height={120} bands={[[1, 4, '가볍게'], [4, 7, '보통'], [7, 10, '힘들게']]}
        label={`주마다 체감 강도, 평균 ${trend.average.toFixed(1)}`} c={c} />
    </Card>
  );
}

export function ProgramsCard({ rows, onOpen, c }: { rows: readonly ProgramRow[]; onOpen: () => void; c: Palette }) {
  return (
    <Card c={c} pad={false} style={styles.gapTop}>
      <View style={styles.headPad}><CardHead icon="book" tone={TONE.white} title="프로그램" c={c} /></View>
      {rows.map((p) => {
        const cover = (PROGRAM_COVERS as Record<string, number>)[p.id];
        const sub = p.status === 'active' ? '진행 중' : p.status === 'done' ? `완료 · ${md(p.startedAt.slice(0, 10))} – ${md((p.endedAt ?? p.startedAt).slice(0, 10))}` : '그만둠';
        return (
          <Press key={p.rowId} accessibilityRole="button" accessibilityLabel={`${p.name}, ${sub}, 기간 중 ${p.sessions}회`} onPress={onOpen}
            style={[styles.recordRow, styles.programRow, { borderTopColor: c.line }]}>
            {cover ? <Image source={cover} contentFit="cover" style={styles.cover} accessible={false} /> : <Well name="book" tone={TONE.white} size={52} c={c} />}
            <View style={styles.flex}>
              <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[TYPE.body, { color: c.ink, fontSize: 16 }]}>{p.name}</Text>
              <View style={styles.subRow}>
                {p.status === 'done' ? <View style={[styles.done, { backgroundColor: withAlpha('#5ba354', 0.2) }]}><Glyph name="check" size={11} tone={TONE.green} /></View> : null}
                <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted, fontSize: 14 }]}>{sub}</Text>
              </View>
              {p.status === 'active' && p.totalDays > 0 ? (
                <View style={[styles.progress, { backgroundColor: c.chip }]}>
                  <View style={{ width: `${Math.min(1, p.doneDays / p.totalDays) * 100}%`, height: 4, borderRadius: 2, backgroundColor: c.ink }} />
                </View>
              ) : null}
            </View>
            <RowValue value={String(p.sessions)} unit="회" c={c} />
            <Icon name="chevron-right" size={15} color={c.muted} />
          </Press>
        );
      })}
    </Card>
  );
}

/* ---------- 암케어 ---------- */

export function PitchDayCard({ pdc, c }: { pdc: PitchDayCare; c: Palette }) {
  const ring = Math.min(pdc.pitched, 30);
  return (
    <Card c={c} style={styles.gapTop}>
      <HomeCardLight c={c} />
      <View style={styles.between}>
        <View style={styles.flex}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[styles.title2, { color: c.ink }]}>투구일 암케어</Text>
          <View style={{ marginTop: 6 }}>
            <Text maxFontSizeMultiplier={1.4} style={{ color: c.ink }}>
              <Text style={[TYPE.num, { fontSize: 36 }]}>{pdc.both}</Text>
              <Text style={[TYPE.unitLg, { color: c.muted, fontSize: 16 }]}>{` / ${pdc.pitched}일`}</Text>
            </Text>
          </View>
          <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted, fontSize: 14, marginTop: 2 }]}>던진 날 · 같은 날 기록</Text>
        </View>
        <SegmentRing total={ring} done={Math.round((pdc.both / pdc.pitched) * ring)} c={c} />
      </View>
      <View accessible accessibilityLabel={`던진 날 ${pdc.pitched}일 중 ${pdc.both}일 같은 날 암케어`} style={styles.dots}>
        {pdc.days.map((d) => (
          <View key={d.date} style={[styles.dot, d.done ? { backgroundColor: CARE_BAR } : { boxShadow: `inset 0 0 0 1.5px ${withAlpha(SKY_BAR, 0.55)}` }]}>
            {d.done ? <Glyph name="check" size={10} tone={['#1b1530', '#1b1530']} /> : null}
          </View>
        ))}
      </View>
    </Card>
  );
}

const CELL_STYLE = (state: CalendarCell['state'], c: Palette) => {
  switch (state) {
    case 'strength': return { backgroundColor: '#8b5cf6' };
    case 'light': return { backgroundColor: withAlpha('#8b5cf6', 0.2), borderBottomWidth: 12, borderBottomColor: '#8b5cf6' };
    case 'recovery': return { boxShadow: 'inset 0 0 0 2px #a78bfa' };
    case 'done': return { backgroundColor: withAlpha('#8b5cf6', 0.32) };
    case 'future': return { opacity: 0 };
    default: return { width: 5, height: 5, borderRadius: 3, backgroundColor: withAlpha(c.muted, 0.5) };
  }
};
const STATE_TEXT: Record<CalendarCell['state'], string> = { strength: '강화', light: '보통', recovery: '회복', done: '암케어', none: '안 함', future: '' };

export function CalendarCard({ weeks, onOpen, c }: { weeks: { from: string; cells: CalendarCell[] }[]; onOpen: (date: string) => void; c: Palette }) {
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="calendar" tone={TONE.care} title="수행 달력" c={c} />
      <View style={styles.calHead}>
        <View style={styles.calLabel} />
        {WEEKDAY.map((d) => <Text key={d} maxFontSizeMultiplier={1.2} style={[TYPE.sub, styles.calDay, { color: c.muted }]}>{d}</Text>)}
      </View>
      {weeks.map((w) => (
        <View key={w.from} style={styles.calRow}>
          <Text maxFontSizeMultiplier={1.1} style={[styles.calLabel, styles.calWeek, { color: c.muted }]}>{md(w.from)}</Text>
          {w.cells.map((cell) => (
            <Press key={cell.date} disabled={cell.state === 'future' || cell.state === 'none'} onPress={() => onOpen(cell.date)} style={styles.calCell}
              accessibilityRole="button" accessibilityLabel={`${+cell.date.slice(5, 7)}월 ${+cell.date.slice(8, 10)}일, ${STATE_TEXT[cell.state]}${cell.pitched ? ', 던진 날' : ''}`}>
              <View style={[styles.calBox, cell.today && cell.state === 'none' ? { borderWidth: 1.5, borderColor: c.ink } : CELL_STYLE(cell.state, c), cell.today && cell.state !== 'none' && { borderWidth: 2, borderColor: c.ink }]} />
              <View style={[styles.calMark, cell.pitched && { backgroundColor: SKY_BAR }]} />
            </Press>
          ))}
        </View>
      ))}
      <View style={styles.legend}>
        {(['strength', 'light', 'recovery', 'done'] as const).map((s) => (
          <View key={s} style={styles.legendItem}>
            <View style={[styles.legendBox, CELL_STYLE(s, c), s === 'light' && { borderBottomWidth: 7 }]} />
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: c.muted }]}>{s === 'done' ? '단계 모름' : STATE_TEXT[s]}</Text>
          </View>
        ))}
        <View style={styles.legendItem}>
          <View style={[styles.calMark, { backgroundColor: SKY_BAR, width: 14 }]} />
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, { color: c.muted }]}>던진 날</Text>
        </View>
      </View>
    </Card>
  );
}

export function AreasCard({ days, c }: { days: Record<string, number>; c: Palette }) {
  const max = Math.max(1, ...Object.values(days));
  return (
    <Card c={c} style={styles.gapTop}>
      <CardHead icon="arm" tone={TONE.care} title="부위별" c={c} />
      {AREA_GROUPS.map((g) => (
        <View key={g.label}>
          {g.areas.length > 1 ? <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.areaGroup, { color: c.muted }]}>{g.label}</Text> : <View style={{ height: 8 }} />}
          {g.areas.map((a) => (
            <View key={a.key} accessible accessibilityLabel={`${g.areas.length > 1 ? `${g.label} ${a.label}` : a.label} ${days[a.key]}일`} style={styles.areaRow}>
              <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, styles.areaName, { color: c.ink, fontSize: 16 }]}>{a.label}</Text>
              <Meter ratio={days[a.key] / max} color={CARE_BAR} c={c} height={10} />
              <View style={styles.cueValue}><RowValue value={String(days[a.key])} unit="일" c={c} size={18} /></View>
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}

export function RankCard({ rank, c }: { rank: [string, number][]; c: Palette }) {
  const max = rank[0]?.[1] ?? 1;
  return (
    <Card c={c} pad={false} style={styles.gapTop}>
      <View style={styles.headPad}><CardHead icon="list" tone={TONE.care} title="많이 한 운동" c={c} /></View>
      {rank.map(([name, n]) => (
        <View key={name} accessible accessibilityLabel={`${name} ${n}일`} style={[styles.recordRow, { borderTopColor: c.line }]}>
          <View style={styles.flex}>
            <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[TYPE.body, { color: c.ink, fontSize: 16 }]}>{name}</Text>
            <View style={{ width: '70%', marginTop: 8 }}><Meter ratio={n / max} color={CARE_BAR} c={c} height={4} /></View>
          </View>
          <RowValue value={String(n)} unit="일" c={c} />
        </View>
      ))}
    </Card>
  );
}

/** 이 묶음 기록이 기간 안에 없을 때 */
export function EmptySegment({ icon, tone, title, action, onAction, c }: { icon: 'baseball' | 'training' | 'arm'; tone: readonly [string, string]; title: string; action: string; onAction: () => void; c: Palette }) {
  return (
    <Card c={c} style={styles.empty}>
      <Well name={icon} tone={tone} size={56} c={c} />
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.card, { color: c.ink, marginTop: 12 }]}>{title}</Text>
      <Press accessibilityRole="button" onPress={onAction} style={[styles.emptyBtn, { backgroundColor: withAlpha(c.ink, 0.07), boxShadow: `inset 0 0 0 0.5px ${withAlpha(c.ink, 0.16)}` }]}>
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.buttonCompact, { color: c.link }]}>{action}</Text>
      </Press>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gapTop: { marginTop: 16 },
  headPad: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 2 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title2: { fontSize: 18, fontWeight: '700', letterSpacing: -0.4 },
  notesWrap: { marginHorizontal: -16 },
  notes: { paddingHorizontal: 16, gap: 12, paddingBottom: 4 },
  note: { width: 250, borderRadius: 20, padding: 16, paddingHorizontal: 18, overflow: 'hidden' },
  noteTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  noteType: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  cue: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 5, paddingLeft: 8, paddingRight: 10, borderRadius: 12 },
  groupLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18, marginBottom: 4 },
  cueRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
  cueName: { width: 100 },
  cueValue: { width: 58, alignItems: 'flex-end' },
  stack: { flexDirection: 'row', gap: 3, height: 12, marginTop: 14, marginBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 6 },
  lineName: { flex: 1 },
  toggle: { flexDirection: 'row', borderRadius: 999, padding: 3 },
  toggleBtn: { minHeight: 34, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center' },
  rhythm: { flexDirection: 'row', gap: 10 },
  rhythmDays: { justifyContent: 'space-between' },
  rhythmDay: { fontSize: 11, height: 18, lineHeight: 18 },
  rhythmGrid: { flex: 1, flexDirection: 'row', gap: 5 },
  rhythmCol: { flex: 1, gap: 5 },
  rhythmCell: { aspectRatio: 1, borderRadius: 4 },
  bigRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingHorizontal: 20 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 20, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  programRow: { minHeight: 76 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  pill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  pillText: { fontSize: 12, fontWeight: '600' },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  cover: { width: 52, height: 52, borderRadius: 14 },
  done: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  progress: { height: 4, borderRadius: 2, width: 120, marginTop: 8, overflow: 'hidden' },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 16 },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  calHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  calLabel: { width: 34 },
  calDay: { flex: 1, textAlign: 'center', fontSize: 12 },
  calRow: { flexDirection: 'row', alignItems: 'center' },
  calWeek: { fontSize: 11, fontVariant: ['tabular-nums'] },
  calCell: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 34, paddingVertical: 2 },
  calBox: { width: 24, height: 24, borderRadius: 7, overflow: 'hidden' },
  calMark: { width: 12, height: 3, borderRadius: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, rowGap: 8, marginTop: 14, alignItems: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendBox: { width: 14, height: 14, borderRadius: 4, overflow: 'hidden' },
  areaGroup: { fontWeight: '600', marginTop: 12, marginBottom: 2 },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
  areaName: { width: 64 },
  empty: { alignItems: 'center', paddingVertical: 36 },
  emptyBtn: { minHeight: 48, paddingHorizontal: 22, borderRadius: 999, justifyContent: 'center', marginTop: 16 },
});
