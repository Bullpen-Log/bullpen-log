import type { Category, NotificationPrefs } from '@/lib/notification-center';
import { inboxGroups } from './model.ts';

export const extraSections = ['delivery', 'reminders', 'sound', 'device'] as const;
export const pauseHours = [1, 8, 24, 168] as const;
export const pauseEnd = (hours: (typeof pauseHours)[number], now: number) =>
  new Date(now + hours * 3600000).toISOString();
export const deliveryGroups = { ...inboxGroups, service: ['service'] } as const;
export type DeliveryGroup = keyof typeof deliveryGroups;
export type SettingsPage =
  'index' | (typeof extraSections)[number] | 'quiet' | DeliveryGroup | 'muted';
export const deliveryKeys = Object.keys(deliveryGroups) as DeliveryGroup[];
export const reminderGroups = {
  activity: ['checkin', 'training', 'pitch', 'care', 'weekly', 'best'],
  team: ['deadline'],
} as const satisfies Record<string, readonly (keyof NotificationPrefs['reminders'])[]>;

export function groupFor(category: Category): DeliveryGroup {
  return (
    deliveryKeys.find((key) => deliveryGroups[key].some((item) => item === category)) ??
    'service'
  );
}
export function groupMode(modes: NotificationPrefs['modes'], group: DeliveryGroup) {
  const keys = deliveryGroups[group];
  const first = modes[keys[0]];
  return keys.every((key) => modes[key] === first) ? first : 'mixed';
}
export function pausedUntil(value: string | null, now: number) {
  return value && Date.parse(value) > now ? new Date(value) : null;
}

export type SettingsEdit = Partial<
  Omit<NotificationPrefs, 'modes' | 'reminders' | 'muted'>
> & {
  modes?: Partial<NotificationPrefs['modes']>;
  reminders?: Partial<NotificationPrefs['reminders']>;
  muted?: (ids: string[]) => string[];
};

// Apply each event to the latest draft, including edits queued in the same frame.
export function applySettingsEdit(
  draft: NotificationPrefs,
  { modes, reminders, muted, ...fields }: SettingsEdit
): NotificationPrefs {
  const nextMuted = muted?.(draft.muted) ?? draft.muted;
  return {
    ...draft,
    ...fields,
    modes: modes ? { ...draft.modes, ...modes } : draft.modes,
    reminders: reminders ? { ...draft.reminders, ...reminders } : draft.reminders,
    muted: nextMuted.length <= 200 ? nextMuted : draft.muted,
  };
}
