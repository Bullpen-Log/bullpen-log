import { shiftDateKey } from '@/lib/pitch-stats';
import { RATED_SESSION_TYPES } from '@/lib/pitch-satisfaction';
import { toWeight, type WeightUnit } from '@/lib/units';
import type { SlotState } from '@/lib/coach/status';
import { weekdayOf, type DaySlot } from '@/lib/coach/week';
import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';

/**
 * 코치 주간 리뷰(docs/designs/ai-coach.md 10-5 U37) — 한 주 칸 + 기록 → 숫자 몇 개와 정해진 문장(AI 없이, 6단계에서 다듬을 수 있음). 진단은 하지 않는다.
 * 보이는 때: 일요일 18시(한국) ~ 월요일 — 일요일엔 이번 주, 월요일엔 지난주. [확인]하면 접힌다(CoachWeek.reviewAckAt). 순수 파일.
 * 2026-12-11(docs/work-orders/coach-final-dec11.md 4 · 5절): 앱이 쓰는 글이라 한국어는 격식체, 영어 · 일본어 글을 둔다(locale — 기본 한국어).
 * 기록이 없는 날을 '못 했다'고 단정하지 않는다 — 앱이 아는 것은 그날 기록이 없다는 것뿐이다(앱 밖 운동 · 늦은 동기화가 있을 수 있다).
 */
export const REVIEW_FROM_HOUR = 18;

/** 지금 보일 리뷰의 주(월요일) — 창 밖이면 null */
export function reviewWeekOf(todayKey: string, hour: number): string | null {
  const wd = weekdayOf(todayKey);
  if (wd === 6 && hour >= REVIEW_FROM_HOUR) return shiftDateKey(todayKey, -6);
  if (wd === 0) return shiftDateKey(todayKey, -7);
  return null;
}

/*
 * 주간 알림이 연 그 주 리뷰(2026-12-11 최종 검수). 시간 알림은 선수가 고른 요일 · 시각(수요일이든)에 가는데 코치 탭은 위의 창(한국 일요일 저녁 ~ 월요일)에서만
 * 리뷰를 보여, 창 밖에 온 알림을 누르면 약속한 리뷰가 없었다. 알림은 돌아보는 주의 월요일을 주소에 싣고(/coach?review=YYYY-MM-DD), 코치 탭은 그 값이
 * 이 규칙을 지날 때만 창과 상관없이 그 주를 연다. 주소를 모르는 옛 앱은 그냥 /coach — 원래 창 그대로.
 */
/** 이만큼(주) 지난 주까지만 주소로 연다 — 알림이 버려지는 때보다 넉넉하게, 오래된 링크로 옛 주를 한없이 열지는 않게 */
export const REVIEW_LINK_WEEKS = 4;

