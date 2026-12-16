import { useLocalSearchParams } from 'expo-router';
import { ExerciseDetailSheet } from '~/records/exercise-sheet';

/** 기록 탭 › 운동 상세 — 아래에서 올라오는 시트(_layout.tsx formSheet). 운동 번호 · 이름 · 밝힐 날짜를 받는다 */
export default function ExerciseDetailRoute() {
  const p = useLocalSearchParams<{ id?: string; title?: string; date?: string }>();
  const id = typeof p.id === 'string' ? p.id : '';
  if (!id) return null;
  return <ExerciseDetailSheet id={id} title={typeof p.title === 'string' && p.title ? p.title : '운동'} date={typeof p.date === 'string' ? p.date : undefined} />;
}
