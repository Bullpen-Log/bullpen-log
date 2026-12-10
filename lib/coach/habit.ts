import { localPartsOf, mondayOf, type LocalParts } from '@/lib/coach/proactive-time';
import { shiftDateKey } from '@/lib/pitch-stats';

/**
 * 평소 운동 시작 시각 제안(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 3절) — 순수 파일 · 생성 AI 0회.
 * 표본은 최근 6주에 완료한 정규 운동의 시작 시각(TrainingSession.startedAt — 부르는 쪽이 회복 · 조직 · 중단 · 뒤늦게 적은 기록을 뺀다)을
 * 계정 시간대로 바꾼 것. 같은 현지 날짜는 하나만 센다(같은 날 여러 번 연 운동은 한 번). 서로 다른 2주 이상에서, 같은 요일이나 평일 · 주말 묶음 안에
 * 표본 4개 이상이고 90분 창 안에 70% 이상 모이면 그 창 안 시작 시각의 가운데 값을 15분 단위로 맞춰 제안한다. 아침 · 저녁으로 갈리거나 표본이
 * 모자라면 제안하지 않는다(사용자가 고른다). 제안은 확인을 받은 뒤에만 시작 시각이 되고, 확인 전에는 아무것도 보내지 않는다.
 * 이미 받은 · 넘긴 제안(열쇠)은 다시 내밀지 않는다. 직접 정한 시각과 같은 요일만 남으면 제안할 것이 없다.
 */
export const HABIT_WEEKS = 6;
export const HABIT_MIN_SAMPLES = 4;
export const HABIT_SHARE = 0.7;
export const HABIT_WINDOW_MIN = 90;
export const HABIT_STEP_MIN = 15;
export const HABIT_MIN_WEEKS = 2;

export type HabitPick = { key: string; days: number[]; minute: number };

/** 볼 묶음 — 평일(월~금) · 주말(토 · 일), 그다음 요일 하나씩(0 일 ~ 6 토). 같은 표본 수면 앞의 묶음 */
const GROUPS: readonly (readonly number[])[] = [[1, 2, 3, 4, 5], [0, 6], [0], [1], [2], [3], [4], [5], [6]];

/** 정렬된 분 목록에서 90분 창 안에 가장 많이 든 구간 — 창 안 표본들 */
function densest(sorted: readonly LocalParts[]): LocalParts[] {
  let best: LocalParts[] = [];
  for (let i = 0, j = 0; i < sorted.length; i++) {
    if (j < i) j = i;
    while (j + 1 < sorted.length && sorted[j + 1].minutes - sorted[i].minutes <= HABIT_WINDOW_MIN) j++;
    if (j - i + 1 > best.length) best = sorted.slice(i, j + 1);
  }
  return best;
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** 제안의 열쇠 — 요일들과 분(같은 제안이면 같은 열쇠, 64자 안) */
export const habitKey = (days: readonly number[], minute: number) => `h:${[...days].sort((a, b) => a - b).join('')}@${minute}`;

/**
 * 제안 하나 또는 null. samples 는 완료한 정규 운동의 시작 시각, tz 는 계정 시간대, today 는 그 시간대의 오늘,
 * start 는 지금 요일별 시작 시각(같은 분이면 그 요일은 뺀다), seen 은 이미 받은 · 넘긴 열쇠.
 */
export function habitSuggestion(
  samples: readonly Date[],
  tz: string,
  today: string,
  start: readonly (number | null)[],
  seen: { taken: readonly string[]; dismissed: readonly string[] }
): HabitPick | null {
  const from = shiftDateKey(today, -HABIT_WEEKS * 7);
  const byDate = new Map<string, LocalParts>();
  for (const at of samples) {
    const p = localPartsOf(at, tz);
    if (p.date < from || p.date > today) continue;
    const prev = byDate.get(p.date);
    if (!prev || p.minutes < prev.minutes) byDate.set(p.date, p);
  }
  const all = [...byDate.values()];
  let best: (HabitPick & { n: number }) | null = null;
  for (const group of GROUPS) {
    const xs = all.filter((p) => group.includes(p.weekday)).sort((a, b) => a.minutes - b.minutes || (a.date < b.date ? -1 : 1));
    if (xs.length < HABIT_MIN_SAMPLES) continue;
    const win = densest(xs);
    if (win.length < HABIT_MIN_SAMPLES || win.length / xs.length < HABIT_SHARE) continue;
    if (new Set(win.map((p) => mondayOf(p.date))).size < HABIT_MIN_WEEKS) continue;
    const minute = (Math.round(median(win.map((p) => p.minutes)) / HABIT_STEP_MIN) * HABIT_STEP_MIN) % 1440;
    const days = [...new Set(win.map((p) => p.weekday))].filter((d) => start[d] !== minute).sort((a, b) => a - b);
    if (!days.length) continue;
    const key = habitKey(days, minute);
    if (seen.taken.includes(key) || seen.dismissed.includes(key)) continue;
    if (!best || win.length > best.n) best = { key, days, minute, n: win.length };
  }
  return best ? { key: best.key, days: best.days, minute: best.minute } : null;
}
