import 'server-only';
import { coachDelivery, lockNotificationOwner, notificationClock, ticketSummary, type DeliveryPreference } from '@/lib/notification-delivery';
import { reviewLinkOf } from '@/lib/coach/review';
import { randomUUID } from 'node:crypto';
import { completeOnce, ruleFor } from '@/lib/coach/delegation';
import type { Prisma, CoachNudge } from '@prisma/client';
import { coachName } from '@/lib/coach/names';
import { effectiveRoughPush, type NotifyPrefs } from '@/lib/coach/notify-prefs';
import { strengthOf, type CoachStyle } from '@/lib/coach/style';
import { nudgeBody, type NudgeKind } from '@/lib/coach/proactive-copy';
import {
  choiEveningDecision,
  dispatchVerdict,
  kangStartDecision,
  normalizeChoiFingerprint,
  parkReturnDecision,
  parkWeekDecision,
  weeklyDecision,
  type Decision,
  type DispatchBlock,
} from '@/lib/coach/proactive';
import { claim, dueRows, finish, generalPushOn, legacyReviewSent, lockNudges, sentTimes, withdrawClaim, type Db, type PushOutcome } from '@/lib/coach/nudge-ledger';
import { notifyJson, readNotifyPrefs } from '@/lib/coach/notify-prefs';
import { readCoachStyle } from '@/lib/coach/style';
import { postToMain } from '@/lib/coach/threads';
import { ruleLive } from '@/lib/coach/rules';
import { aiGrantOf, recheckRule, type RuleChat } from '@/lib/coach/rule-facts';
import { choiFacts, kangFacts, loadNudgeUser, parkReturnFacts, parkWeekFacts, serialDb, weeklyFacts, type NudgeUser } from '@/lib/coach/proactive-plan';
import { keyOfDbDate } from '@/lib/nutrition/days';
import { choiDaysSummary, choiStatsLink } from '@/lib/coach/choi-compare';

/**
 * 코치가 먼저 보내는 시간 알림 보내기(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 4 · 5절). 서버 전용 · 생성 AI 0회.
 * 보내기 직전에 최신 설정 · 코치 · 권리 · 기록으로 다시 보고(lib/coach/proactive.ts dispatchVerdict — 같은 결정을 최신 사실로 다시 내려 그 사건이
 * 아직 맞는지까지), 사용자 잠금 안에서 상한을 센 뒤 장부 줄을 한 번만 집는다. 집은 줄 하나에 알림함 한 줄 + Expo 푸시 한 번.
 * 2026-12-11 감사 15: 사실 · 권리 · 기기는 잠금 안(같은 트랜잭션)에서 읽고, 집은 뒤 제공자를 부르기 바로 전에 시계 · 설정 · 권리 · 사실을 한 번 더 본다
 * (그새 운동 시작 · 구독 끝 · 거친 문구 확인을 거둠 — 알림함 · 푸시 없이 되돌리거나 기본 글로 낮춘다). 시계는 단계마다 새로 보고(줄마다 다른 보낸 시각),
 * 실행 마감을 넘기면 새로 집지 않는다. 이미 제공자가 받은 메시지는 그 뒤에 기기로 갈 수 있다(되돌릴 수 없다).
 *
 * 잠금 화면(설계 4절): 제목은 지금 코치의 그 언어 이름(lib/coach/names.ts), 본문은 기본 일반 문장(lib/coach/proactive-copy.ts) — 몸 상태 · 통증 · 목표
 * 내용 · 기록 내용 · 거친 대사 없음. 최분석 요약 숫자는 사용자가 '요약'을 고른 때만, 김강단 거친 문장은 거친 문구를 따로 확인했고 지금도 거친 코칭이
 * 켜져 있을 때만(보내기 직전에 다시 본다). 푸시 받을 싱커 기기가 없으면 행동 알림은 보내지 않는다(알림함 · 대화에도 쌓지 않는다).
 */

/* ─────────── Expo 푸시 — 결과를 셋으로(보냄 · 모름 · 확실히 안 감) ─────────── */

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  /**
   * 누르면 갈 곳 · 종류. 김강단 시작 알림은 그 장부 줄 번호(nudge) · 그 현지 날짜(date)를 더 싣는다 — 받은 화면이 '이미 했음 · 오늘 건너뛰기'를
   * 그 알림의 계정 · 그 날짜에만 쓰게(app/actions/coach-notify.ts replyCoachNudge · 2026-12-11 감사 10). 옛 앱은 link · kind 만 읽는다.
   */
  data: { link: string; kind: 'coach'; nudge?: string; date?: string; notificationId?: string; sound?: false };
  sound?: 'default';
  /** 이때(UNIX 초)가 지나면 제공자가 전달하지 않는다 — 버릴 때 */
  expiration?: number;
};
/** 받는 곳(메시지)마다의 답 — 받음(id 는 제공자 영수증 번호) · 거절(까닭) · 모르는 모양 */
export type PushTicket = { status: 'ok'; id?: string } | { status: 'error'; error?: string } | { status: 'unexpected' };
/** certain — 요청 전체가 확실히 안 감. retryable=false 면 같은 요청을 다시 보내도 안 되는 거절(400 · 401 …) */
export type PushResult = { ok: true; tickets: PushTicket[] } | { ok: false; certain: boolean; why: string; retryable?: boolean };
/** 보내는 길 — 운영은 Expo, 시험은 가짜(세기만) */
export type PushSender = (messages: PushMessage[]) => Promise<PushResult>;

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** 요청이 나가기 전에 실패한 것만 '확실히 안 감' — 그 밖의 연결 오류 · 시간 초과 · 5xx 는 받았는지 모른다 */
const NOT_SENT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']);

