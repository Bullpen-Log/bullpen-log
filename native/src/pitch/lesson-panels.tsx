import { type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { RADIUS, usePalette, type Palette } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon } from '~/shell/icon';
import { LockedBlock } from '~/shell/locked';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { CompareMark, PitcherMark } from './dock-art';

/** 3D 동작 분석 · 영상 비교 — 같은 크기 두 단추. 잠긴 기능은 같은 자리에 잠긴 블럭(누르면 안내만) */
export function LessonTools() {
  const c = usePalette();
  const release = useRelease();
  const h = 124;
  return (
    <View style={styles.pair}>
      <Press card accessibilityRole="button" accessibilityLabel="3D 동작 분석" onPress={() => pushOpen('/lab' as Href)} style={[styles.tool, { minHeight: h, backgroundColor: c.card, boxShadow: c.float }]}>
        <HomeCardLight c={c} radius={RADIUS.card} />
        <View style={styles.art}>
          <PitcherMark size={76} />
        </View>
        <ToolLabel title="3D 동작 분석" c={c} />
      </Press>
      {canOpen('/pitch/compare', release) ? (
        <Press
          card
          accessibilityRole="button"
          accessibilityLabel="영상 비교"
          accessibilityHint="두 투구 영상을 같은 동작에 맞춰 함께 봐요"
          onPress={() => pushOpen({ pathname: '/pitch/compare' as Href as never, params: { new: '1', src: 'pitch', scope: 'pitch' } })}
          style={[styles.tool, { minHeight: h, backgroundColor: c.card, boxShadow: c.float }]}
        >
          <HomeCardLight c={c} radius={RADIUS.card} />
          <View style={[styles.art, { top: 16, right: 16 }]}>
            <CompareMark size={58} c={c} />
          </View>
          <ToolLabel title="영상 비교" c={c} />
        </Press>
      ) : (
        <LockedBlock icon="film" size={46} label="영상 비교" style={{ flex: 1, minHeight: h }} />
      )}
    </View>
  );
}
function ToolLabel({ title, c }: { title: string; c: Palette }) {
  return (
    <View style={styles.toolLabel}>
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.h17, { color: c.ink, flexShrink: 1 }]}>
        {title}
      </Text>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </View>
  );
}

const styles = StyleSheet.create({
  h17: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  pair: { flexDirection: 'row', gap: 16 },
  tool: { flex: 1, borderRadius: RADIUS.card, justifyContent: 'flex-end', overflow: 'hidden' },
  art: { position: 'absolute', top: 8, right: 10 },
  toolLabel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingLeft: 16, paddingRight: 12, paddingBottom: 14 },
});
