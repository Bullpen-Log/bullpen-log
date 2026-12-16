import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import type { RecordItem } from '@/lib/records/day-records';
import type { SpeedUnit } from '@/lib/units';
import { Icon } from '~/shell/icon';
import { GlassPress } from '~/shell/glass-press';
import { ClearGlassFace } from '~/shell/clear-glass';
import { Press } from '~/shell/press';
import { SURFACE, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { detailOf, rowOf, timeText } from './model';
import { WorkoutPreview } from './workout-preview';

type RecordAction = { label: string; onPress: () => void };

/*
 * One record is one glass panel: the face sits on the panel, not on the header, so the expanded detail continues the same surface
 * instead of a second inset box over it. The panel (and the rows below it) grow with a layout transition while the detail fades in;
 * Reduce Motion skips all of it.
 */
const PANEL_RADIUS = 14;
const grow = LinearTransition.duration(240).easing(Easing.out(Easing.cubic));
const detailIn = FadeInDown.duration(220).delay(40).easing(Easing.out(Easing.cubic)).withInitialValues({ opacity: 0, transform: [{ translateY: -6 }] });
const detailOut = FadeOut.duration(130).easing(Easing.in(Easing.quad));

export function TimelineRow({
  record,
  first,
  highlighted,
  expanded,
  stackValue,
  flat = false,
  showWorkout = false,
  revision = 0,
  actions,
  speed,
  onToggle,
  onLayout,
  c,
}: {
  record: RecordItem;
  first: boolean;
  highlighted: boolean;
  expanded: boolean;
  stackValue: boolean;
  /** 통계 목록 — 카드 없이 화면 바탕 위(가로 여백 없음) */
  flat?: boolean;
  showWorkout?: boolean;
  revision?: number;
  actions: RecordAction[];
  speed: SpeedUnit | null;
  onToggle: () => void;
  onLayout?: (y: number) => void;
  c: Palette;
}) {
  const row = rowOf(record);
  const time = timeText(record.at);
  const names = 'exerciseNames' in record ? record.exerciseNames ?? [] : [];
  /* 펼치면 운동 목록이 바로 밑에 나오므로 이름 나열은 접는다(같은 이름이 두 번 보이지 않게) */
  const listed = expanded && showWorkout;
  const sub = [record.kind === 'training' ? record.programLabel : null,
    !listed && names.length ? names.slice(0, 3).join(' · ') + (names.length > 3 ? ` 외 ${names.length - 3}` : '') : null,
  ].filter(Boolean).join(' · ');
  const label = [row.label, row.title, sub, row.metric, time].filter(Boolean).join(', ');
  // A single, independent value never divides up the title or its unit.
  const value = row.metric?.replace(/ /g, '\u00a0');
  const reduce = useReducedMotion();
  const turn = useSharedValue(expanded ? 1 : 0);
  useEffect(() => {
    turn.set(reduce ? (expanded ? 1 : 0) : withTiming(expanded ? 1 : 0, { duration: 240, easing: Easing.out(Easing.cubic) }));
  }, [expanded, reduce, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  return (
    <Animated.View
      layout={reduce ? undefined : grow}
      onLayout={onLayout ? (event) => onLayout(event.nativeEvent.layout.y) : undefined}
      style={[!first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }, highlighted && { backgroundColor: withAlpha(c.link, 0.12) }]}
    >
      <Animated.View layout={reduce ? undefined : grow} style={styles.panel}>
      <ClearGlassFace c={c} radius={PANEL_RADIUS} />
      <Press
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded }}
        accessibilityHint={expanded ? '상세 기록 접기' : '상세 기록 펼치기'}
        onPress={onToggle}
        style={[styles.row, flat && styles.flatRow]}
      >
        <View style={styles.main}>
          {/* 제목과 값이 먼저, 운동 이름은 그 밑 한 줄, 종류 · 시각은 작게 */}
          <View style={[styles.head, stackValue && styles.stacked]}>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, styles.title, { color: c.ink }]}>{row.title}</Text>
            {value ? (
              <Text style={[record.kind === 'training' && record.active ? styles.status : styles.value, { color: c.ink }]}>
                {value}
              </Text>
            ) : null}
          </View>
          {sub ? <Text lineBreakStrategyIOS="hangul-word" numberOfLines={2} style={[TYPE.sub, { color: c.ink }]}>{sub}</Text> : null}
          <Text style={[styles.meta, { color: c.muted }]}>{[row.label, time].filter(Boolean).join(' · ')}</Text>
        </View>
        <Animated.View style={chevron}>
          <Icon name="chevron-down" size={17} color={c.muted} />
        </Animated.View>
      </Press>
      {expanded ? (
        <Animated.View entering={reduce ? undefined : detailIn} exiting={reduce ? undefined : detailOut}>
          <InlineRecordDetail record={record} actions={actions} speed={speed} showWorkout={showWorkout} revision={revision} flat={flat} c={c} />
        </Animated.View>
      ) : null}
      </Animated.View>
    </Animated.View>
  );
}

