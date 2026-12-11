import 'server-only';
import { reviewLinkOf } from '@/lib/coach/review';
import type { CoachNudge } from '@prisma/client';
import { coachName } from '@/lib/coach/names';
import { effectiveRoughPush, readNotifyPrefs, type NotifyPrefs } from '@/lib/coach/notify-prefs';
import { readCoachStyle, strengthOf, type CoachStyle } from '@/lib/coach/style';
import { nudgeBody, type NudgeKind } from '@/lib/coach/proactive-copy';
import {
  choiEveningDecision,
  dispatchVerdict,
  kangStartDecision,
  parkReturnDecision,
  parkWeekDecision,
  weeklyDecision,
  type Decision,
  type DispatchBlock,
} from '@/lib/coach/proactive';
import { claim, dueRows, finish, generalPushOn, legacyReviewSent, lockNudges, sentTimes, type Db, type PushOutcome } from '@/lib/coach/nudge-ledger';
import { choiFacts, kangFacts, loadNudgeUser, parkReturnFacts, parkWeekFacts, weeklyFacts, type NudgeUser } from '@/lib/coach/proactive-plan';
import { keyOfDbDate } from '@/lib/nutrition/days';

/**
 * 코치가 먼저 보내는 시간 알림 보내기(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 4 · 5절). 서버 전용 · 생성 AI 0회.
 * 보내기 직전에 최신 설정 · 코치 · 권리 · 기록으로 다시 보고(lib/coach/proactive.ts dispatchVerdict — 같은 결정을 최신 사실로 다시 내려 그 사건이
 * 아직 맞는지까지), 사용자 잠금 안에서 상한을 센 뒤 장부 줄을 한 번만 집는다. 집은 줄 하나에 알림함 한 줄 + Expo 푸시 한 번.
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
  data: { link: string; kind: 'coach' };
  sound: 'default';
  /** 이때(UNIX 초)가 지나면 제공자가 전달하지 않는다 — 버릴 때 */
  expiration?: number;
};
export type PushTicket = { status: 'ok' } | { status: 'error'; error?: string };
export type PushResult = { ok: true; tickets: PushTicket[] } | { ok: false; certain: boolean; why: string };
/** 보내는 길 — 운영은 Expo, 시험은 가짜(세기만) */
export type PushSender = (messages: PushMessage[]) => Promise<PushResult>;

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** 요청이 나가기 전에 실패한 것만 '확실히 안 감' — 그 밖의 연결 오류 · 시간 초과 · 5xx 는 받았는지 모른다 */
const NOT_SENT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']);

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
  if (res.status >= 400 && res.status < 500) return { ok: false, certain: true, why: `http-${res.status}` };
  if (!res.ok) return { ok: false, certain: false, why: `http-${res.status}` };
  const json = (await res.json().catch(() => null)) as { data?: { status?: string; details?: { error?: string } }[] } | null;
  if (!Array.isArray(json?.data)) return { ok: false, certain: false, why: 'body' };
  return { ok: true, tickets: json.data.map((t) => (t.status === 'ok' ? { status: 'ok' as const } : { status: 'error' as const, error: t.details?.error })) };
};

/** 결과 → 장부. 하나라도 받았으면 보냄, 모두 거절이면 확실히 안 감, 모르면 모름 */
function outcomeOf(r: PushResult): { outcome: Exclude<PushOutcome, 'inbox-only'>; why?: string } {
  if (!r.ok) return r.certain ? { outcome: 'failed', why: r.why } : { outcome: 'unknown', why: r.why };
  if (r.tickets.some((t) => t.status === 'ok')) return { outcome: 'sent' };
  const why = r.tickets.find((t) => t.status === 'error')?.error;
  return { outcome: 'failed', why: why ? `ticket-${why}` : 'ticket-error' };
}

/** 보낼 계정과 그때 읽은 기기(토큰 · 앱) */
export type PushTarget = { userId: string; devices: readonly { token: string; app: string }[] };

