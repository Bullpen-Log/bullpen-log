import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { cleanEvent } from '@/lib/calendar-event';
import { refreshAfterEvent } from '@/lib/calendar-event-op';
import type { CardReceipt } from '@/lib/coach/card';
import { cardCopyOf } from '@/lib/coach/card-copy';
import type { CoachLocale } from '@/lib/coach/locale';
import { shortDay, textRevision } from '@/lib/coach/pitch-ref';
import { copyOf } from '@/lib/coach/server-copy';

/**
 * 달력 카드의 쓰기(COACH-V2-1216) — 그 일정을 잠그고 카드가 본 판일 때만 쓴다. 예전에는 미리보기 뒤에 손으로 고친 일정을 카드가 그대로 덮거나 지웠다.
 * 앞 값은 영수증에 남아(서버에만) 되돌릴 수 있고, 그 뒤에 다른 곳에서 바뀌었으면 되돌리지 않는다. 스키마 · 손으로 쓰는 길(calendar-event-op.ts)은 그대로.
 */
export type EventRow = { id: string; date: string; title: string; time: string | null; memo: string | null; remindMin: number | null };
/** added — 코치가 새로 넣은 일정(되돌리면 지운다) · 나머지는 그 앞의 일정 전체 */
export type EventBefore = { added: true } | { event: EventRow };
const SELECT = { id: true, date: true, title: true, time: true, memo: true, remindMin: true } as const;
const rowOf = (r: { id: string; date: Date; title: string; time: string | null; memo: string | null; remindMin: number | null }): EventRow => ({ ...r, date: keyOfDbDate(r.date) });
export const eventRevision = (e: EventRow): string => textRevision(JSON.stringify([e.date, e.title, e.time, e.memo, e.remindMin]));

export async function eventsOn(db: Pick<Prisma.TransactionClient, 'calendarEvent'>, userId: string, date: string): Promise<EventRow[]> {
  return (await db.calendarEvent.findMany({ where: { userId, date: dbDate(date) }, select: SELECT })).map(rowOf);
}
export async function eventById(db: Pick<Prisma.TransactionClient, 'calendarEvent'>, userId: string, id: string): Promise<EventRow | null> {
  const r = await db.calendarEvent.findFirst({ where: { id, userId }, select: SELECT });
  return r && rowOf(r);
}
const lockEvent = async (tx: Prisma.TransactionClient, userId: string, id: string) => {
  await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
  return eventById(tx, userId, id);
};

type Done = { ok: true; receipt: Omit<CardReceipt, 'op' | 'at'>; undid?: { messageId: string; cardId: string } } | { error: string; code?: 'stale' };
type Op = { write: (tx: Prisma.TransactionClient) => Promise<Done>; after: () => Promise<void> } | { error: string };
const str = (v: unknown) => (typeof v === 'string' ? v : '');
/** 지운 일정의 판 — 되돌리기는 그 번호가 여전히 없을 때만 */
const GONE = 'gone';
export const eventText = (e: Pick<EventRow, 'date' | 'title' | 'time'>, locale: CoachLocale): string => cardCopyOf(locale).calendar.eventRow(shortDay(e.date, locale), e.title, e.time);

/** 더하기 · 바꾸기 · 지우기 — 판이 없는 옛 카드는 지금 있는 그 일정에 쓴다(예전 그대로) */
export async function prepareCalendarCard(userId: string, a: Record<string, unknown>, today: string, locale: CoachLocale): Promise<Op> {
  const L = cardCopyOf(locale);
  const kind = a.kind;
  const clean = kind === 'delete' ? null : cleanEvent({ date: str(a.date), title: str(a.title), time: typeof a.time === 'string' ? a.time : null }, today);
  if (clean && str(a.date) < today) return { error: L.errors.pastDay };
  if (clean && !clean.ok) return { error: clean.error };
  const value = clean?.ok ? clean.value : null;
  if (kind !== 'add' && kind !== 'delete' && !(await eventById(prisma, userId, str(a.id)))) return { error: L.errors.eventMissing };
  const receipt = (ref: string, revision: string, before: EventBefore, line: string): Done => ({ ok: true, receipt: { domain: 'calendar', ref, revision, before, line, views: ['calendar'] } });
  return {
    write: async (tx) => {
      if (kind === 'add' && value) {
        const now = rowOf(await tx.calendarEvent.create({ data: { ...value, date: dbDate(value.date), userId }, select: SELECT }));
        return receipt(now.id, eventRevision(now), { added: true }, L.calendar.addedLine(eventText(now, locale)));
      }
      const was = await lockEvent(tx, userId, str(a.id));
      if (!was) return { error: L.errors.eventMissing, code: 'stale' };
      if (typeof a.revision === 'string' && eventRevision(was) !== a.revision) return { error: copyOf('eventChanged', locale), code: 'stale' };
      if (kind === 'delete') {
        await tx.calendarEvent.delete({ where: { id: was.id } });
        return receipt(was.id, GONE, { event: was }, L.calendar.deletedLine(eventText(was, locale)));
      }
      if (!value) return { error: L.errors.cannotRun };
      /* 메모 · 알림은 그대로 둔다 */
      const now = rowOf(await tx.calendarEvent.update({ where: { id: was.id }, data: { date: dbDate(value.date), title: value.title, time: value.time }, select: SELECT }));
      return receipt(now.id, eventRevision(now), { event: was }, L.calendar.changedLine(eventText(now, locale)));
    },
    after: refreshAfterEvent,
  };
}

/** 되돌릴 수 있나 — 실행한 뒤의 판 그대로일 때만. 보일 앞 · 뒤 글을 돌려준다 */
export async function undoEventPreview(db: Pick<Prisma.TransactionClient, 'calendarEvent'>, userId: string, r: Pick<CardReceipt, 'ref' | 'revision' | 'before'>, locale: CoachLocale): Promise<{ from: string; to: string; day: string } | null> {
  const b = r.before as EventBefore | null;
  const now = await eventById(db, userId, r.ref);
  if (!b || (now ? eventRevision(now) : GONE) !== r.revision) return null;
  const none = cardCopyOf(locale).calendar.noEvent;
  const back = 'event' in b ? b.event : null;
  const day = (back ?? now)?.date;
  return day ? { from: now ? eventText(now, locale) : none, to: back ? eventText(back, locale) : none, day } : null;
}
export function prepareEventUndo(userId: string, a: { ref: string; revision: string; before: EventBefore; messageId?: unknown; cardId?: unknown }, locale: CoachLocale): Op {
  const L = cardCopyOf(locale);
  return {
    write: async (tx) => {
      const now = await lockEvent(tx, userId, a.ref);
      if ((now ? eventRevision(now) : GONE) !== a.revision) return { error: copyOf('eventChanged', locale), code: 'stale' };
      let left: EventRow | null = null;
      if ('added' in a.before) await tx.calendarEvent.delete({ where: { id: a.ref } });
      else {
        const { id, date, ...rest } = a.before.event;
        const data = { ...rest, date: dbDate(date) };
        left = rowOf(now ? await tx.calendarEvent.update({ where: { id }, data, select: SELECT }) : await tx.calendarEvent.create({ data: { ...data, id, userId }, select: SELECT }));
      }
      return {
        ok: true,
        receipt: { domain: 'calendar', ref: a.ref, revision: left ? eventRevision(left) : GONE, before: null, line: L.calendar.undoneLine, views: ['calendar'] },
        ...(typeof a.messageId === 'string' && typeof a.cardId === 'string' ? { undid: { messageId: a.messageId, cardId: a.cardId } } : {}),
      };
    },
    after: refreshAfterEvent,
  };
}
