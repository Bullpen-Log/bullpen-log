import { useEffect, useRef, useState, type ReactNode } from 'react';
import { type AccessibilityActionEvent, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { clusterMarkers, fracOf, handleAt, nearestMarker } from '~/compare/workspace-layout';
import { scrubFraction, scrubReadout } from '~/compare/ui/photo-scrub';
import { PALETTES } from '~/lib/design-tokens';

export type TimelineMarker = { key: string; t: number; label: string; kind: 'event' | 'anchor' | 'note' };
type Edge = 'start' | 'end';
type Drag = { startX: number; width: number; moved: boolean; handle: Edge | null; edgeFraction?: number; lastSeek: number };

const colors = PALETTES.navy;
const BUTTON = 44;
const PAD = 9;

/** A fixed touch target under an expanding Photos-style playback capsule. */
export function Timeline({
  value, min, max, step, disabled, label, valueText, markers, loop, loopEdit, selectedHandle,
  onStart, onSeek, onEnd, onJump, onCluster, onHandle, onHandleSelect, leading, trailing,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  label: string;
  valueText: string;
  markers: readonly TimelineMarker[];
  loop: { min: number; max: number } | null;
  loopEdit?: boolean;
  selectedHandle?: Edge | null;
  onStart: () => void;
  onSeek: (t: number) => void;
  onEnd?: (t: number) => void;
  onJump: (m: TimelineMarker) => void;
  onCluster: (ms: TimelineMarker[]) => void;
  onHandle?: (edge: Edge, t: number) => void;
  onHandleSelect?: (edge: Edge) => void;
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const [readoutTime, setReadoutTime] = useState<number | null>(null);
  const [gesture] = useState(scrubSession);
  const open = useSharedValue(0);
  const fraction = useSharedValue(fracOf(value, min, max));
  const previous = useRef(value);
  const left = leading ? BUTTON : PAD;
  const right = trailing ? BUTTON : PAD;
  const clusters = w > 0 ? clusterMarkers(markers, w, min, max) : [];
  const usable = !disabled && w > 0 && max > min;

  useEffect(() => {
    const drag = gesture.get();
    if (drag && !drag.handle) return;
    const target = fracOf(value, min, max);
    const smallForwardStep = value > previous.current && value - previous.current <= 0.2;
    fraction.set(smallForwardStep && !reduce ? withTiming(target, { duration: 85, easing: Easing.linear }) : target);
    previous.current = value;
  }, [value, min, max, fraction, reduce, gesture]);

  const expand = (active: boolean) => {
    open.set(reduce ? Number(active) : withTiming(Number(active), { duration: active ? 160 : 190, easing: Easing.out(Easing.cubic) }));
  };
  const timeFor = (g: Drag, x: number) => min + (max - min) * scrubFraction(x, g.startX, g.width, left - PAD, right - PAD, g.edgeFraction);
  const pan = Gesture.Pan().runOnJS(true).enabled(usable).maxPointers(1).minDistance(0).shouldCancelWhenOutside(false)
    .onBegin(e => {
      const handle = loopEdit ? handleAt(loop, e.x, w, min, max) : null;
      const edgeTime = handle && loop ? (handle === 'start' ? loop.min : loop.max) : null;
      const g = gesture.begin(e.x, w, handle, edgeTime != null ? fracOf(edgeTime, min, max) : undefined);
      expand(true);
      onStart();
      const t = timeFor(g, e.x);
      setReadoutTime(t);
      if (handle) onHandleSelect?.(handle);
      else {
        fraction.set(fracOf(t, min, max));
        onSeek(t);
      }
    })
    .onUpdate(e => {
      const g = gesture.move(e.x);
      if (!g || !usable || g.width !== w) return;
      const t = timeFor(g, e.x);
      if (!g.handle) fraction.set(fracOf(t, min, max));
      if (gesture.shouldSeek()) {
        setReadoutTime(t);
        if (g.handle) onHandle?.(g.handle, t);
        else onSeek(t);
      }
    })
    .onFinalize((e, success) => {
      const g = gesture.end();
      setReadoutTime(null);
      expand(false);
      if (!g) return;
      if (!success || !usable || g.width !== w) {
        fraction.set(fracOf(value, min, max));
        return;
      }
      const t = timeFor(g, e.x);
      if (g.handle) {
        if (g.moved) onHandle?.(g.handle, t);
        return;
      }
      if (!g.moved) {
        const near = nearestMarker(markers, e.x, w, min, max);
        if (near) {
          const group = clusters.find(cl => cl.includes(near)) ?? [near];
          if (group.length > 1) return onCluster(group);
          fraction.set(fracOf(near.t, min, max));
          return onJump(near);
        }
      }
      fraction.set(fracOf(t, min, max));
      onSeek(t);
      onEnd?.(t);
    });

  const onAction = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    if (!usable || (actionName !== 'increment' && actionName !== 'decrement')) return;
    const t = Math.min(max, Math.max(min, value + (actionName === 'increment' ? step : -step)));
    onStart();
    onSeek(t);
    onEnd?.(t);
  };

  const row = useAnimatedStyle(() => ({ height: BUTTON + open.value * 20 }));
  const buttons = useAnimatedStyle(() => ({ opacity: 1 - open.value }));
  const labels = useAnimatedStyle(() => ({ opacity: open.value }));
  const rail = useAnimatedStyle(() => ({
    left: left - (left - PAD) * open.value,
    right: right - (right - PAD) * open.value,
  }));
  const track = useAnimatedStyle(() => ({ height: 7 + 6 * open.value }));
  const fill = useAnimatedStyle(() => ({ width: `${fraction.value * 100}%` }));
  const lx = loop ? fracOf(loop.min, min, max) * 100 : 0;
  const rx = loop ? fracOf(loop.max, min, max) * 100 : 0;
  const text = scrubReadout(readoutTime ?? value, min, max);
  const dragging = readoutTime !== null;
  return (
    <Animated.View style={row}>
      <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[st.labels, labels]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={st.time}>{text.elapsed}</Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={st.time}>{text.remaining}</Text>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[st.lane, rail, !usable && st.disabled]}>
        <Animated.View style={[st.track, track]}>
          <Animated.View style={[st.fill, fill]} />
        </Animated.View>
        {loop && <View style={[st.loop, { left: `${lx}%`, width: `${rx - lx}%` }]} />}
        {clusters.map(cl => (
          <View key={cl.map(m => m.key).join('+')} style={[st.tick, {
            left: `${fracOf(cl[0].t, min, max) * 100}%`, height: cl.length > 1 ? 8 : 5,
            backgroundColor: cl.some(m => m.kind === 'anchor') ? colors.link : colors.muted,
          }]} />
        ))}
        {loop && loopEdit && (['start', 'end'] as const).map(edge => (
          <View key={edge} style={[st.handle, { left: `${edge === 'start' ? lx : rx}%`, backgroundColor: selectedHandle === edge ? colors.link : colors.card }]} />
        ))}
      </Animated.View>
      {leading && <Animated.View pointerEvents={dragging ? 'none' : 'auto'} style={[st.button, { left: 0 }, buttons]}>{leading}</Animated.View>}
      <GestureDetector gesture={pan}>
        <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
          accessibilityValue={{ min: Math.round(min * 100), max: Math.round(max * 100), now: Math.round(value * 100), text: valueText }}
          accessibilityState={{ disabled: !usable }}
          accessibilityActions={[{ name: 'increment', label: '한 장면 뒤로' }, { name: 'decrement', label: '한 장면 앞으로' }]}
          onAccessibilityAction={onAction} onLayout={e => setW(e.nativeEvent.layout.width)} style={[st.lane, { left, right }]} />
      </GestureDetector>
      {trailing && <Animated.View pointerEvents={dragging ? 'none' : 'auto'} style={[st.button, { right: 0 }, buttons]}>{trailing}</Animated.View>}
    </Animated.View>
  );
}

