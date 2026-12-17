/**
 * 기록 탭 › 운동 상세(2026-12-17, 시안 .claude/shots/records-hevy-v3.png · 코덱스 검토 반영) — exercise-history.exerciseHistory 의 답
 * (lib/workout/history.ts ExerciseHistory)을 화면 모양으로 접는다. DB · 서버 · 화면 없이 순수.
 *
 * 차례: 최고 기록(무게 · 횟수 · 그날이 한 세트에서) → 최근 운동 → 최근 12주 그래프(주 칸) → 이전 운동.
 * - 최고 · 1RM · 양은 서버가 관문을 지난 값으로 이미 셈했다(같은 견줌 열쇠 · 한 손 기준). 여기서는 고르기 · 주 칸 모으기 · 사용자 단위로
 *   바꾸기만 한다(바꾸기는 셈이 끝난 뒤 한 번).
 * - 운동하지 않은 주는 0 이 아니라 빈 칸(null) — 그래프 선이 끊긴다. 지어낸 값이 없다.
 * - 신기록 날은 서버가 운동 화면 · 끝 화면과 같은 잣대로 가른 recordDates 만 쓴다(여기서 다시 가르지 않는다).
 */
import { round1, toWeight, type WeightUnit } from '@/lib/units';
import type { ExerciseHistory, HistoryDay, HistoryKind, HistorySet } from '@/lib/workout/history';

export type DetailMetric = 'top' | 'e1rm' | 'volume' | 'maxReps' | 'reps' | 'longest' | 'hold' | 'sets';

/** 그래프 지표 이름 — 주 칸이라 합은 그 주의 합, 최고는 그 주의 가장 큰 값 */
export const METRIC_LABEL: Record<DetailMetric, string> = {
  top: '최고 중량',
  e1rm: '추정 1RM',
  volume: '총중량',
  maxReps: '한 세트 최다',
  reps: '반복 합계',
  longest: '최장 시간',
  hold: '운동 시간',
  sets: '세트 수',
};

/** 그 주의 가장 큰 값(그날을 읽어 준다) · 그 주의 합 */
const PEAK: ReadonlySet<DetailMetric> = new Set(['top', 'e1rm', 'maxReps', 'longest']);
export const isPeakMetric = (m: DetailMetric) => PEAK.has(m);

/** 한 줄 조각 — 숫자는 굵게, 단위는 작고 옅게, × 는 옅게 */
export type Seg = { t: 'num' | 'unit' | 'x' | 'sep' | 'text'; v: string };

const kgText = (kg: number, unit: WeightUnit) => String(round1(toWeight(kg, unit)));

/** 초 → '45초' · '1분 05초' 조각 */
export function secondsSegs(seconds: number): Seg[] {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (!m) return [{ t: 'num', v: String(s) }, { t: 'unit', v: '초' }];
  return s
    ? [{ t: 'num', v: String(m) }, { t: 'unit', v: '분' }, { t: 'num', v: String(s).padStart(2, '0') }, { t: 'unit', v: '초' }]
    : [{ t: 'num', v: String(m) }, { t: 'unit', v: '분' }];
}

const repsSegs = (reps: number): Seg[] => [{ t: 'num', v: String(reps) }, { t: 'unit', v: '회' }];
const kgSegs = (kg: number, unit: WeightUnit): Seg[] => [{ t: 'num', v: kgText(kg, unit) }, { t: 'unit', v: unit }];

/** 세트 하나의 양(무게 없이) — 버틴 시간이 있으면 시간(유산소는 분), 아니면 횟수 */
function amountSegs(set: Pick<HistorySet, 'reps' | 'holdSeconds'>, inMinutes = false): Seg[] {
  if (set.holdSeconds != null && inMinutes) return [{ t: 'num', v: String(Math.round(set.holdSeconds / 6) / 10) }, { t: 'unit', v: '분' }];
  if (set.holdSeconds != null) return secondsSegs(set.holdSeconds);
  if (set.reps != null) return repsSegs(set.reps);
  return [{ t: 'text', v: '완료' }];
}

/** 세트 줄에 무게를 쓰는가 — 보일 무게(displayKg)가 있는 무게 운동만. 0kg 은 쓰지 않는다 */
const shownKg = (set: HistorySet, kind: HistoryKind) => (kind === 'weight' && set.weightKg != null && set.weightKg > 0 ? set.weightKg : null);

