'use server';

import { randomUUID } from 'node:crypto';
import { itemView, editItem } from '@/lib/coach/delegation';

/**
 * 코치 알림 시간 설정(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 3 · 4절) — 앱 'coach-notify.*' RPC(app/api/rpc/registry.ts).
 * - 시간 알림은 기존 '코치가 먼저 말 걸기'(우산)와 따로, 사용자가 켠 뒤에만. 켤 때 계정 시간대 하나를 확인받는다(앱이 이 기기 시간대를 보여 주고 함께 보낸다).
 * - 바꾸기는 허용 목록(lib/coach/notify-prefs.ts readNotifyPatch) — 모르는 칸 · 값이면 아무것도 바꾸지 않는다. 사용자 잠금(코치 대화 · AI 동의와 같은 잠금)
 *   안에서 읽고 바꾼 칸만 써서 다른 기기의 동시 바꾸기를 덮지 않는다. 저장한 뒤 그 사람의 아직 안 집힌 후보를 새 설정에 맞춘다(lib/coach/proactive-plan.ts).
 * - '이미 했음 · 오늘 건너뛰기'는 그날 김강단 시작 알림만 막는다 — 운동 완료를 써 넣지 않는다. 알림에서 온 탭은 그 알림의 계정 · 그 현지 날짜에만
 *   (2026-12-11 감사 10 — 지난 알림 · 다른 계정의 알림은 아무것도 바꾸지 않고 까닭을 돌려준다).
 * - 습관 시각 제안은 서버가 지금 기록 · 설정 · 시간대로 다시 셈한 값만 받는다(앱이 보낸 시각을 쓰지 않는다). 확인은 화면에 보인 제안 열쇠(habitKey)를 싣고
 *   지금 제안과 다르면 habit-stale(새 화면을 함께 돌려준다). 확인한 습관은 직접 정한 시각과 따로 두고 직접 정한 시각을 덮지 않는다(2026-12-11 감사 17).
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
import { applyNotifyPatch, effectiveStarts, notifyJson, readNotifyPatch, readNotifyPrefs, ROUGH_PUSH_V, type HabitOffer, type NotifyPrefs } from '@/lib/coach/notify-prefs';
import { NUDGE_KINDS_OF, type CoachNotifyView } from '@/lib/coach/notify-view';
import { ROUGH_START } from '@/lib/coach/proactive-copy';
import { localPartsOf } from '@/lib/coach/proactive-time';
import { readCoachStyle, strengthOf, type CoachStyle } from '@/lib/coach/style';
import { habitKey, habitSuggestion } from '@/lib/coach/habit';
import { habitSamples, nudgeShadow, planUser } from '@/lib/coach/proactive-plan';
import { REPLY_KIND, recordReply, type Db } from '@/lib/coach/nudge-ledger';
import { NO_RULES, RULE_KINDS, ruleLive, rulesReady } from '@/lib/coach/rules';
import { aiGrantOf } from '@/lib/coach/rule-facts';
import { copyOf } from '@/lib/coach/server-copy';
import { isExpoToken } from '@/lib/notify-rules';
import { isTimeZone, DEFAULT_TIME_ZONE } from '@/lib/time-zone';
import { keyOfDbDate } from '@/lib/nutrition/days';

export type CoachNotifyError = 'invalid' | 'needs-tz' | 'needs-tough' | 'no-suggestion' | 'inactive' | 'habit-stale' | 'needs-on' | 'needs-ai';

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
  'needs-on': {
    ko: () => '코치 알림을 먼저 켜 주십시오.',
    en: () => 'Turn on coach notifications first.',
    ja: () => '先にコーチ通知をオンにしてください。',
  },
  'needs-ai': {
    ko: () => 'AI 코치 사용에 동의한 뒤에 맡길 수 있습니다.',
    en: () => 'Agree to use the AI coach before handing this over.',
    ja: () => 'AIコーチの利用に同意すると任せられます。',
  },
  'no-suggestion': {
    ko: () => '지금은 제안할 운동 시각이 없습니다.',
    en: () => 'There’s no workout time to suggest right now.',
    ja: () => '今は提案できるトレーニング時刻がありません。',
  },
  'habit-stale': {
    ko: () => '제안이 바뀌었습니다. 새 제안을 확인해 주십시오.',
    en: () => 'The suggestion has changed. Please review the new one.',
    ja: () => '提案が変わりました。新しい提案を確認してください。',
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
/** 지난 알림의 탭(그 현지 날짜가 지남) — 아무것도 바꾸지 않았다 */
const replyExpired: Record<CoachLocale, string> = {
  ko: '지난 알림입니다. 아무것도 바뀌지 않았습니다.',
  en: 'This reminder has passed. Nothing was changed.',
  ja: 'この通知は期限が過ぎています。変更はありません。',
};
/** 이 계정의 알림이 아님(다른 계정으로 로그인했거나 알림이 지워짐) — 아무것도 바꾸지 않았다 */
const replyNotFound: Record<CoachLocale, string> = {
  ko: '이 계정의 알림이 아닙니다. 아무것도 바뀌지 않았습니다.',
  en: 'This reminder isn’t for this account. Nothing was changed.',
  ja: 'このアカウントの通知ではありません。変更はありません。',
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

/**
 * 습관 시각 제안 — 표본(최근 6주의 마친 정규 운동 시작 시각)과 지금 설정으로. 직접 정한 요일은 뺀다(직접 정한 시각이 이긴다 — 받아도 바뀌지 않을 요일을
 * 내밀지 않는다). 보이는 열쇠(offerKey)는 요일 · 분 · 시간대를 담아, 새 기록 · 설정 · 시간대로 제안이 바뀌면 열쇠도 바뀐다(2026-12-11 감사 17).
 */
function offerOf(samples: readonly Date[], prefs: NotifyPrefs, today: string): HabitOffer | null {
  const tz = prefs.tz;
  if (!tz) return null;
  const pick = habitSuggestion(samples, tz, today, effectiveStarts(prefs), prefs.habit);
  if (!pick) return null;
  const days = pick.days.filter((d) => prefs.start[d] == null);
  if (!days.length) return null;
  return { key: pick.key, offerKey: `${habitKey(days, pick.minute)}~${tz}`, days, minute: pick.minute };
}

/** 습관 시각 제안 — 계정 시간대를 확인한 뒤에만 */
async function habitOf(db: Db, userId: string, prefs: NotifyPrefs, today: string): Promise<HabitOffer | null> {
  if (!prefs.tz) return null;
  return offerOf(await habitSamples(db, userId, prefs.tz, today), prefs, today);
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
    /* 그 요일에 쓰는 시작 시각 — 직접 정한 시각, 없으면 확인한 습관 시각(lib/coach/notify-prefs.ts effectiveStart). 지우면 그 요일은 둘 다 꺼진다 */
    start: effectiveStarts(prefs),
    evening: prefs.evening,
    preview: prefs.preview,
    roughPush: prefs.roughPush !== null && prefs.roughPush.v === ROUGH_PUSH_V,
    roughAvailable: strengthOf(style) === 'tough',
    roughAckV: ROUGH_PUSH_V,
    roughSample: ROUGH_START[locale],
    habit: habit ? { key: habit.offerKey, days: [...habit.days], minute: habit.minute } : null,
    hasPush: devices.some((d) => isExpoToken(d.token)),
    coach: style.coach,
    kinds: [...NUDGE_KINDS_OF[style.coach]],
    todayReply: reply?.reason === 'done' || reply?.reason === 'skip' ? reply.reason : null,
    today,
    ...(rulesReady() ? {
      ...await rulesViewOf(userId, prefs),
      items: [...NUDGE_KINDS_OF[style.coach], ...RULE_KINDS, 'workout-offer' as const].map(kind => itemView(prefs, kind, today)),
    } : {}),
  };
}

