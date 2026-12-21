import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { pitchClockStep, pitchDuration, pitchExchange, pitchSwapFrame } from '~/pitch/navigation';
import { Icon } from './icon';
import { TAB_GLYPH, tabColors, type ShellTab } from './tab-bar';
import { ICON_BAR, iconBarPaintedBottom } from './tab-bar-motion';
import { useSystemTabs } from './tab-bar-compact';
import { useReduceTransparency, useTabReduceMotion } from './tab-motion-preference';

type Props = {
  pitching: boolean;
  compact: boolean;
  root: ShellTab[];
  pitch: ShellTab[];
  trail: number;
  active: string | null;
  children: ReactNode;
};

// Only crossing the Pitch boundary exchanges the whole row. Within either row,
// UIKit (or the existing custom rail) owns selection, retaps and the held lens.
export function PitchRail(props: Props) {
  const [stage, setStage] = useState({ pitching: props.pitching, compact: props.compact, from: false, to: false, animate: false });
  const reduce = useTabReduceMotion();
  if (stage.pitching !== props.pitching) {
    setStage({ pitching: props.pitching, compact: props.compact, from: stage.compact, to: props.compact,
      animate: !reduce && props.root[0]?.href === '/videos' });
  } else if (stage.compact !== props.compact) {
    setStage({ ...stage, compact: props.compact });
  }
  return <Stage key={props.pitching ? 'pitch' : 'main'} {...props} from={stage.from} to={stage.to} animate={stage.animate} reduce={reduce} />;
}

// Mounted only during a swap. No frame callbacks run on the resting dock.
function SwapClock({ clock, duration, setMoving }: {
  clock: SharedValue<number>; duration: number; setMoving: (moving: boolean) => void;
}) {
  useFrameCallback(useCallback(({ timeSincePreviousFrame }: FrameInfo) => {
    'worklet';
    const current = clock.get();
    if (current >= duration) return;
    const next = pitchClockStep(current, timeSincePreviousFrame, duration);
    clock.set(next);
    if (next === duration) runOnJS(setMoving)(false);
  }, [clock, duration, setMoving]));
  return null;
}

function Stage({ pitching, root, pitch, trail, active, children, animate, reduce, from, to }: Props & {
  animate: boolean; reduce: boolean; from: boolean; to: boolean;
}) {
  const duration = pitchDuration(from, to);
  const [moving, setMoving] = useState(animate);
  const clock = useSharedValue(moving ? 0 : duration);
  const exchange = useDerivedValue(() => pitchExchange(clock.value, from, to));
  const inset = useSafeAreaInsets();
  const system = useSystemTabs();
  const target = pitching ? pitch : root;
  const source = pitching ? root : pitch;
  if (reduce && moving) setMoving(false);

  // UIKit's glass can lose its backdrop for the rest of the session if an
  // ancestor has animated alpha. Park the real bar below the viewport instead.
  const real = useAnimatedStyle(() => ({
    transform: [{ translateY: moving && !reduce && clock.value < duration ? 160 : 0 }],
  }));
  // Match the resting rail throughout the swap, including the scroll scale.
  const rail = useAnimatedStyle(() => ({
    opacity: clock.value < duration ? 1 : 0,
    transform: [{ scale: 1 - (1 - ICON_BAR.compact) * exchange.value.compact }],
  }));
  const face = useAnimatedStyle(() => ({
    right: `${100 * pitchSwapFrame(exchange.value.phase, 0, pitching).right}%` as const,
  }));
  const c = usePalette();
  const theme = useTheme();
  const colors = tabColors(theme, c.sky, c.muted);
  const solid = useReduceTransparency();
  const nativeDark = system && theme !== 'light';
  return (
    <>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, real]}>{children}</Animated.View>
      {moving && !reduce && (
        <View pointerEvents="box-none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.wrap, { bottom: iconBarPaintedBottom(inset.bottom), paddingLeft: Math.max(20, inset.left), paddingRight: Math.max(20, inset.right) }]}>
          <SwapClock clock={clock} duration={duration} setMoving={setMoving} />
          <View pointerEvents="box-none" style={styles.line}>
            {/* Keep a quick second tap off the scrolling content while the icons exchange. */}
            <View pointerEvents="box-only" onStartShouldSetResponder={() => true} style={{ flex: 1, marginRight: trail }}>
              <Animated.View style={[styles.rail, { paddingHorizontal: system ? 15 : ICON_BAR.pad }, rail]}>
                <Animated.View style={[styles.face, face]}>
                  {!solid && isLiquidGlassAvailable() ?
                    <GlassView colorScheme={theme === 'light' ? 'light' : 'dark'} glassEffectStyle="regular" style={styles.face} /> :
                    <View style={[styles.face, { backgroundColor: solid ? c.card : colors.base, borderColor: colors.edge, borderWidth: 1 }]} />}
                </Animated.View>
                {target.map((tab, i) => (
                  <SwapCell key={tab.href} i={i} entering={pitching} exchange={exchange} before={source[i]} tab={tab}
                    selected={tab.href === active} on={colors.on} off={nativeDark ? '#ffffff' : colors.off}
                    system={system} lens={nativeDark ? withAlpha(c.page, 0.77) : colors.lens} />
                ))}
              </Animated.View>
            </View>
          </View>
        </View>
      )}
    </>
  );
}

