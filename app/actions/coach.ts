'use server';

import { slotsKey } from '@/lib/coach/tools';
import { copyOf } from '@/lib/coach/server-copy';
import { coachLocaleFor } from '@/lib/coach/locale-server';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/dal';
import { prisma } from '@/lib/prisma';
import { syncTodayPlan } from '@/lib/coach/today-sync';
import { appNow } from '@/lib/clock';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { coachPaid } from '@/lib/coach-access';
import { ageOn, CONSENT_MIN_AGE } from '@/lib/analysis-consent';
import { HEALTH_CONSENT, HEALTH_PURPOSE } from '@/lib/health-consent';
import { healthConsentFor } from '@/lib/analysis-consent-store';
import { activeProgram } from '@/lib/program/load';
import { parseProgram, PROGRAMS } from '@/lib/program/program';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { planWeek, suggestProgram, weekdayOf, type DaySlot } from '@/lib/coach/week';
import { currentCoachWeek, saveWeek, weekInputOf } from '@/lib/coach/refresh';
import { startProgram } from '@/app/actions/program';
import { slotStateOf } from '@/lib/coach/status';
import { applyAdjust, readAdjust } from '@/lib/coach/adjust';
import { coachSlotOf, coachWeekBase } from '@/lib/coach/today';
import { buildReview, linkedReviewWeek, reviewWeekOf, type WeekReview } from '@/lib/coach/review';
import { weekGrowthOf, type CoachRecordsUser } from '@/lib/coach/records';
import { zonedFormat } from '@/lib/time-zone';
import { readFrozenPlan } from '@/lib/workout/session-plan';
import { visibleExercises } from '@/lib/library-cache';
import { movementKeyOf } from '@/lib/engine/exercise-class';
import { loadTrainingDone } from '@/lib/training-week';
import { COACH_STEPS, WEEKDAY_LABELS, mergeStep, savedOf, slotLine, type CoachSaved, type CoachStep } from '@/lib/coach/answers';
import { FOLLOWUP_NEXT, followupAskOf, followupLine, readFollowupWhy, type FollowupAnswer, type FollowupWhy } from '@/lib/coach/followup';
import { askWeekStart, mergePicks, prefillPicks, readWeekPicks, weekAskFor, withWeekAsk } from '@/lib/coach/week-ask';
import { isOutingTitle } from '@/lib/calendar-event';

/**
 * 코치 시작 흐름(앱, docs/designs/ai-coach.md 10-4) — 관문(유료 · 만 14세 · 건강정보 동의) → 질문(화면마다 저장) → 첫 주 미리보기 → 시작.
 * 운동 목록은 짜지 않는다 — 한 주 틀만(lib/coach/week.ts). 그날 운동은 기존 엔진이 만든다(R2).
 * 출시 전 베타에는 모듈째 잠긴다(lib/release-ops.ts 'coach' = /coach 와 같은 'analysis') — 그래서 밝힘 줄(allowFeature)을 두지 않는다.
 */

type Gate = 'free' | 'age' | 'consent' | 'ready';

async function gateOf(user: Awaited<ReturnType<typeof requireUser>>): Promise<{ gate: Gate; healthOk: boolean }> {
  if (!(await coachPaid(user))) return { gate: 'free', healthOk: false };
  const age = ageOn(user.birthDate, appNow());
  /* 만 14세 미만에게 AI 코치는 열지 않는다(U21). 생년월일을 모르면 묻는 대신 막는다 — 나이가 계획(성장기)에 들어가서 */
  if (age == null || age < CONSENT_MIN_AGE) return { gate: 'age', healthOk: false };
  const healthOk = (await healthConsentFor(user.id)).valid;
  return { gate: healthOk ? 'ready' : 'consent', healthOk };
}

