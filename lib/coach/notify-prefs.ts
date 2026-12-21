import { readControls, readItem, type Controls, type ItemChange } from '@/lib/coach/delegation';
import { isCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import { DEFAULT_QUIET, type QuietHours } from '@/lib/coach/proactive-time';
import { NO_RULES, isRuleId, readRules, type CoachRules, type RuleId } from '@/lib/coach/rules';
import { shiftDateKey } from '@/lib/pitch-stats';
import { isTimeZone } from '@/lib/time-zone';

/**
 * 코치가 먼저 보내는 시간 알림 설정(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 3 · 4절) — 순수 파일. CoachProfile.notify 에 둔다.
 * 기본은 꺼짐(사용자가 따로 켠 뒤에만 — 기존 '코치가 먼저 말 걸기'와 별개). 켜려면 계정 시간대 하나를 확인받는다(기기가 여럿이어도 하나, 나라로 정하지 않는다).
 * 언어는 앱이 마지막으로 알려 준 언어(lib/coach/locale.ts) — 앱 밖에서 보내는 알림 글의 언어. 바꾸기는 허용 목록이고, 모르는 칸 · 값이 있으면 아무것도 바꾸지 않는다.
 * 거친 알림 문구(김강단 강한 표현의 잠금 화면 문구)는 강한 표현 동의와 따로, 지금 판의 문구를 보고 확인한 때만 켠다(보내기 직전에 다시 본다).
 */
export const NOTIFY_V = 1;
/** 거친 알림 문구 확인의 판 — 보여 주는 문구가 바뀌면 올린다(옛 확인은 효력 없음) */
export const ROUGH_PUSH_V = 1;

export type NotifyMode = 'normal' | 'brief';
export type NotifyPreview = 'private' | 'summary';
export type NotifyPrefs = {
  on: boolean;
  tz: string | null;
  locale: CoachLocale | null;
  quiet: QuietHours;
  mode: NotifyMode;
  /** 일주일 쉬기 — 이 현지 날짜(포함)까지 보내지 않는다 */
  pausedUntil: string | null;
  /** 기본 AI 코치 주간 리뷰 — 요일(0 일 ~ 6 토) · 하루의 분 */
  weekly: { day: number; minute: number };
  /** 김강단 시작 알림의 기준 시각 — 요일(0 일 ~ 6 토)마다 하루의 분, 없으면 null */
  start: (number | null)[];
  /** 최분석 저녁 돌아보기 시각(분) */
  evening: number;
  preview: NotifyPreview;
  roughPush: { v: number; at: string } | null;
  /**
   * 습관 시각 제안 — 마지막으로 보인 제안 · 받은 · 넘긴 열쇠(같은 제안을 다시 내밀지 않게), 그리고 확인한 습관 시각(confirmed).
   * 확인한 습관은 직접 정한 시각(start)과 따로 둔다 — 직접 정한 시각을 덮지 않고, 직접 정한 시각이 늘 이긴다(2026-12-11 감사 17).
   * confirmed.start 는 요일(0 일 ~ 6 토)마다 하루의 분, tz 는 확인한 때의 계정 시간대(그 시간대에서만 쓴다), at 은 확인한 때(ISO).
   */
  habit: { shown: string | null; taken: string[]; dismissed: string[]; confirmed?: HabitConfirmed | null };
  /** 코치에게 맡기기(lib/coach/rules.ts) — 한 번도 안 고쳤으면 없다(새 규칙은 꺼짐 · 주간 요약은 예전처럼) */
  rules?: CoachRules;
  controls?: Controls;
};
export type HabitConfirmed = { start: (number | null)[]; tz: string; at: string };

const isMinute = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1440;
const isDay = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isKey = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

export const DEFAULT_NOTIFY: Readonly<NotifyPrefs> = Object.freeze({
  on: false,
  tz: null,
  locale: null,
  quiet: { ...DEFAULT_QUIET },
  mode: 'normal',
  pausedUntil: null,
  weekly: { day: 0, minute: 18 * 60 },
  start: [null, null, null, null, null, null, null],
  evening: 20 * 60 + 30,
  preview: 'private',
  roughPush: null,
  habit: { shown: null, taken: [], dismissed: [], confirmed: null },
}) as NotifyPrefs;

const fresh = (): NotifyPrefs => ({
  ...DEFAULT_NOTIFY,
  quiet: { ...DEFAULT_NOTIFY.quiet },
  weekly: { ...DEFAULT_NOTIFY.weekly },
  start: [...DEFAULT_NOTIFY.start],
  habit: { shown: null, taken: [], dismissed: [], confirmed: null },
});
/* confirmed 는 선택 칸 — 읽은 값(readNotifyPrefs)에는 늘 있고, 손으로 만든 설정(시험 · 앱 시험 바탕)에는 없을 수 있다(없음 = null) */
const copyConfirmed = (c: HabitConfirmed | null | undefined): HabitConfirmed | null => (c ? { start: [...c.start], tz: c.tz, at: c.at } : null);
/** 저장된 확인 습관 — 요일 7칸(0~1439 분 또는 비움) · 계정 시간대 · 확인한 때. 하나라도 틀리면 없음, 모든 요일이 비었어도 없음 */
function readConfirmed(raw: unknown): HabitConfirmed | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  if (!Array.isArray(c.start) || c.start.length !== 7 || !isTimeZone(c.tz) || typeof c.at !== 'string') return null;
  const start = (c.start as unknown[]).map((m) => (isMinute(m) ? m : null));
  if ((c.start as unknown[]).some((m) => m !== null && !isMinute(m)) || start.every((m) => m === null)) return null;
  return { start, tz: c.tz, at: c.at };
}

