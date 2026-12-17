import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { bodyPartScale, bodyPartSets, bodyPartShade, type PartExercise, type PartRow } from '@/lib/records/body-part-sets';
import { RADIUS, TYPE, type Palette } from '~/lib/ui';
import { CoachGlassPair } from '~/coach/coach-glass';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { GlassPress } from '~/shell/glass-press';
import { SetBody } from '~/training/load-body';
import { changeMetric, metricId, metricMenu, metricTitle, type MetricId } from './compare-view';
import { openExerciseDetail } from './exercise-sheet';
import { rs } from '~/training/record-ui';
import { korDay, periodLabel, rangeDays, recordsRange, type RecordsPeriod } from './model';
import { groupOf, type Companion, type StatsChoice } from './pitcher-stats';
import { StatsPicker } from './stats-picker';
import type { ExerciseState } from './stats';

/**
 * 기록 탭 › 통계 › 부위별 세트(2026-12-17, 시안 .claude/shots/records-hevy-v5.png).
 * 셈은 lib/records/body-part-sets.ts — 세트 하나는 그 운동의 주동 부위에 1(훈련 부하 근육 분류), 보조는 펼친 내역에만, 전체는 고유 세트 수.
 * 모양은 통계의 다른 지표와 같은 카드 하나(지표 고르개 · 비교 → 합계 · 몸 그림 → 부위 줄). 숫자 칸은 트레이닝 기록 상세의 rs.num.
 * 숫자 · 막대 · 그림으로만 말한다 — 많다 · 적다 평가 글을 쓰지 않는다. 진하기 · 막대 눈금은 기간마다 같다. 범위가 잘렸으면 합계 · 비교를 확정하지 않는다.
 */
