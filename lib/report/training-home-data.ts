import 'server-only';
import { focusPointLabel } from '@/lib/exercise-meta';
import { prisma } from '@/lib/prisma';
import { loadTodayCoreCached, type UserForToday } from '@/lib/report/today-data';
import { TRAINING_SCREEN_TEXT, trainingScreenOf } from '@/lib/report/training-screen';
import { STATE_NOTICE_TEXT, stateNoticeOf } from '@/lib/report/state-notice';
import { PROGRAMS, PROGRAMS_ENABLED, audienceOf, parseProgram, profileBlock } from '@/lib/program/program';
import { activeProgram, buildProgramDay, hasFinishedBasics, programTodayOf } from '@/lib/program/load';
import { ageFromBirthDate } from '@/lib/profile';
import { loadArmcareToday, type UserForArmcare } from '@/lib/armcare/today';
import { ARMCARE_KIND_TEXT, routineFits } from '@/lib/armcare/routine';


import { loadMechanicsProgram } from '@/lib/mechanics/load';
import { mechanicsLevel } from '@/lib/mechanics/levels';
import { MECHANICS_FOLD_TEXT, foldSession, type DrillThrowNote } from '@/lib/mechanics/program';
import { toDateKey } from '@/lib/pitch-stats';
import { appNowMs } from '@/lib/clock';
import { readFrozenPlan, sessionListOf, type FrozenExercise } from '@/lib/workout/session-plan';
import { workoutSetProgress } from '@/lib/workout/set-progress';
import { targetView } from '@/lib/workout/target-override';
import { loadPainToday, type TargetEditDb } from '@/lib/workout/target-edit';
import { forTonnage, gateRows, planContextOf } from '@/lib/workout/load/plan-gate';
import { readSetLoads } from '@/lib/workout/load/server';
import { totalVolumeKg } from '@/lib/workout/summarize';
import { withJosa } from '@/lib/korean';
import type { TrainingPart } from '@/lib/training-part';

/**
 * 트레이닝 홈 앱 카드 셋(오늘 운동 · 암케어 · 메카닉)의 내용 — 웹 트레이닝 홈(app/(app)/training/training-home.tsx)과 아이폰 앱
 * (native/, app.loadAppTraining)이 같은 판정을 그린다. 그리기는 각자. 판정 차례 · 까닭은 각 함수 머리 주석.
 */
export type HomeUser = UserForToday & UserForArmcare & { id: string };

export type CardAction =
  /** 운동 판 열기 — program 이면 근력 프로그램 판(startProgramWorkout), 아니면 매일 일정(startWorkout) */
  | { kind: 'workout'; program: boolean; resume: boolean }
  /** 따라 하기 화면으로(암케어 · 메카닉) */
  | { kind: 'link'; href: string; label: string }
  /** 체크인 흐름을 연다 */
  | { kind: 'checkin'; label: string };

