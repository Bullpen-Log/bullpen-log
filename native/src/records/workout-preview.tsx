import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { loadAppTrainingRecord } from '@/app/actions/app-training-parts';
import { formatAmount } from '@/lib/exercise-meta';
import { segsText, topSetSegs } from '@/lib/records/exercise-detail';
import type { WorkoutRecord } from '@/lib/workout/record-model';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { TYPE, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { GlassPress } from '~/shell/glass-press';
import { openExerciseDetail } from './exercise-sheet';
import { Badge, Chevron, ListRow } from './list-ui';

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
      {/* 운동 하나가 한 줄 — 번호 배지 · 이름 · '3세트 · 최고 32.5kg × 8회'. 세트는 운동 상세에서(드릴은 운동별 기록이 없어 열지 않는다) */}
      {performed.length ? (
        <View>
          {performed.map((exercise, i) => {
            const top = exercise.sets?.length ? topSetSegs(exercise.sets.map((s) => ({ weightKg: s.weightKg, reps: s.reps, holdSeconds: s.holdSeconds })), 'weight', unit, exercise.meta.inMinutes) : null;
            const sub = top
              ? `${exercise.sets!.length}세트 · ${top.same ? '' : '최고 '}${segsText(top.segs)}`
              : formatAmount(exercise, unit) || '완료';
            const opens = exercise.method === 'exercise';
            return (
              <ListRow key={exercise.id} first={i === 0} badge={<Badge text={String(i + 1).padStart(2, '0')} c={c} />} title={exercise.title} sub={sub}
                label={`${exercise.title}, ${sub}${opens ? ', 기록 보기' : ''}`} c={c}
                onPress={opens ? () => openExerciseDetail({ id: exercise.id, title: exercise.title, date }) : undefined}
                right={opens ? <Chevron c={c} /> : null} />
            );
          })}
        </View>
      ) : null}
      {error ? (
        <GlassPress c={c} accessibilityRole="button" onPress={() => { setError(null); retry((n) => n + 1); }} style={styles.retry}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>{error} 다시 시도</Text>
        </GlassPress>
      ) : !performed.length && !record?.note ? (
        <Text style={[TYPE.sub, styles.empty, { color: c.muted }]}>저장된 동작 없음</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  retry: { minHeight: 44, justifyContent: 'center', marginHorizontal: 16 },
  empty: { paddingHorizontal: 16 },
});
