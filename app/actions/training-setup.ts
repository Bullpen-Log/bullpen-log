'use server';

import { postWorkoutOffer } from '@/lib/coach/workout-offer-store';
import { allowFeature } from '@/lib/release-gate';
import { appNow } from '@/lib/clock';
import { revalidatePath } from 'next/cache';
import { redirect, RedirectType } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/dal';
import { featureLocks } from '@/lib/feature-locks';
import { ageOn } from '@/lib/nutrition/targets';
import { hasFinishedBasics } from '@/lib/program/load';
import { toDateKey } from '@/lib/pitch-stats';
import { readOwnedEquipment, readTrainingProfile } from '@/lib/report/personalize';
import { validateWorkoutBaseline } from '@/lib/baseline';
import { workingOutToday } from '@/lib/workout/open-session';
import { runTxOp } from '@/lib/tx-op';
import { WORKING_OUT_ERROR, dateOnly, prepareTodayPlan, returnPath } from '@/lib/training/today-plan';
import { ownedEquipmentOp, prepareTrainingLevel, type AppSettingsResult } from '@/lib/training/settings-ops';
import {
  answersOfUser,
  type TrainingSetupAnswers,
  checkTrainingAnswers,
  formOfRows,
  readTrainingAnswers,
} from '@/lib/training/setup-answers';

/**
 * 트레이닝 화면의 설정과 일정 만들기.
 *
 * 예전에는 경력·목표·장비를 프로필에서 골랐는데, 정작 그 결과를 보는 곳은
 * 트레이닝 화면이라 "왜 이 운동이지?" 싶을 때마다 다른 화면으로 건너가야 했다.
 * 그래서 고르는 곳을 결과 옆으로 옮겼다.
 *
 * 세 가지를 나눠 둔다.
 *   오래 가는 것 — 경력·가지고 있는 장비 (User)
 *   그날만인 것 — 오늘 쓸 수 있는 장비        (DailyTrainingSetup)
 *   눌러야 생기는 것 — 오늘의 운동 일정        (DailyTrainingSetup.plan)
 */

/**
 * 경력과 목표를 저장한다.
 *
 * 값이 목록에 없으면 readTrainingProfile 이 버린다. 여기서 걸러진 값은
 * 그대로 DB에 남아 운동을 고르는 데 쓰이므로, 걸러내는 일이 중요하다.
 *
 * 장비는 건드리지 않는다 — 그쪽은 saveOwnedEquipment 가 맡는다. 한 폼에 묶여
 * 있던 때는 경력만 고치러 열었다가 저장해도 장비까지 저장돼서, 있지도 않은
 * 장비를 가지고 있다고 남겼다.
 *
 * 이미 만들어 둔 오늘 일정은 건드리지 않는다. 설정을 고쳤다고 눈앞의 일정이
 * 말없이 바뀌면, 하던 운동이 어디 갔는지 알 수 없다. 새 설정으로 받고 싶으면
 * '다시 만들기'를 누르면 된다.
 */
export async function saveTrainingSettings(formData: FormData) {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  await prisma.user.update({
    where: { id: user.id },
    data: readTrainingProfile(formData),
  });

  const back = returnPath(formData);
  revalidatePath('/today');
  revalidatePath('/training');
  /* 누른 화면으로 돌아간다 — 같은 주소라 기록(뒤로 가기)에 한 칸 더 쌓지 않는다 */
  redirect(back, RedirectType.replace);
}

/** 가지고 있는 장비만 저장한다. 경력은 건드리지 않는다. */
export async function saveOwnedEquipment(formData: FormData) {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  await prisma.user.update({
    where: { id: user.id },
    data: readOwnedEquipment(formData),
  });

  const back = returnPath(formData);
  revalidatePath('/today');
  revalidatePath('/training');
  /* 누른 화면으로 돌아간다 — 같은 주소라 기록(뒤로 가기)에 한 칸 더 쌓지 않는다 */
  redirect(back, RedirectType.replace);
}

/*
 * 아이폰 앱(native/src/app/training/settings.tsx)의 트레이닝 설정 — 웹 saveTrainingSettings · saveOwnedEquipment 와 같은 칸 · 같은 거름
 * (readTrainingProfile · readOwnedEquipment)을 JSON 으로 받는다. 웹은 저장 뒤 redirect 하지만 앱은 결과로 받는다(화면을 앱이 쥔다).
 */
export async function saveAppTrainingLevel(level: unknown): Promise<AppSettingsResult> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: '로그인이 필요해요.' };
  /* 거름 · 쓰기는 코치 카드와 같은 것(lib/training/settings-ops.ts) — 트랜잭션 하나로, 화면 다시 그리기는 커밋 뒤 */
  const op = prepareTrainingLevel(user.id, level);
  if (!('write' in op)) return op;
  return runTxOp(op, (r) => !r.ok);
}

