import 'server-only';
import { loadArmcareHistory, type ArmcareHistoryItem } from '@/lib/armcare/history';
import type { getCurrentUser } from '@/lib/dal';
import { toDateKey } from '@/lib/pitch-stats';
import { visibleExercises, type CachedExercise } from '@/lib/library-cache';
import { areasOf, ARMCARE_CATEGORY, findArmcareArea, primaryArea, type ArmcareAreaKey } from '@/lib/armcare/anatomy';
import { loadArmcareToday, notAdvised } from '@/lib/armcare/today';
import {
  AFTER_THROWING_TEXT,
  ARMCARE_KIND_TEXT,
  ARMCARE_OFF_TEXT,
  armcareChoices,
  armcareMinutes,
  pairRoles,
  routineFits,
  type ArmcareChoice,
  type ArmcareKind,
} from '@/lib/armcare/routine';
import { ageFromBirthDate } from '@/lib/profile';
import { loadArmPain, type ArmPainLine } from '@/lib/armcare/coverage-load';
import { loadMyRoutines } from '@/lib/armcare/my-routines-store';
import { MY_ROUTINE_MAX } from '@/lib/armcare/my-routines';
import { favoriteExerciseIds } from '@/lib/favorites';

import { toArmcareViews } from '@/app/(app)/training/armcare-views';
import type { ArmcareExerciseView } from '@/app/(app)/training/armcare-media';

/**
 * 아이폰 앱 암케어 화면(native/src/app/training-armcare.tsx)이 그릴 것 — 웹 암케어 칸(app/(app)/training/armcare-section.tsx)이 서버에서
 * 모으는 것과 같은 함수 · 같은 규칙(loadArmcareToday · notAdvised · toArmcareViews · loadArmPain)으로, 화면 모양 대신 평범한 JSON 으로.
 * 'use server' 파일에 두지 않는다 — user 를 받는 함수가 거기 있으면 누구나 부를 수 있는 입구가 된다.
 */

type AppUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** 체크 목록의 한 줄 — 웹 ArmcareTodayItem 과 같은 뜻, 부위 이름까지 붙여 */
export type AppArmcareItem = {
  exercise: ArmcareExerciseView;
  area: ArmcareAreaKey;
  areaLabel: string | null;
  sets?: number;
  setsDone?: number;
  generation?: string;
  done: boolean;
  /** 만든 뒤 몸 상태가 바뀌어 지금은 권하지 않는 운동(아직 안 한 것만) */
  unsafe: boolean;
  /** 이름 옆 한마디 — 재활 운동의 '가볍게' 등 */
  note: string | null;
  /** 짝 운동의 앞 · 뒤(lib/armcare/routine.ts pairRoles) — 목록이 둘을 한 묶음으로 그린다. 옛 앱은 안 읽는다 */
  pair?: 'first' | 'second';
};

export type AppArmcareCustom =
  | { kind: 'checkin' }
  | { kind: 'rest'; reason: string; pain: boolean }
  | {
      kind: 'routine';
      decision: { kind: ArmcareKind; label: string; reason: string };
      afterThrowing: string | null;
      /** 오늘 팔 통증(통증 루틴 날) — 웹은 [통증 안내 보기]를 붙인다 */
      pain: boolean;
      /**
       * 지금 고를 수 있는 다른 것(2026-11-24) — 권한 것보다 가벼운 루틴 · 쉬기, 그리고 직접 고른 날엔 '권한 대로'. 옛 앱은 안 읽는다.
       * decision 은 지금 하는 것(직접 골라 만든 날은 고른 종류)이고, 권한 것은 recommended 에 있다.
       */
      choices?: { choice: ArmcareChoice; label: string; recommended: boolean }[];
      /** 권한 종류 — 직접 고르지 않았으면 decision 과 같다 */
      recommended?: { kind: ArmcareKind; label: string; reason: string };
      /** 쉬는 날로 고른 날 — routine 은 null(옛 앱은 만들기 전 화면을 보인다) */
      off?: { label: string; reason: string };
      routine: {
        kind: ArmcareKind;
        label: string;
        reason: string;
        notes: string[];
        estimatedMinutes: number;
        items: AppArmcareItem[];
      } | null;
    };

export type AppMyRoutine = {
  id: string;
  name: string;
  items: AppArmcareItem[];
  estimatedMinutes: number;
  hidden: number;
};