export type TrainingCard = {
  app: TrainingPart;
  /** 오늘 할 것 한 줄 */
  status: string;
  tone: 'normal' | 'done' | 'warn';
  /** 오른쪽 단추 — 없으면 › (카드를 누르면 그 앱) */
  action: CardAction | null;
  /** 암케어 — 내 팔 지도의 '2주째 안 한 곳' 한 줄(누르면 부위별 보강) */
  /** 메카닉 — 수준의 세션 칸(마친 수 · 모두) */
  bars?: { index: number; total: number; label: string } | null;
  /** 메카닉 — 드릴로 던진 공을 투구 기록에 남기라는 한 줄 */
  throwNote?: DrillThrowNote | null;
  /**
   * 암케어 · 메카닉 줄(2026-12-08 앱 트레이닝 탭 두 줄 카드)의 링 칸 — 할 것이 있는 날만: 모두 · 마친 수. 없으면 링은 마친 날만 다 찬다.
   * 옛 앱은 안 읽는다.
   */
  row?: { total: number; done: number } | null;
  /**
   * 오늘 운동 카드의 상태(2026-10-29 앱 트레이닝 탭 — 상태마다 주 단추 하나). 옛 앱은 이 칸을 모르고 status · action 만 읽는다.
   * none 일정 없음 · planned 할 운동 있음 · active 운동 중 · done 마침 · rest 쉬는 날(멈춤 · 남은 운동 없음)
   */
  state?: 'none' | 'planned' | 'active' | 'done' | 'rest';
  /** 일정 없음(none) — 만든 일정이 사라진 까닭. 그냥 안 만든 날은 null(앱은 status 대신 이것만 보인다 — 기본 글은 제목과 겹친다) */
  why?: string | null;
  /** 오늘 운동 — 그날 일정의 실제 값만(이름 · 종목 수 · 예상 분). 프로그램 날은 프로그램 이름 · 회차 */
  plan?: { notice?: string; title: string; sub: string | null; count: number | null; minutes: number | null } | null;
  /** 오늘 운동 — 그림 종류(2026-12-07 김민 시안): weight 아령 · power 번개(파워를 고른 날) · recovery 잎. 옛 앱은 안 읽는다 */
  kind?: 'weight' | 'power' | 'recovery';
  /** 기존 앱은 종목 수를 읽는다. 새 앱은 운동별 목표가 있으면 세트 진행률을 쓴다. */
  progress?: { done: number; total: number; minutes: number; sets?: { done: number; total: number; extra?: number; optional?: number } } | null;
  /** 마침 — 운동 시간(분) · 세트 · 볼륨(kg, 잰 무게만 — 일정 화면의 요약과 같은 셈, 0 이면 카드가 칸을 안 그린다) */
  stats?: { minutes: number; sets: number; volumeKg: number } | null;
  /** 근력 프로그램 날 — 오늘 세션 차례 · 모두(세션 칸 막대) */
  steps?: { index: number; total: number } | null;
};

export async function activeProgress(userId: string, session: { id: string; date: Date }, list?: FrozenExercise[]) {
  const [sets, painToday] = await Promise.all([
    prisma.userExerciseSet.findMany({ where: { sessionId: session.id }, select: { exerciseId: true, setNo: true } }),
    list?.some((e) => e.userTarget?.sets != null)
      ? loadPainToday(prisma as unknown as Pick<TargetEditDb, 'dailyCheckin'>, userId, session.date)
      : false,
  ]);
  const logged = new Map<string, number>();
  for (const row of sets) logged.set(row.exerciseId, (logged.get(row.exerciseId) ?? 0) + 1);
  // 운동 화면과 같은 사용자 목표를 적용한다. 목록을 복원할 수 없는 이전 기록은 종목 단위를 유지한다.
  const targets = list?.map((e) => e.userTarget?.sets == null ? e : {
    ...e, plannedSets: targetView(e, e.restSeconds ?? null, null, [], { painToday }).plannedSets,
  });
  const progress = targets?.length ? workoutSetProgress(targets, logged) : undefined;
  return { logged, entries: sets, targets, sets: progress && {
    done: progress.done, total: progress.total, extra: progress.extra, optional: progress.optional,
  } };
}

/** 마친 날 숫자 — 일정 화면의 마침 요약(training-today-data.ts done)과 같은 셈: 세트는 그 판의 모두, 볼륨은 그 판에 얼린 계약으로 견줄 수 있는 무게만 */
async function doneStatsOf(session: { id: string; plan: unknown; activeSeconds: number }): Promise<TrainingCard['stats']> {
  const sets = await prisma.userExerciseSet.findMany({
    where: { sessionId: session.id },
    select: { id: true, exerciseId: true, weightKg: true, reps: true, holdSeconds: true },
  });
  const gated = gateRows(sets, planContextOf(readFrozenPlan(session.plan)?.exercises ?? []), await readSetLoads(sets.map((x) => x.id)));
  return { minutes: Math.round(session.activeSeconds / 60), sets: sets.length, volumeKg: totalVolumeKg(forTonnage(gated)) }; // 반올림은 화면이 단위를 바꾼 뒤 한 번만(kg 에서 먼저 자르면 lb 가 운동 끝 카드와 1 어긋났다)
}

const card = (app: TrainingPart, status: string, rest: Partial<TrainingCard> = {}): TrainingCard => ({
  app,
  status,
  tone: 'normal',
  action: null,
  ...rest,
});

