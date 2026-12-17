import * as Notifications from 'expo-notifications';
import type { CalendarEventView } from '@/lib/calendar-event';
import { appCoachLocale } from '~/lib/app-language';
import { rpc, sessionEpoch, sessionChanging } from '~/lib/rpc';
import { SITE_URL } from '~/lib/site';
import { cacheEpoch } from '~/lib/store';
import { showAppAlert } from '~/shell/app-dialog';
import { canOpen, pushOpen, releaseOwnerNow } from '~/shell/release';
import { center } from './client';
import {
  matchingRequests,
  presentedId,
  resolveTarget,
  type TapPayload,
} from './push-model';

const liveAccount = (owner: string) => {
  const epoch = cacheEpoch(),
    session = sessionEpoch();
  return () =>
    owner === releaseOwnerNow() &&
    epoch === cacheEpoch() &&
    session === sessionEpoch() &&
    !sessionChanging();
};

/** Match only server-confirmed tombstones. Unknown ids may belong to another account. */
export async function syncDelivered(owner: string): Promise<void> {
  const live = liveAccount(owner);
  try {
    if (!live()) return;
    const presented = (await Notifications.getPresentedNotificationsAsync()).map(
      (n) => n.request
    );
    const ids = [
      ...new Set(presented.map(presentedId).filter((v): v is string => v !== null)),
    ];
    for (let i = 0; i < ids.length; i += 200) {
      if (!live()) return;
      const r = await center({ op: 'lookup', ids: ids.slice(i, i + 200) }, owner);
      if (!live() || !r.ok) return;
      const keys = matchingRequests(presented, r.hiddenIds ?? []);
      await Promise.allSettled(
        keys.map((key) => Notifications.dismissNotificationAsync(key))
      );
    }
  } catch {
    /* Retry when the app next becomes active. Never cancel local timers. */
  }
}

function unavailable(live: () => boolean, offline: boolean) {
  if (!live()) return;
  const lang = appCoachLocale();
  const t = (ko: string, en: string, ja: string) =>
    lang === 'ja' ? ja : lang === 'en' ? en : ko;
  showAppAlert(
    t('알림을 열 수 없어요', 'Cannot open notification', '通知を開けません'),
    offline
      ? t(
          '연결을 확인한 후 알림함에서 다시 시도해 주세요.',
          'Check your connection and try again in your inbox.',
          '接続を確認し、通知一覧でもう一度お試しください。'
        )
      : t(
          '이미 삭제되었거나 이 계정에서 열 수 없는 항목이에요.',
          'This item is no longer available to this account.',
          'すでに削除されたか、このアカウントで開けない項目です。'
        ),
    [
      { text: t('닫기', 'Close', '閉じる'), style: 'cancel' },
      {
        text: t('알림함으로', 'Open inbox', '通知一覧へ'),
        onPress: () => {
          if (live()) pushOpen('/notice');
        },
      },
    ]
  );
}

/** Keep only the last tap when two server checks race. Do not navigate on account change. */
let intent = 0;
export async function openDelivered(
  { target, data }: TapPayload,
  allowed: (href: string) => boolean,
  route: (href: string, data: unknown) => void
) {
  const ticket = ++intent;
  const owner = releaseOwnerNow();
  if (!owner) return;
  const current = liveAccount(owner);
  const live = () => ticket === intent && current();
  let openedId: string | null = null;
  try {
    const href = await resolveTarget(target, {
      origin: SITE_URL,
      live,
      events: async () => {
        const r = await rpc<{ ok: true; events: CalendarEventView[] } | { ok: false }>(
          'app.loadAppEvents'
        );
        return r.ok ? r.events : [];
      },
      lookup: async (id) => {
        const r = await center({ op: 'lookup', ids: [id] }, owner);
        if (!r.ok) return [];
        const item = r.items?.find((n) => n.id === id) ?? r.latest;
        if (!item) return [];
        openedId = item.id;
        // The server can replace a superseded event. Its current id controls routing and reads.
        return [{ id, link: item.link || '/notice?notificationId=' + item.id }];
      },
    });
    if (!live()) return;
    if (!href || !canOpen(href) || !allowed(href)) return unavailable(live, false);
    route(href, data);
    if (openedId && live())
      await center({ op: 'open', id: openedId }, owner).catch(() => undefined);
  } catch {
    unavailable(live, true);
  }
}