/**
 * 세트 줄 한 칸 — 무게 · 횟수를 따로(세트 표가 열을 맞춘다). 무게를 안 쓰는 운동이면 kg 은 null.
 * 기구 이름은 앞에 붙여 '어느 기구로'를 보인다(견줌은 서버가 같은 기구끼리만).
 */
export type SetCells = { kg: Seg[] | null; amount: Seg[]; setup: string | null };
export function setCells(set: HistorySet, kind: HistoryKind, unit: WeightUnit, inMinutes = false): SetCells {
  const kg = shownKg(set, kind);
  return { kg: kg != null ? kgSegs(kg, unit) : null, amount: amountSegs(set, inMinutes), setup: set.setupLabel ?? null };
}

/**
 * 하루를 한 줄로 — 같은 무게가 이어지면 무게를 한 번만: '30kg × 10회 · 9회 · 8회', 바뀌면 다시: '27.5kg × 10회 · 30kg × 8회 · 7회'.
 * 세트 없이 요약만 남은 날은 '3세트 · 30kg × 10회', 수치가 없으면 '완료'.
 */
export function daySegs(day: HistoryDay, kind: HistoryKind, unit: WeightUnit): Seg[] {
  const out: Seg[] = [];
  if (day.sets?.length) {
    let last: number | null | undefined;
    let lastSetup: string | null | undefined;
    day.sets.forEach((set, i) => {
      if (i) out.push({ t: 'sep', v: '·' });
      const kg = shownKg(set, kind);
      const setup = set.setupLabel ?? null;
      if (setup && setup !== lastSetup) out.push({ t: 'text', v: setup });
      if (kg != null && (kg !== last || setup !== lastSetup)) out.push(...kgSegs(kg, unit), { t: 'x', v: '×' });
      out.push(...amountSegs(set));
      last = kg;
      lastSetup = setup;
    });
    return out;
  }
  if (day.setsDone != null) out.push({ t: 'num', v: String(day.setsDone) }, { t: 'unit', v: '세트' });
  const kg = kind === 'weight' && day.weightKg != null && day.weightKg > 0 ? day.weightKg : null;
  const amount = day.holdSecondsDone != null ? secondsSegs(day.holdSecondsDone) : day.repsDone != null ? repsSegs(day.repsDone) : null;
  if (kg != null || amount) {
    if (out.length) out.push({ t: 'sep', v: '·' });
    if (kg != null) out.push(...kgSegs(kg, unit), ...(amount ? [{ t: 'x', v: '×' } as Seg] : []));
    if (amount) out.push(...amount);
  }
  return out.length ? out : [{ t: 'text', v: '완료' }];
}

/**
 * 세트 중 대표 하나(2026-12-17 시안 5판 — 한 줄에 숫자 덩어리 하나) — 무게 운동은 가장 무거운 무게(같으면 횟수 · 시간이 많은 세트),
 * 무게가 없으면 가장 많은 횟수, 버티기는 가장 긴 시간. same: 모든 세트가 같은 무게 · 양이라 '최고'를 붙일 까닭이 없다.
 */
export function topSetSegs(sets: readonly HistorySet[], kind: HistoryKind, unit: WeightUnit, inMinutes = false): { segs: Seg[]; same: boolean } | null {
  if (!sets.length) return null;
  const amountOf = (s: HistorySet) => s.holdSeconds ?? s.reps ?? -1;
  let best = sets[0];
  for (const s of sets.slice(1)) {
    const a = shownKg(s, kind) ?? -1;
    const b = shownKg(best, kind) ?? -1;
    if (a > b || (a === b && amountOf(s) > amountOf(best))) best = s;
  }
  const kg = shownKg(best, kind);
  const same = sets.every((s) => shownKg(s, kind) === kg && amountOf(s) === amountOf(best) && (s.setupLabel ?? null) === (best.setupLabel ?? null));
  return { segs: [...(kg != null ? [...kgSegs(kg, unit), { t: 'x', v: '×' } as Seg] : []), ...amountSegs(best, inMinutes)], same };
}

