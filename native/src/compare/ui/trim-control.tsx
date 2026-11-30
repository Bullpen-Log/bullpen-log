import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { clock, MIN_TRIM_SEC, trimEdgeTime, trimmedRange, type Range } from '~/compare/timing';
import { useComparePalette } from '~/compare/ui/compare-palette';
import { RADIUS, TYPE } from '~/lib/design-tokens';

type Edge = 'start' | 'end';
type Props = {
  side: 'a' | 'b';
  duration: number | null;
  range: Range | null;
  playhead: number;
  anchor?: number | null;
  onPreview: (time: number) => void;
  onCommit: (edge: Edge, time: number) => void;
  onReset: () => void;
};
const PAD = 14;
const HANDLE = 14;

function trimGestureSession() {
  let current: { edge: Edge; origin: number; width: number; playhead: number; range: Range } | null = null;
  let lastPreview = 0;
  return {
    get: () => current,
    start: (value: NonNullable<typeof current>) => { current = value; lastPreview = 0; },
    clear: () => { current = null; },
    previewDue: () => {
      const now = Date.now();
      if (now - lastPreview < 50) return false;
      lastPreview = now;
      return true;
    },
  };
}

export function TrimControl({ side, duration, range, playhead, anchor = null, onPreview, onCommit, onReset }: Props) {
  const c = useComparePalette();
  const [width, setWidth] = useState(0);
  const [draft, setDraft] = useState<Range | null>(null);
  const [drag] = useState(trimGestureSession);
  const length = duration != null && Number.isFinite(duration) && duration > 0 ? duration : 0;
  const saved = trimmedRange(length, range) ?? { start: 0, end: length };
  const value = draft ?? saved;
  const track = Math.max(0, width - PAD * 2);
  const px = (t: number) => PAD + (length > 0 ? Math.max(0, Math.min(1, t / length)) * track : 0);
  const editable = length > MIN_TRIM_SEC;
  const start = px(value.start);
  const end = px(value.end);
  const label = side.toUpperCase();
  const update = (dx: number, final: boolean) => {
    const g = drag.get();
    if (!g) return;
    const t = trimEdgeTime(g.range, g.edge, g.origin + dx / g.width * length, length, anchor);
    if (final) {
      onPreview(t);
      if (t !== g.range[g.edge]) onCommit(g.edge, t);
      return;
    }
    setDraft({ ...g.range, [g.edge]: t });
    if (drag.previewDue()) onPreview(t);
  };
  const pan = Gesture.Pan().runOnJS(true).enabled(editable && track > 0).minDistance(0)
    .onBegin(e => {
      const edge = e.x <= (start + end) / 2 ? 'start' : 'end';
      const origin = Math.abs(e.x - px(saved[edge])) <= 22 ? saved[edge] : (e.x - PAD) / track * length;
      drag.start({ edge, origin, width: track, playhead, range: saved });
      update(0, false);
    })
    .onUpdate(e => update(e.translationX, false))
    .onFinalize((e, success) => {
      if (success) update(e.translationX, true);
      else {
        const previous = drag.get();
        if (previous) onPreview(previous.playhead);
      }
      drag.clear();
      setDraft(null);
    });
  const handle = (edge: Edge) => (
    <View key={edge} accessible accessibilityRole="adjustable"
      accessibilityLabel={`${label} 영상 ${edge === 'start' ? '시작' : '끝'} 시각`}
      accessibilityValue={{ text: clock(length ? value[edge] : null) }}
      accessibilityState={{ disabled: !editable }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => {
        const action = e.nativeEvent.actionName;
        if (!editable || (action !== 'increment' && action !== 'decrement')) return;
        const t = trimEdgeTime(saved, edge, saved[edge] + (action === 'increment' ? MIN_TRIM_SEC : -MIN_TRIM_SEC), length, anchor);
        onPreview(t);
        if (t !== saved[edge]) onCommit(edge, t);
      }}
      style={[styles.handleTarget, { left: px(value[edge]) - 22 }]}
    >
      <View style={[styles.handle, { backgroundColor: c.action, borderColor: c.card }]}>
        <View style={[styles.grip, { backgroundColor: c.onAction }]} />
      </View>
    </View>
  );
  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}>
      <View style={styles.header}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, TYPE.numInline, { color: c.ink, flexShrink: 1 }]}>
          {clock(length ? value.start : null)} – {clock(length ? value.end : null)}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} 영상 다듬기 풀기`}
          accessibilityState={{ disabled: !range }} disabled={!range} onPress={onReset} style={styles.reset}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: range ? c.link : c.muted }]}>초기화</Text>
        </Pressable>
      </View>
      <GestureDetector gesture={pan}>
        <View collapsable={false} onLayout={e => setWidth(e.nativeEvent.layout.width)} style={styles.rail}>
          <View pointerEvents="none" style={[styles.track, { backgroundColor: c.chip }]} />
          <View pointerEvents="none" style={[styles.selection, { left: start, width: Math.max(0, end - start), backgroundColor: c.skyTint, borderColor: c.action }]} />
          <View pointerEvents="none" style={[styles.playhead, { left: px(playhead) - 1, backgroundColor: c.ink }]} />
          {handle('start')}
          {handle('end')}
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', paddingHorizontal: 12, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  reset: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  rail: { height: 44, justifyContent: 'center' },
  track: { position: 'absolute', left: PAD, right: PAD, height: 20, borderRadius: 4 },
  selection: { position: 'absolute', height: 20, borderTopWidth: 2, borderBottomWidth: 2 },
  playhead: { position: 'absolute', top: 7, height: 30, width: 2 },
  handleTarget: { position: 'absolute', top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  handle: { width: HANDLE, height: 30, borderRadius: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  grip: { width: 2, height: 12, borderRadius: 1 },
});
