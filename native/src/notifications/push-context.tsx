import { usePathname, useRootNavigationState } from 'expo-router';
import { stackOf } from '~/coach/dock-model';
import { useEffect } from 'react';
import { appCoachLocale } from '~/lib/app-language';
import { releaseOwnerNow } from '~/shell/release';
import { toast } from '~/shell/toast';
import { center } from './client';
import { foreground, inWorkout } from './push-model';

let screen = '/';
let quietWorkout = true;
let exercising = false;
export const foregroundPush = (id: string, data: unknown) =>
  foreground(id, data, screen, quietWorkout, exercising);

// Serialize start, refresh and stop so a delayed start cannot overwrite the end of a workout.
let steps = Promise.resolve();
function signal(owner: string, active: boolean) {
  steps = steps
    .then(async () => {
      if (owner !== releaseOwnerNow()) return;
      const r = await center({ op: 'focus', active }, owner);
      if (!r.ok || owner !== releaseOwnerNow()) return;
      if (r.prefs) quietWorkout = r.prefs.workout;
      const n = r.focusCount ?? 0;
      if (!active && n > 0 && !exercising) {
        const lang = appCoachLocale();
        toast(
          lang === 'ja'
            ? `運動中の未読通知は${n}件です。`
            : lang === 'en'
              ? `${n} unread during your workout. Check your inbox.`
              : `운동 중 안 읽은 알림 ${n}건이 있어요. 알림함에서 확인하세요.`,
          'info'
        );
      }
    })
    .catch(() => undefined);
}

export function PushContext({
  owner,
  webPath,
}: {
  owner: string | null;
  webPath: string;
}) {
  const path = usePathname();
  const active = inWorkout(path, stackOf(useRootNavigationState()));
  useEffect(() => {
    screen = path === '/' ? webPath : path;
    exercising = active;
    return () => {
      screen = '/';
      exercising = false;
    };
  }, [active, path, webPath]);
  useEffect(() => {
    if (!owner || !active) return;
    quietWorkout = true;
    signal(owner, true);
    const timer = setInterval(() => signal(owner, true), 60 * 60 * 1000);
    return () => {
      clearInterval(timer);
      signal(owner, false);
    };
  }, [owner, active]);
  return null;
}
