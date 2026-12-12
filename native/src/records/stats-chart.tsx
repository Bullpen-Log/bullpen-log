import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { axisLabel, mixSeries, nearestSlot, xTickIndices, yGrid, type ChartSeries, type StatsChart, type Tweenable } from './pitcher-stats';

export const PLOT_HEIGHT = 132;
const MINI_HEIGHT = 58;
const PAD_TOP = 10;
const PAD_BOTTOM = 6;
const PRIOR_DASH = [5, 4];
const AXIS_FONT = 11;
const stripCenter = (height: number, previous: boolean) => height * (previous ? 0.25 : 0.75) - 7;
/** In-place value updates (same grid, same unit): old → new marks. */
const TWEEN_MS = 200;
/** The comparison series draws in over the unchanged axis. */
const secondIn = FadeIn.duration(165).easing(Easing.out(Easing.quad));
const ease = (t: number) => 1 - (1 - t) ** 3;

/** The plot's y for a canonical value inside one range. */
const topInset = (s: ChartSeries) => s.mark === 'bar' && s.unit === '회' ? 17 : PAD_TOP;
const yOf = (range: { top: number; bottom: number }, h: number, pad: number) => (v: number) => {
  const span = range.top - range.bottom || 1;
  const t = (Math.min(Math.max(v, range.bottom), range.top) - range.bottom) / span;
  return pad + (h - pad - PAD_BOTTOM) * (1 - t);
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

function SeriesMarks({ s, shown, width, height, selected, prior, comparing, c }: {
  s: ChartSeries; shown: Tweenable; width: number; height: number; selected: number | null; prior?: boolean; comparing: boolean; c: Palette;
}) {
  const values = shown.values;
  const n = values.length;
  const slot = n ? width / n : 0;
  const x = (i: number) => slot * i + slot / 2;
  const y = yOf(shown, height, topInset(s));
  const base = height - PAD_BOTTOM;
  const dim = (i: number) => (selected != null && selected !== i ? 0.42 : 1);
  const barW = comparing ? Math.min(17, slot * 0.31) : Math.min(26, slot * 0.62);
  const offset = comparing ? (prior ? -1 : 1) * (barW / 2 + Math.min(1.5, slot * 0.05)) : 0;
  const color = prior ? c.muted : c.link;
  if (s.mark === 'strip') {
    const r = Math.min(11, slot * 0.32);
    const cy = comparing ? stripCenter(height, !!prior) : height / 2;
    return (
      <>
        {values.map((v, i) => {
          const cx = x(i);
          if (v != null && v > 0) return (
            <G key={i} opacity={dim(i)}>
              <Rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} rx={r * 0.55} fill={color} />
              <Path d={`M${cx - r * 0.46} ${cy}l${r * 0.32} ${r * 0.32}l${r * 0.6} ${-r * 0.65}`}
                fill="none" stroke={c.card} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </G>
          );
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
  return (
    <>
      {values.map((v, i) => {
        const center = x(i) + offset;
        const left = center - barW / 2;
        if (v == null) {
          /* a saved rest: a short dashed floor mark — distinct from 0 (solid floor) and missing (nothing) */
          return s.rest[i] ? <Line key={i} x1={left} x2={left + barW} y1={base - 1} y2={base - 1} stroke={c.muted} strokeWidth={2} strokeDasharray={[2, 2]} opacity={dim(i)} /> : null;
        }
        if (v === 0) return <Rect key={i} x={left} y={base - 2} width={barW} height={2} fill={color} opacity={dim(i)} />;
        if (!comparing && s.mark === 'stack' && s.stacks) {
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
        const bar = <Rect key={i} x={left} y={t} width={barW} height={Math.max(2, base - t)} rx={Math.min(4, barW / 3)} fill={color} opacity={dim(i)} />;
        // Session counts over the bars when there is room. Never label a tween as a recorded count.
        if (s.unit !== '회' || s.values[i] !== v || String(v).length * 7 > barW) return bar;
        return (
          <G key={i}>
            {bar}
            <SvgText textAnchor="middle" x={center} y={t - 4} fill={color} fontSize={AXIS_FONT} fontWeight="600" opacity={dim(i)}>{String(v)}</SvgText>
          </G>
        );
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
  const y = yOf(shown, height, topInset(series));
  return (
    <View style={{ height, flexDirection: 'row' }}>
      <View style={{ width, height }}>
        <Svg width={width} height={height}>
          {grid.lines.map((g, k) => (
            <Line key={k} x1={0} x2={width} y1={y(g)} y2={y(g)} stroke={k === 0 ? c.lineStrong : c.line}
              strokeWidth={k === 0 ? 1 : StyleSheet.hairlineWidth} strokeDasharray={k === 0 ? undefined : [3, 4]} />
          ))}
          {guideX != null ? <Line x1={guideX} x2={guideX} y1={2} y2={height - 2} stroke={c.ink} strokeOpacity={0.5} strokeWidth={1} /> : null}
          <SeriesMarks s={series} shown={shown} width={width} height={height} selected={selected} comparing={!!prior} c={c} />
        </Svg>
        {prior ? (
          <Animated.View entering={reduceMotion ? undefined : secondIn} pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={width} height={height}>
              <SeriesMarks s={prior} shown={{ values: prior.values, top: shown.top, bottom: shown.bottom }} width={width} height={height} selected={selected} comparing prior c={c} />
            </Svg>
          </Animated.View>
        ) : null}
      </View>
      {gutter > 0 && grid.lines.length ? (
        <View style={{ width: gutter, height }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={[styles.yLabel, { top: topInset(series) - 8, color: c.muted }]}>{grid.top}</Text>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={[styles.yLabel, { top: height - PAD_BOTTOM - 15, color: c.muted }]}>{grid.bottom}</Text>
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
export function StatsPlot({ chart, identity, selected, onSelect, routineLabels, onRoutineSelect, c }: {
  chart: StatsChart; identity: string; selected: number | null; onSelect: (i: number | null) => void; c: Palette;
  /** Same dates, two activities. First label is the secondary series, second is the primary. */
  routineLabels?: readonly [string, string];
  onRoutineSelect?: (series: 'primary' | 'secondary') => void;
}) {
  const [box, setBox] = useState(0);
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const n = chart.slots.length;
  const strip = chart.primary.mark === 'strip';
  const second = chart.layout === 'overlay' ? chart.secondary : null;
  const overlay = second && (routineLabels || second.values.some((v) => v != null) || second.rest.some(Boolean)) ? second : null;
  const priorDates = overlay && !routineLabels ? chart.priorSlots : null;
  const axisScale = Math.min(Math.max(fontScale, 1), 1.3);
  const gutter = strip && !overlay ? 0 : Math.ceil((routineLabels ? 56 : 50) * axisScale);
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

  // Reserve both date rows above the floating tab bar on short phones. Keep the activity rows full height.
  const shortComparison = windowHeight <= 720 && chart.secondaryKind === 'prior' && !strip;
  const plotHeight = shortComparison ? (fontScale >= 1.25 ? 88 : 108) : PLOT_HEIGHT;
  const heights = pair ? [MINI_HEIGHT, MINI_HEIGHT] : [plotHeight];
  const move = (d: number) => {
    const next = selected == null ? (d > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, selected + d));
    onSelect(next);
  };
  /* Both periods use exactly the same tick positions. Thin both rows together on compact screens. */
  const slotW = n ? width / n : 0;
  const tickW = Math.min(width, Math.ceil(36 * axisScale));
  const maxTicks = slotW >= tickW ? Math.min(n, 7) : Math.min(4, Math.floor(width / (tickW * 1.5)), Math.ceil(n / 2));
  const ticks = width > 0 ? xTickIndices(n, maxTicks) : [];
  const rowHeight = Math.ceil(16 * axisScale);
  // Two shifted month buckets can start in the same month. Use M.D on both rows.
  const axisSize = priorDates && chart.size === 'month' ? 'day' : chart.size;
  const axisRow = (slots: StatsChart['slots'], previous: boolean) => {
    const color = previous || !priorDates ? c.muted : c.link;
    const label = previous ? '직전' : '선택';
    const rowTop = stripCenter(PLOT_HEIGHT, previous) + 15;
    return (
      <View style={[{ height: rowHeight }, strip && priorDates ? { position: 'absolute', left: 0, right: 0, top: rowTop } : null]}>
        {ticks.map((i) => {
          const slot = slots[i];
          const left = Math.max(0, Math.min(width - tickW, slotW * (i + 0.5) - tickW / 2));
          return (
            <Text key={i} maxFontSizeMultiplier={1.3} numberOfLines={1}
              style={[styles.tick, { left, width: tickW, color: selected === i ? c.ink : color, fontWeight: selected === i ? '700' : '400' }]}>
              {axisLabel(chart.grouped ? { from: slot.to } : slot, axisSize)}
            </Text>
          );
        })}
        {priorDates ? (
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.yLabel, { left: width + 6, color }]}>{label}</Text>
        ) : null}
      </View>
    );
  };
  const plot = (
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
              <Plot series={chart.primary} shown={shown} prior={overlay} height={heights[0]} width={width} gutter={gutter} selected={selected} reduceMotion={!!reduceMotion} c={c} />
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
      <View pointerEvents="none" style={strip && priorDates ? StyleSheet.absoluteFill : null} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {priorDates ? axisRow(priorDates, true) : null}
        {axisRow(chart.slots, false)}
      </View>
    </View>
  );
  if (!routineLabels || !overlay || !strip) return plot;
  // Keep each routine shortcut outside the adjustable graph's VoiceOver group and gesture detector.
  return (
    <View>
      {plot}
      {routineLabels.map((label, i) => {
        const color = i ? c.link : c.muted;
        const style = [styles.routine, { width: gutter, top: stripCenter(PLOT_HEIGHT, !i) - 22 }];
        const title = <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ color, fontSize: 12, fontWeight: '600' }}>{label}</Text>;
        if (!onRoutineSelect) return <View key={label} style={style}>{title}</View>;
        return (
          <Press key={label} select accessibilityRole="button" accessibilityLabel={`${label} 직전 기간 비교`}
            onPress={() => onRoutineSelect(i ? 'primary' : 'secondary')} style={style}>
            {title}
            <Icon name="chevron-right" size={12} color={color} />
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  plots: { gap: 2 },
  routine: { position: 'absolute', right: 0, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  seriesLabel: { fontSize: AXIS_FONT, marginTop: 2 },
  yLabel: { position: 'absolute', left: 6, right: 0, fontSize: AXIS_FONT, fontVariant: ['tabular-nums'] },
  tick: { position: 'absolute', top: 0, fontSize: AXIS_FONT, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
