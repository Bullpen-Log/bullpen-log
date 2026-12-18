import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { CoachGlassPair, SMALL_TAB_BAR_CELL } from '~/coach/coach-glass';
import { READABLE_WIDE } from '~/lib/layout';
import { SPACE, TYPE, type Palette } from '~/lib/ui';
import { MenuButton } from '~/shell/menu-button';
import { fadeIn } from '~/shell/motion';
import { ScreenName } from '~/shell/heading';
import { Press } from '~/shell/press';

/**
 * 기록 머리 — 제목 줄 + 고르개 줄. 목록: [전체 · 투구 · 운동 · 암케어] [통계], 통계: [투구 · 운동 · 암케어] [목록].
 * 찾기 · 기록 남기기는 목록의 달 줄에 있다(feed.tsx MonthBar · SearchBar).
 */
export function RecordsHeader({ c, nextView, showMenu, leading, onToggleView }: {
  c: Palette;
  nextView: '통계' | '목록';
  showMenu: boolean;
  leading: ReactNode;
  onToggleView: () => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <View style={[styles.stage, READABLE_WIDE]}>
      {!showMenu ? (
        <ScreenName title="기록" />
      ) : (
        <View style={styles.header}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.55} style={[TYPE.title, styles.title, { color: c.ink }]}>기록</Text>
          <MenuButton />
        </View>
      )}
      <View style={styles.toolbar}>
        <View style={styles.leading}>{leading}</View>
        <CoachGlassPair clear c={c} size="small-tab-bar">
          <Press accessibilityRole="button" accessibilityLabel={`${nextView} 보기`} onPress={onToggleView} style={styles.viewButton}>
            <Animated.View key={nextView} entering={reduceMotion ? undefined : fadeIn}>
              <Text maxFontSizeMultiplier={1.45} style={[TYPE.buttonCompact, { color: c.link }]}>{nextView}</Text>
            </Animated.View>
          </Press>
        </CoachGlassPair>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { zIndex: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: SPACE.side },
  title: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: SPACE.side },
  leading: { flex: 1, minWidth: 0 },
  viewButton: { minWidth: SMALL_TAB_BAR_CELL, minHeight: SMALL_TAB_BAR_CELL, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center' },
});
