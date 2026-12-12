import type { CenterRequest, CenterResult } from '@/lib/notification-center';
import { rpc, sessionEpoch, sessionChanging } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { loadMe } from '~/pitch/api';

const listeners = new Set<() => void>();
export function onInboxChange(handler: () => void) {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}
async function bounded<T>(action: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      action(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('notification timeout')), 25000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export async function center(
  command: CenterRequest,
  expectedOwner?: string
): Promise<CenterResult> {
  const epoch = cacheEpoch(),
    session = sessionEpoch();
  const check = () => {
    if (sessionChanging() || epoch !== cacheEpoch() || session !== sessionEpoch())
      throw new Error('notification session changed');
  };
  check();
  const owner = (await bounded(loadMe)).userId;
  check();
  if (!owner || (expectedOwner !== undefined && owner !== expectedOwner))
    throw new Error('notification account changed');
  const result = await bounded(() =>
    rpc<CenterResult>('notifications.manageAppInbox', owner, command)
  );
  check();
  if (
    result.ok &&
    (command.op === 'open' ||
      command.op === 'undo' ||
      command.op === 'change' ||
      (command.op === 'verify' && result.applied))
  ) {
    listeners.forEach((handler) => handler());
    if (
      (command.op === 'change' && command.action === 'delete') ||
      command.op === 'verify'
    ) {
      void import('./delivered')
        .then((m) => m.syncDelivered(owner))
        .catch(() => undefined);
    }
  }
  return result;
}
