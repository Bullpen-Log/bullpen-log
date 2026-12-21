import { pausedFor } from '@/lib/coach/delegation';
import type { CoachId } from '@/lib/coach/style';
import { effectiveStart, isPaused, type NotifyPrefs } from '@/lib/coach/notify-prefs';
import type { NudgeKind } from '@/lib/coach/proactive-copy';
import { CAPS, capsAllow, inQuietHours, localPartsOf, mondayOf, zonedToUtc } from '@/lib/coach/proactive-time';
import { shiftDateKey } from '@/lib/pitch-stats';

/**
 * 코치가 먼저 보내는 시간 알림의 결정(2026-12-11, docs/designs/2026-12-11-coach-proactive-notifications.md 2~5절) — 순수 파일 · 생성 AI 0회.
 * 두 번 본다: 정할 때(사건이 생기거나 설정이 바뀔 때 — 후보 하나와 보낼 때 · 버릴 때) · 보내기 직전(최신 코치 · 설정 · 권리 · 기록으로 다시).
 * 사건 열쇠는 안정된 값(날짜 · 주 · 세션 id)이라 코치 · 언어를 바꿔도 같은 사건을 두 번 보내지 않는다. 막힌 까닭은 코드로만 남긴다.
 *
 * 코치마다 보내는 때:
 * - 김강단: 운동하기로 한 날, 정한 시작 시각 20분 뒤. 시작 · 완료 기록이나 '이미 했음 · 오늘 건너뛰기'가 없고 쉬는 · 통증 신호가 없을 때 한 번.
 * - 박응원: 완료가 확인된 사건 30분 뒤 — 이번 주 목표 달성 · 7일 넘게 쉬었다가 처음 마친 운동. 같은 성취당 한 번.
 * - 최분석: 새로 비교할 기록이 생긴 날 저녁(기본 20:30). 지난주 같은 요일까지 같은 종류 기록이 있고, 지난번 요약과 숫자가 달라졌을 때만.
 * - 주간 리뷰(기본 AI 코치 · 기존 주간 리뷰와 하나): 고른 요일 · 시각(기본 일요일 18:00). 이번 주 기록이나 확인할 목표가 있을 때만.
 */
export type NudgeBlock =
  | 'off'
  | 'no-tz'
  | 'paused'
  | 'other-coach'
  | 'not-planned'
  | 'no-start-time'
  | 'started'
  | 'replied'
  | 'rest-signal'
  | 'kang-rest'
  | 'not-achieved'
  | 'no-gap'
  | 'not-comparable'
  | 'unchanged'
  | 'no-records'
  /** 맡긴 적이 없거나 끔 · 동의가 바뀜 — 확인할 일이 없어짐 */
  | 'rule-off'
  | 'no-conflict'
  | 'time-gap'
  | 'time-ambiguous'
  | 'quiet'
  | 'late'
  /** 김강단 — 시작 + 20분이 그 현지 날짜의 자정을 넘음(어제 운동을 오늘 '오늘 운동'으로 재촉하지 않는다, 2026-12-11 감사 21 · 결정 D21) */
  | 'next-day';

export type NudgeCandidate = {
  kind: NudgeKind;
  eventKey: string;
  coach: CoachId;
  localDate: string;
  timeZone: string;
  dueAt: Date;
  expiresAt: Date;
  fingerprint?: string;
};
export type Decision = { ok: true; candidate: NudgeCandidate } | { ok: false; block: NudgeBlock };

const MIN = 60_000;
/** 김강단: 정한 시작 시각에서 이만큼 뒤 · 박응원: 완료가 확인된 때에서 이만큼 뒤(설계 2절) */
export const KANG_AFTER_START = 20 * MIN;
export const PARK_AFTER_DONE = 30 * MIN;
/** 보낼 때를 넘기면 버리는 여유 — 시작 알림은 2시간(지난 운동을 다음 아침에 재촉하지 않게), 그 밖은 6시간. 늘 그날 조용한 시간 전까지 */
const GRACE: Record<NudgeKind, number> = { 'kang-start': 120 * MIN, 'park-week': 360 * MIN, 'park-return': 360 * MIN, 'choi-evening': 60 * MIN, weekly: 360 * MIN, 'rule-game': 360 * MIN, 'rule-bullpen': 360 * MIN };