/** 저장된 값 → 설정. 비었거나 모르는 판이면 기본, 망가진 칸은 그 칸만 기본 */
export function readNotifyPrefs(raw: unknown): NotifyPrefs {
  const out = fresh();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (r.v !== NOTIFY_V) return out;
  out.on = r.on === true;
  out.tz = isTimeZone(r.tz) ? r.tz : null;
  out.locale = isCoachLocale(r.locale) ? r.locale : null;
  const q = r.quiet as Record<string, unknown> | undefined;
  if (q && isMinute(q.start) && isMinute(q.end)) out.quiet = { start: q.start, end: q.end };
  out.mode = r.mode === 'brief' ? 'brief' : 'normal';
  out.pausedUntil = typeof r.pausedUntil === 'string' && DATE_RE.test(r.pausedUntil) ? r.pausedUntil : null;
  const w = r.weekly as Record<string, unknown> | undefined;
  if (w && isDay(w.day) && isMinute(w.minute)) out.weekly = { day: w.day, minute: w.minute };
  if (Array.isArray(r.start)) out.start = Array.from({ length: 7 }, (_, i) => (isMinute(r.start && (r.start as unknown[])[i]) ? ((r.start as unknown[])[i] as number) : null));
  if (isMinute(r.evening)) out.evening = r.evening;
  out.preview = r.preview === 'summary' ? 'summary' : 'private';
  const rp = r.roughPush as Record<string, unknown> | null | undefined;
  out.roughPush = rp && Number.isInteger(rp.v) && typeof rp.at === 'string' ? { v: rp.v as number, at: rp.at } : null;
  const h = r.habit as Record<string, unknown> | undefined;
  if (h && typeof h === 'object') {
    out.habit = {
      shown: isKey(h.shown) ? h.shown : null,
      taken: Array.isArray(h.taken) ? h.taken.filter(isKey).slice(-20) : [],
      dismissed: Array.isArray(h.dismissed) ? h.dismissed.filter(isKey).slice(-20) : [],
      confirmed: readConfirmed(h.confirmed),
    };
  }
  if (r.rules) out.rules = readRules(r.rules);
  if (r.controls) out.controls = readControls(r.controls);
  return out;
}

/** 저장할 모양 */
export const notifyJson = (p: NotifyPrefs) => ({
  v: NOTIFY_V,
  ...p,
  quiet: { ...p.quiet },
  weekly: { ...p.weekly },
  start: [...p.start],
  habit: { shown: p.habit.shown, taken: [...p.habit.taken], dismissed: [...p.habit.dismissed], confirmed: copyConfirmed(p.habit.confirmed) },
});

