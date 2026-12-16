/**
 * 코치에게 보내는 기록의 기간(2026-12-11 COACH-AUDIT-FIX 3) — AI 코치 동의 글 ④ '코치가 필요할 때 찾아보는 기록(최근 1년)'과 같은 선.
 * 3D 동작 분석 · 운동 프로그램 · 메커니즘 처방은 날짜가 오늘에서 365일 안(경계 포함)일 때만 보낸다 — 화면에서 고른 기록도, 날짜를 모르는 기록도 같다(결정 D3).
 * 순수 함수만.
 */
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';

export const LOOKBACK_DAYS = 365;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 보낼 수 있는 가장 이른 날(오늘 기준 365일 전) */
export const lookbackFloor = (today: string) => shiftDateKey(today, -LOOKBACK_DAYS);

/** 그 날(YYYY-MM-DD)이 최근 1년 안인가 — 날짜 모름 · 틀린 날짜 · 앞날은 밖 */
export function withinLookback(day: string | null | undefined, today: string): boolean {
  if (!day || !DAY_RE.test(day)) return false;
  const t = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== day) return false;
  return day >= lookbackFloor(today) && day <= today;
}

/**
 * ISO 날짜 · 시각 → 한국 날짜(못 읽으면 null). 엄격하게 읽는다(GPT 검수) — 해만 · 달까지 · 없는 날(2월 30일 등) · 시간대 없는 시각(서버 시간대로
 * 읽혀 날이 바뀐다)은 모름으로 보고, 모르는 날짜는 보내지 않는다(결정 D3).
 */
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2}))?$/;
export function dayOfIso(iso: string | null | undefined): string | null {
  if (typeof iso !== 'string') return null;
  const m = ISO_RE.exec(iso.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, sec] = m;
  const cal = new Date(Date.UTC(+y, +mo - 1, +d));
  if (cal.getUTCFullYear() !== +y || cal.getUTCMonth() !== +mo - 1 || cal.getUTCDate() !== +d) return null;
  if (h === undefined) return `${y}-${mo}-${d}`;
  if (+h > 23 || +mi > 59 || (sec !== undefined && +sec > 59)) return null;
  const t = new Date(iso.trim());
  return Number.isNaN(t.getTime()) ? null : toDateKey(t);
}

/** 한국 날짜의 시작(시각 칸을 날짜로 거를 때 — UTC 자정이 아니라 한국 자정부터) */
export const dayStartKst = (day: string) => new Date(`${day}T00:00:00+09:00`);

/**
 * 3D 동작 분석의 날 — 찍은 날(원본 파일의 찍은 시각 가운데 가장 이른 것), 없으면 올린 때(샘플을 만든 때). 다시 분석해도 바뀌지 않는다.
 * 배경 이력(read_3d_history · 요약 맥락)과 화면에서 고른 기록이 같은 날을 쓴다(GPT 검수 — 예전에는 분석을 마친 때 · 샘플 만든 때로 갈렸다).
 */
export function captureDayOf(meta: unknown): string | null {
  if (!meta || typeof meta !== 'object') return null;
  const m = meta as { createdAt?: unknown; files?: unknown };
  const files = m.files && typeof m.files === 'object' ? Object.values(m.files as Record<string, unknown>) : [];
  const shots = files
    .map((f) => (f && typeof f === 'object' && typeof (f as { at?: unknown }).at === 'string' ? dayOfIso((f as { at: string }).at) : null))
    .filter((x): x is string => !!x)
    .sort();
  return shots[0] ?? (typeof m.createdAt === 'string' ? dayOfIso(m.createdAt) : null);
}

/** 원본 파일의 찍은 시각을 아는가 — 모르면 captureDayOf 는 올린 날이다(촬영일이라고 말하지 않는다) */
export function shotKnown(meta: unknown): boolean {
  const m = meta as { files?: unknown } | null;
  return Object.values((m && typeof m === 'object' && m.files && typeof m.files === 'object' ? m.files : {}) as Record<string, { at?: unknown } | null>).some((f) => typeof f?.at === 'string' && dayOfIso(f.at) !== null);
}

/** 3D 이력 — 최근 1년 안 · 찍은 날을 아는 것만(차례는 그대로) */
export function recentReports<T extends { capturedOn: string | null }>(list: readonly T[], today: string): T[] {
  return list.filter((r) => withinLookback(r.capturedOn, today));
}
