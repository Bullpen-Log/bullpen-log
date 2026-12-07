import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import type { Palette } from '~/lib/ui';
import { fadeIn } from '~/shell/motion';
import { niceMax, type STATS_METRICS, type StatsSeries } from './model';

type MetricSpec = (typeof STATS_METRICS)[number];

const HEIGHT = 156;
const PAD_TOP = 14;
const PAD_BOTTOM = 8;


/**
 * 통계 그래프(RECORDS-CHRISTMAS R1) — 표와 같은 묶기(statsSeries)를 그대로 그린다. 합계 · 횟수는 막대, 컨디션은 0~10 꺾은선.
 * 관측 없는 칸은 비워 두고(0 을 그리지 않는다), 실제 0 은 바닥에 짧은 회색 줄. 꺾은선은 빈 칸에서 끊는다.
 * 숫자는 아래 표가 읽어 준다 — 그래프는 VoiceOver 에 한 장의 그림으로 요약만.
 */
export function StatsChart({ series, spec, format, firstLabel, lastLabel, c }: {
  series: StatsSeries;
  spec: MetricSpec;
  format: (value: number) => string;
  firstLabel: string;
  lastLabel: string;
  c: Palette;
}) {
  const [width, setWidth] = useState(0);
  const reduceMotion = useReducedMotion();
  const line = spec.chart === 'line';
  /* 막대는 표와 같은 숫자로 — 운동 시간도 표처럼 분 단위로 반올림한 값을 그린다(합은 이미 초로 다 더했다) */
  const buckets = line ? series.buckets : series.buckets.map((b) => ({ ...b, value: b.value == null ? null : Math.round(b.value) }));
  const peak = Math.max(0, ...buckets.map((b) => b.value ?? 0));
  const top = line ? 10 : niceMax(peak);
  const plot = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const slot = buckets.length ? width / buckets.length : 0;
  const y = (v: number) => PAD_TOP + plot * (1 - Math.min(v, top) / top);
  const x = (i: number) => slot * i + slot / 2;
  const barWidth = Math.max(2, Math.min(28, slot * 0.62));

  /* 꺾은선은 빈 칸에서 끊는다 */
  let d = '';
  let open = false;
  buckets.forEach((b, i) => {
    if (b.value == null) {
      open = false;
      return;
    }
    d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(b.value).toFixed(1)} `;
    open = true;
  });

  const spoken = `${spec.label} 그래프, ${buckets.length}칸, ${series.total == null ? '기록 없음' : `${series.metric === 'condition' ? '평균' : '합계'} ${format(series.total)}`}. 칸별 값은 아래 표에 있어요`;
  return (
    <Animated.View
      key={`${series.metric}:${buckets[0]?.from}:${buckets.length}:${series.size}`}
      entering={reduceMotion ? undefined : fadeIn}
      accessible
      accessibilityRole="image"
      accessibilityLabel={spoken}
      style={styles.wrap}
    >
      <View style={styles.axisTop}>
        <Text maxFontSizeMultiplier={1.4} style={[styles.axis, { color: c.muted }]}>{line ? '10' : format(top)}</Text>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: HEIGHT }}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            <Line x1={0} x2={width} y1={PAD_TOP} y2={PAD_TOP} stroke={c.line} strokeWidth={StyleSheet.hairlineWidth} strokeDasharray={[3, 4]} />
            {line ? <Line x1={0} x2={width} y1={y(5)} y2={y(5)} stroke={c.line} strokeWidth={StyleSheet.hairlineWidth} strokeDasharray={[3, 4]} /> : null}
            <Line x1={0} x2={width} y1={HEIGHT - PAD_BOTTOM} y2={HEIGHT - PAD_BOTTOM} stroke={c.lineStrong} strokeWidth={1} />
            {line ? (
              <>
                {d ? <Path d={d} fill="none" stroke={c.link} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /> : null}
                {buckets.map((b, i) => b.value == null ? null : (
                  <Circle key={b.from} cx={x(i)} cy={y(b.value)} r={buckets.length > 40 ? 2 : 3.5} fill={c.link} />
                ))}
              </>
            ) : (
              buckets.map((b, i) => {
                if (b.value == null) return null;
                if (b.value === 0) {
                  return <Rect key={b.from} x={x(i) - barWidth / 2} y={HEIGHT - PAD_BOTTOM - 2} width={barWidth} height={2} fill={c.muted} />;
                }
                const top = y(b.value);
                return <Rect key={b.from} x={x(i) - barWidth / 2} y={top} width={barWidth} height={Math.max(2, HEIGHT - PAD_BOTTOM - top)} rx={Math.min(4, barWidth / 3)} fill={c.link} />;
              })
            )}
          </Svg>
        ) : null}
      </View>
      <View style={styles.axisBottom}>
        <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.axis, { color: c.muted }]}>{firstLabel}</Text>
        {buckets.length > 1 ? <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.axis, { color: c.muted, textAlign: 'right' }]}>{lastLabel}</Text> : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  axisTop: { flexDirection: 'row' },
  axisBottom: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  axis: { fontSize: 13, fontVariant: ['tabular-nums'], flexShrink: 1 },
});
