import {
  inboxDate,
  inboxPageRequest,
  type InboxCursor,
  type InboxItem,
} from '@/lib/notification-inbox';
import { isTimeZone, DEFAULT_TIME_ZONE } from '@/lib/time-zone';
export const categories = [
  'training',
  'record',
  'mechanics',
  'care',
  'coach',
  'team',
  'social',
  'service',
] as const;
export type Category = (typeof categories)[number];
export const reminders = [
  'deadline',
  'checkin',
  'pitch',
  'training',
  'care',
  'weekly',
  'best',
] as const;
export const reminderHours = {
  deadline: 9,
  checkin: 8,
  pitch: 20,
  training: 16,
  care: 18,
  weekly: 18,
  best: 19,
} as const;
export type NotificationPrefs = {
  modes: Record<Category, 'push' | 'inbox' | 'off'>;
  sound: boolean;
  preview: boolean;
  zone: string;
  quiet: boolean;
  start: string;
  end: string;
  pauseUntil: string | null;
  workout: boolean;
  urgent: boolean;
  muted: string[];
  reminders: Record<(typeof reminders)[number], boolean>;
};
export type CenterFilter = 'all' | 'unread' | 'action' | 'trash';
export type CenterItem = InboxItem & {
  topic: string | null;
  action: boolean;
  pitchReminder?: boolean;
  category: Category;
  deletedAt: string | null;
};
export type CenterPage = {
  items: CenterItem[];
  unread: number;
  total: number;
  readCount: number;
  before: string;
  next: InboxCursor | null;
};
export type CenterRequest =
  | { op: 'page'; filter: CenterFilter; before?: string; cursor?: InboxCursor }
  | {
      op: 'change';
      requestId: string;
      action: 'delete' | 'restore' | 'read' | 'unread';
      before: string;
      filter: CenterFilter;
      target: 'all' | 'read' | string[];
    }
  | { op: 'verify'; requestId: string }
  | { op: 'undo'; requestId: string; batches: string[] }
  | { op: 'lookup'; ids: string[] }
  | { op: 'open'; id: string }
  | { op: 'prefs' }
  | { op: 'save'; prefs: NotificationPrefs; version: string | null }
  | { op: 'focus'; active: boolean }
  | { op: 'syncFailure'; requestId: string; source: 'video' | 'workout' };
export type CenterResult =
  | { ok: false; error: string }
  | {
      ok: true;
      page?: CenterPage;
      applied?: boolean;
      unread?: number;
      changed?: number;
      items?: CenterItem[];
      prefs?: NotificationPrefs;
      version?: string | null;
      hiddenIds?: string[];
      latest?: CenterItem;
      focusCount?: number;
    };
export function categoryFor(kind: string): Category {
  if (categories.some((k) => k === kind)) return kind as Category;
  if (['booking', 'venue', 'lesson'].includes(kind)) return 'team';
  return ['listing', 'community', 'chat'].includes(kind) ? 'social' : 'service';
}
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const time = (v: unknown): v is string =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const keys = (v: unknown) => Object.keys(obj(v));
export function parsePrefs(raw: unknown): NotificationPrefs {
  const v = obj(raw),
    m = obj(v.modes),
    r = obj(v.reminders);
  return {
    modes: Object.fromEntries(
      categories.map((k) => [k, m[k] === 'off' || m[k] === 'inbox' ? m[k] : 'push'])
    ) as NotificationPrefs['modes'],
    sound: v.sound !== false,
    preview: v.preview === true,
    quiet: v.quiet !== false,
    workout: v.workout !== false,
    urgent: v.urgent === true,
    zone: isTimeZone(v.zone) ? v.zone : DEFAULT_TIME_ZONE,
    start: time(v.start) ? v.start : '21:30',
    end: time(v.end) ? v.end : '08:00',
    pauseUntil: inboxDate(v.pauseUntil) ? v.pauseUntil : null,
    muted: Array.isArray(v.muted)
      ? [
          ...new Set(
            v.muted.filter(
              (id): id is string =>
                typeof id === 'string' && /^(team|post):[\w-]{1,100}$/.test(id)
            )
          ),
        ].slice(0, 200)
      : [],
    reminders: Object.fromEntries(
      reminders.map((k) => [k, r[k] === true])
    ) as NotificationPrefs['reminders'],
  };
}
export function validPrefs(raw: unknown): raw is NotificationPrefs {
  const p = parsePrefs(raw),
    v = obj(raw);
  return (
    keys(p).length === keys(v).length &&
    (!p.quiet || p.start !== p.end) &&
    Object.entries(p).every(([k, val]) =>
      k === 'modes' || k === 'reminders'
        ? keys(val).length === keys(v[k]).length &&
          keys(val).every((n) => obj(v[k])[n] === obj(val)[n])
        : Array.isArray(val)
          ? Array.isArray(v[k]) && val.length === v[k].length
          : v[k] === val
    )
  );
}
const uuid = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(s);
const reqId = (s: unknown): s is string =>
  typeof s === 'string' && /^[a-zA-Z0-9-]{12,80}$/.test(s);
const ids = (v: unknown, valid = uuid, max = 200): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.length <= max && v.every(valid);
const filter = (s: unknown): s is CenterFilter =>
  s === 'all' || s === 'unread' || s === 'action' || s === 'trash';
export function parseRequest(raw: unknown): CenterRequest | null {
  const v = obj(raw);
  switch (v.op) {
    case 'page': {
      if (!filter(v.filter)) return null;
      if (v.before == null && v.cursor == null) return { op: v.op, filter: v.filter };
      const page = inboxPageRequest(v);
      return page?.before && page.cursor
        ? { op: v.op, filter: v.filter, before: page.before, cursor: page.cursor }
        : null;
    }
    case 'lookup':
      return ids(v.ids) ? { op: v.op, ids: v.ids } : null;
    case 'open':
      return uuid(v.id) ? { op: v.op, id: v.id } : null;
    case 'verify':
      return reqId(v.requestId) ? { op: v.op, requestId: v.requestId } : null;
    case 'undo':
      return reqId(v.requestId) && ids(v.batches, reqId, 100)
        ? { op: v.op, requestId: v.requestId, batches: v.batches }
        : null;
    case 'change': {
      const { action, target } = v;
      if (!reqId(v.requestId) || !inboxDate(v.before) || !filter(v.filter)) return null;
      if (
        action !== 'read' &&
        action !== 'unread' &&
        action !== 'delete' &&
        action !== 'restore'
      )
        return null;
      if ((action === 'restore') !== (v.filter === 'trash')) return null;
      if (target !== 'all' && target !== 'read' && !ids(target)) return null;
      if (target === 'read' && action !== 'delete') return null;
      return {
        op: v.op,
        requestId: v.requestId,
        action,
        target,
        before: v.before,
        filter: v.filter,
      };
    }
    case 'prefs':
      return { op: v.op };
    case 'syncFailure':
      return reqId(v.requestId) && (v.source === 'video' || v.source === 'workout')
        ? { op: v.op, requestId: v.requestId, source: v.source }
        : null;
    case 'focus':
      return typeof v.active === 'boolean' ? { op: v.op, active: v.active } : null;
    case 'save':
      return validPrefs(v.prefs) && (v.version === null || inboxDate(v.version))
        ? { op: v.op, prefs: parsePrefs(v.prefs), version: v.version }
        : null;
    default:
      return null;
  }
}
