import 'server-only';
import { revalidatePath } from 'next/cache';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { cleanEvent, type CalendarEventInput, type CalendarEventView } from '@/lib/calendar-event';
import type { TxOp } from '@/lib/tx-op';

/**
 * 홈 캘린더 일정의 더하기 · 고치기 · 지우기를 쓰기 하나로(2026-12-11 COACH-AUDIT-FIX 11) — 홈 화면(app/actions/calendar-event.ts)과 코치 카드
 * (lib/coach/assist.ts)가 같은 검사(cleanEvent) · 같은 쓰기를 쓴다. 검사는 준비에서, 쓰기는 받은 tx 로만(남의 일정은 userId 까지 걸어 찾는다),
 * 화면 다시 그리기는 커밋 뒤.
 */

export type EventResult = { ok: true; event: CalendarEventView } | { ok: false; error: string };

export const EVENT_NOT_FOUND = {
  ok: false as const,
  error: '그 일정을 찾지 못했어요. 새로고침해 주세요.',
};

export function eventView(row: {
  id: string;
  date: Date;
  title: string;
  time: string | null;
  memo: string | null;
  remindMin: number | null;
}): CalendarEventView {
  return {
    id: row.id,
    date: keyOfDbDate(row.date),
    title: row.title,
    time: row.time,
    memo: row.memo,
    remindMin: row.remindMin,
  };
}

/**
 * 일정은 홈 달력만의 것이 아니다 — 트레이닝 엔진이 달력의 다음 등판을 읽어(facts.condition.outingCalendar) 오늘 일정 · 상태 띠가 바뀐다.
 * 그래서 탭 넷이 함께 새로 그려지게 한다(체크인 저장과 같은 길, 2026-10-16 통합 시험).
 */
export async function refreshAfterEvent(): Promise<void> {
  revalidatePath('/', 'layout');
}

/** 더하기(id null) · 고치기 — 검사에 걸리면 그 글(쓰지 않는다). todayKey 는 지난 날 검사의 기준 */
export function prepareSaveEvent(userId: string, id: string | null, input: CalendarEventInput, todayKey: string): TxOp<EventResult> | { ok: false; error: string } {
  const clean = cleanEvent(input, todayKey);
  if (!clean.ok) return clean;
  if (id !== null && typeof id !== 'string') return EVENT_NOT_FOUND;
  const data = { ...clean.value, date: dbDate(clean.value.date) };
  return {
    write: async (tx) => {
      if (id === null) return { ok: true, event: eventView(await tx.calendarEvent.create({ data: { ...data, userId } })) };
      /* 남의 일정은 못 고친다 — userId 까지 걸어 찾는다 */
      const { count } = await tx.calendarEvent.updateMany({ where: { id, userId }, data });
      if (count === 0) return EVENT_NOT_FOUND;
      return { ok: true, event: eventView(await tx.calendarEvent.findUniqueOrThrow({ where: { id } })) };
    },
    after: refreshAfterEvent,
  };
}

/** 지우기 — 내 일정만. 없어도 됐다고 한다(예전 그대로) */
export function prepareDeleteEvent(userId: string, id: unknown): TxOp<{ ok: true }> | { ok: false; error: string } {
  if (typeof id !== 'string') return EVENT_NOT_FOUND;
  return {
    write: async (tx) => {
      await tx.calendarEvent.deleteMany({ where: { id, userId } });
      return { ok: true };
    },
    after: refreshAfterEvent,
  };
}
