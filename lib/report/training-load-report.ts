import { approvedSetId, approvedSets } from '@/lib/report/coach-set-change';
import { LOCAL_CUT } from '@/lib/report/custom-workout';
import { overheadPress } from '@/lib/report/daily-roles';
import { pitchWorkload } from '@/lib/report/pitch-workload';
import type { HardOuting } from '@/lib/report/facts';
import { fatigueGroups } from '@/lib/report/fatigue-groups';
import { RECOVERY_WINDOW_DAYS, SECONDARY_SHARE, TIRED_BELOW } from '@/lib/report/recovery';
import {
  REFERENCE_DAYS,
  referenceReader,
  validRir,
  workoutRecovery,
  type RecordedSet,
} from '@/lib/report/workout-recovery';
import { planPrescription, readPlanVolume } from '@/lib/report/volume';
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
  sources: ReturnType<typeof describeSources>;
};
type Library = readonly { id: string; intensity: string; title: string }[];
const when = (d: number) => (d === 0 ? '오늘' : d === 1 ? '어제' : d + '일 전');
const day = 86400000;
const levels: LoadLevel[] = ['unknown', 'normal', 'elevated', 'high'];
const rank = (level: LoadLevel) => levels.indexOf(level);

type Source = {
  exercise: string;
  daysAgo: number;
  primary: boolean;
  amount: number;
  rows: RecordedSet[];
};

function describeSources(sources: Map<string, Source>) {
  return [...sources.values()]
    .sort((a, b) => b.amount - a.amount || a.daysAgo - b.daysAgo)
    .slice(0, 3)
    .map(({ exercise, daysAgo, primary, rows }) => {
      const first = rows[0];
      const same = rows.every(
        (r) => r.weightKg === first.weightKg && r.reps === first.reps && r.holdSeconds === first.holdSeconds
      );
      return {
        exercise,
        when: when(daysAgo),
        primary,
        sets: rows.length,
        kg: same ? (first.weightKg ?? null) : null,
        reps: same ? first.reps : null,
        seconds: same ? first.holdSeconds : null,
      };
    });
}