/** Expo 답 하나 → 받음 · 거절 · 모르는 모양 */
function ticketOf(t: unknown): PushTicket {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return { status: 'unexpected' };
  const x = t as { status?: unknown; id?: unknown; details?: { error?: unknown } | null };
  if (x.status === 'ok') return typeof x.id === 'string' && x.id ? { status: 'ok', id: x.id } : { status: 'ok' };
  if (x.status === 'error') return typeof x.details?.error === 'string' ? { status: 'error', error: x.details.error } : { status: 'error' };
  return { status: 'unexpected' };
}

export const expoPushSender: PushSender = async (messages) => {
  let res: Response;
  try {
    res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    const code = (e as { cause?: { code?: string } })?.cause?.code;
    return { ok: false, certain: !!code && NOT_SENT_CODES.has(code), why: code ? `net-${code}` : 'network' };
  }
  /* 4xx 는 요청 전체가 확실히 안 감 — 그중 다시 해 볼 수 있는 것은 429(너무 많음)뿐 */
  if (res.status >= 400 && res.status < 500) return { ok: false, certain: true, why: `http-${res.status}`, retryable: res.status === 429 };
  if (!res.ok) return { ok: false, certain: false, why: `http-${res.status}` };
  const json = (await res.json().catch(() => null)) as { data?: unknown } | null;
  if (!Array.isArray(json?.data)) return { ok: false, certain: false, why: 'body' };
  return { ok: true, tickets: json.data.map(ticketOf) };
};

/**
 * 받는 곳마다 다시 해 볼 수 있는 거절(Expo 영수증 오류 중) — 이것만 다음 실행에서 다시 해 본다. DeviceNotRegistered 는 그 토큰을 지우고 다시 안 보낸다.
 * MessageTooBig · MismatchSenderId · InvalidCredentials · 까닭 없는 거절은 다시 보내도 같다(다시 안 함).
 */
export const RETRYABLE_TICKET_ERRORS: ReadonlySet<string> = new Set(['MessageRateExceeded']);

export type PushDelivery = { outcome: PushOutcome; why?: string; retry?: boolean; tickets?: ReturnType<typeof ticketSummary> };

/**
 * 제공자 답 → 장부(2026-12-11 감사 23). 답의 수 · 자리를 먼저 본다 — 비었거나(data: []) · 모자라거나 · 남거나 · 모르는 상태 · 같은 영수증 번호가 둘이면
 * '모름'(받았는지 모른다 — 다시 보내지 않고 기존 모름 · 멈춤 정리로). 하나라도 받았으면 보냄(받은 기기가 있으니 나머지를 다시 밀지 않는다).
 * 모두 거절이면 확실히 안 감 — 다시 해 볼 수 있는 거절(RETRYABLE_TICKET_ERRORS)만 남았을 때만 retry. 지울 토큰은 자리가 맞는 DeviceNotRegistered 만(dead).
 */
export function classifyPush(n: number, r: PushResult): { outcome: Exclude<PushOutcome, 'inbox-only'>; why?: string; retry: boolean; dead: number[] } {
  if (!r.ok) return r.certain ? { outcome: 'failed', why: r.why, retry: r.retryable !== false, dead: [] } : { outcome: 'unknown', why: r.why, retry: false, dead: [] };
  const t: PushTicket[] = Array.isArray(r.tickets) ? r.tickets : [];
  const unknown = (why: string) => ({ outcome: 'unknown' as const, why, retry: false, dead: [] });
  if (t.length !== n) return unknown(t.length === 0 ? 'ticket-empty' : t.length < n ? 'ticket-short' : 'ticket-extra');
  if (t.some((x) => !x || (x.status !== 'ok' && x.status !== 'error'))) return unknown('ticket-unexpected');
  const ids = t.flatMap((x) => (x.status === 'ok' && x.id ? [x.id] : []));
  if (new Set(ids).size !== ids.length) return unknown('ticket-duplicate');
  const errors = t.map((x) => (x.status === 'error' ? x.error : undefined));
  const dead = errors.flatMap((e, i) => (t[i].status === 'error' && e === 'DeviceNotRegistered' ? [i] : []));
  if (t.some((x) => x.status === 'ok')) return { outcome: 'sent', retry: false, dead };
  const live = errors.filter((e) => e !== 'DeviceNotRegistered');
  const retry = live.length > 0 && live.every((e) => !!e && RETRYABLE_TICKET_ERRORS.has(e));
  const why = live.find(Boolean) ?? errors.find(Boolean);
  return { outcome: 'failed', why: why ? `ticket-${why}` : 'ticket-error', retry, dead };
}

