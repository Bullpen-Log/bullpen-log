import type { RecordsRange } from './model';
import { shortDay, type StatsChoice, type SessionScope } from '~/records/pitcher-stats';

// Each visible row identifies a final metric. Store the old model keys so preferences and Coach attachments still work.
const metrics = {
  volume: '투구 수', sessions: '투구 횟수', days: '투구일', speed: '최고 구속', effort: '평균 강도',
  workout: '운동 일수', minutes: '운동 시간', sets: '운동 세트', armcare: '암케어', drill: '드릴', exercise: '운동별 기록', bodyParts: '부위별 세트',
} as const;
export type MetricId = keyof typeof metrics;
export const metricTitle = (id: MetricId) => metrics[id];
const options = (ids: MetricId[]) => ids.map(value => ({ value, label: metrics[value] }));
export const metricMenu = (exercises: boolean) => [
  { key: 'pitch', label: '투구', options: options(['volume', 'sessions', 'days', 'speed', 'effort']) },
  { key: 'workout', label: '운동', options: options(['workout', 'minutes', 'sets', 'armcare', 'drill', ...(exercises ? (['exercise', 'bodyParts'] as const) : [])]) },
];

export function metricId(c: StatsChoice): MetricId {
  switch (c.metric) {
    case 'frequency': return c.frequency;
    case 'recovery': return c.recovery;
    case 'workload': return c.workload === 'days' ? 'workout' : c.workload;
    default: return c.metric;
  }
}

export function changeMetric(c: StatsChoice, id: MetricId, fromTotal = false): StatsChoice {
  const next: StatsChoice = { ...c, exercise: id === 'exercise' ? c.exercise : null };
  if (fromTotal && (id === 'volume' || id === 'sessions')) next.scope = 'all';
  if (fromTotal && id === 'speed') { next.source = 'all'; next.band = 'all'; }
  switch (id) {
    case 'sessions': case 'days': return { ...next, metric: 'frequency', frequency: id };
    case 'armcare': case 'drill': return { ...next, metric: 'recovery', recovery: id };
    case 'workout': case 'minutes': case 'sets': return { ...next, metric: 'workload', workload: id === 'workout' ? 'days' : id };
    default: return { ...next, metric: id };
  }
}

export function scopeList(now: SessionScope[], before: SessionScope[], active: SessionScope): SessionScope[] {
  return (['all', 'game', 'bullpen', 'other'] as const).filter(k => k === 'all' || active === k || now.includes(k) || before.includes(k));
}

export function deltaText(before: number | null, now: number | null) {
  if (before == null || now == null) return null;
  const d = now - before;
  return d === 0 ? '같음' : (d > 0 ? '+' : '−') + Math.abs(d).toLocaleString('ko-KR') + '구';
}

export function spanLabel({ from, to }: RecordsRange, today: string) {
  const date = (key: string) => (key.slice(0, 4) === today.slice(0, 4) ? '' : key.slice(2, 4) + '.') + shortDay(key);
  return from === to ? date(from) : date(from) + '–' + date(to);
}
