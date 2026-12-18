import { StyleSheet, Text, View } from 'react-native';
import { TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { SEGMENTS, type Segment } from './model';
import { SEGMENT_COLOR } from './parts';

/** 알약 고르개 — 고른 칸은 밝은 알약, 묶음 색이 있으면 앞에 점 하나. 통계(투구 · 운동 · 암케어)와 기록 목록(전체 + 셋)이 같이 쓴다 */
export function Segments<T extends string>({ items, value, onChange, dotOf, dotsAlways = false, c }: {
  items: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  dotOf?: (value: T) => string | null;
  /** 점을 늘 보인다 — 달력의 점 색을 풀이하는 범례를 겸한다(기록 탭 달력) */
  dotsAlways?: boolean;
  c: Palette;
}) {
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: c.chip }]}>
      {items.map((s) => {
        const on = s.value === value;
        const dot = on || dotsAlways ? dotOf?.(s.value) : null;
        return (
          <Press key={s.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(s.value)}
            style={[styles.item, dotsAlways && styles.tight, on && { backgroundColor: c.raised, boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }]}>
            {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
            <Text maxFontSizeMultiplier={1.35} numberOfLines={1} style={[TYPE.body, { color: on ? c.ink : c.muted, fontSize: dotsAlways ? 15 : 16, fontWeight: on ? '600' : '500' }]}>{s.label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

/** 투구 · 운동 · 암케어 고르개 — 기록 탭 통계 머리(캘린더 단추 왼쪽) */
export function SegmentControl({ value, onChange, c }: { value: Segment; onChange: (s: Segment) => void; c: Palette }) {
  return <Segments items={SEGMENTS} value={value} onChange={onChange} dotOf={(s) => SEGMENT_COLOR[s]} c={c} />;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  item: { flex: 1, minHeight: 42, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  tight: { gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