/**
 * 그 요일의 김강단 시작 시각 — 직접 정한 시각, 없으면 확인한 습관 시각(확인한 시간대가 지금 계정 시간대와 같을 때만), 둘 다 없으면 null.
 * 날짜별 계획 시작 시각은 코치 칸(lib/coach/week.ts DaySlot)에 없다 — 생기면 직접 정한 시각 다음 · 습관 앞에 둔다.
 */
export function effectiveStart(p: NotifyPrefs, day: number): number | null {
  const manual = p.start[day];
  if (manual != null) return manual;
  const c = p.habit.confirmed;
  return c && c.tz === p.tz ? (c.start[day] ?? null) : null;
}
/** 요일 7칸의 시작 시각(직접 → 습관) — 설정 화면이 그린다 */
export const effectiveStarts = (p: NotifyPrefs): (number | null)[] => Array.from({ length: 7 }, (_, d) => effectiveStart(p, d));

/** 바꾸기 하나 — 바꾸는 칸만 */
export type NotifyPatch = {
  item?: ItemChange;
  on?: boolean;
  tz?: string;
  quiet?: QuietHours;
  mode?: NotifyMode;
  pause?: 'week' | 'off';
  weekly?: { day: number; minute: number };
  start?: { day: number; minute: number | null };
  evening?: number;
  preview?: NotifyPreview;
  roughPush?: boolean;
  roughAck?: number;
  habit?: 'confirm' | 'dismiss';
  /**
   * 화면에 보인 습관 제안의 열쇠(lib/coach/notify-view.ts CoachNotifyView.habit.key — 요일 · 분 · 시간대를 담는다). 확인 · 넘기기와 함께만.
   * 있으면 지금 제안과 같아야 받는다(다르면 habit-stale — 새 제안을 보고 다시 확인). 옛 앱은 안 보낸다(그때는 직접 정한 시각을 덮지 않는 길로만).
   */
  habitKey?: string;
  /** 맡기기 하나 켜기 · 끄기 */
  rule?: { id: RuleId; on: boolean };
};
const PATCH_KEYS = new Set(['item', 'rule', 'on', 'tz', 'quiet', 'mode', 'pause', 'weekly', 'start', 'evening', 'preview', 'roughPush', 'roughAck', 'habit', 'habitKey']);
const isOfferKey = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128;
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 앱이 보낸 바꾸기를 허용 목록으로 읽는다 — 모르는 칸 · 값이 하나라도 있거나 빈 바꾸기면 null */
export function readNotifyPatch(raw: unknown): NotifyPatch | null {
  if (!plain(raw)) return null;
  const keys = Object.keys(raw);
  if (!keys.length || keys.some((k) => !PATCH_KEYS.has(k))) return null;
  if ('item' in raw) {
    const item = readItem(raw.item);
    return item && keys.length === 1 ? { item } : null;
  }
  const p: NotifyPatch = {};
  if ('on' in raw) {
    if (typeof raw.on !== 'boolean') return null;
    p.on = raw.on;
  }
  if ('tz' in raw) {
    if (!isTimeZone(raw.tz)) return null;
    p.tz = raw.tz;
  }
  if ('quiet' in raw) {
    const q = raw.quiet;
    if (!plain(q) || Object.keys(q).some((k) => k !== 'start' && k !== 'end') || !isMinute(q.start) || !isMinute(q.end)) return null;
    p.quiet = { start: q.start, end: q.end };
  }
  if ('mode' in raw) {
    if (raw.mode !== 'normal' && raw.mode !== 'brief') return null;
    p.mode = raw.mode;
  }
  if ('pause' in raw) {
    if (raw.pause !== 'week' && raw.pause !== 'off') return null;
    p.pause = raw.pause;
  }
  if ('weekly' in raw) {
    const w = raw.weekly;
    if (!plain(w) || Object.keys(w).some((k) => k !== 'day' && k !== 'minute') || !isDay(w.day) || !isMinute(w.minute)) return null;
    p.weekly = { day: w.day, minute: w.minute };
  }
  if ('start' in raw) {
    const s = raw.start;
    if (!plain(s) || Object.keys(s).some((k) => k !== 'day' && k !== 'minute') || !isDay(s.day) || !(s.minute === null || isMinute(s.minute))) return null;
    p.start = { day: s.day, minute: s.minute };
  }
  if ('evening' in raw) {
    if (!isMinute(raw.evening)) return null;
    p.evening = raw.evening;
  }
  if ('preview' in raw) {
    if (raw.preview !== 'private' && raw.preview !== 'summary') return null;
    p.preview = raw.preview;
  }
  if ('rule' in raw) {
    const x = raw.rule;
    if (!plain(x) || Object.keys(x).some((k) => k !== 'id' && k !== 'on') || !isRuleId(x.id) || typeof x.on !== 'boolean') return null;
    p.rule = { id: x.id, on: x.on };
  }
  if ('roughPush' in raw) {
    if (typeof raw.roughPush !== 'boolean') return null;
    /* 켜기는 지금 판의 문구를 보고 확인한 때만 */
    if (raw.roughPush && raw.roughAck !== ROUGH_PUSH_V) return null;
    p.roughPush = raw.roughPush;
    if (raw.roughPush) p.roughAck = ROUGH_PUSH_V;
  } else if ('roughAck' in raw) return null;
  if ('habit' in raw) {
    if (raw.habit !== 'confirm' && raw.habit !== 'dismiss') return null;
    p.habit = raw.habit;
    if ('habitKey' in raw) {
      if (!isOfferKey(raw.habitKey)) return null;
      p.habitKey = raw.habitKey;
    }
  } else if ('habitKey' in raw) return null;
  return p;
}