/** 맡긴 일 — 켬 · 켠 때와 최근 다섯 건(본문 없이 종류 · 날 · 결과만) */
async function rulesViewOf(userId: string, prefs: NotifyPrefs): Promise<Pick<CoachNotifyView, 'rules' | 'ruleLog'>> {
  const [grant, rows] = await Promise.all([
    aiGrantOf(prisma, userId),
    prisma.coachNudge.findMany({ where: { userId, kind: { in: ['weekly', ...RULE_KINDS] } }, orderBy: { dueAt: 'desc' }, take: 5, select: { id: true, kind: true, localDate: true, status: true } }),
  ]);
  const r = prefs.rules ?? NO_RULES;
  const one = (id: 'game' | 'bullpen') => ({ id, on: !!ruleLive(prefs, id, grant), stale: !!r[id] && !ruleLive(prefs, id, grant), since: r[id]?.at ?? null });
  return {
    rules: [{ id: 'weekly', on: prefs.on && !r.weeklyOff, stale: false, since: null }, one('game'), one('bullpen')],
    ruleLog: rows.map((x) => ({ id: x.id, rule: x.kind === 'rule-game' ? 'game' : x.kind === 'rule-bullpen' ? 'bullpen' : 'weekly', on: keyOfDbDate(x.localDate), result: x.status === 'sent' ? 'sent' : x.status === 'pending' || x.status === 'sending' ? 'waiting' : 'stopped' })),
  };
}

