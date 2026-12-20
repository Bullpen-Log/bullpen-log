import { isTopic, readItem, type ItemChange, type Topic } from '@/lib/coach/delegation';
import { isDay as isDateKey } from '@/lib/coach/period';
import type { NotifyPatch } from '@/lib/coach/notify-prefs';
import type { CoachNotifyView } from '@/lib/coach/notify-view';
import { NUDGE_KINDS, type NudgeKind } from '@/lib/coach/proactive-copy';
import { RULE_IDS, RULE_KIND, type RuleId } from '@/lib/coach/rules';
import { COACH_IDS, type CoachId } from '@/lib/coach/style';
import type { CoachCopy } from './i18n';

/**
 * 코치 알림 시간 설정의 순수 규칙(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 4절) — 화면(notify-settings.tsx)이 보내는 바꾸기는
 * 모두 여기서 만든다(lib/coach/notify-prefs.ts readNotifyPatch 가 받는 모양 그대로 — 시험이 견준다). 바꾸는 칸만 담는다.
 * 켜기는 계정 시간대를 확인받은 뒤에만 — 이 기기 시간대(없으면 이미 확인한 계정 시간대)를 함께 보낸다. 거친 잠금 화면 문구는 그 문구를 보여 주고 따로 확인한 때만.
 * 시험: scripts/native-coach-l10n-selftest.mts
 */

const isMinute = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1440;
const isDay = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6;
const isCoach = (v: unknown): v is CoachId => typeof v === 'string' && (COACH_IDS as readonly string[]).includes(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/** 서버 값 → 화면 값. 모양이 크게 틀리면 null(옛 서버 · 자리만 둔 서버) — 모르는 칸은 안전한 쪽(꺼짐 · 기본 문장)으로 */
export function notifyViewOf(raw: unknown): CoachNotifyView | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const q = r.quiet as Record<string, unknown> | undefined;
  const w = r.weekly as Record<string, unknown> | undefined;
  if (!q || !isMinute(q.start) || !isMinute(q.end) || !w || !isDay(w.day) || !isMinute(w.minute) || !isCoach(r.coach)) return null;
  const h = r.habit as Record<string, unknown> | null | undefined;
  const habit =
    h && typeof h === 'object' && typeof h.key === 'string' && Array.isArray(h.days) && h.days.every(isDay) && isMinute(h.minute)
      ? { key: h.key, days: [...new Set(h.days as number[])].sort((a, b) => a - b), minute: h.minute }
      : null;
  const locale = r.locale === 'en' || r.locale === 'ja' ? r.locale : 'ko';
  return {
    nudges: r.nudges !== false,
    on: r.on === true,
    tz: str(r.tz),
    deviceTz: str(r.deviceTz),
    locale,
    quiet: { start: q.start, end: q.end },
    mode: r.mode === 'brief' ? 'brief' : 'normal',
    pausedUntil: typeof r.pausedUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.pausedUntil) ? r.pausedUntil : null,
    weekly: { day: w.day, minute: w.minute },
    start: Array.from({ length: 7 }, (_, i) => (Array.isArray(r.start) && isMinute(r.start[i]) ? (r.start[i] as number) : null)),
    evening: isMinute(r.evening) ? r.evening : 20 * 60 + 30,
    preview: r.preview === 'summary' ? 'summary' : 'private',
    roughPush: r.roughPush === true,
    roughAvailable: r.roughAvailable === true,
    roughAckV: typeof r.roughAckV === 'number' && Number.isInteger(r.roughAckV) ? r.roughAckV : 0,
    roughSample: typeof r.roughSample === 'string' ? r.roughSample : '',
    habit,
    hasPush: r.hasPush === true,
    coach: r.coach,
    kinds: Array.isArray(r.kinds) ? (r.kinds.filter((k) => (NUDGE_KINDS as readonly unknown[]).includes(k)) as NudgeKind[]) : [],
    todayReply: r.todayReply === 'done' || r.todayReply === 'skip' ? r.todayReply : null,
    today: typeof r.today === 'string' ? r.today : '',
    ...rulesPart(r),
    ...(Array.isArray(r.items) ? { items: r.items.flatMap(x => {
      if (!x || !isTopic(x.kind) || typeof x.revision !== 'string' || typeof x.once !== 'boolean' ||
        !(x.resumeOn === null || isDateKey(x.resumeOn))) return [];
      return [{ kind: x.kind, revision: x.revision, once: x.once, resumeOn: x.resumeOn }];
    }) } : {}),
  };
}

/** 맡기기(COACH-V2-5000-R2) — 서버가 연 때만. 모르는 종류 · 깨진 줄은 버리고, 켜짐이 분명하지 않으면 꺼짐 */
function rulesPart(r: Record<string, unknown>): Pick<CoachNotifyView, 'rules' | 'ruleLog'> {
  if (!Array.isArray(r.rules)) return {};
  const rows = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
  const isRule = (v: unknown): v is RuleId => (RULE_IDS as readonly unknown[]).includes(v);
  const result = (v: unknown) => (v === 'sent' || v === 'waiting' ? v : 'stopped');
  return {
    rules: rows(r.rules).flatMap((x) => (isRule(x.id) ? [{ id: x.id, on: x.on === true, stale: x.stale === true, since: str(x.since) }] : [])),
    ruleLog: rows(r.ruleLog).flatMap((x) => (isRule(x.rule) && str(x.id) && str(x.on) ? [{ id: x.id as string, rule: x.rule, on: x.on as string, result: result(x.result) }] : [])),
  };
}
/** 맡긴 일 → 그 알림 종류(이름 · 언제 글을 같이 쓴다) */
export const ruleKind = (id: RuleId): NudgeKind => (id === 'weekly' ? 'weekly' : RULE_KIND[id]);
export function itemPatch(view: CoachNotifyView, kind: Topic, action: ItemChange['action']): NotifyPatch | null {
  const item = readItem({ kind, action, day: view.today, revision: view.items?.find(x => x.kind === kind)?.revision });
  return item ? { item } : null;
}