/**
 * 트레이닝 — 오늘 일정 한 줄과 [시작](운동 판으로 곧장).
 *
 * 차례(2판 P6-4 · P6-6): 마침 > 멈춤 > 근력 프로그램 날 > 일정 없음 > 상태 바뀜 > 남은 운동 없음 > 보통. 프로그램이 오늘
 * 주인이면(트레이닝 화면과 같은 판정 — lib/report/training-screen.ts) 그날 운동은 프로그램이라 프로그램 이름 · 일차와 프로그램 [시작]을 낸다
 * (사용자 결정 D6). 마침 · 멈춤이 먼저인 까닭: 마친 날은 무엇이든 마친 것이고, 멈춘 날은 프로그램도 기다린다(painWait).
 */
export async function workoutCardData(user: HomeUser, today: Date): Promise<TrainingCard> {
  /*
   * 오늘 판 · 진행 중인 프로그램을 오늘 셈과 같이 읽는다 — 예전엔 오늘 셈을 기다린 뒤에 읽어 왕복이 하나 더 쌓였다(2026-10-15 탭 전환
   * 속도). 오늘 판은 지난 판 닫기와 상관없는 오늘 줄이다. 프로그램은 오늘 셈이 지난 판을 닫으며 차례를 넘겼을 수 있어, 닫은 판이
   * 있었으면(드묾) 한 번 더 읽는다.
   */
  const midnight = new Date(`${toDateKey(today)}T00:00:00.000Z`);
  /*
   * 자정 전에 시작해 아직 하는 판(지난 날짜의 ACTIVE) — 오늘 셈이 떠난 판(3시간 넘게 아무 일 없음, lib/workout/stale.ts)을 닫으니 그 뒤에 남은
   * 것은 아직 운동 중이다. 같이 읽고, 오늘 셈이 판을 닫았으면(드묾) 한 번 더 읽는다(프로그램 줄과 같은 차례).
   */
  const earlierActive = () =>
    prisma.trainingSession.findFirst({
      where: { userId: user.id, status: 'ACTIVE', date: { lt: midnight } },
      orderBy: { date: 'desc' },
      select: { id: true, date: true, plan: true, activeSeconds: true, startedAt: true, mainStartedAt: true },
    });
  const [core, session, programFirst, earlierFirst] = await Promise.all([
    /* 홈 탭(@home)과 같은 요청에서 같은 셈이 두 번 돌지 않게 캐시 함수로(2026-10-16 점검 13번 — 탭 판 넷이 늘 함께 그려진다) */
    loadTodayCoreCached(user),
    prisma.trainingSession.findUnique({
      where: { userId_date: { userId: user.id, date: midnight } },
      select: { id: true, date: true, status: true, plan: true, activeSeconds: true, startedAt: true, mainStartedAt: true, _count: { select: { sets: true } } },
    }),
    PROGRAMS_ENABLED ? activeProgram(user.id) : Promise.resolve(null),
    earlierActive(),
  ]);
  const programRow = PROGRAMS_ENABLED && core.closedSessions > 0 ? await activeProgram(user.id) : programFirst;
  const earlier = core.closedSessions > 0 ? await earlierActive() : earlierFirst;
  const count = core.shownPicks.length;

  /* 그림 종류 — 회복 날은 잎, 파워를 고른 날은 번개, 그 밖(하체 · 상체 · 보조)은 아령 */
  const kindOf = (themeKey: string | null | undefined): TrainingCard['kind'] =>
    themeKey === 'recovery' ? 'recovery' : core.preferredWorkout === '파워' ? 'power' : 'weight';
  if (session?.status === 'FINISHED') {
    const frozen = readFrozenPlan(session.plan);
    const programName = frozen?.program ? (parseProgram(frozen.program.key)?.def.name ?? null) : null;
    return card('today', '오늘 운동을 마쳤어요', {
      tone: 'done',
      state: 'done',
      plan: { title: programName ?? frozen?.themeLabel ?? '오늘 운동', sub: null, count: null, minutes: null },
      kind: programName ? 'weight' : kindOf(frozen?.themeKey),
      stats: await doneStatsOf(session),
    });
  }
  /*
   * 어제 시작한 판이 아직 열려 있으면 그 판을 이어서 한다 — 오늘 판이 없거나 워밍업만 열었을 때. 멈춤보다 먼저 보는 까닭: 이미 연 판은
   * 운동 화면이 오늘 판정과 상관없이 연다(lib/workout/run-load.ts). 카드의 [이어서 하기]는 판을 새로 열지 않고 그 판을 읽는다(앱 tab.tsx).
   */
  if (earlier && (!session || (session.status === 'ACTIVE' && session._count.sets === 0))) {
    const frozen = readFrozenPlan(earlier.plan);
    const programName = frozen?.program ? (parseProgram(frozen.program.key)?.def.name ?? null) : null;
    const ids = new Set(frozen?.exercises.map((e) => e.id) ?? []);
    const { logged, sets } = await activeProgress(user.id, earlier, frozen?.exercises);
    const title = programName ?? frozen?.themeLabel ?? '오늘 운동';
    return card('today', `${title} · 어제 시작한 운동`, {
      action: { kind: 'workout', program: frozen?.program != null, resume: true },
      state: 'active',
      plan: { title, sub: null, count: ids.size, minutes: null },
      kind: programName ? 'weight' : kindOf(frozen?.themeKey),
      progress: {
        sets,
        done: [...ids].filter((id) => logged.has(id)).length,
        total: ids.size,
        minutes: Math.max(0, Math.round((earlier.activeSeconds * 1000 + appNowMs() - (earlier.mainStartedAt ?? earlier.startedAt).getTime()) / 60_000)),
      },
    });
  }
  /*
   * 오늘 판에 세트를 남겼으면(운동 중) 오늘 판정보다 먼저 이 판을 이어서 한다 — 운동 중에 통증 체크인을 하면 멈춤 · 남은 운동 없음 · 다시 만들기 알림이
   * [이어서 하기]를 가려, 열린 판은 마치기 · 강도 없이 3시간 뒤 저절로 닫혔다(최종 검토 B7). 운동 화면은 판정과 상관없이 그 판을 연다(run-load.ts).
   * 운동 중 = 판이 열려 있고 세트를 하나라도 남겼다 — 운동 일정 화면(training-today-data resume)과 같은 판정, 프로그램 날도 같다(B17). 진행은 운동 일정
   * 화면과 같은 목록(운동 판의 목록 — 운동 중에 바꾸거나 더한 운동까지)과 같은 완료(체크 또는 남긴 세트)로 센다.
   */
  if (session?.status === 'ACTIVE' && session._count.sets > 0) {
    const frozen = readFrozenPlan(session.plan);
    const program = frozen?.program ? parseProgram(frozen.program.key) : null;
    const ids = sessionListOf(session)?.map((e) => e.id) ?? core.shownPicks.map((p) => p.exerciseId);
    const { logged, sets } = await activeProgress(user.id, session, frozen?.exercises);
    const title = program?.def.name ?? frozen?.themeLabel ?? core.savedPlan?.theme.label ?? '오늘 운동';
    const sub = program && frozen?.program ? `${frozen.program.day}번 세션` : null;
    return card('today', sub ? `${title} · ${sub}` : `${title} · ${ids.length}종목`, {
      kind: program ? 'weight' : kindOf(frozen?.themeKey ?? core.savedPlan?.theme.key),
      progress: {
        sets,
        done: ids.filter((id) => core.doneIds.has(id) || logged.has(id)).length,
        total: ids.length,
        /* 마친 구간(activeSeconds) + 지금 구간(본운동을 시작한 때부터) */
        minutes: Math.max(0, Math.round((session.activeSeconds * 1000 + appNowMs() - (session.mainStartedAt ?? session.startedAt).getTime()) / 60_000)),
      },
      action: { kind: 'workout', program: program != null, resume: true },
      state: 'active',
      plan: { title, sub, count: ids.length, minutes: null },
      ...(program && frozen?.program ? { steps: { index: frozen.program.day, total: program.totalDays } } : {}),
    });
  }
  if (core.picked.halted) return card('today', '오늘은 운동을 처방하지 않았어요', { tone: 'warn', state: 'rest' });

  /* 프로그램 날은 트레이닝 화면의 프로그램 카드와 같은 길(buildProgramDay — 판정 · 오늘 판 · 중재) */
  const programView = programRow ? await buildProgramDay(core, programRow, user) : null;
  const screen = trainingScreenOf({
    halted: core.picked.halted,
    daily: programView?.arbitration.daily,
    savedPlan: core.savedPlan,
    shownCount: count,
    /* 할 프로그램 운동이 없는 날(다 빠짐)은 일정 만들기가 매일 일정을 짠다 — 프로그램 날로 보지 않는다(트레이닝 화면과 같은 값, 2판 P6 검토) */
    programWork: programView ? programTodayOf(programView) != null : false,
    programOpen: programView != null && programView.todayState !== 'none',
  });
  if (programView && screen.programOwns) {
    /*
     * 세트를 남긴 판은 위에서 이어서 한다 — 여기 오는 열린 판은 시작만 누른 빈 판이라 아직 운동 중이 아니다(B17: 매일 일정과 같은 기준, 예전엔 열기만 해도
     * '운동 중'). 하는 날인데 그날 운동이 하나도 없으면(모두 빠짐) 프로그램 시작이 트레이닝으로 되돌려 보낸다 — 단추 대신 › 로 프로그램 카드에 가게.
     * 시작만 누른 빈 판은 [시작]이 그 판을 다시 연다.
     */
    const canStart = programView.todayState === 'active' || (programView.decision.kind === 'go' && programView.rows.length > 0);
    const dayLabel = programView.arbitration.program?.today?.label ?? programView.dayLabel;
    return card('today', `${programView.plan.def.name} · ${dayLabel}`, {
      action: canStart ? { kind: 'workout', program: true, resume: false } : null,
      state: canStart ? 'planned' : 'rest',
      plan: { title: programView.plan.def.name, sub: dayLabel, count: null, minutes: null },
      kind: 'weight',
      steps: { index: programView.day, total: programView.plan.totalDays },
    });
  }
  if (!screen.usesPlan || !core.savedPlan) {
    return card('today', screen.stalePlan ? TRAINING_SCREEN_TEXT.stalePlanHome : '오늘 일정을 아직 안 만들었어요', {
      state: 'none',
      why: screen.stalePlan ? TRAINING_SCREEN_TEXT.stalePlanHome : null,
    });
  }
  const savedPlan = { notice: core.savedPlan.partialReason, title: core.savedPlan.theme.label, sub: null, count, minutes: core.shownMinutes };
  /*
   * 상태 바뀜(2판 P6-6) — 트레이닝 화면의 띠와 같은 함수(lib/report/state-notice.ts). 한 번 눌러 다시 만들 수 있는 날만 주의 색 한 줄로 알리고
   * (운동 중 · 체크인 없는 날은 홈에서 할 것이 없어 보통 카드), 카드를 누르면 띠가 있는 트레이닝 화면으로 간다. [시작]은 그대로 둔다 — 알림은
   * 다시 만들기를 권할 뿐이고, 무리인 운동은 안전 재검사가 이미 뺐다. '일정 없음' 뒤인 까닭: 바뀜은 저장한 일정이 있어야 견준다.
   */
  const notice = stateNoticeOf(core.stateChanges, {
    programOwns: screen.programOwns,
    droppedForSafety: core.droppedForSafety,
    session: session?.status === 'ACTIVE' ? 'active' : 'none',
    checkedIn: core.hasCheckinToday,
  });
  if (notice.kind === 'remake' && notice.canRemake) {
    return card('today', STATE_NOTICE_TEXT.home, {
      tone: 'warn',
      action: count > 0 ? { kind: 'workout', program: false, resume: false } : null,
      state: count > 0 ? 'planned' : 'none',
      plan: savedPlan,
    });
  }
  /* 운동을 다 뺀 날은 일정 없는 날처럼 '오늘 뭐 할까요?'로 다시 만든다(2026-12-07 김민 — 예전엔 쉬는 날 카드). 운동 중이면 위에서 이어서 한다 */
  if (count === 0)
    return card('today', '일정에 남은 운동이 없어요', { state: 'none', why: '일정에 남은 운동이 없어요', plan: savedPlan });
  /*
   * 운동 중(세트를 남긴 판)은 위에서 돌려줬다 — 여기는 시작 전. 워밍업만 열었다 나온 빈 판도 시작 전이고 [운동 시작]이 그 판을 다시 연다. 그 판의 목록이
   * 오늘 목록이라(운동 일정 화면과 같다) 종목 수도 그 판으로 센다(최종 검토 B17).
   */
  const kinds = (session?.status === 'ACTIVE' && !readFrozenPlan(session.plan)?.program ? sessionListOf(session)?.length : null) ?? count;
  return card('today', `${core.savedPlan.theme.label} · ${kinds}종목 · 약 ${core.shownMinutes}분`, {
    kind: kindOf(core.savedPlan.theme.key),
    progress: null,
    action: { kind: 'workout', program: false, resume: false },
    state: 'planned',
    plan: savedPlan,
  });
}