export async function saveAppOwnedEquipment(names: unknown): Promise<AppSettingsResult> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: '로그인이 필요해요.' };
  return runTxOp(ownedEquipmentOp(user.id, names), (r) => !r.ok);
}

/** 앱 트레이닝 설정 화면을 열 때 — 지금 경력 · 가진 장비(한 번도 안 골랐으면 빈 목록, 웹처럼 화면이 전부 켜서 보인다) */
export async function loadAppTrainingSettings(): Promise<
  { ok: true; trainingLevel: string | null; ownedEquipment: string[] } | { ok: false; to: string }
> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  return { ok: true, trainingLevel: user.trainingLevel ?? null, ownedEquipment: user.ownedEquipment ?? [] };
}

/**
 * 오늘의 운동 일정을 만든다.
 *
 * 폼에서 오늘 쓸 수 있는 장비와 운동 시간을 함께 받는다. 둘 다 일정을 만드는
 * 재료라 따로 저장했다가 따로 만들 이유가 없다.
 *
 * 통증 등으로 처방을 멈춰야 하는 날에는 아무것도 저장하지 않는다. 그런 날
 * 빈 일정을 남겨두면, 나중에 몸이 괜찮아졌을 때 '이미 만든 날'로 보여서
 * 다시 만들 수가 없다.
 *
 * 읽기 · 계산은 lib/training/today-plan.ts prepareTodayPlan(코치 카드와 같은 길), 쓰기는 트랜잭션 하나, 화면 다시 그리기는 커밋 뒤
 * (2026-12-11 COACH-AUDIT-FIX 11 — 계산 · 저장 · 돌아갈 곳은 예전 그대로).
 */
export async function generateTodayPlan(formData: FormData) {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  /*
   * 운동 중에는 다시 만들지 않는다 — 운동 화면은 시작할 때 얼린 목록을 써서 새 일정이 열린 판에 안 닿고, 화면의 일정만 운동과 어긋난다.
   * '운동 중'은 상태 바뀜 띠와 같은 판정(lib/report/state-notice.ts — 오늘 판이 ACTIVE). 폼(SafeForm)은 이 답을 폼 밑 한 줄로, 앱은 오류로 읽는다.
   * 저장 직전에 트랜잭션 안에서 한 번 더 본다(prepareTodayPlan 의 write).
   */
  if (await workingOutToday(user.id, dateOnly(appNow()))) return { ok: false as const, error: WORKING_OUT_ERROR };

  /* 오늘 체크인이 없으면 만들지 않고 누른 화면으로(2026-09-23 사용자분과 정함 — 까닭은 prepareTodayPlan) */
  const op = await prepareTodayPlan(user, formData);
  if (op.kind === 'noCheckin') redirect(op.back, RedirectType.replace);
  if (formData.get('reviewPartial') === '1' && op.notice && formData.get('confirmedPartial') !== op.notice.key) {
    return { ok: false as const, error: op.notice.reason, review: op.notice };
  }
  const saved = await runTxOp(op);
  if ('error' in saved) return { ok: false as const, error: saved.error };
  // 채팅이 실패해도 이미 저장한 직접 선택 일정은 성공이다. 코치의 재생성에서는 새 제안을 보내지 않는다.
  const review = saved.reviewGeneratedAt ?? saved.retireOffer;
  if (review) {
    await postWorkoutOffer(user, review).catch(() => {
      console.warn('[coach] workout offer skipped');
    });
  }
  /* 누른 화면으로 돌아간다 — 같은 주소라 기록(뒤로 가기)에 한 칸 더 쌓지 않는다 */
  redirect(op.back, RedirectType.replace);
}

/**
 * 아이폰 앱(native/src/app/training-today.tsx)의 일정 만들기 — 앱은 폼(FormData)을 못 보내 [이름, 값] 줄로 받아, 웹 폼(components/training-forms.tsx
 * PlanForm 의 자동 맞춤 · 상태 바뀜 띠의 remakeFieldsOf)이 보내는 것과 같은 칸으로 옮겨 같은 만들기(generateTodayPlan)를 탄다. 돌아갈 곳은 늘
 * '/training' — 끝나면 웹처럼 redirect 하고, 앱은 그 답을 '만들었어요'로 받아 다시 읽는다. 글자 아닌 줄은 버린다(검사는 generateTodayPlan 이 한다).
 */
export async function generateAppTodayPlan(fields: unknown) {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const formData = new FormData();
  if (Array.isArray(fields))
    for (const f of fields)
      if (Array.isArray(f) && typeof f[0] === 'string' && typeof f[1] === 'string' && f[0] !== 'returnTo')
        formData.append(f[0], f[1]);
  formData.set('returnTo', '/training');
  return generateTodayPlan(formData);
}

/* ─────────────────────────── 트레이닝 첫 설정(/training/setup) ─────────────────────────── */