/** 보낼 계정과 그때 읽은 기기(토큰 · 앱) */
export type PushTarget = { userId: string; devices: readonly { token: string; app: string }[] };

/**
 * 주인 다시 확인(2026-12-11 독립 검토): 기기는 잠금 · 집기 전에 읽었고, 그사이 같은 토큰이 다른 계정으로 넘어갈 수 있다(app/actions/push.ts — 같은 폰에
 * 다른 계정으로 로그인). Expo 를 부르기 바로 전에 그 계정 · 같은 앱 것인 토큰만 남긴다.
 */
async function ownedTokens(db: Db, target: PushTarget): Promise<string[]> {
  const wanted = target.devices.filter((d) => d.token);
  if (!wanted.length) return [];
  const still = await db.pushDevice.findMany({ where: { userId: target.userId, token: { in: wanted.map((d) => d.token) } }, select: { token: true, app: true } });
  const owned = new Set(still.map((d) => `${d.app}\u0000${d.token}`));
  return wanted.filter((d) => owned.has(`${d.app}\u0000${d.token}`)).map((d) => d.token);
}

type Outgoing = { title: string; body: string; link: string; expiresAt?: Date; data?: { nudge?: string; date?: string; notificationId?: string }; sound?: boolean };

/** 그 토큰들에 한 번 — 결과를 가르고, 자리가 맞는 DeviceNotRegistered 토큰은 그 계정의 줄만 지운다. 보내는 길이 던지면 '모름' */
async function transport(db: Db, sender: PushSender, userId: string, tokens: readonly string[], m: Outgoing): Promise<PushDelivery> {
  const messages: PushMessage[] = tokens.map((to) => ({
    to,
    title: m.title,
    body: m.body,
    data: { link: m.link, kind: 'coach', ...(m.data ?? {}), ...(m.sound === false ? { sound: false as const } : {}) },
    ...(m.sound === false ? {} : { sound: 'default' as const }),
    ...(m.expiresAt ? { expiration: Math.floor(m.expiresAt.getTime() / 1000) } : {}),
  }));
  let r: PushResult;
  try {
    r = await sender(messages);
  } catch {
    return { outcome: 'unknown', why: 'sender-threw', retry: false };
  }
  const v = classifyPush(messages.length, r);
  const dead = v.dead.map((i) => tokens[i]).filter((x): x is string => !!x);
  if (dead.length) await db.pushDevice.deleteMany({ where: { token: { in: dead }, userId } }).catch(() => undefined);
  return { outcome: v.outcome, why: v.why, retry: v.retry, tickets: ticketSummary(r.ok ? r.tickets : null, tokens.length, new Date()) };
}

/**
 * 그 기기들에 한 번(기존 먼저 말 걸기 · 기존 일요일 주간 리뷰가 쓴다) — 그 계정 것인 토큰만, 받는 곳이 없으면 알림함만('inbox-only').
 */
export async function pushOnce(db: Db, sender: PushSender, target: PushTarget, m: Outgoing): Promise<PushDelivery> {
  const tokens = await ownedTokens(db, target);
  if (!tokens.length) return { outcome: 'inbox-only' };
  return transport(db, sender, target.userId, tokens, m);
}

/**
 * 제공자에 넘기기 바로 전 마지막 확인(2026-12-11 감사 15 · 28 · GPT 검수) — 한 SQL 문장으로 그 계정의 코치 설정 · 우산 · 진행 상태와 고른 토큰이 아직 그 계정 것인지를
 * 함께 읽는다(문장 하나라 그 사이에 바뀔 틈이 없다). 판정에 쓴 값과 하나라도 다르면 보내지 않는다 — 앞선 사실 · 기기 읽기를 기다리는 동안 끄기 · 순한 말 ·
 * 토큰이 다른 계정으로 옮겨진 것을 여기서 잡는다. 이 뒤에는 기다림 없이 곧바로 넘긴다(넘긴 푸시는 거둘 수 없다).
 */
export type LastLook = { common: DeliveryPreference | null; hidden: boolean; active: boolean; prefs: ReturnType<typeof readNotifyPrefs>; style: ReturnType<typeof readCoachStyle>; owned: string[] };
export async function lastLook(db: Db, userId: string, tokens: readonly string[], noticeId?: string): Promise<LastLook | null> {
  const rows = await (db as unknown as { $queryRaw: <T>(q: TemplateStringsArray, ...v: unknown[]) => Promise<T> }).$queryRaw<
    (DeliveryPreference & { hidden: boolean; notify: unknown; style: unknown; status: string; nudges: boolean; owned: string[] | null })[]
  >`SELECT p."notify", p."style", p."status", p."nudges", c."value", c."focusUntil",
      (${!!noticeId}::boolean AND NOT EXISTS(SELECT 1 FROM "Notification" n WHERE n."userId" = p."userId" AND n.id = ${noticeId ?? ''}
        AND n."deletedAt" IS NULL AND n."supersededAt" IS NULL AND n."readAt" IS NULL)) AS "hidden",
      (SELECT array_agg(d."token") FROM "PushDevice" d WHERE d."userId" = p."userId" AND d."token" = ANY(${[...tokens]}::text[])) AS "owned"
    FROM "CoachProfile" p LEFT JOIN "NotificationPreference" c ON c."userId" = p."userId" WHERE p."userId" = ${userId}`;
  const r = rows[0];
  if (!r) return null;
  return { common: r.value == null ? null : { value: r.value, focusUntil: r.focusUntil }, hidden: r.hidden, active: r.status === 'active' && r.nudges === true, prefs: readNotifyPrefs(r.notify), style: readCoachStyle(r.style), owned: r.owned ?? [] };
}
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Commit the inbox row before the provider call. A tap can arrive before Expo replies.
 * Re-check consent, ownership, row visibility and the clock after that write. If the
 * user has already read the new row or closed push, count only the inbox delivery.
 */
