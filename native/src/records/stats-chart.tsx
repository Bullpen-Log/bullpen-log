import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { withAlpha, type Palette } from '~/lib/ui';
import { axisLabel, mixSeries, nearestSlot, xTickIndices, yGrid, type ChartSeries, type StatsChart, type Tweenable } from './pitcher-stats';

export const PLOT_HEIGHT = 132;
const MINI_HEIGHT = 58;
const PAD_TOP = 10;
const PAD_BOTTOM = 6;
const PRIOR_DASH = [5, 4];
const AXIS_FONT = 11;
/** In-place value updates (same grid, same unit): old → new marks. */
const TWEEN_MS = 200;
/** The comparison series draws in over the unchanged axis. */
const secondIn = FadeIn.duration(165).easing(Easing.out(Easing.quad));
const ease = (t: number) => 1 - (1 - t) ** 3;

/** The plot's y for a canonical value inside one range. */
const yOf = (range: { top: number; bottom: number }, h: number) => (v: number) => {
  const span = range.top - range.bottom || 1;
  const t = (Math.min(Math.max(v, range.bottom), range.top) - range.bottom) / span;
  return PAD_TOP + (h - PAD_TOP - PAD_BOTTOM) * (1 - t);
};

/** Dots joined only between adjacent observed slots — a missing slot breaks the line. */
function linePath(values: readonly (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  let d = '';
  values.forEach((v, i) => {
    if (v == null) return;
    d += `${i > 0 && values[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
  });
  return d;
}

/**
 * Animates marks old → new for an in-place filter/period update that keeps the slot grid, unit and numeric domain (plotIdentity), so the
 * axis labels and grid (yGrid of the final series) always match the domain the marks are drawn on. The latest target always wins: a
 * retarget starts from what is on screen now. Reduce Motion and a new identity show the result immediately.
 */
function useTween(target: Tweenable, identity: string, off: boolean): Tweenable {
  const [st, setSt] = useState({ identity, from: target, to: target, t: 1, run: 0 });
  if (st.to !== target || st.identity !== identity) {
    const snap = off || st.identity !== identity;
    setSt({ identity, from: snap ? target : mixSeries(st.from, st.to, ease(st.t)), to: target, t: snap ? 1 : 0, run: snap ? st.run : st.run + 1 });
  }
  const run = st.run;
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const start = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / TWEEN_MS);
      setSt((cur) => (cur.run === run ? { ...cur, t } : cur));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [run]);
  return st.t >= 1 ? st.to : mixSeries(st.from, st.to, ease(st.t));
}

const STACK_ALPHA = [1, 0.58, 0.3];

function SeriesMarks({ s, shown, width, height, selected, prior, c }: {
  s: ChartSeries; shown: Tweenable; width: number; height: number; selected: number | null; prior?: boolean; c: Palette;
}) {
  const values = shown.values;
  const n = values.length;
  const slot = n ? width / n : 0;
  const x = (i: number) => slot * i + slot / 2;
  const y = yOf(shown, height);
  const base = height - PAD_BOTTOM;
  const dim = (i: number) => (selected != null && selected !== i ? 0.42 : 1);
  const barW = Math.max(2, Math.min(26, slot * 0.62));
  const color = prior ? c.muted : c.link;
  if (s.mark === 'strip') {
    const r = Math.max(5, Math.min(13, slot * 0.32));
    const cy = height / 2;
    return (
      <>
        {values.map((v, i) => {
          const cx = x(i);
          if (v != null && v > 0) return <Circle key={i} cx={cx} cy={cy} r={r} fill={color} opacity={dim(i)} />;
          if (v === 0) return <Circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={1.5} opacity={dim(i)} />;
          if (s.rest[i]) return <Circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={c.muted} strokeWidth={1.5} strokeDasharray={[2, 2]} opacity={dim(i)} />;
          return <Circle key={i} cx={cx} cy={cy} r={2} fill={c.lineStrong} opacity={dim(i)} />;
        })}
      </>
    );
  }
  if (s.mark === 'dot') {
    const d = linePath(values, x, y);
    const r = n > 40 ? 2.5 : 3.5;
    return (
      <>
        {d ? <Path d={d} fill="none" stroke={color} strokeWidth={prior ? 1.5 : 1.75} strokeDasharray={prior ? PRIOR_DASH : undefined} strokeLinecap="round" strokeLinejoin="round" opacity={selected != null ? 0.55 : 1} /> : null}
        {values.map((v, i) => v == null ? null : prior
          /* prior: hollow ring on a dashed line — shape, not colour alone */
          ? <Circle key={i} cx={x(i)} cy={y(v)} r={r + 1} fill="none" stroke={color} strokeWidth={1.5} opacity={dim(i)} />
          : <Circle key={i} cx={x(i)} cy={y(v)} r={selected === i ? r + 1.5 : r} fill={color} stroke={selected === i ? c.card : undefined} strokeWidth={selected === i ? 1.5 : 0} opacity={dim(i)} />)}
      </>
    );
  }
  if (prior) {
    /* prior period: a dashed level marker per slot on the same scale */
    const tick = Math.max(5, Math.min(slot * 0.92, barW + 10));
    return (
      <>
        {values.map((v, i) => {
          if (v == null) return null;
          const ty = v === 0 ? base - 3 : y(v);
          return <Line key={i} x1={x(i) - tick / 2} x2={x(i) + tick / 2} y1={ty} y2={ty} stroke={c.ink} strokeWidth={2.25} strokeDasharray={[2.5, 1.5]} opacity={dim(i) * 0.85} />;
        })}
      </>
    );
  }
  return (
    <>
      {values.map((v, i) => {
        const left = x(i) - barW / 2;
        if (v == null) {
          /* a saved rest: a short dashed floor mark — distinct from 0 (solid floor) and missing (nothing) */
          return s.rest[i] ? <Line key={i} x1={left} x2={left + barW} y1={base - 1} y2={base - 1} stroke={c.muted} strokeWidth={2} strokeDasharray={[2, 2]} opacity={dim(i)} /> : null;
        }
        if (v === 0) return <Rect key={i} x={left} y={base - 2} width={barW} height={2} fill={c.muted} opacity={dim(i)} />;
        if (s.mark === 'stack' && s.stacks) {
          const parts = s.stacks[i];
          const sum = parts[0] + parts[1] + parts[2];
          /* while values move in place the stack keeps its proportions */
          const k = sum > 0 ? v / sum : 0;
          let cum = 0;
          return parts.map((raw, j) => {
            const part = raw * k;
            if (!part) return null;
            const y0 = y(cum);
            cum += part;
            const y1 = y(cum);
            /* a 1 pt card-coloured gap between session groups — shape, not colour alone */
            const gap = cum < v - 1e-6 ? 1 : 0;
            return <Rect key={`${i}:${j}`} x={left} y={y1 + gap} width={barW} height={Math.max(1, y0 - y1 - gap)} fill={withAlpha(c.link, STACK_ALPHA[j])} opacity={dim(i)} />;
          });
        }
        const t = y(v);
        return <Rect key={i} x={left} y={t} width={barW} height={Math.max(2, base - t)} rx={Math.min(4, barW / 3)} fill={color} opacity={dim(i)} />;
      })}
    </>
  );
}

/** One plot: grid, selected rule, the primary marks; an overlaid comparison series draws in on its own layer over the same axis. */
function Plot({ series, shown, prior, height, width, gutter, selected, reduceMotion, c }: {
  series: ChartSeries; shown: Tweenable; prior: ChartSeries | null; height: number; width: number; gutter: number; selected: number | null; reduceMotion: boolean; c: Palette;
}) {
  const n = series.values.length;
  const slot = n ? width / n : 0;
  const guideX = selected != null ? slot * selected + slot / 2 : null;
  const grid = yGrid(series);
  const y = yOf(shown, height);
  return (
    <View style={{ height, flexDirection: 'row' }}>
      <View style={{ width, height }}>
        <Svg width={width} height={height}>
          {grid.lines.map((g, k) => (
            <Line key={k} x1={0} x2={width} y1={y(g)} y2={y(g)} stroke={k === 0 ? c.lineStrong : c.line}
              strokeWidth={k === 0 ? 1 : StyleSheet.hairlineWidth} strokeDasharray={k === 0 ? undefined : [3, 4]} />
          ))}
          {guideX != null ? <Line x1={guideX} x2={guideX} y1={2} y2={height - 2} stroke={c.ink} strokeOpacity={0.5} strokeWidth={1} /> : null}
          <SeriesMarks s={series} shown={shown} width={width} height={height} selected={selected} c={c} />
        </Svg>
        {prior ? (
          <Animated.View entering={reduceMotion ? undefined : secondIn} pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={width} height={height}>
              <SeriesMarks s={prior} shown={{ values: prior.values, top: shown.top, bottom: shown.bottom }} width={width} height={height} selected={selected} prior c={c} />
            </Svg>
          </Animated.View>
        ) : null}
      </View>
      {gutter > 0 && grid.lines.length ? (
        <View style={{ width: gutter, height }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.yLabel, { top: Math.max(0, PAD_TOP - 8), color: c.muted }]}>{grid.top}</Text>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.yLabel, { top: height - PAD_BOTTOM - 15, color: c.muted }]}>{grid.bottom}</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Records › 통계 plot. One plot (with the prior period overlaid) or two vertically aligned mini plots with independent scales sharing one
 * time axis and one cursor. Tap or drag horizontally to select the nearest slot (release keeps it, tapping the same slot clears it);
 * vertical movement is left to scrolling. One selection haptic per changed slot. VoiceOver: adjustable — swipe up/down moves the selection
 * and reads the same readout the screen shows.
 */
export function StatsPlot({ chart, identity, selected, onSelect, c }: {
  chart: StatsChart; identity: string; selected: number | null; onSelect: (i: number | null) => void; c: Palette;
}) {
  const [box, setBox] = useState(0);
  const { fontScale } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const n = chart.slots.length;
  const strip = chart.primary.mark === 'strip';
  const gutter = strip ? 0 : Math.ceil(50 * Math.min(Math.max(fontScale, 1), 1.3));
  const width = Math.max(0, box - gutter);
  const pair = chart.layout === 'pair' && chart.secondary ? chart.secondary : null;
  const pairSeries = useMemo(() => (pair ? { ...pair, mark: pair.mark === 'stack' ? 'bar' as const : pair.mark } : null), [pair]);

  const primaryTarget = useMemo<Tweenable>(() => ({ values: chart.primary.values, top: chart.primary.top, bottom: chart.primary.bottom }), [chart.primary]);
  const pairTarget = useMemo<Tweenable>(() => (pair ? { values: pair.values, top: pair.top, bottom: pair.bottom } : { values: [], top: 1, bottom: 0 }), [pair]);
  const shown = useTween(primaryTarget, identity, !!reduceMotion);
  const pairShown = useTween(pairTarget, identity, !!reduceMotion);

  /* one haptic per changed slot, even when several touch events arrive before the next render */
  const last = useSharedValue(selected ?? -1);
  useEffect(() => { last.set(selected ?? -1); }, [selected, last]);
  const pick = (x: number, toggle: boolean) => {
    const i = nearestSlot(Math.min(x, width - 1), width, n);
    if (i < 0) return;
    if (toggle && i === last.get()) {
      last.set(-1);
      onSelect(null);
      return;
    }
    if (i !== last.get()) {
      last.set(i);
      void Haptics.selectionAsync().catch(() => undefined);
      onSelect(i);
    }
  };
  const pan = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-12, 12])
    .onStart((e) => pick(e.x, false)).onUpdate((e) => pick(e.x, false));
  const tap = Gesture.Tap().runOnJS(true).maxDistance(8).onEnd((e, done) => { if (done) pick(e.x, true); });
  const gesture = Gesture.Race(pan, tap);

  const heights = pair ? [MINI_HEIGHT, MINI_HEIGHT] : [PLOT_HEIGHT];
  const move = (d: number) => {
    const next = selected == null ? (d > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, selected + d));
    onSelect(next);
  };
  /* 3–4 x labels when the width allows, both endpoints always, two at the largest text sizes */
  const maxTicks = fontScale >= 1.6 ? 2 : Math.max(2, Math.min(4, Math.floor(width / (64 * Math.min(fontScale, 1.3)))));
  const ticks = width > 0 ? xTickIndices(n, maxTicks) : [];
  const slotW = n ? width / n : 0;
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={chart.spoken}
      accessibilityValue={{ text: selected != null ? chart.readout(selected).spoken : '선택한 칸 없음' }}
      accessibilityActions={[{ name: 'increment', label: '다음 칸' }, { name: 'decrement', label: '이전 칸' }]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.wrap}
    >
      <GestureDetector gesture={gesture}>
        <View collapsable={false} onLayout={(e) => setBox(e.nativeEvent.layout.width)} style={styles.plots}>
          {width > 0 ? (
            <>
              {pair ? (
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.seriesLabel, { color: c.muted }]}>{chart.primary.label}</Text>
              ) : null}
              <Plot series={chart.primary} shown={shown} prior={chart.layout === 'overlay' ? chart.secondary : null} height={heights[0]} width={width} gutter={gutter} selected={selected} reduceMotion={!!reduceMotion} c={c} />
              {pairSeries ? (
                <>
                  <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.seriesLabel, { color: c.muted }]}>{pairSeries.label}</Text>
                  <Plot series={pairSeries} shown={pairShown} prior={null} height={heights[1]} width={width} gutter={gutter} selected={selected} reduceMotion={!!reduceMotion} c={c} />
                </>
              ) : null}
            </>
          ) : <View style={{ height: heights.reduce((a, b) => a + b + (pair ? 18 : 0), 0) }} />}
        </View>
      </GestureDetector>
      <View style={[styles.axisBottom, { width: width || undefined }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {ticks.map((i, k) => {
          const edge = k === 0 ? 'left' : k === ticks.length - 1 ? 'right' : 'center';
          const center = slotW * i + slotW / 2;
          const pos = edge === 'left' ? { left: 0 } : edge === 'right' ? { right: 0 } : { left: center - 40 };
          return (
            <Text key={i} maxFontSizeMultiplier={1.3} numberOfLines={1}
              style={[styles.axis, styles.tick, pos, { color: c.muted, textAlign: edge, width: edge === 'center' ? 80 : undefined }]}>
              {axisLabel(chart.slots[i], chart.size)}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  plots: { gap: 2 },
  seriesLabel: { fontSize: AXIS_FONT, marginTop: 2 },
  yLabel: { position: 'absolute', left: 6, right: 0, fontSize: AXIS_FONT, fontVariant: ['tabular-nums'] },
  axisBottom: { height: 18, position: 'relative' },
  axis: { fontSize: 12, fontVariant: ['tabular-nums'] },
  tick: { position: 'absolute', top: 0 },
});
