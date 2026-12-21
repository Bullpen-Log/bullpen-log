import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import type { RecentEntry } from '~/compare/doc';

/*
 * 영상 비교 메인의 비교 기록 — 만든 달로 묶는다(김민 12-22: 월별로 정돈). 다시 열어 고쳐도 만든 달에 그대로 있다.
 * 날짜는 기기 시간대(toDateKey).
 */

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/** 만든 때(ms) — 못 읽으면 고친 때, 그것도 못 읽으면 null */
function timeOf(e: Pick<RecentEntry, 'createdAt' | 'updatedAt'>): number | null {
  for (const iso of [e.createdAt, e.updatedAt]) {
    const t = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(t)) return t;
  }
  return null;
}
const dayOf = (e: Pick<RecentEntry, 'createdAt' | 'updatedAt'>) => {
  const t = timeOf(e);
  return t == null ? null : toDateKey(new Date(t));
};

/** label — 찾기 결과 머리(다른 해는 해를 붙임) · year · month — 해 넘기기와 달 칩('12월') */
export type HistoryMonth = { key: string; label: string; year: string; month: string; data: RecentEntry[] };

/** 달은 새것부터, 달 안은 만든 때 새것부터. 올해는 '12월', 다른 해는 '2025년 12월', 날짜를 모르면 맨 끝 '날짜 모름' */
export function historyMonths(entries: readonly RecentEntry[], now: number): HistoryMonth[] {
  const year = toDateKey(new Date(now)).slice(0, 4);
  const months = new Map<string, RecentEntry[]>();
  const newest = [...entries].sort((a, b) => (timeOf(b) ?? 0) - (timeOf(a) ?? 0));
  for (const e of newest) {
    const key = dayOf(e)?.slice(0, 7) ?? '';
    months.set(key, [...(months.get(key) ?? []), e]);
  }
  return [...months]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : b.localeCompare(a)))
    .map(([key, data]) => ({
      key,
      data,
      year: key.slice(0, 4),
      month: key ? `${Number(key.slice(5))}월` : '날짜 모름',
      label: !key ? '날짜 모름' : key.startsWith(year) ? `${Number(key.slice(5))}월` : `${key.slice(0, 4)}년 ${Number(key.slice(5))}월`,
    }));
}

/** 기록 줄 오른쪽 날 — 달 머리가 달을 말하니 '오늘' · '어제' · '18일 (금)' */
export function historyDay(e: Pick<RecentEntry, 'createdAt' | 'updatedAt'>, now: number): string {
  const key = dayOf(e);
  if (!key) return '';
  const today = toDateKey(new Date(now));
  if (key === today) return '오늘';
  if (key === shiftDateKey(today, -1)) return '어제';
  return `${Number(key.slice(8))}일 (${WEEKDAY[new Date(`${key}T00:00:00Z`).getUTCDay()]})`;
}

/**
 * 메인의 해 · 달 고르기(김민 12-22: 해가 바뀌어도 정돈되게) — 해는 새것부터, 고른 해가 없으면 가장 최근 해,
 * 달은 그 해 안에서 고르고 없으면 그 해 가장 최근 달. 날짜 모름은 가장 최근 해 끝에 붙인다.
 */
export function historyPick(all: readonly HistoryMonth[], yearPick: string | null, monthPick: string | null) {
  const years = [...new Set(all.map((m) => m.year).filter(Boolean))];
  const year = yearPick && years.includes(yearPick) ? yearPick : years[0];
  const months = all.filter((m) => (m.year ? m.year === year : year === years[0]));
  return { years, year, months, month: months.find((m) => m.key === monthPick)?.key ?? months[0]?.key };
}
