import 'server-only';
import { appNow } from '@/lib/clock';
import { zonedNoon } from '@/lib/time-zone';
import type { getCurrentUser } from '@/lib/dal';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { visibleExercises, type CachedExercise } from '@/lib/library-cache';
import { FALLBACK_REST_SECONDS } from '@/lib/exercise-meta';
import { ARMCARE_CATEGORY } from '@/lib/armcare/anatomy';


import { AFTER_THROWING_TEXT, ARMCARE_KIND_TEXT, pairRoles, routineFits } from '@/lib/armcare/routine';
import { loadArmcareToday, notAdvised } from '@/lib/armcare/today';
import { isRoutineId } from '@/lib/armcare/my-routines';
import { loadMyRoutine } from '@/lib/armcare/my-routines-store';
import { toArmcareViews } from '@/app/(app)/training/armcare-views';
import type { PlayerItem } from '@/app/(session)/armcare/play/[id]/armcare-player';

/**
 * 루틴 따라하기에 무엇을 띄울지 — 웹 화면(app/(session)/armcare/play/[id]/page.tsx)과 아이폰 앱 화면(app/actions/app-armcare.ts →
 * native/src/app/armcare/[id].tsx)이 같이 쓴다. 둘이 따로 고르면 같은 루틴이 두 화면에서 다른 운동 · 다른 경고로 열린다.
 *
 * 열 수 없으면 갈 곳(to)을 돌려준다 — 웹은 그리로 redirect(missing 이면 예전처럼 404), 앱은 까닭 화면을 보이고 암케어로 돌아간다.
 * 'use server' 파일에 두지 않는다 — userId 를 받는 함수가 거기 있으면 누구나 부를 수 있는 입구가 된다.
 */

export const ARMCARE_BACK = '/training?view=armcare';

type PlayUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** 따라하기 화면(ArmcarePlayer)이 받는 것 그대로 */
export type ArmcarePlay = {
  title: string;
  backHref: string;
  dateKey: string;
  notice: string | null;
  items: PlayerItem[];
  /** 교체 가능한 오늘 맞춤 루틴의 원래 순서(숨겨진 운동도 포함). */
  replacePlanIds?: string[];
  generation?: string;
  progress?: Record<string, number>;
  /**
   * 그날까지 최근 7일 — 날마다 암케어를 기록했나(lib/armcare/today.ts 의 week, 루틴 칸 맨 아래 점과 같은 셈). 앱 완료 화면의 '최근 7일'이 읽는다
   * (2026-10-30 시안 03). 옛 앱 · 웹 따라 하기는 안 읽는다.
   */
  week?: { key: string; done: boolean }[];
};

/**
 * 따라하기가 어느 날의 것인가 — 연 링크가 적어 준 날(?d=), 없거나 이상하면 오늘.
 *
 * 따라하기 도중에 체크를 남기면 이 화면이 서버에서 새로 그려진다(체크가 화면을 다시
 * 읽게 한다). 밤 11시 50분에 시작해 자정을 넘겨 체크하면, 새로 그릴 때의 '오늘'은 다음
 * 날이라 그날의 루틴이 없다며 루틴 도중에 암케어 화면으로 튕겼다(2026-09-26 검토). 시작한
 * 날을 주소에 박아 둔다. 어제까지만 받는다 — 그보다 오래된 주소는 오늘로 연다.
 */
function playDay(d: unknown, todayKey: string): string {
  return typeof d === 'string' && (d === todayKey || d === shiftDateKey(todayKey, -1))
    ? d
    : todayKey;
}

/**
 * 오늘 루틴 또는 저장한 내 루틴을 재생한다.
 *
 * 목록이 보여 주는 것과 같게 한다 — 같은 운동, 같은 체크, 같은 경고:
 *   맞춤 루틴  숨긴 운동만 뺀다(armcare-section.tsx 와 같다)
 *   내 루틴    숨긴 운동과 암케어가 아닌 것을 뺀다
 *   경고       지금 몸 상태에 안 맞는 운동, 만든 뒤 바뀐 루틴 종류, 통증을 남긴 날
 *              (lib/armcare/today.ts 의 notAdvised — 목록과 같은 규칙)
 */