// All time windows match the planner. Never turn missing observations into a recovery score.
export function loadSummary(
  midnight: Date,
  rows: readonly RecordedSet[],
  library: Library,
  outings: readonly HardOuting[]
) {
  const reference = referenceReader(midnight, rows);
  const byId = new Map(library.map((x) => [x.id, x.title]));
  const ago = (r: RecordedSet) => (+midnight - +r.date) / day;
  const valid = rows
    .filter(
      (r) =>
        byId.has(r.exerciseId) &&
        Number.isInteger(ago(r)) &&
        ago(r) >= 0 &&
        ((r.reps ?? 0) > 0 || (r.holdSeconds ?? 0) > 0)
    )
    .sort(
      (a, b) => +b.date - +a.date || +b.recordedAt - +a.recordedAt || (a.id > b.id ? -1 : a.id < b.id ? 1 : 0)
    );
  const recent = valid.filter((r) => ago(r) <= RECOVERY_WINDOW_DAYS);
  const records = new Map(recent.map((row) => [row.id, row]));
  const contributions = new Map<string, Map<string, Source>>();
  const evidence = workoutRecovery(midnight, rows, library, (part, rowId, amount) => {
    const row = records.get(rowId);
    if (!row) return;
    const daysAgo = ago(row);
    const key = daysAgo + '|' + row.exerciseId;
    const sources = contributions.get(part) ?? new Map<string, Source>();
    const source: Source = sources.get(key) ?? {
      exercise: byId.get(row.exerciseId)!,
      daysAgo,
      primary: fatigueGroups(row.exerciseId)[0] === part,
      amount: 0,
      rows: [],
    };
    source.amount += amount;
    source.rows.push(row);
    sources.set(key, source);
    contributions.set(part, sources);
  });
  const parts: Part[] = [];
  for (const [name, score] of [...evidence.scores].sort((a, b) => a[1] - b[1])) {
    const last = recent.find((r) => fatigueGroups(r.exerciseId).includes(name));
    if (!last) continue;
    const primary = fatigueGroups(last.exerciseId)[0] === name;
    const level = score < LOCAL_CUT ? 'high' : score < TIRED_BELOW ? 'elevated' : 'normal';
    const d = ago(last);
    const base = reference(last.exerciseId, d);
    const prior = valid.find(
      (r) => r.exerciseId === last.exerciseId && ago(r) > d && ago(r) <= d + REFERENCE_DAYS
    );
    const done = evidence.completion?.get(d + '|' + last.exerciseId);
    const weight = last.weightKg;
    parts.push({
      name,
      sources: describeSources(contributions.get(name) ?? new Map()),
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
  // 합산할 때는 방향별로 반올림한 비율 대신 기존 운동량을 그대로 쓴다.
  const dose = (pattern: string) => week.patterns.get(pattern)?.sets ?? 0;
  const push = dose('수평 밀기') + dose('수직 밀기');
  const pull = dose('수평 당기기') + dose('수직 당기기');
  const pushPercent = push + pull > 0 ? Math.round((100 * push) / (push + pull)) : null;
  const balance = [
    ['수평 밀기', '수평 당기기', '앞으로 밀기', '몸쪽으로 당기기'],
    ['수직 밀기', '수직 당기기', '위로 밀기', '아래로 당기기'],
    ['무릎 중심', '힌지', '무릎 중심', '엉덩이 중심'],
  ]
    .flatMap(([a, b, left, right]) => {
      const x = dose(a),
        y = dose(b);
      if (!x && !y) return [];
      const dominant = x >= y ? left : right;
      const busy = week.busyPatterns.has(x >= y ? a : b);
      const ratio = x && y ? Math.round((Math.max(x, y) / Math.min(x, y)) * 10) / 10 : null;
      return [{ left, right, percent: Math.round((100 * x) / (x + y)), dominant, busy, ratio }];
    })
    .sort((a, b) => Number(b.busy) - Number(a.busy));
  const { days, level: pitchLevel, reason } = pitchWorkload(outings);
  const total = days.reduce((s, x) => s + x.pitches, 0);
  const last = days[0];
  const pitch = last
    ? {
        level: pitchLevel,
        reason,
        recent: days
          .filter((d) => d.daysAgo <= 2)
          .map((d) => ({
            ago: d.daysAgo,
            when: when(d.daysAgo),
            count: d.pitches,
            intensity: Math.round(d.load! / d.pitches),
          })),
        when: when(last.daysAgo),
        count: last.pitches,
        intensity: Math.round(last.load! / last.pitches),
        total,
        share: Math.round((100 * last.pitches) / total),
      }
    : null;
  const level = parts.reduce<LoadLevel>((s, p) => (rank(p.level) > rank(s) ? p.level : s), pitchLevel);
  const hasRecentSets = recent.some((row) => fatigueGroups(row.exerciseId).length > 0);
  return { level, parts, pitch, balance, pushPercent, hasRecentSets, secondary: SECONDARY_SHARE * 100 };
}

type Summary = ReturnType<typeof loadSummary>;
export function withSchedule(
  summary: Summary,
  card: TrainingCard | undefined,
  plan: DailyPlan | null,
  shown: readonly { exerciseId: string }[],
  library: readonly (Parameters<typeof planPrescription>[0] & { id: string; title: string })[] = []
) {
  const scheduled = card?.state === 'planned' && !card.steps && plan && !plan.program ? plan : null;
  const custom = scheduled?.sourceKind === 'custom';
  const ids = shown.map((p) => p.exerciseId);
  const first = summary.parts[0];
  const uses = first && ids.some((id) => fatigueGroups(id).includes(first.name));
  const mapped = ids.length > 0 && ids.every((id) => fatigueGroups(id).length > 0);
  const theme = scheduled?.theme.key;
  const title = theme === 'lower' ? '하체' : theme === 'upper' ? '상체' : scheduled?.theme.label;
  const byId = new Map(library.map((ex) => [ex.id, ex]));
  const volume = readPlanVolume(scheduled?.volume);
  const changes = [];
  if (custom && volume?.setDelta) {
    for (const id of new Set(ids)) {
      const ex = byId.get(id);
      if (!ex || !scheduled.picks?.some((p) => p.exerciseId === id)) continue;
      const before = planPrescription(ex, { goal: scheduled.goal }).sets;
      const after = planPrescription(ex, scheduled).sets;
      if (before && after && before !== after) changes.push({ title: ex.title, before, after });
    }
  }
  const target = approvedSetId(scheduled);
  const lift = target && ids.includes(target) ? byId.get(target) : null;
  const approved = scheduled && lift ? approvedSets(scheduled, lift) : null;
  if (approved) changes.push(approved);
  const delta = changes.length && volume ? volume.setDelta : 0;
  const removed =
    custom && scheduled.omitOverhead
      ? (scheduled.pitchBackup?.picks ?? []).flatMap((p) => {
          const ex = byId.get(p.exerciseId);
          return ex &&
            !p.manual &&
            overheadPress(ex.id) &&
            !ids.includes(ex.id) &&
            !scheduled.picks.some((current) => current.exerciseId === ex.id)
            ? [ex.title]
            : [];
        })
      : [];
  const edit = custom ? scheduled.loadChange : null;
  const from =
    edit && !ids.includes(edit.removedId) && !scheduled?.picks.some((p) => p.exerciseId === edit.removedId)
      ? byId.get(edit.removedId)?.title
      : null;
  const to =
    edit?.replacementId && ids.includes(edit.replacementId) ? byId.get(edit.replacementId)?.title : null;
  const adjustment =
    edit && from && (!edit.replacementId || to) ? { group: edit.group, from, to: to ?? null } : null;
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
                ? (title ?? '운동 예정')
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
      changes,
      why: changes.length ? (volume?.why ?? null) : null,
      adjustment,
      removed,
      overlap,
      omit: removed.length > 0,
      overhead: !!scheduled && ids.some((id) => overheadPress(id)),
      before: state === 'none',
      program: !!card?.steps,
    },
  };
}
export type TrainingLoadReport = ReturnType<typeof withSchedule>;