/** 하루의 대표 한 줄 — 세트로 남긴 날은 topSetSegs, 요약만 남은 날은 요약의 무게 × 양(세트 수는 따로 적는다) */
export function dayTopSegs(day: HistoryDay, kind: HistoryKind, unit: WeightUnit): Seg[] {
  if (day.sets?.length) return topSetSegs(day.sets, kind, unit)!.segs;
  const kg = kind === 'weight' && day.weightKg != null && day.weightKg > 0 ? day.weightKg : null;
  const amount = day.holdSecondsDone != null ? secondsSegs(day.holdSecondsDone) : day.repsDone != null ? repsSegs(day.repsDone) : null;
  if (kg == null && !amount) return [{ t: 'text', v: '완료' }];
  return [...(kg != null ? kgSegs(kg, unit) : []), ...(kg != null && amount ? [{ t: 'x', v: '×' } as Seg] : []), ...(amount ?? [])];
}

/** 조각을 글 한 줄로(읽어 주기 · 시험) — '30kg × 10회 · 9회', '1분 05초' */
export function segsText(segs: readonly Seg[]): string {
  let out = '';
  segs.forEach((s, i) => {
    const prev = segs[i - 1];
    if (s.t === 'sep') out += ' · ';
    else if (s.t === 'x') out += ' × ';
    else if (s.t === 'unit') out += s.v;
    else out += (prev && (prev.t === 'text' || (prev.t === 'unit' && s.t === 'num') || s.t === 'text') && !out.endsWith(' ') ? ' ' : '') + s.v;
  });
  return out;
}

/** 세트 수 — 세트로 남긴 날은 세트 줄 수, 요약만 남은 날은 적힌 세트 수(모르면 null) */
export const daySetCount = (d: HistoryDay): number | null => (d.sets ? d.sets.length : d.setsDone);

/** 그날 한 지표 값(셀 수 없으면 null) — 정규 단위(kg · 회 · 초) */
export function dayValue(d: HistoryDay, metric: DetailMetric, kind: HistoryKind): number | null {
  switch (metric) {
    case 'top':
      return d.topKg ?? null;
    case 'e1rm':
      return d.e1rm;
    case 'volume':
      return kind === 'weight' ? d.volume : null;
    case 'maxReps': {
      const reps = d.sets ? d.sets.map((s) => s.reps).filter((r): r is number => r != null && r > 0) : d.repsDone != null && d.repsDone > 0 ? [d.repsDone] : [];
      return reps.length ? Math.max(...reps) : null;
    }
    case 'reps':
      return kind === 'reps' ? d.volume : null;
    case 'longest': {
      const xs = d.sets ? d.sets.map((s) => s.holdSeconds).filter((r): r is number => r != null && r > 0) : d.holdSecondsDone != null && d.holdSecondsDone > 0 ? [d.holdSecondsDone] : [];
      return xs.length ? Math.max(...xs) : null;
    }
    case 'hold':
      return kind === 'hold' ? d.volume : null;
    case 'sets': {
      const n = daySetCount(d);
      return n != null && n > 0 ? n : null;
    }
  }
}

/** 이 운동에서 뜻이 있는 그래프 지표 — 값이 하나라도 있는 것만, 운동 종류의 차례대로 */
export function detailMetrics(h: ExerciseHistory): DetailMetric[] {
  const base: DetailMetric[] =
    h.kind === 'weight'
      ? ['top', ...(h.e1rmEligible !== false ? (['e1rm'] as const) : []), 'volume', 'sets']
      : h.kind === 'reps'
        ? ['maxReps', 'reps', 'sets']
        : ['longest', 'hold', 'sets'];
  return base.filter((m) => h.days.some((d) => dayValue(d, m, h.kind) != null));
}

export type RecordsRangeLike = { from: string; to: string };

const shiftKey = (key: string, days: number) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** 주 칸(일~토, 기록 탭 달력 · 통계와 같다) — 끝 칸은 오늘에서 자른다 */
export function weekSlots({ from, to }: RecordsRangeLike): RecordsRangeLike[] {
  const out: RecordsRangeLike[] = [];
  for (let first = from; first <= to; ) {
    const day = new Date(`${first}T00:00:00Z`).getUTCDay();
    const end = shiftKey(first, 6 - day);
    const last = end < to ? end : to;
    out.push({ from: first, to: last });
    first = shiftKey(last, 1);
  }
  return out;
}

export type WeekSeries = {
  slots: RecordsRangeLike[];
  values: (number | null)[];
  /** 최고 지표 — 그 주에서 그 값을 처음 낸 날. 합 지표는 null */
  peakDates: (string | null)[];
  /** 그 주에 값이 있는 날 수 */
  dayCounts: number[];
};