/** 공통 문 — 켬 · 시간대 · 쉬기 */
function gate(prefs: NotifyPrefs, today: string): NudgeBlock | null {
  if (!prefs.on) return 'off';
  if (!prefs.tz) return 'no-tz';
  if (isPaused(prefs, today)) return 'paused';
  return null;
}

/**
 * due 뒤에 처음 '실제로' 조용해지는 때(UTC) — 그날 · 다음 날의 시작 시각을 본다(2026-12-11 고침: 예전에는 그날 것만 봐서, 자정을 넘어 시작하는
 * 조용한 시간 · 밤늦은 사건의 버릴 때가 조용한 시간 안으로 넘어갔다). limit 안에 없으면 null.
 * 일광절약시간으로 그 시각이 없거나 두 번 있는 날이 끼면 1분씩 훑어 처음 조용해지는 분을 쓴다(2026-12-11 감사 16: 예전에는 그날 시작을 못 정해도
 * 다음 날 시작이 정해지면 곧바로 그것을 써서, 뉴욕 가을 05:15Z 의 버릴 때가 첫 조용한 05:30Z 가 아니라 11:15Z, 봄 06:30Z 가 07:00Z 가 아니라 12:30Z 였다).
 * 훑기는 찾은 시작 시각(없으면 limit)까지만 — 그보다 먼저 조용해지면 그때, 아니면 찾은 시작 시각.
 */
function quietStartAfter(due: Date, tz: string, q: NotifyPrefs['quiet'], limit: Date): Date | null {
  if (q.start === q.end) return null;
  const first = localPartsOf(due, tz).date;
  let unresolved = false;
  let found: Date | null = null;
  for (const d of [first, shiftDateKey(first, 1)]) {
    const z = zonedToUtc(d, q.start, tz);
    if (!z.ok) {
      unresolved = true;
      continue;
    }
    if (z.at.getTime() > due.getTime()) {
      found = z.at;
      break;
    }
  }
  const within = (x: Date | null) => (x && x.getTime() < limit.getTime() ? x : null);
  if (!unresolved) return within(found);
  /* 드문 길(조용한 시간 시작이 일광절약시간 전환과 겹침) — 분 단위로 훑는다(찾은 시작 · 버릴 때 중 먼저 오는 때까지) */
  const bound = Math.min(limit.getTime(), found ? found.getTime() : Infinity);
  const start = Math.floor(due.getTime() / MIN) * MIN + MIN;
  for (let t = start; t < bound; t += MIN) if (inQuietHours(localPartsOf(new Date(t), tz).minutes, q)) return new Date(t);
  return within(found);
}

/**
 * 그 현지 날짜가 끝나는 때(다음 날 0시, UTC) — 그 시각이 없거나 두 번 있는 시간대(자정에 일광절약시간이 바뀜)는 처음으로 다음 날이 되는 때를 15분씩 찾는다.
 */
export function localDayEnd(localDate: string, tz: string): Date {
  const next = shiftDateKey(localDate, 1);
  const z = zonedToUtc(next, 0, tz);
  if (z.ok) return z.at;
  /* 다음 날 0시(UTC 기준)에서 14시간 앞부터 — 어느 시간대든 그 안에 다음 날이 시작한다 */
  const from = Date.parse(`${next}T00:00:00Z`) - 14 * 3_600_000;
  for (let t = from; t < from + 30 * 3_600_000; t += 15 * MIN) if (localPartsOf(new Date(t), tz).date >= next) return new Date(t);
  return new Date(Date.parse(`${next}T00:00:00Z`));
}

/**
 * 보낼 때 · 버릴 때 — 조용한 시간이면 보내지 않는다(다음 아침으로 미루지 않음). 버릴 때는 그 뒤 처음 오는 조용한 시간 시작 전까지.
 * localDate 를 주면 그 날짜를 사건의 현지 날짜로 쓴다(김강단: 운동 시작 + 20분이 자정을 넘어도 그 운동의 날짜), 없으면 보낼 때의 현지 날짜.
 */