/**
 * 그 기기들에 한 번 — 더는 안 받는 토큰(DeviceNotRegistered)은 지운다. 보내는 길이 던지면 '모름'.
 * 주인 다시 확인(2026-12-11 독립 검토): 기기는 잠금 · 집기 전에 읽었고, 그사이 같은 토큰이 다른 계정으로 넘어갈 수 있다(app/actions/push.ts — 같은 폰에
 * 다른 계정으로 로그인). Expo 를 부르기 바로 전에 그 계정 · 같은 앱 것인 토큰만 남긴다. 지우기도 그 계정 · 앱의 줄만.
 */
export async function pushOnce(
  db: Db,
  sender: PushSender,
  target: PushTarget,
  m: { title: string; body: string; link: string; expiresAt?: Date }
): Promise<{ outcome: PushOutcome; why?: string }> {
  const wanted = target.devices.filter((d) => d.token);
  const still = wanted.length
    ? await db.pushDevice.findMany({ where: { userId: target.userId, token: { in: wanted.map((d) => d.token) } }, select: { token: true, app: true } })
    : [];
  const owned = new Set(still.map((d) => `${d.app}\u0000${d.token}`));
  const tokens = wanted.filter((d) => owned.has(`${d.app}\u0000${d.token}`)).map((d) => d.token);
  if (!tokens.length) return { outcome: 'inbox-only' };
  const messages: PushMessage[] = tokens.map((to) => ({
    to,
    title: m.title,
    body: m.body,
    data: { link: m.link, kind: 'coach' },
    sound: 'default',
    ...(m.expiresAt ? { expiration: Math.floor(m.expiresAt.getTime() / 1000) } : {}),
  }));
  let r: PushResult;
  try {
    r = await sender(messages);
  } catch {
    return { outcome: 'unknown', why: 'sender-threw' };
  }
  if (r.ok) {
    const dead = r.tickets.flatMap((t, i) => (t.status === 'error' && t.error === 'DeviceNotRegistered' && tokens[i] ? [tokens[i]] : []));
    if (dead.length) await db.pushDevice.deleteMany({ where: { token: { in: dead }, userId: target.userId } }).catch(() => undefined);
  }
  return outcomeOf(r);
}

/* ─────────── 누르면 가는 곳 · 본문 ─────────── */

/** 기록 탭의 그 운동(native/src/records/intent.ts 의 '/records?date=…&cat=training&id=training:<id>') */
const recordLink = (date: string, sessionId: string) => `/records?date=${date}&cat=training&id=${encodeURIComponent(`training:${sessionId}`)}`;

export const NUDGE_LINKS: Record<NudgeKind, string> = {
  /* 코치 탭 — 주간 리뷰 카드가 맨 위. 보낼 때는 돌아보는 그 주를 싣는다(payloadOf · review.ts reviewLinkOf) — 이것은 주를 모를 때만 */
  weekly: '/coach',
  /* 앱 트레이닝 첫 화면(오늘 운동 카드) — 껍데기가 '/training' 을 트레이닝 홈으로 연다 */
  'kang-start': '/training',
  'park-week': '/records?cat=training',
  'park-return': '/records?cat=training',
  /* 기록 탭의 통계(비교 기준과 숫자) */
  'choi-evening': '/records?cat=training&view=stats',
};

export type NudgePayload = { title: string; body: string; variant: 'default' | 'summary' | 'rough'; link: string };

/** 보낼 글 — 제목은 지금 코치의 그 언어 이름, 본문은 고른 미리보기 · 거친 문구 효력을 보내기 직전에 본 값으로 */
export function payloadOf(
  kind: NudgeKind,
  prefs: NotifyPrefs,
  style: CoachStyle,
  extra: { choi?: { weekday: number; thisWeek: number; lastWeek: number } | null; session?: { date: string; id: string } | null; week?: string | null } = {}
): NudgePayload {
  const locale = prefs.locale ?? 'ko';
  const rough = kind === 'kang-start' && effectiveRoughPush(prefs, strengthOf(style) === 'tough');
  const summary = kind === 'choi-evening' && prefs.preview === 'summary' ? (extra.choi ?? null) : null;
  const text = nudgeBody(kind, locale, { rough, summary });
  const link =
    (kind === 'park-week' || kind === 'park-return') && extra.session
      ? recordLink(extra.session.date, extra.session.id)
      : kind === 'weekly' && extra.week
        ? reviewLinkOf(extra.week)
        : NUDGE_LINKS[kind];
  return { title: coachName(style.coach, locale).full, body: text.body, variant: text.variant, link };
}