/** 첫 화면 — 관문 · 지금 상태 · 저장된 답 · 확인할 내 정보 · 건강정보 동의 문서 */
export async function loadCoachStart() {
  const user = await requireUser();
  const [{ gate }, profile, program] = await Promise.all([
    gateOf(user),
    prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { status: true, answers: true } }),
    activeProgram(user.id),
  ]);
  const plan = program ? parseProgram(program.programKey) : null;
  return {
    ok: true as const,
    gate,
    status: (profile?.status ?? 'none') as 'none' | 'draft' | 'active' | 'paused',
    answers: savedOf(profile?.answers),
    info: {
      age: ageOn(user.birthDate, appNow()),
      heightCm: user.heightCm,
      weightKg: user.weightKg,
      hand: user.throwingHand,
      level: user.trainingLevel,
      equipment: user.ownedEquipment,
      minutes: user.dailyWorkoutMinutes,
      program: plan ? { name: plan.def.name, perWeek: plan.perWeek } : null,
    },
    health: HEALTH_CONSENT,
  };
}

/** 건강정보 동의(그 자리 동의, U15) — 코치 시작 화면에서 */
export async function agreeHealthConsent(version: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (version !== HEALTH_CONSENT.version) return { error: copyOf('consentChanged', await coachLocaleFor(user.id)) };
  const age = ageOn(user.birthDate, appNow());
  if (age != null && age < CONSENT_MIN_AGE) return { error: copyOf('guardianNeeded', await coachLocaleFor(user.id)) };
  if ((await healthConsentFor(user.id)).valid) return { ok: true };
  await prisma.analysisConsent.create({ data: { userId: user.id, version: HEALTH_CONSENT.version, source: 'first_use', purpose: HEALTH_PURPOSE } });
  return { ok: true };
}

export async function saveCoachAnswer(step: unknown, value: unknown): Promise<{ ok: true; answers: CoachSaved } | { error: string }> {
  const user = await requireUser();
  const { gate, healthOk } = await gateOf(user);
  if (gate === 'free' || gate === 'age') return { error: copyOf('cannotStart', await coachLocaleFor(user.id)) };
  if (!(COACH_STEPS as readonly unknown[]).includes(step) || !value || typeof value !== 'object') return { error: copyOf('chooseAnswerAgain', await coachLocaleFor(user.id)) };
  const prev = await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { answers: true, status: true } });
  const next = mergeStep(savedOf(prev?.answers), step as CoachStep, value as Record<string, unknown>, healthOk);
  if (!next) return { error: copyOf('chooseAnswerAgain', await coachLocaleFor(user.id)) };
  await prisma.coachProfile.upsert({
    where: { userId: user.id },
    create: { userId: user.id, answers: next, status: 'draft' },
    update: { answers: next },
  });
  return { ok: true, answers: next };
}

const programPick = (user: Awaited<ReturnType<typeof requireUser>>, saved: CoachSaved, hasProgram: boolean) => {
  /* 피할 동작이 있으면 프로그램을 권하지 않는다 — 프로그램은 제 운동을 그대로 해서(머리 위 프레스 · 점프 · 큰 하체) */
  if (hasProgram || saved.limits?.length) return null;
  const pick = suggestProgram({
    age: ageOn(user.birthDate, appNow()),
    level: user.trainingLevel,
    ownedEquipment: user.ownedEquipment,
    basicsDone: false,
    priority: saved.priority ?? null,
    trainingDays: saved.days?.length ?? 0,
  });
  const def = pick ? PROGRAMS.find((p) => p.id === pick.id) : null;
  return pick && def ? { ...pick, name: def.name, why: def.why ?? null } : null;
};

/** 첫 주 미리보기 — 저장하지 않는다. 프로그램이 없으면 제안 하나(U26), 미리보기는 '프로그램 없이' 짠 주와 '프로그램으로' 짠 주 둘 */
export async function previewCoachWeek() {
  const user = await requireUser();
  const { gate, healthOk } = await gateOf(user);
  if (gate === 'free' || gate === 'age') return { error: copyOf('cannotStart', await coachLocaleFor(user.id)) } as const;
  const profile = await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { answers: true } });
  const saved = savedOf(profile?.answers);
  if (!saved.days?.length) return { error: copyOf('pickDaysFirst', await coachLocaleFor(user.id)) } as const;
  const input = await weekInputOf(user, saved, healthOk);
  const suggested = programPick(user, saved, input.program != null);
  return {
    ok: true as const,
    weekStart: input.weekStart,
    week: planWeek(input),
    hasProgram: input.program != null,
    suggested,
    withProgram: suggested ? planWeek({ ...input, program: { perWeek: suggested.perWeek } }) : null,
  };
}

