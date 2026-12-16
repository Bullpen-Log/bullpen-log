import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { loadAppTrainingRecord } from '@/app/actions/app-training-parts';
import { formatAmount } from '@/lib/exercise-meta';
import { setCells } from '@/lib/records/exercise-detail';
import type { WorkoutRecord } from '@/lib/workout/record-model';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { TYPE, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { GlassPress } from '~/shell/glass-press';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { openExerciseDetail, SetRows } from './exercise-sheet';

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
  return (
    <View style={styles.list}>
      {performed.map((exercise) => (
        <View key={exercise.id} style={styles.exercise}>
          {/* 운동 이름 줄 전체를 누르면 그 운동의 상세(드릴은 운동별 기록이 없어 열지 않는다) */}
          {exercise.method === 'exercise' ? (
            <Press accessibilityRole="button" accessibilityLabel={`${exercise.title} 기록 보기`}
              onPress={() => openExerciseDetail({ id: exercise.id, title: exercise.title, date })} style={styles.titleRow}>
              <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, styles.title, { color: c.ink }]}>{exercise.title}</Text>
              <Icon name="chevron-right" size={16} color={c.muted} />
            </Press>
          ) : (
            <View style={styles.titleRow}>
              <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, styles.title, { color: c.ink }]}>{exercise.title}</Text>
            </View>
          )}
          {exercise.sets?.length ? (
            <SetRows cells={exercise.sets.map((set) => setCells({ weightKg: set.weightKg, reps: set.reps, holdSeconds: set.holdSeconds }, 'weight', unit, exercise.meta.inMinutes))} c={c} />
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
  list: { gap: 10 },
  exercise: { gap: 0 },
  titleRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  title: { flexShrink: 1, lineHeight: 22 },
  retry: { minHeight: 44, justifyContent: 'center' },
});