export type AppArmcareTodayTab = {
  tab: 'today';
  revision?: string | null;
  equipment?: string[];
  continuing?: boolean;
  advisory?: string;
  creation?: { kind: ArmcareKind | 'rest'; reason: string };
  dateKey: string;
  custom: AppArmcareCustom;
  /**
   * 팔 통증 안내 시트(웹 arm-pain-guide.tsx 의 ArmPainView)에 넣을 오늘 아픈 자리 · 정도 · 나이 — '통증 안내 보기'가 앱 시트로 연다.
   * 오늘 아픈 팔이 없으면 null. 옛 앱은 이 칸을 모르고 custom.pain(참 · 거짓)만 본다.
   */
  painView?: { spots: ArmcareAreaKey[]; level: number | null; age: number | null } | null;
  routines: AppMyRoutine[];
  routineMax: number;
  painToday: boolean;
  week: { key: string; done: boolean }[];
};

export type AppArmcareGuideTab = {
  history?: ArmcareHistoryItem[];
  tab: 'guide';
  auxiliary?: { pain: boolean; routines: boolean; favorites: boolean; history: boolean; media: boolean };
  dateKey: string;
  exercises: ArmcareExerciseView[];
  coverage: { pain: ArmPainLine | null; age?: number | null };
  untagged: number;
  /**
   * '내 루틴에 담기' 창의 루틴 목록(웹 armcare-section.tsx 의 routines 와 같은 값) — 부위 카드의 운동 줄 [담기]. 옛 앱은 안 읽는다.
   */
  routines?: { id: string; name: string; exerciseIds: string[] }[];
  /** 즐겨찾기한 운동 id — 운동 줄의 별 · 머리의 즐겨찾기 모음(앱, 2026-10-20). 옛 앱은 안 읽는다 */
  favoriteIds?: string[];
};


