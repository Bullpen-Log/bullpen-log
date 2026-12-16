import { isRestSession } from '@/lib/session-type';
import { changeOf, type PitchRow } from '@/lib/coach/pitch-ref';

/**
 * 기간 합계(COACH-V2-1216 1단계) — 순수 파일. 모델이 줄을 더하지 않게 앱이 세고, 무엇을 얼마나 읽었는지(읽은 범위 · 못 읽은 앞부분 · 첫 기록)를
 * 숫자와 함께 돌려준다. '지난주'(월~일)와 '최근 7일'(오늘까지 이레)을 가른다 — 앱 달력과 같이 한 주는 월요일에 시작한다.
 * 기록 없음 · 쉰 날로 남긴 기록 · 실제 0 을 섞지 않는다.
 */
export const PERIODS = ['today', 'last3', 'last7', 'this_week', 'last_week', 'last28', 'last90', 'season', 'all', 'range'] as const;
export type Period = (typeof PERIODS)[number];
export type Range = { from: string; to: string };

const DAY = 86_400_000;
const shift = (d: string, by: number) => new Date(Date.parse(`${d}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10);
const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && shift(d, 0) === d;
const lengthOf = (r: Range) => Math.round((Date.parse(`${r.to}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`)) / DAY) + 1;
/** 월요일부터 지난 날 수 */
const sinceMonday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;

/** 기간 이름 → 날짜(오늘까지). 'all' 은 읽을 수 있는 곳부터(from 은 totalsOf 가 자른다). 틀리면 null */
export function periodRange(p: Period, today: string, from?: string | null, to?: string | null): Range | null {
  const back = (n: number): Range => ({ from: shift(today, -(n - 1)), to: today });
  switch (p) {
    case 'today': return back(1);
    case 'last3': return back(3);
    case 'last7': return back(7);
    case 'last28': return back(28);
    case 'last90': return back(90);
    case 'this_week': return { from: shift(today, -sinceMonday(today)), to: today };
    case 'last_week': {
      const mon = shift(today, -sinceMonday(today) - 7);
      return { from: mon, to: shift(mon, 6) };
    }
    case 'season': return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'all': return { from: '2000-01-01', to: today };
    case 'range': {
      if (!isDay(from) || !isDay(to) || from > to || from > today) return null;
      return { from, to: to > today ? today : to };
    }
  }
}

/** 같은 길이의 바로 앞 기간 */
export const priorWindow = (r: Range): Range => ({ from: shift(r.from, -lengthOf(r)), to: shift(r.from, -1) });

/** 견줄 앞 기간 — '이번 주'는 아직 덜 지난 주라 지난주의 같은 요일까지와 견준다. 나머지는 같은 길이의 바로 앞 */
export const priorOf = (p: Period, r: Range): Range => (p === 'this_week' ? { from: shift(r.from, -7), to: shift(r.to, -7) } : priorWindow(r));

export type Totals = {
  asked: Range;
  /** 실제로 읽은 범위 — 코치가 볼 수 있는 가장 이른 날(floor)부터 */
  read: Range;
  /** 물은 앞부분을 읽지 못했다 */
  cut: boolean;
  type: string | null;
  pitches: number;
  sessions: number;
  throwDays: number;
  /** 쉰 날로 남긴 기록 */
  restDays: number;
  first: string | null;
  /** 물은 기간이 모두 읽을 수 있는 범위 앞이다 — 아무것도 읽지 않았다 */
  outside?: true;
};
export function totalsOf(rows: readonly PitchRow[], asked: Range, floor: string, type: string | null): Totals {
  if (asked.to < floor) return { asked, read: asked, cut: true, type, pitches: 0, sessions: 0, throwDays: 0, restDays: 0, first: null, outside: true };
  const read: Range = { from: asked.from < floor ? floor : asked.from, to: asked.to };
  const inside = rows.filter((r) => r.date >= read.from && r.date <= read.to);
  const thrown = inside.filter((r) => !isRestSession(r.type) && (!type || r.type === type));
  return {
    asked, read, cut: asked.from < floor, type,
    pitches: thrown.reduce((n, r) => n + r.count, 0),
    sessions: thrown.length,
    throwDays: new Set(thrown.map((r) => r.date)).size,
    restDays: new Set(inside.filter((r) => isRestSession(r.type)).map((r) => r.date)).size,
    first: thrown.length ? thrown.map((r) => r.date).sort()[0] : null,
  };
}

export type TotalsCompare = { comparable: false; why: 'cut' | 'no-before' | 'no-now' } | { comparable: true; diff: number; pct: number | null };
/** 앞 기간과 견주기 — 한쪽이라도 다 읽지 못했거나 어느 한쪽에 기록이 없으면 견주지 않는다(0 으로 보지 않는다 — 안 던진 것이 아니라 기록이 없는 것이다) */
export function compareTotals(now: Totals, before: Totals): TotalsCompare {
  if (now.cut || before.cut) return { comparable: false, why: 'cut' };
  if (!now.sessions) return { comparable: false, why: 'no-now' };
  if (!before.sessions) return { comparable: false, why: 'no-before' };
  return { comparable: true, ...changeOf(before.pitches, now.pitches) };
}

/** 모델에 주는 줄 — 숫자와 읽은 범위 */
export function totalsFacts(t: Totals): string[] {
  const what = t.type ?? '모든 종류';
  const range = `${t.read.from} ~ ${t.read.to}`;
  const cut = t.cut ? [`- 물은 기간(${t.asked.from < '2001' ? '전체' : `${t.asked.from} ~ ${t.asked.to}`}) 중 ${t.read.from} 앞은 코치가 볼 수 없다(최근 1년만). 읽지 못한 앞부분이 있다고 밝히고 '전체'라고 말하지 않는다.`] : [];
  if (t.outside) return [`- 물은 기간(${t.asked.from} ~ ${t.asked.to})은 코치가 볼 수 있는 최근 1년보다 앞이라 읽지 않았다. 기록이 있는지 없는지 모른다고 말한다.`];
  if (!t.sessions) return [`- ${range} ${what}: 투구 기록이 없다. 안 던졌다는 뜻이 아니다(기록이 없을 뿐).${t.restDays ? ` 쉰 날로 남긴 날 ${t.restDays}일.` : ''}`, ...cut];
  return [
    `- ${range} ${what}: ${t.pitches}구 · 기록 ${t.sessions}번 · 던진 날 ${t.throwDays}일${t.restDays ? ` · 쉰 날로 남긴 날 ${t.restDays}일` : ''} · 이 범위의 첫 기록 ${t.first}`,
    '- 기록이 없는 날은 쉰 날이 아니라 기록이 없는 날이다. 번(기록 수)과 일(던진 날 수)을 섞지 않는다.',
    ...cut,
  ];
}