export async function sendSavedNotice(
  db: Extract<Db, { $transaction: unknown }>, sender: PushSender,
  target: { userId: string; tokens: readonly string[]; id: string; attempts: number },
  m: Outgoing, before: LastLook, tick: () => Date,
  options: {
    privateBody?: string;
    deadline?: Date;
    prepareInbox?: (tx: Prisma.TransactionClient) => Promise<NotifyPrefs | null>;
    consentStillValid?: () => Promise<boolean>;
  } = {}
): Promise<PushDelivery> {
  const { userId, tokens, id, attempts } = target;
  let expected = before.prefs;
  if (attempts === 1) {
    // The Coach claim transaction has already committed. Never nest a center lock inside that transaction.
    const ready = await db.$transaction(async (tx) => {
      await lockNotificationOwner(tx, userId);
      if (options.prepareInbox) {
        const after = await options.prepareInbox(tx);
        if (!after) return false;
        expected = after;
      }
      const createdAt = await notificationClock(tx);
      await tx.notification.create({
        data: { id, userId, kind: 'coach', category: 'coach', title: m.title, body: m.body, link: m.link, createdAt },
      });
      return true;
    });
    if (!ready) return { outcome: 'failed', retry: false, why: 'item-blocked' };
  }
  const inboxOnly = { outcome: 'inbox-only' as const };
  if (!tokens.length) return inboxOnly;
  if (options.consentStillValid && !(await options.consentStillValid())) return inboxOnly;
  const after = await lastLook(db, userId, tokens, id);
  const now = tick();
  if (!after?.active || after.hidden || !sameSet(after.owned, tokens)
    || JSON.stringify(expected) !== JSON.stringify(after.prefs)
    || JSON.stringify(before.style) !== JSON.stringify(after.style)
    || (m.expiresAt && now >= m.expiresAt) || (options.deadline && now >= options.deadline)) return inboxOnly;
  const center = coachDelivery(after.common, now);
  if (center.mode !== 'push') return inboxOnly;
  const body = after.common && !center.preview && options.privateBody ? options.privateBody : m.body;
  const result = await transport(db, sender, userId, tokens, {
    ...m, body, sound: center.sound, data: { ...m.data, notificationId: id },
  });
  if (result.tickets) await db.notification.updateMany({ where: { id, userId }, data: { pushTickets: result.tickets } }).catch(() => undefined);
  return result;
}

/* ─────────── 누르면 가는 곳 · 본문 ─────────── */

/** 기록 탭의 그 운동(native/src/records/intent.ts 의 '/records?date=…&cat=training&id=training:<id>') */
const recordLink = (date: string, sessionId: string) => `/records?date=${date}&cat=training&id=${encodeURIComponent(`training:${sessionId}`)}`;

export const NUDGE_LINKS: Record<NudgeKind, string> = {
  /* 코치 탭 — 주간 리뷰 카드가 맨 위. 보낼 때는 돌아보는 그 주를 싣는다(payloadOf · review.ts reviewLinkOf) — 이것은 주를 모를 때만 */
  weekly: '/coach',
  /* 앱 트레이닝 첫 화면(오늘 운동 카드) — 껍데기가 '/training' 을 트레이닝 홈으로 연다(옛 앱이 정확히 이 주소만 알아서 그대로 — 날짜 · 줄 번호는 data 에) */
  'kang-start': '/training',
  'park-week': '/records?cat=training',
  'park-return': '/records?cat=training',
  /* 기록 탭의 통계(비교 기준과 숫자) — 보낼 때는 그 날짜 · 비교 기간을 싣는다(lib/coach/choi-compare.ts choiStatsLink) */
  'choi-evening': '/records?cat=training&view=stats',
  /* 근거와 여는 카드가 붙은 메인 대화 */
  'rule-game': '/coach-chat',
  'rule-bullpen': '/coach-chat',
};

export type NudgePayload = { title: string; body: string; variant: 'default' | 'summary' | 'rough'; link: string };

