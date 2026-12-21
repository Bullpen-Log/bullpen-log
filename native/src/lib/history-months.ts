import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';

/*
 * 메인 화면 기록을 만든 달로 묶는다(김민 12-22: 월별로 정돈) — 영상 비교 · 3D 동작 분석이 같이 쓴다.
 * 다시 열어 고쳐도 만든 달에 그대로 있다. 날짜는 기기 시간대(toDateKey).
 */

/** 만든 때 · 고친 때(ISO) — 영상 비교 기록 · 3D 분석 목록 둘 다 이 모양 */
export type Dated = { createdAt?: string | null; updatedAt?: string | null };

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/** 만든 때(ms) — 못 읽으면 고친 때, 그것도 못 읽으면 null */
function timeOf(e: Dated): number | null {
  for (const iso of [e.createdAt, e.updatedAt]) {
    const t = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(t)) return t;
  }
  return null;
}
const dayOf = (e: Dated) => {
  const t = timeOf(e);
  return t == null ? null : toDateKey(new Date(t));
};

/** label — 찾기 결과 머리(다른 해는 해를 붙임) · year · month — 해 넘기기와 달 칩('12월') */
export type HistoryMonth<T extends Dated = Dated> = { key: string; label: string; year: string; month: string; data: T[] };

/** 달은 새것부터, 달 안은 만든 때 새것부터. 올해는 '12월', 다른 해는 '2025년 12월', 날짜를 모르면 맨 끝 '날짜 모름' */
export function historyMonths<T extends Dated>(entries: readonly T[], now: number): HistoryMonth<T>[] {
  const year = toDateKey(new Date(now)).slice(0, 4);
  const months = new Map<string, T[]>();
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
export function historyDay(e: Dated, now: number): string {
  const key = dayOf(e);
  if (!key) return '';
  const today = toDateKey(new Date(now));
  if (key === today) return '오늘';
  if (key === shiftDateKey(today, -1)) return '어제';
  return `${Number(key.slice(8))}일 (${WEEKDAY[new Date(`${key}T00:00:00Z`).getUTCDay()]})`;
}

/** 기록 줄의 시각 '14:05'(기기 시간대) — 못 읽으면 '' */
export function historyClock(e: Dated): string {
  const t = timeOf(e);
  if (t == null) return '';
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 메인의 해 · 달 고르기(김민 12-22: 해가 바뀌어도 정돈되게) — 해는 새것부터, 고른 해가 없으면 가장 최근 해,
 * 달은 그 해 안에서 고르고 없으면 그 해 가장 최근 달. 날짜 모름은 가장 최근 해 끝에 붙인다.
 */
export function historyPick<M extends HistoryMonth<Dated>>(all: readonly M[], yearPick: string | null, monthPick: string | null) {
  const years = [...new Set(all.map((m) => m.year).filter(Boolean))];
  const year = yearPick && years.includes(yearPick) ? yearPick : years[0];
  const months = all.filter((m) => (m.year ? m.year === year : year === years[0]));
  return { years, year, months, month: months.find((m) => m.key === monthPick)?.key ?? months[0]?.key };
}
