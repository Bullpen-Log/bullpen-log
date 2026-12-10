import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { ClearGlassFace } from '~/shell/clear-glass';
import { CoachGlassPair, SMALL_TAB_BAR_CELL, SMALL_TAB_BAR_PADDING } from '~/coach/coach-glass';
import { READABLE_WIDE } from '~/lib/layout';
import { SPACE, TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { MenuButton } from '~/shell/menu-button';
import { fadeIn } from '~/shell/motion';
import { Press } from '~/shell/press';

const FIELD_HEIGHT = 46;
const CONTROL_GAP = 8;
const DROP_SIZE = 36;

export function RecordsSearchHeader({ c, active, open, query, nextView, showMenu, leading, onToggleSearch, onChangeQuery, onToggleView }: {
  c: Palette;
  active: boolean;
  open: boolean;
  query: string;
  nextView: '통계' | '캘린더';
  showMenu: boolean;
  leading: ReactNode;
  onToggleSearch: () => void;
  onChangeQuery: (value: string) => void;
  onToggleView: () => void;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const allowFocus = useRef(active);
  const [anchor, setAnchor] = useState({ x: 0, y: 0 });
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const focusInput = useCallback(() => {
    if (allowFocus.current) input.current?.focus();
  }, []);

  useEffect(() => {
    allowFocus.current = active;
    if (!active) input.current?.blur();
  }, [active]);
  useEffect(() => {
    if (!open) input.current?.blur();
    progress.set(withTiming(open ? 1 : 0, {
      duration: reduceMotion ? 0 : open ? 375 : 250,
      easing: open ? Easing.out(Easing.quad) : Easing.inOut(Easing.quad),
    }, finished => {
      if (finished && open) runOnJS(focusInput)();
    }));
  }, [focusInput, open, progress, reduceMotion]);

  const fieldWidth = Math.max(0, anchor.x - SPACE.side - CONTROL_GAP);
  // Start inside the search button, then pinch and stretch the glass left into the toolbar.
  const glass = useAnimatedStyle(() => {
    const t = progress.get();
    const origin = anchor.x + SMALL_TAB_BAR_PADDING + SMALL_TAB_BAR_CELL / 2;
    const target = SPACE.side + fieldWidth / 2;
    const size = interpolate(t, [0, 0.3, 0.6, 1], [DROP_SIZE, DROP_SIZE * 0.82, fieldWidth * 0.61, fieldWidth]);
    const height = interpolate(t, [0, 0.3, 0.6, 0.82, 1], [DROP_SIZE, DROP_SIZE * 1.15, FIELD_HEIGHT * 0.83, FIELD_HEIGHT * 1.05, FIELD_HEIGHT]);
    const x = interpolate(t, [0, 0.28, 1], [origin, origin - 13, target]);
    const wobble = interpolate(t, [0, 0.35, 0.68, 1], [0, 4, -2, 0]);
    return {
      width: size,
      height,
      left: x - size / 2,
      top: anchor.y + wobble - height / 2,
      opacity: fieldWidth > 0 ? interpolate(t, [0, 0.16], [0, 1], Extrapolation.CLAMP) : 0,
    };
  });
  const leadingFade = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.35], [1, 0], Extrapolation.CLAMP),
  }));
  const contents = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.64, 0.96], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <View style={[styles.stage, READABLE_WIDE]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.55} style={[TYPE.title, styles.title, { color: c.ink }]}>기록</Text>
        {showMenu && <MenuButton />}
      </View>
      <View style={styles.toolbar}>
        <Animated.View style={[styles.leading, leadingFade]} pointerEvents={open ? 'none' : 'auto'}
          accessibilityElementsHidden={open} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}>
          {leading}
        </Animated.View>
        <View onLayout={({ nativeEvent: { layout } }) => setAnchor({ x: layout.x, y: layout.y + layout.height / 2 })}>
          <CoachGlassPair clear c={c} size="small-tab-bar">
            <Press accessibilityRole="button" accessibilityLabel={open ? '찾기 닫기' : '기록 찾기'}
              accessibilityState={{ expanded: open }} onPress={onToggleSearch} style={styles.iconButton}>
              <Animated.View key={String(open)} entering={reduceMotion ? undefined : fadeIn}>
                <Icon name={open ? 'x' : 'search'} size={20} color={c.ink} />
              </Animated.View>
            </Press>
            <Press accessibilityRole="button" accessibilityLabel={`${nextView} 보기`} onPress={onToggleView} style={styles.viewButton}>
              <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                maxFontSizeMultiplier={1.45} style={[TYPE.buttonCompact, styles.viewMeasure]}>캘린더</Text>
              <Animated.View key={nextView} entering={reduceMotion ? undefined : fadeIn} style={styles.viewPill}>
                <Text maxFontSizeMultiplier={1.45} style={[TYPE.buttonCompact, { color: c.link }]}>{nextView}</Text>
              </Animated.View>
            </Press>
          </CoachGlassPair>
        </View>
        <Animated.View pointerEvents="none" accessible={false} style={[styles.glass, glass]}>
          <ClearGlassFace c={c} />
        </Animated.View>
        <Animated.View
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          pointerEvents={open ? 'auto' : 'none'}
          style={[styles.field, { width: fieldWidth, top: anchor.y - FIELD_HEIGHT / 2 }, contents]}
        >
          <Icon name="search" size={20} color={c.ink} />
          <TextInput ref={input} value={query} editable={open} onChangeText={onChangeQuery} placeholder="기록 검색"
            placeholderTextColor={c.muted} accessibilityLabel="기록 검색" maxFontSizeMultiplier={1.6}
            returnKeyType="search" clearButtonMode="while-editing" selectionColor={c.link}
            style={[styles.input, { color: c.ink }]} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { zIndex: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: SPACE.side },
  title: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: CONTROL_GAP, paddingHorizontal: SPACE.side },
  leading: { flex: 1, minWidth: 0 },
  iconButton: { width: SMALL_TAB_BAR_CELL, minHeight: SMALL_TAB_BAR_CELL, alignItems: 'center', justifyContent: 'center' },
  viewButton: { minWidth: SMALL_TAB_BAR_CELL, minHeight: SMALL_TAB_BAR_CELL, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center' },
  viewMeasure: { opacity: 0 },
  viewPill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  glass: { position: 'absolute' },
  field: {
    position: 'absolute', left: SPACE.side, height: FIELD_HEIGHT,
    flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14,
  },
  input: { flex: 1, minWidth: 0, height: '100%', fontSize: 16, paddingVertical: 0 },
});
