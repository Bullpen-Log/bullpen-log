/**
 * 레슨 추천을 오늘 몸 상태로 멈추거나 줄이나 — 통증이 먼저다(PITCH-FOUR-02-R1 QA 2차). 순수 파일, 레슨만 쓴다.
 *
 * 메커니즘 프로그램의 접기(fold.ts mechanicsFoldOf)는 팔 예산을 먼저 본다 — 등판한 날 어깨가 아파도 답이 armSpent 라 안 던지는 드릴이 열린다.
 * 정해진 세션을 이어 가는 프로그램과 달리 레슨은 새 드릴을 권하므로, 체크인의 다섯 부위 어디든 통증이면(오늘) · 최근 7일에 통증이 있었는데 오늘
 * 체크인이 없으면 팔을 썼는지와 상관없이 추천도 AI 도 멈춘다. 프로그램 쪽 규칙은 그대로 둔다.
 */
import { CHECKIN_PARTS, hasPain } from '@/lib/checkin';
import { MECHANICS_PAIN_WINDOW_DAYS, mechanicsArmSpentOf, type MechanicsFoldCheckin, type MechanicsFoldLog } from '@/lib/mechanics/fold';
import type { LessonHold } from '@/lib/mechanics/lesson-match';
import { shiftDateKey } from '@/lib/pitch-stats';

const painIn = (c: MechanicsFoldCheckin) => hasPain(Object.fromEntries(CHECKIN_PARTS.map((p) => [p.key, c[p.key] ?? undefined])));

export function lessonHoldOf(input: { todayKey: string; checkins: readonly MechanicsFoldCheckin[]; logsToday: readonly MechanicsFoldLog[] }): LessonHold | null {
  const from = shiftDateKey(input.todayKey, -(MECHANICS_PAIN_WINDOW_DAYS - 1));
  const recent = input.checkins.filter((c) => c.date >= from && c.date <= input.todayKey);
  const today = recent.find((c) => c.date === input.todayKey);
  if (today ? painIn(today) : recent.some(painIn)) return today ? 'pain' : 'painUnknown';
  return mechanicsArmSpentOf({ ...input, checkins: recent }) ? 'armSpent' : null;
}
