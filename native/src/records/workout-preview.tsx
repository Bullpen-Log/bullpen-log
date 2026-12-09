import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { loadAppTrainingRecord } from '@/app/actions/app-training-parts';
import { formatAmount, formatSeconds } from '@/lib/exercise-meta';
import { formatWeight } from '@/lib/units';
import type { RecordExercise, RecordSet, WorkoutRecord } from '@/lib/workout/record-model';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { TYPE, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { GlassPress } from '~/shell/glass-press';

type LoadResult = Awaited<ReturnType<typeof loadAppTrainingRecord>>;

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

  if (!record && !error) return <ActivityIndicator accessibilityLabel="운동 상세 불러오는 중" color={c.link} />;
  const performed = record?.exercises.filter((exercise) => exercise.done || exercise.sets?.length) ?? [];
  const setLabel = (set: RecordSet, exercise: RecordExercise) => {
    const weight = formatWeight(set.weightKg, unit);
    const quantity = set.holdSeconds == null ? (set.reps == null ? null : `${set.reps}회`)
      : exercise.meta.inMinutes ? `${Math.round(set.holdSeconds / 6) / 10}분` : formatSeconds(set.holdSeconds);
    return [weight, quantity].filter(Boolean).join(' × ') || '수치 없음';
  };

  return (
    <View style={styles.list}>
      {performed.map((exercise, index) => (
        <View key={exercise.id} style={[styles.exercise, index > 0 && { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { color: c.ink }]}>{exercise.title}</Text>
          {exercise.sets?.length ? (
            <View style={styles.sets}>
              {exercise.sets.map((set, i) => (
                <View key={set.setNo} style={[styles.set, { backgroundColor: c.chip }]}>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{i + 1}세트</Text>
                  <Text style={[TYPE.buttonCompact, { color: c.ink }]}>{setLabel(set, exercise)}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[TYPE.sub, { color: c.muted }]}>
              {formatAmount(exercise, unit) || '완료'}
            </Text>
          )}
        </View>
      ))}
      {error ? (
        <GlassPress c={c} accessibilityRole="button" onPress={() => { setError(null); retry((n) => n + 1); }} style={styles.retry}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>{error} 다시 시도</Text>
        </GlassPress>
      ) : !performed.length && !record?.note ? (
        <Text style={[TYPE.sub, { color: c.muted }]}>저장된 동작 없음</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  exercise: { paddingVertical: 8, gap: 4 },
  sets: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  set: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10 },
  retry: { minHeight: 44, justifyContent: 'center' },
});
