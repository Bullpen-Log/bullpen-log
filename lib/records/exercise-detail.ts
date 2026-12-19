/**
 * 기록 탭 › 운동 상세(2026-12-19 김민 확정 시안 23 · 24) — exercise-history.exerciseHistory 의 답(lib/workout/history.ts ExerciseHistory)을
 * 화면 모양으로 접는다. DB · 서버 · 화면 없이 순수.
 *
 * 차례: 수치 세 칸(최고 · 1RM 또는 하루 최다 · 운동한 날) → 추이(운동한 날마다 한 점) → 횟수별 최고 → 기록 표(날짜 · 최고 세트 · 볼륨).
 * - 최고 · 1RM · 양 · 횟수별 최고는 서버가 관문을 지난 값으로 이미 셈했다(같은 견줌 열쇠 · 한 손 기준). 여기서는 고르기 · 사용자 단위로
 *   바꾸기만 한다(바꾸기는 셈이 끝난 뒤 한 번).
 * - 값이 없는 날은 점을 찍지 않는다. 지어낸 값이 없다.
 * - 신기록 날은 서버가 운동 화면 · 끝 화면과 같은 잣대로 가른 recordDates 만 쓴다(여기서 다시 가르지 않는다).
 */
import { round1, toWeight, type WeightUnit } from '@/lib/units';
import type { ExerciseHistory, HistoryDay, HistoryKind, HistorySet } from '@/lib/workout/history';

export type DetailMetric = 'top' | 'e1rm' | 'volume' | 'maxReps' | 'reps' | 'longest' | 'hold' | 'sets';

/** 추이 고르개 이름 — 날마다 한 점: 최고는 그날 가장 큰 값, 합은 그날 합 */
export const METRIC_LABEL: Record<DetailMetric, string> = {
  top: '무게',
  e1rm: '1RM',
  volume: '볼륨',
  maxReps: '최다',
  reps: '합계',
  longest: '최장',
  hold: '합계',
  sets: '세트',
};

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
      ? ['top', ...(h.e1rmEligible !== false ? (['e1rm'] as const) : []), 'volume']
      : h.kind === 'reps'
        ? ['maxReps', 'reps']
        : ['longest', 'hold'];
  return base.filter((m) => h.days.some((d) => dayValue(d, m, h.kind) != null));
}

export type DayPoint = { date: string; value: number };

/** 운동한 날마다 한 점(오래된 날부터, 정규 단위) — 값을 셀 수 없는 날은 뺀다 */
export function daySeries(h: ExerciseHistory, metric: DetailMetric): DayPoint[] {
  const out: DayPoint[] = [];
  for (const d of h.days) {
    const value = dayValue(d, metric, h.kind);
    if (value != null) out.push({ date: d.date, value });
  }
  return out.reverse();
}

/** 처음 → 최고 — 첫 기록보다 오른 적이 있을 때만(같은 최고면 먼저 낸 날) */
export function growthOf(points: readonly DayPoint[]): { first: number; best: number; bestDate: string } | null {
  if (points.length < 2) return null;
  const best = points.reduce((a, b) => (b.value > a.value ? b : a));
  return best.value > points[0].value ? { first: points[0].value, best: best.value, bestDate: best.date } : null;
}

/** 지표 값 조각(사용자 단위) — 그래프 읽어 주기 · 머리 숫자 */
export function metricSegs(metric: DetailMetric, value: number, unit: WeightUnit): Seg[] {
  if (metric === 'top' || metric === 'e1rm') return kgSegs(value, unit);
  if (metric === 'volume') return [{ t: 'num', v: Math.round(toWeight(value, unit)).toLocaleString('ko-KR') }, { t: 'unit', v: unit }];
  if (metric === 'maxReps' || metric === 'reps') return [{ t: 'num', v: value.toLocaleString('ko-KR') }, { t: 'unit', v: '회' }];
  if (metric === 'longest' || metric === 'hold') return secondsSegs(value);
  return [{ t: 'num', v: String(value) }, { t: 'unit', v: '세트' }];
}

/** '12.17' — 표 · 수치 칸의 짧은 날짜 */
export const shortDate = (key: string) => `${Number(key.slice(5, 7))}.${Number(key.slice(8, 10))}`;

/** 무게 × 횟수 줄에서는 '회'를 뺀다('77.5kg × 5') — 날짜 기록 상세의 세트 줄과 같은 글. 횟수만 있는 줄은 그대로 '12회' */
export function compactText(segs: readonly Seg[]): string {
  const hasX = segs.some((s) => s.t === 'x');
  return segsText(hasX ? segs.filter((s) => !(s.t === 'unit' && s.v === '회')) : segs);
}

export type SummaryCell = { label: string; value: string; sub: string | null };

