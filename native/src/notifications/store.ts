import { useSyncExternalStore } from 'react';
import { rpc } from '~/lib/rpc';
import { cacheEpoch, tryLoadJson, trySaveJson } from '~/lib/store';
import { loadMe } from '~/pitch/api';
import { center } from './client';
import { createCenterCache } from './center-cache';

const cache = createCenterCache({
  epoch: cacheEpoch,
  owner: async () => (await loadMe()).userId,
  now: Date.now,
  read: tryLoadJson,
  store: trySaveJson,
  send: center,
  count: () => rpc<number>('notifications.countBellNotifications', 'general'),
});
export const inboxStore = cache;
export const useInbox = () => useSyncExternalStore(cache.subscribe, cache.snapshot);