/** 보낼 글 — 제목은 지금 코치의 그 언어 이름, 본문은 고른 미리보기 · 거친 문구 효력을 보내기 직전에 본 값으로 */
export function payloadOf(
  kind: NudgeKind,
  prefs: NotifyPrefs,
  style: CoachStyle,
  extra: {
    choi?: { weekday: number; thisWeek: number; lastWeek: number } | null;
    session?: { date: string; id: string } | null;
    week?: string | null;
    /** 그 사건의 현지 날짜(최분석 비교 주소) */
    localDate?: string | null;
  } = {}
): NudgePayload {
  const locale = prefs.locale ?? 'ko';
  const rough = kind === 'kang-start' && effectiveRoughPush(prefs, strengthOf(style) === 'tough');
  const summary = kind === 'choi-evening' && prefs.preview === 'summary' ? (extra.choi ?? null) : null;
  /* 최분석 요약 숫자는 센 단위(운동한 날)로 말한다(2026-12-11 감사 18 — lib/coach/choi-compare.ts) */
  const text = summary ? { body: choiDaysSummary(locale, summary), variant: 'summary' as const } : nudgeBody(kind, locale, { rough });
  const link =
    (kind === 'park-week' || kind === 'park-return') && extra.session
      ? recordLink(extra.session.date, extra.session.id)
      : kind === 'weekly' && extra.week
        ? reviewLinkOf(extra.week)
        : kind === 'choi-evening' && extra.localDate
          ? choiStatsLink(extra.localDate)
          : NUDGE_LINKS[kind];
  return { title: coachName(style.coach, locale).full, body: text.body, variant: text.variant, link };
}

/* ─────────── 보내기 직전 확인 ─────────── */

type Recheck = { decision: Decision | null; chat?: RuleChat | null; choi?: { weekday: number; thisWeek: number; lastWeek: number }; session?: { date: string; id: string } | null };

/** 같은 결정을 최신 사실로 다시 — 같은 사건 · 같은 보낼 때(최분석은 같은 지문)가 나와야 아직 맞다. db 가 트랜잭션이면 그 안에서 읽는다 */
async function recheck(db: Db, row: CoachNudge, u: NudgeUser, now: Date): Promise<Recheck> {
  const prefs = u.prefs;
  const coach = u.style.coach;
  if (!prefs.on || !prefs.tz) return { decision: null };
  const date = keyOfDbDate(row.localDate);
  const kind = row.kind as NudgeKind;
  /* 지금 보내는 그 줄은 '최근 보낸' 사실에서 뺀다(제공자 바로 전 확인에서는 이미 집혀 보낸 쪽으로 보인다) */
  if (kind === 'kang-start') return { decision: kangStartDecision({ prefs, coach, localDate: date, ...(await kangFacts(db, u, date, row.id)), now }) };
  if (kind === 'choi-evening') {
    const f = await choiFacts(db, u, date, row.id);
    return { decision: choiEveningDecision({ prefs, coach, localDate: date, ...f, now }), choi: { weekday: f.weekday, thisWeek: f.thisWeek, lastWeek: f.lastWeek } };
  }
  if (kind === 'rule-game' || kind === 'rule-bullpen') {
    const h = await recheckRule(db, u, row, now);
    return { decision: h?.decision ?? null, chat: h?.chat ?? null };
  }
  if (kind === 'weekly') {
    const week = row.eventKey.slice('weekly:'.length);
    return { decision: weeklyDecision({ prefs, coach, dueDate: date, hasRecordsOrGoal: await weeklyFacts(db, u.id, week), now }) };
  }
  if (kind === 'park-week') {
    const weekStart = row.eventKey.slice('park-week:'.length);
    const f = await parkWeekFacts(db, u, weekStart);
    return {
      decision: parkWeekDecision({ prefs, coach, weekStart, achieved: f.achieved, achievedAt: f.achievedAt, now }),
      session: f.sessionId && f.sessionDate ? { id: f.sessionId, date: f.sessionDate } : null,
    };
  }
  if (kind === 'park-return') {
    const id = row.eventKey.slice('park-return:'.length);
    const f = await parkReturnFacts(db, u, id);
    if (!f) return { decision: null };
    return {
      decision: parkReturnDecision({ prefs, coach, sessionId: id, completedAt: f.session.completedAt, gapDays: f.gapDays, now }),
      session: { id: f.session.id, date: f.session.date },
    };
  }
  return { decision: null };
}

/*
 * 최분석의 지문은 그 줄의 주로 견준다 — 이 줄이 예전 지문(주 없음)으로 남았으면 그 줄의 날짜로 주를 붙인다. 같은 사건(열쇠) · 같은 보낼 때여야 아직 맞다.
 */
const stillTrueOf = (row: CoachNudge, d: Decision | null) =>
  !!d &&
  d.ok &&
  d.candidate.eventKey === row.eventKey &&
  d.candidate.dueAt.getTime() === row.dueAt.getTime() &&
  (row.kind !== 'choi-evening' || (d.candidate.fingerprint ?? null) === normalizeChoiFingerprint(row.fingerprint, keyOfDbDate(row.localDate)));

/** 보내기 직전의 막힘 — dispatchVerdict 의 것 + 'already-sent'(배포 날 옛 코드가 같은 주 리뷰를 이미 보냄) */
export type SendBlock = DispatchBlock | 'already-sent';

export type DispatchResult =
  | { id: string; result: 'sent' | 'unknown' | 'failed' | 'retry' | 'inbox-only' }
  | { id: string; result: 'blocked'; block: SendBlock }
  /** deferred — 아직 때가 아님 · 그새 뒤로 옮겨짐 · 실행 마감(줄은 그대로) · error — 집기 전에 던짐(줄은 그대로 · 크론이 오류로 센다) */
  | { id: string; result: 'shadow' | 'skipped' | 'lost' | 'deferred' | 'error' };

