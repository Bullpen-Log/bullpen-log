import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { loadAppTrainingRecord } from '@/app/actions/app-training-parts';
import type { WorkoutRecord } from '@/lib/workout/record-model';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { TYPE, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { GlassPress } from '~/shell/glass-press';
import { Press } from '~/shell/press';
import { openExerciseDetail } from './exercise-sheet';
import { amountHead, exerciseCols } from './feed-model';

type LoadResult = Awaited<ReturnType<typeof loadAppTrainingRecord>>;

/** 펼친 운동 · 암케어 · 레슨 기록의 표 — 이름 · 세트 · 최고(또는 횟수). 숫자 칸은 오른쪽 끝을 맞춘다. 운동 줄을 누르면 그 운동의 기록 */
export function WorkoutPreview({ date, kind, revision, c }: {
  date: string;
  kind: WorkoutRecord['kind'];
  revision: number;
  c: Palette;
}) {
  const [record, setRecord] = useState<WorkoutRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, retry] = useState(0);
  const unit = useWeightUnit();

  useEffect(() => {
    let current = true;
    const epoch = cacheEpoch();
    const alive = () => current && cacheEpoch() === epoch;
    void rpc<LoadResult>('app-training-parts.loadAppTrainingRecord', date, kind)
      .then((result) => {
        if (!alive()) return;
        if (!result.ok || !result.record) {
          setError(result.ok ? '상세 기록을 찾을 수 없어요.' : '운동 상세를 열 수 없어요.');
          return;
        }
        setRecord(result.record);
        setError(result.record.setsKnown ? null : '세트를 불러오지 못했어요.');
      })
      .catch(() => { if (alive()) setError('상세를 불러오지 못했어요.'); });
    return () => { current = false; };
  }, [date, kind, attempt, revision]);

  if (!record && !error) {
    return <View style={[styles.table, styles.loading, { borderTopColor: c.line }]}><ActivityIndicator accessibilityLabel="운동 상세 불러오는 중" color={c.link} /></View>;
  }
  const performed = record?.exercises.filter((exercise) => exercise.done || exercise.sets?.length) ?? [];
  return (
    <View style={[styles.table, { borderTopColor: c.line }]}>
      {performed.length ? (
        <>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.head}>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.name, { color: c.muted }]}>{kind === 'training' ? '운동' : '동작'}</Text>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.sets, { color: c.muted }]}>세트</Text>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.sub, styles.amount, { color: c.muted }]}>{amountHead(performed)}</Text>
          </View>
          {performed.map((exercise) => {
            const col = exerciseCols(exercise, unit);
            const label = [exercise.title, col.sets ? `${col.sets}세트` : null, col.amount || null].filter(Boolean).join(', ');
            const body = (
              <>
                <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[TYPE.body, styles.name, { color: c.ink }]}>{exercise.title}</Text>
                <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, TYPE.numInline, styles.sets, { color: c.ink }]}>{col.sets}</Text>
                <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[TYPE.body, styles.amount, styles.tabular, { color: c.muted }]}>{col.amount}</Text>
              </>
            );
            return exercise.method === 'exercise' ? (
              <Press key={exercise.id} accessibilityRole="button" accessibilityLabel={`${label}, 기록 보기`}
                onPress={() => openExerciseDetail({ id: exercise.id, title: exercise.title, date, care: kind === 'armcare' })} style={styles.row}>
                {body}
              </Press>
            ) : (
              <View key={exercise.id} accessible accessibilityLabel={label} style={styles.row}>{body}</View>
            );
          })}
        </>
      ) : null}
      {error ? (
        <GlassPress c={c} accessibilityRole="button" onPress={() => { setError(null); retry((n) => n + 1); }} style={styles.retry}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>{error} 다시 시도</Text>
        </GlassPress>
      ) : !performed.length && !record?.note ? (
        <Text style={[TYPE.body, styles.empty, { color: c.muted }]}>저장된 동작 없음</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 4, paddingBottom: 8 },
  loading: { minHeight: 44, justifyContent: 'center' },
  head: { minHeight: 30, flexDirection: 'row', alignItems: 'center' },
  row: { minHeight: 36, flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, minWidth: 0, paddingRight: 8 },
  sets: { minWidth: 40, textAlign: 'right' },
  amount: { minWidth: 76, textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
  retry: { minHeight: 44, justifyContent: 'center', marginTop: 4 },
  empty: { paddingVertical: 8 },
});
