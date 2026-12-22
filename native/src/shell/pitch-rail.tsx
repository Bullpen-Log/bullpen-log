import { isDevice } from 'expo-device';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useCallback, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { PITCH_SWAP_MS, pitchClockStep, pitchSwapFrame } from '~/pitch/navigation';
import { Icon } from './icon';
import { TAB_GLYPH, tabColors, type ShellTab } from './tab-bar';
import { ICON_BAR, iconBarPaintedBottom, pitchHandoffCompact, pitchSwapBlend, pitchSwapGeometry } from './tab-bar-motion';
import { sinkerBarCompact } from './tab-bar-compact';
import { canUseSystemTabs } from './system-tab-model';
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
  const [stage, setStage] = useState({ pitching: props.pitching, compact: props.compact, active: props.active, oldActive: props.active, expanding: false, animate: false });
  const reduce = useTabReduceMotion();
  if (stage.pitching !== props.pitching) {
    // Keep a compact-origin round trip open, but reset for the next visit.
    const expanding = stage.compact || (stage.pitching && stage.expanding);
    setStage({ pitching: props.pitching, compact: props.compact, active: props.active, oldActive: stage.active, expanding,
      animate: !reduce && props.root[0]?.href === '/videos' });
  } else if (stage.compact !== props.compact || stage.active !== props.active) {
    setStage({ ...stage, compact: props.compact, active: props.active });
  }
  return <Stage key={props.pitching ? 'pitch' : 'main'} {...props} expanding={stage.expanding} animate={stage.animate} reduce={reduce} oldActive={stage.oldActive} />;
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

function Stage({ pitching, root, pitch, trail, active, oldActive, children, animate, reduce, expanding }: Props & {
  oldActive: string | null; animate: boolean; reduce: boolean; expanding: boolean;
}) {
  const duration = PITCH_SWAP_MS;
  const [moving, setMoving] = useState(animate);
  const clock = useSharedValue(moving ? 0 : duration);
  const inset = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const leftInset = Math.max(20, inset.left);
  const rightInset = Math.max(20, inset.right);
  const swapWidth = Math.min(448, width - leftInset - rightInset) - trail;
  const target = pitching ? pitch : root;
  const source = pitching ? root : pitch;
  const solid = useReduceTransparency();
  const glass = isLiquidGlassAvailable() && !solid;
  const host = { ios: Platform.OS === 'ios', phone: Platform.OS === 'ios' && !Platform.isPad,
    portrait: height > width, glass, width: swapWidth };
  // UIKit has already moved its lens to the ball by the time the tap
  // reaches the pager. Don't replay the previous Home selection.
  const departingSelection = pitching ? '/videos' : oldActive;
  const sourceSystem = canUseSystemTabs({ ...host, tabs: source, active: oldActive });
  const system = canUseSystemTabs({ ...host, tabs: target, active });

  // Work from the two known renderer geometries. A locked Pitch tab can
  // change renderer, but it must never change the icon coordinates mid-frame.
  const geometry = useDerivedValue(() => {
    // Follow the live spring, including any movement before navigation commits.
    const compact = pitchHandoffCompact(sinkerBarCompact.value, sourceSystem, pitching && expanding);
    return pitchSwapBlend(
      pitchSwapGeometry(swapWidth, source.length, sourceSystem, compact, isDevice),
      pitchSwapGeometry(swapWidth, target.length, system, sinkerBarCompact.value, isDevice),
      clock.value / PITCH_SWAP_MS,
    );
  });
  if (reduce && moving) setMoving(false);

  // UIKit's glass can lose its backdrop for the rest of the session if an
  // ancestor has animated alpha. Park the real bar below the viewport instead.
  const real = useAnimatedStyle(() => ({
    transform: [{ translateY: moving && !reduce && clock.value < duration ? 160 : 0 }],
  }));
  // Match the resting rail throughout the swap, including the scroll scale.
  const rail = useAnimatedStyle(() => {
    const { scaleX, scaleY, pad } = geometry.value;
    return {
      opacity: clock.value < duration ? 1 : 0,
      paddingHorizontal: pad,
      transform: [{ scaleX }, { scaleY }],
    };
  });
  const face = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 - pitchSwapFrame(clock.value, 0, pitching, expanding).right }],
  }));
  const c = usePalette();
  const theme = useTheme();
  const colors = tabColors(theme, c.sky, c.muted);
  const nativeDark = system && theme !== 'light';
  return (
    <>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, real]}>{children}</Animated.View>
      {moving && !reduce && (
        <View pointerEvents="box-none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.wrap, { bottom: iconBarPaintedBottom(inset.bottom), paddingLeft: leftInset, paddingRight: rightInset }]}>
          <SwapClock clock={clock} duration={duration} setMoving={setMoving} />
          <View pointerEvents="box-none" style={styles.line}>
            {/* Keep a quick second tap off the scrolling content while the icons exchange. */}
            <View pointerEvents="box-only" onStartShouldSetResponder={() => true} style={{ flex: 1, marginRight: trail }}>
              <Animated.View style={[styles.rail, rail]}>
                <Animated.View style={[styles.face, styles.anchored, face]}>
                  {glass ?
                    <GlassView colorScheme={theme === 'light' ? 'light' : 'dark'} glassEffectStyle="regular" style={styles.face} /> :
                    <View style={[styles.face, { backgroundColor: solid ? c.card : colors.base, borderColor: colors.edge, borderWidth: 1 }]} />}
                </Animated.View>
                {target.map((tab, i) => (
                  <SwapCell key={tab.href} i={i} entering={pitching} clock={clock} expanding={expanding} geometry={geometry} before={source[i]} tab={tab}
                    wasSelected={source[i]?.href === departingSelection} selected={tab.href === active} on={colors.on} off={nativeDark ? '#ffffff' : colors.off}
                    lens={nativeDark ? withAlpha(c.page, 0.77) : colors.lens} />
                ))}
              </Animated.View>
            </View>
          </View>
        </View>
      )}
    </>
  );
}