/**
 * now — 이 실행이 시작한 때(때가 된 줄을 고르는 기준). clock 이 있으면 단계마다 그것을 새로 읽는다(집기 · 보낸 시각 · 제공자 바로 전 · 끝) — 없으면 늘 now.
 * deadline — 이 실행의 마감. 넘으면 새로 집지 않고, 집었어도 제공자를 부르기 전이면 되돌린다(다음 실행에서).
 */
export type SendRuntime = { db: Db; now: Date; push: PushSender; shadow?: boolean; clock?: () => Date; deadline?: Date };
const clockOf = (rt: SendRuntime) => rt.clock ?? (() => rt.now);
const pastDeadline = (rt: SendRuntime, at: Date) => !!rt.deadline && at.getTime() >= rt.deadline.getTime();
const rowFields = (row: CoachNudge) => ({ kind: row.kind as NudgeKind, coach: row.coach, localDate: keyOfDbDate(row.localDate), timeZone: row.timeZone, dueAt: row.dueAt, expiresAt: row.expiresAt });

type Gate =
  | { ok: true; chat: RuleChat | null; payload: NudgePayload; devices: PushTarget['devices']; prefs: NudgeUser['prefs']; style: NudgeUser['style'] }
  | { ok: false; release: true }
  | { ok: false; release?: false; status: 'cancelled' | 'expired'; block: SendBlock };

/**
 * 제공자를 부르기 바로 전(집은 뒤) — 시계 · 설정 · 코치 · 권리 · 사실을 바깥 연결로 한 번 더(2026-12-11 감사 15). 상한 · 같은 날 일반 알림은 잠금 안에서 이미
 * 셌다(이 줄은 이미 그 수에 든다). 막히면 그 까닭, 실행 마감이면 되돌리기. 본문은 지금 설정(거친 문구 효력 · 요약 숫자)으로 다시 만든다.
 */
async function finalGate(rt: SendRuntime, row: CoachNudge, now: Date): Promise<Gate> {
  if (pastDeadline(rt, now)) return { ok: false, release: true };
  const u = await loadNudgeUser(rt.db, row.userId, now);
  if (!u) return { ok: false, status: 'cancelled', block: 'no-rights' };
  const re = await recheck(rt.db, row, u, now);
  const v = dispatchVerdict({ row: rowFields(row), prefs: u.prefs, coachNow: u.style.coach, rights: u.rights, hasPush: true, stillTrue: stillTrueOf(row, re.decision), sent: [], generalPushToday: false, now });
  if (!v.send) return v.final ? { ok: false, status: v.block === 'expired' ? 'expired' : 'cancelled', block: v.block } : { ok: false, release: true };
  const kind = row.kind as NudgeKind;
  const payload = payloadOf(kind, u.prefs, u.style, {
    choi: re.choi ?? null,
    session: re.session ?? null,
    week: kind === 'weekly' ? row.eventKey.slice('weekly:'.length) : null,
    localDate: keyOfDbDate(row.localDate),
  });
  return { ok: true, chat: re.chat ?? null, payload, devices: kind === 'weekly' ? u.weeklyDevices : u.devices, prefs: u.prefs, style: u.style };
}

/**
 * 장부 줄 하나 보내기. 사용자 잠금 안(한 트랜잭션)에서 설정 · 코치 · 권리 · 기기 · 사실 · 상한 · 같은 날 기존 알림을 읽고 판정 · 집기까지 한다.
 * 같은 줄을 둘이 동시에 집어도 'pending → sending' 은 하나만 이긴다(진 쪽은 아무것도 안 보낸다). 아직 때가 아니거나 그새 보낼 때가 옮겨졌으면 손대지 않는다.
 * 집은 뒤 제공자를 부르기 바로 전에 한 번 더 보고(finalGate), 그때 알림함 한 줄(그 사건의 첫 시도에만)을 만들고 푸시한다.
 */
