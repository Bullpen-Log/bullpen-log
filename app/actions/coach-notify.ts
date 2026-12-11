'use server';

/**
 * 코치 알림 시간 설정(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 3 · 4절) — 앱 'coach-notify.*' RPC(app/api/rpc/registry.ts).
 * - 시간 알림은 기존 '코치가 먼저 말 걸기'(우산)와 따로, 사용자가 켠 뒤에만. 켤 때 계정 시간대 하나를 확인받는다(앱이 이 기기 시간대를 보여 주고 함께 보낸다).
 * - 바꾸기는 허용 목록(lib/coach/notify-prefs.ts readNotifyPatch) — 모르는 칸 · 값이면 아무것도 바꾸지 않는다. 사용자 잠금(코치 대화 · AI 동의와 같은 잠금)
 *   안에서 읽고 바꾼 칸만 써서 다른 기기의 동시 바꾸기를 덮지 않는다. 저장한 뒤 그 사람의 아직 안 집힌 후보를 새 설정에 맞춘다(lib/coach/proactive-plan.ts).
 * - '이미 했음 · 오늘 건너뛰기'는 그날 김강단 시작 알림만 막는다 — 운동 완료를 써 넣지 않는다.
 * - 습관 시각 제안은 서버가 지금 기록으로 다시 셈한 값만 받는다(앱이 보낸 시각을 쓰지 않는다).
 * 앱 문구(오류)는 요청 언어로 — 한국어는 격식체. 생성 AI 를 부르지 않는다.
 */
import { revalidatePath } from 'next/cache';
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/dal';
import { coachPaid } from '@/lib/coach-access';
import { lockCoachChat } from '@/lib/coach/threads';
import { coachLocaleFor, requestAppLanguage } from '@/lib/coach/locale-server';
import type { CoachLocale } from '@/lib/coach/locale';
import { coachName } from '@/lib/coach/names';
import { applyNotifyPatch, notifyJson, readNotifyPatch, readNotifyPrefs, ROUGH_PUSH_V, type NotifyPrefs } from '@/lib/coach/notify-prefs';
import { NUDGE_KINDS_OF, type CoachNotifyView } from '@/lib/coach/notify-view';
import { ROUGH_START } from '@/lib/coach/proactive-copy';
import { localPartsOf } from '@/lib/coach/proactive-time';
import { readCoachStyle, strengthOf, type CoachStyle } from '@/lib/coach/style';
import { habitSuggestion, type HabitPick } from '@/lib/coach/habit';
import { habitSamples, nudgeShadow, planUser } from '@/lib/coach/proactive-plan';
import { REPLY_KIND, recordReply, type Db } from '@/lib/coach/nudge-ledger';
import { copyOf } from '@/lib/coach/server-copy';
import { isExpoToken } from '@/lib/notify-rules';
import { isTimeZone, DEFAULT_TIME_ZONE } from '@/lib/time-zone';

export type CoachNotifyError = 'invalid' | 'needs-tz' | 'needs-tough' | 'no-suggestion' | 'inactive';

/* 앱 문구(오류) — 언어마다. 'use server' 파일이라 내보내지 않는다 */
const ERROR_TEXT: Record<Exclude<CoachNotifyError, 'inactive'>, Record<CoachLocale, (kang: string) => string>> = {
  invalid: {
    ko: () => '지원하지 않는 설정입니다. 다시 선택해 주십시오.',
    en: () => 'That setting isn’t supported. Please choose again.',
    ja: () => 'サポートされていない設定です。もう一度選んでください。',
  },
  'needs-tz': {
    ko: () => '알림을 켜려면 시간대를 먼저 확인해 주십시오.',
    en: () => 'Confirm your time zone to turn on notifications.',
    ja: () => '通知をオンにするには、先にタイムゾーンを確認してください。',
  },
  'needs-tough': {
    ko: (kang) => `${kang}의 강한 표현을 켠 뒤에 사용할 수 있습니다.`,
    en: (kang) => `Turn on tough coaching for ${kang} to use this.`,
    ja: (kang) => `${kang}の強い口調をオンにすると使えます。`,
  },
  'no-suggestion': {
    ko: () => '지금은 제안할 운동 시각이 없습니다.',
    en: () => 'There’s no workout time to suggest right now.',
    ja: () => '今は提案できるトレーニング時刻がありません。',
  },
};
const errorText = (code: CoachNotifyError, locale: CoachLocale) => (code === 'inactive' ? copyOf('notStarted', locale) : ERROR_TEXT[code][locale](coachName('kang', locale).full));
const replyFailed: Record<CoachLocale, string> = {
  ko: '다시 눌러 주십시오.',
  en: 'Please tap again.',
  ja: 'もう一度タップしてください。',
};
/** '이미 했음 · 오늘 건너뛰기'는 김강단 시작 알림에만 있다 */
const replyKangOnly: Record<CoachLocale, (kang: string) => string> = {
  ko: (kang) => `${kang}의 시작 알림에서만 사용할 수 있습니다.`,
  en: (kang) => `This is only for ${kang}’s start reminders.`,
  ja: (kang) => `${kang}の開始通知でのみ使えます。`,
};

