import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { loadAppTrainingRecord } from '@/app/actions/app-training-parts';
import type { WorkoutRecord } from '@/lib/workout/record-model';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { TYPE, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { GlassPress } from '~/shell/glass-press';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { exerciseSub } from '~/training/record-ui';
import { openExerciseDetail } from './exercise-sheet';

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
      {/* 운동 하나가 한 줄 — 이름 · '4세트 · 최고 120kg'. 누르면 그 운동의 기록(드릴은 없음) */}
      {performed.length ? (
        <View>
          {performed.map((exercise, i) => {
            const sub = exerciseSub(exercise, unit);
            const opens = exercise.method === 'exercise';
            /* 프로그램 세션 줄과 같은 말투 — 본문 15 보통 굵기 이름, 밑에 옅은 13 '4세트 · 최고 120kg' */
            const body = (
              <>
                {i > 0 ? <View style={[styles.rule, { backgroundColor: c.line }]} /> : null}
                <View style={styles.grow}>
                  <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>{exercise.title}</Text>
                  <Text style={[TYPE.sub, TYPE.numInline, { color: c.muted, fontWeight: '400' }]}>{sub}</Text>
                </View>
                {opens ? <Icon name="chevron-right" size={16} color={c.muted} /> : null}
              </>
            );
            return opens ? (
              <Press key={exercise.id} accessibilityRole="button" accessibilityLabel={`${exercise.title}, ${sub}, 기록 보기`}
                onPress={() => openExerciseDetail({ id: exercise.id, title: exercise.title, date })} style={styles.row}>
                {body}
              </Press>
            ) : (
              <View key={exercise.id} accessible accessibilityLabel={`${exercise.title}, ${sub}`} style={styles.row}>{body}</View>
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
  /* 기록 카드 머리 글(row.tsx styles.row 14)과 왼쪽 끝을 맞춘다 */
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 },
  rule: { position: 'absolute', top: 0, left: 0, right: 0, height: StyleSheet.hairlineWidth },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  retry: { minHeight: 44, justifyContent: 'center', marginHorizontal: 16 },
  empty: { paddingHorizontal: 16 },
});