export function BodyPartsCard({ today, period, choice, onChoice, compare, onCompare, exercise, priorExercise, onExerciseRetry, exercisesAvailable, c }: {
  today: string;
  period: RecordsPeriod;
  choice: StatsChoice;
  onChoice: (next: StatsChoice) => void;
  compare: Companion | null;
  onCompare: (next: Companion | null) => void;
  exercise: ExerciseState;
  priorExercise: ExerciseState;
  onExerciseRetry: () => void;
  exercisesAvailable: boolean;
  c: Palette;
}) {
  const { fontScale } = useWindowDimensions();
  const range = recordsRange(period, today);
  const days = rangeDays(range);
  const comparing = compare === 'prior';
  const now = useMemo(() => bodyPartSets(exercise.data), [exercise.data]);
  const before = useMemo(() => (comparing ? bodyPartSets(priorExercise.data) : null), [comparing, priorExercise.data]);
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (key: string) => setOpen((o) => (o === key ? null : key));
  const loading = exercise.loading || (!exercise.data && !exercise.error && !exercise.closed);
  const label = periodLabel(period, today);
  const dates = typeof period === 'string' ? `${korDay(range.from)} – ${korDay(range.to)}` : null;
  /* 직전 기간 — 받는 중 · 못 받음 · 볼 수 없음 · 일부만 · 다 받음을 가른다(못 받았는데 계속 돌던 것 · 코덱스 검토 5) */
  const prior: 'off' | 'loading' | 'error' | 'closed' | 'partial' | 'ready' = !comparing
    ? 'off'
    : priorExercise.closed
      ? 'closed'
      : priorExercise.error && !priorExercise.data
        ? 'error'
        : priorExercise.loading || !priorExercise.data
          ? 'loading'
          : now.partial || before?.partial
            ? 'partial'
            : 'ready';
  /* 그림은 화면을 차지하지 않을 만큼 — 큰 글자에서는 목록이 먼저 */
  const figure = fontScale >= 1.35 ? 0 : 150;
  /*
   * 운동마다 부위(groups)가 와야 나눌 수 있다. 옛 서버는 이 칸을 보내지 않아 모든 세트가 '분류 안 됨'으로 보였다(시뮬레이터 점검 — 앱 화면이
   * 서버보다 먼저 바뀐 때). 칸 자체가 없으면 나누지 않고 알린다. 빈 배열(분류 없는 사용자 운동)은 그대로 '분류 안 됨'
   */
  const partsKnown = !exercise.data?.exercises.length || exercise.data.exercises.some((e) => Array.isArray(e.groups));
  /* 비교 단추는 쓸 수 있을 때만 — 이번 기간을 못 받았거나 볼 수 없으면 숨긴다 */
  const canCompare = !exercise.closed && !!exercise.data && partsKnown;

  let content: React.ReactNode;
  if (exercise.closed) {
    content = <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.center, { color: c.muted }]}>트레이닝 첫 설정 뒤 볼 수 있어요</Text>;
  } else if (exercise.error && !exercise.data) {
    content = (
      <GlassPress c={c} accessibilityRole="button" accessibilityLabel="운동 기록 다시 불러오기" onPress={onExerciseRetry} radius={14} style={styles.state}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>기록을 불러오지 못했어요</Text>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다시 시도</Text>
      </GlassPress>
    );
  } else if (loading) {
    content = <ActivityIndicator accessibilityLabel="운동 기록 불러오는 중" color={c.link} style={styles.state} />;
  } else if (!partsKnown) {
    content = (
      <GlassPress c={c} accessibilityRole="button" accessibilityLabel="부위 정보 다시 불러오기" onPress={onExerciseRetry} radius={14} style={styles.state}>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>부위 정보를 불러오지 못했어요</Text>
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다시 시도</Text>
      </GlassPress>
    );
  } else if (prior === 'ready' && before && (now.total || before.total)) {
    /* 이번이 0 이어도 직전에 기록이 있으면 견준다 */
    content = (
      <>
        <View style={styles.pair} accessible accessibilityLabel={`${label} ${now.total}세트, 직전 ${days}일 ${before.total}세트`}>
          <Total dot={c.link} label={label} n={now.total} c={c} />
          <Total dot={c.lineStrong} label={`직전 ${days}일`} n={before.total} dim c={c} />
        </View>
        <CompareList now={now.rows} before={before.rows} loose={[now.unclassified.sets, before.unclassified.sets]} c={c} />
      </>
    );
  } else if (!now.total) {
    content = <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.center, { color: c.muted }]}>이 기간에 기록한 운동이 없어요</Text>;
  } else {
    content = (
      <>
        <View style={styles.heroRow}>
          <View style={styles.heroText} accessible accessibilityLabel={`${label}${now.partial ? ', 일부 기록만 표시' : `, ${now.total}세트`}`}>
            {now.partial ? (
              <Text maxFontSizeMultiplier={1.5} style={[rs.body, { color: c.ink, fontWeight: '700' }]}>일부 기록만 표시</Text>
            ) : (
              <Text maxFontSizeMultiplier={1.4} style={[rs.num, { color: c.ink }]}>
                {now.total}
                <Text style={[rs.small, { fontWeight: '600' }]}> 세트</Text>
              </Text>
            )}
            <Text maxFontSizeMultiplier={1.5} style={[rs.tiny, { color: c.muted }]}>{dates ?? label}</Text>
          </View>
          {/* 진하기는 주당 세트 — 기간이 길어도 모든 부위가 같은 색으로 차지 않게 */}
          {figure ? (
            <View style={{ width: figure }}>
              <SetBody maxWidth={figure} parts={now.rows.map((r) => ({ name: r.part, opacity: bodyPartShade((r.sets * 7) / days) }))} />
            </View>
          ) : null}
        </View>
        {prior === 'error' || prior === 'closed' || prior === 'partial' ? (
          <GlassPress c={c} accessibilityRole="button" disabled={prior !== 'error'} onPress={onExerciseRetry} radius={14} style={styles.notice}>
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.ink }]}>
              {prior === 'error' ? '직전 기간을 불러오지 못했어요' : prior === 'partial' ? '일부 기록만 있어 견주지 않아요' : '직전 기간은 볼 수 없어요'}
            </Text>
            {prior === 'error' ? <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다시 시도</Text> : null}
          </GlassPress>
        ) : prior === 'loading' ? (
          <ActivityIndicator accessibilityLabel="직전 기간 불러오는 중" color={c.link} />
        ) : null}
        <PartList data={now} open={open} onToggle={toggle} c={c} />
      </>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={styles.tool}>
        <StatsPicker<MetricId> title="지표" label={metricTitle(metricId(choice))} selected={metricId(choice)} groups={metricMenu(exercisesAvailable)}
          initialGroup={groupOf(choice.metric)} onSelect={(id) => onChoice(changeMetric(choice, id))} c={c} />
        {canCompare ? (
          <CoachGlassPair clear c={c} size="compact">
            <Press accessibilityRole="button" accessibilityLabel={comparing ? `직전 ${days}일 비교 해제` : '비교'}
              accessibilityHint={comparing ? '선택한 기간만 보기' : `직전 ${days}일과 부위별 세트 비교`} accessibilityState={{ selected: comparing }}
              onPress={() => onCompare(comparing ? null : 'prior')} style={styles.compare}>
              <Text maxFontSizeMultiplier={1.35} style={[TYPE.buttonCompact, { color: comparing ? c.link : c.ink }]}>{comparing ? `직전 ${days}일 ×` : '비교'}</Text>
            </Press>
          </CoachGlassPair>
        ) : null}
      </View>
      {content}
    </View>
  );
}

