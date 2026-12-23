'use server';

import { archiveFocus, focusRunId } from '@/lib/mechanics/program';
import { appNow } from '@/lib/clock';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import {
  newProgression,
  skillStage,
  skillFeedback,
  saveNextDay,
  advanceSkill,
  skillPainToday,
  skillFinished,
  type SkillEvidence,
} from '@/lib/mechanics/progression';
import { DRILL_EQUIPMENT } from '@/lib/exercise-meta';
import { REPORT_CRITERIA } from '@/lib/pitch-3d/v2/report-policy';
import { groupDrills } from '@/lib/mechanics/drills';
import { effortFields } from '@/lib/pitch-effort';
import { withMechanicsTransaction, mechanicsPlanKey } from '@/lib/mechanics/store';
import { requireUser } from '@/lib/dal';
import { prisma as db } from '@/lib/prisma';
import { loadLabJob } from '@/lib/pitch-lab';
import { visibleGuides, trainingGuides } from '@/lib/library-cache';
import { toDateKey } from '@/lib/pitch-stats';
import { dbDate } from '@/lib/nutrition/days';
import { isLevelKey } from '@/lib/mechanics/levels';
import { loadCurrentMechanicsFold, loadMechanicsEquipment, loadMechanicsProgram } from '@/lib/mechanics/load';
import { loadFocusOffer } from '@/lib/mechanics/focus-load';
import { ageFromBirthDate } from '@/lib/profile';
import {
  advanceCue,
  advancePhase,
  ageGate,
  completeSession,
  emptyThrowingState,
  finishVeloRun,
  openSession,
  setAnchor,
  startPlan,
  throwingView,
  type ThrowingFold,
  type ThrowingPlanView,
  type ThrowingState,
} from '@/lib/mechanics/throwing';
import * as libraryCache from '@/lib/library-cache';
import { throwingProgram } from '@/lib/mechanics/throwing-catalog';
import { VELO_PROGRAM_ID, VELO_ROLES, VELO_SCHEDULE, isVeloRole, veloStartChoices, veloStartError } from '@/lib/mechanics/throwing-calendar';
import { VELO_DRILLS, isVeloDrill, veloDayPlan, veloItemsOf, type VeloDayPlan } from '@/lib/mechanics/throwing-velo-plan';
import {
  VELO_CONFIRMS,
  VELO_CONFIRM_TEXT,
  VELO_SKIP_REASONS,
  VELO_STOP_LABEL,
  handOf,
  isStopReason,
  veloCanFinishRun,
  veloPreview,
  veloSessionType,
  veloStep,
  veloView,
  type VeloCtx,
  type VeloLogEffect,
  type VeloOp,
  type VeloSetInput,
  type VeloSkipReason,
  type VeloView,
} from '@/lib/mechanics/throwing-velo';
import { VELO_SEASONS, isVeloSeason, isWeekdays, lockedStrengthRows } from '@/lib/mechanics/velocity-strength';
import { veloMediaView, type VeloLibraryRow, type VeloMediaView } from '@/lib/mechanics/velocity-media';
import {
  countFeel,
  canUseVariant,
  focusWeek,
  focusActive,
  assessMechanicsSession,
  rxWeek,
  finishState,
  freshState,
  isElementName,
  isFeel,
  isFilmVerdict,
  isThrowingDrill,
  isArmLoaded,
  keepAcrossLevel,
  levelAdvice,
  programStateJson,
  readProgramState,
  withFilm,
  withThrowLog,
  practiceInput,
  buildFinishSummary,
  slotDone,
  FINISHED_KEEP,
  type DrillRecordSnapshot,
  type DrillThrowNote,
  type FilmNote,
  type MechanicsFinishSummary,
} from '@/lib/mechanics/program';

/**
 * 투구 메카닉 프로그램 — 수준 고르기(바꾸기) · 처음부터 · 드릴 느낌 · 세션 마치기.
 * 규칙은 lib/mechanics/program.ts · levels.ts, 표는 MechanicsProgram(한 사람에 하나). 고른 수준 · 몇 번째 세션 · 느낌은
 * progress(Json) 한 칸에 둔다(DB 구조는 그대로). '했다'는 UserDrillLog 에 남긴다.
 */

type Result = { ok: true } | { error: string };

const PROGRAM_PATH = '/training';

const asJson = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * 수준을 고른다(처음 시작 · 바꾸기 · 한 번 더) — 그 수준의 1주차 1번째 세션부터, 느낌도 처음부터.
 * 지금까지 마친 세션 수(sessionsDone)와 찍어서 견준 결과(films)는 지킨다 — 세션 번호에 붙는 것이라 수준과 상관없다.
 */