/**
 * 암케어 — 오늘 루틴(재활 중이면 재활) 한 줄과 [시작](따라 하기로 곧장). 밑에 내 팔 지도의 '2주째 안 한 곳'을 한 줄
 * 띄우고 누르면 부위별 보강(내 팔 지도)으로 간다(lib/armcare/coverage-load.ts — 아픈 곳은 뺀다).
 */
export async function armcareCardData(user: HomeUser, today: Date): Promise<TrainingCard> {
  const data = await loadArmcareToday(user, today);
  if (!data.hasCheckinToday) {
    return card('armcare', '체크인을 남기면 오늘 루틴을 짜요', {
      action: { kind: 'checkin', label: '체크인' },
    });
  }
  if (data.decision.kind === 'rest') return card('armcare', '오늘은 팔을 쉬는 날이에요', { tone: 'warn' });
  if (!data.routine) return card('armcare', '오늘 루틴을 아직 안 만들었어요');
  if (data.routine.off) return card('armcare', '오늘은 쉬는 날이에요');
  const items = data.routine.items;
  const total = items.reduce((n,it) => n + it.sets, 0);
  const done = items.reduce((n,it) => n + (data.doneToday.has(it.exerciseId)
    ? Math.min(it.sets, data.progress[it.exerciseId] ?? it.sets) : 0), 0);
  const label = ARMCARE_KIND_TEXT[data.routine.kind].label;
  if (total > 0 && done >= total) {
    return card('armcare', `오늘 ${withJosa(label, '을/를')} 마쳤어요`, { tone: 'done' });
  }
  if (!routineFits(data.routine, data.decision.kind)) {
    return card('armcare', '오늘 상태에 맞게 단계를 다시 선택해 주세요', { tone: 'warn' });
  }
  return card('armcare', `${label} · ${items.length}개 · 약 ${data.routine.estimatedMinutes}분`, {
    action: { kind: 'link', href: `/armcare/play/today?d=${data.todayKey}`, label: done > 0 ? '이어서' : '시작' },
    row: { total, done },
  });
}

