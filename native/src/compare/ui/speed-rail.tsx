import * as Haptics from 'expo-haptics';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { COMPARE_RATES, rateLabel, type CompareRate } from '~/compare/timing';
import { VideoGlass, type useVideoGlass } from '~/compare/ui/video-glass';

export function SpeedRail({ value, width, onChange, onDismiss, glass }: {
  value: CompareRate;
  width: number;
  onChange: (rate: CompareRate) => void;
  onDismiss: () => void;
  glass: ReturnType<typeof useVideoGlass>;
}) {
  const scale = Math.min(2, Math.max(1, useWindowDimensions().fontScale));
  const cell = Math.min(width, Math.ceil(64 * scale));
  const [initial] = useState(() => COMPARE_RATES.indexOf(value));
  const committed = useRef(value);
  const initialOption = useRef<ComponentRef<typeof Pressable>>(null);
  const drag = useRef(false);
  const released = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const offset = useRef(initial * cell);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [highlight, setHighlight] = useState(initial);
  const center = useRef(initial);
  const reduce = useReducedMotion();
  const reveal = useSharedValue(0);
  const face = useAnimatedStyle(() => ({ width: cell + (width - cell) * reveal.value }));
  useEffect(() => {
    reveal.set(reduce ? 1 : withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }));
    const focus = setTimeout(() => {
      if (initialOption.current) AccessibilityInfo.sendAccessibilityEvent?.(initialOption.current, 'focus');
    }, reduce ? 0 : 220);
    return () => { clearTimeout(focus); clearTimeout(timer.current); };
  }, [reduce, reveal]);

  const indexAt = (x: number) => Math.max(0, Math.min(COMPARE_RATES.length - 1, Math.round(x / cell)));
  const mark = (i: number) => {
    if (center.current === i) return;
    center.current = i;
    setHighlight(i);
    void Haptics.selectionAsync().catch(() => undefined);
  };
  const commit = (i: number) => {
    mark(i);
    const rate = COMPARE_RATES[i];
    if (rate !== committed.current) { committed.current = rate; onChange(rate); }
  };
  const finish = (x: number) => {
    clearTimeout(timer.current);
    if (!drag.current) return;
    drag.current = false;
    released.current = false;
    commit(indexAt(x));
  };
  // Android may end a slow drag without a momentum callback. Wait for native snapping to settle.
  const settleAfterScroll = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => finish(offset.current), 120);
  };
  const pick = (i: number) => {
    clearTimeout(timer.current);
    drag.current = false;
    released.current = false;
    const alreadyCentered = center.current === i;
    commit(i);
    scroller.current?.scrollTo({ x: i * cell, animated: !reduce });
    if (reduce || alreadyCentered) onDismiss();
    else timer.current = setTimeout(onDismiss, 200);
  };
  return (
    <Animated.View style={[st.reveal, face]} onAccessibilityEscape={onDismiss}>
      <VideoGlass mode={glass} />
      <View testID="compare-speed-lens" pointerEvents="none" style={[st.lens, { width: cell, marginLeft: -cell / 2 }]} />
      <ScrollView testID="compare-speed-scroll" ref={scroller} horizontal showsHorizontalScrollIndicator={false}
        alwaysBounceHorizontal={false} bounces={false} decelerationRate="fast" snapToInterval={cell}
        scrollEventThrottle={16} contentInsetAdjustmentBehavior="never" style={{ width, alignSelf: 'center' }}
        contentOffset={{ x: initial * cell, y: 0 }} contentContainerStyle={{ paddingHorizontal: (width - cell) / 2 }}
        onContentSizeChange={() => scroller.current?.scrollTo({ x: center.current * cell, animated: false })}
        onScrollBeginDrag={() => { clearTimeout(timer.current); drag.current = true; released.current = false; }}
        onScroll={e => {
          if (!drag.current) return;
          offset.current = e.nativeEvent.contentOffset.x;
          mark(indexAt(offset.current));
          if (released.current) settleAfterScroll();
        }}
        onScrollEndDrag={e => {
          offset.current = e.nativeEvent.contentOffset.x;
          const target = e.nativeEvent.targetContentOffset?.x;
          if (target != null && Math.abs(target - offset.current) < 0.5) finish(target);
          else { released.current = true; settleAfterScroll(); }
        }}
        onMomentumScrollEnd={e => finish(e.nativeEvent.contentOffset.x)}>
        {COMPARE_RATES.map((rate, i) => (
          <Pressable key={rate} ref={i === initial ? initialOption : undefined} testID={'compare-speed-option-' + rate} accessibilityRole="radio"
            accessibilityLabel={rate + '배속'} accessibilityState={{ selected: i === highlight }} onPress={() => pick(i)}
            style={[st.option, { width: cell }]}>
            <Text numberOfLines={1} maxFontSizeMultiplier={2} style={[st.label, i === highlight && st.selected]}>{rateLabel(rate)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  reveal: { minHeight: 44, alignSelf: 'flex-end', justifyContent: 'center', borderRadius: 999, overflow: 'hidden' },
  lens: { position: 'absolute', left: '50%', top: 4, bottom: 4, borderRadius: 999, backgroundColor: 'rgba(157,216,244,0.19)',
    borderColor: 'rgba(214,239,255,0.38)', borderWidth: StyleSheet.hairlineWidth },
  option: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  label: { color: '#E5EDF3', fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  selected: { color: '#B1EBFF', fontWeight: '800' },
});
