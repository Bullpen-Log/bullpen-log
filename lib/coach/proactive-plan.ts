import 'server-only';
import type { PushTarget } from '@/lib/coach/proactive-send';
import type { Prisma } from '@prisma/client';
import { activeEntitlementWhere } from '@/lib/coach-access';
import { isOwner } from '@/lib/permissions';
import { healthConsentFor } from '@/lib/analysis-consent-store';
import { readNotifyPrefs, type NotifyPrefs } from '@/lib/coach/notify-prefs';
import { readCoachStyle, type CoachStyle } from '@/lib/coach/style';
import { NUDGE_KINDS_OF } from '@/lib/coach/notify-view';
import type { NudgeKind } from '@/lib/coach/proactive-copy';
import { RULE_KINDS } from '@/lib/coach/rules';
import { ruleHits } from '@/lib/coach/rule-facts';
import { localPartsOf, mondayOf, zonedToUtc } from '@/lib/coach/proactive-time';
import {
  choiEveningDecision,
  kangStartDecision,
  normalizeChoiFingerprint,
  parkReturnDecision,
  parkWeekDecision,
  weeklyDecision,
  weeklyReviewWeek,
  type Decision,
  type NudgeBlock,
} from '@/lib/coach/proactive';
import { PERSONAL_KINDS, REOPENABLE_REASONS, REPLY_KIND, SENTISH, cancelPendingKey, cancelPendingKinds, decide, legacyReviewSent, reopen, type Db } from '@/lib/coach/nudge-ledger';
import { appsFor, isExpoToken, type AppName } from '@/lib/notify-rules';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { shiftDateKey } from '@/lib/pitch-stats';
import { prisma } from '@/lib/prisma';
import { ORG_THEME_KEY } from '@/lib/org/team-work';
import type { DaySlot } from '@/lib/coach/week';

/**
 * 코치가 먼저 보내는 시간 알림 — 한 사용자의 사실을 모아 순수 결정(lib/coach/proactive.ts)을 부르고 장부(lib/coach/nudge-ledger.ts)에 적는다.
 * 서버 전용 · 생성 AI 0회(lib/coach/ai · Anthropic SDK 를 부르지 않는다). 전 회원을 훑지 않는다 — 크론은 알림을 켠 계정만, 운동 · 기록 저장은 그 사람만.
 *
 * 권리: 코치 진행 중(status 'active') · 기존 '코치가 먼저 말 걸기'(우산, nudges) · 시간 알림 켬(notify.on, 시간대 확인) · 유료(coachPaid).
 * 표본(설계 3절): 마친 정규 운동만 — 회복 · 조직(코치가 적은 운동만 있는 판) · 중단 · 뒤늦게 적은 기록(시작 시각의 현지 날짜와 판 날짜가 하루 넘게 다름)은
 * 뺀다. 완료 시각은 실제 기록(TrainingSession.endedAt, 없으면 마칠 때 적은 finishNote.at) — 크론이 본 때가 아니다.
 * 운동을 안 했다고 단정하지 않는다 — 여기서 아는 것은 싱커에 기록이 있나 없나뿐이다.
 */

/** 이 길이 다루는 계정 하나 — 설정 · 코치 · 권리 · 싱커 푸시 기기 */
export type NudgeUser = {
  id: string;
  role: string | null;
  prefs: NotifyPrefs;
  style: CoachStyle;
  /** 코치 진행 중 · 먼저 말 걸기 켬 · 유료(시간 알림 켬은 따로 — dispatchVerdict 가 'off' 로 가른다) */
  rights: boolean;
  /** 싱커 앱의 Expo 푸시 토큰 — 행동 알림(김강단 · 박응원 · 최분석)은 이 기기로만 */
  tokens: string[];
  /** 주간 리뷰 토큰 — 기존 주간 리뷰처럼 싱커가 먼저, 없으면 덕아웃 앱(lib/notify-rules.ts appsFor) */
  weeklyTokens: string[];
  /** 위 두 목록의 (토큰, 앱) — 보내기 직전 주인을 다시 확인할 때 쓴다(proactive-send pushOnce) */
  devices: PushTarget['devices'];
  weeklyDevices: PushTarget['devices'];
};

/**
 * 코치 권리(유료) — lib/coach-access.ts coachPaid 와 같은 조건을 받은 DB(트랜잭션)로 읽는다(2026-12-11 감사 15: 보내기 직전 잠금 안 · 제공자 바로 전에
 * 다시 읽어야 해서. coachPaid 는 늘 바깥 연결로 읽어 트랜잭션 안에서 쓸 수 없다). 대표관리자는 늘.
 */
