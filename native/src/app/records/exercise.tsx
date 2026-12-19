import { useLocalSearchParams } from 'expo-router';
import { ExerciseDetailScreen } from '~/records/exercise-sheet';

/** 기록 탭 › 운동 상세 — 트레이닝 '운동 기록'처럼 옆에서 들어오는 화면. 운동 번호 · 이름 · 펼칠 날짜를 받는다 */
export default function ExerciseDetailRoute() {
  const p = useLocalSearchParams<{ id?: string; title?: string; date?: string; care?: string }>();
  const id = typeof p.id === 'string' ? p.id : '';
  if (!id) return null;
  return <ExerciseDetailScreen id={id} title={typeof p.title === 'string' && p.title ? p.title : '운동'} date={typeof p.date === 'string' ? p.date : undefined} care={p.care === '1'} />;
}