/** 오늘이 든 주(일~토)까지 거꾸로 n 주 */
export function recentWeeks(today: string, weeks = 12): RecordsRangeLike {
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay() - (weeks - 1) * 7);
  return { from: start.toISOString().slice(0, 10), to: today };
}

/** 주 칸으로 모은다 — 최고 지표는 그 주 최댓값, 합 지표는 그 주 합. 값이 없는 주는 null(0 이 아니다) */
export function weekSeries(h: ExerciseHistory, metric: DetailMetric, today: string, weeks = 12): WeekSeries {
  const slots = weekSlots(recentWeeks(today, weeks));
  const values: (number | null)[] = slots.map(() => null);
  const peakDates: (string | null)[] = slots.map(() => null);
  const dayCounts = slots.map(() => 0);
  const peak = isPeakMetric(metric);
  /* 오래된 날부터 — 같은 최댓값이면 먼저 낸 날 */
  for (const d of [...h.days].sort((a, b) => a.date.localeCompare(b.date))) {
    const i = slots.findIndex((s) => d.date >= s.from && d.date <= s.to);
    if (i < 0) continue;
    const v = dayValue(d, metric, h.kind);
    if (v == null) continue;
    dayCounts[i] += 1;
    const had = values[i];
    if (peak) {
      if (had == null || v > had) {
        values[i] = v;
        peakDates[i] = d.date;
      }
    } else values[i] = Math.round(((had ?? 0) + v) * 100) / 100;
  }
  return { slots, values, peakDates, dayCounts };
}

/** 선 그래프를 그릴 만한가 — 값이 있는 주가 둘 이상 */
export const drawable = (s: WeekSeries) => s.values.filter((v) => v != null).length >= 2;

/** 지표 값 조각(사용자 단위) — 그래프 읽어 주기 · 머리 숫자 */
export function metricSegs(metric: DetailMetric, value: number, unit: WeightUnit): Seg[] {
  if (metric === 'top' || metric === 'e1rm') return kgSegs(value, unit);
  if (metric === 'volume') return [{ t: 'num', v: Math.round(toWeight(value, unit)).toLocaleString('ko-KR') }, { t: 'unit', v: unit }];
  if (metric === 'maxReps' || metric === 'reps') return [{ t: 'num', v: value.toLocaleString('ko-KR') }, { t: 'unit', v: '회' }];
  if (metric === 'longest' || metric === 'hold') return secondsSegs(value);
  return [{ t: 'num', v: String(value) }, { t: 'unit', v: '세트' }];
}

export type Hero = { label: string; segs: Seg[]; date: string };

/**
 * 최고 기록 한 줄 — 무게 운동은 가장 무거운 무게와 그 무게로 한 세트의 횟수 · 그날(한 세트에서), 맨몸은 한 세트 최다, 버티기는 최장 시간.
 * 셀 수 없으면 null(빈 칸을 그리지 않는다). 조회가 1년으로 잘렸으면 '최근 1년'을 붙인다 — 전체 최고로 읽히지 않게.
 */
export function heroOf(h: ExerciseHistory, unit: WeightUnit): Hero | null {
  const limited = h.capped ? ' · 최근 기록' : h.windowLimited ? ' · 최근 1년' : '';
  if (h.kind === 'weight') {
    const top = h.heaviestSet ?? (h.bestWeight ? { kg: h.bestWeight.kg, reps: null, date: h.bestWeight.date } : null);
    if (!top) return null;
    const name =
      h.basis === 'perImplement' ? '최고 중량 · 한 손' : h.basis === 'stackSetting' ? '최고 설정값' : h.basis === 'added' ? '최고 추가 무게' : '최고 중량';
    return {
      label: name + limited,
      segs: [...kgSegs(top.kg, unit), ...(top.reps != null ? [{ t: 'x', v: '×' } as Seg, ...repsSegs(top.reps)] : [])],
      date: top.date,
    };
  }
  if (h.kind === 'reps') return h.bestReps ? { label: '한 세트 최다' + limited, segs: repsSegs(h.bestReps.reps), date: h.bestReps.date } : null;
  return h.bestHold ? { label: '최장 시간' + limited, segs: secondsSegs(h.bestHold.seconds), date: h.bestHold.date } : null;
}