type Data = ReturnType<typeof bodyPartSets>;

function Total({ dot, label, n, dim = false, c }: { dot: string; label: string; n: number; dim?: boolean; c: Palette }) {
  return (
    <View style={rs.stat}>
      <Text maxFontSizeMultiplier={1.4} style={[rs.num, { color: dim ? c.muted : c.ink }]}>
        {n}
        <Text style={[rs.small, { fontWeight: '600' }]}> 세트</Text>
      </Text>
      <View style={styles.dotLabel}>
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <Text maxFontSizeMultiplier={1.5} style={[rs.tiny, { color: c.muted }]}>{label}</Text>
      </View>
    </View>
  );
}

function Bar({ n, scale, color, tight = false, c }: { n: number; scale: number; color: string; tight?: boolean; c: Palette }) {
  return (
    <View style={[styles.track, tight && styles.tight, { backgroundColor: c.chip }]}>
      {n ? <View style={[styles.fill, { width: `${Math.min(100, (100 * n) / scale)}%`, backgroundColor: color }]} /> : null}
    </View>
  );
}

function PartList({ data, open, onToggle, c }: { data: Data; open: string | null; onToggle: (key: string) => void; c: Palette }) {
  const scale = bodyPartScale(...data.rows.map((r) => r.sets));
  const lines: { key: string; name: string; sets: number; muted?: boolean; detail: React.ReactNode }[] = [
    ...data.rows.map((r) => ({ key: r.part, name: r.part, sets: r.sets, detail: <PartDetail row={r} c={c} /> })),
    ...(data.unclassified.sets ? [{ key: '#loose', name: '분류 안 됨', sets: data.unclassified.sets, muted: true, detail: <Nested title={null} items={data.unclassified.exercises} c={c} /> }] : []),
  ];
  return (
    <View>
      {lines.map((l) => (
        <View key={l.key}>
          <Press accessibilityRole="button" accessibilityState={{ expanded: open === l.key }} accessibilityLabel={`${l.name}, ${l.sets}세트`}
            onPress={() => onToggle(l.key)} style={[styles.row, { borderTopColor: c.line }]}>
            {/* 이름 · 세트 수 · 화살표는 한 줄, 막대는 그 밑 끝까지 */}
            <View style={styles.nameLine}>
              <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.name, { color: l.muted ? c.muted : c.ink }]}>{l.name}</Text>
              <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, TYPE.numInline, { color: l.muted ? c.muted : c.ink }]}>{`${l.sets}세트`}</Text>
              <Icon name={open === l.key ? 'chevron-up' : 'chevron-down'} size={16} color={open === l.key ? c.link : c.muted} />
            </View>
            <Bar n={l.sets} scale={scale} color={l.muted ? c.lineStrong : c.link} c={c} />
          </Press>
          {open === l.key ? l.detail : null}
        </View>
      ))}
      {data.zero.length ? (
        <View>
          <Press accessibilityRole="button" accessibilityState={{ expanded: open === '#zero' }} accessibilityLabel={`0세트 부위 ${data.zero.length}개`}
            onPress={() => onToggle('#zero')} style={[styles.row, { borderTopColor: c.line }]}>
            <View style={styles.nameLine}>
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.name, { color: c.muted }]}>{`0세트 부위 ${data.zero.length}개`}</Text>
              <Icon name={open === '#zero' ? 'chevron-up' : 'chevron-down'} size={16} color={open === '#zero' ? c.link : c.muted} />
            </View>
          </Press>
          {open === '#zero' ? (
            <View style={styles.nest}>
              {data.zero.map((z) => (
                <View key={z.part} style={styles.sub}>
                  <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.subName, { color: c.ink }]}>{z.part}</Text>
                  {z.assistSets ? <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted }]}>{`보조 ${z.assistSets}세트`}</Text> : null}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function PartDetail({ row, c }: { row: PartRow; c: Palette }) {
  return (
    <View style={styles.nest}>
      <Nested title="주로 사용" items={row.primary} c={c} />
      {row.assist.length ? <Nested title="보조" items={row.assist} c={c} /> : null}
    </View>
  );
}