/** 앱 언어를 계정에 남긴다(앱 밖 알림 글의 언어) — 남긴 값과 다를 때만, 사용자 잠금 안에서 다시 읽고 그 칸만 */
async function keepLocale(userId: string): Promise<void> {
  const app = requestAppLanguage();
  if (!app) return;
  /* 비어 있을 때만 채운다 — 명시(알림 설정 저장)만 바꾼다(결정 D26, app/actions/coach-chat.ts keepLocale) */
  const saved = await prisma.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
  if (!saved || readNotifyPrefs(saved.notify).locale !== null) return;
  await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, userId);
    const p = await tx.coachProfile.findUnique({ where: { userId }, select: { notify: true } });
    if (!p) return;
    const prefs = readNotifyPrefs(p.notify);
    if (prefs.locale !== null) return;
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
export async function setCoachNotify(
  patch: unknown
): Promise<{ ok: true; view: CoachNotifyView } | { ok: false; error: string; code: CoachNotifyError; view?: CoachNotifyView }> {
  const user = await requireUser();
  const locale = await coachLocaleFor(user.id);
  if (!(await activeCoach(user))) return { ok: false, error: errorText('inactive', locale), code: 'inactive' };
  const p = readNotifyPatch(patch);
  if (!p || ((p.rule || p.item) && !rulesReady())) return { ok: false, error: errorText('invalid', locale), code: 'invalid' };
  const device = deviceTz();
  const now = new Date();
  /* 습관 제안의 표본은 잠금 밖에서 읽는다(기록 읽기 — 잠금을 오래 쥐지 않게). 제안 자체는 잠금 안의 설정(시간대 · 직접 정한 시각 · 받은 · 넘긴 열쇠)으로 다시 셈한다 */
  let samples: { tz: string; today: string; at: Date[] } | null = null;
  if (p.habit) {
    const before = readNotifyPrefs((await prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { notify: true } }))?.notify);
    if (before.tz) {
      const today = todayOf(before, device, now);
      samples = { tz: before.tz, today, at: await habitSamples(prisma, user.id, before.tz, today) };
    }
  }
  const app = requestAppLanguage();
  const r = await prisma.$transaction(async (tx) => {
    await lockCoachChat(tx, user.id);
    const prof = await tx.coachProfile.findUnique({ where: { userId: user.id }, select: { notify: true, style: true } });
    if (!prof) return { ok: false as const, code: 'inactive' as const };
    const prefs = readNotifyPrefs(prof.notify);
    /* 그새 시간대가 바뀌었으면 읽은 표본은 옛 시간대 것 — 제안이 없는 것으로(보인 열쇠가 있으면 habit-stale) */
    const pick = samples && samples.tz === prefs.tz ? offerOf(samples.at, prefs, samples.today) : null;
    const tz = p.tz ?? prefs.tz ?? device ?? DEFAULT_TIME_ZONE;
    const applied = applyNotifyPatch(prefs, p, {
      today: localPartsOf(now, tz).date,
      toughOn: strengthOf(readCoachStyle(prof.style)) === 'tough',
      now: now.toISOString(),
      habitPick: pick,
      grant: p.rule?.on ? await aiGrantOf(tx, user.id) : null,
    });
    if (!applied.ok) return { ok: false as const, code: applied.error };
    const next: NotifyPrefs = app ? { ...applied.prefs, locale: app } : applied.prefs;
    if (p.item) {
      const code = editItem(next, p.item, { today: localPartsOf(now, tz).date, now: now.toISOString(),
        grant: await aiGrantOf(tx, user.id), revision: randomUUID() });
      if (code) return { ok: false, code } as const;
    }
    if (p.rule) {
      // Old clients can still turn a rule off. Never turn an existing one-shot into a repeating rule.
      const kind = p.rule.id === 'weekly' ? 'weekly' : p.rule.id === 'game' ? 'rule-game' : 'rule-bullpen';
      next.controls = { ...next.controls, [kind]: { ...(p.rule.on ? next.controls?.[kind] : {}), revision: randomUUID() } };
    }
    await tx.coachProfile.update({ where: { userId: user.id }, data: { notify: notifyJson(next) } });
    return { ok: true as const };
  });
  if (!r.ok) {
    /* 보인 제안이 바뀌었으면 새 화면을 함께 — 앱이 새 제안을 그리고 다시 확인받는다 */
    if (r.code === 'habit-stale' || p.item) return { ok: false, error: errorText(r.code, locale), code: r.code, view: await viewOf(user.id, locale, device, now) };
    return { ok: false, error: errorText(r.code, locale), code: r.code };
  }
  /* 아직 안 집힌 후보를 새 설정에 맞춘다 — 저장은 이미 됐으니 실패해도 막지 않는다(크론 · 보내기 직전 확인이 뒤에 다시 본다) */
  await planUser(prisma, user.id, now, { mode: 'replan', shadow: nudgeShadow() }).catch((e) =>
    console.error('[coach notify replan]', e instanceof Error ? e.message : 'unknown')
  );
  revalidatePath('/coach');
  return { ok: true, view: await viewOf(user.id, locale, device, now) };
}

