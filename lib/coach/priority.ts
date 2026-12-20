import type { DailyPlan } from '@/lib/report/daily-plan';
import { choicesOf, type PriorityRule } from '@/lib/training/decision-trace';

const rationale: Record<PriorityRule, string> = {
  primaryPower: '파워 훈련의 중심이 되는 폭발적인 동작을 먼저 확보했어요.',
  powerStrength: '파워 운동과 함께 할 근력 본운동으로 골랐어요.',
  pin: '일정 기간 반복하기로 정해 둔 본운동이라 우선했어요.',
  anchor: '근력 훈련의 기준이 되는 본운동을 우선했어요.',
  lower: '하체 근력 본운동을 먼저 확보했어요.',
  alternate: '무릎 중심 동작과 엉덩이 중심 동작을 함께 넣으려고 골랐어요.',
  squatHinge: '하체 본운동에서는 스쿼트와 힙힌지를 먼저 고려했어요.',
  flat: '상체 밀기의 첫 본운동으로 평벤치 프레스를 우선했어요.',
  flatDumbbell: '상체 밀기의 첫 본운동으로 평벤치에서 하는 덤벨 프레스를 우선했어요.',
  horizontal: '상체 밀기에서 가슴을 쓰는 수평 밀기를 먼저 골랐어요.',
  pull: '상체 당기기에서 수평·수직 당기기를 먼저 골랐어요.',
  primary: '근력 본운동으로 할 수 있는 동작을 우선했어요.',
  opposite: '앞서 고른 본운동과 동작이 겹치지 않도록 골랐어요.',
  direction: '첫 본운동 다음에 들어갈 동작의 방향을 고려했어요.',
  arm: '본운동에 맞춰 팔 보조 운동을 넣었어요.',
  support: '이미 고른 운동과 다른 부위나 기능을 보강하려고 넣었어요.',
  power: '오늘 목표에 필요한 파워 운동 수를 채우려고 골랐어요.',
  strength: '오늘 목표에 필요한 근력 운동 수를 채우려고 골랐어요.',
  pattern: '남은 시간에 들어가면서 동작이 겹치지 않는 후보를 먼저 검토했어요.',
  fits: '해당 구간의 구성과 시간 조건을 만족한 후보 중 앞에 있었어요.',
  fallback: '해당 구간에 맞는 후보가 부족해서 남은 시간에 가능한 운동으로 채웠어요.',
  shortest:
    '기본 조건으로 이 구간을 채우기 어려워 가능한 동작 중 시간이 짧은 운동을 골랐어요.',
  rotation: '여러 번 교체했던 운동 대신 다른 후보를 우선했어요.',
  topUp: '기본 구성을 채운 뒤 남은 시간에 들어가는 운동을 추가했어요.',
  core: '남은 시간에 코어 운동을 보충했어요.',
  holdSwap:
    '주요 근력 운동을 확보한 뒤 보조 동작 하나를 같은 역할의 버티기 운동으로 바꿨어요.',
  holdAdd: '하체 본운동을 고른 뒤 시간과 자리가 남아 버티기 운동으로 보강했어요.',
  holdCore:
    '세트 수와 부담이 늘지 않도록 같은 역할의 코어 운동을 버티기 동작으로 교체했어요.',
};

type Library = Parameters<typeof choicesOf>[1];

export function explainPriority(
  plan: DailyPlan,
  library: Library,
  shown: Set<string>,
  ids: string[]
) {
  const data = choicesOf(plan.decisionIndex, library);
  if (!data) return null;
  const { sorted, choices, postponed, outside } = data;
  const pos = ids.map((id) => sorted.findIndex((ex) => ex.id === id));
  if (pos.some((i) => i < 0)) return null;
  const active = (i: number) => {
    const ex = sorted[i];
    return (
      ex &&
      shown.has(ex.id) &&
      plan.picks.some((p) => p.exerciseId === ex.id && !p.manual)
    );
  };
  const observed = choices.filter(
    (c) =>
      c && Object.hasOwn(rationale, c.rule) && active(c.at) && Array.isArray(c.peers)
  );
  const describe = (step: (typeof choices)[number]) => {
    const ex = sorted[step.at];
    const parts = plan.picks.find((p) => p.exerciseId === ex.id)?.score?.parts;
    const extra =
      (parts?.favorite ?? 0) > 0 ? ' 당시 즐겨찾기도 후보 점수에 반영됐어요.' : '';
    return ex.title + ' · ' + rationale[step.rule] + extra;
  };
  if (!ids.length) {
    const main = observed.filter((c) => c.slot === 'main').slice(0, 3);
    return main.length
      ? '본운동을 고른 기준이에요.\n' + main.map(describe).join('\n')
      : null;
  }
  if (ids.length === 2) {
    // Only compare lifts that actually competed on this pass, before execution sorting.
    const race = observed.find(
      (c) => pos.includes(c.at) && pos.some((p) => p !== c.at && c.peers.includes(p))
    );
    if (!race) return null;
    const other = pos.find((p) => p !== race.at)!;
    if (race.rule === 'holdSwap' || race.rule === 'holdCore') return describe(race);
    const later = active(other)
      ? '두 운동 모두 포함됐어요. 이 기준은 운동을 고른 순서에 관한 거예요.'
      : sorted[other].title +
        '도 그 자리에 들어갈 수 있었지만 이번 구성에는 포함되지 않았어요.';
    return describe(race) + '\n' + later;
  }
  const at = pos[0];
  if (active(at)) {
    const hit = observed.find((c) => c.at === at);
    return hit ? describe(hit) : null;
  }
  const race = observed.findLast((c) => c.peers.includes(at));
  const lead = sorted[at].title + ' · 기본 조건은 통과했어요. ';
  if (race?.rule === 'holdSwap' || race?.rule === 'holdCore')
    return lead + '\n' + describe(race);
  if (race) return lead + '같은 자리에서 다른 운동이 우선됐어요.\n' + describe(race);
  if (outside.includes(at))
    return lead + '오늘 목표와 부위에 맞춰 정한 기본 운동 구간에는 해당하지 않았어요.';
  if (postponed.includes(at))
    return (
      lead + '최근 수행했거나 오늘 교체한 운동이라 처음 후보를 정렬할 때 뒤로 보냈어요.'
    );
  return null;
}