function Nested({ title, items, c }: { title: string | null; items: readonly PartExercise[]; c: Palette }) {
  return (
    <View>
      {title ? <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.subTitle, { color: c.muted, fontWeight: '600' }]}>{title}</Text> : null}
      {items.map((x) => (
        <Press key={x.exerciseId} accessibilityRole="button" accessibilityLabel={`${x.title} ${x.sets}세트, 기록 보기`}
          onPress={() => openExerciseDetail({ id: x.exerciseId, title: x.title })} style={styles.sub}>
          <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.subName, { color: c.ink }]}>{x.title}</Text>
          <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{`${x.sets}세트`}</Text>
          <Icon name="chevron-right" size={14} color={c.muted} />
        </Press>
      ))}
    </View>
  );
}

/** 이번 · 직전 기간 — 같은 줄에 막대 둘 · 오른쪽에 이번 세트와 '직전 N'. 늘고 줄어든 것에 좋다 · 나쁘다를 붙이지 않는다 */
function CompareList({ now, before, loose, c }: { now: readonly PartRow[]; before: readonly PartRow[]; loose: [number, number]; c: Palette }) {
  const prior = new Map(before.map((r) => [r.part, r.sets]));
  const current = new Map(now.map((r) => [r.part, r.sets]));
  const parts = [...new Set([...now.map((r) => r.part), ...before.map((r) => r.part)])]
    .sort((a, b) => (current.get(b) ?? 0) - (current.get(a) ?? 0) || (prior.get(b) ?? 0) - (prior.get(a) ?? 0));
  const scale = bodyPartScale(...now.map((r) => r.sets), ...before.map((r) => r.sets), ...loose);
  /* 합계 = 부위 합 + 분류 안 됨 — 숫자가 맞아떨어지게 */
  const lines = [
    ...parts.map((p) => ({ name: p, n: current.get(p) ?? 0, b: prior.get(p) ?? 0, muted: false })),
    ...(loose[0] || loose[1] ? [{ name: '분류 안 됨', n: loose[0], b: loose[1], muted: true }] : []),
  ];
  return (
    <View>
      {lines.map((l) => (
        <View key={l.name} accessible accessibilityLabel={`${l.name}, 이번 ${l.n}세트, 직전 ${l.b}세트`} style={[styles.row, { borderTopColor: c.line }]}>
          <View style={styles.nameLine}>
            <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.name, { color: l.muted ? c.muted : c.ink }]}>{l.name}</Text>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.body, TYPE.numInline, { color: l.muted ? c.muted : c.ink }]}>{`${l.n}세트`}</Text>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.priorText, { color: c.muted }]}>{`직전 ${l.b}`}</Text>
          </View>
          <Bar n={l.n} scale={scale} color={l.muted ? c.lineStrong : c.link} c={c} />
          <Bar n={l.b} scale={scale} color={c.lineStrong} tight c={c} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  /* 통계의 다른 지표 카드(stats.tsx styles.card)와 같은 틀 */
  card: { borderRadius: RADIUS.card, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, gap: 12 },
  tool: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  compare: { minHeight: 44, minWidth: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 12 },
  state: { padding: 16, alignItems: 'center', gap: 6 },
  notice: { paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', gap: 4 },
  center: { paddingVertical: 24, textAlign: 'center' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroText: { flex: 1, minWidth: 0, gap: 5 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  dotLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 8 },
  fill: { height: '100%', borderRadius: 3 },
  tight: { marginTop: 4 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 24 },
  name: { flex: 1 },
  priorText: { minWidth: 52, textAlign: 'right', fontVariant: ['tabular-nums'] },
  nest: { paddingLeft: 12, paddingBottom: 8 },
  subTitle: { paddingTop: 6, paddingBottom: 2 },
  sub: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  subName: { flex: 1 },
});
