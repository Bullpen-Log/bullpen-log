import type { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import type { RecordItem } from '@/lib/records/day-records';
import type { SpeedUnit } from '@/lib/units';
import { RADIUS, SPACE, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { SEGMENT_COLOR, TONE, Well, type GlyphName, type Tone } from './dash/parts';
import { Segments } from './dash/segment';
import { dayHead, extraOf, FEED_FILTERS, rowLabel, rowView, type DayMarks, type Extra, type FeedDay, type FeedFilter, type FeedRecord, type RowIcon } from './feed-model';
import { monthWeeks } from './model';
import { WorkoutPreview } from './workout-preview';

/**
 * 기록 탭 목록의 그리기 부품(2026-12-18 김민 확정 시안 6 · 7) — 하루 카드 · 줄 · 펼침 · 달 줄 · 달력.
 * 글자 규칙(앱 TYPE 그대로): 둥근 숫자는 줄 오른쪽 핵심 숫자 하나(24)에만, 한 줄에는 한 크기만(날짜 줄 15), 이름 17 · 보조 15 · 표 머리 13.
 * 펼친 내용은 이름이 시작하는 자리(그림 칸 뒤)에 맞춰 내려간다.
 */
export type RecordAction = { label: string; onPress: () => void };

const grow = LinearTransition.duration(240).easing(Easing.out(Easing.cubic));
const detailIn = FadeInDown.duration(220).delay(40).easing(Easing.out(Easing.cubic)).withInitialValues({ opacity: 0, transform: [{ translateY: -6 }] });
const detailOut = FadeOut.duration(130).easing(Easing.in(Easing.quad));

const REST_TONE: Tone = ['#b6c2d2', '#7f8da3'];
const ICON: Record<RowIcon, { name: GlyphName; tone: Tone }> = {
  pitch: { name: 'baseball', tone: TONE.sky },
  workout: { name: 'training', tone: TONE.white },
  armcare: { name: 'arm', tone: TONE.care },
  drill: { name: 'pitcher', tone: TONE.green },
  rest: { name: 'moon', tone: REST_TONE },
};
const WELL = 40;
const ROW_GAP = 14;

/** 전체 · 투구 · 운동 · 암케어 — 통계 머리와 같은 알약 고르개 */
export function FeedFilterBar({ value, onChange, c }: { value: FeedFilter; onChange: (next: FeedFilter) => void; c: Palette }) {
  return <Segments items={FEED_FILTERS} value={value} onChange={onChange} dotOf={(v) => (v === 'all' ? null : SEGMENT_COLOR[v])} c={c} />;
}

/** 달 줄 — '12월 ⌄'(누르면 달력) · 오른쪽 단추들 */
export function MonthBar({ label, expanded, onToggle, right, c }: { label: string; expanded: boolean; onToggle: () => void; right: ReactNode; c: Palette }) {
  return (
    <View style={styles.monthBar}>
      <Press accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${label}, ${expanded ? '달력 접기' : '달력 펼치기'}`}
        onPress={onToggle} style={styles.monthBtn}>
        <Text maxFontSizeMultiplier={1.5} style={[TYPE.section, { color: c.ink }]}>{label}</Text>
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={c.muted} />
      </Press>
      <View style={styles.monthTools}>{right}</View>
    </View>
  );
}

export function RoundButton({ icon, label, onPress, solid = false, disabled = false, expanded, c }: {
  icon: IconName; label: string; onPress: () => void; solid?: boolean; disabled?: boolean; expanded?: boolean; c: Palette;
}) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={expanded == null ? { disabled } : { disabled, expanded }}
      disabled={disabled} hitSlop={4} onPress={onPress}
      style={[styles.round, solid ? { backgroundColor: c.action } : { backgroundColor: withAlpha(c.ink, 0.07), boxShadow: `inset 0 0 0 0.5px ${withAlpha(c.ink, 0.16)}` }, disabled && styles.off]}>
      <Icon name={icon} size={solid ? 20 : 18} color={solid ? c.onAction : c.ink} />
    </Press>
  );
}

export function TextButton({ label, onPress, c }: { label: string; onPress: () => void; c: Palette }) {
  return (
    <Press accessibilityRole="button" onPress={onPress} style={styles.textButton}>
      <Text maxFontSizeMultiplier={1.45} style={[TYPE.buttonCompact, { color: c.link }]}>{label}</Text>
    </Press>
  );
}

/** 찾기 칸 — 달 줄 자리에 선다 */
export function SearchBar({ query, onChange, onClose, c }: { query: string; onChange: (value: string) => void; onClose: () => void; c: Palette }) {
  return (
    <View style={[styles.search, { backgroundColor: c.chip }]}>
      <Icon name="search" size={18} color={c.muted} />
      <TextInput autoFocus value={query} onChangeText={onChange} placeholder="기록 검색" placeholderTextColor={c.muted}
        accessibilityLabel="기록 검색" maxFontSizeMultiplier={1.4} returnKeyType="search" clearButtonMode="while-editing"
        selectionColor={c.link} style={[styles.searchInput, { color: c.ink }]} />
      <Press accessibilityRole="button" accessibilityLabel="찾기 닫기" hitSlop={6} onPress={onClose} style={styles.searchClose}>
        <Icon name="x" size={18} color={c.ink} />
      </Press>
    </View>
  );
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const MARKS = [['pitch', '투구'], ['workout', '운동'], ['armcare', '암케어']] as const;

/** 달력 — 날짜 밑 점이 그날 한 묶음(투구 하늘 · 운동 흰색 · 암케어 보라). 오늘은 테두리, 고른 날은 밝은 원 */
export function MonthCalendar({ month, today, picked, marks, onPick, c }: {
  month: string; today: string; picked: string | null; marks: ReadonlyMap<string, DayMarks>; onPick: (date: string) => void; c: Palette;
}) {
  return (
    <View style={[styles.card, styles.calendar, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={styles.week}>
        {WEEKDAYS.map((w) => <Text key={w} maxFontSizeMultiplier={1.3} style={[TYPE.sub, styles.weekday, { color: c.muted }]}>{w}</Text>)}
      </View>
      {monthWeeks(month).map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((date, j) => {
            if (!date) return <View key={j} style={styles.cell} />;
            const m = marks.get(date);
            const future = date > today;
            const on = date === picked;
            const kinds = MARKS.filter(([k]) => m?.[k]);
            return (
              <Press key={date} select selected={on} disabled={future} accessibilityRole="button" accessibilityState={{ selected: on, disabled: future }}
                accessibilityLabel={[`${Number(date.slice(8, 10))}일`, date === today ? '오늘' : null, ...kinds.map(([, label]) => label)].filter(Boolean).join(', ')}
                onPress={() => onPick(date)} style={styles.cell}>
                <View style={[styles.dayNum, on && { backgroundColor: c.raised }, date === today && { boxShadow: `inset 0 0 0 1.5px ${c.link}` }]}>
                  <Text maxFontSizeMultiplier={1.3} style={[TYPE.card, styles.tabular, { color: future ? withAlpha(c.muted, 0.6) : c.ink }]}>{Number(date.slice(8, 10))}</Text>
                </View>
                <View style={styles.dots}>
                  {kinds.map(([k]) => <View key={k} style={[styles.dot, { backgroundColor: SEGMENT_COLOR[k] }]} />)}
                </View>
              </Press>
            );
          })}
        </View>
      ))}
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.legend, { borderTopColor: c.line }]}>
        {MARKS.map(([k, label]) => (
          <View key={k} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: SEGMENT_COLOR[k] }]} />
            <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, { color: c.muted }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** 달이 바뀌는 자리의 가름 — '11월' */
export function MonthDivider({ label, c }: { label: string; c: Palette }) {
  return <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[TYPE.section, styles.divider, { color: c.ink }]}>{label}</Text>;
}

/** 하루 = 카드 한 장. 머리에 날짜(한 번만) · 컨디션, 그 밑에 그날 기록 줄 */
export function DayCard({ day, today, speedOf, expandedId, flashId, stack, actionsFor, workoutVisible, revision, addActions, onToggle, onLayout, c }: {
  day: FeedDay;
  today: string;
  speedOf: (r: FeedRecord) => SpeedUnit | null;
  expandedId: string | null;
  flashId: string | null;
  /** 좁은 화면 · 큰 글씨 — 이름과 보조 글을 두 줄까지 */
  stack: boolean;
  actionsFor: (r: RecordItem) => RecordAction[];
  workoutVisible: (r: RecordItem) => boolean;
  revision: number;
  /** 달력에서 고른 날에만 — 그날 기록 남기기 */
  addActions: RecordAction[];
  onToggle: (id: string) => void;
  onLayout?: (y: number) => void;
  c: Palette;
}) {
  const reduce = useReducedMotion();
  const head = dayHead(day.date);
  const isToday = day.date === today;
  const ck = day.checkin;
  const ckExtra = ck ? extraOf(ck) : null;
  const ckOpens = !!ckExtra && (ckExtra.facts.length > 0 || !!ckExtra.note);
  const ckOpen = !!ck && ckOpens && expandedId === ck.id;
  const headLabel = [`${head.day} ${head.weekday}`, isToday ? '오늘' : null, ck ? `컨디션 ${ck.condition}` : null].filter(Boolean).join(', ');
  const headBody = (
    <>
      <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, TYPE.numInline, { color: c.ink }]}>{head.day}</Text>
      <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, { color: c.muted }]}>{head.weekday}</Text>
      {isToday ? <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, styles.today, { color: c.link }]}>오늘</Text> : null}
      <View style={styles.grow} />
      {ck ? (
        <>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, { color: c.muted }]}>컨디션</Text>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, TYPE.numInline, { color: c.ink }]}>{ck.condition}</Text>
        </>
      ) : null}
    </>
  );
  return (
    <Animated.View layout={reduce ? undefined : grow} onLayout={onLayout ? (e) => onLayout(e.nativeEvent.layout.y) : undefined}
      style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      {isToday ? <HomeCardLight c={c} radius={RADIUS.card} /> : null}
      {ck && ckOpens ? (
        <Press accessibilityRole="button" accessibilityLabel={headLabel} accessibilityState={{ expanded: ckOpen }}
          accessibilityHint={ckOpen ? '체크인 접기' : '체크인 펼치기'} onPress={() => onToggle(ck.id)} style={styles.head}>
          {headBody}
        </Press>
      ) : (
        <View accessible accessibilityRole="header" accessibilityLabel={headLabel} style={styles.head}>{headBody}</View>
      )}
      {ckOpen && ckExtra ? (
        <Animated.View entering={reduce ? undefined : detailIn} exiting={reduce ? undefined : detailOut}>
          <Details extra={ckExtra} actions={[]} indent={false} c={c} />
        </Animated.View>
      ) : null}
      {day.rows.map((r) => (
        <FeedRow key={r.id} record={r} speed={speedOf(r)} expanded={expandedId === r.id} highlighted={flashId === r.id} stack={stack}
          actions={expandedId === r.id ? actionsFor(r) : []} showWorkout={workoutVisible(r)} revision={revision} onToggle={() => onToggle(r.id)} c={c} />
      ))}
      {day.rows.length === 0 && !ck ? (
        <View style={[styles.line, styles.padded, { borderTopColor: c.line }]}>
          <Text style={[TYPE.body, { color: c.muted }]}>기록 없음</Text>
        </View>
      ) : null}
      {addActions.map((a) => <ActionLine key={a.label} action={a} padded c={c} />)}
    </Animated.View>
  );
}

function FeedRow({ record, speed, expanded, highlighted, stack, actions, showWorkout, revision, onToggle, c }: {
  record: FeedRecord; speed: SpeedUnit | null; expanded: boolean; highlighted: boolean; stack: boolean;
  actions: RecordAction[]; showWorkout: boolean; revision: number; onToggle: () => void; c: Palette;
}) {
  const reduce = useReducedMotion();
  const v = rowView(record, speed);
  const icon = ICON[v.icon];
  const lines = stack ? 2 : 1;
  return (
    <Animated.View layout={reduce ? undefined : grow}
      style={[styles.rule, { borderTopColor: c.line }, highlighted && { backgroundColor: withAlpha(c.link, 0.12) }]}>
      <Press accessibilityRole="button" accessibilityLabel={rowLabel(v)} accessibilityState={{ expanded }}
        accessibilityHint={expanded ? '상세 기록 접기' : '상세 기록 펼치기'} onPress={onToggle} style={styles.row}>
        <Well name={icon.name} tone={icon.tone} size={WELL} c={c} />
        <View style={styles.main}>
          <Text maxFontSizeMultiplier={1.4} numberOfLines={lines} lineBreakStrategyIOS="hangul-word"
            style={[TYPE.card, styles.title, { color: v.icon === 'rest' ? c.muted : c.ink }]}>{v.title}</Text>
          {v.sub ? <Text maxFontSizeMultiplier={1.4} numberOfLines={lines} style={[TYPE.body, styles.sub, { color: c.muted }]}>{v.sub}</Text> : null}
        </View>
        {v.value ? (
          <View style={styles.value}>
            <Text maxFontSizeMultiplier={1.3} style={[TYPE.num, styles.num, { color: c.ink }]}>{v.value.n}</Text>
            <Text maxFontSizeMultiplier={1.3} style={[TYPE.unit, { color: c.muted }]}>{v.value.unit}</Text>
          </View>
        ) : null}
      </Press>
      {expanded ? (
        <Animated.View entering={reduce ? undefined : detailIn} exiting={reduce ? undefined : detailOut}>
          <Details extra={extraOf(record)} actions={actions} indent c={c}
            workout={showWorkout && record.kind !== 'pitch' ? <WorkoutPreview key={record.id} date={record.date} kind={record.kind} revision={revision} c={c} /> : null} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** 펼침 — 사실(이름 · 값) → 메모 → 운동 표 → 할 일. 묶음 사이만 선으로 가른다 */
function Details({ extra, actions, workout = null, indent, c }: { extra: Extra; actions: RecordAction[]; workout?: ReactNode; indent: boolean; c: Palette }) {
  const empty = !extra.facts.length && !extra.note && !actions.length && !workout;
  return (
    <View style={[styles.details, indent ? styles.indent : styles.flush]}>
      {extra.facts.map((f) => (
        <View key={f.label} accessible accessibilityLabel={`${f.label} ${f.value}`} style={[styles.line, { borderTopColor: c.line }]}>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, styles.grow, { color: c.muted }]}>{f.label}</Text>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, TYPE.numInline, { color: c.ink }]}>{f.value}</Text>
        </View>
      ))}
      {extra.note ? (
        <View style={[styles.memo, { borderTopColor: c.line }]}>
          <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, { color: c.muted }]}>메모</Text>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>{extra.note}</Text>
        </View>
      ) : null}
      {workout}
      {empty ? (
        <View style={[styles.line, { borderTopColor: c.line }]}>
          <Text style={[TYPE.body, { color: c.muted }]}>추가 기록 없음</Text>
        </View>
      ) : null}
      {actions.map((a) => <ActionLine key={a.label} action={a} c={c} />)}
    </View>
  );
}

function ActionLine({ action, padded = false, c }: { action: RecordAction; padded?: boolean; c: Palette }) {
  return (
    <Press accessibilityRole="button" onPress={action.onPress} style={[styles.line, padded && styles.padded, { borderTopColor: c.line }]}>
      <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, styles.grow, styles.action, { color: c.link }]}>{action.label}</Text>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}

const hair = StyleSheet.hairlineWidth;
const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  off: { opacity: 0.4 },
  card: { position: 'relative', borderRadius: RADIUS.card, overflow: 'hidden' },
  head: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: SPACE.pad },
  today: { fontWeight: '600', marginLeft: 2 },
  rule: { borderTopWidth: hair },
  row: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: ROW_GAP, paddingHorizontal: SPACE.pad, paddingVertical: 12 },
  main: { flex: 1, minWidth: 0 },
  title: { lineHeight: 23 },
  sub: { lineHeight: 21, marginTop: 1, fontVariant: ['tabular-nums'] },
  value: { flexDirection: 'row', alignItems: 'baseline', gap: 2, flexShrink: 0 },
  num: { fontSize: 24, lineHeight: 28 },
  details: { paddingRight: SPACE.pad, paddingBottom: 4 },
  indent: { paddingLeft: SPACE.pad + WELL + ROW_GAP },
  flush: { paddingLeft: SPACE.pad },
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: hair },
  padded: { paddingHorizontal: SPACE.pad },
  action: { fontWeight: '600' },
  memo: { borderTopWidth: hair, paddingTop: 11, paddingBottom: 13, gap: 2 },
  divider: { marginTop: 8, paddingHorizontal: 2 },
  monthBar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: SPACE.side + 2, paddingRight: SPACE.side },
  monthBtn: { minHeight: 44, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  monthTools: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  textButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  search: { height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 14, paddingRight: 4, marginHorizontal: SPACE.side },
  searchInput: { flex: 1, minWidth: 0, height: '100%', fontSize: 16, paddingVertical: 0 },
  searchClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  calendar: { paddingHorizontal: 10, paddingTop: 14, paddingBottom: 14 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, minHeight: 26, textAlign: 'center' },
  cell: { flex: 1, minHeight: 50, alignItems: 'center', paddingTop: 4, gap: 4 },
  dayNum: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dots: { height: 6, flexDirection: 'row', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 18, marginTop: 8, marginHorizontal: 6, paddingTop: 12, borderTopWidth: hair },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
