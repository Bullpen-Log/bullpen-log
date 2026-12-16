import 'server-only';
import type { CoachNudge } from '@prisma/client';
import { COACH_AI_PURPOSE, coachAiGrantId } from '@/lib/coach/ai-consent';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { isOutingTitle } from '@/lib/calendar-event';
import { cardCopyOf, cardSlotLine } from '@/lib/coach/card-copy';
import type { CoachCard } from '@/lib/coach/card';
import { cardsJson } from '@/lib/coach/card-json';
import { eventById, eventsFrom } from '@/lib/coach/calendar-ops';
import { lookbackFloor } from '@/lib/coach/lookback';
import type { Db } from '@/lib/coach/nudge-ledger';
import { comparePitch, compareSentence, describePitch, resolvePitch } from '@/lib/coach/pitch-ref';
import { ruleDecision, type Decision } from '@/lib/coach/proactive';
import { localPartsOf, mondayOf } from '@/lib/coach/proactive-time';
import type { NudgeUser } from '@/lib/coach/proactive-plan';
import { RULE_KIND, clashOf, ruleLive, rulesReady } from '@/lib/coach/rules';
import { calendarConflictText } from '@/lib/coach/rules-copy';
import { effectiveStyle } from '@/lib/coach/style';
import { teamEventsOf } from '@/lib/coach/team-events';
import type { DaySlot } from '@/lib/coach/week';
import { dbDate } from '@/lib/nutrition/days';
import { loadPitchRows } from '@/lib/pitch-log-op';
import { shiftDateKey } from '@/lib/pitch-stats';
import type { Prisma } from '@prisma/client';

/**
 * 맡긴 일의 사실 읽기(COACH-V2-5000-R2 12번) — 정할 때와 보내기 직전에 같은 함수로 다시 본다. 켠 뒤에 생기거나 바뀐 것만, 지금 동의가 켤 때의 동의일 때만.
 * 여기서는 아무것도 바꾸지 않는다. 대화에 남길 글 · 카드(여는 카드 · 근거)까지 같은 사실로 만든다.
 */
export type RuleChat = { text: string; act: Prisma.InputJsonObject };
export type RuleHit = { eventKey: string; decision: Decision; chat: RuleChat | null };
type Kind = 'rule-game' | 'rule-bullpen';

export const aiGrantOf = async (db: Db, userId: string): Promise<string | null> => coachAiGrantId(await consentRecordsOf(userId, COACH_AI_PURPOSE, db as Prisma.TransactionClient));

const later = (a: Date, b: Date) => (a.getTime() > b.getTime() ? a : b);
const openCard = (title: string, cta: string, open: CoachCard['open']): CoachCard => ({ id: 'c0', tool: 'open_view', title, lines: [], cta, open });

/** 경기 하나가 지금도 계획과 겹치나 */
async function gameHit(db: Db, u: NudgeUser, on: { at: string } | null, ref: { id: string; team: boolean }, date: string, now: Date): Promise<RuleHit> {
  const eventKey = `${RULE_KIND.game}:${ref.team ? 't' : 'c'}:${ref.id}:${date}`;
  const mine = ref.team ? null : await eventById(db, u.id, ref.id);
  const team = ref.team ? (await teamEventsOf(db, u.id, date, date)).find((e) => e.id === ref.id && e.kind === 'game') : null;
  const there = ref.team ? !!team : !!mine && mine.date === date && isOutingTitle(mine.title);
  const stamp = !there
    ? null
    : ref.team
      ? await db.orgEvent.findUnique({ where: { id: ref.id }, select: { createdAt: true, updatedAt: true } })
      : await db.calendarEvent.findFirst({ where: { id: ref.id, userId: u.id }, select: { createdAt: true, updatedAt: true } });
  const week = await db.coachWeek.findUnique({ where: { userId_weekStart: { userId: u.id, weekStart: dbDate(mondayOf(date)) } }, select: { slots: true } });
  const slot = ((week?.slots ?? []) as unknown as DaySlot[]).find((s) => s.date === date);
  const items = clashOf(slot);
  const changedAt = stamp?.updatedAt ?? now;
  const live = !!on && !!stamp && changedAt.getTime() >= Date.parse(on.at);
  const decision = ruleDecision({ kind: 'rule-game', prefs: u.prefs, coach: u.style.coach, eventKey, live: live || !stamp ? !!on : false, holds: !!stamp && items.length > 0, happenedAt: changedAt, now });
  if (!decision.ok || !slot) return { eventKey, decision, chat: null };
  const locale = u.prefs.locale ?? 'ko';
  const L = cardCopyOf(locale);
  return {
    eventKey,
    decision,
    chat: {
      text: calendarConflictText(locale, effectiveStyle(u.style).speech, L.day(date), cardSlotLine({ ...slot, items }, locale)),
      act: cardsJson([openCard(L.record.openTitle(L.calendar.label, L.day(date)), L.cta.open, { kind: 'view', view: 'calendar', params: {} })], { focus: null, evidence: [], choices: [] }),
    },
  };
}

