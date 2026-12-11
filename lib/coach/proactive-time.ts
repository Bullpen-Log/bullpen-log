import { isTimeZone } from '@/lib/time-zone';

/**
 * 코치가 먼저 보내는 알림의 시각 셈(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 3 · 4절) — 순수 파일.
 * 날짜 · 시각은 계정에 정한 시간대 하나로 센다(기기가 여럿이어도). 일광절약시간으로 없는 시각(봄 · 앞당김)이나 두 번 있는 시각(가을 · 되돌림)이면
 * 그날 알림은 건너뛴다(설계 3절 5 — '시각이 불명확하면 그날 알림은 건너뛴다'). 상한은 현지 날짜 하나 · 지금부터 거꾸로 7일.
 */
export type ZonedSlot = { ok: true; at: Date } | { ok: false; why: 'gap' | 'ambiguous' | 'invalid' };
export type LocalParts = { date: string; minutes: number; /** 0 일요일 ~ 6 토요일 */ weekday: number };
export type QuietHours = { start: number; end: number };
export type Caps = { perDay: number; perWeek: number };

/** 기본 조용한 시간 21:30–08:00(설계 4절) — 하루의 분 */
export const DEFAULT_QUIET: QuietHours = Object.freeze({ start: 21 * 60 + 30, end: 8 * 60 });
/** 개인화 알림 상한(설계 4절) — 보통: 현지 날짜 1회 · 최근 7일 3회, 간단히: 최근 7일 1회 */
export const CAPS: Record<'normal' | 'brief', Caps> = Object.freeze({ normal: { perDay: 1, perWeek: 3 }, brief: { perDay: 1, perWeek: 1 } });

const DAY_MS = 86_400_000;
const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const formats = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
    if (formats.size < 200) formats.set(tz, f);
  }
  return f;
}
function partsAt(ms: number, tz: string) {
  const p: Record<string, string> = {};
  for (const x of fmt(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, wd: WEEKDAY[p.weekday] ?? 0 };
}
/** 그때 그 시간대의 UTC 와의 차(분) */
function offsetMin(ms: number, tz: string): number {
  const p = partsAt(ms, tz);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000) / 60_000);
}
const pad = (n: number) => String(n).padStart(2, '0');
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 그 시간대의 현지 날짜 · 하루의 분 · 요일 */
export function localPartsOf(at: Date, tz: string): LocalParts {
  const p = partsAt(at.getTime(), tz);
  return { date: `${p.y}-${pad(p.mo)}-${pad(p.d)}`, minutes: p.h * 60 + p.mi, weekday: p.wd };
}

/**
 * 현지 날짜(YYYY-MM-DD) · 하루의 분 → UTC. 그 현지 시각이 없으면 gap, 두 번 있으면 ambiguous, 날짜 · 분 · 시간대가 틀리면 invalid.
 * 앞뒤 하루의 시간대 차를 후보로 두고, 거꾸로 바꿨을 때 같은 현지 시각이 나오는 후보만 센다.
 */
export function zonedToUtc(date: string, minutes: number, tz: string): ZonedSlot {
  const m = DATE_RE.exec(date);
  if (!m || !Number.isInteger(minutes) || minutes < 0 || minutes >= 1440 || !isTimeZone(tz)) return { ok: false, why: 'invalid' };
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const wall = Date.UTC(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60);
  const back = new Date(wall);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return { ok: false, why: 'invalid' };
  const offsets = new Set([offsetMin(wall - DAY_MS, tz), offsetMin(wall, tz), offsetMin(wall + DAY_MS, tz)]);
  const hits = new Set<number>();
  for (const o of offsets) {
    const utc = wall - o * 60_000;
    const p = localPartsOf(new Date(utc), tz);
    if (p.date === date && p.minutes === minutes) hits.add(utc);
  }
  if (hits.size === 0) return { ok: false, why: 'gap' };
  if (hits.size > 1) return { ok: false, why: 'ambiguous' };
  return { ok: true, at: new Date([...hits][0]) };
}

/** 하루의 분이 조용한 시간 안인가 — 시작 포함 · 끝 제외, 자정을 넘는 창, 시작 = 끝이면 없음 */
export function inQuietHours(minutes: number, q: QuietHours): boolean {
  if (q.start === q.end) return false;
  return q.start < q.end ? minutes >= q.start && minutes < q.end : minutes >= q.start || minutes < q.end;
}

/** 이미 보낸 알림(보낸 시각들)으로 지금 하나 더 보내도 되나 — 현지 날짜 하나 · 지금부터 거꾸로 7일(정확히 7일 전은 밖) */
export function capsAllow(sent: readonly Date[], now: Date, tz: string, cap: Caps): boolean {
  const today = localPartsOf(now, tz).date;
  const since = now.getTime() - 7 * DAY_MS;
  const sameDay = sent.filter((s) => localPartsOf(s, tz).date === today).length;
  const week = sent.filter((s) => s.getTime() > since && s.getTime() <= now.getTime()).length;
  return sameDay < cap.perDay && week < cap.perWeek;
}

/** 그 날짜가 든 주의 월요일(YYYY-MM-DD) — 주마다 한 번인 사건의 열쇠 */
export function mondayOf(date: string): string {
  const m = DATE_RE.exec(date);
  if (!m) return date;
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const back = (t.getUTCDay() + 6) % 7;
  const mon = new Date(t.getTime() - back * DAY_MS);
  return `${mon.getUTCFullYear()}-${pad(mon.getUTCMonth() + 1)}-${pad(mon.getUTCDate())}`;
}