export async function coachPaidIn(db: Db, user: { id: string; role: string | null | undefined }, now: Date): Promise<boolean> {
  if (isOwner(user.role)) return true;
  return (await db.entitlement.count({ where: { userId: user.id, ...activeEntitlementWhere(now) } })) > 0;
}

/** 이 길이 다루는 계정 하나를 읽는다 — db 가 트랜잭션이면 그 안에서(권리 · 기기 · 설정 모두). now 는 권리를 볼 때 */
export async function loadNudgeUser(db: Db, userId: string, now: Date = new Date()): Promise<NudgeUser | null> {
  /* 계정 · 코치 설정을 따로 차례로 읽는다 — 관계를 한 번에 고르면 Prisma 가 트랜잭션의 한 연결에 질의를 겹쳐 보낸다 */
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (!user) return null;
  const p = await db.coachProfile.findUnique({ where: { userId }, select: { status: true, nudges: true, style: true, notify: true } });
  const devices = await db.pushDevice.findMany({ where: { userId }, select: { token: true, app: true } });
  const active = p?.status === 'active' && p.nudges === true;
  const weeklyApps = new Set(appsFor('coach', new Set(devices.map((d) => d.app as AppName))));
  return {
    id: user.id,
    role: user.role,
    prefs: readNotifyPrefs(p?.notify),
    style: readCoachStyle(p?.style),
    rights: active && (await coachPaidIn(db, { id: user.id, role: user.role }, now)),
    tokens: devices.filter((d) => d.app === 'sinker' && isExpoToken(d.token)).map((d) => d.token),
    weeklyTokens: devices.filter((d) => weeklyApps.has(d.app as AppName) && isExpoToken(d.token)).map((d) => d.token),
    devices: devices.filter((d) => d.app === 'sinker' && isExpoToken(d.token)),
    weeklyDevices: devices.filter((d) => weeklyApps.has(d.app as AppName) && isExpoToken(d.token)),
  };
}

/**
 * 여러 읽기 — 바깥 연결이면 같이, 트랜잭션(연결 하나 — 보내기 직전 잠금 안)이면 차례로. 한 pg 연결에 질의를 겹쳐 보내지 않는다(pg 가 곧 막는다).
 * 트랜잭션 클라이언트는 여는 쪽이 serialDb 로 표시한다(Prisma 7 의 트랜잭션 클라이언트도 $transaction 함수를 내줘 모양으로는 못 가른다).
 */
const SERIAL = new WeakSet<object>();
export function serialDb<T extends object>(tx: T): T {
  SERIAL.add(tx);
  return tx;
}
async function reads<T extends unknown[]>(db: Db, ...fns: { [K in keyof T]: () => Promise<T[K]> }): Promise<T> {
  if (!SERIAL.has(db)) return (await Promise.all(fns.map((f) => f()))) as T;
  const out: unknown[] = [];
  for (const f of fns) out.push(await f());
  return out as T;
}

/* ─────────── 표본 — 마친 정규 운동 ─────────── */

const SESSION_SELECT = { id: true, date: true, status: true, themeKey: true, startedAt: true, endedAt: true, plan: true } as const;
type SessionRow = Prisma.TrainingSessionGetPayload<{ select: typeof SESSION_SELECT }>;
export type RegularSession = { id: string; date: string; localDate: string; startedAt: Date; completedAt: Date };

const dayGap = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** 판을 닫을 때 적은 때(lib/workout/finish.ts — finishNote.at) */
const finishAt = (plan: Prisma.JsonValue): Date | null => {
  const at = plan && typeof plan === 'object' && !Array.isArray(plan) ? (plan as { finishNote?: { at?: unknown } }).finishNote?.at : null;
  const t = typeof at === 'string' ? new Date(at) : null;
  return t && Number.isFinite(t.getTime()) ? t : null;
};

/** 마친 정규 운동이면 그 표본, 아니면 null(회복 · 조직 판 · 중단 · 뒤늦게 적은 기록 · 완료 시각 모름) */
export function regularOf(s: SessionRow, tz: string): RegularSession | null {
  if (s.status !== 'FINISHED' || s.themeKey === 'recovery' || s.themeKey === ORG_THEME_KEY) return null;
  const completedAt = s.endedAt ?? finishAt(s.plan);
  if (!completedAt || completedAt.getTime() < s.startedAt.getTime()) return null;
  const date = keyOfDbDate(s.date);
  const localDate = localPartsOf(s.startedAt, tz).date;
  if (Math.abs(dayGap(date, localDate)) > 1) return null;
  return { id: s.id, date, localDate, startedAt: s.startedAt, completedAt };
}

