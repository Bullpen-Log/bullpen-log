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
import { periodLabel, rangeDays, recordsRange, type RecordsPeriod } from './model';
import { groupOf, type Companion, type StatsChoice } from './pitcher-stats';
import { StatsPicker } from './stats-picker';
import type { ExerciseState } from './stats';

/**
 * 기록 탭 › 통계 › 부위별 세트(2026-12-17, 시안 .claude/shots/records-hevy-v3.png · 코덱스 검토 반영).
 * 셈은 lib/records/body-part-sets.ts — 세트 하나는 그 운동의 주동 부위에 1(훈련 부하 근육 분류), 보조는 펼친 내역에만, 전체는 고유 세트 수.
 * 숫자 · 막대 · 그림으로만 말한다 — 많다 · 적다 · 부족하다는 평가 글을 쓰지 않는다. 진하기 · 막대 눈금은 기간마다 같다.
 * 범위가 잘렸으면 합계 · 순위 · 비교를 확정하지 않는다.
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
  const priorReady = comparing && !!priorExercise.data && !priorExercise.loading;
  const partial = now.partial || (comparing && !!before?.partial);
  /* 그림은 화면을 차지하지 않을 만큼 — 큰 글자에서는 목록이 먼저 */
  const figure = fontScale >= 1.35 ? 0 : 206;

  return (
    <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={styles.head}>
        <StatsPicker<MetricId> title="지표" label={metricTitle(metricId(choice))} selected={metricId(choice)} groups={metricMenu(exercisesAvailable)}
          initialGroup={groupOf(choice.metric)} onSelect={(id) => onChoice(changeMetric(choice, id))} c={c} />
        <CoachGlassPair clear c={c} size="compact">
          <Press accessibilityRole="button" accessibilityLabel={comparing ? `직전 ${days}일 비교 해제` : '비교'}
            accessibilityHint={comparing ? '선택한 기간만 보기' : `직전 ${days}일과 부위별 세트 비교`} accessibilityState={{ selected: comparing }}
            onPress={() => onCompare(comparing ? null : 'prior')} style={styles.compare}>
            <Text maxFontSizeMultiplier={1.35} style={[TYPE.buttonCompact, { color: comparing ? c.link : c.ink }]}>{comparing ? `직전 ${days}일 ×` : '비교'}</Text>
          </Press>
        </CoachGlassPair>
      </View>

      {exercise.closed ? (
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.center, { color: c.muted }]}>트레이닝 첫 설정 뒤 볼 수 있어요</Text>
      ) : exercise.error && !exercise.data ? (
        <GlassPress c={c} accessibilityRole="button" accessibilityLabel="운동 기록 다시 불러오기" onPress={onExerciseRetry} radius={14} style={styles.state}>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>기록을 불러오지 못했어요</Text>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다시 시도</Text>
        </GlassPress>
      ) : loading ? (
        <ActivityIndicator accessibilityLabel="운동 기록 불러오는 중" color={c.link} style={styles.state} />
      ) : !now.total ? (
        <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, styles.center, { color: c.muted }]}>이 기간에 기록한 운동이 없어요</Text>
      ) : (
        <>
          <View style={styles.between} accessible accessibilityLabel={`${periodLabel(period, today)}${partial ? ', 일부 기록만 표시' : comparing ? '' : `, 총 ${now.total}세트`}`}>
            <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted }]}>{periodLabel(period, today)}</Text>
            {partial ? (
              <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, { color: c.muted }]}>일부 기록만 표시</Text>
            ) : comparing ? null : (
              <Text maxFontSizeMultiplier={1.5} style={[styles.total, { color: c.ink }]}>
                총 <Text style={styles.num}>{now.total}</Text><Text style={[styles.unit, { color: c.muted }]}>세트</Text>
              </Text>
            )}
          </View>
          {comparing ? (
            priorReady && before && !partial ? (
              <CompareTable now={now.rows} before={before.rows} totals={[now.total, before.total]} loose={[now.unclassified.sets, before.unclassified.sets]} c={c} />
            ) : priorExercise.error ? (
              <GlassPress c={c} accessibilityRole="button" onPress={onExerciseRetry} radius={14} style={styles.state}>
                <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.ink }]}>직전 기간을 불러오지 못했어요</Text>
                <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.link }]}>다시 시도</Text>
              </GlassPress>
            ) : partial ? null : (
              <ActivityIndicator accessibilityLabel="직전 기간 불러오는 중" color={c.link} style={styles.state} />
            )
          ) : (
            <>
              {/* 진하기는 주당 세트 — 기간이 길어도 모든 부위가 같은 색으로 차지 않게 */}
              {figure ? <SetBody maxWidth={figure} parts={now.rows.map((r) => ({ name: r.part, opacity: bodyPartShade((r.sets * 7) / days) }))} /> : null}
              <PartList data={now} open={open} onToggle={toggle} ranked={!partial} c={c} />
            </>
          )}
        </>
      )}
    </View>
  );
}

