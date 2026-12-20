import { heavyPitch, projectCustomPitch } from '@/lib/report/custom-workout';
import { todayPrefsOf } from '@/lib/report/facts';
import { dailySource, selectionFacts } from '@/lib/report/daily-intent';
import { dailyExercise } from '@/lib/report/daily-roles';
import 'server-only';
import { requestCache as cache } from '@/lib/request-cache';
import { appNow } from '@/lib/clock';
import { prisma } from '@/lib/prisma';
import { pickWorkoutKind } from '@/lib/checkin';
import { toDateKey } from '@/lib/pitch-stats';
import { gatherFactsAndPlan } from '@/lib/report/gather';
import { selectCandidates } from '@/lib/report/prescription';
import { dailyEquipmentPool, equipmentForToday, filterByEquipment } from '@/lib/report/equipment';
import { filterByLevel } from '@/lib/report/personalize';
import { dailyEligibility, dailyPosture } from '@/lib/report/daily-selection';
import { armcareCovered } from '@/lib/report/arm-overlap';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { stateChangesOf } from '@/lib/report/plan-fingerprint';
import { readArmcareRoutine } from '@/lib/armcare/routine';
import { readRoutineItems } from '@/lib/armcare/my-routines';
import { loadRehabExerciseIds } from '@/lib/armcare/rehab-store';
import { visibleExercises } from '@/lib/library-cache';
import { closeAbandonedSessions } from '@/lib/workout/close-stale';
import { planPrescription } from '@/lib/report/volume';
import {
  estimateMinutes,
  painRecoveryReason,
  slotForTheme,
  workoutConflict,
  type ThemeKey,
} from '@/lib/report/theme';

/**
 * 홈과 트레이닝이 함께 쓰는 오늘 자료.
 *
 * 두 화면으로 나누면서 생긴 파일이다. 홈은 "오늘 무엇을 남겼나"를, 트레이닝은
 * "오늘 무엇을 할까"를 보여주는데, 둘 다 같은 것을 근거로 삼는다 — 최근 투구량,
 * 오늘 체크인, 오늘 만들어 둔 일정, 안전 필터를 통과한 운동.
 *
 * 각자 조회하게 두면 언젠가 어긋난다. 홈의 체크리스트가 "운동 3/8"이라고 하는데
 * 트레이닝에는 7개만 있는 식이다. 한쪽만 고치고 다른 쪽을 잊으면 그렇게 된다.
 * 그래서 한 함수에서 한 번에 만든다.
 */

/** 부딪혔을 때 대신 주는 것을 사람 말로. 화면 문구에 그대로 들어간다. */
export const FALLBACK_LABEL: Record<ThemeKey, string> = {
  recovery: '회복·가동성',
  assist: '코어·보강',
  lower: '하체 스트렝스',
  upper: '상체 스트렝스',
};

/** 이 함수가 실제로 들여다보는 회원 항목만 적는다. */
export type UserForToday = {
  id: string;
  nickname: string;
  birthDate: Date | null;
  heightCm: number | null;
  baselineFreq: string | null;
  baselineVolume: string | null;
  baselineIntensity: string | null;
  trainingLevel: string | null;
  ownedEquipment: string[];
};

/**
 * 한 요청 안에서 loadTodayCore 를 한 번만 — 홈의 요약 칸(feed.tsx)과 캘린더 밑 카드(page.tsx)가 같이 부른다. 예전에는 두 파일이
 * 저마다 cache 를 만들어 홈을 열 때마다 이 무거운 셈이 두 번 돌았다. 같은 user 객체(레이아웃이 읽어 둔 것, lib/dal.ts)면 처음 것을 돌려준다.
 */
export const loadTodayCoreCached = cache((user: UserForToday) =>
  loadTodayCore(user, appNow())
);