/** 현지 날짜 from ~ to 의 마친 정규 운동(시작 시각의 현지 날짜로) */
async function regularIn(db: Db, userId: string, tz: string, from: string, to: string): Promise<RegularSession[]> {
  const rows = await db.trainingSession.findMany({
    where: { userId, status: 'FINISHED', startedAt: { gte: new Date(`${shiftDateKey(from, -2)}T00:00:00Z`), lt: new Date(`${shiftDateKey(to, 2)}T00:00:00Z`) } },
    orderBy: { startedAt: 'asc' },
    select: SESSION_SELECT,
  });
  return rows.flatMap((r) => {
    const x = regularOf(r, tz);
    return x && x.localDate >= from && x.localDate <= to ? [x] : [];
  });
}

/** 습관 시각 제안의 표본 — 최근 6주(+여유)의 마친 정규 운동 시작 시각 */
export async function habitSamples(db: Db, userId: string, tz: string, today: string): Promise<Date[]> {
  return (await regularIn(db, userId, tz, shiftDateKey(today, -43), today)).map((s) => s.startedAt);
}

/** 그 현지 날짜의 UTC 범위(0시 ~ 다음 날 0시) — 그 시각이 없거나 두 번 있으면 null */
function dayRange(localDate: string, tz: string): { gte: Date; lt: Date } | null {
  const a = zonedToUtc(localDate, 0, tz);
  const b = zonedToUtc(shiftDateKey(localDate, 1), 0, tz);
  return a.ok && b.ok ? { gte: a.at, lt: b.at } : null;
}

/** 그 현지 날짜에 연 운동이 있나(상태 상관없이 — 시작했으면 재촉하지 않는다) */
async function startedOn(db: Db, userId: string, localDate: string, tz: string): Promise<boolean> {
  const r = dayRange(localDate, tz);
  const s = await db.trainingSession.findFirst({
    where: { userId, OR: [{ date: dbDate(localDate) }, ...(r ? [{ startedAt: r }] : [])] },
    select: { id: true },
  });
  return !!s;
}

const repliedOn = async (db: Db, userId: string, localDate: string) =>
  !!(await db.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey: `${REPLY_KIND}:${localDate}` } }, select: { id: true } }));

/* ─────────── 사실 — 코치마다 ─────────── */

export type KangFacts = { planned: boolean; restSignal: boolean; started: boolean; replied: boolean; recentKang: { localDate: string; followed: boolean }[] };

/**
 * 김강단 시작 알림의 사실. planned: 그날 코치 칸에 운동 · 프로그램 · 메커니즘이 있고 쉬기 · 건너뜀 · 지난 계획(late)이 아님.
 * restSignal: 그날 체크인의 어깨 · 팔꿈치 통증(건강정보 동의가 지금 유효할 때만 읽는다) · 그날 운동을 회복으로 골랐거나 회복 테마로 만듦.
 */
export async function kangFacts(db: Db, u: NudgeUser, localDate: string, exclude?: string): Promise<KangFacts> {
  const tz = u.prefs.tz as string;
  const [week, setup, consent, started, replied, sent] = await reads(
    db,
    () => db.coachWeek.findUnique({ where: { userId_weekStart: { userId: u.id, weekStart: dbDate(mondayOf(localDate)) } }, select: { slots: true } }),
    () => db.dailyTrainingSetup.findUnique({ where: { userId_date: { userId: u.id, date: dbDate(localDate) } }, select: { preferredWorkout: true, plan: true } }),
    () => healthConsentFor(u.id, db),
    () => startedOn(db, u.id, localDate, tz),
    () => repliedOn(db, u.id, localDate),
    /* 최근 보낸 김강단 시작 알림 — 지금 보내려고 집은 그 줄(exclude)은 빼고(2026-12-11 감사 15: 제공자 바로 전 확인에서 자기 줄을 '보낸 것'으로 셌다) */
    () =>
      db.coachNudge.findMany({
        where: { userId: u.id, kind: 'kang-start', status: { in: [...SENTISH] }, ...(exclude ? { id: { not: exclude } } : {}) },
        orderBy: { sentAt: 'desc' },
        take: 2,
        select: { localDate: true },
      })
  );
  const slot = ((week?.slots ?? []) as unknown as DaySlot[]).find((s) => s.date === localDate);
  const planned =
    !!slot &&
    !slot.late &&
    slot.items.some((x) => x.kind === 'train' || x.kind === 'program' || x.kind === 'mechanics') &&
    !slot.items.some((x) => x.kind === 'rest') &&
    !slot.reasons.includes('skipped');
  const theme = setup?.plan && typeof setup.plan === 'object' && !Array.isArray(setup.plan) ? (setup.plan as { theme?: { key?: unknown } }).theme?.key : null;
  let pain = false;
  if (consent.valid) {
    const ci = await db.dailyCheckin.findUnique({ where: { userId_date: { userId: u.id, date: dbDate(localDate) } }, select: { shoulder: true, elbow: true } });
    pain = ci?.shoulder === '통증' || ci?.elbow === '통증';
  }
  const recentKang = [];
  for (const r of sent) {
    const d = keyOfDbDate(r.localDate);
    recentKang.push({ localDate: d, followed: (await startedOn(db, u.id, d, tz)) || (await repliedOn(db, u.id, d)) });
  }
  return { planned, restSignal: pain || setup?.preferredWorkout === '회복' || theme === 'recovery', started, replied, recentKang };
}