/**
 * 메카닉 — 고른 수준의 다음 세션과 12칸 진행(수준을 안 골랐으면 고르라고).
 *
 * 어깨 · 팔꿈치가 아픈 날(2판 P6-5, D5) · 팔을 다 쓴 날 · 통증 확인 전(2판 P6 검토, lib/mechanics/fold.ts) — 프로그램 칸처럼 팔에 싣는 드릴은
 * 접고 무브먼트만 권한다. 까닭 머리말은 fold.cause. 펼치기('그래도 하기' — 성인의 통증 날만)는 프로그램 칸에 있어서, 할 드릴이 없으면 단추 없이
 * 카드를 누르면 그리로 간다. 다 마친 수준 · 오늘 마친 날은 예전 줄 그대로.
 */
export async function mechanicsCardData(userId: string): Promise<TrainingCard> {
  const { program, session, doneToday, painFold, throwNote } = await loadMechanicsProgram(userId);
  if (!program?.level) {
    return card('mechanics', '프로그램 수준을 선택해 주세요');
  }
  const level = mechanicsLevel(program.level);
  const done = new Set(program.finishedToday ? [] : doneToday);
  /* 3D 리포트 처방이 남았으면 수준 12세션을 마쳐도 세션이 있다(lib/mechanics/program.ts buildProgramSession) */
  const rx = program.focus && !program.focus.finished ? program.focus : null;
  const completed = program.week == null && !rx;
  const bars = { index: program.index, total: program.total, label: `${level.name} ${program.total}번 중 ${program.index}번 마침` };

  if (program.canFinalize)
    return card('mechanics', '필수 드릴 수행을 저장했어요. 세션 완료를 확인해 주세요.', {
      action: { kind: 'link', href: '/mechanics/play', label: '완료 확인' },
      bars,
      throwNote,
    });
  if (program.blockers.length)
    return card('mechanics', program.blockers[0], {
      tone: 'warn',
      action: { kind: 'link', href: '/training?view=mechanics', label: '장비 확인' },
      bars,
      throwNote,
    });
  const fold = painFold && !completed && !program.finishedToday ? painFold : null;
  const { open } = foldSession(session, fold);
  if (fold) {
    const openLeft = open.filter((s) => !done.has(s.guideId));
    /* 무브먼트만 하고 마친 날은 세션 수가 그대로라 finishedToday 가 아니다 — 그래서 여기서 '마쳤어요'를 따로 말한다 */
    const openDone = open.length > 0 && openLeft.length === 0;
    return card(
      'mechanics',
      openLeft.length > 0
        ? MECHANICS_FOLD_TEXT.homeOpen(fold.cause, open.length)
        : openDone
          ? MECHANICS_FOLD_TEXT.homeOpenDone
          : MECHANICS_FOLD_TEXT.homeAllFolded,
      {
        tone: openDone ? 'done' : 'warn',
        action:
          openLeft.length > 0
            ? { kind: 'link', href: '/mechanics/play', label: open.some((s) => done.has(s.guideId)) ? '이어서' : '시작' }
            : null,
        bars,
        throwNote,
      }
    );
  }
  const started = session.some((s) => done.has(s.guideId));
  return card(
    'mechanics',
    completed
      ? `${level.name} 프로그램을 마쳤어요`
      : program.finishedToday
        ? '오늘 세션을 마쳤어요'
        : rx
          ? rx.skill
            ? `${rx.stage} 연습 · ${focusPointLabel(rx.rx[0].element)} · 드릴 ${session.length}개`
            : `처방 ${rx.done + 1}/${rx.total} · ${focusPointLabel(rx.rx[0].element)} · 드릴 ${session.length}개`
          : `${level.name} ${program.index + 1}번 세션 · 드릴 ${session.length}개 · 15~20분`,
    {
      tone: program.finishedToday || completed ? 'done' : 'normal',
      action:
        session.length > 0
          ? { kind: 'link', href: '/mechanics/play', label: program.finishedToday ? '하나 더' : started ? '이어서' : '시작' }
          : null,
      bars,
      throwNote,
      row:
        completed || program.finishedToday || session.length === 0
          ? null
          : {
              total: session.length,
              done: session.filter((s) => done.has(s.guideId)).length,
            },
    }
  );
}