export async function loadAppArmcareTab(
  user: AppUser,
  tab: 'today' | 'guide',
  today: Date
): Promise<AppArmcareTodayTab | AppArmcareGuideTab> {
  if (tab === 'guide') {
    /* 부위별 보강(armcare-section.tsx 의 guide 가지)과 같은 운동 · 같은 지도 */
    const library = await visibleExercises();
    const armcareLib = library.filter((ex) => ex.category === ARMCARE_CATEGORY);
    const dateKey = toDateKey(today);
    // Authentication/setup are checked by the action before these independent reads.
    const [media, painResult, mine, favorites, history] = await Promise.allSettled([
      toArmcareViews(armcareLib),
      loadArmPain(user.id, dateKey),
      loadMyRoutines(user.id),
      favoriteExerciseIds(user.id),
      loadArmcareHistory(user.id, dateKey),
    ]);
    const exercises = media.status === 'fulfilled' ? media.value : await toArmcareViews(armcareLib, undefined, true);
    const map = painResult.status === 'fulfilled' ? painResult.value : null;
    return {
      tab: 'guide', dateKey, exercises,
      auxiliary: { pain: !!map, routines: mine.status === 'fulfilled', favorites: favorites.status === 'fulfilled', history: history.status === 'fulfilled', media: media.status === 'fulfilled' },
      history: history.status === 'fulfilled' ? history.value : undefined,
      coverage: { pain: map?.pain ?? null, age: user.birthDate ? ageFromBirthDate(user.birthDate, today) : null },
      untagged: exercises.filter((ex) => areasOf(ex.targetMuscles).length === 0).length,
      routines: mine.status === 'fulfilled' ? mine.value.map((r) => ({ id: r.id, name: r.name, exerciseIds: r.items.map((it) => it.exerciseId) })) : undefined,
      favoriteIds: favorites.status === 'fulfilled' ? exercises.filter((ex) => favorites.value.has(ex.id)).map((ex) => ex.id) : undefined,
    };
  }

  const [data, library, mine] = await Promise.all([loadArmcareToday(user, today), visibleExercises(), loadMyRoutines(user.id)]);
  const byId = new Map(library.map((ex) => [ex.id, ex]));

  /* 체크 목록 줄 — 웹 armcare-section.tsx 의 items 만들기와 같다 */
  const toItems = async (
    picks: { exerciseId: string; sets: number; area?: ArmcareAreaKey; note?: string | null; pair?: string }[],
    unsafeOf: (ex: CachedExercise, done: boolean) => boolean,
    doneSet: Set<string>,
    fallbackArea: ArmcareAreaKey
  ): Promise<AppArmcareItem[]> => {
    const usable = picks.filter((p) => byId.has(p.exerciseId));
    const views = await toArmcareViews(
      usable.map((p) => byId.get(p.exerciseId)!),
      new Map(usable.map((p) => [p.exerciseId, p.sets]))
    );
    const roles = pairRoles(usable);
    return usable.map((p, i) => {
      const ex = byId.get(p.exerciseId)!;
      const generation = p.area ? data.routine?.generation ?? data.savedRow?.id : undefined;
      const setsDone = doneSet.has(p.exerciseId) ? (generation ? data.progress[p.exerciseId] ?? p.sets : p.sets) : 0;
      const done = setsDone >= p.sets;
      const area = primaryArea(ex.targetMuscles ?? [])?.key ?? p.area ?? fallbackArea;
      return {
        exercise: views[i], sets: p.sets, setsDone, generation,
        area,
        areaLabel: findArmcareArea(area)?.label ?? null,
        done,
        unsafe: !done && unsafeOf(ex, done),
        note: p.note ?? null,
        ...(roles[i] ? { pair: roles[i] } : {}),
      };
    });
  };

  let custom: AppArmcareCustom;
  if (!data.hasCheckinToday) {
    custom = { kind: 'checkin' };
  } else if (data.decision.kind === 'rest') {
    custom = { kind: 'rest', reason: data.decision.reason, pain: data.armPain != null };
  } else {
    const decision = data.decision;
    /*
     * 직접 고른 루틴 — 고른 것이 지금도 고를 수 있는 것이면(권한 것이 그대로이거나 더 가벼운 쪽) 그 종류를 오늘 할 것으로 보인다. 아니면
     * (오후에 던져 권한 것이 회복으로 바뀜) 권한 것을 보이고 화면이 '구성이 바뀜'을 알린다 — 옛 앱도 decision 만 보면 같은 판단을 한다.
     */
    const saved = data.routine;
    const chosenKind: ArmcareKind | 'off' | null = saved?.recommended != null ? (saved.off ? 'off' : saved.kind) : null;
    const chosenOk = saved != null && chosenKind != null && routineFits(saved, decision.kind);
    const off = saved?.off && chosenOk ? ARMCARE_OFF_TEXT : undefined;
    const doing: ArmcareKind = chosenOk && chosenKind !== 'off' ? chosenKind : decision.kind;
    const choices = [
      ...(chosenOk ? [{ choice: decision.kind as ArmcareChoice, label: ARMCARE_KIND_TEXT[decision.kind].label, recommended: true }] : []),
      ...armcareChoices(decision.kind)
        .filter((c) => c !== chosenKind)
        .map((c) => ({ choice: c, label: c === 'off' ? ARMCARE_OFF_TEXT.label : ARMCARE_KIND_TEXT[c].label, recommended: false })),
    ];
    const routine = data.routine && !data.routine.off
      ? {
          kind: data.routine.kind,
          label: ARMCARE_KIND_TEXT[data.routine.kind].label,
          reason: data.routine.reason,
          notes: data.routine.notes,
          estimatedMinutes: data.routine.estimatedMinutes,
          items: await toItems(
            data.routine.items.map((it) => ({ exerciseId: it.exerciseId, sets: it.sets, area: it.area, pair: it.pair })),
            (ex) => notAdvised(data, ex, false),
            data.doneToday,
            'shoulder-back'
          ),
        }
      : null;
    custom = {
      kind: 'routine',
      decision: {
        kind: doing,
        label: ARMCARE_KIND_TEXT[doing].label,
        reason: doing === decision.kind ? decision.reason : (saved?.reason ?? decision.reason),
      },
      afterThrowing: decision.afterThrowing ? AFTER_THROWING_TEXT : null,
      pain: data.armPain != null,
      routine,
      choices,
      recommended: { kind: decision.kind, label: ARMCARE_KIND_TEXT[decision.kind].label, reason: decision.reason },
      ...(off ? { off } : {}),
    };
  }

  /* 내 루틴 — 숨긴 운동과 암케어가 아닌 것은 빼고, 담은 차례 그대로(웹과 같다) */
  const routines: AppMyRoutine[] = await Promise.all(
    mine.map(async (r) => {
      const usable = r.items.filter((it) => byId.get(it.exerciseId)?.category === ARMCARE_CATEGORY);
      const items = await toItems(usable, (ex) => notAdvised(data, ex, true), data.doneToday, 'shoulder-back');
      const minutes = usable.reduce((sum, it) => {
        const ex = byId.get(it.exerciseId)!;
        return sum + armcareMinutes({ ...ex, targetMuscles: ex.targetMuscles ?? [] }, it.sets);
      }, 0);
      return {
        id: r.id,
        name: r.name,
        items,
        estimatedMinutes: Math.max(1, Math.round(minutes)),
        hidden: r.items.length - usable.length,
      };
    })
  );

  return {
    tab: 'today',
    dateKey: data.todayKey,
    equipment: data.equipment, continuing: data.continuing, advisory: data.advisory,
    revision: data.revision,
    creation: data.creation,
    custom,
    painView: data.armPain ? { spots: [...data.armPain.spots], level: data.armPain.level ?? null, age: data.facts.profile.age } : null,
    routines,
    routineMax: MY_ROUTINE_MAX,
    painToday: data.decision.kind === 'rest' && data.facts.condition.painToday,
    week: data.week,
  };
}