export type ParkWeekFacts = { achieved: boolean; achievedAt: Date; sessionId: string | null; sessionDate: string | null; planned: number; done: number };

/**
 * 박응원 이번 주 목표 — 그 주 코치 칸의 운동 날(운동 · 프로그램, 지난 계획 제외) 수만큼 서로 다른 날에 정규 운동을 마쳤나.
 * 달성한 때 = 그 수를 채운 운동의 완료 시각(기록 그대로 · 크론 시각이 아니다).
 */
export async function parkWeekFacts(db: Db, u: NudgeUser, weekStart: string): Promise<ParkWeekFacts> {
  const tz = u.prefs.tz as string;
  const [week, sessions] = await reads(
    db,
    () => db.coachWeek.findUnique({ where: { userId_weekStart: { userId: u.id, weekStart: dbDate(weekStart) } }, select: { slots: true } }),
    () => regularIn(db, u.id, tz, weekStart, shiftDateKey(weekStart, 6))
  );
  const planned = ((week?.slots ?? []) as unknown as DaySlot[]).filter((s) => !s.late && s.items.some((x) => x.kind === 'train' || x.kind === 'program')).length;
  const days = new Set<string>();
  let hit: RegularSession | null = null;
  for (const s of [...sessions].sort((a, b) => a.completedAt.getTime() - b.completedAt.getTime())) {
    if (days.has(s.localDate)) continue;
    days.add(s.localDate);
    if (planned > 0 && days.size === planned) hit = s;
  }
  return { achieved: !!hit, achievedAt: hit?.completedAt ?? new Date(0), sessionId: hit?.id ?? null, sessionDate: hit?.date ?? null, planned, done: days.size };
}

export type ParkReturnFacts = { session: RegularSession; gapDays: number | null };

/**
 * 박응원 다시 시작 — 그 운동이 마친 정규 운동(축하할 사건)이면, 그 앞에 기록된 마지막 훈련 날과의 빈 날 수(앞선 기록이 없으면 null — 첫 운동은
 * 다시 시작이 아니다). 빈 날은 넉넉하게 센다: 회복 · 조직(코치가 적은) · 중단한 판 · 뒤늦게 적은 기록 · 던진 투구 기록도 그날 훈련한 것으로 본다 —
 * 그 사이 훈련한 사람에게 '다시 시작'이라고 잘못 말하지 않게(표본에서 빼는 것은 축하할 운동 쪽뿐이다).
 */
export async function parkReturnFacts(db: Db, u: NudgeUser, sessionId: string): Promise<ParkReturnFacts | null> {
  const tz = u.prefs.tz as string;
  const row = await db.trainingSession.findFirst({ where: { id: sessionId, userId: u.id }, select: SESSION_SELECT });
  const session = row && regularOf(row, tz);
  if (!row || !session) return null;
  const day = dbDate(session.date);
  const [prevSession, prevPitch] = await reads(
    db,
    () => db.trainingSession.findFirst({ where: { userId: u.id, id: { not: row.id }, date: { lt: day } }, orderBy: { date: 'desc' }, select: { date: true } }),
    () => db.pitchLog.findFirst({ where: { userId: u.id, date: { lt: day }, pitchCount: { gt: 0 } }, orderBy: { date: 'desc' }, select: { date: true } })
  );
  const prev = [prevSession?.date, prevPitch?.date].filter((d): d is Date => !!d).map(keyOfDbDate).sort().at(-1);
  return { session, gapDays: prev ? dayGap(prev, session.date) - 1 : null };
}