export type NotifyApply = { ok: true; prefs: NotifyPrefs } | { ok: false; error: 'needs-tz' | 'needs-tough' | 'no-suggestion' | 'habit-stale' | 'needs-on' | 'needs-ai' };
/** 서버가 지금 기록 · 설정으로 다시 셈한 습관 제안 — key 는 받은 · 넘긴 목록의 열쇠(lib/coach/habit.ts), offerKey 는 화면에 보이는 열쇠(요일 · 분 · 시간대) */
export type HabitOffer = { key: string; offerKey: string; days: number[]; minute: number };

/**
 * 바꾸기 적용 — today 는 계정 시간대의 오늘(쉬기 끝 날 셈), toughOn 은 지금 김강단 강한 표현이 켜졌나(거친 문구를 켤 수 있나), now 는 확인 때(ISO).
 * habitPick 은 습관 시각 제안을 받을 때 그 제안(요일 · 분 · 열쇠) — 서버가 지금 기록 · 설정 · 시간대로 다시 셈한 값만 받는다.
 * 확인은 직접 정한 시각(start)을 바꾸지 않고 확인한 습관(habit.confirmed)에만 적는다 — 직접 정한 시각이 늘 이긴다. 보인 제안의 열쇠(habitKey)가 오면
 * 지금 제안의 열쇠(offerKey)와 같아야 한다(다르거나 제안이 사라졌으면 habit-stale). 요일 시작 시각을 직접 지우면 그 요일의 습관도 끈다.
 */
