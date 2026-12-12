import type { CalendarEventView } from '@/lib/calendar-event';
import { isCalendarDate } from '@/lib/calendar-month';
import { safeInboxPath } from '~/notifications/model';

export type PushTarget =
  | { kind: 'center'; id: string }
  | { kind: 'calendar'; id: string }
  | { kind: 'legacy'; href: string };
export type TapPayload = { target: PushTarget; data: unknown };

const validId = (x: unknown): x is string =>
  typeof x === 'string' &&
  /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(x);

/** A remote id always takes precedence over its (possibly stale) embedded link. */
export function pushTarget(identifier: string, raw: unknown): PushTarget | null {
  if (identifier.startsWith('bullpen.')) {
    const eventId =
      identifier.startsWith('bullpen.event-') &&
      identifier.slice('bullpen.event-'.length);
    return validId(eventId) ? { kind: 'calendar', id: eventId } : null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if ('notificationId' in data)
    return validId(data.notificationId)
      ? { kind: 'center', id: data.notificationId }
      : null;
  return typeof data.link === 'string' && /^\/(?!\/)/.test(data.link)
    ? { kind: 'legacy', href: data.link }
    : null;
}

export async function resolveTarget(
  target: PushTarget,
  deps: {
    live: () => boolean;
    origin: string;
    events: () => Promise<CalendarEventView[]>;
    lookup: (id: string) => Promise<{ id: string; link: string | null }[]>;
  }
): Promise<string | null> {
  if (!deps.live()) return null;
  if (target.kind === 'legacy') return safeInboxPath(target.href, deps.origin);
  if (target.kind === 'calendar') {
    const event = (await deps.events()).find(
      (e) => e.id === target.id && e.owner === undefined
    );
    return deps.live() && event && event.remindMin != null && isCalendarDate(event.date)
      ? '/calendar?date=' + event.date
      : null;
  }
  const item = (await deps.lookup(target.id)).find((n) => n.id === target.id);
  if (!item || !deps.live()) return null;
  return item.link
    ? safeInboxPath(item.link, deps.origin)
    : '/notice?notificationId=' + item.id;
}

type Request = { identifier: string; content: { data?: unknown } };
export function presentedId(r: Request) {
  const target = pushTarget(r.identifier, r.content.data);
  return target?.kind === 'center' ? target.id : null;
}
export function matchingRequests(requests: Request[], hiddenIds: string[]): string[] {
  const hidden = new Set(hiddenIds);
  return requests
    .filter((r) => {
      const id = presentedId(r);
      return id !== null && hidden.has(id);
    })
    .map((r) => r.identifier);
}

export const focusPath = (s: string) =>
  s === '/workout' || /^\/armcare\/[\w-]+$/.test(s);
// Match only these exact native destinations from the coordinator. Web requests
// keep their existing check-in and organization routing.
export const notificationRoutes = [
  /^\/notice(\?notificationId=[\da-f-]{36})?$/i,
  /^\/calendar\?date=\d{4}-\d{2}-\d{2}$/,
  /^\/org\/notice-view\?member=[\w-]{1,100}&id=[\w-]{1,100}$/,
  /^\/(checkin|training-today|training-armcare|my-videos|workout-recovery)$/,
];
export function inWorkout(path: string, stack: { name: string }[]) {
  if (focusPath(path)) return true;
  const base = [...stack].reverse().find((r) => !r.name.startsWith('coach-'));
  return base?.name === 'workout' || base?.name === 'armcare/[id]';
}
export function foreground(
  identifier: string,
  raw: unknown,
  path: string,
  workout: boolean,
  exercising = focusPath(path)
) {
  if (identifier.startsWith('bullpen.')) {
    const show = identifier.startsWith('bullpen.event-');
    return { show, sound: show };
  }
  const data = (raw && typeof raw === 'object' ? raw : {}) as {
    link?: unknown;
    sound?: unknown;
    urgent?: unknown;
  };
  const chat = path === '/coach-chat' || /^\/chat\/[\w-]+$/.test(path);
  const same =
    chat && typeof data.link === 'string' && data.link.split(/[?#]/)[0] === path;
  const show = !same && !(exercising && workout && data.urgent !== true);
  return { show, sound: show && data.sound !== false };
}
export function validQuiet(start: string, end: string) {
  return (
    start !== end && [start, end].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))
  );
}

export function quietDigits(input: string) {
  const value = input.replace(/\D/g, '').slice(0, 4);
  return value.length > 2 ? value.slice(0, 2) + ':' + value.slice(2) : value;
}
export function toggleMuted(ids: string[], topic: string) {
  if (!/^(team|post):[\w-]{1,100}$/.test(topic)) return ids;
  return ids.includes(topic) ? ids.filter((id) => id !== topic) : [...ids, topic];
}
/** expo-notifications iOS authorization status 3 (provisional) and 4 (ephemeral). */
export function isPushEnabled(p: { granted: boolean; ios?: { status: number } }) {
  return p.granted || p.ios?.status === 3 || p.ios?.status === 4;
}
