import { useLocalSearchParams } from 'expo-router';
import { RecordDetailScreen } from '~/records/detail';

/** 기록 탭 › 기록 상세 — 달력 아래 타일을 누르면 옆에서 들어온다. 기록 번호 · 날짜 · 오늘을 받는다 */
export default function RecordDetailRoute() {
  const p = useLocalSearchParams<{ id?: string; date?: string; today?: string }>();
  const ok = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (typeof p.id !== 'string' || !p.id || !ok(p.date) || !ok(p.today)) return null;
  return <RecordDetailScreen key={p.id} id={p.id} date={p.date} today={p.today} />;
}