function slot(kind: NudgeKind, prefs: NotifyPrefs, due: Date, localDate?: string): { ok: true; dueAt: Date; expiresAt: Date; localDate: string } | { ok: false; block: NudgeBlock } {
  const tz = prefs.tz as string;
  const p = localPartsOf(due, tz);
  if (pausedFor(prefs, kind, p.date, due)) return { ok: false, block: 'paused' };
  if (inQuietHours(p.minutes, prefs.quiet)) return { ok: false, block: 'quiet' };
  let expiresAt = new Date(due.getTime() + GRACE[kind]);
  /* 조용한 시간이 그 사이에 시작하면 그 전까지 */
  const qs = quietStartAfter(due, tz, prefs.quiet, expiresAt);
  if (qs) expiresAt = qs;
  return { ok: true, dueAt: due, expiresAt, localDate: localDate ?? p.date };
}

/** 지금 시각이 이미 버릴 때를 넘겼으면 */
const lateBy = (now: Date, c: NudgeCandidate) => now.getTime() >= c.expiresAt.getTime();

/**
 * 김강단 시작 알림. planned 는 그날이 운동하기로 한 날(사용자가 그 요일 시작 시각을 정했고, 코치 일정이 쉬기 · 회복 · 건너뜀 · 통증이 아님),
 * restSignal 은 오늘 통증 · 회복 · 쉬기 · 멈춤 신호, started · replied 는 그날 시작 · 완료 기록 · '이미 했음 · 오늘 건너뛰기',
 * recentKang 은 최근 보낸 김강단 시작 알림(새것부터) — 두 번 연속 시작 · 응답이 없었으면 7일 쉰다.
 */
export function kangStartDecision(i: {
  prefs: NotifyPrefs;
  coach: CoachId;
  localDate: string;
  planned: boolean;
  restSignal: boolean;
  started: boolean;
  replied: boolean;
  recentKang: { localDate: string; followed: boolean }[];
  now: Date;
}): Decision {
  const g = gate(i.prefs, i.localDate);
  if (g) return { ok: false, block: g };
  if (i.coach !== 'kang') return { ok: false, block: 'other-coach' };
  if (!i.planned) return { ok: false, block: 'not-planned' };
  if (i.restSignal) return { ok: false, block: 'rest-signal' };
  if (i.started) return { ok: false, block: 'started' };
  if (i.replied) return { ok: false, block: 'replied' };
  const [a, b] = i.recentKang;
  if (a && b && !a.followed && !b.followed && a.localDate > shiftDateKey(i.localDate, -7)) return { ok: false, block: 'kang-rest' };
  const tz = i.prefs.tz as string;
  const weekday = new Date(`${i.localDate}T12:00:00Z`).getUTCDay();
  /* 그 요일의 시작 시각 — 직접 정한 시각, 없으면 따로 둔 확인한 습관 시각(lib/coach/notify-prefs.ts effectiveStart · 2026-12-11 감사 17). 둘 다 없으면 보내지 않는다 */
  const start = effectiveStart(i.prefs, weekday);
  if (start == null) return { ok: false, block: 'no-start-time' };
  /*
   * 정한 시작 시각(그 현지 시각이 없거나 두 번 있으면 그날은 건너뜀) + 20분(실제 시간). 사건은 그 운동의 날짜에만 — 그 현지 날짜의 자정을 넘으면
   * 정하지 않고(next-day), 버릴 때도 자정을 넘지 않는다(2026-12-11 감사 21 · 결정 D21: 23:55 시작 + 20분이 다음 날 00:15 에 '오늘 운동'으로 가서
   * 새 날의 트레이닝을 열었다). 링크에 날짜를 싣고 날짜를 말하는 문구를 따로 두지 않는 한 자정에 끝낸다.
   */
  const z = zonedToUtc(i.localDate, start, tz);
  if (!z.ok) return { ok: false, block: z.why === 'gap' ? 'time-gap' : 'time-ambiguous' };
  const due = new Date(z.at.getTime() + KANG_AFTER_START);
  const dayEnd = localDayEnd(i.localDate, tz);
  if (due.getTime() >= dayEnd.getTime()) return { ok: false, block: 'next-day' };
  const s = slot('kang-start', i.prefs, due, i.localDate);
  if (!s.ok) return { ok: false, block: s.block };
  const expiresAt = s.expiresAt.getTime() > dayEnd.getTime() ? dayEnd : s.expiresAt;
  const c: NudgeCandidate = { kind: 'kang-start', eventKey: `kang-start:${i.localDate}`, coach: 'kang', localDate: s.localDate, timeZone: tz, dueAt: s.dueAt, expiresAt };
  return lateBy(i.now, c) ? { ok: false, block: 'late' } : { ok: true, candidate: c };
}