/** 시작 — 관문을 다시 보고, 고르면 제안 프로그램을 시작하고, 이번 주 틀을 저장한다. 다시 시작(답 고치기)이면 지난 날은 그대로 */
export async function startCoach(input: { program?: unknown }): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  const { gate, healthOk } = await gateOf(user);
  if (gate !== 'ready') return { error: gate === 'consent' ? copyOf('healthConsentNeeded', await coachLocaleFor(user.id)) : copyOf('cannotStart', await coachLocaleFor(user.id)) };
  const profile = await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { answers: true, status: true } });
  const saved = savedOf(profile?.answers);
  if (!saved.days?.length) return { error: copyOf('pickDaysFirst', await coachLocaleFor(user.id)) };
  let week = await weekInputOf(user, saved, healthOk);
  if (input?.program === true && week.program == null) {
    const pick = programPick(user, saved, false);
    if (!pick) return { error: copyOf('noProgramFit', await coachLocaleFor(user.id)) };
    const started = await startProgram({ programId: pick.id, perWeek: pick.perWeek });
    if ('error' in started) return { error: started.error };
    week = { ...week, program: { perWeek: pick.perWeek } };
  }
  await saveWeek(user.id, week, { restart: true });
  if (profile?.status !== 'active')
    await prisma.coachProfile.update({ where: { userId: user.id }, data: { status: 'active', startedAt: new Date() } });
  revalidatePath('/coach');
  return { ok: true };
}

/**
 * 이번 주 틀(코치 탭 · PC 읽기) + 칸 상태 · 오늘 체크인 했나. 열 때마다 지금 상태로 맞춘다(lib/coach/refresh.ts — 새 주면 짓고, 달력 · 체크인 ·
 * 통증이 바뀌었으면 고치지 않은 날만 다시 맞춘다). 건강 동의를 거둔 뒤에도 코치는 이어 간다 — 통증 · 피할 동작만 안 읽는다.
 * reviewWeek(선택) — 주간 알림이 연 그 주(월요일). review.ts linkedReviewWeek 를 지나면 창과 [확인]에 상관없이 이 계정의 그 주 리뷰를 싣는다
 * (2026-12-11 최종 검수: 수요일에 온 알림이 약속한 리뷰를 못 열었다). 값이 없거나 이상하거나 그 주 줄이 없으면 원래 창 그대로. 옛 앱은 안 넘긴다.
 */
export async function loadCoachWeek(reviewWeek?: unknown) {
  const user = await requireUser();
  if (!(await coachPaid(user))) return { ok: true as const, week: null, states: null, checkedIn: false, review: null };
  const now = appNow();
  const today = toDateKey(now);
  const hour = Number(zonedFormat('en-US', { hour: 'numeric', hourCycle: 'h23' }).format(now));
  const weekStart = shiftDateKey(today, -weekdayOf(today));
  const [{ active, slots: week }, checkin, done] = await Promise.all([
    currentCoachWeek(user),
    prisma.dailyCheckin.findFirst({ where: { userId: user.id, date: dbDate(today) }, select: { id: true } }),
    loadTrainingDone(user.id, weekStart, shiftDateKey(weekStart, 6)),
  ]);
  return {
    ok: true as const,
    today,
    weekStart,
    week,
    states: week ? week.map((s) => slotStateOf(s, done[s.date], today)) : null,
    checkedIn: checkin != null,
    review: active ? await reviewFor(user, today, hour, linkedReviewWeek(reviewWeek, today)) : null,
    followup: active ? await followupFor(user.id, today, week, done) : null,
    weekAsk: active ? await weekAskOf(user.id, today, hour) : null,
  };
}

/**
 * 주마다 일정 묻기(lib/coach/week-ask.ts) — 물을 주(일요일 18시부터는 다음 주) · 이미 답했나 · 미리 채울 값(지난주 답 → 달력 경기 · 되풀이 팀 훈련).
 * from = 이 요일부터 고를 수 있다(이번 주면 오늘, 다음 주면 월요일).
 */