/** 주간 알림의 주소 — 돌아보는 주의 월요일 */
export const reviewLinkOf = (weekStart: string): string => `/coach?review=${weekStart}`;

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
/* 2026-13-01 처럼 모양만 맞는 값은 Date 가 Invalid 라 toISOString 이 던진다 — 먼저 수인지 본다 */
const isRealDate = (k: string) => {
  if (!DATE_KEY.test(k)) return false;
  const d = new Date(`${k}T12:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === k;
};

/** 주소에서 그 주를 꺼낸다 — 코치 탭(/coach)의 review 값이 날짜일 때만(앱 껍데기가 알림을 누를 때 쓴다) */
export function reviewWeekOfHref(href: string | null | undefined): string | null {
  if (typeof href !== 'string') return null;
  const [path, query = ''] = href.split('?');
  if (path !== '/coach') return null;
  const v = new URLSearchParams(query).get('review');
  return v && isRealDate(v) ? v : null;
}

/** 주소로 넘어온 주를 열어도 되나 — 월요일 · 이번 주를 넘지 않음 · REVIEW_LINK_WEEKS 주 안. 아니면 null(원래 창 그대로) */
export function linkedReviewWeek(raw: unknown, todayKey: string): string | null {
  if (typeof raw !== 'string' || !isRealDate(raw) || weekdayOf(raw) !== 0) return null;
  const thisWeek = shiftDateKey(todayKey, -weekdayOf(todayKey));
  if (raw > thisWeek || raw < shiftDateKey(thisWeek, -7 * REVIEW_LINK_WEEKS)) return null;
  return raw;
}

/** 같은 움직임이 이만큼 넘게(날 수) 불편했으면 '전문가와 상의' 한 줄 — 설계 '두 번 넘게' */
export const REPEAT_DISCOMFORT_DAYS = 2;

export type WeekReview = {
  weekStart: string;
  planned: number;
  done: number;
  /** 계획 밖 날에 한 것(쉬는 날에 암케어 등) */
  extra: number;
  missed: number;
  effortAvg: number | null;
  /** 불편 동작이 여러 날 되풀이됐나 */
  repeated: boolean;
  lines: string[];
};

const PLANNED = new Set<DaySlot['items'][number]['kind']>(['train', 'program', 'mechanics']);

const locOf = (l: unknown): CoachLocale => (isCoachLocale(l) ? l : DEFAULT_COACH_LOCALE);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** 리뷰 줄 — 언어마다. 한국어는 격식체 · 줄표 없음 · '못 했다' 없음 */
const REVIEW_COPY: Record<
  CoachLocale,
  {
    planned: (planned: number, done: number) => string;
    none: string;
    extra: (n: number) => string;
    effort: (avg: number, trend: 'harder' | 'easier' | null) => string;
    effortOne: (avg: number) => string;
    noRecord: (n: number) => string;
    repeated: string;
  }
> = {
  ko: {
    planned: (p, d) => `계획한 ${p}일 중 ${d}일 운동을 기록했습니다.`,
    none: '계획한 운동이 없었습니다.',
    extra: (n) => `계획 밖에도 ${n}일 운동을 기록했습니다.`,
    effort: (a, t) => (t === 'harder' ? `힘듦은 평균 ${a}/10이었고, 갈수록 힘들어졌습니다.` : t === 'easier' ? `힘듦은 평균 ${a}/10이었고, 갈수록 편해졌습니다.` : `힘듦은 평균 ${a}/10이었습니다.`),
    effortOne: (a) => `힘듦은 ${a}/10이었습니다.`,
    noRecord: (n) => `계획한 날 중 ${n}일은 운동 기록이 없습니다. 바쁜 주에는 [이번 주 일정 줄이기]로 계획을 줄일 수 있습니다.`,
    repeated: '같은 동작이 여러 번 불편했습니다. 계속 불편하면 전문가와 상의해 주십시오.',
  },
  en: {
    planned: (p, d) => `You logged ${d} of ${p} planned ${plural(p, 'day', 'days')}.`,
    none: 'There were no planned workouts.',
    extra: (n) => `You also logged ${n} unplanned ${plural(n, 'day', 'days')}.`,
    effort: (a, t) => (t === 'harder' ? `Average effort was ${a}/10, and it got harder as the week went on.` : t === 'easier' ? `Average effort was ${a}/10, and it got easier as the week went on.` : `Average effort was ${a}/10.`),
    effortOne: (a) => `Effort was ${a}/10.`,
    noRecord: (n) => `${n} planned ${plural(n, 'day has', 'days have')} no workout record. In a busy week, you can scale back the plan.`,
    repeated: 'The same movement was uncomfortable several times. If it continues, please talk to a professional.',
  },
  ja: {
    planned: (p, d) => `計画した${p}日のうち${d}日のトレーニングを記録しました。`,
    none: '計画したトレーニングはありませんでした。',
    extra: (n) => `計画外にも${n}日のトレーニングを記録しました。`,
    effort: (a, t) => (t === 'harder' ? `きつさは平均${a}/10で、だんだんきつくなりました。` : t === 'easier' ? `きつさは平均${a}/10で、だんだん楽になりました。` : `きつさは平均${a}/10でした。`),
    effortOne: (a) => `きつさは${a}/10でした。`,
    noRecord: (n) => `計画した日のうち${n}日はトレーニングの記録がありません。忙しい週は計画を減らせます。`,
    repeated: '同じ動きで何度か違和感がありました。続く場合は専門家に相談してください。',
  },
};

export function buildReview(input: {
  weekStart: string;
  slots: readonly DaySlot[];
  states: readonly SlotState[];
  /** 날짜 → 그날 운동 힘듦(1~10) */
  efforts: Readonly<Record<string, number>>;
  /** 날짜 → 그날 고른 불편 동작의 움직임 열쇠(없으면 운동 id) */
  discomfort: Readonly<Record<string, readonly string[]>>;
  /** 늘어난 것 한 줄(growthLineOf) — 없으면 안 싣는다 */
  growth?: string | null;
  /** 글의 언어(기본 한국어) */
  locale?: CoachLocale;
}): WeekReview {
  const { slots, states } = input;
  /* 틀이 생기기 전에 지난 날(late)은 계획한 날로 세지 않는다 */
  const plannedAt = slots.map((s) => !s.late && s.items.some((x) => PLANNED.has(x.kind)));
  const planned = plannedAt.filter(Boolean).length;
  const done = slots.filter((_, i) => plannedAt[i] && states[i] === 'done').length;
  const extra = slots.filter((_, i) => !plannedAt[i] && states[i] === 'done').length;
  const missed = states.filter((s) => s === 'missed').length;
  const days = slots.map((s) => input.efforts[s.date]).filter((x): x is number => typeof x === 'number');
  const effortAvg = days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null;
  const seen = new Map<string, number>();
  for (const s of slots) for (const k of new Set(input.discomfort[s.date] ?? [])) seen.set(k, (seen.get(k) ?? 0) + 1);
  const repeated = [...seen.values()].some((n) => n > REPEAT_DISCOMFORT_DAYS);

  const t = REVIEW_COPY[locOf(input.locale)];
  const lines: string[] = [];
  lines.push(planned ? t.planned(planned, done) : t.none);
  if (input.growth) lines.push(input.growth);
  if (extra) lines.push(t.extra(extra));
  if (days.length >= 2) {
    const d = days[days.length - 1] - days[0];
    lines.push(t.effort(effortAvg as number, d >= 2 ? 'harder' : d <= -2 ? 'easier' : null));
  } else if (effortAvg != null) lines.push(t.effortOne(effortAvg));
  /* 기록이 없는 날만 말한다 — 운동을 안 했다고 단정하지 않는다 */
  if (missed >= 2) lines.push(t.noRecord(missed));
  if (repeated) lines.push(t.repeated);
  return { weekStart: input.weekStart, planned, done, extra, missed, effortAvg, repeated, lines };
}

/* ─────────── 늘어난 것 한 줄(2026-11-21 김민: AI 코치 검토 4번 — 리뷰가 '얼마나 했나'만 말했다) ─────────── */

/** 무게: 이번 주 전 이만큼 안의 가장 최근 기록과 견준다 */
export const GROWTH_LOOKBACK_DAYS = 56;
/** 만족도: 그 주 기록이 이만큼 넘고(이상) 앞 3주도 이만큼일 때, 평균이 이만큼 넘게 오르면 */
export const GROWTH_FEEL_WEEKS = 3;
export const GROWTH_FEEL_MIN = 2;
export const GROWTH_FEEL_STEP = 0.5;

export type GrowthInput = {
  weekStart: string;
  /** 무게를 적은 세트 · 운동 체크(그 주 끝까지 · GROWTH_LOOKBACK_DAYS 앞부터) */
  lifts: readonly { date: string; name: string; weightKg: number | null; reps: number | null }[];
  /** 투구 기록(그 주 끝까지 · 앞 3주부터) */
  pitches: readonly { date: string; sessionType: string; satisfaction: number | null }[];
  /** 그 주에 다시 잰 3D 를 처방 비교에 이었나 */
  rechecked: boolean;
  unit: WeightUnit;
  /** 글의 언어(기본 한국어) */
  locale?: CoachLocale;
};

/** 늘어난 것 한 줄 — 언어마다. 한국어는 격식체 · '이번 주' 없음(월요일엔 지난주 리뷰) */
const GROWTH_COPY: Record<
  CoachLocale,
  { weight: (now: string, prev: string, diff: string) => string; reps: (now: string, n: number) => string; feel: (now: number, prior: number) => string; recheck: string }
> = {
  ko: {
    weight: (now, prev, diff) => `${now}, 지난 기록 ${prev}보다 ${diff} 올렸습니다.`,
    reps: (now, n) => `${now}, 지난 기록보다 ${n}회 더 했습니다.`,
    feel: (a, b) => `투구 만족도 평균 ${a}, 그 전 3주 ${b}보다 올랐습니다.`,
    recheck: '3D 동작 분석을 다시 재서 처방 비교에 이었습니다. 비교는 메커니즘 드릴 화면에서 확인할 수 있습니다.',
  },
  en: {
    weight: (now, prev, diff) => `${now}, up ${diff} from your last record of ${prev}.`,
    reps: (now, n) => `${now}, ${n} more ${n === 1 ? 'rep' : 'reps'} than your last record.`,
    feel: (a, b) => `Average pitching satisfaction ${a}, up from ${b} over the previous 3 weeks.`,
    recheck: 'You re-filmed a 3D motion analysis and linked it to your plan comparison. See the comparison on the mechanics drill screen.',
  },
  ja: {
    weight: (now, prev, diff) => `${now}、前回の記録${prev}から${diff}上がりました。`,
    reps: (now, n) => `${now}、前回の記録より${n}回多くできました。`,
    feel: (a, b) => `投球の満足度は平均${a}で、その前の3週間の${b}より上がりました。`,
    recheck: '3D動作分析を撮り直して、処方の比較につなげました。比較はメカニクスドリルの画面で確認できます。',
  },
};

type Best = { w: number; r: number };
const better = (a: Best, b: Best) => a.w > b.w || (a.w === b.w && a.r > b.r);
const weightText = (kg: number, unit: WeightUnit) => `${Math.round(toWeight(kg, unit) * 10) / 10}${unit}`;

/**
 * 그 주에 늘어난 것 — 하나만, 이 차례로: ① 무게(그 주 가장 무거운 세트가 그 전 가장 최근 날보다 무게가 올랐고 횟수가 같거나 많음,
 * 또는 같은 무게에 횟수가 늘음) ② 투구 만족도(그 주 평균이 앞 3주보다 0.5 넘게) ③ 3D 다시 재기를 이음(사실만 — 좋아졌다는 말은 안 함).
 * 없으면 null(지어낸 칭찬을 안 한다). '이번 주'라는 말은 안 쓴다 — 월요일엔 지난주 리뷰를 보인다.
 */
export function growthLineOf(x: GrowthInput): string | null {
  const end = shiftDateKey(x.weekStart, 6);
  const inWeek = (d: string) => d >= x.weekStart && d <= end;
  const oldest = shiftDateKey(x.weekStart, -GROWTH_LOOKBACK_DAYS);
  const byName = new Map<string, Map<string, Best>>();
  for (const l of x.lifts) {
    if (!l.weightKg || l.weightKg <= 0 || !l.reps || l.reps <= 0 || l.date > end || l.date < oldest) continue;
    const days = byName.get(l.name) ?? new Map<string, Best>();
    const b = { w: l.weightKg, r: l.reps };
    const prev = days.get(l.date);
    if (!prev || better(b, prev)) days.set(l.date, b);
    byName.set(l.name, days);
  }
  let pick: { name: string; t: Best; p: Best } | null = null;
  for (const [name, days] of [...byName.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const week = [...days.entries()].filter(([d]) => inWeek(d)).map(([, b]) => b);
    const before = [...days.keys()].filter((d) => d < x.weekStart).sort().at(-1);
    if (!week.length || !before) continue;
    const t = week.reduce((a, b) => (better(b, a) ? b : a));
    const p = days.get(before)!;
    if (!((t.w > p.w && t.r >= p.r) || (t.w === p.w && t.r > p.r))) continue;
    const gain = (c: { t: Best; p: Best }) => [c.t.w / c.p.w, c.t.r - c.p.r];
    if (!pick) pick = { name, t, p };
    else {
      const [gw, gr] = gain({ t, p }), [pw, pr] = gain(pick);
      if (gw > pw || (gw === pw && gr > pr)) pick = { name, t, p };
    }
  }
  const copy = GROWTH_COPY[locOf(x.locale)];
  if (pick) {
    const { name, t, p } = pick;
    const now = `${name} ${weightText(t.w, x.unit)}×${t.r}`;
    return t.w > p.w ? copy.weight(now, `${weightText(p.w, x.unit)}×${p.r}`, weightText(t.w - p.w, x.unit)) : copy.reps(now, t.r - p.r);
  }
  const from = shiftDateKey(x.weekStart, -7 * GROWTH_FEEL_WEEKS);
  const rated = x.pitches.filter((l) => l.satisfaction != null && (RATED_SESSION_TYPES as readonly string[]).includes(l.sessionType));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const now = rated.filter((l) => inWeek(l.date)).map((l) => l.satisfaction!);
  const prior = rated.filter((l) => l.date >= from && l.date < x.weekStart).map((l) => l.satisfaction!);
  if (now.length >= GROWTH_FEEL_MIN && prior.length >= GROWTH_FEEL_MIN && avg(now) - avg(prior) >= GROWTH_FEEL_STEP) {
    const r = (v: number) => Math.round(v * 10) / 10;
    return copy.feel(r(avg(now)), r(avg(prior)));
  }
  return x.rechecked ? copy.recheck : null;
}