type User = Awaited<ReturnType<typeof requireUser>>;

/** 이 요청 기기의 시간대(앱 머리글 x-bp-tz · 웹 쿠키 bp-tz) — 켤 때 확인받을 값. 모르면 null */
function deviceTz(): string | null {
  try {
    const store = workUnitAsyncStorage.getStore() as unknown as
      | { headers?: { get?: (n: string) => string | null }; cookies?: { get?: (n: string) => { value: string } | undefined } }
      | undefined;
    const header = typeof store?.headers?.get === 'function' ? store.headers.get('x-bp-tz') : null;
    if (isTimeZone(header)) return header;
    const cookie = typeof store?.cookies?.get === 'function' ? store.cookies.get('bp-tz')?.value : undefined;
    const z = cookie ? decodeURIComponent(cookie) : null;
    return isTimeZone(z) ? z : null;
  } catch {
    return null;
  }
}

/** 코치 진행 중 · 유료 */
async function activeCoach(user: User): Promise<boolean> {
  if (!(await coachPaid(user))) return false;
  const p = await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { status: true } });
  return p?.status === 'active';
}

/** 그 사람의 오늘(계정 시간대 · 없으면 기기 · 없으면 한국) */
const todayOf = (prefs: NotifyPrefs, device: string | null, now: Date) => localPartsOf(now, prefs.tz ?? device ?? DEFAULT_TIME_ZONE).date;

/** 습관 시각 제안 — 계정 시간대를 확인한 뒤에만(최근 6주의 마친 정규 운동 시작 시각) */
async function habitOf(db: Db, userId: string, prefs: NotifyPrefs, today: string): Promise<HabitPick | null> {
  if (!prefs.tz) return null;
  return habitSuggestion(await habitSamples(db, userId, prefs.tz, today), prefs.tz, today, prefs.start, prefs.habit);
}

async function viewOf(userId: string, locale: CoachLocale, device: string | null, now: Date): Promise<CoachNotifyView> {
  const [prof, devices] = await Promise.all([
    prisma.coachProfile.findUnique({ where: { userId }, select: { nudges: true, notify: true, style: true } }),
    prisma.pushDevice.findMany({ where: { userId, app: 'sinker' }, select: { token: true } }),
  ]);
  const prefs = readNotifyPrefs(prof?.notify);
  const style: CoachStyle = readCoachStyle(prof?.style);
  const today = todayOf(prefs, device, now);
  const [habit, reply] = await Promise.all([
    habitOf(prisma, userId, prefs, today),
    prisma.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey: `${REPLY_KIND}:${today}` } }, select: { reason: true } }),
  ]);
  return {
    nudges: prof?.nudges ?? true,
    on: prefs.on,
    tz: prefs.tz,
    deviceTz: device,
    locale,
    quiet: { ...prefs.quiet },
    mode: prefs.mode,
    pausedUntil: prefs.pausedUntil,
    weekly: { ...prefs.weekly },
    start: [...prefs.start],
    evening: prefs.evening,
    preview: prefs.preview,
    roughPush: prefs.roughPush !== null && prefs.roughPush.v === ROUGH_PUSH_V,
    roughAvailable: strengthOf(style) === 'tough',
    roughAckV: ROUGH_PUSH_V,
    roughSample: ROUGH_START[locale],
    habit,
    hasPush: devices.some((d) => isExpoToken(d.token)),
    coach: style.coach,
    kinds: [...NUDGE_KINDS_OF[style.coach]],
    todayReply: reply?.reason === 'done' || reply?.reason === 'skip' ? reply.reason : null,
    today,
  };
}

/** 앱 언어를 계정에 남긴다(앱 밖 알림 글의 언어) — 남긴 값과 다를 때만, 사용자 잠금 안에서 다시 읽고 그 칸만 */
async function keepLocale(userId: string): Promise<void> {
  const app = requestAppLanguage();
  if (!app) return;
  const saved = await prisma.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
  if (!saved || readNotifyPrefs(saved.notify).locale === app) return;
  await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, userId);
    const p = await tx.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
    if (!p) return;
    const prefs = readNotifyPrefs(p.notify);
    if (prefs.locale === app) return;
    await tx.coachProfile.update({ where: { userId }, data: { notify: notifyJson({ ...prefs, locale: app }) } });
  });
}

export async function loadCoachNotify(): Promise<{ ok: true; view: CoachNotifyView } | { ok: false; error: string }> {
  const user = await requireUser();
  const locale = await coachLocaleFor(user.id);
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', locale) };
  await keepLocale(user.id).catch(() => undefined);
  return { ok: true, view: await viewOf(user.id, locale, deviceTz(), new Date()) };
}