export async function loadArmcarePlay(
  user: PlayUser,
  id: string,
  d: unknown,
): Promise<({ ok: true } & ArmcarePlay) | { ok: false; to: string; missing?: true }> {
  /* missing — 없는 루틴. 웹은 예전처럼 404, 앱은 암케어 목록으로 */
  if (id !== 'today' && !isRoutineId(id))
    return { ok: false, to: ARMCARE_BACK, missing: true };
  const mine = id !== 'today';

  const now = appNow();
  const todayKey = toDateKey(now);
  const dateKey = playDay(d, todayKey);
  /* 어제 것을 이어 하면 그날(기기 시간대 한낮, lib/time-zone.ts)의 루틴·체크·몸 상태로 읽는다 */
  if (!mine && typeof d === 'string' && d !== todayKey) return { ok: false, to: ARMCARE_BACK };
  const day = dateKey === todayKey ? now : zonedNoon(dateKey);

  const [data, library, routine] = await Promise.all([
    loadArmcareToday(user, day),
    visibleExercises(),
    mine ? loadMyRoutine(user.id, id) : Promise.resolve(null),
  ]);

  // Use today's status even when opening yesterday's saved routine.
  const current = dateKey === todayKey ? data : await loadArmcareToday(user, now);
  if (!current.hasCheckinToday || current.decision.kind === 'rest') return { ok: false, to: ARMCARE_BACK };

  let title: string;
  let picks: { exerciseId: string; sets: number; note?: string | null; pair?: string }[];
  let notice: string | null = null;
  const doneBeforeIds = data.doneToday;

  if (!mine) {
    /* 아직 안 만들었거나 통증인 날 — 루틴 칸이 그 까닭을 보여 준다 */
    if (!data.routine || data.routine.off || data.decision.kind === 'rest') return { ok: false, to: ARMCARE_BACK };
    // 단계를 넘은 루틴은 일부만 남겨도 세트·구성 비율이 맞지 않는다. 어제 링크도 오늘 상태를 적용한다.
    if (!routineFits(data.routine, data.decision.kind) ||
        (dateKey !== todayKey && (current.creation.kind === 'rest' || !routineFits(data.routine, current.creation.kind)))) {
      return { ok: false, to: ARMCARE_BACK };
    }
    title = `오늘의 ${ARMCARE_KIND_TEXT[data.routine.kind].label}`;
    picks = data.routine.items.map((it) => ({ exerciseId: it.exerciseId, sets: it.sets, pair: it.pair }));
  } else {
    if (!routine) return { ok: false, to: ARMCARE_BACK, missing: true };
    title = routine.name;
    picks = routine.items;
    /*
     * 내 루틴도 위의 문을 지난다 — 오늘 체크인이 없거나 오늘 쉬는 날이면 열지 않는다(앱 목록이 ▶ 를 미리 막고 까닭을 보인다).
     * 여기 오는 쉬는 날은 어제 링크로 연 어제가 쉬는 날이었던 경우뿐이라, 막지 않고 위에 한 번 알린다
     */
    if (data.decision.kind === 'rest') notice = '통증을 기록한 날이에요. 오늘은 쉬는 걸 권해요.';
  }
  /* 등판 날(아직 안 던짐) — 루틴은 그대로, 던진 뒤에 하라고 한 줄 */
  if (data.decision.kind !== 'rest' && data.decision.afterThrowing) {
    notice = notice ? `${notice} ${AFTER_THROWING_TEXT}` : AFTER_THROWING_TEXT;
  }

  const byId = new Map(library.map((ex) => [ex.id, ex]));
  // 어제의 루틴을 열 때는 오늘 진행 중인 별개 루틴의 부하를 제외하지 않는다.
  const state = dateKey === todayKey ? current : { ...current, decision: current.creation };
  const usable = picks.filter((p) => {
    const ex = byId.get(p.exerciseId);
    return ex != null && (!mine || ex.category === ARMCARE_CATEGORY) && !notAdvised(state, ex, mine);
  });
  /* 짝 운동 — 거른 뒤에도 둘이 붙어 남았을 때만 번갈아 한다 */
  const roles = pairRoles(usable);
  const items = await armcarePlayerItems(usable.map((p, i) => {
    const ex = byId.get(p.exerciseId)!;
    const doneBefore = doneBeforeIds.has(p.exerciseId) && (mine || (data.progress[p.exerciseId] ?? p.sets) >= p.sets);
    return {
      exercise: ex,
      sets: p.sets,
      ...(roles[i] ? { pair: roles[i] } : {}),
      doneBefore,
      unsafe: !doneBefore && notAdvised(data, ex, mine),
      note: p.note ?? null,
    };
  }));

  return {
    ok: true,
    title,
    backHref: ARMCARE_BACK,
    dateKey,
    notice,
    items,
    ...(!mine ? { generation: data.routine?.generation ?? data.savedRow?.id, progress: data.progress } : {}),
    replacePlanIds: id === 'today' && dateKey === todayKey && data.routine
      ? data.routine.items.map((item) => item.exerciseId)
      : undefined,
    week: data.week,
  };
}

/** 교체한 운동도 처음 들어올 때와 같은 처방과 미디어를 받는다. */
export async function armcarePlayerItems(picks: {
  exercise: CachedExercise;
  sets: number;
  pair?: 'first' | 'second';
  doneBefore: boolean;
  unsafe: boolean;
  note?: string | null;
}[]): Promise<PlayerItem[]> {
  const views = await toArmcareViews(
    picks.map((pick) => pick.exercise),
    new Map(picks.map((pick) => [pick.exercise.id, pick.sets]))
  );
  return picks.map(({ exercise: ex, ...pick }, i) => ({
    ...pick,
    exercise: views[i],
    reps: ex.reps,
    holdSeconds: ex.holdSeconds,
    restSeconds: ex.restSeconds ?? FALLBACK_REST_SECONDS,
    perSide: ex.perSide,
    replaceable: ex.category === ARMCARE_CATEGORY,
  }));
}