export async function loadTodayCore(user: UserForToday, today: Date) {
  const todayKey = toDateKey(today);
  const midnight = new Date(`${todayKey}T00:00:00.000Z`);

  /*
   * 종료를 안 누르고 떠난 지난 판을 닫는다(lib/workout/close-stale.ts).
   *
   * 그래야 그 판의 세트가 운동 기록으로 접혀, 운동 부하와 홈·트레이닝 화면에 어제 한 것이 들어간다. 홈·트레이닝·[운동 시작]이
   * 모두 여기를 지난다. 지난 날짜의 열린 판이 없으면 조회 한 번으로 끝난다.
   *
   * 아래 조회와 같이 돌리고, 닫기가 끝나야 이 함수가 끝난다(2026-10-15 탭 전환 속도 — 예전엔 닫기를 먼저 기다려 왕복이 하나
   * 더 쌓였다). 같이 돌려도 되는 까닭: 닫기가 쓰는 것은 지난 날짜의 운동 기록(UserExerciseLog) · 판(TrainingSession) · 프로그램
   * 차례인데, 아래 조회는 그것을 읽지 않는다(투구 · 체크인 · 메모 · 달력 · 일정 카드 · 재활 · 오늘 날짜의 운동 기록 · 암케어).
   * 지난 운동 기록을 읽는 부하 · 프로그램은 이 함수가 끝난 뒤에 읽는다.
   */
  const closing = closeAbandonedSessions(user.id, today);

  /*
   * 닫은 뒤의 조회는 서로 기다리지 않는다 — facts 를 쓰는 것은 아래 계산뿐이라, 투구 계획 · 기록 유무 · 오늘 자료를 한꺼번에
   * 읽는다(예전에는 셋을 차례로 기다려 홈 · 트레이닝을 열 때마다 왕복이 셋 쌓였다).
   */
  const [
    { facts: gatheredFacts, plan, state, hasLogs },
    anyLog,
    library,
    doneLogs,
    todaySetup,
    armcareToday,
    myRoutines,
    closedSessions,
  ] = await Promise.all([
    gatherFactsAndPlan(user, today),
    /*
     * 한 번이라도 투구를 남긴 적이 있나 — hasLogs 는 최근 45일 안만 봐서, 시즌을 쉬다 돌아온 사람에게도 홈의 '여기부터
     * 시작하세요'(처음 온 사람 안내)가 떴다. 기다리지 않으려고 같이 묻고, 최근 기록이 있으면 아래에서 이 답은 안 본다.
     */
    prisma.pitchLog.findFirst({
      where: { userId: user.id },
      select: { id: true },
    }),
    /*
     * 거르는 데 필요한 항목만 가져온다.
     *
     * 예전에는 415개를 통째로 불렀다. 설명 글과 영상 경로까지 딸려와 화면 한 번
     * 여는 데 짐이 컸는데, 정작 그리는 것은 오늘 일정에 담긴 열댓 개뿐이다.
     * 그릴 것은 트레이닝 화면에서 따로 부른다.
     *
     * 세트·횟수까지 가져오는 이유는 '운동 추가' 창 때문이다. 400개를 늘어놓고
     * 고르게 하면서 "몇 세트 몇 회짜리인지"를 안 보여주면 고를 수가 없다.
     * 숫자 다섯 개라 짐이 되지 않는다.
     */
    /*
      누가 보든 같은 목록이라 캐시에서 꺼낸다 (lib/library-cache.ts).

      예전에는 여기서 405개를 통째로 다시 읽었다. 홈과 트레이닝이 화면을
      열 때마다 거치는 자리라 가장 자주 불리는 조회였다.
    */
    visibleExercises(),
    prisma.userExerciseLog.findMany({
      where: { userId: user.id, date: midnight, completed: true },
      select: { exerciseId: true },
    }),
    /*
     * 오늘 쓸 수 있는 장비와 오늘 만들어 둔 일정.
     * 장비는 날마다 다르므로 프로필의 '가진 것'과 따로 둔다. 이 줄이 없는 날은
     * 아직 안 고른 날이라, 가진 것을 다 쓸 수 있다고 본다.
     */
    prisma.dailyTrainingSetup.findUnique({
      where: { userId_date: { userId: user.id, date: midnight } },
      select: {
        availableEquipment: true,
        plan: true,
        generatedAt: true,
        /* 트레이닝 탭 카드의 답(체크인 3판) — 카드가 요약 · 다시 묻기를 가른다 */
        preferredWorkout: true,
        preferredParts: true,
      },
    }),
    /* 오늘의 암케어 — 거기서 한 체크는 아래 strays 에서 뺀다 */
    prisma.dailyArmcare.findUnique({
      where: { userId_date: { userId: user.id, date: midnight } },
      select: { plan: true },
    }),
    /* 내 암케어 루틴 — 거기서 한 체크도 strays 에서 뺀다(아래) */
    prisma.userArmcareRoutine.findMany({
      where: { userId: user.id },
      select: { items: true },
    }),
    closing,
  ]);
  const everLogged = hasLogs || anyLog !== null;

  /*
   * 만들어 둔 일정을 읽기만 한다. 화면을 열 때 새로 만들지 않는다.
   *
   * 예전에는 그렇게 해서, 만든 적도 없는 일정이 늘 떠 있었고 새로고침만 해도
   * 내용이 바뀌었다. 만드는 것은 generateTodayPlan 이 한다.
   */
  const doneIds = new Set(doneLogs.map((d) => d.exerciseId));
  const rawPlan = readDailyPlan(todaySetup?.plan);
  // Pause increases on a later pain report. Never restore extra sets/reps
  // just because the athlete had previously requested a reduction.
  let stored = rawPlan;
  if (gatheredFacts.condition.painToday && rawPlan?.picks.some(p => p.coachTarget)) {
    const recommendation = { ...rawPlan, picks: rawPlan.picks.map(p => {
      const copy = { ...p };
      delete copy.coachTarget;
      return copy;
    }) };
    stored = { ...rawPlan, picks: rawPlan.picks.map(p => {
      const ex = library.find(e => e.id === p.exerciseId);
      if (!p.coachTarget || !ex) return p;
      const base = planPrescription(ex, recommendation);
      const target = { ...p.coachTarget };
      if ((target.sets ?? 0) > (base.sets ?? 0)) delete target.sets;
      if ((target.reps ?? 0) > (base.reps ?? 0)) delete target.reps;
      if (target.restSeconds != null && target.restSeconds < (base.restSeconds ?? 0)) delete target.restSeconds;
      // The session target view compares kg against today's actual recommendation.
      return { ...p, coachTarget: target };
    }) };
  }
  const savedPlan = stored?.customLoadVersion === 1 && !stored.program
    ? projectCustomPitch(stored, heavyPitch(gatheredFacts.patterns.hardOutings),
        new Map(library.map(ex => [ex.id, dailyExercise(ex)])), doneIds)
    : stored;
  /*
   * 부하 물음에 '그대로'를 골라 만든 일정 — 볼 때도 같은 뜻으로 읽는다(안전 다시 보기 · 운동 중 바꾸기 · 상태 바뀜). 안 그러면 만들 때 남긴
   * 무거운 운동을 화면이 부하 구간으로 다시 빼 버린다(2026-12-07 김민 — 부하로는 강도를 묻기만 한다).
   */
  const { preferredWorkout } = todayPrefsOf(gatheredFacts);
  const savedSource = savedPlan?.sourceKind ??
    (savedPlan?.auto ? dailySource(null, preferredWorkout) : null);
  const currentFacts = selectionFacts(gatheredFacts);
  // 생성 후 선호 답만 바꿔도 이전 직접 선택 일정의 필터가 바뀌지 않아야 한다.
  const facts = savedPlan?.program || (savedSource === 'custom' && savedPlan?.customLoadVersion !== 1)
    ? (savedPlan?.keepLoad ? { ...gatheredFacts, keepLoad: true } : gatheredFacts)
    : currentFacts;

  const todayEquipment = equipmentForToday(
    user.ownedEquipment,
    todaySetup?.availableEquipment
  );
  /*
   * 오늘 일부러 좁혀 놓았는가. 안내 문구가 달라진다 —
   * 덤벨을 가진 사람에게 "덤벨이 있으면"이라고 말하면 틀린 말이다.
   */
  const narrowedToday = todayEquipment.length < user.ownedEquipment.length;

  /*
   * 가진 장비로 할 수 없는 운동을 안전 필터보다 먼저 뺀다.
   *
   * 뒤에 두면 "안전 규칙을 통과한 20개 중 18개가 장비가 없어 빠졌다" 같은
   * 상태가 되어, 안전 필터가 얼마나 걸렀는지가 실제보다 커 보인다.
   */
  const usable = (savedPlan?.program ? filterByEquipment : dailyEquipmentPool)(
    library,
    todayEquipment,
    narrowedToday ? user.ownedEquipment : undefined
  );
  /*
   * 경력에 맞는 난이도만 남긴다. 장비와 같은 성격이라 같은 자리에 둔다 —
   * 위험해서가 아니라 아직 할 만한 것이 아니라서 빼는 것이다.
   */
  const leveled = filterByLevel(usable.pool, user.trainingLevel);
  const dailyPool = leveled.pool.map(dailyExercise).filter(dailyEligibility(facts, user.trainingLevel, todayEquipment));
  const picked = selectCandidates({ facts, plan, library: savedPlan?.program ? leveled.pool : dailyPool });

  /*
   * 일정을 만든 뒤 '판단 입력'이 바뀌었는가(P2 일정 지문, lib/report/plan-fingerprint.ts).
   *
   * 저장된 일정에 찍힌 지문(만들 때 본 컨디션 · 아픈 부위 · 등판 답 · 마지막 투구 · 부하 구간 · 재활)을 지금 facts 로 다시
   * 찍은 것과 견준다. 다른 것이 있으면 항목마다 한 줄(해요체)이 돌아간다 — 여기서는 값만 주고, 띄울지는 lib/report/state-notice.ts(2판 P6-6)가 정한다.
   *
   * 아래의 안전 재검사와는 독립이다. 그쪽은 저장된 '목록'을 지금 몸 상태로 다시 걸러 운동을 빼는 것이고, 이것은 아무것도
   * 빼지 않고 '다시 만들면 달라질 수 있다'를 알리는 것이다. 둘이 겹칠 때(아픈 부위만 바뀌어 운동이 빠진 날) 한 줄로 합치는
   * 규칙은 state-notice.ts stateNoticeOf 가 정한다(onlyPainPartChanges 로 가른다). 멈춘 날(picked.halted)은 멈춤 카드가 다 말하니 비운다.
   * 지문 없는 옛 일정 · 일정 없음 · 모양 깨진 지문은 '견줄 것 없음'으로 빈 목록이다. facts 만 쓰니 DB 조회는 늘지 않는다.
   */
  const stateChanges = picked.halted ? [] : stateChangesOf(savedPlan, facts);

  /*
   * 오늘 고른 운동 종류가 몸 상태와 부딪히는가.
   *
   * 부딪히면 기본은 가벼운 쪽으로 주되, 알고도 원하면 원한 대로 준다.
   * 화면은 이 값을 보고 경고와 '그래도 하겠다'를 그린다.
   *
   * 통증이 있어 이미 회복으로 정해진 날에는 아무것도 안 내놓는다. 그날은
   * 무엇을 눌러도 회복이라, 되돌릴 수 있는 것처럼 보이면 거짓말이 된다
   * (theme.ts 의 painRecoveryReason — 아픈 곳을 피해서 짜는 날은 여기 안 걸린다).
   */
  const conflict = painRecoveryReason(currentFacts, plan)
    ? null
    : workoutConflict({ facts: currentFacts, preferredWorkout });
  const workoutClash =
    conflict && preferredWorkout
      ? {
          kind: preferredWorkout,
          reason: conflict.reason,
          fallbackLabel: FALLBACK_LABEL[conflict.fallback],
        }
      : null;

  /*
   * 안전만은 볼 때마다 다시 본다.
   *
   * 아침에 일정을 만든 뒤 낮에 통증을 입력할 수 있다. 그때 저장해 둔 목록을
   * 그대로 보여주면, 던지지 말라고 해놓고 데드리프트를 시키는 꼴이 된다.
   * 지금 기준으로 통과하지 못하는 운동은 뺀다.
   *
   * 두 가지는 남긴다.
   *   이미 마친 것   — 감추면 잘못 누른 체크를 풀 수가 없다.
   *   직접 더한 것   — 우리가 고른 것이 아니라 본인이 넣은 것이다. 말없이
   *                   빼면 방금 넣은 운동이 사라지는 셈이라, 대신 표시만 한다.
   */
  const routine = readArmcareRoutine(armcareToday?.plan);
  const armUse = {
    planned: routine && !routine.off ? routine.items.map(item => item.exerciseId) : [],
    completed: [...doneIds],
  };
  /*
   * 몸 상태로만 가른 '안전' — 장비 · 경력으로 거르기 전의 전체 목록에서 본다. 위의 picked 는 오늘 장비 · 경력으로 거른
   * 목록이라, 그것으로 가르면 장비를 바꾸거나 경력을 올린 것만으로 이미 만든 일정의 운동이 '몸 상태가 바뀌어 무리인 운동'
   * 으로 빠지고, '운동 추가' 창에서는 가진 장비 운동이 '오늘 몸 상태에는 권하지 않는 운동'으로 보였다(틀린 말). 설정 창은
   * 오늘 일정은 그대로라고 약속한다.
   */
  const posture = dailyPosture(facts);
  const safeIds = new Set(
    selectCandidates({ facts, plan, library: savedPlan?.program ? library : library.map(dailyExercise) }).candidates
      .filter(ex=>savedPlan?.program || posture(ex)).map(ex=>ex.id)
  );
  // 일정 생성 후 암케어를 추가한 경우도 확인한다. 완료한 종목과 수동 선택은 보존한다. 그날 기록(training-history.ts)과 같은 판정.
  const alreadyCovered = armcareCovered({
    routineIds: armUse.planned,
    doneIds,
    planIds: (savedPlan?.picks ?? []).map((p) => p.exerciseId),
    program: !!savedPlan?.program,
  });
  const droppedForArmcare = (savedPlan?.picks ?? []).filter(
    (p) => safeIds.has(p.exerciseId) && alreadyCovered(p.exerciseId) && !doneIds.has(p.exerciseId) && !p.manual
  ).length;
  const planned = (savedPlan?.picks ?? [])
    .filter((p) => (safeIds.has(p.exerciseId) && !alreadyCovered(p.exerciseId)) || doneIds.has(p.exerciseId) || p.manual)
    .map((p) => ({
      ...p,
      /** 지금 몸 상태 기준으로는 권하지 않는 운동인가 */
      unsafe: !safeIds.has(p.exerciseId),
    }));

  /*
   * 오늘 마쳤는데 지금 일정에는 없는 운동.
   *
   * 일정을 '다시 만들기'하면 새로 고른 목록이 저장된다. 그때 아까 체크한 운동이
   * 새 목록에서 빠지면 화면에서 통째로 사라졌다 — 체크를 풀 수도, 그 운동을 볼
   * 수도 없는데 기록은 남아 운동 부하에 그대로 들어갔다. 실제로 '1/8 완료'가
   * '0/8 완료'로 돌아가는 것을 봤다.
   *
   * 위 filter 는 저장된 목록 '안에서만' 걸러서 이 경우를 못 잡는다. 빠진 것을
   * 여기서 도로 넣는다. 슬롯은 그 운동이 어느 자리에 어울리는지로 다시 정한다.
   *
   * 오늘의 암케어 루틴에 든 운동은 도로 넣지 않는다. 암케어는 트레이닝의 암케어
   * 화면에서 따로 하고, 거기서 한 체크도 같은 운동 기록에 남는다. 그것까지 넣으면
   * 암케어 화면에서 한 밴드 운동이 오늘 운동 목록에 '직접 넣음'으로 끼고, [운동
   * 시작]을 누르면 운동 세션에까지 얼어붙는다.
   *
   * 루틴에 없는 암케어는 도로 넣는다 — 운동 목록에 직접 더해 체크한 것이다. 처음에
   * 암케어를 통째로 뺐더니, 일정을 '다시 만들기'하면 그 체크가 목록에서 사라져
   * 풀 수도 없었다(이 규칙이 처음 막으려던 바로 그 일이다). 자리는 암케어 칸이다.
   */
  /*
   * 내 암케어 루틴(직접 고른 루틴)에서 한 체크도 같다 — 맞춤 루틴만 빼서, 내 루틴으로 한 밴드 운동이 트레이닝 목록에
   * '직접 넣음'으로 끼고 [운동 시작]에서 세션에까지 얼어붙었다.
   */
  const armcareIds = new Set([
    ...(routine?.items.map((it) => it.exerciseId) ?? []),
    ...myRoutines.flatMap((r) => readRoutineItems(r.items).map((it) => it.exerciseId)),
  ]);
  /*
   * 오늘 재활(재활 2편)에서 한 체크도 같다 — 재활 중에는 맞춤 암케어 루틴 대신 재활 카드라 위 목록에 없어서, 재활 운동이
   * 트레이닝 목록에 '직접 넣음'으로 끼었다. 재활 운동은 카테고리가 여럿(모빌리티 · 파워 · 상체 스트렝스)이라 카테고리와
   * 상관없이 오늘 재활 세션에 들 수 있는 것을 뺀다. 재활 중이 아니면 빈 집합.
   */
  const rehabIds = await loadRehabExerciseIds(user.id, library, user.ownedEquipment);
  const inPlan = new Set(planned.map((p) => p.exerciseId));
  const strays = [...doneIds]
    .filter((id) => !inPlan.has(id))
    .flatMap((exerciseId) => {
      const ex = library.find((e) => e.id === exerciseId);
      if (
        !ex ||
        (ex.category === '암케어' && armcareIds.has(exerciseId)) ||
        rehabIds.has(exerciseId)
      )
        return [];
      return [
        {
          exerciseId,
          slot: savedPlan
            ? slotForTheme(ex, savedPlan.theme.key)
            : ex.category === '암케어'
              ? ('armcare' as const)
              : ('main' as const),
          manual: true,
          unsafe: !safeIds.has(exerciseId),
        },
      ];
    });

  const shownPicks = [...planned, ...strays];

  const byId = new Map(library.map((ex) => [ex.id, ex]));
  const minutesOf = (picks: typeof shownPicks) =>
    Math.round(
      picks.reduce((sum, p) => {
        const ex = byId.get(p.exerciseId);
        if (!ex) return sum;
        /* 트레이닝 화면 목록 · 운동 시작과 같은 세트 · 횟수로 센다(처방 한 길 — lib/report/volume.ts planPrescription) */
        return sum + estimateMinutes(planPrescription(ex, savedPlan));
      }, 0)
    );
  const shownMinutes = minutesOf(shownPicks);
  /* 아직 안 한 운동의 분 — 홈 요약 칸 '남은 운동' */
  const leftMinutes = minutesOf(shownPicks.filter((p) => !doneIds.has(p.exerciseId)));

  return {
    todayKey,
    midnight,
    /** 이번에 닫은 지난 판 수 — 0 이 아니면 그 판이 넘긴 프로그램 차례를 다시 읽어야 한다(트레이닝 홈 WorkoutCard) */
    closedSessions,
    facts: gatheredFacts,
    selectionFacts: facts,
    plan,
    /**
     * 오늘 상태 한 장(2판 P3, lib/engine/day-state.ts) — facts · plan 을 한 번 읽어 모은 신호. 2026-10-12 에는 넘기기만 하고 이
     * 파일의 어떤 판단(안전 거름 · 부딪힘 · 지문)도 이 값을 읽지 않는다(폼에 보일 힘듦 급증 effortSpike 만 여기서 꺼낸다, P5-e).
     * 프로그램(lib/program/load.ts 의 buildProgramDay)이 등판 답(outing.answerToday · answerYesterday)과 세게 던진 날
     * (load.hardOutingRecent)을 이 값에서 읽는다(2판 P3 읽기 통일).
     */
    state,
    hasLogs,
    everLogged,
    library,
    todaySetup,
    savedPlan,
    picked,
    doneIds,
    armUse,
    /** 오늘 실제로 보여줄 운동 (안전 재확인을 통과했거나 이미 마친 것) */
    shownPicks,
    /**
     * 일정을 만든 뒤 몸 상태가 바뀌어 빠진 개수 — 일정 안에서만 센다. 보이는 목록(shownPicks)으로 세면 오늘 체크한 다른
     * 운동(strays)만큼 줄어, 실제로 뺀 것이 있어도 알림이 사라졌다.
     */
    /* 만든 뒤 안전 재검사가 뺀 수 — 암케어와 겹쳐 가린 것(alreadyCovered)은 따로 센다(같이 세면 '몸 상태가 바뀌어'라고 잘못 알렸다) */
    droppedForSafety: (savedPlan?.picks.length ?? 0) - planned.length - droppedForArmcare,
    /** 오늘 암케어 루틴과 같은 팔 동작이라 운동 목록에서 가린 수 */
    droppedForArmcare,
    /** 오늘 몸 상태에서 권할 수 있는 운동(장비 · 경력과 상관없이) — '운동 추가' 창의 경고 */
    safeIds: [...safeIds],
    /** 목록에 남아 있지만 지금은 권하지 않는 운동 수 (직접 더한 것) */
    unsafeShown: shownPicks.filter((p) => p.unsafe).length,
    /*
     * 지금 목록의 실제 소요 시간(분).
     *
     * 만들 때 찍어 둔 값을 쓰면, 운동을 빼도 숫자가 안 바뀐다.
     * 홈과 트레이닝이 같은 숫자를 말해야 하므로 여기서 한 번만 센다.
     */
    shownMinutes,
    leftMinutes,
    /** 오늘 체크인을 남겼는가. 안 남기면 안전 규칙 두 가지가 빠진다. */
    hasCheckinToday: facts.condition.today != null,
    /** 오늘 고른 운동 종류 — 파워 / 웨이트 / 회복. 안 골랐으면 null */
    preferredWorkout,
    /**
     * 트레이닝 탭의 '오늘 하고 싶은 운동' 카드(체크인 3판, app/(app)/training/training-prefs-card.tsx) — 답했으면 그 답
     * (workout 은 앱에 맡겼으면 null), 아직 안 물었으면 null. 판단은 이 값을 안 읽는다 — facts(위 preferredWorkout)가 같은 답을 든다.
     */
    trainingPrefs:
      todaySetup?.preferredWorkout != null
        ? {
            workout: pickWorkoutKind(todaySetup.preferredWorkout),
            parts: todaySetup.preferredParts,
          }
        : null,
    /** 고른 종류가 몸 상태와 부딪히는가. 안 부딪히면 null */
    workoutClash,
    // 일반 일정에서는 운동 기록만으로 사전 경고를 띄우거나 세트를 줄이지 않는다.
    effortSpike: !!savedPlan?.program && !picked.halted && state.load.effortSpike,
    /**
     * 일정을 만든 뒤 바뀐 상태 항목 — 사용자에게 보일 한 줄씩(P2 지문, 위 주석). 비어 있으면 바뀐 것이 없거나 견줄 것이 없다.
     * 화면(트레이닝 띠 · 홈 카드)은 stateChanges 를 stateNoticeOf 로 거쳐 띄운다(2판 P6-6).
     */
    stateChanged: stateChanges.map((c) => c.text),
    /** 위와 같은 것의 구조 — key(항목)와 text. stateNoticeOf 가 onlyPainPartChanges 로 안전 재검사 알림과 겹침을 가른다 */
    stateChanges,
    /*
     * 장비와 경력 때문에 몇 개가 빠졌는지는 여기서 돌려주지 않는다.
     * 화면에 쓰는 값은 일정을 만들 때 찍어 둔 것(savedPlan.equipment)이라야
     * 맞다. 지금 다시 세면, 아침에 만든 일정 옆에 저녁에 바뀐 숫자가 붙는다.
     */
  };
}