export type ChoiFacts = { newToday: boolean; thisWeek: number; lastWeek: number; lastFingerprint: string | null; weekday: number };

/**
 * 최분석 — 이번 주 그 요일까지 · 지난주 같은 요일까지 마친 정규 운동 날 수, 오늘 새 기록, 지난번 보낸 요약의 지문.
 * exclude — 지금 보내려고 집은 그 줄(제공자 바로 전 확인에서 자기 지문을 '지난번'으로 보지 않게, 2026-12-11 감사 15)
 */
export async function choiFacts(db: Db, u: NudgeUser, localDate: string, exclude?: string): Promise<ChoiFacts> {
  const tz = u.prefs.tz as string;
  const monday = mondayOf(localDate);
  const [sessions, last] = await reads(
    db,
    () => regularIn(db, u.id, tz, shiftDateKey(monday, -7), localDate),
    () =>
      db.coachNudge.findFirst({
        where: { userId: u.id, kind: 'choi-evening', status: { in: [...SENTISH] }, ...(exclude ? { id: { not: exclude } } : {}) },
        orderBy: { sentAt: 'desc' },
        select: { fingerprint: true, localDate: true },
      })
  );
  const dates = new Set(sessions.map((s) => s.localDate));
  const lastSame = shiftDateKey(localDate, -7);
  return {
    newToday: dates.has(localDate),
    thisWeek: [...dates].filter((d) => d >= monday && d <= localDate).length,
    lastWeek: [...dates].filter((d) => d >= shiftDateKey(monday, -7) && d <= lastSame).length,
    /* 예전 지문(주 없음)은 그 줄의 주를 붙여 견준다(2026-12-11 감사 18) */
    lastFingerprint: last ? normalizeChoiFingerprint(last.fingerprint, keyOfDbDate(last.localDate)) : null,
    weekday: new Date(`${localDate}T12:00:00Z`).getUTCDay(),
  };
}

/**
 * 주간 리뷰 — 그 주에 저장한 운동(마친 판) · 투구 기록이나 확인할 목표가 있나. 그리고 그 계정의 그 주 코치 틀(CoachWeek)이 있나 — 새 길의 알림은 코치 탭에서
 * 그 주 리뷰를 여는데 리뷰는 그 틀에서 만든다(app/actions/coach.ts reviewOf). 틀이 없으면 열어도 리뷰가 없어 보내지 않는다(2026-12-11 최종 검수).
 * 새 길(정하기 · 보내기 직전 확인)만 쓴다 — 시간 알림을 안 켠 계정의 기존 일요일 크론(notices.ts)은 예전 그대로.
 */
export async function weeklyFacts(db: Db, userId: string, reviewWeek: string): Promise<boolean> {
  const range = { gte: dbDate(reviewWeek), lte: dbDate(shiftDateKey(reviewWeek, 6)) };
  const owned = await db.coachWeek.findUnique({ where: { userId_weekStart: { userId, weekStart: dbDate(reviewWeek) } }, select: { userId: true } });
  if (!owned) return false;
  const [s, p, g] = await reads(
    db,
    () => db.trainingSession.findFirst({ where: { userId, status: 'FINISHED', date: range }, select: { id: true } }),
    () => db.pitchLog.findFirst({ where: { userId, date: range }, select: { id: true } }),
    () => db.coachGoal.findFirst({ where: { userId, status: 'open' }, select: { id: true } })
  );
  return !!(s || p || g);
}

/* ─────────── 정하기 ─────────── */

export type PlanResult = { kind: NudgeKind; eventKey: string; result: 'inserted' | 'updated' | 'kept' | 'exists' | 'cancelled' | 'reopened' | 'merged' | 'already-sent' | NudgeBlock };
export type PlanOptions = {
  /**
   * 'ensure' — 크론 · 저장 뒤: 같은 열쇠 줄이 이미 있으면 손대지 않는다(사실이 맞을 때만 새 줄).
   * 'replan' — 설정을 바꾼 뒤: 아직 안 집힌 줄의 보낼 때 · 버릴 때를 새 설정에 맞추고, 설정 때문에 그 사건을 보낼 수 없게 된 줄(시작 시각 없음 · 조용한 시간 ·
   * 그 시각이 없음 · 이미 지남)은 그 까닭으로 취소한다. 끄기 · 쉬기 · 권리 · 사실(시작함 · 기록 없음 …)은 보내기 직전 확인이 막는다(그새 다시 켜면 그대로 간다).
   */
  mode?: 'ensure' | 'replan';
  /** 볼 종류(없으면 지금 코치가 보내는 것 전부) */
  kinds?: readonly NudgeKind[];
  /** 박응원 다시 시작을 볼 운동(없으면 최근 12시간에 마친 운동) */
  sessionIds?: readonly string[];
  /** 그림자 모드 — 주간 리뷰는 정하지 않는다(그동안 기존 일요일 크론이 모든 계정에 보낸다, 실제 리뷰를 잃지 않게) */
  shadow?: boolean;
};

