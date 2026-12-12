import { AppState } from 'react-native';
import { center } from '~/notifications/client';
import { canOpen } from '~/shell/release';

// One request per source while a drain is reporting multiple failures. The server
// also enforces a persistent six-hour limit across restarts and devices.
const recent = new Map<string, number>();
export async function reportRecovery(
  source: 'video' | 'workout',
  owner: string,
  stillFailed: () => boolean
) {
  if (AppState.currentState !== 'background' || !owner || !stillFailed()) return;
  if (!canOpen(source === 'video' ? '/my-videos' : '/workout-recovery')) return;
  const since = Date.now() - 60_000;
  for (const [key, at] of recent) if (at < since) recent.delete(key);
  const key = source + ':' + owner;
  if (recent.has(key)) return;
  recent.set(key, Date.now());
  const requestId = [
    Date.now(),
    Math.random().toString(36).slice(2),
    Math.random().toString(36).slice(2),
  ].join('-');
  // No sender text, session ID, local key, video path, or error string leaves this device.
  await center({ op: 'syncFailure', source, requestId }, owner);
}