async function weekAskOf(userId: string, today: string, hour: number) {
  const weekStart = askWeekStart(today, hour);
  const [profile, events] = await Promise.all([
    prisma.coachProfile.findUnique({ where: { userId }, select: { answers: true } }),
    prisma.calendarEvent.findMany({ where: { userId, date: { gte: dbDate(weekStart), lte: dbDate(shiftDateKey(weekStart, 6)) } }, select: { date: true, title: true } }),
  ]);
  const saved = savedOf(profile?.answers);
  const games = events.filter((e) => isOutingTitle(e.title)).map((e) => weekdayOf(keyOfDbDate(e.date)));
  return {
    weekStart,
    next: weekStart > today,
    answered: weekAskFor(saved.weekAsks, weekStart) != null,
    from: weekStart > today ? 0 : weekdayOf(today),
    ...prefillPicks(saved.weekAsks, weekStart, { games, teamDays: saved.teamDays ?? [] }),
  };
}

/**
 * 주마다 일정 묻기의 답 — 이번 주 · 다음 주만. 'skip' 은 그 주를 건너뛰기(다시 안 묻고 짐작으로 짠다). 이번 주 답이면 고치지 않은 날을 곧바로 다시 맞춘다
 * (지문이 달라진다 — currentCoachWeek). 다음 주 답은 월요일에 그 주 틀을 처음 지을 때 읽힌다.
 */
export async function answerCoachWeekAsk(weekStart: unknown, raw: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (!(await coachPaid(user))) return { error: copyOf('coachUnavailable', await coachLocaleFor(user.id)) };
  const today = toDateKey(appNow());
  const thisWeek = shiftDateKey(today, -weekdayOf(today));
  const picks = raw === 'skip' ? {} : readWeekPicks(raw);
  if (!picks || (weekStart !== thisWeek && weekStart !== shiftDateKey(thisWeek, 7))) return { error: copyOf('chooseAgain', await coachLocaleFor(user.id)) };
  const profile = await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { status: true, answers: true } });
  if (profile?.status !== 'active') return { error: copyOf('notStarted', await coachLocaleFor(user.id)) };
  const saved = savedOf(profile.answers);
  const old = weekAskFor(saved.weekAsks, weekStart);
  const merged = mergePicks(old && !old.skipped ? old.picks : null, picks, weekStart === thisWeek ? weekdayOf(today) : 0);
  const weekAsks = withWeekAsk(saved.weekAsks, { weekStart, picks: merged, ...(raw === 'skip' ? { skipped: true as const } : {}) });
  await prisma.coachProfile.update({ where: { userId: user.id }, data: { answers: { ...saved, weekAsks } as object } });
  if (weekStart === thisWeek) await currentCoachWeek(user);
  revalidatePath('/coach');
  return { ok: true };
}

/** 어제 이어보기(lib/coach/followup.ts) — 어제 칸이 이번 주면 이미 읽은 것으로, 월요일이면 지난주 틀 · 기록을 읽는다 */
async function followupFor(userId: string, today: string, week: DaySlot[] | null, done: Awaited<ReturnType<typeof loadTrainingDone>>) {
  const yesterday = shiftDateKey(today, -1);
  let slot = week?.find((s) => s.date === yesterday);
  let dayDone = done[yesterday];
  if (!slot) {
    const row = await prisma.coachWeek.findUnique({
      where: { userId_weekStart: { userId, weekStart: dbDate(shiftDateKey(yesterday, -weekdayOf(yesterday))) } },
      select: { slots: true },
    });
    slot = (row?.slots as unknown as DaySlot[] | undefined)?.find((s) => s.date === yesterday);
    if (slot) dayDone = (await loadTrainingDone(userId, yesterday, yesterday))[yesterday];
  }
  const ask = followupAskOf(slot, dayDone);
  return ask ? { ...ask, line: followupLine(ask, WEEKDAY_LABELS[weekdayOf(yesterday)]) } : null;
}