/**
 * 트레이닝 첫 설정의 저장 — 경력 · 웨이트 횟수 · 하루 운동 시간 · [던지는 손](숨은 칸 모양, lib/training/setup-answers.ts)
 * 을 한 번에. 처음 가입한 사람은 이 저장이 트레이닝 탭의 잠금을 푼다 — 잠금은 trainingSetupAt 의 유무(lib/feature-locks.ts
 * featureLocks). 이미 마친 사람이 다시 와서 저장하면 값만 바뀌고 그 시각은 처음 것을 둔다.
 *
 * 검사는 화면과 같은 함수(checkTrainingAnswers) — 경력은 TRAINING_LEVELS 안, 횟수는 validateWorkoutBaseline, 분은
 * WORKOUT_MINUTES_CHOICES 안, 손은 있을 때만 THROWING_HANDS 안. 목록 밖의 값은 읽을 때 비워져 '골라 주세요'가 된다 —
 * 이 값들로 부하 기준선이 만들어지고 운동이 걸러지니 저장하면 안 된다.
 *
 * 던지는 손은 계정에 없을 때만 받고(화면도 그때만 묻는다), 있을 때는 건드리지 않는다 — 투구 기록 설정이 맡는 값이다.
 * 가진 장비는 2026-10-20 부터 묻지 않는다(프로그램 시작 · 오늘 운동 만들기 때 고름) — 저장된 값은 건드리지 않는다.
 *
 * field 는 막힌 칸 — 화면이 그 칸이 있는 화면으로 되돌아간다.
 */
export async function finishTrainingSetup(
  fields: [string, string][]
): Promise<{ ok: true } | { ok: false; error: string; field?: string }> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: '로그인이 필요해요.' };
  const form = formOfRows(fields);
  if (!form) {
    return { ok: false, error: '답이 올바르지 않아요. 새로고침한 뒤 다시 해 주세요.' };
  }
  const answers = readTrainingAnswers(form);
  const askHand = user.throwingHand == null;
  const bad = checkTrainingAnswers(answers, { askHand });
  if (bad) return { ok: false, ...bad };
  /* 가입 문진과 같은 검사 — 이 값으로 운동 부하의 기준선을 세운다(lib/baseline.ts) */
  const workout = validateWorkoutBaseline({
    baselineWorkoutFreq: answers.baselineWorkoutFreq ?? '',
  });
  if ('error' in workout) return { ok: false, ...workout };

  await prisma.user.update({
    where: { id: user.id },
    data: {
      trainingLevel: answers.trainingLevel,
      baselineWorkoutFreq: workout.value.baselineWorkoutFreq,
      dailyWorkoutMinutes: Number(answers.dailyWorkoutMinutes),
      ...(askHand && answers.throwingHand ? { throwingHand: answers.throwingHand } : {}),
      trainingSetupAt: user.trainingSetupAt ?? appNow(),
    },
  });

  revalidatePath('/training');
  revalidatePath('/today');
  /* 막대 · 탭의 트레이닝 잠금(흐림 · 자물쇠)이 걷혀야 한다 — 레이아웃이 내려보낸다 */
  revalidatePath('/', 'layout');
  return { ok: true };
}

/**
 * 아이폰 앱(native/src/app/setup/training.tsx)의 트레이닝 첫 설정을 열 때 — 웹 /training/setup(page.tsx)이 넘기는 것과 같은 값. 체중은
 * 넘기지 않는다(운동 소모 끼움은 2026-10-12 에 뺐다). 저장은 웹과 같은 finishTrainingSetup.
 */
export async function loadAppTrainingSetup(): Promise<
  | {
      ok: true;
      name: string;
      age: number | null;
      askHand: boolean;
      hasSetup: boolean;
      basicsDone: boolean;
      /* ownedEquipment · bodyOnly — 장비 질문을 아직 묻는 옛 앱(깔린 판)이 이 칸을 읽어서 남겨 둔다(2026-10-20 장비 질문을 뺌). 새 앱 · 서버는 안 읽는다 */
      initial: TrainingSetupAnswers & { ownedEquipment: string[]; bodyOnly: boolean };
    }
  | { ok: false; to: string }
> {
  allowFeature('training');
  const user = await getCurrentUser();
  if (!user) return { ok: false, to: '/login' };
  const hasSetup = !featureLocks(user).training;
  return {
    ok: true,
    name: user.nickname,
    age: ageOn(user.birthDate, toDateKey(appNow())),
    askHand: user.throwingHand == null,
    hasSetup,
    /* 다시 온 사람만 — 처음 온 사람은 탭이 잠겨 있어 프로그램을 한 적이 없다(웹 page.tsx 와 같다) */
    basicsDone: hasSetup ? await hasFinishedBasics(user.id) : false,
    initial: { ...answersOfUser(user), ownedEquipment: [], bodyOnly: false },
  };
}