const PARK_CATCHUP_MS = 12 * 3_600_000;
/** 같은 차례로 본다 — 다시 시작을 먼저(같은 운동이 이번 주 목표도 채우면 하나로 합친다) */
const ORDER: readonly NudgeKind[] = ['kang-start', 'choi-evening', 'park-return', 'park-week', 'weekly', 'rule-game', 'rule-bullpen'];
/** 다시 정할 때 바로 취소하는 막힘 — 설정 때문에 그 사건을 그때 보낼 수 없게 된 것 */
const REPLAN_CANCEL: ReadonlySet<NudgeBlock> = new Set<NudgeBlock>(['paused', 'no-start-time', 'quiet', 'time-gap', 'time-ambiguous', 'late', 'next-day']);
const weekdayOfDate = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
/** today(포함)부터 7일 안의 그 요일 날짜 */
export const nextWeekday = (today: string, day: number) => shiftDateKey(today, (day - weekdayOfDate(today) + 7) % 7);

/**
 * 한 사건 — sched 는 사실 없이 설정만으로 본 결정(보낼 때 · 버릴 때가 설정에만 달린 종류: 김강단 · 주간). full 은 사실까지 읽은 결정.
 * sched 가 있으면 사실을 읽기 전에 먼저 보고(막히면 읽지 않는다), 다시 정할 때 이미 있는 pending 줄의 때를 맞추는 데 쓴다.
 */
type Step = { kind: NudgeKind; eventKey: string; sched?: () => Decision; full: () => Promise<Decision> };

async function runStep(db: Db, userId: string, mode: 'ensure' | 'replan', s: Step): Promise<PlanResult> {
  const out = (result: PlanResult['result']): PlanResult => ({ kind: s.kind, eventKey: s.eventKey, result });
  const row = await db.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey: s.eventKey } }, select: { status: true, reason: true, attempts: true } });
  /*
   * 설정 때문에 취소됐고 한 번도 시도하지 않은 줄 — 지금 설정 · 사실로 다시 보고 아직 그 창 안이면 다시 연다(2026-12-11 감사 20: 끈 채 보낼 때가 와 'off' 로
   * 끝난 줄은 같은 창에 다시 켜도 영영 안 갔다). 사실까지 읽은 결정으로만(설정만 본 결정으로 열지 않는다). 보냈거나 · 모르거나 · 건너뛰기는 그대로.
   */
  if (row && row.status === 'cancelled' && row.attempts === 0 && row.reason && REOPENABLE_REASONS.has(row.reason)) {
    const d = await s.full();
    if (!d.ok) return out(d.block);
    if (d.candidate.eventKey !== s.eventKey) throw new Error('nudge key mismatch');
    return out((await reopen(db, userId, d.candidate, row.reason)) ? 'reopened' : 'exists');
  }
  if (row && (mode === 'ensure' || row.status !== 'pending')) return out('exists');
  if (row) {
    /* 다시 정하기 — 아직 안 집힌 줄 */
    const d = s.sched ? s.sched() : await s.full();
    if (d.ok) return out(await decide(db, userId, d.candidate));
    const cancelled = REPLAN_CANCEL.has(d.block) && (await cancelPendingKey(db, userId, s.eventKey, d.block)) > 0;
    return out(cancelled ? 'cancelled' : d.block);
  }
  if (s.sched) {
    const pre = s.sched();
    if (!pre.ok) return out(pre.block);
  }
  const d = await s.full();
  if (!d.ok) return out(d.block);
  if (d.candidate.eventKey !== s.eventKey) throw new Error('nudge key mismatch');
  return out(await decide(db, userId, d.candidate));
}

/**
 * 한 사용자의 다음 후보만 정한다(설계 5절 1). 결정이 되면 장부에 pending 한 줄 — 보낼 것을 미리 다 확인하지 않는다. 보내기 직전에
 * lib/coach/proactive-send.ts 가 최신 사실로 다시 본다(같은 결정을 다시 내려 그 사건 · 그 때가 그대로인지).
 */
