import { heavyPitch, LOCAL_CUT } from '@/lib/report/custom-workout';
import { overheadPress } from '@/lib/report/daily-roles';
import { isHardOuting, type HardOuting } from '@/lib/report/facts';
import { fatigueGroups } from '@/lib/report/fatigue-groups';
import { RECOVERY_WINDOW_DAYS, SECONDARY_SHARE, TIRED_BELOW } from '@/lib/report/recovery';
import {
  REFERENCE_DAYS,
  referenceReader,
  validRir,
  workoutRecovery,
  type RecordedSet,
} from '@/lib/report/workout-recovery';
import { readPlanVolume } from '@/lib/report/volume';
import type { DailyPlan } from '@/lib/report/daily-plan';
import type { TrainingCard } from '@/lib/report/training-home-data';

export type LoadLevel = 'unknown' | 'normal' | 'elevated' | 'high';
type Part = {
  name: string;
  level: LoadLevel;
  exercise: string;
  primary: boolean;
  when: string;
  delta: number | null;
  rir: number | null;
  prior: number | null;
  met: boolean;
};
type Library = readonly { id: string; intensity: string; title: string }[];
const when = (d: number) => (d === 0 ? '오늘' : d === 1 ? '어제' : d + '일 전');
const day = 86400000;
const levels: LoadLevel[] = ['unknown', 'normal', 'elevated', 'high'];
const rank = (level: LoadLevel) => levels.indexOf(level);

// All time windows match the planner. Never turn missing observations into a recovery score.
export function loadSummary(
  midnight: Date,
  rows: readonly RecordedSet[],
  library: Library,
  outings: readonly HardOuting[],
) {
  const evidence = workoutRecovery(midnight, rows, library);
  const reference = referenceReader(midnight, rows);
  const byId = new Map(library.map((x) => [x.id, x.title]));
  const ago = (r: RecordedSet) => (+midnight - +r.date) / day;
  const valid = rows
    .filter(
      (r) =>
        byId.has(r.exerciseId) &&
        Number.isInteger(ago(r)) &&
        ago(r) >= 0 &&
        ((r.reps ?? 0) > 0 || (r.holdSeconds ?? 0) > 0),
    )
    .sort(
      (a, b) =>
        +b.date - +a.date || +b.recordedAt - +a.recordedAt || (a.id > b.id ? -1 : a.id < b.id ? 1 : 0),
    );
  const recent = valid.filter((r) => ago(r) <= RECOVERY_WINDOW_DAYS);
  const parts: Part[] = [];
  for (const [name, score] of [...evidence.scores].sort((a, b) => a[1] - b[1])) {
    const last = recent.find((r) => fatigueGroups(r.exerciseId).includes(name));
    if (!last) continue;
    const primary = fatigueGroups(last.exerciseId)[0] === name;
    const level = score < LOCAL_CUT ? 'high' : score < TIRED_BELOW ? 'elevated' : 'normal';
    const d = ago(last);
    const base = reference(last.exerciseId, d);
    const prior = valid.find((r) => r.exerciseId === last.exerciseId && ago(r) > d && ago(r) <= d + REFERENCE_DAYS);
    const done = evidence.completion?.get(d + '|' + last.exerciseId);
    const weight = last.weightKg;
    parts.push({
      name,
      level,
      when: when(d),
      exercise: byId.get(last.exerciseId)!,
      primary,
      delta:
        base > 0 && weight && weight > 0 && (last.reps ?? 0) > 0 && !last.holdSeconds
          ? Math.round((weight / base - 1) * 100)
          : null,
      rir: validRir(last) ? last.rir : null,
      prior: prior && validRir(prior) ? prior.rir : null,
      met: !!done && done.planned === done.met,
    });
  }
  const week = evidence.week!;
  const balance = [
    ['수평 밀기', '수평 당기기', '앞으로 밀기', '몸쪽으로 당기기'],
    ['수직 밀기', '수직 당기기', '위로 밀기', '아래로 당기기'],
    ['무릎 중심', '힌지', '무릎 중심', '엉덩이 중심'],
  ]
    .flatMap(([a, b, left, right]) => {
      const x = week.patterns.get(a)?.sets ?? 0,
        y = week.patterns.get(b)?.sets ?? 0;
      if (!x && !y) return [];
      const dominant = x >= y ? left : right;
      const busy = week.busyPatterns.has(x >= y ? a : b);
      const ratio = x && y ? Math.round((Math.max(x, y) / Math.min(x, y)) * 10) / 10 : null;
      return [{ left, right, percent: Math.round((100 * x) / (x + y)), dominant, busy, ratio }];
    })
    .sort((a, b) => Number(b.busy) - Number(a.busy));
  const days = outings
    .filter((x) => x.daysAgo >= 0 && x.daysAgo < 7 && x.pitches > 0 && (x.load ?? 0) > 0)
    .sort((a, b) => a.daysAgo - b.daysAgo);
  const total = days.reduce((s, x) => s + x.pitches, 0);
  const last = days[0];
  const pitchLevel: LoadLevel = !last
    ? 'unknown'
    : heavyPitch(days)
      ? 'high'
      : days.some((x) => x.daysAgo <= 2 && isHardOuting(x))
        ? 'elevated'
        : 'normal';
  const pitch = last
    ? {
        level: pitchLevel,
        when: when(last.daysAgo),
        count: last.pitches,
        intensity: Math.round(last.load! / last.pitches),
        total,
        share: Math.round((100 * last.pitches) / total),
      }
    : null;
  const level = parts.reduce<LoadLevel>((s, p) => (rank(p.level) > rank(s) ? p.level : s), pitchLevel);
  return { level, parts, pitch, balance, secondary: SECONDARY_SHARE * 100 };
}