/**
 * 어제 이어보기 답 — 어제 칸에만 한 번. '아팠어요'는 건강정보라 건강 동의가 없으면 까닭은 남기지 않는다('skip' 으로). 다음 걸음 글은 고른 답 그대로 돌려준다.
 * ponytail: 칸 JSON 을 읽고 고쳐 쓴다(잠금 없음) — 한 사람이 같은 칸을 동시에 고칠 일만 걱정, 겹치면 나중 것이 이긴다. 여럿이 쓰게 되면 조건부 갱신으로
 */
export async function answerCoachFollowup(date: unknown, why: unknown): Promise<{ ok: true; next: (typeof FOLLOWUP_NEXT)[FollowupWhy] | null } | { error: string }> {
  const user = await requireUser();
  if (!(await coachPaid(user))) return { error: copyOf('coachUnavailable', await coachLocaleFor(user.id)) };
  const answer = readFollowupWhy(why);
  const yesterday = shiftDateKey(toDateKey(appNow()), -1);
  if (!answer || date !== yesterday) return { error: copyOf('chooseAgain', await coachLocaleFor(user.id)) };
  const weekStart = dbDate(shiftDateKey(yesterday, -weekdayOf(yesterday)));
  const [row, consent] = await Promise.all([
    prisma.coachWeek.findUnique({ where: { userId_weekStart: { userId: user.id, weekStart } }, select: { slots: true } }),
    healthConsentFor(user.id),
  ]);
  if (!row || !(row.slots as unknown as DaySlot[]).some((s) => s.date === yesterday)) return { error: copyOf('noYesterday', await coachLocaleFor(user.id)) };
  const kept: FollowupAnswer = answer === 'pain' && !consent.valid ? 'skip' : answer;
  const slots = (row.slots as unknown as DaySlot[]).map((s) => (s.date === yesterday ? { ...s, followup: { why: kept, at: new Date().toISOString() } } : s));
  await prisma.coachWeek.update({ where: { userId_weekStart: { userId: user.id, weekStart } }, data: { slots: slots as unknown as object } });
  return { ok: true, next: answer === 'skip' ? null : FOLLOWUP_NEXT[answer] };
}

/** 알림이 연 주가 있으면 그 주(없으면 창의 주), 그 주 줄이 없으면 창 그대로 */
async function reviewFor(user: CoachRecordsUser, today: string, hour: number, linked: string | null): Promise<WeekReview | null> {
  return (linked ? await reviewOf(user, today, linked, true) : null) ?? (await reviewOf(user, today, reviewWeekOf(today, hour), false));
}

/**
 * 주간 리뷰(U37) — 일요일 18시 ~ 월요일, [확인] 전까지. 칸 상태는 기록에서, 힘듦 · 불편 동작은 그날 기록 줄에서(불편은 건강 동의가 있을 때만).
 * linked = 알림을 눌러 그 주를 열었다 — [확인]한 주도 보인다(선수가 일부러 연 것). 글은 앱 언어(2026-12-11).
 */
async function reviewOf(user: CoachRecordsUser, today: string, ws: string | null, linked: boolean): Promise<WeekReview | null> {
  const userId = user.id;
  if (!ws) return null;
  const end = shiftDateKey(ws, 6);
  const row = await prisma.coachWeek.findUnique({ where: { userId_weekStart: { userId, weekStart: dbDate(ws) } }, select: { slots: true, reviewAckAt: true } });
  if (!row || (row.reviewAckAt && !linked)) return null;
  const slots = row.slots as unknown as DaySlot[];
  const [done, notes, consent, growth] = await Promise.all([
    loadTrainingDone(userId, ws, end),
    prisma.dailyTrainingNote.findMany({ where: { userId, date: { gte: dbDate(ws), lte: dbDate(end) } }, select: { date: true, intensity: true, discomfort: true } }),
    healthConsentFor(userId),
    weekGrowthOf(user, ws).catch(() => null),
  ]);
  const efforts: Record<string, number> = {};
  const discomfort: Record<string, string[]> = {};
  for (const n of notes) {
    const d = keyOfDbDate(n.date);
    efforts[d] = n.intensity;
    if (consent.valid && Array.isArray(n.discomfort))
      discomfort[d] = (n.discomfort as { id?: unknown; move?: unknown }[]).map((x) => String(x.move ?? x.id ?? '')).filter(Boolean);
  }
  return buildReview({ weekStart: ws, slots, states: slots.map((s) => slotStateOf(s, done[s.date], today)), efforts, discomfort, growth, locale: await coachLocaleFor(userId) });
}