/* ─────────── 보내기 직전 확인 ─────────── */

type Recheck = { decision: Decision | null; choi?: { weekday: number; thisWeek: number; lastWeek: number }; session?: { date: string; id: string } | null };

/** 같은 결정을 최신 사실로 다시 — 같은 사건 · 같은 보낼 때(최분석은 같은 지문)가 나와야 아직 맞다 */
async function recheck(db: Db, row: CoachNudge, u: NudgeUser, now: Date): Promise<Recheck> {
  const prefs = u.prefs;
  const coach = u.style.coach;
  if (!prefs.on || !prefs.tz) return { decision: null };
  const date = keyOfDbDate(row.localDate);
  const kind = row.kind as NudgeKind;
  if (kind === 'kang-start') return { decision: kangStartDecision({ prefs, coach, localDate: date, ...(await kangFacts(db, u, date)), now }) };
  if (kind === 'choi-evening') {
    const f = await choiFacts(db, u, date);
    return { decision: choiEveningDecision({ prefs, coach, localDate: date, ...f, now }), choi: { weekday: f.weekday, thisWeek: f.thisWeek, lastWeek: f.lastWeek } };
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

const stillTrueOf = (row: CoachNudge, d: Decision | null) =>
  !!d &&
  d.ok &&
  d.candidate.eventKey === row.eventKey &&
  d.candidate.dueAt.getTime() === row.dueAt.getTime() &&
  (row.kind !== 'choi-evening' || (d.candidate.fingerprint ?? null) === (row.fingerprint ?? null));

/** 보내기 직전의 막힘 — dispatchVerdict 의 것 + 'already-sent'(배포 날 옛 코드가 같은 주 리뷰를 이미 보냄) */
export type SendBlock = DispatchBlock | 'already-sent';

export type DispatchResult =
  | { id: string; result: 'sent' | 'unknown' | 'failed' | 'retry' | 'inbox-only' }
  | { id: string; result: 'blocked'; block: SendBlock }
  | { id: string; result: 'shadow' | 'skipped' | 'lost' };

export type SendRuntime = { db: Db; now: Date; push: PushSender; shadow?: boolean };

/**
 * 장부 줄 하나 보내기. 사실 · 권리 · 기기는 잠금 밖에서 읽고(빠른 읽기), 설정 · 코치 · 상한 · 같은 날 기존 알림은 사용자 잠금 안에서 다시 읽어
 * 판정과 집기를 한 트랜잭션으로 한다. 같은 줄을 둘이 동시에 집어도 'pending → sending' 은 하나만 이긴다(진 쪽은 아무것도 안 보낸다).
 */
export async function dispatchRow(rt: SendRuntime, row: CoachNudge): Promise<DispatchResult> {
  if (row.status !== 'pending') return { id: row.id, result: 'skipped' };
  const u = await loadNudgeUser(rt.db, row.userId);
  if (!u) {
    await rt.db.coachNudge.updateMany({ where: { id: row.id, status: 'pending' }, data: { status: 'cancelled', reason: 'no-rights' } });
    return { id: row.id, result: 'blocked', block: 'no-rights' };
  }
  const re = await recheck(rt.db, row, u, rt.now);
  const db = rt.db as Extract<Db, { $transaction: unknown }>;
  const step = await db.$transaction(async (tx) => {
    await lockNudges(tx, row.userId);
    const cur = await tx.coachNudge.findUnique({ where: { id: row.id } });
    if (!cur || cur.status !== 'pending') return { kind: 'skipped' as const };
    /* 배포 날의 전환 — 옛 코드의 주간 리뷰가 20시간 안에 이미 갔으면 이 주는 보내지 않는다(같은 잠금 안이라 그새 간 것도 본다) */
    if (cur.kind === 'weekly' && (await legacyReviewSent(tx, row.userId, rt.now))) {
      await tx.coachNudge.updateMany({ where: { id: cur.id, status: 'pending' }, data: { status: 'cancelled', reason: 'already-sent' } });
      return { kind: 'blocked' as const, block: 'already-sent' as SendBlock };
    }
    /* 설정 · 코치는 잠금 안에서 다시 — 그새 끄기 · 쉬기 · 코치 바꾸기를 했으면 그것이 이긴다 */
    const prof = await tx.coachProfile.findUnique({ where: { userId: row.userId }, select: { status: true, nudges: true, notify: true, style: true } });
    const prefs = readNotifyPrefs(prof?.notify);
    const style = readCoachStyle(prof?.style);
    const rights = u.rights && prof?.status === 'active' && prof.nudges === true;
    const kind = cur.kind as NudgeKind;
    const v = dispatchVerdict({
      row: { kind, coach: cur.coach, localDate: keyOfDbDate(cur.localDate), timeZone: cur.timeZone, dueAt: cur.dueAt, expiresAt: cur.expiresAt },
      prefs,
      coachNow: style.coach,
      rights,
      hasPush: u.tokens.length > 0,
      stillTrue: stillTrueOf(cur, re.decision),
      sent: await sentTimes(tx, row.userId, new Date(rt.now.getTime() - 8 * 86_400_000), rt.shadow === true),
      generalPushToday: await generalPushOn(tx, row.userId, keyOfDbDate(cur.localDate), cur.timeZone, rt.now),
      now: rt.now,
    });
    if (!v.send) {
      await tx.coachNudge.updateMany({ where: { id: cur.id, status: 'pending' }, data: { status: v.block === 'expired' ? 'expired' : 'cancelled', reason: v.block } });
      return { kind: 'blocked' as const, block: v.block };
    }
    if (rt.shadow) {
      /* 그림자 — 보낼 것이었다는 기록만(알림함 · 푸시 없음). 그림자 동안은 상한에 센다(같은 빈도를 흉내) */
      await tx.coachNudge.updateMany({ where: { id: cur.id, status: 'pending' }, data: { status: 'suppressed', reason: 'shadow', sentAt: rt.now } });
      return { kind: 'shadow' as const };
    }
    if (!(await claim(tx, cur.id, rt.now, cur.dueAt))) return { kind: 'lost' as const };
    const payload = payloadOf(kind, prefs, style, { choi: re.choi ?? null, session: re.session ?? null, week: kind === 'weekly' ? cur.eventKey.slice('weekly:'.length) : null });
    /* 알림함은 처음 집을 때 한 줄만 — 확실히 안 간 푸시를 다시 해 볼 때는 다시 만들지 않는다 */
    if (cur.attempts === 0) await tx.notification.create({ data: { userId: row.userId, kind: 'coach', title: payload.title, body: payload.body, link: payload.link } });
    return { kind: 'claimed' as const, payload, attempts: cur.attempts + 1, expiresAt: cur.expiresAt };
  });
  if (step.kind === 'skipped') return { id: row.id, result: 'skipped' };
  if (step.kind === 'lost') return { id: row.id, result: 'lost' };
  if (step.kind === 'shadow') return { id: row.id, result: 'shadow' };
  if (step.kind === 'blocked') return { id: row.id, result: 'blocked', block: step.block };
  const r = await pushOnce(rt.db, rt.push, { userId: row.userId, devices: row.kind === 'weekly' ? u.weeklyDevices : u.devices }, { ...step.payload, expiresAt: step.expiresAt });
  const status = await finish(rt.db, { id: row.id, expiresAt: step.expiresAt, attempts: step.attempts }, r.outcome, rt.now, r.why);
  return { id: row.id, result: status === 'pending' ? 'retry' : r.outcome };
}

/** 보낼 때가 온 줄들을 차례로(한 번에 limit 개) — 크론이 부른다. seen 에 이번 실행에서 본 줄을 더한다(같은 실행에서 다시 안 집음) */
export async function dispatchDue(rt: SendRuntime, limit = 100, seen: Set<string> = new Set()): Promise<DispatchResult[]> {
  const out: DispatchResult[] = [];
  for (const row of await dueRows(rt.db, rt.now, limit, seen)) {
    seen.add(row.id);
    try {
      out.push(await dispatchRow(rt, row));
    } catch (e) {
      console.error('[coach nudge dispatch]', e instanceof Error ? e.message : 'unknown');
    }
  }
  return out;
}