type Summary = ReturnType<typeof loadSummary>;
export function withSchedule(
  summary: Summary,
  card: TrainingCard | undefined,
  plan: DailyPlan | null,
  shown: readonly { exerciseId: string }[],
) {
  const scheduled = card?.state === 'planned' && !card.steps && plan && !plan.program ? plan : null;
  const custom = scheduled?.sourceKind === 'custom';
  const ids = shown.map((p) => p.exerciseId);
  const first = summary.parts[0];
  const uses = first && ids.some((id) => fatigueGroups(id).includes(first.name));
  const mapped = ids.length > 0 && ids.every((id) => fatigueGroups(id).length > 0);
  const theme = scheduled?.theme.key;
  const title = theme === 'lower' ? '하체' : theme === 'upper' ? '상체' : scheduled?.theme.label;
  const volume = readPlanVolume(scheduled?.volume);
  const target = volume?.exerciseId;
  const delta = volume && (!target || ids.includes(target)) ? volume.setDelta : 0;
  // Describe the saved plan, never reconstruct a hypothetical baseline or modify the workout.
  const state = card?.state;
  const label =
    state === 'active'
      ? '운동 중'
      : state === 'done'
        ? '운동 완료'
        : state === 'rest'
          ? '휴식'
          : card?.steps
            ? '프로그램'
            : state === 'none'
              ? '생성 전'
              : scheduled
                ? title + ' ' + scheduled.minutes + '분' +
                  (custom && scheduled.minutes === scheduled.requestedMinutes && !volume ? ' 유지' : '')
                : '확인 필요';
  const direct = !!scheduled && ['weight', 'power', 'recovery'].includes(scheduled.sourceKind ?? '');
  const overlap =
    custom && first && first.level !== 'normal'
      ? uses
        ? first.name + ' 관련 동작 포함'
        : mapped
          ? first.name + ' 관련 동작 없음'
          : null
      : null;
  return {
    ...summary,
    plan: {
      label,
      custom,
      direct,
      delta,
      overlap,
      omit: custom && scheduled?.omitOverhead === true,
      overhead: !!scheduled && ids.some((id) => overheadPress(id)),
      before: state === 'none',
      program: !!card?.steps,
    },
  };
}
export type TrainingLoadReport = ReturnType<typeof withSchedule>;