/** 주간 리뷰 [확인] — 그 주 카드를 접는다 */
export async function ackWeeklyReview(weekStart: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (typeof weekStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return { error: copyOf('tapAgain', await coachLocaleFor(user.id)) };
  await prisma.coachWeek.updateMany({ where: { userId: user.id, weekStart: dbDate(weekStart), reviewAckAt: null }, data: { reviewAckAt: new Date() } });
  revalidatePath('/coach');
  return { ok: true };
}

/* ─────────── 조정 단추(10-5 U35) — 미리보기 → 적용. 미리본 그 틀일 때만 적용(그새 바뀌었으면 다시 미리보기) ─────────── */



export async function previewCoachAdjust(raw: unknown) {
  const user = await requireUser();
  if (!(await coachPaid(user))) return { error: copyOf('coachUnavailable', await coachLocaleFor(user.id)) } as const;
  const adj = readAdjust(raw);
  if (!adj) return { error: copyOf('chooseAgain', await coachLocaleFor(user.id)) } as const;
  const { slots, locked } = await coachWeekBase(user.id);
  if (!slots) return { error: copyOf('noWeek', await coachLocaleFor(user.id)) } as const;
  const r = applyAdjust(slots, adj, locked, await coachLocaleFor(user.id));
  if ('error' in r) return { error: r.error } as const;
  return {
    ok: true as const,
    token: slotsKey(slots),
    changed: r.changed.map((date) => ({
      date,
      before: slotLine(slots.find((s) => s.date === date)!),
      after: slotLine(r.week.find((s) => s.date === date)!),
    })),
  };
}

export async function applyCoachAdjust(raw: unknown, token: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (!(await coachPaid(user))) return { error: copyOf('coachUnavailable', await coachLocaleFor(user.id)) };
  const adj = readAdjust(raw);
  if (!adj) return { error: copyOf('chooseAgain', await coachLocaleFor(user.id)) };
  const { today, weekStart, slots, locked } = await coachWeekBase(user.id);
  if (!slots) return { error: copyOf('noWeek', await coachLocaleFor(user.id)) };
  if (token !== slotsKey(slots)) return { error: copyOf('weekChanged', await coachLocaleFor(user.id)) };
  const r = applyAdjust(slots, adj, locked, await coachLocaleFor(user.id));
  if ('error' in r) return { error: r.error };
  /* ponytail: 토큰 확인과 저장 사이가 아주 짧아 한 사람의 겹친 요청만 걱정 — 잠금 없이 둔다, 여럿이 같은 틀을 고치게 되면 조건부 갱신으로 */
  await prisma.coachWeek.update({ where: { userId_weekStart: { userId: user.id, weekStart } }, data: { slots: r.week as unknown as object, generatedAt: new Date() } });
  await syncTodayPlan(user.id, r.week, today, r.changed);
  revalidatePath('/coach');
  return { ok: true };
}


/** 트레이닝 운동 화면의 코치 한 줄(하루의 주인 U38) — 코치 진행 중일 때만. 사용자가 그날을 가져갔으면 owner 'user' */
export async function loadCoachToday() {
  const user = await requireUser();
  const slot = await coachSlotOf(user, toDateKey(appNow()));
  if (!slot) return { ok: true as const, coach: null };
  return {
    ok: true as const,
    coach: { line: slotLine(slot), owner: slot.owner, work: slot.items.some((x) => x.kind === 'train' || x.kind === 'program') },
  };
}

/** 코치 메인 [오늘 다시 코치에게] — 사용자가 가져간 오늘을 코치에게 돌려준다. 그날 이미 만든 운동은 그대로(다시 만들면 코치 시간) */
export async function takeBackToday(): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  if (!(await coachPaid(user))) return { error: copyOf('coachUnavailable', await coachLocaleFor(user.id)) };
  const today = toDateKey(appNow());
  const weekStart = dbDate(shiftDateKey(today, -weekdayOf(today)));
  const row = await prisma.coachWeek.findUnique({ where: { userId_weekStart: { userId: user.id, weekStart } }, select: { slots: true } });
  if (!row) return { error: copyOf('noWeek', await coachLocaleFor(user.id)) };
  const slots = (row.slots as unknown as DaySlot[]).map((s) => (s.date === today ? { ...s, owner: 'coach' as const } : s));
  await prisma.coachWeek.update({ where: { userId_weekStart: { userId: user.id, weekStart } }, data: { slots: slots as unknown as object } });
  revalidatePath('/coach');
  return { ok: true };
}

