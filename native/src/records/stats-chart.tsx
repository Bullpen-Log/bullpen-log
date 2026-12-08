import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import type { Palette } from '~/lib/ui';
import { fadeIn } from '~/shell/motion';
import { niceMax, type STATS_METRICS, type StatsBucket, type StatsSeries } from './model';

type MetricSpec = (typeof STATS_METRICS)[number];

const HEIGHT = 156;
const PAD_TOP = 14;
const PAD_BOTTOM = 8;
const PRIOR_DASH = [5, 4];
const PRIOR_TICK_DASH = [2.5, 1.5];

/** 막대는 표와 같은 숫자로 — 운동 시간도 표처럼 분 단위로 반올림한 값을 그린다(합은 이미 초로 다 더했다) */
const shown = (buckets: readonly StatsBucket[], line: boolean) =>
  line ? buckets : buckets.map((b) => ({ ...b, value: b.value == null ? null : Math.round(b.value) }));

/** 꺾은선 — 빈 칸에서 끊는다 */
function linePath(buckets: readonly StatsBucket[], x: (i: number) => number, y: (v: number) => number) {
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
  return d;
}

/**
 * 통계 그래프(RECORDS-CHRISTMAS R1 · RECORDS-HOME-QUICK-ENTRY-STATS 비교) — 표와 같은 묶기를 그대로 그린다. 합계 · 횟수는 막대, 컨디션은 0~10 꺾은선.
 * 관측 없는 칸은 비워 두고(0 을 그리지 않는다), 실제 0 은 바닥에 짧은 줄. 비교를 켜면 이전 기간을 같은 칸 차례 · 같은 눈금으로 겹친다:
 * 막대는 채운 막대(선택) · 값 높이의 점선 가로 표시(이전), 선은 실선(선택) · 점선과 속 빈 점(이전) — 색만으로 가르지 않는다. 축은 하나다.
 * 숫자는 카드의 최근 칸 · 표 보기가 읽어 준다 — 그래프는 VoiceOver 에 한 장의 그림으로 요약만.
 */
export function StatsChart({ series, prior, spec, format, firstLabel, lastLabel, c }: {
  series: StatsSeries;
  /** 비교의 이전 기간(관측이 있을 때만) — 칸 수 · 차례는 series 와 같다 */
  prior: StatsSeries | null;
  spec: MetricSpec;
  format: (value: number) => string;
  firstLabel: string;
  lastLabel: string;
  c: Palette;
}) {
  const [width, setWidth] = useState(0);
  const reduceMotion = useReducedMotion();
  const line = spec.chart === 'line';
  const buckets = shown(series.buckets, line);
  const priorBuckets = prior ? shown(prior.buckets, line) : null;
  /* 두 기간이 같은 눈금 — 둘 중 큰 값에 맞춘다(컨디션은 늘 0~10) */
  const peak = Math.max(0, ...buckets.map((b) => b.value ?? 0), ...(priorBuckets ?? []).map((b) => b.value ?? 0));
  const top = line ? 10 : niceMax(peak);
  const plot = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const slot = buckets.length ? width / buckets.length : 0;
  const y = (v: number) => PAD_TOP + plot * (1 - Math.min(v, top) / top);
  const x = (i: number) => slot * i + slot / 2;
  /* 막대는 비교 중에도 한 칸에 하나(선택 기간) — 좁은 폭(30일을 폰 폭에 넣으면 칸마다 7~10pt)에서도 2pt 아래로 안 내려간다 */
  const barWidth = Math.max(2, Math.min(28, slot * 0.62));
  /* 이전 기간은 값 높이의 점선 가로 표시 — 막대보다 조금 넓게, 막대 위에 그려 채운 막대(선택)와 모양으로 갈린다(속 빈 막대는 좁으면 꽉 찬 막대처럼 보였다) */
  const tickWidth = Math.max(5, Math.min(slot * 0.92, barWidth + 10));
  const base = HEIGHT - PAD_BOTTOM;
  const bar = (b: StatsBucket, i: number, which: 'current' | 'prior') => {
    if (b.value == null) return null;
    const key = `${which}:${b.from}`;
    if (which === 'prior') {
      /* 이전 기간의 실제 0 은 바닥 바로 위 — 바닥 줄과 겹치지 않게 */
      const ty = b.value === 0 ? base - 3 : y(b.value);
      return <Line key={key} x1={x(i) - tickWidth / 2} x2={x(i) + tickWidth / 2} y1={ty} y2={ty} stroke={c.ink} strokeWidth={2.5} strokeDasharray={PRIOR_TICK_DASH} />;
    }
    const left = x(i) - barWidth / 2;
    if (b.value === 0) return <Rect key={key} x={left} y={base - 2} width={barWidth} height={2} fill={c.muted} />;
    const t = y(b.value);
    return <Rect key={key} x={left} y={t} width={barWidth} height={Math.max(2, base - t)} rx={Math.min(4, barWidth / 3)} fill={c.link} />;
  };

  const d = line ? linePath(buckets, x, y) : '';
  const pd = line && priorBuckets ? linePath(priorBuckets, x, y) : '';
  const dot = buckets.length > 40 ? 2 : 3.5;
  const totalText = (s: StatsSeries | null) => (s?.total == null ? '기록 없음' : `${series.metric === 'condition' ? '평균' : '합계'} ${format(s.total)}`);
  const spoken = `${spec.label} 그래프, ${buckets.length}칸, 선택 기간 ${totalText(series)}${prior ? `, 이전 기간 ${totalText(prior)}` : ''}. 칸별 값은 표 보기에 있어요`;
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
            <Line x1={0} x2={width} y1={base} y2={base} stroke={c.lineStrong} strokeWidth={1} />
            {line ? (
              <>
                {d ? <Path d={d} fill="none" stroke={c.link} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /> : null}
                {buckets.map((b, i) => b.value == null ? null : (
                  <Circle key={b.from} cx={x(i)} cy={y(b.value)} r={dot} fill={c.link} />
                ))}
                {pd ? <Path d={pd} fill="none" stroke={c.ink} strokeWidth={2} strokeDasharray={PRIOR_DASH} strokeLinecap="round" strokeLinejoin="round" /> : null}
                {(priorBuckets ?? []).map((b, i) => b.value == null ? null : (
                  <Circle key={`p:${b.from}`} cx={x(i)} cy={y(b.value)} r={dot + 1.5} fill="none" stroke={c.ink} strokeWidth={1.5} />
                ))}
              </>
            ) : (
              <>
                {buckets.map((b, i) => bar(b, i, 'current'))}
                {(priorBuckets ?? []).map((b, i) => bar(b, i, 'prior'))}
              </>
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
