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

/** ISO 시각 → 한국 날짜(못 읽으면 null) */
export function dayOfIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : toDateKey(d);
}

/** 3D 이력 — 최근 1년 안 · 날짜를 아는 것만(차례는 그대로) */
export function recentReports<T extends { finishedAt: string | null }>(list: readonly T[], today: string): T[] {
  return list.filter((r) => withinLookback(dayOfIso(r.finishedAt), today));
}
