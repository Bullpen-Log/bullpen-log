import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { withAlpha, type Palette } from '~/lib/ui';
import { axisLabel, nearestSlot, type ChartSeries, type StatsChart } from './pitcher-stats';

export const PLOT_HEIGHT = 132;
const MINI_HEIGHT = 58;
const PAD_TOP = 10;
const PAD_BOTTOM = 6;
const PRIOR_DASH = [5, 4];

/** The plot's y for a canonical value inside one series' range. */
const yOf = (s: ChartSeries, h: number) => (v: number) => {
  const span = s.top - s.bottom || 1;
  const t = (Math.min(Math.max(v, s.bottom), s.top) - s.bottom) / span;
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

const STACK_ALPHA = [1, 0.58, 0.3];

function SeriesMarks({ s, width, height, selected, prior, c }: { s: ChartSeries; width: number; height: number; selected: number | null; prior?: boolean; c: Palette }) {
  const n = s.values.length;
  const slot = n ? width / n : 0;
  const x = (i: number) => slot * i + slot / 2;
  const y = yOf(s, height);
  const base = height - PAD_BOTTOM;
  const dim = (i: number) => (selected != null && selected !== i ? 0.42 : 1);
  const barW = Math.max(2, Math.min(26, slot * 0.62));
  const color = prior ? c.muted : c.link;
  if (s.mark === 'strip') {
    const r = Math.max(5, Math.min(13, slot * 0.32));
    const cy = height / 2;
    return (
      <>
        {s.values.map((v, i) => {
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
    const d = linePath(s.values, x, y);
    const r = n > 40 ? 2.5 : 3.5;
    return (
      <>
        {d ? <Path d={d} fill="none" stroke={color} strokeWidth={prior ? 1.5 : 1.75} strokeDasharray={prior ? PRIOR_DASH : undefined} strokeLinecap="round" strokeLinejoin="round" opacity={selected != null ? 0.55 : 1} /> : null}
        {s.values.map((v, i) => v == null ? null : prior
          ? <Circle key={i} cx={x(i)} cy={y(v)} r={r + 1} fill="none" stroke={color} strokeWidth={1.5} opacity={dim(i)} />
          : <Circle key={i} cx={x(i)} cy={y(v)} r={selected === i ? r + 1.5 : r} fill={color} opacity={dim(i)} />)}
      </>
    );
  }
  if (prior) {
    /* prior period: a dashed level marker per slot on the same scale — shape, not only colour */
    const tick = Math.max(5, Math.min(slot * 0.92, barW + 10));
    return (
      <>
        {s.values.map((v, i) => {
          if (v == null) return null;
          const ty = v === 0 ? base - 3 : y(v);
          return <Line key={i} x1={x(i) - tick / 2} x2={x(i) + tick / 2} y1={ty} y2={ty} stroke={c.ink} strokeWidth={2.25} strokeDasharray={[2.5, 1.5]} opacity={dim(i) * 0.85} />;
        })}
      </>
    );
  }
  return (
    <>
      {s.values.map((v, i) => {
        const left = x(i) - barW / 2;
        if (v == null) {
          return s.rest[i] ? <Rect key={i} x={left} y={base - 2} width={barW} height={2} fill={c.muted} opacity={dim(i) * 0.6} /> : null;
        }
        if (v === 0) return <Rect key={i} x={left} y={base - 2} width={barW} height={2} fill={c.muted} opacity={dim(i)} />;
        if (s.mark === 'stack' && s.stacks) {
          let cum = 0;
          return s.stacks[i].map((part, k) => {
            if (!part) return null;
            const y0 = y(cum);
            cum += part;
            const y1 = y(cum);
            /* a 1 pt page-coloured gap between session groups — shape, not colour alone */
            const gap = cum < v ? 1 : 0;
            return <Rect key={`${i}:${k}`} x={left} y={y1 + gap} width={barW} height={Math.max(1, y0 - y1 - gap)} fill={withAlpha(c.link, STACK_ALPHA[k])} opacity={dim(i)} />;
          });
        }
        const t = y(v);
        return <Rect key={i} x={left} y={t} width={barW} height={Math.max(2, base - t)} rx={Math.min(4, barW / 3)} fill={color} opacity={dim(i)} />;
      })}
    </>
  );
}

function Plot({ series, prior, height, width, selected, c }: { series: ChartSeries; prior: ChartSeries | null; height: number; width: number; selected: number | null; c: Palette }) {
  const n = series.values.length;
  const slot = n ? width / n : 0;
  const guideX = selected != null ? slot * selected + slot / 2 : null;
  return (
    <Svg width={width} height={height}>
      {series.mark !== 'strip' ? (
        <>
          <Line x1={0} x2={width} y1={PAD_TOP} y2={PAD_TOP} stroke={c.line} strokeWidth={StyleSheet.hairlineWidth} strokeDasharray={[3, 4]} />
          <Line x1={0} x2={width} y1={height - PAD_BOTTOM} y2={height - PAD_BOTTOM} stroke={c.lineStrong} strokeWidth={1} />
        </>
      ) : null}
      {guideX != null ? <Line x1={guideX} x2={guideX} y1={2} y2={height - 2} stroke={c.lineStrong} strokeWidth={1} /> : null}
      <SeriesMarks s={series} width={width} height={height} selected={selected} c={c} />
      {prior ? <SeriesMarks s={prior} width={width} height={height} selected={selected} prior c={c} /> : null}
    </Svg>
  );
}

/**
 * Records › 통계 plot. One plot (with the prior period overlaid) or two vertically aligned mini plots sharing one time axis and cursor.
 * Tap or drag horizontally to select the nearest slot; vertical movement is left to scrolling / pull-to-refresh. One light haptic per
 * changed slot. VoiceOver: adjustable — swipe up/down moves the selection and reads the same readout the screen shows.
 */
export function StatsPlot({ chart, selected, onSelect, c }: { chart: StatsChart; selected: number | null; onSelect: (i: number | null) => void; c: Palette }) {
  const [width, setWidth] = useState(0);
  const n = chart.slots.length;
  const pick = (x: number, toggle: boolean) => {
    const i = nearestSlot(x, width, n);
    if (i < 0) return;
    if (toggle && i === selected) {
      onSelect(null);
      return;
    }
    if (i !== selected) {
      void Haptics.selectionAsync().catch(() => undefined);
      onSelect(i);
    }
  };
  const pan = Gesture.Pan().runOnJS(true).activeOffsetX([-6, 6]).failOffsetY([-12, 12])
    .onStart((e) => pick(e.x, false)).onUpdate((e) => pick(e.x, false));
  const tap = Gesture.Tap().runOnJS(true).maxDistance(8).onEnd((e, done) => { if (done) pick(e.x, true); });
  const gesture = Gesture.Race(pan, tap);

  const pair = chart.layout === 'pair' && chart.secondary;
  const heights = pair ? [MINI_HEIGHT, MINI_HEIGHT] : [PLOT_HEIGHT];
  const move = (d: number) => {
    const next = selected == null ? (d > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, selected + d));
    onSelect(next);
  };
  const first = chart.slots[0];
  const lastSlot = chart.slots[n - 1];
  const unitLabel = (s: ChartSeries) => (s.mark === 'strip' ? null : s.format(s.top));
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
        <View collapsable={false} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.plots}>
          {width > 0 ? (
            <>
              <View>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.axis, styles.top, { color: c.muted }]}>
                  {pair ? `${chart.primary.label} · ${unitLabel(chart.primary) ?? ''}` : unitLabel(chart.primary)}
                </Text>
                <Plot series={chart.primary} prior={chart.layout === 'overlay' ? chart.secondary : null} height={heights[0]} width={width} selected={selected} c={c} />
              </View>
              {pair && chart.secondary ? (
                <View>
                  <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.axis, styles.top, { color: c.muted }]}>
                    {`${chart.secondary.label} · ${unitLabel(chart.secondary) ?? ''}`}
                  </Text>
                  <Plot series={{ ...chart.secondary, mark: chart.secondary.mark === 'stack' ? 'bar' : chart.secondary.mark }} prior={null} height={heights[1]} width={width} selected={selected} c={c} />
                </View>
              ) : null}
            </>
          ) : <View style={{ height: heights.reduce((a, b) => a + b + 16, 0) }} />}
        </View>
      </GestureDetector>
      <View style={styles.axisBottom} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.axis, { color: c.muted }]}>{first ? axisLabel(first, chart.size) : ''}</Text>
        {n > 1 ? <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.axis, { color: c.muted, textAlign: 'right' }]}>{axisLabel(lastSlot, chart.size)}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  plots: { gap: 4 },
  top: { marginBottom: 1 },
  axisBottom: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  axis: { fontSize: 13, fontVariant: ['tabular-nums'], flexShrink: 1 },
});