async function bullpenHit(db: Db, u: NudgeUser, on: { at: string } | null, id: string, now: Date): Promise<RuleHit> {
  const eventKey = `${RULE_KIND.bullpen}:${id}`;
  const today = localPartsOf(now, u.prefs.tz ?? 'Asia/Seoul').date;
  const [row] = await loadPitchRows(db as Prisma.TransactionClient, u.id, { id });
  const fresh = row && row.type === '불펜' && row.count > 0 && row.date >= shiftDateKey(today, -1) && row.date <= today ? row : null;
  const before = fresh ? resolvePitch(await loadPitchRows(db as Prisma.TransactionClient, u.id, { date: { gte: dbDate(lookbackFloor(today)), lte: dbDate(fresh.date) } }), { which: 'previous' }, fresh) : null;
  const prev = before?.kind === 'one' ? before.row : null;
  const madeAt = row ? new Date(row.createdAt) : now;
  const decision = ruleDecision({ kind: 'rule-bullpen', prefs: u.prefs, coach: u.style.coach, eventKey, live: !!on && (!row || madeAt.getTime() >= Date.parse(on.at)), holds: !!prev, happenedAt: madeAt, now });
  if (!decision.ok || !fresh || !prev) return { eventKey, decision, chat: null };
  const locale = u.prefs.locale ?? 'ko';
  const L = cardCopyOf(locale);
  const ref = (r: { id: string }) => ({ kind: 'pitch' as const, id: r.id });
  return {
    eventKey,
    decision,
    chat: {
      text: compareSentence(comparePitch(fresh, prev), locale, effectiveStyle(u.style).speech),
      act: cardsJson([openCard(L.record.openTitle(describePitch(fresh, locale), null), L.cta.open, { kind: 'view', view: 'pitch', params: { date: fresh.date, id: fresh.id } })], {
        focus: ref(fresh),
        evidence: [fresh, prev].map((r, i) => ({ id: `e${i}`, ref: ref(r), label: describePitch(r, locale) })),
        choices: [],
      }),
    },
  };
}

/** 지금 볼 것 모두 — 크론이 10분마다 · 기록 저장 뒤. 켠 규칙만 읽는다 */
export async function ruleHits(db: Db, u: NudgeUser, kind: Kind, now: Date): Promise<RuleHit[]> {
  if (!rulesReady() || !u.prefs.tz) return [];
  const on = ruleLive(u.prefs, kind === 'rule-game' ? 'game' : 'bullpen', await aiGrantOf(db, u.id));
  if (!on) return [];
  const today = localPartsOf(now, u.prefs.tz).date;
  const out: RuleHit[] = [];
  if (kind === 'rule-bullpen') {
    const logs = await db.pitchLog.findMany({ where: { userId: u.id, sessionType: '불펜', pitchCount: { gt: 0 }, createdAt: { gte: later(new Date(on.at), new Date(now.getTime() - 36 * 3_600_000)) }, date: { gte: dbDate(shiftDateKey(today, -1)), lte: dbDate(today) } }, orderBy: { createdAt: 'asc' }, take: 4, select: { id: true } });
    for (const l of logs) out.push(await bullpenHit(db, u, on, l.id, now));
    return out;
  }
  const until = shiftDateKey(today, 13);
  const own = (await eventsFrom(db, u.id, today)).filter((e) => e.date <= until && isOutingTitle(e.title)).map((e) => ({ id: e.id, date: e.date, team: false }));
  const team = (await teamEventsOf(db, u.id, today, until)).filter((e) => e.kind === 'game').map((e) => ({ id: e.id, date: e.date, team: true }));
  for (const e of [...own, ...team].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8)) out.push(await gameHit(db, u, on, e, e.date, now));
  return out;
}

/** 장부 줄 하나를 최신 사실로 다시 */
export async function recheckRule(db: Db, u: NudgeUser, row: Pick<CoachNudge, 'kind' | 'eventKey'>, now: Date): Promise<RuleHit | null> {
  if (!rulesReady() || !u.prefs.tz) return null;
  const grant = await aiGrantOf(db, u.id);
  const [, a, b, c] = row.eventKey.split(':');
  if (row.kind === RULE_KIND.bullpen) return bullpenHit(db, u, ruleLive(u.prefs, 'bullpen', grant), a, now);
  return b && c ? gameHit(db, u, ruleLive(u.prefs, 'game', grant), { id: b, team: a === 't' }, c, now) : null;
}