function InlineRecordDetail({ record, actions, speed, showWorkout, revision, flat, c }: { record: RecordItem; actions: RecordAction[]; speed: SpeedUnit | null; showWorkout: boolean; revision: number; flat: boolean; c: Palette }) {
  const { facts, note, empty } = detailOf(record, speed);
  /*
   * 운동 목록을 펼치는 트레이닝 기록은 사실을 한 줄로 — '18세트 · 강도 7/10'. 완료 종목 수는 밑 목록과 같은 정보라 뺀다.
   */
  const summary = showWorkout && record.kind === 'training'
    ? [record.setCount ? `${record.setCount}세트` : null, record.intensity != null ? `강도 ${record.intensity}/10` : null, record.status === 'partial' ? '자동 종료' : null]
      .filter(Boolean).join(' · ')
    : null;
  return (
    <View style={[styles.detail, flat && styles.flatDetail]}>
      {/* the header and the detail share one surface — a hairline, not a second box */}
      <View style={[styles.divider, { backgroundColor: c.line }]} />
      {summary ? <Text style={[styles.summary, { color: c.ink }]}>{summary}</Text> : null}
      {(summary != null ? [] : facts).map(({ label, value }) => (
        <View style={styles.fact} key={label}>
          <Text style={[styles.detailLabel, { color: c.muted }]}>{label}</Text>
          <Text style={[styles.detailValue, { color: c.ink }]}>{value}</Text>
        </View>
      ))}
      {note ? (
        <View style={styles.note}>
          <Text style={[styles.detailLabel, { color: c.muted }]}>메모</Text>
          <Text lineBreakStrategyIOS="hangul-word" style={[styles.noteText, { color: c.ink }]}>{note}</Text>
        </View>
      ) : null}
      {showWorkout && (record.kind === 'training' || record.kind === 'armcare' || record.kind === 'drill') ? (
        <WorkoutPreview key={record.id} date={record.date} kind={record.kind} revision={revision} c={c} />
      ) : null}
      {empty && !actions.length && !showWorkout ? <Text style={[styles.detailLabel, { color: c.muted }]}>{empty}</Text> : null}
      {actions.length ? (
        <View style={styles.actions}>
          {actions.map(({ label, onPress }) => (
            <GlassPress compact c={c} key={label} accessibilityRole="button" onPress={onPress} style={styles.action}>
              <Text style={[styles.actionText, { color: c.link }]}>{label}</Text>
              <Icon name="chevron-right" size={15} color={c.link} />
            </GlassPress>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  flatRow: { paddingHorizontal: 2 },
  main: { flex: 1, minWidth: 0, gap: 3 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 2 },
  meta: { fontSize: 13, fontVariant: ['tabular-nums'] },
  title: { ...TYPE.card, lineHeight: 23, flexShrink: 1 },
  status: { fontSize: 14, fontWeight: '600' },
  value: { fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'], flexShrink: 0 },
  panel: { borderRadius: PANEL_RADIUS, overflow: 'hidden' },
  flatDetail: { paddingHorizontal: 2 },
  detail: { gap: SURFACE.inset.gap, paddingHorizontal: 14, paddingBottom: 14 },
  divider: { height: StyleSheet.hairlineWidth, marginBottom: 4 },
  fact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 16, rowGap: 2 },
  detailLabel: { fontSize: 14, fontWeight: '600' },
  summary: { fontSize: 15, fontVariant: ['tabular-nums'] },
  detailValue: { fontSize: 15, fontWeight: '700' },
  note: { gap: 3 },
  noteText: { fontSize: 16, lineHeight: 24 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12 },
  actionText: { ...TYPE.buttonCompact, flexShrink: 1 },
});