/** 박응원의 문 — 켬 · 시간대를 먼저 보고, 쉬기는 보낼 때의 현지 날짜로 본다(예전에는 지금 날짜로 봤다) */
function parkSlot(kind: 'park-week' | 'park-return', prefs: NotifyPrefs, coach: CoachId, done: Date): ReturnType<typeof slot> {
  if (!prefs.on) return { ok: false, block: 'off' };
  if (!prefs.tz) return { ok: false, block: 'no-tz' };
  if (pausedFor(prefs, kind, localPartsOf(done, prefs.tz).date, done)) return { ok: false, block: 'paused' };
  const due = new Date(done.getTime() + PARK_AFTER_DONE);
  if (isPaused(prefs, localPartsOf(due, prefs.tz).date)) return { ok: false, block: 'paused' };
  if (coach !== 'park') return { ok: false, block: 'other-coach' };
  return slot(kind, prefs, due);
}

/** 박응원 — 이번 주(월요일 weekStart) 목표를 달성한 때(완료가 확인된 시각 — 크론이 본 때가 아니다) 30분 뒤. 같은 주에 한 번 */
export function parkWeekDecision(i: { prefs: NotifyPrefs; coach: CoachId; weekStart: string; achieved: boolean; achievedAt: Date; now: Date }): Decision {
  if (i.prefs.on && i.prefs.tz && i.coach === 'park' && !i.achieved) return { ok: false, block: 'not-achieved' };
  const s = parkSlot('park-week', i.prefs, i.coach, i.achievedAt);
  if (!s.ok) return { ok: false, block: s.block };
  const c: NudgeCandidate = { kind: 'park-week', eventKey: `park-week:${i.weekStart}`, coach: 'park', localDate: s.localDate, timeZone: i.prefs.tz as string, dueAt: s.dueAt, expiresAt: s.expiresAt };
  return lateBy(i.now, c) ? { ok: false, block: 'late' } : { ok: true, candidate: c };
}

/** 박응원 — 7일 넘게 기록이 없다가 처음 마친 운동(세션 하나) 30분 뒤. 앞선 기록이 하나도 없으면(첫 운동) 다시 시작이 아니다 */
export function parkReturnDecision(i: { prefs: NotifyPrefs; coach: CoachId; sessionId: string; completedAt: Date; gapDays: number | null; now: Date }): Decision {
  if (i.prefs.on && i.prefs.tz && i.coach === 'park' && (i.gapDays === null || i.gapDays < 7)) return { ok: false, block: 'no-gap' };
  const s = parkSlot('park-return', i.prefs, i.coach, i.completedAt);
  if (!s.ok) return { ok: false, block: s.block };
  const c: NudgeCandidate = { kind: 'park-return', eventKey: `park-return:${i.sessionId}`, coach: 'park', localDate: s.localDate, timeZone: i.prefs.tz as string, dueAt: s.dueAt, expiresAt: s.expiresAt };
  return lateBy(i.now, c) ? { ok: false, block: 'late' } : { ok: true, candidate: c };
}

