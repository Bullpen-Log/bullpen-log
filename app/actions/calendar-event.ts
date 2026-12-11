'use server';

import { appNow } from '@/lib/clock';
import { getCurrentUser } from '@/lib/dal';
import { prisma } from '@/lib/prisma';
import { toDateKey } from '@/lib/pitch-stats';
import { allowFeature } from '@/lib/release-gate';
import {
  readCalendarEvent,
  verifyCalendarEvent,
  writeCalendarEvent,
} from '@/lib/calendar-write';
import type { CalendarEventInput } from '@/lib/calendar-event';
import { prepareDeleteEvent, prepareSaveEvent, refreshAfterEvent, type EventResult as OpEventResult } from '@/lib/calendar-event-op';
import { runTxOp } from '@/lib/tx-op';

/**
 * 홈 캘린더 일정 — 더하기 · 고치기 · 지우기. 화면이 바로 부르고 돌려받은 줄로 제 목록을 고친다
 * (홈 전체를 다시 그리지 않게). 검사 · 쓰기는 코치 카드와 같은 것(lib/calendar-event-op.ts) — 트랜잭션 하나로 쓰고, 화면 다시 그리기는 커밋 뒤.
 */

export type EventResult = OpEventResult;

const NEED_LOGIN = { ok: false as const, error: '로그인이 필요해요.' };

export async function saveCalendarEvent(
  id: string | null,
  input: CalendarEventInput
): Promise<EventResult> {
  const user = await getCurrentUser();
  if (!user) return NEED_LOGIN;
  const op = prepareSaveEvent(user.id, id, input, toDateKey(appNow()));
  if (!('write' in op)) return op;
  return runTxOp(op, (r) => !r.ok);
}

export async function deleteCalendarEvent(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return NEED_LOGIN;
  const op = prepareDeleteEvent(user.id, id);
  if (!('write' in op)) return op;
  return runTxOp(op, () => false);
}

/** Additive native editor contract; legacy web/app calls above remain compatible. */
export async function loadAppCalendarEvent(id: unknown) {
  allowFeature('calendar');
  const user = await getCurrentUser();
  if (!user) return NEED_LOGIN;
  return readCalendarEvent(prisma, user, id);
}

export async function saveAppCalendarEvent(command: unknown) {
  allowFeature('calendar');
  const user = await getCurrentUser();
  if (!user) return NEED_LOGIN;
  const result = await writeCalendarEvent(
    prisma,
    user.id,
    command,
    toDateKey(appNow()),
    new Date()
  );
  if (result.ok) await refreshAfterEvent();
  return result;
}

export async function loadAppCalendarEventResult(command: unknown) {
  allowFeature('calendar');
  const user = await getCurrentUser();
  if (!user) return NEED_LOGIN;
  return verifyCalendarEvent(prisma, user.id, command, toDateKey(appNow()));
}