export async function planUser(db: Db, userId: string, now: Date, opts: PlanOptions = {}): Promise<PlanResult[]> {
  const mode = opts.mode ?? 'ensure';
  const u = await loadNudgeUser(db, userId);
  if (!u) return [];
  const { prefs } = u;
  /* 끔 · 시간대 없음 · 권리 없음 — 새로 정하지 않는다. 남은 pending 줄은 보내기 직전 확인이 그 까닭으로 막는다 */
  if (!prefs.on || !prefs.tz || !u.rights) return [];
  const tz = prefs.tz;
  const coach = u.style.coach;
  const today = localPartsOf(now, tz).date;
  /* 맡긴 일은 코치와 상관없다 — 끈 규칙의 아직 안 간 줄은 바로 버린다 */
  const mine = [...NUDGE_KINDS_OF[coach], ...RULE_KINDS];
  if (!prefs.rules?.game) await cancelPendingKinds(db, userId, ['rule-game'], 'rule-off');
  if (!prefs.rules?.bullpen) await cancelPendingKinds(db, userId, ['rule-bullpen'], 'rule-off');
  if (prefs.rules?.weeklyOff) await cancelPendingKinds(db, userId, ['weekly'], 'rule-off');
  /* 코치를 바꿨으면 옛 코치의 아직 안 집힌 후보는 버린다(설계 5절 3 — 새 조건으로 다시 정한다) */
  await cancelPendingKinds(db, userId, PERSONAL_KINDS.filter((k) => !mine.includes(k)), 'coach-changed');
  const kinds = ORDER.filter((k) => mine.includes(k) && (!opts.kinds || opts.kinds.includes(k)));
  const out: PlanResult[] = [];
  const run = async (s: Step) => out.push(await runStep(db, userId, mode, s));
  const exists = async (eventKey: string) => !!(await db.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey } }, select: { id: true } }));

  for (const kind of kinds) {
    if (kind === 'rule-game' || kind === 'rule-bullpen') {
      /* 일정 · 기록이 다시 바뀌면 아직 안 간 줄의 때도 따라간다 */
      for (const h of await ruleHits(db, u, kind, now)) out.push(await runStep(db, userId, 'replan', { kind, eventKey: h.eventKey, full: async () => h.decision }));
    } else if (kind === 'kang-start') {
      const base = { prefs, coach, localDate: today, now };
      await run({
        kind,
        eventKey: `kang-start:${today}`,
        sched: () => kangStartDecision({ ...base, planned: true, restSignal: false, started: false, replied: false, recentKang: [] }),
        full: async () => kangStartDecision({ ...base, ...(await kangFacts(db, u, today)) }),
      });
    } else if (kind === 'choi-evening') {
      /* 보낼 지문이 사실에 달려 있어 늘 사실까지 읽는다(설정만 본 지문으로 줄을 고치지 않는다) */
      await run({ kind, eventKey: `choi-evening:${today}`, full: async () => choiEveningDecision({ prefs, coach, localDate: today, now, ...(await choiFacts(db, u, today)) }) });
    } else if (kind === 'weekly') {
      if (opts.shadow) continue;
      /* 크론 · 저장 뒤는 고른 요일 당일만, 다시 정할 때는 다음 그 요일(오늘 포함 — 요일을 바꾸면 이번 주 줄의 때를 옮긴다) */
      const dueDate = mode === 'replan' ? nextWeekday(today, prefs.weekly.day) : today;
      if (weekdayOfDate(dueDate) !== prefs.weekly.day) continue;
      const week = weeklyReviewWeek(dueDate);
      const base = { prefs, coach, dueDate, now };
      /* 배포 날의 전환 — 옛 코드의 주간 리뷰가 20시간 안에 이미 갔으면 이 주는 새로 정하지 않는다(보내기 직전에 잠금 안에서 한 번 더 본다) */
      if (!(await exists(`weekly:${week}`)) && (await legacyReviewSent(db, userId, now))) {
        out.push({ kind, eventKey: `weekly:${week}`, result: 'already-sent' });
        continue;
      }
      await run({
        kind,
        eventKey: `weekly:${week}`,
        sched: () => weeklyDecision({ ...base, hasRecordsOrGoal: true }),
        full: async () => weeklyDecision({ ...base, hasRecordsOrGoal: await weeklyFacts(db, userId, week) }),
      });
    } else if (kind === 'park-return') {
      const ids =
        opts.sessionIds ??
        (await db.trainingSession.findMany({ where: { userId, status: 'FINISHED', endedAt: { gte: new Date(now.getTime() - PARK_CATCHUP_MS) } }, select: { id: true } })).map((s) => s.id);
      for (const id of ids) {
        if (mode === 'ensure' && (await exists(`park-return:${id}`))) {
          out.push({ kind, eventKey: `park-return:${id}`, result: 'exists' });
          continue;
        }
        const f = await parkReturnFacts(db, u, id);
        if (!f) continue;
        await run({
          kind,
          eventKey: `park-return:${id}`,
          full: async () => parkReturnDecision({ prefs, coach, sessionId: id, completedAt: f.session.completedAt, gapDays: f.gapDays, now }),
        });
      }
    } else if (kind === 'park-week') {
      const weekStart = mondayOf(today);
      const eventKey = `park-week:${weekStart}`;
      if (mode === 'ensure' && (await exists(eventKey))) {
        out.push({ kind, eventKey, result: 'exists' });
        continue;
      }
      const f = await parkWeekFacts(db, u, weekStart);
      /* 같은 운동이 다시 시작이면서 이번 주 목표도 채웠으면 하나만(다시 시작) — 설계 2절 '하나로 합친다'. 늦게 와도 하루 상한이 둘째를 막는다 */
      const ret = f.sessionId
        ? await db.coachNudge.findUnique({ where: { userId_eventKey: { userId, eventKey: `park-return:${f.sessionId}` } }, select: { status: true } })
        : null;
      if (ret && ret.status !== 'cancelled' && ret.status !== 'expired') {
        out.push({ kind, eventKey, result: 'merged' });
        continue;
      }
      await run({ kind, eventKey, full: async () => parkWeekDecision({ prefs, coach, weekStart, achieved: f.achieved, achievedAt: f.achievedAt, now }) });
    }
  }
  return out;
}