/**
 * 최분석 비교의 지문 — 같은 비교(같은 주 · 같은 요일까지 · 같은 숫자)면 다시 보내지 않는다. 주(월요일)를 담는다 — 예전 지문(요일 · 숫자만)은
 * 다음 주 같은 요일의 같은 숫자를 '바뀌지 않음'으로 막아 새 비교 주의 사건을 잃었다(2026-12-11 감사 18).
 */
export const choiFingerprint = (c: { week: string; weekday: number; thisWeek: number; lastWeek: number }) => `train:${c.week}:${c.weekday}:${c.thisWeek}:${c.lastWeek}`;
const LEGACY_CHOI_FP = /^train:(\d):(\d+):(\d+)$/;
/** 저장된 지문을 지금 모양으로 — 예전 지문(주 없음)은 그 줄의 현지 날짜가 든 주를 붙인다. 없으면 null */
export function normalizeChoiFingerprint(fp: string | null | undefined, rowLocalDate: string): string | null {
  if (!fp) return null;
  const m = LEGACY_CHOI_FP.exec(fp);
  return m ? choiFingerprint({ week: mondayOf(rowLocalDate), weekday: +m[1], thisWeek: +m[2], lastWeek: +m[3] }) : fp;
}

/** 최분석 — 그날 저녁 돌아보기 시각. 지난주 같은 요일까지 같은 종류 기록이 있어야(비교가 안 되면 조용히), 지난번 요약과 숫자가 달라야 */
export function choiEveningDecision(i: {
  prefs: NotifyPrefs;
  coach: CoachId;
  localDate: string;
  newToday: boolean;
  thisWeek: number;
  lastWeek: number;
  lastFingerprint: string | null;
  now: Date;
}): Decision {
  const g = gate(i.prefs, i.localDate);
  if (g) return { ok: false, block: g };
  if (i.coach !== 'choi') return { ok: false, block: 'other-coach' };
  if (!i.newToday || i.thisWeek < 1 || i.lastWeek < 1) return { ok: false, block: 'not-comparable' };
  const weekday = new Date(`${i.localDate}T12:00:00Z`).getUTCDay();
  const fp = choiFingerprint({ week: mondayOf(i.localDate), weekday, thisWeek: i.thisWeek, lastWeek: i.lastWeek });
  if (fp === i.lastFingerprint) return { ok: false, block: 'unchanged' };
  const tz = i.prefs.tz as string;
  const z = zonedToUtc(i.localDate, i.prefs.evening, tz);
  if (!z.ok) return { ok: false, block: z.why === 'gap' ? 'time-gap' : 'time-ambiguous' };
  const s = slot('choi-evening', i.prefs, z.at);
  if (!s.ok) return { ok: false, block: s.block };
  const c: NudgeCandidate = { kind: 'choi-evening', eventKey: `choi-evening:${i.localDate}`, coach: 'choi', localDate: s.localDate, timeZone: tz, dueAt: s.dueAt, expiresAt: s.expiresAt, fingerprint: fp };
  return lateBy(i.now, c) ? { ok: false, block: 'late' } : { ok: true, candidate: c };
}

/**
 * 주간 리뷰가 돌아보는 주(월요일) — 화~일에 보내면 그 날이 든 이번 주(본문 '이번 주 훈련을 정리했습니다'와 같은 주 · 일요일은 앱의 리뷰 카드와 같다),
 * 월요일에 보내면 바로 앞의 다 끝난 주(막 시작한 빈 주를 보고 늘 '기록 없음'이 되지 않게).
 * (2026-12-11 검수 보완: 월~토를 모두 앞 주로 보던 것 — 목요일 리뷰가 지난주 기록으로 '이번 주'라고 보내고 이번 주 기록은 못 봤다.)
 * 열쇠 weekly:<그 주> 는 기존 일요일 크론(lib/coach/notices.ts)과 같아 한 주에 한 번만 간다.
 */
export function weeklyReviewWeek(dueDate: string): string {
  const monday = mondayOf(dueDate);
  return new Date(`${dueDate}T12:00:00Z`).getUTCDay() === 1 ? shiftDateKey(monday, -7) : monday;
}

