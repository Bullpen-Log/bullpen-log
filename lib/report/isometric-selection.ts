import { setFatigue } from '@/lib/report/recovery';
import { coreAllowed, coreProfiles } from '@/lib/report/core-roles';
import { movement, variantTaken } from '@/lib/report/daily-movements';
import { dailyRole, dailyTaken, holdConflict } from '@/lib/report/daily-roles';
import { primaryLift, supportAvailable } from '@/lib/report/daily-selection';
import { HOLD, directOnly } from '@/lib/report/isometric';
import type { ThemedExercise, ThemeKey } from '@/lib/report/theme';

type Rules<T extends ThemedExercise> = {
  theme: ThemeKey;
  goal: string;
  focus?: string | null;
  minutes: number;
  maxMain: number;
  total: number;
  cost: (exercise: T) => number;
  protectedIds: ReadonlySet<string>;
  recent?: ReadonlySet<string>;
  support?: Parameters<typeof supportAvailable>[2];
  rank: (id: string) => number;
};

// 체중으로 하던 같은 동작의 변형만 허용한다. 기구 운동과 첫 두 자리는 유지한다.
function compatible(x: ThemedExercise, prior: ThemedExercise) {
  if (x.category !== prior.category) return false;
  // 맨몸의 한발 무릎 보조 칸을 쓴다. 중량 스플릿 스쿼트·스텝업은 유지한다.
  if (x.id === HOLD.split && dailyRole(prior.id)?.slot === '한발 스쿼트')
    return prior.equipment?.length === 1 && prior.equipment[0] === '맨몸';
  if (dailyRole(x.id)?.slot !== dailyRole(prior.id)?.slot) return false;
  if (x.id === HOLD.lat) return prior.equipment?.includes('밴드');
  if (x.id === HOLD.wall) return true;
  if (x.id === HOLD.heel) return false; // 짧은 자세 확인으로 레그 컬이나 노르딕을 대체하지 않는다.
  if (x.id === HOLD.split && dailyRole(prior.id)?.role === '등척성 보조')
    return movement(prior.id).family === '스플릿 스쿼트';
  if (prior.equipment?.some(g => g !== '맨몸')) return false;
  if (x.id === HOLD.split || x.id === HOLD.lateral)
    return movement(x.id).family === movement(prior.id).family;
  return x.id === HOLD.bridge || x.id === HOLD.calf;
}

/** 기존 시간 안에서 보조 한 자리, 코어 한 자리를 각각 검토한다. 정렬은 호출부에서 다시 한다. */
export function placeHolds<T extends ThemedExercise>(
  main: T[], core: T[], holds: readonly T[], rules: Rules<T>
) {
  const { minutes, goal, theme, protectedIds, rank, cost } = rules;
  if (!holds.length || (theme !== 'lower' && theme !== 'upper') ||
      (goal !== '근력 향상' && goal !== '파워 향상')) return;
  const prior = rules.support?.yesterday;
  const choices = holds.filter(x => !directOnly(x.id) && !!x.holdSeconds && !x.reps &&
    !rules.recent?.has(x.id) && !protectedIds.has(x.id) &&
    !(prior && (prior.has(x.id) || variantTaken(x.id, prior) || holdConflict(x.id, prior))));
  // 기존 일일 순환 시드로 후보별 세 번 중 한 번 정도만 교체를 검토한다.
  // 적합한 후보가 여럿이면 순위로 하나만 선택한다. 횟수 보장이나 운동 강도 기준은 아니다.
  const ranked = choices.filter(x => rank(x.id) % 3 === 0).sort((a, b) => rank(a.id) - rank(b.id));
  const remaining = (remove?: T) => new Set([...main, ...core].filter(x => x !== remove).map(x => x.id));
  let total = rules.total;
  const fits = (delta: number) => total + delta <= Math.max(minutes, rules.total) + 1e-6 &&
    total + delta >= Math.min(rules.total, minutes * 0.75) - 1e-6;
  const allowed = (x: T, remove?: T) => {
    const rest = remaining(remove);
    return !dailyTaken(x.id, rest) && (!rules.support || supportAvailable(x, rest, rules.support));
  };

  if (minutes >= 60 && goal === '근력 향상' && main.filter(primaryLift).length >= 2) {
    for (const x of ranked) {
      if (x.category !== (theme === 'lower' ? '하체 스트렝스' : '상체 스트렝스')) continue;
      if (theme === 'upper' && (x.id !== HOLD.lat || rules.focus === 'upperPush')) continue;
      const i = main.findIndex((p, index) => index >= 2 && compatible(x, p) && !protectedIds.has(p.id));
      if (i >= 0) {
        const change = cost(x) - cost(main[i]);
        if (!fits(change) || !allowed(x, main[i])) continue;
        main[i] = x;
        total += change;
        break;
      }
      // 하체 보강은 원래 근력 구간에 배정되지 않는다. 고관절 외전·무릎 굴곡이
      // 비어 있고 시간과 종목 수 모두 여유가 있을 때만 남은 보조 한 칸을 쓴다.
      if ((x.id === HOLD.wall || x.id === HOLD.heel) && main.length < rules.maxMain &&
          fits(cost(x)) && allowed(x)) {
        main.push(x);
        total += cost(x);
        break;
      }
    }
  }

  // 코어는 같은 역할 한 칸만 교체한다. 세트 수·세 번째 자리·팔 지지 한도를 지킨다.
  for (const x of ranked) {
    const role = coreProfiles.get(x.id)?.role;
    if (!role) continue;
    const i = core.findIndex(p => coreProfiles.get(p.id)?.role === role && !protectedIds.has(p.id));
    if (i < 0 || !allowed(x, core[i]) || (x.sets ?? 0) > (core[i].sets ?? 0) ||
        (x.sets ?? 0) * setFatigue(x.intensity) > (core[i].sets ?? 0) * setFatigue(core[i].intensity) ||
        !fits(cost(x) - cost(core[i]))) continue;
    const revised = core.map((p, index) => i === index ? x : p);
    if (!revised.every((p, j) => coreAllowed(p, revised.slice(0, j), main, rules.focus))) continue;
    core[i] = x;
    break;
  }
}
