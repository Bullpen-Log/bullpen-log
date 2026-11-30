import { StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import type { SpeedUnit } from '@/lib/units';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { TYPE, withAlpha, type Palette } from '~/lib/ui';
import { detailOf, korDay, rowOf, timeText } from './model';
import { WorkoutPreview } from './workout-preview';

type RecordAction = { label: string; onPress: () => void };

const KIND_ICON = {
  pitch: 'baseball',
  training: 'dumbbell',
  armcare: 'leaf',
  drill: 'target',
  checkin: 'heart-pulse',
} as const;

function recordColor(kind: RecordItem['kind'], c: Palette) {
  if (kind === 'pitch') return c.link;
  if (kind === 'checkin') return c.ink;
  return c.ok;
}

export function TimelineRow({
  record,
  first,
  highlighted,
  expanded,
  stackValue,
  showDate = false,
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
  showDate?: boolean;
  showWorkout?: boolean;
  revision?: number;
  actions: RecordAction[];
  speed: SpeedUnit | null;
  onToggle: () => void;
  onLayout?: (y: number) => void;
  c: Palette;
}) {
  const row = rowOf(record);
  const time = showDate ? korDay(record.date) : timeText(record.at);
  const names = 'exerciseNames' in record ? record.exerciseNames ?? [] : [];
  const sub = [record.kind === 'training' ? record.programLabel : null,
    names.length ? names.slice(0, 3).join(' · ') + (names.length > 3 ? ` 외 ${names.length - 3}` : '') : null,
  ].filter(Boolean).join(' · ');
  const label = [row.label, row.title, sub, row.metric, time].filter(Boolean).join(', ');
  const accent = recordColor(record.kind, c);
  // A single, independent value never divides up the title or its unit.
  const value = row.metric?.replace(/ /g, '\u00a0');
  return (
    <View
      onLayout={onLayout ? (event) => onLayout(event.nativeEvent.layout.y) : undefined}
      style={[!first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }, highlighted && { backgroundColor: withAlpha(c.link, 0.12) }]}
    >
      <Press
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded }}
        accessibilityHint={expanded ? '상세 기록 접기' : '상세 기록 펼치기'}
        onPress={onToggle}
        style={styles.row}
      >
        <View style={[styles.badge, { backgroundColor: withAlpha(accent, 0.13) }]}>
          <Icon name={record.kind === 'pitch' && record.rested ? 'moon' : KIND_ICON[record.kind]} size={20} color={accent} />
        </View>
        <View style={[styles.main, stackValue && styles.stacked]}>
          <View style={styles.identity}>
            <View style={styles.meta}>
              <Text style={[styles.category, { color: accent }]}>{row.label}</Text>
              {time ? <Text style={[styles.time, { color: c.muted }]}>{time}</Text> : null}
            </View>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, styles.title, { color: c.ink }]}>{row.title}</Text>
            {sub ? <Text lineBreakStrategyIOS="hangul-word" numberOfLines={2} style={[TYPE.sub, { color: c.muted }]}>{sub}</Text> : null}
          </View>
          {value ? (
            <Text style={[record.kind === 'training' && record.active ? styles.status : styles.value, { color: c.ink }]}>
              {value}
            </Text>
          ) : null}
        </View>
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={c.muted} />
      </Press>
      {expanded ? <InlineRecordDetail record={record} actions={actions} speed={speed} showWorkout={showWorkout} revision={revision} c={c} /> : null}
    </View>
  );
}

function InlineRecordDetail({ record, actions, speed, showWorkout, revision, c }: { record: RecordItem; actions: RecordAction[]; speed: SpeedUnit | null; showWorkout: boolean; revision: number; c: Palette }) {
  const { facts, note, empty } = detailOf(record, speed);
  return (
    <View style={[styles.detail, { backgroundColor: c.page, borderColor: c.line }]}>
      {facts.map(({ label, value }) => (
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
            <Press key={label} accessibilityRole="button" onPress={onPress} style={[styles.action, { borderColor: c.lineStrong }]}>
              <Text style={[styles.actionText, { color: c.link }]}>{label}</Text>
              <Icon name="chevron-right" size={15} color={c.link} />
            </Press>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 13 },
  badge: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 3 },
  identity: { flexShrink: 1, flexGrow: 1, minWidth: 0, gap: 3 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8, rowGap: 0 },
  category: { fontSize: 13, fontWeight: '700' },
  time: { fontSize: 13, fontVariant: ['tabular-nums'] },
  title: { fontSize: 17, lineHeight: 23 },
  status: { fontSize: 14, fontWeight: '600' },
  value: { fontSize: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  detail: { gap: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 12, marginHorizontal: 14, marginBottom: 13 },
  fact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 16, rowGap: 2 },
  detailLabel: { fontSize: 14, fontWeight: '600' },
  detailValue: { fontSize: 15, fontWeight: '700' },
  note: { gap: 3 },
  noteText: { fontSize: 16, lineHeight: 24 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12 },
  actionText: { flexShrink: 1, fontSize: 14, fontWeight: '700' },
});