/**
 * 주간 리뷰 — 고른 요일의 그 현지 날짜(dueDate)의 고른 시각. 돌아보는 주(weeklyReviewWeek)에 기록이나 확인할 목표가 있을 때만.
 * 코치와 상관없이 하나(기존 주간 리뷰와 합친 것). dueDate 가 고른 요일이 아니면 보내지 않는다.
 */
export function weeklyDecision(i: { prefs: NotifyPrefs; coach: CoachId; dueDate: string; hasRecordsOrGoal: boolean; now: Date }): Decision {
  const tz = i.prefs.tz;
  const g = gate(i.prefs, i.dueDate);
  if (g) return { ok: false, block: g };
  if (i.prefs.rules?.weeklyOff) return { ok: false, block: 'rule-off' };
  if (new Date(`${i.dueDate}T12:00:00Z`).getUTCDay() !== i.prefs.weekly.day) return { ok: false, block: 'not-planned' };
  if (!i.hasRecordsOrGoal) return { ok: false, block: 'no-records' };
  const z = zonedToUtc(i.dueDate, i.prefs.weekly.minute, tz as string);
  if (!z.ok) return { ok: false, block: z.why === 'gap' ? 'time-gap' : 'time-ambiguous' };
  const s = slot('weekly', i.prefs, z.at, i.dueDate);
  if (!s.ok) return { ok: false, block: s.block };
  const c: NudgeCandidate = { kind: 'weekly', eventKey: `weekly:${weeklyReviewWeek(i.dueDate)}`, coach: i.coach, localDate: s.localDate, timeZone: tz as string, dueAt: s.dueAt, expiresAt: s.expiresAt };
  return lateBy(i.now, c) ? { ok: false, block: 'late' } : { ok: true, candidate: c };
}

/** 맡긴 일(lib/coach/rules.ts)은 일이 생기고 10분 뒤 — 조용한 시간이면 그것이 끝나는 때로 미룬다(경기 일정은 밤에 바꿔도 알아야 한다) */
export const RULE_AFTER = 10 * MIN;
export function ruleDecision(i: { kind: 'rule-game' | 'rule-bullpen'; prefs: NotifyPrefs; coach: CoachId; eventKey: string; live: boolean; holds: boolean; happenedAt: Date; now: Date }): Decision {
  const { prefs } = i;
  const g = gate(prefs, localPartsOf(i.now, prefs.tz ?? 'Asia/Seoul').date);
  if (g) return { ok: false, block: g };
  if (!i.live) return { ok: false, block: 'rule-off' };
  if (!i.holds) return { ok: false, block: 'no-conflict' };
  const tz = prefs.tz as string;
  if (pausedFor(prefs, i.kind, localPartsOf(i.happenedAt, tz).date, i.happenedAt)) return { ok: false, block: 'paused' };
  let due = new Date(i.happenedAt.getTime() + RULE_AFTER);
  const p = localPartsOf(due, tz);
  if (inQuietHours(p.minutes, prefs.quiet)) {
    const z = zonedToUtc(p.minutes < prefs.quiet.end ? p.date : shiftDateKey(p.date, 1), prefs.quiet.end, tz);
    if (!z.ok) return { ok: false, block: z.why === 'gap' ? 'time-gap' : 'time-ambiguous' };
    due = z.at;
  }
  const s = slot(i.kind, prefs, due);
  if (!s.ok) return { ok: false, block: s.block };
  const c: NudgeCandidate = { kind: i.kind, eventKey: i.eventKey, coach: i.coach, localDate: s.localDate, timeZone: tz, dueAt: s.dueAt, expiresAt: s.expiresAt };
  return lateBy(i.now, c) ? { ok: false, block: 'late' } : { ok: true, candidate: c };
}
/** 코치와 상관없는 알림 — 코치를 바꿔도 남고, 기기가 없어도 알림함에 남는다 */
const ANY_COACH: ReadonlySet<NudgeKind> = new Set<NudgeKind>(['weekly', 'rule-game', 'rule-bullpen']);