export async function dispatchRow(rt: SendRuntime, row: CoachNudge): Promise<DispatchResult> {
  if (row.status !== 'pending') return { id: row.id, result: 'skipped' };
  const tick = clockOf(rt);
  const t0 = tick();
  if (t0.getTime() < row.dueAt.getTime() || pastDeadline(rt, t0)) return { id: row.id, result: 'deferred' };
  const db = rt.db as Extract<Db, { $transaction: unknown }>;
  const step = await db.$transaction(async (txRaw) => {
    /* 연결 하나 — 사실 읽기를 차례로(lib/coach/proactive-plan.ts serialDb) */
    const tx = serialDb(txRaw);
    await lockNudges(tx, row.userId);
    const cur = await tx.coachNudge.findUnique({ where: { id: row.id } });
    if (!cur || cur.status !== 'pending') return { kind: 'skipped' as const };
    const now = tick();
    /* 이 일꾼이 고른 그 보낼 때가 아니거나(그새 다시 정해 옮겨짐) 아직 때가 아니면 손대지 않는다 — 새 때에 다시(2026-12-11 감사 22) */
    if (cur.dueAt.getTime() !== row.dueAt.getTime() || now.getTime() < cur.dueAt.getTime() || pastDeadline(rt, now)) return { kind: 'deferred' as const };
    const end = async (status: 'cancelled' | 'expired', block: SendBlock) => {
      await tx.coachNudge.updateMany({ where: { id: cur.id, status: 'pending' }, data: { status, reason: block } });
      return { kind: 'blocked' as const, block };
    };
    /* 배포 날의 전환 — 옛 코드의 주간 리뷰가 20시간 안에 이미 갔으면 이 주는 보내지 않는다(같은 잠금 안이라 그새 간 것도 본다) */
    if (cur.kind === 'weekly' && (await legacyReviewSent(tx, row.userId, now))) return end('cancelled', 'already-sent');
    /* 설정 · 코치 · 권리 · 기기 · 사실을 모두 잠금 안에서 — 그새 끄기 · 쉬기 · 코치 바꾸기 · 구독 끝 · 운동 시작이 있었으면 그것이 이긴다 */
    const u = await loadNudgeUser(tx, row.userId, now);
    if (!u) return end('cancelled', 'no-rights');
    const re = await recheck(tx, cur, u, now);
    const v = dispatchVerdict({
      row: rowFields(cur),
      prefs: u.prefs,
      coachNow: u.style.coach,
      rights: u.rights,
      hasPush: u.tokens.length > 0,
      stillTrue: stillTrueOf(cur, re.decision),
      sent: await sentTimes(tx, row.userId, new Date(now.getTime() - 8 * 86_400_000), rt.shadow === true),
      generalPushToday: await generalPushOn(tx, row.userId, keyOfDbDate(cur.localDate), cur.timeZone, now),
      now,
    });
    if (!v.send) {
      if (!v.final) return { kind: 'deferred' as const };
      return end(v.block === 'expired' ? 'expired' : 'cancelled', v.block);
    }
    if (rt.shadow) {
      /* 그림자 — 보낼 것이었다는 기록만(알림함 · 푸시 없음). 그림자 동안은 상한에 센다(같은 빈도를 흉내) */
      await tx.coachNudge.updateMany({ where: { id: cur.id, status: 'pending' }, data: { status: 'suppressed', reason: 'shadow', sentAt: now } });
      return { kind: 'shadow' as const };
    }
    if (!(await claim(tx, cur.id, now, cur.dueAt))) return { kind: 'lost' as const };
    return { kind: 'claimed' as const, row: cur, attempts: cur.attempts + 1 };
  });
  if (step.kind === 'skipped') return { id: row.id, result: 'skipped' };
  if (step.kind === 'lost') return { id: row.id, result: 'lost' };
  if (step.kind === 'shadow') return { id: row.id, result: 'shadow' };
  if (step.kind === 'deferred') return { id: row.id, result: 'deferred' };
  if (step.kind === 'blocked') return { id: row.id, result: 'blocked', block: step.block };
  const claimed = step.row;
  /*
   * 보내기 전 준비(지금 이 계정의 기기 토큰)를 먼저 끝내고, 그 뒤에 마지막 확인(설정 · 코치 · 권리 · 사실 · 시계)을 한다(2026-12-11 감사 15 · GPT 검수) —
   * 예전에는 확인 뒤에 토큰 · 알림함을 기다리는 동안 끄기 · 순한 말 바꾸기 · 끝 시각이 지나도 옛 판정대로 보냈다.
   * 알림함 저장 후 설정 · 기기 · 읽음 · 시계를 다시 확인하고 바로 보낸다.
   */
  let g: Gate;
  let prepared: string[];
  try {
    const u0 = await loadNudgeUser(rt.db, row.userId, tick());
    prepared = u0 ? await ownedTokens(rt.db, { userId: row.userId, devices: claimed.kind === 'weekly' ? u0.weeklyDevices : u0.devices }) : [];
    g = await finalGate(rt, claimed, tick());
  } catch (e) {
    /* 아무것도 보내지 않았으니 집기를 되돌리고(다음 실행에서) 오류는 위로 */
    await withdrawClaim(rt.db, row.id, step.attempts, { status: 'pending' }).catch(() => undefined);
    throw e;
  }
  if (!g.ok) {
    if (g.release) {
      await withdrawClaim(rt.db, row.id, step.attempts, { status: 'pending' });
      return { id: row.id, result: 'deferred' };
    }
    await withdrawClaim(rt.db, row.id, step.attempts, { status: g.status, reason: g.block });
    return { id: row.id, result: 'blocked', block: g.block };
  }
  /* 마지막 확인이 본 기기만(그새 빠진 기기 · 다른 계정으로 옮긴 토큰은 보내지 않는다) */
  const allowed = new Set(g.devices.map((d) => d.token));
  const tokens = prepared.filter((t) => allowed.has(t));
  /* 확인하는 동안 시계가 끝 시각 · 실행 마감을 넘었으면 보내지 않는다 — 여기부터 보내기까지 기다림이 없다 */
  const at = tick();
  if (claimed.expiresAt && at.getTime() >= claimed.expiresAt.getTime()) {
    await withdrawClaim(rt.db, row.id, step.attempts, { status: 'expired', reason: 'expired' });
    return { id: row.id, result: 'blocked', block: 'expired' };
  }
  if (pastDeadline(rt, at)) {
    await withdrawClaim(rt.db, row.id, step.attempts, { status: 'pending' });
    return { id: row.id, result: 'deferred' };
  }
  /* 마지막 확인(한 문장) — 판정에 쓴 설정 · 코치 · 기기와 다르면 이번에는 보내지 않고 다음 실행에 새로 본다 */
  const look = await lastLook(rt.db, row.userId, tokens, step.attempts > 1 ? row.id : undefined);
  const center = coachDelivery(look?.common ?? null, at);
  if (!look || !look.active || look.hidden || center.mode === 'off') {
    await withdrawClaim(rt.db, row.id, step.attempts, { status: 'cancelled', reason: 'off' });
    return { id: row.id, result: 'blocked', block: 'off' };
  }
  if (JSON.stringify(look.prefs) !== JSON.stringify(g.prefs) || JSON.stringify(look.style) !== JSON.stringify(g.style) || !sameSet(look.owned, tokens) || tick().getTime() >= claimed.expiresAt.getTime()) {
    await withdrawClaim(rt.db, row.id, step.attempts, { status: 'pending' });
    return { id: row.id, result: 'deferred' };
  }
  // Save the chat, inbox entry and one-shot consumption together. No consumption
  // on a blocked claim, preview, dry run, missing comparison or transaction rollback.
  const kind = claimed.kind as NudgeKind;
  const rule = ruleFor(kind);
  const once = !!g.prefs.controls?.[kind]?.once;
  const prepareInbox = async (tx: Prisma.TransactionClient) => {
    await lockNudges(tx, row.userId);
    const live = await lastLook(tx, row.userId, []);
    const now = tick();
    if (!live?.active || coachDelivery(live.common, now).mode === 'off' ||
        JSON.stringify(live.prefs) !== JSON.stringify(look.prefs) ||
        JSON.stringify(live.style) !== JSON.stringify(look.style) ||
        pastDeadline(rt, now) || now >= claimed.expiresAt) return null;
    if (rule && rule !== 'weekly') {
      if (!g.chat || !ruleLive(live.prefs, rule, await aiGrantOf(tx, row.userId))) return null;
      await postToMain(tx, row.userId, { text: g.chat.text, act: g.chat.act, now });
    }
    if (!once) return live.prefs;
    const next = completeOnce(live.prefs, kind, randomUUID());
    await tx.coachProfile.update({ where: { userId: row.userId }, data: { notify: notifyJson(next) } });
    await tx.coachNudge.updateMany({
      where: { userId: row.userId, kind, status: 'pending' },
      data: { status: 'cancelled', reason: 'rule-off' },
    });
    return readNotifyPrefs(notifyJson(next));
  };
  const extra = claimed.kind === 'kang-start' ? { nudge: claimed.id, date: keyOfDbDate(claimed.localDate) } : undefined;
  const r = await sendSavedNotice(db, rt.push, {
    userId: row.userId, id: row.id, attempts: step.attempts, tokens: center.mode === 'push' ? tokens : [],
  }, { ...g.payload, expiresAt: claimed.expiresAt, data: extra }, look, tick, {
    deadline: rt.deadline,
    prepareInbox,
    ...(rule && rule !== 'weekly' ? {
      consentStillValid: async () => !!ruleLive(g.prefs, rule, await aiGrantOf(rt.db, row.userId)),
    } : {}),
    privateBody: g.payload.variant === 'default' ? undefined : nudgeBody(claimed.kind as NudgeKind, g.prefs.locale ?? 'ko').body,
  });
  if (r.why === 'item-blocked') {
    await withdrawClaim(rt.db, row.id, step.attempts, { status: 'cancelled', reason: 'stale' });
    return { id: row.id, result: 'blocked', block: 'stale' };
  }
  // A failed push cannot re-arm a one-shot already delivered to the inbox.
  if (once && r.outcome === 'failed') r.outcome = 'inbox-only';
  const status = await finish(rt.db, { id: row.id, expiresAt: claimed.expiresAt, attempts: step.attempts }, r.outcome, tick(), r.why, r.retry !== false);
  return { id: row.id, result: status === 'pending' ? 'retry' : r.outcome };
}

/**
 * 보낼 때가 온 줄들을 차례로(한 번에 limit 개) — 크론이 부른다. seen 에 이번 실행에서 본 줄을 더한다(같은 실행에서 다시 안 집음 — 던진 줄도 건너가
 * 건강한 줄이 밀리지 않게). 집기 전에 던진 줄은 결과에 'error' 로 남긴다(2026-12-11 감사 24 — 예전에는 버려 크론이 오류 0 으로 알렸다).
 */
export async function dispatchDue(rt: SendRuntime, limit = 100, seen: Set<string> = new Set()): Promise<DispatchResult[]> {
  const out: DispatchResult[] = [];
  for (const row of await dueRows(rt.db, clockOf(rt)(), limit, seen)) {
    seen.add(row.id);
    try {
      out.push(await dispatchRow(rt, row));
    } catch (e) {
      console.error('[coach nudge dispatch]', e instanceof Error ? e.message : 'unknown');
      out.push({ id: row.id, result: 'error' });
    }
  }
  return out;
}
