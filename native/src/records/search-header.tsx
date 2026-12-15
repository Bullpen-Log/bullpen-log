import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { ClearGlassFace } from '~/shell/clear-glass';
import { CoachGlassPair, SMALL_TAB_BAR_CELL, SMALL_TAB_BAR_PADDING } from '~/coach/coach-glass';
import { useQuietSurface } from '~/coach/chat-empty';
import { READABLE_WIDE } from '~/lib/layout';
import { SPACE, TYPE, useTheme, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { MenuButton } from '~/shell/menu-button';
import { fadeIn } from '~/shell/motion';
import { ScreenName } from '~/shell/heading';
import { Press } from '~/shell/press';
import { TAB_MOTION } from '~/shell/tab-bar-motion';
import { closeIconOpacity, durationFor, fieldRect, mayFocus, searchGlassFrame, type SearchGlassGeo } from './search-glass';

const CONTROL_GAP = 8;
/** 닫힌 묶음의 보이는 유리 위아래 여백 — 하단 탭 막대 비율(coach-glass CoachGlassPair 'small-tab-bar' 와 같다) */
const PAIR_INSET_Y = TAB_MOTION.iconGlassInsetY * (SMALL_TAB_BAR_CELL / TAB_MOTION.height);
/** 두 조각이 이만큼 가까우면 하나로 녹는다 — 다 열린 틈(CONTROL_GAP)보다 작아 끝에서는 두 장으로 갈린다 */
const MERGE_SPACING = 6;
const AnimatedGlass = Animated.createAnimatedComponent(GlassView);

/**
 * 기록 머리 — 제목 줄 + 도구 줄. 캘린더: [달] … [돋보기 | 통계], 통계: [기간] … [캘린더] (통계에는 찾기가 없다).
 * 캘린더에서 돋보기를 누르면 묶음 유리 한 장이 오른쪽 끝을 둔 채 왼쪽으로 늘어나 달 자리를 덮고, 다 늘어난 뒤 돋보기 쪽에서 틈이 벌어져
 * [검색 칸] [닫기 | 통계] 두 장이 된다(search-glass.ts). 화면(캘린더) · 고른 날짜는 그대로다.
 */
export function RecordsSearchHeader({ c, active, searchable, open, query, nextView, showMenu, leading, onToggleSearch, onChangeQuery, onToggleView }: {
  c: Palette;
  active: boolean;
  /** 캘린더일 때만 찾기가 있다 */
  searchable: boolean;
  open: boolean;
  query: string;
  nextView: '통계' | '캘린더';
  showMenu: boolean;
  leading: ReactNode;
  onToggleSearch: () => void;
  onChangeQuery: (value: string) => void;
  onToggleView: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const viewButton = (
    <Press accessibilityRole="button" accessibilityLabel={`${nextView} 보기`} onPress={onToggleView} style={styles.viewButton}>
      <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        maxFontSizeMultiplier={1.45} style={[TYPE.buttonCompact, styles.viewMeasure]}>캘린더</Text>
      <Animated.View key={nextView} entering={reduceMotion ? undefined : fadeIn} style={styles.viewPill}>
        <Text maxFontSizeMultiplier={1.45} style={[TYPE.buttonCompact, { color: c.link }]}>{nextView}</Text>
      </Animated.View>
    </Press>
  );
  return (
    <View style={[styles.stage, READABLE_WIDE]}>
      {!showMenu ? (
        <ScreenName title="기록" />
      ) : (
        <View style={styles.header}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.55} style={[TYPE.title, styles.title, { color: c.ink }]}>기록</Text>
          {showMenu && <MenuButton />}
        </View>
      )}
      {searchable ? (
        <CalendarSearchToolbar c={c} active={active} open={open} query={query} leading={leading}
          onToggleSearch={onToggleSearch} onChangeQuery={onChangeQuery} viewButton={viewButton} />
      ) : (
        /* 통계 — 기간 고르개 · 작은 '캘린더' 하나. 돋보기 자리는 접는다(누를 곳 · 읽을 곳 모두 없음) */
        <View style={styles.toolbar}>
          <View style={styles.leading}>{leading}</View>
          <CoachGlassPair clear c={c} size="small-tab-bar">{viewButton}</CoachGlassPair>
        </View>
      )}
    </View>
  );
}

function CalendarSearchToolbar({ c, active, open, query, leading, onToggleSearch, onChangeQuery, viewButton }: {
  c: Palette;
  active: boolean;
  open: boolean;
  query: string;
  leading: ReactNode;
  onToggleSearch: () => void;
  onChangeQuery: (value: string) => void;
  viewButton: ReactNode;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const reduceMotion = useReducedMotion();
  const quiet = useQuietSurface(c);
  const scheme = useTheme() === 'light' ? 'light' : 'dark';
  const liquid = !quiet && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  const mode = liquid ? 'liquid' : 'flat';
  /* 묶음의 실제 자리에서 잰다(큰 글씨 · 좁은 화면에서도 같은 끝점) */
  const [geo, setGeo] = useState<SearchGlassGeo | null>(null);
  const geoValue = useSharedValue<SearchGlassGeo | null>(null);
  const progress = useSharedValue(0);
  /* 열고 닫을 때마다 새 차례 — 늦게 끝난 열기의 초점 콜백이 닫은 뒤 · 다른 화면에서 자판을 다시 열지 않게 */
  const gen = useRef(0);
  const now = useRef({ open, active });
  useEffect(() => {
    now.current = { open, active };
  }, [open, active]);

  const focusIf = useCallback((g: number) => {
    if (mayFocus(g, { gen: gen.current, ...now.current, searchable: true })) input.current?.focus();
  }, []);

  useEffect(() => {
    if (!active) input.current?.blur();
  }, [active]);
  useEffect(() => {
    const g = ++gen.current;
    if (!open) input.current?.blur();
    const target = open ? 1 : 0;
    /* 지금 장면에서 남은 거리만큼(되돌리면 그 자리에서 거꾸로) — 장면마다의 곡선은 search-glass.ts 가 정한다 */
    progress.set(withTiming(target, { duration: durationFor(progress.get(), target, reduceMotion), easing: Easing.linear }, (finished) => {
      if (finished && target === 1) runOnJS(focusIf)(g);
    }));
  }, [focusIf, open, progress, reduceMotion]);
  /* 캘린더를 떠나면(이 도구 줄이 사라지면) 움직임을 멈추고 초점 차례를 끝낸다 */
  useEffect(() => () => {
    gen.current++;
    cancelAnimation(progress);
  }, [progress]);

  const frame = (p: number, g: SearchGlassGeo) => {
    'worklet';
    return searchGlassFrame(p, g, mode);
  };
  const leadingStyle = useAnimatedStyle(() => {
    const g = geoValue.get();
    return { opacity: g ? frame(progress.get(), g).leadingOpacity : 1 };
  });
  const leftStyle = useAnimatedStyle(() => {
    const g = geoValue.get();
    if (!g) return { opacity: 0 };
    const f = frame(progress.get(), g);
    return { left: f.left.x, width: f.left.width, top: f.top, height: f.height, opacity: f.splitOpacity };
  });
  const rightStyle = useAnimatedStyle(() => {
    const g = geoValue.get();
    if (!g) return { opacity: 0 };
    const f = frame(progress.get(), g);
    return { left: f.right.x, width: f.right.width, top: f.top, height: f.height, opacity: f.splitOpacity };
  });
  const singleStyle = useAnimatedStyle(() => {
    const g = geoValue.get();
    if (!g) return { opacity: 0 };
    const f = frame(progress.get(), g);
    return { left: f.single.x, width: f.single.width, top: f.top, height: f.height, opacity: f.singleOpacity };
  });
  const closeIcon = useAnimatedStyle(() => ({ opacity: closeIconOpacity(progress.get()) }));
  const searchIcon = useAnimatedStyle(() => ({ opacity: 1 - closeIconOpacity(progress.get()) }));
  const contentStyle = useAnimatedStyle(() => {
    const g = geoValue.get();
    return { opacity: g ? frame(progress.get(), g).contentOpacity : 0 };
  });

  const field = geo ? fieldRect(geo) : null;
  const radius = geo ? { borderRadius: geo.height / 2 } : null;
  return (
    <View style={styles.toolbar}>
      <Animated.View style={[styles.leading, leadingStyle]} pointerEvents={open ? 'none' : 'auto'}
        accessibilityElementsHidden={open} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}>
        {leading}
      </Animated.View>
      {geo && radius ? (
        liquid ? (
          /* 한 장의 유리 — 두 조각이 겹치거나 가까운 동안 하나로 녹는다(잇는 자리에 테두리 두 겹 없음) */
          <GlassContainer spacing={MERGE_SPACING} pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, styles.surface]}>
            <AnimatedGlass glassEffectStyle="clear" colorScheme={scheme} style={[styles.shape, radius, leftStyle]} />
            <AnimatedGlass glassEffectStyle="clear" colorScheme={scheme} style={[styles.shape, radius, rightStyle]} />
          </GlassContainer>
        ) : (
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.surface]}>
            <Animated.View style={[styles.shape, singleStyle]}><ClearGlassFace c={c} radius={geo.height / 2} /></Animated.View>
            <Animated.View style={[styles.shape, leftStyle]}><ClearGlassFace c={c} radius={geo.height / 2} /></Animated.View>
            <Animated.View style={[styles.shape, rightStyle]}><ClearGlassFace c={c} radius={geo.height / 2} /></Animated.View>
          </View>
        )
      ) : null}
      <View
        style={[styles.pair, styles.above]}
        onLayout={({ nativeEvent: { layout } }) => {
          const next = {
            start: SPACE.side, pairX: layout.x, pairW: layout.width,
            centerY: layout.y + layout.height / 2, height: layout.height - 2 * PAIR_INSET_Y, gap: CONTROL_GAP,
          };
          geoValue.set(next);
          setGeo((prev) => (prev && prev.pairX === next.pairX && prev.pairW === next.pairW && prev.centerY === next.centerY && prev.height === next.height ? prev : next));
        }}
      >
        {/* 재기 전 첫 장면만 — 묶음 자기 유리(재고 나면 위의 한 장 유리가 맡는다) */}
        {geo ? null : <ClearGlassFace c={c} insetY={PAIR_INSET_Y} />}
        <Press accessibilityRole="button" accessibilityLabel={open ? '찾기 닫기' : '기록 찾기'}
          accessibilityState={{ expanded: open }} onPress={onToggleSearch} style={styles.iconButton}>
          <View>
            <Animated.View style={searchIcon}><Icon name="search" size={20} color={c.ink} /></Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, closeIcon]}><Icon name="x" size={20} color={c.ink} /></Animated.View>
          </View>
        </Press>
        {viewButton}
      </View>
      {geo && field ? (
        <Animated.View
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          pointerEvents={open ? 'auto' : 'none'}
          style={[styles.field, styles.above, { left: field.x, width: field.width, top: geo.centerY - geo.height / 2, height: geo.height }, contentStyle]}
        >
          <Icon name="search" size={20} color={c.ink} />
          <TextInput ref={input} value={query} editable={open} onChangeText={onChangeQuery} placeholder="기록 검색"
            placeholderTextColor={c.muted} accessibilityLabel="기록 검색" maxFontSizeMultiplier={1.4}
            returnKeyType="search" clearButtonMode="while-editing" selectionColor={c.link}
            style={[styles.input, { color: c.ink }]} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { zIndex: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: SPACE.side },
  title: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: CONTROL_GAP, paddingHorizontal: SPACE.side },
  leading: { flex: 1, minWidth: 0 },
  /* 유리는 달 이름 위, 단추 · 검색 칸 밑 */
  surface: { zIndex: 1 },
  above: { zIndex: 2 },
  shape: { position: 'absolute', borderCurve: 'continuous', overflow: 'hidden' },
  pair: { flexDirection: 'row', flexShrink: 0, padding: SMALL_TAB_BAR_PADDING },
  iconButton: { width: SMALL_TAB_BAR_CELL, minHeight: SMALL_TAB_BAR_CELL, alignItems: 'center', justifyContent: 'center' },
  viewButton: { minWidth: SMALL_TAB_BAR_CELL, minHeight: SMALL_TAB_BAR_CELL, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center' },
  viewMeasure: { opacity: 0 },
  viewPill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  field: {
    position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14,
  },
  input: { flex: 1, minWidth: 0, height: '100%', fontSize: 16, paddingVertical: 0 },
});