/** 그 현지 날짜가 든 주의 월요일 · 그 주 요일의 날짜 */
export const weekStartOf = mondayOf;

export type DispatchBlock =
  | 'expired'
  | 'off'
  | 'paused'
  | 'coach-changed'
  | 'no-rights'
  | 'no-push'
  | 'cap'
  | 'general-push-today'
  | 'quiet'
  | 'stale'
  | 'tz-changed'
  /** 아직 보낼 때가 아님(다시 정해 뒤로 옮겨진 줄을 옛 일꾼이 쥠) — final=false, 줄을 건드리지 않는다(2026-12-11 감사 22) */
  | 'not-due';
export type DispatchVerdict = { send: true } | { send: false; block: DispatchBlock; final: boolean };

/**
 * 보내기 직전 — 최신 설정 · 코치 · 권리 · 기록으로 다시 본다. stillTrue 는 그 사건이 아직 맞나(김강단: 시작 · 응답 · 쉬는 신호 없음,
 * 박응원: 달성이 그대로, 최분석: 같은 지문, 주간: 기록이 있음) — 앱 밖에서 늦게 온 기록으로 사건이 바뀌면 취소한다.
 * sent 는 이 계정에 최근 보낸 개인화 알림 시각들, generalPushToday 는 그 현지 날짜에 이미 간 일반 코치 알림(목표 · 다시 재기 · 통증)이 있나.
 * final=true 면 그 사건은 끝(그날은 보내지 않는다 — 다음 날로 미루지 않음). final=false 는 아직 때가 아닌 것(not-due) — 줄을 건드리지 않고 다음에 다시 본다.
 */
export function dispatchVerdict(i: {
  row: { kind: NudgeKind; coach: string; localDate: string; timeZone: string; dueAt: Date; expiresAt: Date };
  prefs: NotifyPrefs;
  coachNow: CoachId;
  rights: boolean;
  hasPush: boolean;
  stillTrue: boolean;
  sent: readonly Date[];
  generalPushToday: boolean;
  now: Date;
}): DispatchVerdict {
  const { row, prefs, now } = i;
  if (now.getTime() < row.dueAt.getTime()) return { send: false, block: 'not-due', final: false };
  if (now.getTime() >= row.expiresAt.getTime()) return { send: false, block: 'expired', final: true };
  /* 김강단 시작 알림은 그 현지 날짜 안에서만 — 버릴 때가 자정 뒤로 남은 예전 줄도(2026-12-11 감사 21) */
  if (row.kind === 'kang-start' && localPartsOf(now, row.timeZone).date !== row.localDate) return { send: false, block: 'expired', final: true };
  if (!prefs.on) return { send: false, block: 'off', final: true };
  if (prefs.tz !== row.timeZone) return { send: false, block: 'tz-changed', final: true };
  if (isPaused(prefs, row.localDate) || pausedFor(prefs, row.kind, row.localDate, row.dueAt)) return { send: false, block: 'paused', final: true };
  if (!ANY_COACH.has(row.kind) && i.coachNow !== row.coach) return { send: false, block: 'coach-changed', final: true };
  if (!i.rights) return { send: false, block: 'no-rights', final: true };
  if (!i.stillTrue) return { send: false, block: 'stale', final: true };
  if (inQuietHours(localPartsOf(now, row.timeZone).minutes, prefs.quiet)) return { send: false, block: 'quiet', final: true };
  /* 푸시 받을 싱커 기기가 없으면 행동 알림은 보내지 않는다(알림함 · 대화에도 쌓지 않는다). 주간 리뷰는 기존처럼 알림함에 남고 기기가 있으면 푸시 */
  if (!i.hasPush && !ANY_COACH.has(row.kind)) return { send: false, block: 'no-push', final: true };
  if (row.kind !== 'weekly' && i.generalPushToday) return { send: false, block: 'general-push-today', final: true };
  if (!capsAllow(i.sent, now, row.timeZone, CAPS[prefs.mode])) return { send: false, block: 'cap', final: true };
  return { send: true };
}