export type CoachReplyError = 'invalid' | 'inactive' | 'kang-only' | 'expired' | 'not-found';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 답 하나 — 옛 앱은 'done' · 'skip' 글자만, 알림에서 온 탭은 { kind, nudge(장부 줄 번호), date(그 현지 날짜) } */
function readReply(arg: unknown): { kind: 'done' | 'skip'; nudge: string | null; date: string | null } | null {
  if (arg === 'done' || arg === 'skip') return { kind: arg, nudge: null, date: null };
  if (!arg || typeof arg !== 'object' || Array.isArray(arg)) return null;
  const r = arg as Record<string, unknown>;
  if (Object.keys(r).some((k) => k !== 'kind' && k !== 'nudge' && k !== 'date')) return null;
  if (r.kind !== 'done' && r.kind !== 'skip') return null;
  if (r.nudge !== undefined && (typeof r.nudge !== 'string' || !r.nudge || r.nudge.length > 64)) return null;
  if (r.date !== undefined && (typeof r.date !== 'string' || !DATE_RE.test(r.date))) return null;
  return { kind: r.kind, nudge: (r.nudge as string | undefined) ?? null, date: (r.date as string | undefined) ?? null };
}

/**
 * '이미 했음'(done) · '오늘 건너뛰기'(skip) — 그날 김강단 시작 알림을 막는다. 운동 완료 · 기록을 써 넣지 않는다(운동을 지어내지 않는다).
 * 같은 날 다시 누르면 답만 바꾼다(보낸 알림이 아니라 상한에 안 센다). 지금 코치가 김강단일 때만(다른 코치에는 시작 알림이 없다).
 * 알림에서 온 탭(2026-12-11 감사 10): nudge(그 알림의 장부 줄 번호)를 주면 이 계정의 김강단 시작 알림이어야 하고(아니면 not-found), 그 알림의 현지 날짜가
 * 그 시간대의 오늘이어야 한다(아니면 expired — 지난 알림의 탭은 오늘 알림을 막지 않는다). date 만 주면 계정 시간대의 오늘이어야 한다. 둘 다 없으면(옛 앱 ·
 * 설정 화면) 계정 시간대의 오늘. 막힌 탭은 아무것도 쓰지 않고 그 언어의 까닭을 돌려준다.
 */
export async function replyCoachNudge(
  arg: unknown
  /* 새 칸(date · reply · code)은 늘 채워 보내지만 선택으로 적는다 — 옛 모양({ ok: true } · { ok: false, error })을 흉내 내는 앱 시험 바탕(native fixture)이 그대로 맞게 */
): Promise<{ ok: true; date?: string; reply?: 'done' | 'skip' } | { ok: false; error: string; code?: CoachReplyError }> {
  const user = await requireUser();
  const locale = await coachLocaleFor(user.id);
  const q = readReply(arg);
  if (!q) return { ok: false, error: replyFailed[locale], code: 'invalid' };
  if (!(await activeCoach(user))) return { ok: false, error: copyOf('notStarted', locale), code: 'inactive' };
  const device = deviceTz();
  const now = new Date();
  const done = await prisma.$transaction(async (tx): Promise<{ ok: true; date: string } | { ok: false; code: CoachReplyError }> => {
    await lockCoachChat(tx, user.id);
    const prof = await tx.coachProfile.findUnique({ where: { userId: user.id }, select: { notify: true, style: true } });
    const coach = readCoachStyle(prof?.style).coach;
    if (coach !== 'kang') return { ok: false, code: 'kang-only' };
    const prefs = readNotifyPrefs(prof?.notify);
    let tz = prefs.tz ?? device ?? DEFAULT_TIME_ZONE;
    let date: string;
    if (q.nudge) {
      const row = await tx.coachNudge.findFirst({ where: { id: q.nudge, userId: user.id, kind: 'kang-start' }, select: { localDate: true, timeZone: true } });
      if (!row) return { ok: false, code: 'not-found' };
      date = keyOfDbDate(row.localDate);
      if (q.date && q.date !== date) return { ok: false, code: 'not-found' };
      tz = row.timeZone;
    } else date = q.date ?? localPartsOf(now, tz).date;
    if (localPartsOf(now, tz).date !== date) return { ok: false, code: 'expired' };
    await recordReply(tx, { userId: user.id, coach, localDate: date, timeZone: tz, reason: q.kind, now });
    return { ok: true, date };
  });
  if (!done.ok) {
    const error =
      done.code === 'kang-only' ? replyKangOnly[locale](coachName('kang', locale).full) : done.code === 'expired' ? replyExpired[locale] : done.code === 'not-found' ? replyNotFound[locale] : replyFailed[locale];
    return { ok: false, error, code: done.code };
  }
  revalidatePath('/coach');
  return { ok: true, date: done.date, reply: q.kind };
}