/**
 * 트레이닝 탭의 프로그램 가로 카드(2026-10-29 앱 확정 디자인) — 이 사람에게 보일 프로그램과 지금 시작할 수 있는지. 셈은 트레이닝 오늘 화면의
 * 고르기 시트(lib/report/training-today-data.ts programStart · 앱 training/today/program-start.tsx)와 같다:
 * - 성인 프로그램은 늘 보이고, 나이 · 경력으로 막혔으면 그 까닭을 단다(시트도 막힘 글을 보인다).
 * - 기본기 4주도 늘 보인다(2026-12-05 김민: 전체 5개인데 4개로 보였다). 막혔으면 그 까닭을 단다.
 * - 시작은 진행 중인 프로그램이 없을 때만(시트가 그때만 뜬다). 옛 8주(LEGACY)는 PROGRAMS 밖이라 새로 보이지 않는다.
 */
export type ProgramShelf = {
  items: { id: string; blocked: string | null }[];
  activeId: string | null;
  canStart: boolean;
};

export async function programShelfData(user: HomeUser, today: Date): Promise<ProgramShelf> {
  if (!PROGRAMS_ENABLED) return { items: [], activeId: null, canStart: false };
  const row = await activeProgram(user.id);
  const asksBasics = user.trainingLevel === '입문';
  const basicsDone = asksBasics && !row ? await hasFinishedBasics(user.id) : false;
  const known = { age: user.birthDate ? ageFromBirthDate(user.birthDate, today) : null, trainingLevel: user.trainingLevel, basicsDone };
  const adult = profileBlock({ audience: 'adult', ...known });
  const basics = profileBlock({ audience: 'basics', ...known });
  /* 파운데이션이 늘 맨 앞(PROGRAMS 차례 — 2026-12-06 김민) */
  const items = PROGRAMS.map((p) => ({ id: p.id, blocked: (audienceOf(p) === 'adult' ? adult : basics)?.reason ?? null }));
  return {
    items,
    activeId: row ? (parseProgram(row.programKey)?.def.id ?? null) : null,
    canStart: !row,
  };
}