function SwapCell({ i, entering, clock, expanding, geometry, before, tab, wasSelected, selected, on, off, lens }: {
  i: number; entering: boolean; clock: SharedValue<number>; expanding: boolean; before?: ShellTab; tab: ShellTab;
  geometry: SharedValue<ReturnType<typeof pitchSwapGeometry>>;
  wasSelected: boolean; selected: boolean; on: string; off: string; lens: string;
}) {
  const motion = useDerivedValue(() => pitchSwapFrame(clock.value, i, entering, expanding));
  // Counter the parent's axis scaling so the glyph retains its shape.
  const art = useAnimatedStyle(() => {
    const { scaleX, scaleY, glyphSize } = geometry.value;
    return { transform: [{ scaleX: glyphSize / (26 * scaleX) }, { scaleY: glyphSize / (26 * scaleY) }] };
  });
  // The icon slots never move. Draw the art slightly towards the ball
  // during the fade, leaving the glass and hit targets in their own frames.
  const old = useAnimatedStyle(() => {
    const { old: k, right } = motion.value;
    const shift = -i * (4 * (1 - k) + 44 * right);
    return { opacity: k, transform: [{ translateX: shift }, { scale: 0.79 + 0.21 * k }] };
  });
  const next = useAnimatedStyle(() => {
    const { next: k, ball, settle, right } = motion.value;
    const shift = -i * (4 * (1 - k) + 44 * right);
    return {
      opacity: i === 0 ? 1 : k,
      transform: [{ translateX: shift }, { scale: i === 0 ? ball : 0.79 + 0.21 * k + 0.02 * settle }],
    };
  });
  const highlight = useAnimatedStyle(() => ({
    left: geometry.value.lensInset,
    right: geometry.value.lensInset,
    opacity: i === 0 && wasSelected && selected ? 1 :
      Math.max(wasSelected ? motion.value.previousLens : 0, selected ? motion.value.lens : 0),
    transform: [{ scale: wasSelected ? 1 : 0.94 + 0.06 * motion.value.lens }],
  }));
  return (
    <View style={styles.cell}>
      {(selected || wasSelected) && <Animated.View style={[styles.lens, { backgroundColor: lens }, highlight]} />}
      {i !== 0 && before && <Animated.View style={[styles.art, old]}>
        <Animated.View style={art}>
          <Icon name={TAB_GLYPH[before.icon] ?? 'house'} filled={wasSelected} color={wasSelected ? on : off} size={26} />
        </Animated.View>
      </Animated.View>}
      <Animated.View style={[styles.art, next]}>
        <Animated.View style={art}>
          <Icon name={TAB_GLYPH[tab.icon] ?? 'house'} filled={selected} color={selected ? on : off} size={26} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  line: { width: '100%', maxWidth: 448, height: ICON_BAR.painted, flexDirection: 'row' },
  rail: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  anchored: { transformOrigin: 'left center' },
  face: { ...StyleSheet.absoluteFill, borderRadius: 999 },
  cell: { flex: 1 },
  art: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  lens: { ...StyleSheet.absoluteFill, top: ICON_BAR.pad, bottom: ICON_BAR.pad, borderRadius: 999 },
});
