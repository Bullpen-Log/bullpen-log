import { approvedSetWhy } from '@/lib/report/coach-set-change';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { readPlanSwaps } from '@/lib/report/plan-swaps';
import { readPlanVolume } from '@/lib/report/volume';
import { readFrozenPlan } from '@/lib/workout/session-plan';
import { shiftDateKey } from '@/lib/pitch-stats';
import { weekdayOf } from '@/lib/coach/week';
import type { CoachLocale } from '@/lib/coach/locale';

// This is a count of logged sets for the agreed lift, never a score for the
// whole session, quality of the reps, recovery, or effectiveness of coaching.
type State = 'pending' | 'active' | 'unknown' | 'changed' | 'partial' | 'met' | 'extra';
export type WorkoutResult = {
  day: string;
  id: string;
  title: string;
  before: number;
  after: number;
  count: number;
  state: State;
  ref?: string;
};
export type ResultSession = {
  startedAt: Date;
  status: string;
  plan: unknown;
  sets: {
    exerciseId: string;
    setNo: number;
    reps: number | null;
    holdSeconds: number | null;
  }[];
};
const approved = (why: string) => Object.values(approvedSetWhy).includes(why);

export function workoutResult(
  day: string,
  today: string,
  setup: { plan: unknown; generatedAt: Date | null },
  session: ResultSession | undefined,
  title: string | undefined
): WorkoutResult | null {
  const plan = readDailyPlan(setup.plan);
  const generated = setup.generatedAt;
  if (
    !plan ||
    !generated ||
    day > today ||
    plan.program ||
    plan.programFallback ||
    plan.coachVolume ||
    (plan.sourceKind !== 'weight' && plan.sourceKind !== 'power')
  )
    return null;
  const v = readPlanVolume(plan.volume);
  if (!v?.exerciseId || !approved(v.why)) return null;
  const id = v.exerciseId;
  const saved = plan.coachSetChange;
  const frozen = readFrozenPlan(session?.plan);
  if (
    session &&
    (session.startedAt < generated ||
      !frozen ||
      frozen.program ||
      frozen.themeKey === 'org' ||
      frozen.volume?.exerciseId !== id ||
      !approved(frozen.volume.why))
  )
    return null;
  const ex = frozen?.exercises.find((e) => e?.id === id);
  // Legacy approvals only have the frozen prescription and the approved volume marker.
  const after = saved ? saved.after : ex?.plannedSets;
  if (
    after == null ||
    !Number.isSafeInteger(after) ||
    after < 1 ||
    (saved && (saved.id !== id || saved.before !== after + 1))
  )
    return null;
  const name = ex?.title || title;
  if (!name || typeof name !== 'string') return null;
  const result = (state: State, count = 0): WorkoutResult => ({
    day,
    id,
    title: name,
    before: after + 1,
    after,
    count,
    state,
    ref: saved?.offerRef,
  });
  const inPlan = plan.picks.some(
    (p) => p?.exerciseId === id && p.slot === 'main' && !p.manual
  );
  const swapped = (session ? (frozen?.swaps ?? []) : readPlanSwaps(plan)).some(
    (s) => s.from === id && s.kind !== 'add' && Date.parse(s.at) >= generated.getTime()
  );
  if (swapped) return result('changed');
  if (!session) {
    if (!inPlan) return null;
    return result(day === today ? 'pending' : 'unknown');
  }
  if (!ex || ex.fromOrg || ex.programSlot || ex.slot !== 'main') return null;
  // Do not attribute a replacement's sets, later manual targets or a split
  // prescription to the coach. The original session can still be reopened.
  if (
    ex.plannedSets !== after ||
    (ex.userTarget?.sets != null && ex.userTarget.sets !== after)
  )
    return result('changed');
  const count = new Set(
    session.sets
      .filter(
        (s) =>
          s.exerciseId === id &&
          s.setNo > 0 &&
          (ex.isHold ? (s.holdSeconds ?? 0) > 0 : (s.reps ?? 0) > 0)
      )
      .map((s) => s.setNo)
  ).size;
  if (session.status === 'ACTIVE') return result('active', count);
  if (!['FINISHED', 'ABANDONED'].includes(session.status)) return null;
  if (!count) return result('unknown');
  return result(count === after ? 'met' : count > after ? 'extra' : 'partial', count);
}