/**
 * 앱 트레이닝 탭의 근력 프로그램 줄(2026-12-14 김민 — 프로그램을 오늘 카드에서 빼 암케어 · 메커니즘 줄에 한 줄로, 진행 중일 때만). 오늘 카드는 늘
 * 매일 운동('오늘 뭐 할까요?')이고, 그날 프로그램 세션은 이 줄에서 시작한다. 판정은 오늘 카드 · 트레이닝 화면과 같은 길(buildProgramDay — 직접 만든
 * 일정이 있으면 그날 프로그램이 비킨다).
 * - go     오늘 할 차례 — 줄 단추가 프로그램 세션을 시작한다
 * - active 오늘 프로그램 세션을 열었다(이어서 하기) · done 오늘 마쳤다
 * - later  오늘은 다른 운동(직접 만든 운동)을 시작해서 다음에(차례 그대로). 만들기만 해서는 비키지 않는다(2026-12-14 김민)
 * - rest   오늘은 하는 날이 아니다(이틀 연달아 · 체크인 전 · 쉬는 날)
 */
export type ProgramRowCard = {
  /** 프로그램 정의 id — 줄을 누르면 상세(/training/program/[id]) */
  id: string;
  name: string;
  /** 링 칸 — 모두 세션 · 마친 세션 */
  total: number;
  completed: number;
  state: 'go' | 'active' | 'done' | 'later' | 'rest';
  /** 이름 밑 한 줄 */
  note: string;
};

