import { loadJson, saveJson } from '~/lib/store';
import { PRESETS, SEGMENTS, type DashPeriod, type Segment } from '~/records/dash/model';

/** 기록 › 통계에서 마지막으로 고른 묶음 · 기간(계정마다, 폰에만). 직접 고른 기간은 날짜가 맞을 때만 되살린다 */
const keyOf = (userId: string) => `bullpen-records-dash:${userId}`;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function restoreDashPrefs(raw: unknown, today: string): { segment: Segment; period: DashPeriod } {
  const v = (raw && typeof raw === 'object' ? raw : {}) as { segment?: unknown; period?: unknown };
  const segment = SEGMENTS.some((s) => s.value === v.segment) ? (v.segment as Segment) : 'pitch';
  const p = v.period as { from?: unknown; to?: unknown } | string | undefined;
  const period: DashPeriod = typeof p === 'string' && PRESETS.some((x) => x.value === p) ? (p as DashPeriod)
    : p && typeof p === 'object' && typeof p.from === 'string' && typeof p.to === 'string' && DATE.test(p.from) && DATE.test(p.to) && p.from <= p.to && p.from <= today
      ? { from: p.from, to: p.to > today ? today : p.to }
      : '12w';
  return { segment, period };
}

export async function loadDashPrefs(userId: string, today: string) {
  return restoreDashPrefs(await loadJson(keyOf(userId)), today);
}

export function saveDashPrefs(userId: string, segment: Segment, period: DashPeriod): void {
  void saveJson(keyOf(userId), { segment, period });
}
