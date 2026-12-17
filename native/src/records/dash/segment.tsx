import { StyleSheet, Text, View } from 'react-native';
import { TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { SEGMENTS, type Segment } from './model';
import { SEGMENT_COLOR } from './parts';

/** 투구 · 운동 · 암케어 고르개 — 기록 탭 통계 머리(캘린더 단추 왼쪽) */
export function SegmentControl({ value, onChange, c }: { value: Segment; onChange: (s: Segment) => void; c: Palette }) {
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: c.chip }]}>
      {SEGMENTS.map((s) => {
        const on = s.value === value;
        return (
          <Press key={s.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(s.value)}
            style={[styles.item, on && { backgroundColor: c.raised, boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }]}>
            {on ? <View style={[styles.dot, { backgroundColor: SEGMENT_COLOR[s.value] }]} /> : null}
            <Text maxFontSizeMultiplier={1.35} numberOfLines={1} style={[TYPE.body, { color: on ? c.ink : c.muted, fontSize: 16, fontWeight: on ? '600' : '500' }]}>{s.label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  item: { flex: 1, minHeight: 42, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