export async function startMechanicsProgram(level: string): Promise<Result> {
  const user = await requireUser();
  return withMechanicsTransaction(user.id, async (prisma) => {
    if (!isLevelKey(level)) return { error: '알 수 없는 수준이에요.' };
    const prev = await prisma.mechanicsProgram.findUnique({
      where: { userId: user.id },
      select: { progress: true },
    });
    const prevState = prev ? readProgramState(prev.progress) : null;
    /*
     * 수준과 상관없는 칸은 지킨다(keepAcrossLevel) — 견준 결과 · 수행 · 마친 세션 요약 · 오늘 던진 공 알림 · 3D 처방(처방은 수준 세션의
     * 드릴 칸만 바꾸는 것이라 수준을 바꿔도 이어 간다) · 스로잉 프로그램 진행(THROWING-CATALOG-R2).
     */
    const progress = asJson(programStateJson({ ...freshState(level), ...keepAcrossLevel(prevState) }));
    const focus = prevState?.focus?.reportId ?? null;
    await prisma.mechanicsProgram.upsert({
      where: { userId: user.id },
      create: { userId: user.id, focus, progress },
      update: { focus, progress },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}

/**
 * 3D 리포트 처방 시작(docs/designs/pitch-3d-report.md 6-4절) — 리포트의 처방 한 장들을 그대로 베껴 progress.focus 에, 리포트 번호는
 * MechanicsProgram.focus 칼럼에(DB 구조 그대로). 처방은 지금 수준 세션의 드릴 칸을 바꾸는 것이라 수준이 있어야 한다 — 아직 안 골랐으면
 * 확인 시트가 함께 고른 수준(level)으로 시작한다. 진행 중인 다른 처방은 새 처방으로 바뀐다(시트가 먼저 묻는다).
 */
export async function startMechanicsFocus(input: {
  reportId: string;
  level?: string | null;
  expectedRunId: string | null;
  expectedJobId: string;
}): Promise<Result> {
  const user = await requireUser();
  const offer = await loadFocusOffer(user, input?.reportId);
  if ('error' in offer) return offer;
  if (offer.jobId !== input.expectedJobId) return { error: '선택한 분석이 바뀌었어요. 리포트를 다시 확인해 주세요.' };
  return withMechanicsTransaction(user.id, async (prisma) => {
    const prev = await prisma.mechanicsProgram.findUnique({
      where: { userId: user.id },
      select: { progress: true },
    });
    const prevState = prev ? readProgramState(prev.progress) : null;
    if ((prevState?.focus ? focusRunId(prevState.focus) : null) !== input.expectedRunId)
      return { error: '진행 중인 처방이 바뀌었어요. 다시 확인해 주세요.' };
    const latest = await loadLabJob(user.id, offer.reportId);
    if (latest?.status !== 'done' || latest.jobId !== offer.jobId || latest.shownJobId !== offer.jobId)
      return { error: '분석 결과가 바뀌었어요. 리포트를 다시 확인해 주세요.' };
    const level = prevState?.level ?? (isLevelKey(input.level) ? input.level : null);
    if (!level) return { error: '수준을 먼저 골라 주세요.' };
    /* focus · focusHistory 는 아래에서 덮어쓴다 */
    const base = prevState?.level ? prevState : { ...freshState(level), ...keepAcrossLevel(prevState) };
    const runId = randomUUID();
    const progress = asJson(
      programStateJson({
        ...base,
        focusHistory: prevState ? archiveFocus(prevState, 'replaced', toDateKey(appNow())) : [],
        attempt: null,
        focus: {
          progression: newProgression(runId, offer.rx),
          review: { v: 1, id: runId, baseline: offer.snapshot, origin: 'start', baselinePractice: 0, followups: [], decisions: [] },
          criteria: offer.criteria,
          reportId: offer.reportId,
          jobId: offer.jobId,
          rx: offer.rx,
          startedOn: toDateKey(appNow()),
          done: 0,
        },
      })
    );
    await prisma.mechanicsProgram.upsert({
      where: { userId: user.id },
      create: { userId: user.id, focus: offer.reportId, progress },
      update: { focus: offer.reportId, progress },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}

/**
 * 처방 확인 시트(앱 native/src/app/training-mechanics.tsx ?focus=)가 읽는다 — 웹은 mechanics-section.tsx 가 서버에서 같은 loadFocusOffer 를 부른다.
 * 시트에 그릴 요소 · 집중/보조만 내준다(드릴은 시작할 때 서버가 다시 셈해 베낀다).
 */
export async function loadMechanicsFocusOffer(
  reportId: string
): Promise<{ reportId: string; jobId: string; rx: { element: string; level: 'improve' | 'edge' }[] } | { error: string }> {
  const user = await requireUser();
  const offer = await loadFocusOffer(user, reportId);
  if ('error' in offer) return offer;
  return { reportId: offer.reportId, jobId: offer.jobId, rx: offer.rx.map((r) => ({ element: r.element, level: r.level })) };
}

/** 처방 끝내기 — 처방 카드를 걷고 지금 수준 세션으로 돌아간다(마친 처방 · 그만두기). 수준 진행은 그대로 */
export async function endMechanicsFocus(input: { runId: string }): Promise<Result> {
  const user = await requireUser();
  return withMechanicsTransaction(user.id, async (prisma) => {
    const program = await prisma.mechanicsProgram.findUnique({
      where: { userId: user.id },
      select: { progress: true },
    });
    if (!program) return { ok: true };
    const state = readProgramState(program.progress);
    if (!state.focus) return { ok: true };
    if (input?.runId !== focusRunId(state.focus)) return { error: '처방이 바뀌었어요. 현재 처방을 다시 확인해 주세요.' };
    await prisma.mechanicsProgram.update({
      where: { userId: user.id },
      data: {
        focus: null,
        progress: asJson(
          programStateJson({ ...state, focusHistory: archiveFocus(state, 'closed', toDateKey(appNow())), focus: null, attempt: null })
        ),
      },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}

/**
 * 찍어서 처음과 견준 결과를 남긴다 — 지금까지 마친 세션 번호(sessionsDone)에 붙여서. 같은 번호면 바꾼다.
 * 세션 끝 화면과 프로그램 칸의 단추(app/(app)/training/film-verdict.tsx)가 부른다.
 */
export async function recordMechanicsFilm(
  verdict: string,
  feedback?: { comparable?: boolean; transferred?: boolean; response?: string }
): Promise<{ ok: true; note: FilmNote } | { error: string }> {
  const user = await requireUser();
  return withMechanicsTransaction(user.id, async (prisma) => {
    if (!isFilmVerdict(verdict)) return { error: '알 수 없는 값이에요.' };
    const program = await prisma.mechanicsProgram.findUnique({
      where: { userId: user.id },
    });
    if (!program) return { error: '프로그램을 먼저 시작해 주세요.' };
    if (program.sessionsDone <= 0) return { error: '세션을 먼저 마쳐 주세요.' };
    const state = readProgramState(program.progress);
    const note: FilmNote = {
      session: program.sessionsDone,
      on: toDateKey(appNow()),
      verdict,
      level: state.level,
      comparable: feedback?.comparable === true,
      transferred: feedback?.transferred === true,
      response: feedback?.response === 'clear' || feedback?.response === 'pain' ? feedback.response : 'unknown',
    };
    await prisma.mechanicsProgram.update({
      where: { userId: user.id },
      data: {
        progress: asJson(programStateJson({ ...state, films: withFilm(state.films, note) })),
      },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true, note };
  });
}

/** 처음부터 — 프로그램을 지운다(수준 고르기로 돌아간다). 지난 '했다' 기록(UserDrillLog)은 남는다 */
export async function resetMechanicsProgram(): Promise<Result> {
  const user = await requireUser();
  return withMechanicsTransaction(user.id, async (prisma) => {
    const row = await prisma.mechanicsProgram.findUnique({ where: { userId: user.id } });
    if (row) {
      const state = readProgramState(row.progress);
      await prisma.mechanicsProgram.update({
        where: { userId: user.id },
        data: {
          focus: null,
          progress: asJson(
            programStateJson({
              ...state,
              ...freshState(null),
              films: state.films,
              practice: state.practice,
              throwLog: state.throwLog,
              focusHistory: archiveFocus(state, 'reset', toDateKey(appNow())),
            })
          ),
        },
      });
    }
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}

/**
 * 드릴 하나를 마치고 느낌을 남긴다 — 그 요소의 느낌을 세고(하루 한 번), 오늘 그 드릴을 '했다'로 적는다. 수준은 저절로
 * 바꾸지 않는다(권하기는 세션을 마칠 때).
 *
 * 화면을 다시 그리지 않는다(revalidatePath 없음) — 따라 하기 도중에 서버가 세션을 새로 짜면 하던 차례가 엉킨다. 세션을
 * 마칠 때(finishMechanicsSession) 한 번에 새로 그린다.
 */
export async function recordMechanicsDrill(input: {
  guideId: string;
  element: string;
  feel: string;
  practice?: unknown;
  attemptId?: string;
  requestId?: string;
  skill?: unknown;
}): Promise<{ ok: true; stopReason?: string } | { error: string }> {
  const user = await requireUser();
  const current = await loadMechanicsProgram(user.id);
  const { guideId, element, feel } = input;
  if (!isElementName(element) || !isFeel(feel)) return { error: '알 수 없는 값이에요.' };
  const guide = (await visibleGuides()).find((g) => g.id === guideId);
  if (!guide) return { error: '드릴을 찾을 수 없어요.' };
  const actual = practiceInput(input.practice, guide.category);
  if (!actual)
    return {
      error: '앱을 다시 켜서 업데이트한 뒤, 실제 횟수·체감 강도·통증 여부를 적어 주세요.',
    };
  if ((actual.reps ?? actual.throws) === 0) return { error: '수행한 횟수가 1회 이상일 때 드릴을 완료할 수 있어요.' };
  if (typeof input.requestId !== 'string' || !input.requestId || input.requestId.length > 100)
    return { error: '앱을 업데이트한 뒤 세션을 다시 열어 주세요.' };
  const requestId = input.requestId;
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([guideId, element, feel, actual, input.skill ?? null]))
    .digest('hex');
  return withMechanicsTransaction(user.id, async (prisma) => {
    const program = await prisma.mechanicsProgram.findUnique({
      where: { userId: user.id },
    });
    if (!program) return { error: '프로그램을 먼저 시작해 주세요.' };

    const today = toDateKey(appNow());
    const date = dbDate(today);
    const read = readProgramState(program.progress);
    const attempt = read.attempt;
    const receipt = attempt && attempt.id === input.attemptId ? attempt.receipts?.find((r) => r.id === requestId) : null;
    if (receipt) {
      if (receipt.fingerprint !== fingerprint) return { error: '수행 입력이 바뀌었어요. 다시 입력해 주세요.' };
      const stopped = (await loadCurrentMechanicsFold(user.id, prisma)) ?? current.painFold;
      return stopped && isArmLoaded(guide.category) ? { ok: true, stopReason: stopped.reason } : { ok: true };
    }
    if (
      !input.attemptId ||
      !attempt ||
      attempt.requirementsVersion !== 1 ||
      attempt.id !== input.attemptId ||
      attempt.on !== today ||
      attempt.completed ||
      attempt.planKey !== mechanicsPlanKey(program.id, program.sessionsDone, read)
    )
      return {
        error: '세션을 다시 열어 주세요. 이전 화면에서는 새 기록을 저장할 수 없어요.',
      };
    const assigned = attempt.items.find((item) => item.alternatives.some((a) => a.variants.some((v) => v.id === guideId)));
    const feedback = skillFeedback(input.skill);
    if (assigned?.skill && !feedback) return { error: '동작 목표와 실제 투구 전이를 자가 확인해 주세요.' };
    const equipment = await loadMechanicsEquipment(user.id, prisma, read);
    if (!canUseVariant(guide, equipment)) return { error: '이 드릴의 사용 장비가 바뀌었어요. 장비를 확인한 뒤 다시 열어 주세요.' };
    if (!assigned) return { error: '이 세션에 배정된 드릴을 선택해 주세요.' };
    const restriction = (await loadCurrentMechanicsFold(user.id, prisma)) ?? current.painFold;
    if (isArmLoaded(guide.category)) {
      if (restriction) return { error: restriction.reason };
      if (
        read.practice?.some((p) => p.on === today && p.response === 'pain') ||
        (read.attempt?.on === today && !!read.attempt.painGuideIds?.length) ||
        skillPainToday(read.focus?.progression, today)
      )
        return {
          error: '오늘 드릴 중 통증을 기록했어요. 팔에 부하를 주는 드릴은 쉬어요.',
        };
    }
    /*
     * 그날 처음 스로잉 드릴을 했으면 그때 투구 기록의 합을 기억한다 — 그 뒤 합이 늘면 드릴로 던진 공을 남긴 것으로 본다(drillThrowNote).
     * 아침에 불펜을 미리 적어 둔 날도 알림이 뜨게, 시각이 아니라 합으로 견준다(PitchLog 에 고친 시각이 없다).
     */
    const state =
      isThrowingDrill(guide.category) && read.throwLog?.on !== today
        ? withThrowLog(
            read,
            today,
            (
              await prisma.pitchLog.aggregate({
                where: { userId: user.id, date },
                _sum: { pitchCount: true },
              })
            )._sum.pitchCount ?? 0
          )
        : read;
    const practice = actual
      ? [
          ...(state.practice ?? []).filter((p) => !(p.on === today && p.guideId === guideId)).slice(-89),
          { ...actual, recorded: true, guideId, on: today },
        ]
      : state.practice;
    const savedSkill = assigned?.skill && feedback ? { ...feedback, quality: feel === 'hard' ? ('no' as const) : feedback.quality } : null;
    const alternative = assigned.alternatives.find((a) => a.variants.some((v) => v.id === guideId));
    const doneVariant = alternative?.variants.find((v) => v.id === guideId);
    /* 완료 화면이 다시 읽을 '저장한 그대로' — 오늘 합계는 그 뒤에 다시 고칠 수 있어 practice 와 따로 이 세션의 칸에 남긴다 */
    const record: DrillRecordSnapshot = {
      guideId,
      slot: assigned.guideId,
      title: alternative?.title ?? assigned.title,
      tool: doneVariant?.tool ?? assigned.tool,
      category: guide.category,
      kind: actual.kind === 'repetitions' ? 'repetitions' : 'throws',
      count: actual.reps ?? actual.throws,
      effortPct: actual.effortPct,
      response: actual.response,
      feel,
      alreadyLogged: actual.alreadyLogged,
      ...(savedSkill ? { skill: savedSkill } : {}),
      on: today,
      savedAt: appNow().toISOString(),
    };
    const next = {
      ...state,
      practice,
      attempt: {
        ...attempt,
        ...(savedSkill ? { skillFeedback: { ...attempt.skillFeedback, [guideId]: savedSkill } } : {}),
        painGuideIds: [...new Set([...(attempt.painGuideIds ?? []), ...(actual?.response === 'pain' ? [guideId] : [])])],
        doneIds: [...new Set([...attempt.doneIds, guideId])],
        receipts: [...(attempt.receipts ?? []), { id: requestId, fingerprint, slot: assigned.guideId }],
        records: { ...attempt.records, [assigned.guideId]: record },
      },
      feels: countFeel(state.feels, element, feel, today),
    };
    // 날짜·드릴의 합계 하나. 재시도해도 새 투구 기록이 생기지 않는다.
    const hash = createHash('sha256').update(`mechanics:${user.id}:${today}:${guideId}`).digest('hex').slice(0, 32);
    const variant = (8 + (Number.parseInt(hash[16], 16) % 4)).toString(16);
    const pitchId = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-${variant}${hash.slice(17, 20)}-${hash.slice(20)}`;
    const pitching: Prisma.PrismaPromise<unknown>[] =
      isThrowingDrill(guide.category) && actual && !actual.alreadyLogged && actual.throws > 0
        ? [
            prisma.pitchLog.upsert({
              where: { id: pitchId },
              create: {
                id: pitchId,
                userId: user.id,
                date,
                sessionType: '캐치볼',
                pitchCount: actual.throws,
                ...effortFields(actual.effortPct),
                memo: `메카닉 드릴 · ${guide.title} · 오늘 합계`,
                videoPaths: [],
              },
              update: { pitchCount: actual.throws, ...effortFields(actual.effortPct) },
            }),
          ]
        : isThrowingDrill(guide.category) && actual
          ? [prisma.pitchLog.deleteMany({ where: { id: pitchId, userId: user.id } })]
          : [];
    await Promise.all([
      ...pitching,
      prisma.mechanicsProgram.update({
        where: { userId: user.id },
        data: { progress: asJson(programStateJson(next)) },
      }),
      prisma.userDrillLog.upsert({
        where: { userId_guideId_date: { userId: user.id, guideId, date } },
        create: { userId: user.id, guideId, date, done: true },
        update: { done: true },
      }),
    ]);
    const stopped = await loadCurrentMechanicsFold(user.id, prisma);
    return stopped && isArmLoaded(guide.category) ? { ok: true, stopReason: stopped.reason } : { ok: true };
  });
}

/**
 * 세션을 마쳤다 — 이 수준의 다음 세션으로(12번째 다음은 '다 마침'). 권할 것이 있으면 돌려준다(끝 화면이 단추와 함께 보인다).
 *
 * partial(2판 P6-5, D5): 어깨 · 팔꿈치 통증으로 던지기 · 메디신볼 드릴을 접고 무브먼트만 하고 마쳤다 — 진행 · 세션 수 ·
 * 마친 날을 그대로 둔다(finishState). 접은 드릴이 든 이 세션은 아프지 않은 날 이어서 한다(올리면 그 드릴을 영영 건너뛴다).
 * 시작 때 서버가 저장한 배정과 이 세션의 수행 기록으로 완료를 판단한다. partial은 옛 화면 호환 입력이며 완료 판정에 쓰지 않는다.
 */
export async function finishMechanicsSession(opts?: {
  partial?: boolean;
  /** 마치는 세션의 차례(sessionsDone + 1, 화면이 열 때 받은 값) — 응답이 끊겨 '다시 저장'을 눌러도 한 번만 센다 */
  session?: number;
  attemptId?: string;
}): Promise<
  | {
      ok: true;
      status: 'completed' | 'partial';
      message: string | null;
      advice: ReturnType<typeof levelAdvice>;
      throwNote: DrillThrowNote | null;
      /** 완료 화면(03)이 그릴 요약 — 완료는 마친 때 묶은 값 그대로(다시 보내도 같다), 일부는 이 응답에만. 옛 세션의 완료 재확인이면 null */
      summary: MechanicsFinishSummary | null;
      /** 이미 마친 같은 세션을 다시 확인한 응답 — 새 완료 효과를 다시 보이지 않는다 */
      replay?: boolean;
    }
  | { error: string }
> {
  const user = await requireUser();
  const current = await loadMechanicsProgram(user.id);
  return withMechanicsTransaction(user.id, async (prisma) => {
    const program = await prisma.mechanicsProgram.findUnique({
      where: { userId: user.id },
    });
    if (!program) return { error: '프로그램을 먼저 시작해 주세요.' };
    const state = readProgramState(program.progress);
    if (!state.level) return { error: '수준을 먼저 골라 주세요.' };
    const attempt = state.attempt;
    /* 응답을 잃은 사이 다음 세션이 열렸어도(같은 날 · 다음 날) 이미 마친 그 세션의 완료로 돌려준다 — 진도를 다시 세지 않는다 */
    const kept = opts?.attemptId && attempt?.id !== opts.attemptId ? state.finishedRuns?.find((r) => r.attemptId === opts.attemptId) : null;
    if (kept && kept.session === opts?.session)
      return { ok: true, status: 'completed', message: null, advice: kept.advice, throwNote: null, summary: kept, replay: true };
    if (
      !opts?.attemptId ||
      !attempt ||
      attempt.requirementsVersion !== 1 ||
      attempt.id !== opts.attemptId ||
      opts.session !== attempt.session
    )
      return { error: '세션을 다시 열어 주세요. 세션 정보가 바뀌었어요.' };
    // 완료 응답이 유실된 재시도는 날짜·부하가 바뀌어도 같은 완료로 돌려준다.
    if (attempt.completed)
      return {
        ok: true,
        status: 'completed',
        message: null,
        advice: attempt.summary?.advice ?? levelAdvice(state),
        throwNote: null,
        summary: attempt.summary ?? null,
        replay: true,
      };
    if (attempt.on !== toDateKey(appNow()) || attempt.planKey !== mechanicsPlanKey(program.id, program.sessionsDone, state))
      return { error: '날짜나 프로그램이 바뀌었어요. 세션을 다시 열어 주세요.' };
    const requiredItems = attempt.items.filter((item) => item.required !== false);
    const complete =
      requiredItems.length > 0 &&
      requiredItems.every((item) => item.alternatives.some((a) => a.variants.some((v) => attempt.doneIds.includes(v.id))));
    const throwNote = current.throwNote;
    const today = toDateKey(appNow());
    const finishedAt = appNow().toISOString();
    if (!complete) {
      revalidatePath(PROGRAM_PATH);
      const message = '수행한 드릴은 저장했어요. 남은 드릴이 있어 세션 진행은 유지해요.';
      return {
        ok: true,
        status: 'partial',
        message,
        advice: null,
        throwNote,
        summary: buildFinishSummary({ attempt, before: state, after: state, status: 'partial', today, finishedAt, message, throwNote }),
      };
    }
    let completedState = finishState(state, false);
    if (completedState.focus?.progression && state.focus && focusActive(state.focus)) {
      const progression = completedState.focus.progression;
      const evidence: SkillEvidence[] = state.focus!.rx.flatMap((r) => {
        const required = attempt.items.filter((i) => i.required !== false && i.skill?.fault === r.fault);
        if (!required.length) return [];
        const ids = required
          .flatMap((i) => i.alternatives.flatMap((a) => a.variants.map((v) => v.id)))
          .filter((id) => attempt.doneIds.includes(id));
        const feedback = ids.map((id) => skillFeedback(attempt.skillFeedback?.[id]));
        const quality = feedback.every((f) => f?.quality === 'yes') ? 'yes' : feedback.some((f) => f?.quality === 'no') ? 'no' : 'unknown';
        const transferred = feedback.every((f) => f?.transferred === 'yes')
          ? 'yes'
          : feedback.some((f) => f?.transferred === 'no')
            ? 'no'
            : 'unknown';
        return [
          {
            id: `${attempt.id}:${r.fault}`,
            fault: r.fault,
            stage: skillStage(progression, r.fault),
            on: attempt.on,
            quality,
            transferred,
            during:
              ids.some((id) => attempt.painGuideIds?.includes(id)) ||
              state.practice?.some((p) => p.on === attempt.on && ids.includes(p.guideId) && p.response === 'pain')
                ? 'pain'
                : 'clear',
            nextDay: 'unknown',
            responseOn: null,
            source: 'self',
          },
        ];
      });
      completedState = {
        ...completedState,
        focus: { ...completedState.focus, progression: { ...progression, evidence: [...progression.evidence, ...evidence] } },
      };
    }
    const message =
      completedState.focus?.progression && state.focus && focusActive(state.focus)
        ? '필수 드릴 수행을 저장했어요. 다음 날 반응을 확인한 뒤 단계 진행을 선택해 주세요.'
        : null;
    const summary = buildFinishSummary({ attempt, before: state, after: completedState, status: 'completed', today, finishedAt, message, throwNote });
    const next = {
      ...completedState,
      attempt: { ...attempt, completed: true, summary },
      finishedRuns: [...(completedState.finishedRuns ?? []).filter((r) => r.attemptId !== attempt.id), summary].slice(-FINISHED_KEEP),
    };
    await prisma.mechanicsProgram.update({
      where: { userId: user.id },
      data: {
        progress: asJson(programStateJson(next)),
        sessionsDone: { increment: 1 },
        lastSessionOn: dbDate(toDateKey(appNow())),
      },
    });
    revalidatePath(PROGRAM_PATH);
    return {
      ok: true,
      status: 'completed',
      message,
      advice: summary.advice,
      throwNote,
      summary,
    };
  });
}

/**
 * '드릴로 공 N회 던졌어요' 카드를 그날 닫는다 — '이미 넣었어요 · 안 적을래요'(2026-10-16). 투구 기록에 남기면 저절로 사라지니
 * 이것은 남기지 않을 때 · 다른 길로 이미 남겼을 때만.
 */
export async function closeDrillThrowNote(): Promise<Result> {
  const user = await requireUser();
  return withMechanicsTransaction(user.id, async (prisma) => {
    const program = await prisma.mechanicsProgram.findUnique({
      where: { userId: user.id },
    });
    if (!program) return { ok: true };
    const state = readProgramState(program.progress);
    if (!state.throwLog || state.throwLog.on !== toDateKey(appNow())) return { ok: true };
    await prisma.mechanicsProgram.update({
      where: { userId: user.id },
      data: {
        progress: asJson(programStateJson({ ...state, throwLog: { ...state.throwLog, closed: true } })),
      },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}

/** 메카닉에서 오늘 확인한 장비만 저장한다. 다른 운동의 장비 설정은 덮어쓰지 않는다. */
export async function saveMechanicsEquipment(values: string[]): Promise<Result> {
  const user = await requireUser();
  if (!Array.isArray(values) || values.some((v) => !(DRILL_EQUIPMENT as readonly string[]).includes(v)))
    return { error: '알 수 없는 장비예요.' };
  return withMechanicsTransaction(user.id, async (tx) => {
    const row = await tx.mechanicsProgram.findUnique({ where: { userId: user.id } });
    if (!row) return { error: '프로그램을 먼저 시작해 주세요.' };
    const state = readProgramState(row.progress);
    await tx.mechanicsProgram.update({
      where: { userId: user.id },
      data: { progress: asJson(programStateJson({ ...state, gear: { on: toDateKey(appNow()), equipment: [...new Set(values)] } })) },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}
export async function convertMechanicsFocus(input: { reportId: string; mode: 'basic' | 'review' }): Promise<Result> {
  const user = await requireUser();
  return withMechanicsTransaction(user.id, async (tx) => {
    const row = await tx.mechanicsProgram.findUnique({ where: { userId: user.id } });
    if (!row) return { error: '처방을 먼저 시작해 주세요.' };
    const state = readProgramState(row.progress),
      focus = state.focus;
    if (!focus || focus.reportId !== input.reportId || focus.criteria !== REPORT_CRITERIA)
      return { error: '현재 기준의 리포트를 확인한 뒤 처방을 시작해 주세요.' };
    if (focus.progression) return { ok: true };
    if (input.mode !== 'basic' && input.mode !== 'review') return { error: '시작 단계를 확인해 주세요.' };
    const stages = focus.rx.map((r) => ({ fault: r.fault, stage: rxWeek(r, focusWeek(focus.done))?.stage ?? ('기초' as const) }));
    const progression = newProgression(randomUUID(), focus.rx, (r) =>
      input.mode === 'review' ? stages.find((s) => s.fault === r.fault)!.stage : '기초'
    );
    progression.previous = { done: focus.done, stages };
    await tx.mechanicsProgram.update({
      where: { userId: user.id },
      data: { progress: asJson(programStateJson({ ...state, attempt: null, focus: { ...focus, progression } })) },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}
export async function recordMechanicsNextDay(input: { runId: string; evidenceId: string; response: string }): Promise<Result> {
  const user = await requireUser();
  return withMechanicsTransaction(user.id, async (tx) => {
    const row = await tx.mechanicsProgram.findUnique({ where: { userId: user.id } });
    if (!row) return { error: '처방을 찾을 수 없어요.' };
    const state = readProgramState(row.progress),
      focus = state.focus;
    if (!focus?.progression || focus.progression.id !== input.runId) return { error: '처방이 바뀌었어요. 다시 불러와 주세요.' };
    const progression = saveNextDay(focus.progression, input.evidenceId, input.response, toDateKey(appNow()));
    if ('error' in progression) return progression;
    await tx.mechanicsProgram.update({
      where: { userId: user.id },
      data: { progress: asJson(programStateJson({ ...state, focus: { ...focus, progression } })) },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}
export async function advanceMechanicsStage(input: {
  runId: string;
  fault: string;
  from: string;
  evidenceId: string;
  requestId: string;
}): Promise<Result> {
  const user = await requireUser();
  const current = await loadMechanicsProgram(user.id);
  const library = groupDrills(await trainingGuides());
  return withMechanicsTransaction(user.id, async (tx) => {
    const row = await tx.mechanicsProgram.findUnique({ where: { userId: user.id } });
    if (!row) return { error: '처방을 찾을 수 없어요.' };
    const state = readProgramState(row.progress),
      focus = state.focus;
    if (!focus?.progression || focus.progression.id !== input.runId) return { error: '처방이 바뀌었어요. 다시 불러와 주세요.' };
    if (!input.requestId || input.requestId.length > 200) return { error: '단계 전환 정보를 확인해 주세요.' };
    const replay = focus.progression.moves.some((m) => m.id === input.requestId);
    if (!replay) {
      const blocked = (await loadCurrentMechanicsFold(user.id, tx)) ?? current.painFold;
      if (blocked) return { error: blocked.reason };
      if (skillPainToday(focus.progression, toDateKey(appNow()))) return { error: '오늘 통증 반응을 남겨 단계 진행을 보류해요.' };
      if (state.attempt && !state.attempt.completed && state.attempt.on === toDateKey(appNow()) && state.attempt.doneIds.length)
        return { error: '진행 중인 세션을 먼저 마쳐 주세요.' };
    }
    const progression = advanceSkill(focus.progression, input.fault, input.from, input.evidenceId, input.requestId, toDateKey(appNow()));
    if ('error' in progression) return progression;
    if (!replay && !skillFinished(progression)) {
      const equipment = await loadMechanicsEquipment(user.id, tx, state);
      const nextSession = assessMechanicsSession({
        drills: library,
        state: { ...state, focus: { ...focus, progression } },
        owned: equipment,
      });
      if (nextSession.missing.length) return { error: '다음 단계의 필수 드릴과 장비를 확인한 뒤 전환해 주세요.' };
    }
    await tx.mechanicsProgram.update({
      where: { userId: user.id },
      data: { progress: asJson(programStateJson({ ...state, attempt: replay ? state.attempt : null, focus: { ...focus, progression } })) },
    });
    revalidatePath(PROGRAM_PATH);
    return { ok: true };
  });
}

/**
 * 드릴 저장의 응답을 잃었을 때 — 같은 세션(attemptId) · 같은 요청(requestId)이 서버에 남았는지 읽기만 한다(실행 화면 02의 '저장 상태 확인').
 * saved: 그 요청이 저장됐다(다시 보내지 않는다) · missing: 이 세션에 그 요청이 없다(같은 입력으로 다시 보내도 된다) · stale: 그 세션이 이제 아니다
 * (다음 세션이 열렸거나 지웠다 — 다시 열어야 한다). 새 세션을 열거나 아무것도 쓰지 않는다.
 */
export async function loadMechanicsDrillStatus(input: {
  attemptId: string;
  requestId: string;
}): Promise<{ status: 'saved'; record: DrillRecordSnapshot | null } | { status: 'missing' } | { status: 'stale' }> {
  const user = await requireUser();
  const row = await db.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } });
  const attempt = row ? readProgramState(row.progress).attempt : null;
  if (!attempt || typeof input?.attemptId !== 'string' || attempt.id !== input.attemptId) return { status: 'stale' };
  const receipt = attempt.receipts?.find((r) => r.id === input.requestId);
  if (!receipt) return { status: 'missing' };
  return { status: 'saved', record: (receipt.slot && attempt.records?.[receipt.slot]) || null };
}

/**
 * 마친 세션의 완료 요약 읽기(완료 화면 03 · 첫 화면 '수행 기록 보기') — 마친 때 묶어 둔 값만 읽는다. loadMechanicsPlay(새 세션을 열 수 있다)를
 * 쓰지 않는다. attemptId 가 없으면 가장 최근 완료. open: 그 세션이 아직 마무리 전(같은 세션 마무리만 다시 하면 된다) · missing: 남은 요약이 없다.
 */
export async function loadMechanicsFinish(input?: {
  attemptId?: string | null;
}): Promise<
  | { status: 'completed'; summary: MechanicsFinishSummary }
  | { status: 'open'; saved: number; required: number; session: number }
  | { status: 'missing' }
> {
  const user = await requireUser();
  const row = await db.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } });
  if (!row) return { status: 'missing' };
  const state = readProgramState(row.progress);
  const id = typeof input?.attemptId === 'string' ? input.attemptId : null;
  const attempt = state.attempt;
  if (id && attempt?.id === id && !attempt.completed) {
    const required = attempt.items.filter((i) => i.required !== false);
    return { status: 'open', saved: required.filter((i) => slotDone(i, attempt.doneIds)).length, required: required.length, session: attempt.session };
  }
  const runs = state.finishedRuns ?? [];
  const summary = id
    ? (attempt?.id === id && attempt.summary) || runs.find((r) => r.attemptId === id)
    : (runs.at(-1) ?? (attempt?.completed ? attempt.summary : null));
  return summary ? { status: 'completed', summary } : { status: 'missing' };
}

/* ------------------------------------------------------------------------------------------------------------------------------
 * 미국 공개 스로잉 프로그램 실행(THROWING-CATALOG-R2, 2026-12-22) — 투구 탭 '스로잉 프로그램'(native/src/app/training-mechanics/programs.tsx).
 * 상태는 MechanicsProgram.progress.throwing 한 칸(lib/mechanics/throwing.ts — 순수 전이). 원래 수준 · 3D 처방과 따로 간다.
 * 모든 쓰기는 같은 사람 잠금(withMechanicsTransaction) 안에서 읽고 → 전이하고 → 쓴다. 날짜는 서버(appNow), 나이는 프로필 생년월일,
 * 팔 쓰는 칸은 접기 판정(loadCurrentMechanicsFold)으로 막는다(되돌리기 없음). 투구 기록(PitchLog)은 쓰지 않는다 — 투구 수는 사용자가 따로 남긴다.
 * ------------------------------------------------------------------------------------------------------------------------------ */

type ThrowingResult = { ok: true } | { error: string; code?: string };
type ThrowingErr = { error: string; code?: string };

const asFold = (f: { because: string; reason: string } | null): ThrowingFold => (f ? { because: f.because, reason: f.reason } : null);
const throwingAge = async (tx: Prisma.TransactionClient, userId: string) => {
  const u = await tx.user.findUnique({ where: { id: userId }, select: { birthDate: true } });
  return u?.birthDate ? ageFromBirthDate(u.birthDate, appNow()) : null;
};
const isInput = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const UPDATE_APP = '앱을 업데이트한 뒤 다시 시작해 주십시오.';
const nowParts = () => {
  const now = appNow();
  return { today: toDateKey(now), now: now.toISOString() };
};

/** 진행 중인 run 을 바꾸는 쓰기 하나 — 잠금 안에서 읽고 전이하고 쓴다. 프로그램 줄이 없으면(시작 전) 바뀐 화면으로 본다 */
async function changeThrowing<T extends { state: ThrowingState }>(
  userId: string,
  step: (s: ThrowingState, tx: Prisma.TransactionClient) => Promise<T | ThrowingErr> | T | ThrowingErr
): Promise<({ ok: true } & Omit<T, 'state'>) | ThrowingErr> {
  return withMechanicsTransaction(userId, async (tx) => {
    const row = await tx.mechanicsProgram.findUnique({ where: { userId }, select: { progress: true } });
    if (!row) return { error: '진행 중인 프로그램이 변경되었습니다.\n화면을 다시 열어 주십시오.', code: 'stale' };
    const prog = readProgramState(row.progress);
    const before = prog.throwing ?? emptyThrowingState();
    const r = await step(before, tx);
    if ('error' in r) return r;
    const { state, ...rest } = r;
    /* 같은 요청을 다시 보낸 것(상태 그대로)은 쓰지 않는다 */
    if (state !== before)
      await tx.mechanicsProgram.update({ where: { userId }, data: { progress: asJson(programStateJson({ ...prog, throwing: state })) } });
    return { ok: true as const, ...rest };
  });
}

/** 화면이 그리는 것 — 진행 중 · 오늘 칸 · 일정 · 지난 기록 · 프로그램마다 나이 관문. 읽기만 한다(인자는 화면 틀 계약 때문에 받고 쓰지 않는다) */
export async function loadThrowingPlan(_arg?: unknown): Promise<{ ok: true } & ThrowingPlanView> {
  void _arg;
  const user = await requireUser();
  const [row, age, fold] = await Promise.all([
    db.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } }),
    throwingAge(db, user.id),
    loadCurrentMechanicsFold(user.id, db),
  ]);
  const state = (row ? readProgramState(row.progress).throwing : null) ?? emptyThrowingState();
  return { ok: true, ...throwingView(state, { today: toDateKey(appNow()), age, fold: asFold(fold) }) };
}

/** 시작(바꾸기 포함) — 프로그램 줄이 없으면 수준을 안 고른 줄을 만든다. 다른 프로그램이 진행 중이면 expectedRunId 로 확인받는다 */
export async function startThrowingPlan(input: unknown): Promise<ThrowingResult> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || typeof input.programId !== 'string') return { error: UPDATE_APP };
  const variant = typeof input.variant === 'string' ? input.variant : null;
  const anchor = typeof input.anchor === 'string' ? input.anchor : null;
  const expectedRunId = typeof input.expectedRunId === 'string' ? input.expectedRunId : null;
  const confirmations = Array.isArray(input.confirmations)
    ? input.confirmations.filter((c): c is string => typeof c === 'string').slice(0, 5)
    : [];
  const { runId, programId } = input;
  return withMechanicsTransaction(user.id, async (tx) => {
    const row = await tx.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } });
    const prog = row ? readProgramState(row.progress) : freshState(null);
    const age = await throwingAge(tx, user.id);
    /* 진행 중인 16주 일정(VELO-16W-01)을 다른 프로그램으로 바꾸면 열린 날을 부분 기록으로 닫는다 */
    const veloOpen = prog.throwing?.run?.velo ? await veloCtxOf(tx, user.id, null) : null;
    const r = startPlan(prog.throwing ?? emptyThrowingState(), {
      runId,
      programId,
      variant,
      anchor,
      confirmations,
      expectedRunId,
      today: toDateKey(appNow()),
      age,
      ...(veloOpen ? { now: veloOpen.now, hand: veloOpen.hand, logIdOf: (rid: string, n: number) => veloLogId(user.id, rid, n) } : {}),
    });
    if ('error' in r) return r;
    if (r.already) return { ok: true as const };
    if (r.logs?.length) await writeVeloLogs(tx, user.id, r.logs);
    const progress = asJson(programStateJson({ ...prog, throwing: r.state }));
    await tx.mechanicsProgram.upsert({ where: { userId: user.id }, create: { userId: user.id, focus: null, progress }, update: { progress } });
    return { ok: true as const };
  });
}

/** 선발 — 지난 등판일을 다시 정한다 */
export async function setThrowingAnchor(input: unknown): Promise<ThrowingResult> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || typeof input.anchor !== 'string') return { error: UPDATE_APP };
  const { runId, anchor } = input;
  return changeThrowing(user.id, (s) => setAnchor(s, { runId, anchor, today: nowParts().today }));
}

/** 세션 시작 — 오늘 할 칸(불펜은 고른 상황). 팔 쓰는 칸은 접는 날 막는다. 돌려주는 token 으로 완료한다(다른 기기에서 연 세션이면 그 token) */
export async function startThrowingSession(input: unknown): Promise<{ ok: true; token: string } | ThrowingErr> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || typeof input.stepKey !== 'string' || typeof input.token !== 'string')
    return { error: UPDATE_APP };
  const { runId, stepKey, token } = input;
  /* R6 앱은 단계 안내로 연다(guided). 예전 앱은 이 칸이 없어 예전처럼 안내 없이 */
  const guided = input.guided === true;
  return changeThrowing<{ state: ThrowingState; token: string }>(user.id, async (s, tx) => {
    const [age, fold] = await Promise.all([throwingAge(tx, user.id), loadCurrentMechanicsFold(user.id, tx)]);
    const r = openSession(s, { runId, stepKey, token, ...nowParts(), age, fold: asFold(fold), guided });
    return 'error' in r ? r : { state: r.state, token: r.open.token };
  });
}

/**
 * 단계 안내의 다음 칸(THROWING-R6) — 한 칸씩만, 같은 to 를 다시 보내면 그대로. 넘길 때마다 나이 · 접기 판정을 다시 읽는다
 * (접는 날에는 던지는 칸으로 넘어가지 않는다). 완료는 completeThrowingSession 이 마지막 칸에서만.
 */
export async function advanceThrowingStep(input: unknown): Promise<ThrowingResult> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || typeof input.token !== 'string' || !Number.isInteger(input.to)) return { error: UPDATE_APP };
  const runId = input.runId,
    token = input.token,
    to = input.to as number;
  return changeThrowing(user.id, async (s, tx) => {
    const [age, fold] = await Promise.all([throwingAge(tx, user.id), loadCurrentMechanicsFold(user.id, tx)]);
    const r = advanceCue(s, { runId, token, to, today: nowParts().today, age, fold: asFold(fold) });
    return 'error' in r ? r : { state: r.state };
  });
}

/** 완료 기록 — 같은 token 을 다시 보내도 한 번만 남는다. 단계 안내 세션은 마지막 칸(cursor)에서만 */
export async function completeThrowingSession(input: unknown): Promise<ThrowingResult> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || typeof input.token !== 'string') return { error: UPDATE_APP };
  const { runId, token } = input;
  const cursor = Number.isInteger(input.cursor) ? (input.cursor as number) : undefined;
  return changeThrowing(user.id, async (s, tx) => {
    // 완료된 요청의 재시도는 기존 영수증을 그대로 돌려줍니다.
    const guided = s.run?.open?.guided && s.run.open.token === token;
    const [age, fold] = guided ? await Promise.all([throwingAge(tx, user.id), loadCurrentMechanicsFold(user.id, tx)]) : [undefined, null];
    const r = completeSession(s, { runId, token, ...nowParts(), cursor, age, fold: asFold(fold) });
    return 'error' in r ? r : { state: r.state };
  });
}

/** 단계를 끝냈다고 직접 정한다 — 이 단계의 세션이 있어야 한다 */
export async function advanceThrowingPhase(input: unknown): Promise<ThrowingResult> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || !Number.isInteger(input.phase)) return { error: UPDATE_APP };
  const runId = input.runId,
    phase = input.phase as number;
  return changeThrowing(user.id, (s) => advancePhase(s, { runId, phase, today: nowParts().today }));
}

/* ------------------------------------------------------------------------------------------------------------------------------
 * 비시즌 구속 훈련 16주 일정(VELO-16W-01, 2026-12-23) — 투구 탭 → 프로그램 → 비시즌 구속 훈련에서 새 앱이 고른 경우만.
 * 상태는 progress.throwing.run.velo(lib/mechanics/throwing-velo.ts — 순수 전이). 같은 사람 잠금 안에서 읽고 → 전이하고 → 쓴다.
 * 날짜는 서버(appNow), 나이 관문은 프로필 생년월일, 던지는 동작은 접기 판정(loadCurrentMechanicsFold)을 쓸 때마다 다시 본다.
 * 투구 기록(PitchLog)은 닫힌 날마다 한 줄 — id 는 회원 · run · 일차로 정해 재시도해도 한 줄이다. 사용자가 고른 기존 기록은 다시 더하지 않는다.
 * 예전 run · 예전 앱 · 다른 프로그램은 위의 R6 동작 그대로다.
 * ------------------------------------------------------------------------------------------------------------------------------ */

/** 회원 · run · 일차 → 투구 기록 id(UUID 모양) */
function veloLogId(userId: string, runId: string, n: number): string {
  const hash = createHash('sha256').update(`velo:${userId}:${runId}:${n}`).digest('hex').slice(0, 32);
  const variant = (8 + (Number.parseInt(hash[16], 16) % 4)).toString(16);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-${variant}${hash.slice(17, 20)}-${hash.slice(20)}`;
}

async function writeVeloLogs(tx: Prisma.TransactionClient, userId: string, logs: readonly VeloLogEffect[]) {
  for (const l of logs) {
    const memo = `비시즌 구속 훈련 · ${l.n}일차 ${l.title} · 실제 ${l.throws}구`;
    await tx.pitchLog.upsert({
      where: { id: l.id },
      create: {
        id: l.id,
        userId,
        date: dbDate(l.on),
        sessionType: veloSessionType(l.code),
        pitchCount: l.throws,
        ...effortFields(l.effort),
        memo,
        videoPaths: [],
      },
      update: { pitchCount: l.throws, ...effortFields(l.effort), memo },
    });
  }
}

/** 나이 관문 · 접기 · 던지는 손 · 투구 기록 id — 쓸 때마다 새로 읽는다 */
async function veloCtxOf(tx: Prisma.TransactionClient, userId: string, runId: string | null): Promise<VeloCtx> {
  const [u, fold] = await Promise.all([
    tx.user.findUnique({ where: { id: userId }, select: { birthDate: true, throwingHand: true } }),
    loadCurrentMechanicsFold(userId, tx),
  ]);
  const age = u?.birthDate ? ageFromBirthDate(u.birthDate, appNow()) : null;
  return {
    ...nowParts(),
    gate: ageGate(throwingProgram(VELO_PROGRAM_ID)!, null, age),
    fold: asFold(fold),
    hand: handOf(u?.throwingHand),
    ...(runId ? { logIdOf: (n: number) => veloLogId(userId, runId, n) } : {}),
  };
}

/** 하루 순서의 시범 영상 — 검수 목록의 정확한 ID 만, 지금 보이는 라이브러리 줄로(lib/mechanics/velocity-media.ts) */
async function veloMediaOf(plans: readonly (VeloDayPlan | null)[]): Promise<Record<string, VeloMediaView>> {
  const labels = [
    ...new Set(
      plans.flatMap((p) => (p ? veloItemsOf(p).flatMap((it) => [it.media, ...it.sets.map((s) => s.media)]).filter((m): m is string => !!m) : []))
    ),
  ];
  if (!labels.length) return {};
  const [exercises, guides] = await Promise.all([libraryCache.visibleExercises(), libraryCache.visibleGuides()]);
  const row = (r: { id: string; title: string; videoPath: string | null; referenceVideoId: string | null; aspectRatio: number | null }): VeloLibraryRow => ({
    id: r.id,
    title: r.title,
    videoPath: r.videoPath,
    referenceVideoId: r.referenceVideoId,
    aspectRatio: r.aspectRatio,
  });
  const lib = { exercises: exercises.map(row), guides: guides.map(row) };
  return Object.fromEntries(labels.map((l) => [l, veloMediaView(l, lib)]));
}

/** 오늘 이미 남긴 투구 기록(경기 · 불펜 연결 후보) — 이 일정이 만든 줄은 뺀다 */
async function veloLogsToday(userId: string, today: string, own: ReadonlySet<string>) {
  const rows = await db.pitchLog.findMany({
    where: { userId, date: dbDate(today) },
    select: { id: true, sessionType: true, pitchCount: true },
    orderBy: { createdAt: 'asc' },
  });
  return rows.filter((r) => !own.has(r.id) && r.sessionType !== '휴식');
}

export type VeloStartInfo = {
  today: string;
  schedule: string;
  starts: string[];
  roles: { key: string; label: string }[];
  drills: { key: string; label: string; colors: string[][] }[];
  confirms: { key: string; text: string }[];
  hybridB: { key: '60-70' | '70-80'; label: string }[];
  seasons: { key: string; label: string; pages: string; locked: { key: string; label: string; week: number; amount: string; page: number }[] }[];
  skipReasons: { key: string; label: string }[];
  stopReasons: { key: string; label: string }[];
  gate: string | null;
};

/** 새 일정 화면이 그리는 것 — 진행 중인 새 일정(없으면 null)과 시작 화면의 선택지. 읽기만 한다 */
export async function loadVelocityPlan(_arg?: unknown): Promise<
  { ok: true; velo: (VeloView & { media: Record<string, VeloMediaView>; logsToday: { id: string; sessionType: string; pitchCount: number }[] }) | null; start: VeloStartInfo }
> {
  void _arg;
  const user = await requireUser();
  const [row, ctx] = await Promise.all([
    db.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } }),
    veloCtxOf(db, user.id, null),
  ]);
  const state = (row ? readProgramState(row.progress).throwing : null) ?? emptyThrowingState();
  const view = veloView(state, ctx);
  const start: VeloStartInfo = {
    today: ctx.today,
    schedule: VELO_SCHEDULE,
    starts: veloStartChoices(ctx.today, 4),
    roles: VELO_ROLES.map((r) => ({ key: r.key, label: r.label })),
    drills: VELO_DRILLS.map((d) => ({ key: d.key, label: d.label, colors: d.colors.map((c) => [...c]) })),
    confirms: VELO_CONFIRMS.map((k) => ({ key: k, text: VELO_CONFIRM_TEXT[k] })),
    hybridB: [
      { key: '60-70', label: '체감 60~70%(원문 15쪽)' },
      { key: '70-80', label: '체감 70~80%(원문 13쪽)' },
    ],
    seasons: VELO_SEASONS.map((s) => ({
      key: s.key,
      label: s.label,
      pages: s.pages,
      locked: lockedStrengthRows(s.key).map((r) => ({ key: r.key, label: r.label, week: r.week, amount: r.amount, page: r.page })),
    })),
    skipReasons: VELO_SKIP_REASONS.map((key) => ({ key, label: VELO_STOP_LABEL[key] })),
    stopReasons: Object.entries(VELO_STOP_LABEL).map(([key, label]) => ({ key, label })),
    gate: ctx.gate,
  };
  if (!view) return { ok: true, velo: null, start };
  const run = state.run!.velo!;
  const todayPlan = view.day?.plan ?? (view.n >= 1 && view.n <= 112 ? veloPreview(run, view.n, ctx.hand) : null);
  const own = new Set(run.days.map((d) => d.log?.id).filter((x): x is string => !!x));
  const [media, logsToday] = await Promise.all([veloMediaOf([todayPlan]), veloLogsToday(user.id, ctx.today, own)]);
  return { ok: true, velo: { ...view, media, logsToday }, start };
}

/**
 * 미리보기 한 날 — 진행 중이면 그 일정, 시작 전이면 고른 역할 · 시작일 · 드릴로. 시작 버튼 없음. 읽기만 한다
 * (이름이 load 로 시작해야 앱 rpc 가 읽기로 다룬다 — 쓰기로 보면 부를 때마다 받아 둔 화면 값을 버린다)
 */
export async function loadVelocityPreview(input: unknown): Promise<{ ok: true; plan: VeloDayPlan; media: Record<string, VeloMediaView> } | ThrowingErr> {
  const user = await requireUser();
  if (!isInput(input) || !Number.isInteger(input.n)) return { error: UPDATE_APP };
  const n = input.n as number;
  if (n < 1 || n > 112) return { error: '1~112일차만 볼 수 있습니다.' };
  const [row, ctx] = await Promise.all([
    db.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } }),
    veloCtxOf(db, user.id, null),
  ]);
  const state = (row ? readProgramState(row.progress).throwing : null) ?? emptyThrowingState();
  const run = state.run?.velo ?? null;
  let plan: VeloDayPlan | null = null;
  if (run && input.draft !== true) plan = veloPreview(run, n, ctx.hand);
  else {
    const drills = Array.isArray(input.drills) ? input.drills : [];
    if (!isVeloRole(input.role)) return { error: '역할을 선택합니다.' };
    if (veloStartError(input.startOn, ctx.today)) return { error: '시작 월요일을 선택합니다.' };
    if (drills.length !== 2 || !isVeloDrill(drills[0]) || !isVeloDrill(drills[1]) || drills[0] === drills[1]) return { error: '개인 드릴 2개를 선택합니다.' };
    plan = veloDayPlan(
      {
        role: input.role,
        startOn: input.startOn as string,
        drills: [drills[0], drills[1]],
        rollIn: input.rollIn === 'green-blue' || input.rollIn === 'blue-red' ? input.rollIn : null,
        hybridB: input.hybridB === '60-70' || input.hybridB === '70-80' ? input.hybridB : null,
        strength: null,
        hand: ctx.hand,
      },
      n
    );
  }
  if (!plan) return { error: '1~112일차만 볼 수 있습니다.' };
  return { ok: true, plan, media: await veloMediaOf([plan]) };
}

/** 새 16주 일정으로 시작(바꾸기 포함) — 기존 시작 관문(성인 · 코치 · 장비)과 새 확인 항목을 함께 본다 */
export async function startVelocityPlan(input: unknown): Promise<ThrowingResult> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || input.schedule !== VELO_SCHEDULE) return { error: UPDATE_APP };
  const runId = input.runId;
  const expectedRunId = typeof input.expectedRunId === 'string' ? input.expectedRunId : null;
  const confirmations = Array.isArray(input.confirmations) ? input.confirmations.filter((c): c is string => typeof c === 'string').slice(0, 5) : [];
  return withMechanicsTransaction(user.id, async (tx) => {
    const row = await tx.mechanicsProgram.findUnique({ where: { userId: user.id }, select: { progress: true } });
    const prog = row ? readProgramState(row.progress) : freshState(null);
    const ctx = await veloCtxOf(tx, user.id, null);
    const age = await throwingAge(tx, user.id);
    const r = startPlan(prog.throwing ?? emptyThrowingState(), {
      runId,
      programId: VELO_PROGRAM_ID,
      variant: null,
      anchor: null,
      confirmations,
      expectedRunId,
      today: ctx.today,
      age,
      velo: { role: input.role, startOn: input.startOn, drills: input.drills, rollIn: input.rollIn ?? null, hybridB: input.hybridB ?? null, confirms: input.confirms },
      now: ctx.now,
      hand: ctx.hand,
      logIdOf: (rid, n) => veloLogId(user.id, rid, n),
    });
    if ('error' in r) return r;
    if (r.already) return { ok: true as const };
    if (r.logs?.length) await writeVeloLogs(tx, user.id, r.logs);
    const progress = asJson(programStateJson({ ...prog, throwing: r.state }));
    await tx.mechanicsProgram.upsert({ where: { userId: user.id }, create: { userId: user.id, focus: null, progress }, update: { progress } });
    return { ok: true as const };
  });
}

const veloInt = (x: unknown): number | null => (Number.isInteger(x) ? (x as number) : null);

/** 화면 입력 → 한 동작(모양이 아니면 null — 예전 앱 · 잘못된 요청) */
function veloOpOf(input: Record<string, unknown>): VeloOp | null {
  const token = typeof input.token === 'string' ? input.token : null;
  const item = typeof input.item === 'string' ? input.item : null;
  switch (input.op) {
    case 'open':
      return token && Number.isInteger(input.n) ? { op: 'open', n: input.n as number, token } : null;
    case 'record': {
      if (!token || !item || typeof input.set !== 'string' || !isInput(input.values)) return null;
      const v = input.values;
      /* 아는 칸만 옮긴다 — 모양 검사는 lib/mechanics/throwing-velo.ts cleanValues 가 한다 */
      const values: VeloSetInput = {};
      for (const k of ['reps', 'feet', 'yards', 'seconds', 'effort', 'speed', 'ball', 'note'] as const) if (v[k] != null) values[k] = v[k];
      return { op: 'record', token, item, set: input.set, values };
    }
    case 'advance':
      return token && typeof input.from === 'string' ? { op: 'advance', token, from: input.from } : null;
    case 'skip':
      /* 통증은 건너뛰기 까닭이 아니다 — 순수 전이가 멈춤으로 안내한다 */
      return token && item && isStopReason(input.why) ? { op: 'skip', token, item, why: input.why as VeloSkipReason } : null;
    case 'coach':
      return token && item && typeof input.text === 'string' ? { op: 'coach', token, item, text: input.text } : null;
    case 'consecutive':
      return token ? { op: 'consecutive', token } : null;
    case 'form':
      return token && (input.form === 'short' || input.form === 'long') ? { op: 'form', token, form: input.form } : null;
    case 'game':
      return token && typeof input.appeared === 'boolean' ? { op: 'game', token, appeared: input.appeared, log: null } : null;
    case 'stop':
      return token && isStopReason(input.why) && (input.effort == null || Number.isInteger(input.effort))
        ? { op: 'stop', token, why: input.why, effort: veloInt(input.effort) }
        : null;
    case 'finish':
      return token && (input.effort == null || Number.isInteger(input.effort)) ? { op: 'finish', token, effort: veloInt(input.effort), link: null } : null;
    case 'effort':
      return Number.isInteger(input.n) && Number.isInteger(input.effort) ? { op: 'effort', n: input.n as number, effort: input.effort as number } : null;
    case 'roleCheck':
      return isVeloRole(input.role) && typeof input.same === 'boolean' && Array.isArray(input.games) && typeof input.coach === 'boolean'
        ? { op: 'roleCheck', role: input.role, same: input.same, games: input.games.filter((g): g is string => typeof g === 'string').slice(0, 20), coach: input.coach }
        : null;
    case 'future':
      return { op: 'future' };
    case 'hybridB':
      return (input.value === '60-70' || input.value === '70-80') && typeof input.coach === 'boolean' ? { op: 'hybridB', value: input.value, coach: input.coach } : null;
    case 'strength': {
      if (typeof input.overlap !== 'boolean') return null;
      if (input.plan === null) return { op: 'strength', plan: null, overlap: input.overlap };
      const p = isInput(input.plan) ? input.plan : null;
      if (!p || !isVeloSeason(p.season) || typeof p.startOn !== 'string' || !isWeekdays(p.weekdays) || (p.coachValues != null && !isInput(p.coachValues))) return null;
      const coachValues = Object.fromEntries(Object.entries((p.coachValues as Record<string, unknown>) ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
      return { op: 'strength', plan: { season: p.season, startOn: p.startOn, weekdays: [...p.weekdays] as [number, number, number], coachValues }, overlap: input.overlap };
    }
    default:
      return null;
  }
}

/**
 * 새 일정의 쓰기 하나 — 여는 것 · 세트 기록 · 다음 동작 · 건너뛰기 · 코치 지정 · 연속 투구 확인 · 가중구 구성 · 경기 연결 · 중단 · 마침 ·
 * 15주 재확인 · 남은 일정 재승인 · 웨이트 일정. rid(요청 id)가 같으면 한 번만, rev(화면이 본 판)가 다르면 다시 읽게 한다.
 */
export async function velocityStep(input: unknown): Promise<{ ok: true; token?: string } | ThrowingErr> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string' || typeof input.rid !== 'string') return { error: UPDATE_APP };
  const op = veloOpOf(input);
  /* 화면이 본 판(rev)은 꼭 보낸다 — 두 기기에서 같이 진행할 때 늦은 화면의 쓰기를 막는다(설계 '저장') */
  if (!op || !Number.isInteger(input.rev)) return { error: UPDATE_APP };
  const runId = input.runId,
    rid = input.rid;
  const rev = input.rev as number;
  const logId = typeof input.logId === 'string' ? input.logId : null;
  return changeThrowing<{ state: ThrowingState; token?: string }>(user.id, async (s, tx) => {
    const ctx = await veloCtxOf(tx, user.id, runId);
    let resolved: VeloOp = op;
    /* 경기 · 마침에 고른 기존 투구 기록 — 이 회원의 오늘 기록이어야 한다(경기 연결은 '경기'만) */
    if ((op.op === 'game' && op.appeared) || (op.op === 'finish' && logId)) {
      if (!logId) return { error: '투구 기록에서 이날 경기를 먼저 남긴 뒤 연결합니다.', code: 'order' };
      const log = await tx.pitchLog.findFirst({ where: { id: logId, userId: user.id, date: dbDate(ctx.today) }, select: { id: true, pitchCount: true, sessionType: true } });
      if (!log || log.sessionType === '휴식' || (op.op === 'game' && log.sessionType !== '경기')) return { error: '오늘 남긴 투구 기록에서 다시 선택합니다.', code: 'stale' };
      if (Array.from({ length: 112 }, (_, k) => veloLogId(user.id, runId, k + 1)).includes(log.id)) return { error: '이 일정이 만든 기록은 연결할 수 없습니다.' };
      const link = { id: log.id, pitches: log.pitchCount, type: log.sessionType };
      resolved = op.op === 'game' ? { ...op, log: link } : { ...op, link };
    }
    const r = veloStep(s, { runId, rid, rev, ...resolved }, ctx);
    if ('error' in r) return r;
    if (r.logs.length) await writeVeloLogs(tx, user.id, r.logs);
    return { state: r.state, ...(r.token ? { token: r.token } : {}) };
  });
}

/** 16주 일정을 마친다(16주가 지났거나 마지막 날을 기록한 뒤) */
export async function finishVelocityRun(input: unknown): Promise<ThrowingResult> {
  const user = await requireUser();
  if (!isInput(input) || typeof input.runId !== 'string') return { error: UPDATE_APP };
  const runId = input.runId;
  return changeThrowing(user.id, async (s, tx) => {
    const ctx = await veloCtxOf(tx, user.id, runId);
    const run = s.run?.velo ?? null;
    const r = finishVeloRun(s, { runId, today: ctx.today, now: ctx.now, canFinish: !!run && veloCanFinishRun(run, ctx.today), hand: ctx.hand, logIdOf: ctx.logIdOf });
    if ('error' in r) return r;
    if (r.logs.length) await writeVeloLogs(tx, user.id, r.logs);
    return { state: r.state };
  });
}