/* ─────────── 되먹임(10-5 U36) — 운동 끝 '불편했던 동작'. 건강정보라 코치 진행 중 · 건강 동의가 있을 때만 묻고 저장한다 ─────────── */

type Discomfort = { id: string; move: string | null };

async function discomfortSession(user: Awaited<ReturnType<typeof requireUser>>, sessionId: unknown) {
  if (typeof sessionId !== 'string' || !sessionId) return null;
  const [profile, session, consent, done] = await Promise.all([
    prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { status: true } }),
    prisma.trainingSession.findFirst({ where: { id: sessionId, userId: user.id }, select: { date: true, plan: true } }),
    healthConsentFor(user.id),
    prisma.userExerciseSet.findMany({ where: { sessionId, userId: user.id }, select: { exerciseId: true }, distinct: ['exerciseId'] }),
  ]);
  if (profile?.status !== 'active' || !session || !consent.valid || !(await coachPaid(user))) return null;
  const plan = readFrozenPlan(session.plan);
  if (!plan) return null;
  /* 세트를 남긴 운동만 묻는다 — 하지 않은 운동까지 늘어놓았다(2026-12-08 점검) */
  const did = new Set(done.map((x) => x.exerciseId));
  const items = [...new Map(plan.exercises.filter((e) => did.has(e.id)).map((e) => [e.id, { id: e.id, name: e.title }])).values()];
  return { date: session.date, items };
}

/** 운동 끝 화면 — 물을까(아니면 ask false) · 그 판의 운동 · 이미 고른 것 */
export async function loadDiscomfortAsk(sessionId: unknown) {
  const user = await requireUser();
  const s = await discomfortSession(user, sessionId);
  if (!s) return { ok: true as const, ask: false, items: [] as { id: string; name: string }[], chosen: [] as string[] };
  const note = await prisma.dailyTrainingNote.findUnique({ where: { userId_date: { userId: user.id, date: s.date } }, select: { discomfort: true } });
  const chosen = Array.isArray(note?.discomfort) ? (note.discomfort as Discomfort[]).map((x) => x.id) : [];
  return { ok: true as const, ask: s.items.length > 0, items: s.items, chosen };
}

/** 고른 불편 동작 저장(없음 = 빈 목록) — 그날 힘듦 기록 줄에 붙인다. 움직임 열쇠로 다음 운동에서 같은 동작을 뒤로 미룬다(training-setup.ts) */
export async function saveDiscomfort(sessionId: unknown, ids: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser();
  const s = await discomfortSession(user, sessionId);
  if (!s) return { error: copyOf('cannotSaveNow', await coachLocaleFor(user.id)) };
  if (!Array.isArray(ids) || ids.length > 30 || !ids.every((x) => typeof x === 'string' && s.items.some((i) => i.id === x)))
    return { error: copyOf('pickTodayWorkout', await coachLocaleFor(user.id)) };
  const lib = new Map((await visibleExercises()).map((e) => [e.id, e]));
  const list: Discomfort[] = [...new Set(ids as string[])].map((id) => {
    const ex = lib.get(id);
    return { id, move: ex ? movementKeyOf(ex) : null };
  });
  const done = await prisma.dailyTrainingNote.updateMany({ where: { userId: user.id, date: s.date }, data: { discomfort: list } });
  if (done.count === 0) return { error: copyOf('pickEffortFirst', await coachLocaleFor(user.id)) };
  return { ok: true };
}