type Data = ReturnType<typeof bodyPartSets>;

function PartList({ data, open, onToggle, ranked, c }: { data: Data; open: string | null; onToggle: (key: string) => void; ranked: boolean; c: Palette }) {
  const scale = bodyPartScale(...data.rows.map((r) => r.sets));
  return (
    <View>
      {data.rows.map((r, i) => (
        <View key={r.part}>
          <PartLine rank={ranked ? i + 1 : null} name={r.part} sets={r.sets} scale={scale} open={open === r.part} onPress={() => onToggle(r.part)} c={c} />
          {open === r.part ? <PartDetail row={r} c={c} /> : null}
        </View>
      ))}
      {data.unclassified.sets ? (
        <View>
          <PartLine rank={null} name="분류 안 됨" sets={data.unclassified.sets} scale={scale} open={open === '#loose'} muted onPress={() => onToggle('#loose')} c={c} />
          {open === '#loose' ? <Nested title={null} items={data.unclassified.exercises} c={c} /> : null}
        </View>
      ) : null}
      {data.zero.length ? (
        <View>
          <Press accessibilityRole="button" accessibilityState={{ expanded: open === '#zero' }} accessibilityLabel={`0세트 부위 ${data.zero.length}개`}
            onPress={() => onToggle('#zero')} style={styles.line}>
            <Text maxFontSizeMultiplier={1.5} style={[styles.name, styles.lead, { color: c.muted, fontWeight: '400', flex: 1 }]}>{`0세트 부위 ${data.zero.length}개`}</Text>
            <Icon name={open === '#zero' ? 'chevron-up' : 'chevron-down'} size={15} color={c.muted} />
          </Press>
          {open === '#zero' ? (
            <View style={[styles.nest, { borderLeftColor: c.line }]}>
              {data.zero.map((z) => (
                <View key={z.part} style={styles.sub}>
                  <Text maxFontSizeMultiplier={1.5} style={[styles.subName, { color: c.ink }]}>{z.part}</Text>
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

function PartLine({ rank, name, sets, scale, open, muted = false, onPress, c }: {
  rank: number | null; name: string; sets: number; scale: number; open: boolean; muted?: boolean; onPress: () => void; c: Palette;
}) {
  return (
    <Press accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${rank ? `${rank}위 ` : ''}${name}, ${sets}세트`}
      onPress={onPress} style={styles.line}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.rank, { color: c.muted }]}>{rank ?? ''}</Text>
      <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.5} style={[styles.name, { color: muted ? c.muted : c.ink }]}>{name}</Text>
      <View style={[styles.track, { backgroundColor: c.chip }]}>
        <View style={[styles.fill, { width: `${Math.min(100, (100 * sets) / scale)}%`, backgroundColor: muted ? c.lineStrong : c.link }]} />
      </View>
      <Text maxFontSizeMultiplier={1.5} style={[styles.count, { color: muted ? c.muted : c.ink }]}>
        <Text style={styles.num}>{sets}</Text><Text style={[styles.unit, { color: c.muted }]}>세트</Text>
      </Text>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={15} color={c.muted} />
    </Press>
  );
}

function PartDetail({ row, c }: { row: PartRow; c: Palette }) {
  return (
    <View style={[styles.nest, { borderLeftColor: c.line }]}>
      <Nested title={`주로 사용 · ${row.sets}세트`} items={row.primary} c={c} />
      {row.assist.length ? <Nested title={`보조 · ${row.assistSets}세트`} items={row.assist} c={c} /> : null}
    </View>
  );
}

function Nested({ title, items, c }: { title: string | null; items: readonly PartExercise[]; c: Palette }) {
  return (
    <View>
      {title ? <Text maxFontSizeMultiplier={1.5} style={[TYPE.sub, styles.subTitle, { color: c.muted }]}>{title}</Text> : null}
      {items.map((x) => (
        <Press key={x.exerciseId} accessibilityRole="button" accessibilityLabel={`${x.title} ${x.sets}세트, 기록 보기`}
          onPress={() => openExerciseDetail({ id: x.exerciseId, title: x.title })} style={styles.sub}>
          <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.5} style={[styles.subName, { color: c.ink }]}>{x.title}</Text>
          <Text maxFontSizeMultiplier={1.5} style={[styles.count, { color: c.ink }]}>
            <Text style={styles.num}>{x.sets}</Text><Text style={[styles.unit, { color: c.muted }]}>세트</Text>
          </Text>
          <Icon name="chevron-right" size={15} color={c.muted} />
        </Press>
      ))}
    </View>
  );
}

/** 이번 · 직전 기간 — 같은 막대 눈금, 숫자 두 열. 늘고 줄어든 것에 좋다 · 나쁘다를 붙이지 않는다 */
function CompareTable({ now, before, totals, loose, c }: { now: readonly PartRow[]; before: readonly PartRow[]; totals: [number, number]; loose: [number, number]; c: Palette }) {
  const prior = new Map(before.map((r) => [r.part, r.sets]));
  const current = new Map(now.map((r) => [r.part, r.sets]));
  const parts = [...new Set([...now.map((r) => r.part), ...before.map((r) => r.part)])]
    .sort((a, b) => (current.get(b) ?? 0) - (current.get(a) ?? 0) || (prior.get(b) ?? 0) - (prior.get(a) ?? 0));
  const scale = bodyPartScale(...now.map((r) => r.sets), ...before.map((r) => r.sets));
  const bar = (n: number, color: string) => (
    <View style={[styles.thin, { backgroundColor: c.chip }]}>{n ? <View style={[styles.fill, { width: `${Math.min(100, (100 * n) / scale)}%`, backgroundColor: color }]} /> : null}</View>
  );
  return (
    <View>
      <View style={[styles.cline, styles.cHead, { borderBottomColor: c.line }]}>
        <Text style={styles.rank} />
        <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.cName, { color: c.muted }]}>부위</Text>
        <View style={{ flex: 1 }} />
        <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.cNum, { color: c.link }]}>이번</Text>
        <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.cNum, { color: c.muted }]}>직전</Text>
      </View>
      <View style={[styles.cline, { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth }]} accessible accessibilityLabel={`총 세트, 이번 ${totals[0]}, 직전 ${totals[1]}`}>
        <Text style={styles.rank} />
        <Text maxFontSizeMultiplier={1.4} style={[styles.cName, { color: c.muted, fontSize: 15 }]}>총 세트</Text>
        <View style={{ flex: 1 }} />
        <Text maxFontSizeMultiplier={1.4} style={[styles.cNum, styles.num, { color: c.ink, fontSize: 15 }]}>{totals[0]}</Text>
        <Text maxFontSizeMultiplier={1.4} style={[styles.cNum, { color: c.muted, fontSize: 15 }]}>{totals[1]}</Text>
      </View>
      {parts.map((p, i) => {
        const n = current.get(p) ?? 0;
        const b = prior.get(p) ?? 0;
        return (
          <View key={p} style={styles.cline} accessible accessibilityLabel={`${p}, 이번 ${n}세트, 직전 ${b}세트`}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.rank, { color: c.muted }]}>{n ? i + 1 : ''}</Text>
            <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.4} style={[styles.cName, styles.name, { color: c.ink }]}>{p}</Text>
            <View style={styles.pair}>{bar(n, c.link)}{bar(b, c.lineStrong)}</View>
            <Text maxFontSizeMultiplier={1.4} style={[styles.cNum, styles.num, { color: c.ink, fontSize: 15 }]}>{n}</Text>
            <Text maxFontSizeMultiplier={1.4} style={[styles.cNum, { color: c.muted, fontSize: 15 }]}>{b}</Text>
          </View>
        );
      })}
      {/* 총 세트 = 부위 합 + 분류 안 됨 — 숫자가 맞아떨어지게 */}
      {loose[0] || loose[1] ? (
        <View style={styles.cline} accessible accessibilityLabel={`분류 안 됨, 이번 ${loose[0]}세트, 직전 ${loose[1]}세트`}>
          <Text style={styles.rank} />
          <Text maxFontSizeMultiplier={1.4} style={[styles.cName, styles.name, { color: c.muted, fontWeight: '400' }]}>분류 안 됨</Text>
          <View style={styles.pair}>{bar(loose[0], c.lineStrong)}{bar(loose[1], c.lineStrong)}</View>
          <Text maxFontSizeMultiplier={1.4} style={[styles.cNum, { color: c.muted, fontSize: 15 }]}>{loose[0]}</Text>
          <Text maxFontSizeMultiplier={1.4} style={[styles.cNum, { color: c.muted, fontSize: 15 }]}>{loose[1]}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS.card, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 10 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  compare: { minHeight: 44, minWidth: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 12 },
  state: { padding: 16, alignItems: 'center', gap: 6 },
  center: { paddingVertical: 24, textAlign: 'center' },
  between: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  total: { fontSize: 15 },
  num: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 12, fontWeight: '600' },
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  lead: { marginLeft: 28 },
  rank: { width: 20, fontSize: 13, textAlign: 'right', fontVariant: ['tabular-nums'] },
  name: { width: 100, fontSize: 15, fontWeight: '600' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  thin: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  count: { minWidth: 56, textAlign: 'right', fontSize: 15 },
  nest: { marginLeft: 8, marginBottom: 6, borderLeftWidth: 2, paddingLeft: 18 },
  subTitle: { paddingTop: 8 },
  sub: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  subName: { flex: 1, fontSize: 15 },
  cline: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  cHead: { minHeight: 32, borderBottomWidth: StyleSheet.hairlineWidth },
  cName: { width: 96 },
  cNum: { width: 44, textAlign: 'right', fontVariant: ['tabular-nums'] },
  pair: { flex: 1, gap: 4 },
});