/**
 * 머리 수치 칸(최대 셋) — 무게 운동: 최고 무게(그 세트의 횟수 · 그날) · 추정 1RM(계약이 허용할 때, 아니면 하루 최다 볼륨) · 운동한 날.
 * 맨몸: 한 세트 최다 · 하루 최다 · 운동한 날. 버티기: 최장 시간 · 하루 최다 · 운동한 날. 셀 수 없는 칸은 뺀다(빈 칸을 그리지 않는다).
 */
export function summaryCells(h: ExerciseHistory, unit: WeightUnit): SummaryCell[] {
  const cells: SummaryCell[] = [];
  const sumMetric: DetailMetric = h.kind === 'weight' ? 'volume' : h.kind === 'reps' ? 'reps' : 'hold';
  const bestDay = h.days.reduce<HistoryDay | null>((best, d) => (d.volume != null && (best?.volume == null || d.volume >= best.volume) ? d : best), null);
  const dayCell = (label: string): SummaryCell | null =>
    bestDay?.volume != null ? { label, value: segsText(metricSegs(sumMetric, bestDay.volume, unit)), sub: shortDate(bestDay.date) } : null;
  if (h.kind === 'weight') {
    const top = h.heaviestSet ?? (h.bestWeight ? { kg: h.bestWeight.kg, reps: null, date: h.bestWeight.date } : null);
    if (top) {
      const label = h.basis === 'perImplement' ? '한 손 최고' : h.basis === 'stackSetting' ? '최고 설정값' : h.basis === 'added' ? '최고 추가 무게' : '최고 무게';
      cells.push({ label, value: segsText(kgSegs(top.kg, unit)), sub: `${top.reps != null ? `${top.reps}회 · ` : ''}${shortDate(top.date)}` });
    }
    if (h.e1rmEligible !== false && h.bestSet) cells.push({ label: '추정 1RM', value: segsText(kgSegs(h.bestSet.e1rm, unit)), sub: shortDate(h.bestSet.date) });
    else {
      const cell = dayCell('하루 최다 볼륨');
      if (cell) cells.push(cell);
    }
  } else {
    if (h.kind === 'reps' && h.bestReps) cells.push({ label: '한 세트 최다', value: segsText(repsSegs(h.bestReps.reps)), sub: shortDate(h.bestReps.date) });
    if (h.kind === 'hold' && h.bestHold) cells.push({ label: '최장 시간', value: segsText(secondsSegs(h.bestHold.seconds)), sub: shortDate(h.bestHold.date) });
    const cell = dayCell('하루 최다');
    if (cell) cells.push(cell);
  }
  cells.push({ label: '운동한 날', value: `${h.total}일`, sub: `최근 4주 ${h.last28}일` });
  return cells;
}

/**
 * 암케어 동작의 기록 표 한 줄 — 한 양('2 × 15회', 세트마다 다르면 '15 · 12회')과 그날 쓴 가장 무거운 무게(없으면 null).
 * 암케어는 최고를 견주지 않는다 — 한 그대로만 적는다.
 */
export function careRow(day: HistoryDay, unit: WeightUnit): { amount: string; kg: string | null } {
  const kgs = (day.sets ? day.sets.map((s) => s.weightKg) : [day.weightKg]).filter((v): v is number => v != null && v > 0);
  const kg = kgs.length ? segsText(kgSegs(Math.max(...kgs), unit)) : null;
  if (day.sets?.length) {
    const each = day.sets.map((s) => segsText(amountSegs(s)));
    if (each.every((a) => a === each[0])) return { amount: `${each.length} × ${each[0]}`, kg };
    /* 모두 횟수면 '회'는 끝에 한 번만 */
    const reps = each.every((a) => /^\d+회$/.test(a));
    return { amount: reps ? `${each.map((a) => a.slice(0, -1)).join(' · ')}회` : each.join(' · '), kg };
  }
  const one = day.holdSecondsDone != null ? segsText(secondsSegs(day.holdSecondsDone)) : day.repsDone != null ? `${day.repsDone}회` : null;
  return { amount: one ? (day.setsDone != null ? `${day.setsDone} × ${one}` : one) : day.setsDone != null ? `${day.setsDone}세트` : '완료', kg };
}

/** 기록 표 한 줄 — 최고 세트 · 그날 양(볼륨 · 횟수 합 · 시간 합). 요약으로 어림한 양은 '약' */
export function dayRow(day: HistoryDay, kind: HistoryKind, unit: WeightUnit): { top: string; amount: string } {
  const sumMetric: DetailMetric = kind === 'weight' ? 'volume' : kind === 'reps' ? 'reps' : 'hold';
  return {
    top: compactText(dayTopSegs(day, kind, unit)),
    amount: day.volume != null ? `${day.approx ? '약 ' : ''}${segsText(metricSegs(sumMetric, day.volume, unit))}` : '–',
  };
}