function scrubSession() {
  let current: Drag | null = null;
  return {
    get: () => current,
    begin(startX: number, width: number, handle: Edge | null, edgeFraction?: number) {
      return current = { startX, width, handle, edgeFraction, moved: false, lastSeek: Date.now() };
    },
    move(x: number) {
      if (current && Math.abs(x - current.startX) > 4) current.moved = true;
      return current;
    },
    shouldSeek() {
      const now = Date.now();
      if (!current || now - current.lastSeek < 50) return false;
      current.lastSeek = now;
      return true;
    },
    end() {
      const finished = current;
      current = null;
      return finished;
    },
  };
}

const st = StyleSheet.create({
  lane: { position: 'absolute', bottom: 0, height: BUTTON, justifyContent: 'center' },
  disabled: { opacity: 0.45 },
  track: { overflow: 'hidden', borderRadius: 10, backgroundColor: 'rgba(223,235,247,0.32)' },
  fill: { height: '100%', backgroundColor: colors.link },
  loop: { position: 'absolute', top: 15, height: 14, borderRadius: 4, borderColor: colors.link, borderWidth: 1, backgroundColor: 'rgba(125,211,252,0.22)' },
  tick: { position: 'absolute', top: 8, width: 2, marginLeft: -1, borderRadius: 1 },
  handle: { position: 'absolute', top: 12, width: 10, height: 20, marginLeft: -5, borderRadius: 4, borderWidth: 2, borderColor: colors.link },
  labels: { position: 'absolute', top: 5, left: PAD, right: PAD, flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontSize: 12, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'] },
  button: { position: 'absolute', bottom: 0, width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center' },
});