function SwapCell({ i, entering, exchange, before, tab, selected, on, off, lens, system }: {
  i: number; entering: boolean; exchange: SharedValue<ReturnType<typeof pitchExchange>>; before?: ShellTab; tab: ShellTab;
  selected: boolean; on: string; off: string; lens: string; system: boolean;
}) {
  const motion = useDerivedValue(() => pitchSwapFrame(exchange.value.phase, i, entering));
  // The icon slots never move. Draw the art slightly towards the ball
  // during the fade, leaving the glass and hit targets in their own frames.
  const old = useAnimatedStyle(() => {
    const { old: k, right } = motion.value;
    const shift = -i * (4 * (1 - k) + 44 * right);
    return { opacity: k, transform: [{ translateX: shift }, { scale: 0.68 + 0.32 * k }] };
  });
  const next = useAnimatedStyle(() => {
    const { next: k, ball, settle, right } = motion.value;
    const shift = -i * (4 * (1 - k) + 44 * right);
    return {
      opacity: i === 0 ? 1 : k,
      transform: [{ translateX: shift }, { scale: i === 0 ? ball : 0.67 + 0.33 * k + 0.03 * settle }],
    };
  });
  const highlight = useAnimatedStyle(() => ({
    opacity: motion.value.lens,
    transform: [{ scale: 0.87 + 0.13 * motion.value.lens }],
  }));
  return (
    <View style={styles.cell}>
      {selected && <Animated.View style={[styles.lens, system && styles.systemLens, { backgroundColor: lens }, highlight]} />}
      {i !== 0 && before && <Animated.View style={[styles.art, old]}>
        <Icon name={TAB_GLYPH[before.icon] ?? 'house'} color={off} size={system ? 28 : 26} />
      </Animated.View>}
      <Animated.View style={[styles.art, next]}>
        <Icon name={TAB_GLYPH[tab.icon] ?? 'house'} filled={selected} color={selected ? on : off} size={system ? 28 : 26} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  line: { width: '100%', maxWidth: 448, height: ICON_BAR.painted, flexDirection: 'row' },
  rail: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  face: { ...StyleSheet.absoluteFill, borderRadius: 999 },
  cell: { flex: 1 },
  art: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  lens: { ...StyleSheet.absoluteFill, top: ICON_BAR.pad, bottom: ICON_BAR.pad, borderRadius: 999 },
  systemLens: { left: -10, right: -10 },
});