export async function programRowData(user: HomeUser): Promise<ProgramRowCard | null> {
  if (!PROGRAMS_ENABLED) return null;
  const [core, row] = await Promise.all([loadTodayCoreCached(user), activeProgram(user.id)]);
  if (!row) return null;
  const view = await buildProgramDay(core, row, user);
  if (!view) return null;
  const base = { id: view.plan.def.id, name: view.plan.def.name, total: view.plan.totalDays, completed: view.completed };
  const session = `${view.day}번 세션`;
  if (view.todayState === 'finished') return { ...base, state: 'done', note: '오늘 완료' };
  if (view.todayState === 'active') return { ...base, state: 'active', note: `${session} 하는 중` };
  /* 오늘 할 프로그램 운동이 있고 그날이 프로그램 차례다 — 오늘 카드 · 일정 만들기와 같은 판정(programTodayOf) */
  if (programTodayOf(view) != null && core.savedPlan?.programFallback !== true) {
    return { ...base, state: 'go', note: session };
  }
  if (view.decision.kind === 'otherMode') return { ...base, state: 'later', note: `${session}은 다음에` };
  const kind = view.decision.kind;
  const note =
    kind === 'done'
      ? '다 마쳤어요'
      : kind === 'needCheckin'
        ? '체크인하면 정해져요'
        : `오늘은 쉬어요 · 다음 ${session}`;
  return { ...base, state: 'rest', note };
}