export const rulePatch = (id: RuleId, on: boolean): NotifyPatch => ({ rule: { id, on } });

/* ─── 바꾸기(서버 setCoachNotify 에 그대로) ─── */

/** 켜기에 쓸 시간대 — 이 기기 시간대, 모르면 이미 확인한 계정 시간대. 둘 다 없으면 켤 수 없다(null) */
export const enableTz = (v: Pick<CoachNotifyView, 'deviceTz' | 'tz'>): string | null => v.deviceTz ?? v.tz ?? null;
/** 켜기 — 확인받은 시간대와 함께(서버는 시간대 없이 켜지 않는다 · needs-tz) */
export const enablePatch = (tz: string): NotifyPatch => ({ on: true, tz });
export const disablePatch = (): NotifyPatch => ({ on: false });
export const tzPatch = (tz: string): NotifyPatch => ({ tz });
export const quietPatch = (start: number, end: number): NotifyPatch => ({ quiet: { start, end } });
export const modePatch = (mode: 'normal' | 'brief'): NotifyPatch => ({ mode });
export const pausePatch = (pause: 'week' | 'off'): NotifyPatch => ({ pause });
export const weeklyPatch = (day: number, minute: number): NotifyPatch => ({ weekly: { day, minute } });
export const startPatch = (day: number, minute: number | null): NotifyPatch => ({ start: { day, minute } });
export const eveningPatch = (minute: number): NotifyPatch => ({ evening: minute });
export const previewPatch = (preview: 'private' | 'summary'): NotifyPatch => ({ preview });
/** 거친 잠금 화면 문구 — 켜기는 지금 판의 문구(roughAckV)를 보여 주고 확인한 때만. 고를 수 없는 계정이면 null */
export const roughPatch = (v: Pick<CoachNotifyView, 'roughAvailable' | 'roughAckV'>, on: boolean): NotifyPatch | null =>
  on ? (v.roughAvailable && v.roughAckV > 0 ? { roughPush: true, roughAck: v.roughAckV } : null) : { roughPush: false };
export const habitPatch = (answer: 'confirm' | 'dismiss'): NotifyPatch => ({ habit: answer });

/** 바꾸기의 결과 알림 — 어떤 토스트를 고를지 */
export function patchToast(t: CoachCopy, p: NotifyPatch): string {
  if (p.on === true) return t.notifyOnDone;
  if (p.on === false) return t.notifyOffDone;
  if (p.pause === 'week') return t.notifyPausedDone;
  if (p.pause === 'off') return t.notifyResumedDone;
  if (p.habit === 'confirm') return t.notifyHabitDone;
  if (p.habit === 'dismiss') return t.notifyHabitDismissed;
  if (p.roughPush === true) return t.notifyRoughOnDone;
  if (p.roughPush === false) return t.notifyRoughOffDone;
  if (p.rule) return p.rule.on ? t.notifyRuleOnDone : t.notifyRuleOffDone;
  return t.notifySaved;
}

/* ─── 보이기 ─── */

/** 일주일 쉬는 중인가(그날 포함) */
export const pausedNow = (v: Pick<CoachNotifyView, 'pausedUntil' | 'today'>): boolean => v.pausedUntil !== null && v.today !== '' && v.today <= v.pausedUntil;

/** 'YYYY-MM-DD' → 그 언어의 짧은 날짜 */
export function dateKeyLabel(t: CoachCopy, key: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(key);
  return m ? t.dateShort(Number(m[1]), Number(m[2])) : key;
}

/** 습관 시각 제안의 요일 — 평일 · 주말 · 매일, 아니면 요일 이름(0 일 ~ 6 토) */
export function habitDaysLabel(t: CoachCopy, days: readonly number[]): string {
  const d = [...new Set(days)].filter(isDay).sort((a, b) => a - b);
  if (d.length === 7) return t.notifyEveryDay;
  if (d.join() === '1,2,3,4,5') return t.notifyWeekdays;
  if (d.join() === '0,6') return t.notifyWeekend;
  return d.map((x) => t.weekdaysSunFirst[x]).join(' · ');
}

/** 알림 종류마다 언제 보내나 */
export function kindWhen(t: CoachCopy, v: Pick<CoachNotifyView, 'weekly' | 'evening'>, kind: NudgeKind): string {
  switch (kind) {
    case 'weekly':
      return t.notifyWhenWeekly(t.weekdayNamesSunFirst[v.weekly.day] ?? '', t.timeOfDay(v.weekly.minute));
    case 'kang-start':
      return t.notifyWhenKangStart;
    case 'park-week':
      return t.notifyWhenParkWeek;
    case 'park-return':
      return t.notifyWhenParkReturn;
    case 'choi-evening':
      return t.notifyWhenChoiEvening(t.timeOfDay(v.evening));
    case 'rule-game':
      return t.notifyWhenRuleGame;
    case 'rule-bullpen':
      return t.notifyWhenRuleBullpen;
  }
}

/** 시각 ↔ 하루의 분(시각 고르기 — 날짜는 상관없다) */
export const minuteOf = (d: Date): number => d.getHours() * 60 + d.getMinutes();
export const dateOfMinute = (minute: number): Date => new Date(2000, 0, 1, Math.floor(minute / 60), minute % 60);
/** 'HH:MM'(24시) → 하루의 분, 틀리면 null(iOS 밖의 글자 입력) */
export function parseHm(raw: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export const hmOf = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