export function applyNotifyPatch(
  p: NotifyPrefs,
  patch: NotifyPatch,
  ctx: { today: string; toughOn: boolean; now: string; /** 지금 AI 동의 — 맡기기를 켤 때 묶는다 */ grant?: string | null; habitPick?: (Omit<HabitOffer, 'offerKey'> & { offerKey?: string }) | null }
): NotifyApply {
  const next: NotifyPrefs = {
    ...p,
    quiet: { ...p.quiet },
    weekly: { ...p.weekly },
    start: [...p.start],
    habit: { shown: p.habit.shown, taken: [...p.habit.taken], dismissed: [...p.habit.dismissed], confirmed: copyConfirmed(p.habit.confirmed) },
  };
  if (patch.tz !== undefined) next.tz = patch.tz;
  if (patch.on !== undefined) {
    if (patch.on && !next.tz) return { ok: false, error: 'needs-tz' };
    next.on = patch.on;
  }
  if (patch.quiet) next.quiet = patch.quiet;
  if (patch.mode) next.mode = patch.mode;
  if (patch.pause === 'week') next.pausedUntil = shiftDateKey(ctx.today, 6);
  if (patch.pause === 'off') next.pausedUntil = null;
  if (patch.weekly) next.weekly = patch.weekly;
  if (patch.start) {
    next.start[patch.start.day] = patch.start.minute;
    /* 직접 지우면 그 요일은 습관으로도 보내지 않는다(사용자가 끌 수 있게). 직접 정하면 직접 정한 시각이 이긴다(습관 칸은 남는다) */
    const c = next.habit.confirmed;
    if (patch.start.minute === null && c) {
      c.start[patch.start.day] = null;
      if (c.start.every((m) => m === null)) next.habit.confirmed = null;
    }
  }
  if (patch.evening !== undefined) next.evening = patch.evening;
  if (patch.preview) next.preview = patch.preview;
  if (patch.roughPush !== undefined) {
    if (patch.roughPush && !ctx.toughOn) return { ok: false, error: 'needs-tough' };
    next.roughPush = patch.roughPush ? { v: ROUGH_PUSH_V, at: ctx.now } : null;
  }
  if (patch.rule) {
    const { id, on } = patch.rule;
    const was = next.rules ?? NO_RULES;
    if (id === 'weekly') next.rules = { ...was, weeklyOff: !on };
    else if (!on) next.rules = { ...was, [id]: null };
    else {
      if (!next.on) return { ok: false, error: 'needs-on' };
      if (!ctx.grant) return { ok: false, error: 'needs-ai' };
      /* 켠 때부터 생긴 일만 본다 */
      next.rules = { ...was, [id]: { at: ctx.now, grant: ctx.grant } };
    }
  }
  if (patch.habit) {
    const pick = ctx.habitPick;
    /* 보인 제안이 있었는데 지금 제안이 없거나 다르면 — 새 기록 · 설정 · 시간대로 바뀐 것(새로 보고 다시 확인). 보이는 열쇠가 따로 없으면 받은 · 넘긴 열쇠로 견준다 */
    if (patch.habitKey !== undefined && (!pick || (pick.offerKey ?? pick.key) !== patch.habitKey)) return { ok: false, error: 'habit-stale' };
    if (!pick) return { ok: false, error: 'no-suggestion' };
    if (patch.habit === 'confirm') {
      if (!next.tz) return { ok: false, error: 'needs-tz' };
      /* 다른 시간대에서 확인한 습관은 버리고 새로(시간대가 다르면 쓰지 않으니) */
      const base = next.habit.confirmed && next.habit.confirmed.tz === next.tz ? next.habit.confirmed.start : Array.from({ length: 7 }, () => null);
      const start = [...base];
      /* 습관 칸에만 적는다 — 직접 정한 요일이 섞여 있어도 그 요일은 직접 정한 시각이 이긴다(effectiveStart). 서버는 제안에서 직접 정한 요일을 미리 뺀다 */
      for (const d of pick.days) start[d] = pick.minute;
      if (start.some((m) => m !== null)) next.habit.confirmed = { start, tz: next.tz, at: ctx.now };
      next.habit.taken = [...next.habit.taken.filter((k) => k !== pick.key), pick.key].slice(-20);
    } else next.habit.dismissed = [...next.habit.dismissed.filter((k) => k !== pick.key), pick.key].slice(-20);
    next.habit.shown = pick.key;
  }
  return { ok: true, prefs: next };
}

/** 일주일 쉬기 중인가(그 날 포함) */
export const isPaused = (p: NotifyPrefs, today: string) => p.pausedUntil !== null && today <= p.pausedUntil;

/** 거친 알림 문구가 지금 효력이 있나 — 지금 판의 확인 + 지금 김강단 강한 표현이 켜짐(보내기 직전에 다시 본다) */
export const effectiveRoughPush = (p: NotifyPrefs, toughOnNow: boolean) => toughOnNow && p.roughPush !== null && p.roughPush.v === ROUGH_PUSH_V;

/**
 * 앱이 알려 준 언어를 저장값에 남긴다(앱 밖에서 보내는 알림 글의 언어) — 저장값이 없거나 같으면 null(쓸 것 없음). 다른 칸은 그대로 둔다.
 * 언어는 앱 표시 언어(요청 머리 x-bp-lang)에서만 온다 — 나라 · 시간대로 짐작하지 않는다.
 */
export function withLocale(raw: unknown, locale: CoachLocale): ReturnType<typeof notifyJson> | null {
  const p = readNotifyPrefs(raw);
  if (p.locale === locale) return null;
  return notifyJson({ ...p, locale });
}