/* ─────────── 저장 뒤(after()) — 본 동작을 막지 않는다. 실패는 삼키고 남긴다 ─────────── */

const quiet = async (what: string, run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (e) {
    console.error(`[coach nudge plan ${what}]`, e instanceof Error ? e.message : 'unknown');
  }
};

/**
 * 운동을 마친 뒤 — 그날 김강단 시작 알림은 취소(시작했다), 박응원(다시 시작 · 이번 주 목표) · 최분석(저녁 요약) 후보를 정한다.
 * 알림을 켜지 않은 계정은 아무것도 읽지 않는다(설정 한 줄만).
 */
export function afterWorkoutNudges(userId: string, sessionId: string, o: { db?: Db; now?: Date } = {}) {
  return quiet('workout', async () => {
    const db = o.db ?? prisma;
    const now = o.now ?? new Date();
    const u = await loadNudgeUser(db, userId);
    if (!u?.prefs.on || !u.prefs.tz) return;
    const s = await db.trainingSession.findFirst({ where: { id: sessionId, userId }, select: { startedAt: true } });
    if (s) await cancelPendingKey(db, userId, `kang-start:${localPartsOf(s.startedAt, u.prefs.tz).date}`, 'started');
    await planUser(db, userId, now, { kinds: ['park-return', 'park-week', 'choi-evening'], sessionIds: [sessionId] });
  });
}

/** 체크인에 어깨 · 팔꿈치 통증(쉬는 신호)을 적은 뒤 — 그날 아직 안 집힌 김강단 시작 알림을 취소(늦게 온 사건의 취소 · 보내기 직전 확인이 뒷받침) */
export function afterRestSignalNudges(userId: string, o: { db?: Db; now?: Date } = {}) {
  return quiet('rest', async () => {
    const db = o.db ?? prisma;
    const u = await loadNudgeUser(db, userId);
    if (!u?.prefs.tz) return;
    await cancelPendingKey(db, userId, `kang-start:${localPartsOf(o.now ?? new Date(), u.prefs.tz).date}`, 'rest-signal');
  });
}

/** 기록(투구)을 저장한 뒤 — 주간 리뷰 날이면 그 주 기록이 생겼으니 후보를 다시 본다 */
export function afterRecordNudges(userId: string, o: { db?: Db; now?: Date; shadow?: boolean } = {}) {
  return quiet('record', async () => {
    const db = o.db ?? prisma;
    const u = await loadNudgeUser(db, userId);
    if (!u?.prefs.on || !u.prefs.tz) return;
    await planUser(db, userId, o.now ?? new Date(), { kinds: ['weekly', 'rule-bullpen'], shadow: o.shadow ?? nudgeShadow() });
  });
}

/** 그림자 모드(설계 6절 2단계) — 정하고 막힘 · 보낼 것을 장부에 남기되 알림함 · 푸시는 만들지 않는다 */
export const nudgeShadow = (env: Record<string, string | undefined> = process.env) => env.COACH_NUDGE_SHADOW === '1';