/**
 * 바꾸기 하나 — 저장된 값을 돌려준다(앱은 이 값을 그린다). 켜기는 확인한 시간대가 있어야(needs-tz), 거친 알림 문구는 지금 김강단 강한 표현이 켜져 있어야
 * (needs-tough), 습관 시각 제안은 지금 기록으로 제안이 있어야(no-suggestion). 저장 뒤 아직 안 집힌 후보를 새 설정에 맞춘다(실패해도 저장은 그대로).
 */
export async function setCoachNotify(patch: unknown): Promise<{ ok: true; view: CoachNotifyView } | { ok: false; error: string; code: CoachNotifyError }> {
  const user = await requireUser();
  const locale = await coachLocaleFor(user.id);
  if (!(await activeCoach(user))) return { ok: false, error: errorText('inactive', locale), code: 'inactive' };
  const p = readNotifyPatch(patch);
  if (!p) return { ok: false, error: errorText('invalid', locale), code: 'invalid' };
  const device = deviceTz();
  const now = new Date();
  /* 습관 제안은 잠금 밖에서 셈한다(기록 읽기 — 잠금을 오래 쥐지 않게). 잠금 안에서 같은 열쇠인지 다시 본다 */
  let habitPick: HabitPick | null = null;
  if (p.habit) {
    const before = readNotifyPrefs((await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { notify: true } }))?.notify);
    habitPick = await habitOf(prisma, user.id, before, todayOf(before, device, now));
  }
  const app = requestAppLanguage();
  const r = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    const prof = await tx.coachProfile.findUnique({ where: { userId: user.id }, select: { notify: true, style: true } });
    if (!prof) return { ok: false as const, code: 'inactive' as const };
    const prefs = readNotifyPrefs(prof.notify);
    /* 제안을 본 뒤 그새 다른 기기가 받았거나 넘겼으면 이 제안은 끝난 것 */
    const pick = habitPick && !prefs.habit.taken.includes(habitPick.key) && !prefs.habit.dismissed.includes(habitPick.key) ? habitPick : null;
    const tz = p.tz ?? prefs.tz ?? device ?? DEFAULT_TIME_ZONE;
    const applied = applyNotifyPatch(prefs, p, {
      today: localPartsOf(now, tz).date,
      toughOn: strengthOf(readCoachStyle(prof.style)) === 'tough',
      now: now.toISOString(),
      habitPick: pick,
    });
    if (!applied.ok) return { ok: false as const, code: applied.error };
    const next: NotifyPrefs = app ? { ...applied.prefs, locale: app } : applied.prefs;
    await tx.coachProfile.update({ where: { userId: user.id }, data: { notify: notifyJson(next) } });
    return { ok: true as const };
  });
  if (!r.ok) return { ok: false, error: errorText(r.code, locale), code: r.code };
  /* 아직 안 집힌 후보를 새 설정에 맞춘다 — 저장은 이미 됐으니 실패해도 막지 않는다(크론 · 보내기 직전 확인이 뒤에 다시 본다) */
  await planUser(prisma, user.id, now, { mode: 'replan', shadow: nudgeShadow() }).catch((e) =>
    console.error('[coach notify replan]', e instanceof Error ? e.message : 'unknown')
  );
  revalidatePath('/coach');
  return { ok: true, view: await viewOf(user.id, locale, device, now) };
}

/**
 * '이미 했음'(done) · '오늘 건너뛰기'(skip) — 그날(계정 시간대) 김강단 시작 알림을 막는다. 운동 완료 · 기록을 써 넣지 않는다.
 * 같은 날 다시 누르면 답만 바꾼다(보낸 알림이 아니라 상한에 안 센다). 지금 코치가 김강단일 때만(다른 코치에는 시작 알림이 없다).
 */
export async function replyCoachNudge(kind: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const locale = await coachLocaleFor(user.id);
  if (kind !== 'done' && kind !== 'skip') return { ok: false, error: replyFailed[locale] };
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', locale) };
  const device = deviceTz();
  const now = new Date();
  const done = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    const prof = await tx.coachProfile.findUnique({ where: { userId: user.id }, select: { notify: true, style: true } });
    const coach = readCoachStyle(prof?.style).coach;
    if (coach !== 'kang') return false;
    const prefs = readNotifyPrefs(prof?.notify);
    const tz = prefs.tz ?? device ?? DEFAULT_TIME_ZONE;
    await recordReply(tx, { userId: user.id, coach, localDate: localPartsOf(now, tz).date, timeZone: tz, reason: kind, now });
    return true;
  });
  if (!done) return { ok: false, error: replyKangOnly[locale](coachName('kang', locale).full) };
  revalidatePath('/coach');
  return { ok: true };
}