export function resultQuestion(text: string) {
  const q = text.replace(/\s+/g, '');
  if (
    /식단|투구수|구속|몸무게|수면|통증|아파|다쳐|해도|내일|다음주|이번달|지난달|그저께|그제|주전|일전|월\d+일/.test(
      q
    )
  )
    return false;
  if (
    /바꿔|수정해|변경해|줄여(?!준|서|줬)|늘려|삭제|취소|되돌|다시만들|적용해|저장해|기록해|열어|추천해|옮겨|해줘|해줄래|해주라|해줘봐/.test(
      q.replace(/(?:확인|정리|비교|설명|분석|피드백)해(?:줘|줄래|주라)/g, '')
    )
  )
    return false;
  return (
    /(?:코치|네가|너가|너랑|코치랑|코치와).{0,10}(?:제안|줄인|줄였|조정|줄여준|줄여줬|바꾼)|(?:세트|운동량|운동).{0,5}(?:줄인|줄였|조정한)|세트줄이라고|세트줄여준|제안받은운동|제안결과|제안한운동|(?:제안|조정)대로|한세트(?:를)?(?:줄인|줄였)|조정한운동|조정한세트|세트조정/.test(
      q
    ) &&
    /결과|피드백|실제|몇세트|얼마나|했어|했지|했나|했는|했을까|했을때|했니|했나요|지켰|완료|수행|마쳤|채웠|어땠|어떻게됐/.test(
      q
    ) &&
    !/왜.*(?:줄인|줄였|제안|조정)/.test(q)
  );
}

export function resultWindow(text: string, today: string) {
  const q = text.replace(/\s+/g, '');
  const week = /이번주|지난주|저번주/.test(q);
  const end = /어제/.test(q) ? shiftDateKey(today, -1) : today;
  if (week) {
    const first = shiftDateKey(
      today,
      -weekdayOf(today) - (/지난주|저번주/.test(q) ? 7 : 0)
    );
    return {
      first,
      last: shiftDateKey(first, 6) < today ? shiftDateKey(first, 6) : today,
      week,
    };
  }
  return {
    first: /오늘|어제/.test(q) ? end : shiftDateKey(today, -6),
    last: end,
    week,
  };
}

export function resultLine(r: WorkoutResult, feedback = false) {
  switch (r.state) {
    case 'pending':
      return '세트 수를 조정했어요. 아직 운동 시작 기록은 없어요.';
    case 'active':
      if (r.count >= r.after)
        return '운동 중이에요. 지금까지 ' + r.count + '세트를 기록했어요.';
      return (
        '운동 중이에요. 지금까지 ' +
        r.after +
        '세트 중 ' +
        r.count +
        '세트를 기록했어요.'
      );
    case 'unknown':
      return '실제 세트 기록이 없어 수행 여부는 알 수 없어요.';
    case 'changed':
      return '운동이나 세트 수가 바뀌어서 처음 제안과 비교하지 않았어요.';
    case 'met':
      return '조정한 ' + r.after + '세트를 모두 기록했어요.';
    case 'partial':
      return (
        r.after +
        '세트 중 ' +
        r.count +
        '세트를 기록했어요.' +
        (feedback
          ? ' 여기서 마쳤다면 그대로 두고, 기록만 빠졌다면 운동 기록을 확인해 주세요.'
          : '')
      );
    case 'extra':
      return (
        r.count +
        '세트를 기록했어요. ' +
        (r.count === r.before
          ? '조정 전 세트 수와 같아요.'
          : '조정한 목표보다 ' + (r.count - r.after) + '세트 많아요.') +
        (feedback ? ' 기록이 맞는지 확인해 주세요.' : '')
      );
  }
}

export function resultSummary(rows: WorkoutResult[], locale: CoachLocale) {
  if (!rows.length) return null;
  const counts: Record<State, number> = {
    met: 0,
    partial: 0,
    extra: 0,
    changed: 0,
    active: 0,
    pending: 0,
    unknown: 0,
  };
  for (const row of rows) counts[row.state]++;
  const labels = {
    ko: {
      met: '목표 일치',
      partial: '일부 기록',
      extra: '목표 초과',
      changed: '변경',
      active: '진행 중',
      pending: '시작 전',
      unknown: '미확인',
    },
    en: {
      met: 'as planned',
      partial: 'partial',
      extra: 'above target',
      changed: 'changed',
      active: 'in progress',
      pending: 'pending',
      unknown: 'unverified',
    },
    ja: {
      met: '目標どおり',
      partial: '一部記録',
      extra: '目標超過',
      changed: '変更',
      active: '進行中',
      pending: '開始前',
      unknown: '未確認',
    },
  }[locale];
  const prefix =
    locale === 'ko'
      ? '코치와 조정한 세트 수'
      : locale === 'ja'
        ? 'コーチと調整したセット数'
        : 'Coach-adjusted sets';
  const line = [
    prefix,
    ...(Object.keys(counts) as State[])
      .filter((k) => counts[k])
      .map((k) =>
        locale === 'en'
          ? counts[k] + ' ' + labels[k]
          : labels[k] + ' ' + counts[k] + (locale === 'ko' ? '회' : '件')
      ),
  ].join(' · ');
  if (counts.partial < 2) return line;
  return (
    line +
    (locale === 'ko'
      ? '\n세트 수가 적게 기록된 날이 두 번 이상이에요. 기록이 빠진 날이 있는지 먼저 확인해 주세요.'
      : locale === 'ja'
        ? '\n目標より記録が少ない日が複数あります。記録漏れがないか確認してください。'
        : '\nFewer sets were logged on multiple days. Check for missing entries first.')
  );
}
