import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { foregroundPush } from '~/notifications/push-context';
import { isPushEnabled, pushTarget, type TapPayload } from '~/notifications/push-model';
import { rpc } from '~/lib/rpc';
import { loadJson, saveJson } from '~/lib/store';
import { createPushQueue, pushPlan, type PushReg } from '~/shell/push-intent';

/**
 * 휴대폰 푸시(2026-10-28 해외판 6단계, 설계 docs/designs/overseas-sinker-dugout.md) — 댓글 · 답 · 참가 같은 알림을 폰으로.
 * 보내기는 서버(lib/notify.ts → Expo 푸시)가 하고, 앱은 로그인한 뒤 Expo 토큰을 서버에 등록(push.registerPushDevice) · 로그아웃 때 지운다.
 * 누르면 알림의 link(사이트 주소)를 연다.
 *
 * Expo 프로젝트 번호(app.json extra.eas.projectId)가 없으면 아무것도 안 한다 — 김민이 Expo 계정 · 프로젝트를 만들고 애플 푸시 열쇠를 올린 뒤에 돈다.
 */
const projectId: string | undefined =
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;

/*
 * 앱이 앞에 떠 있을 때 — 서버 푸시는 띄우고, 앱이 건 알림은 예전 규칙 그대로(BullpenNativeModule.swift AlarmPresenter):
 * 홈 일정 알림('bullpen.event-…')만 띄우고 쉬는 시계 알림은 안 띄운다(화면이 이미 알린다).
 */
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const {show,sound}=foregroundPush(n.request.identifier, n.request.content.data);
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: sound, shouldSetBadge: false };
  },
});

const REG_KEY = 'bullpen-push-reg';
/* 이 폰이 서버에 마지막으로 등록한 계정 · 토큰(앱을 다시 켜도 남는다 — 허락을 거둔 뒤 다시 켰을 때 옛 토큰을 지우려고) */
let last: PushReg | null = null;
let lastLoaded = false;
const loadLast = async () => {
  if (lastLoaded) return last;
  const v = (await loadJson(REG_KEY)) as PushReg | null;
  if (!lastLoaded) last = v && typeof v.user === 'string' && typeof v.token === 'string' ? v : null;
  lastLoaded = true;
  return last;
};
const setLast = (v: PushReg | null) => {
  last = v;
  lastLoaded = true;
  void saveJson(REG_KEY, v);
};

/* 등록 · 지우기는 하나씩 차례로 — 늦게 끝난 앞 작업이 거둔 허락 · 로그아웃 뒤에 등록하지 않게(감사 25, push-intent.ts createPushQueue) */
const queue = createPushQueue();

/**
 * 앱을 켤 때 · 다시 볼 때마다 — 허락(알림 설정이나 일정 저장 때만 묻는다) · 토큰을 보고 서버와 맞춘다(2026-12-11 감사 25, 판정은 push-intent.ts pushPlan).
 * 허락을 거뒀으면 서버의 그 토큰을 지운다. 토큰이 바뀌면 새 것을 등록하고 옛 것은 지운다. 실패하면(꺼진 망) 그대로 두고 다음에.
 * 토큰을 받은 뒤 허락을 한 번 더 보고, 서버를 부르기 바로 전에 더 새 작업(다시 보기 · 로그아웃)이 왔는지 본다 — 왔으면 그만둔다.
 */
const CLEANUP_KEY = 'bullpen-push-cleanup';
/*
 * 바뀐 뒤 지우지 못한 옛 토큰(잠깐 실패) — 그 토큰을 등록한 계정으로 로그인했을 때만 다시 지운다(다른 계정의 자격으로는 지울 수 없고 지우지도 않는다).
 * 다른 계정 · 로그아웃 동안에는 그대로 남겨 둔다. 서버는 이 계정 것일 때만 지운다.
 */
type Cleanup = { owner: string; token: string };
const readCleanup = async (): Promise<Cleanup[]> => {
  const v = (await loadJson(CLEANUP_KEY)) as unknown;
  return Array.isArray(v) ? v.filter((x): x is Cleanup => !!x && typeof x === 'object' && typeof (x as Cleanup).owner === 'string' && typeof (x as Cleanup).token === 'string') : [];
};
async function retryCleanup(owner: string, stale: () => boolean) {
  const list = await readCleanup();
  if (!list.some((c) => c.owner === owner)) return;
  const left: Cleanup[] = [];
  for (const c of list) {
    if (c.owner !== owner || stale()) {
      left.push(c);
      continue;
    }
    const r = await rpc<{ ok: boolean }>('push.unregisterPushDevice', { token: c.token }).catch(() => ({ ok: false }));
    if (!r.ok) left.push(c);
  }
  await saveJson(CLEANUP_KEY, left.length ? left : null);
}
const keepForCleanup = async (owner: string, token: string) => {
  const list = await readCleanup();
  if (list.some((c) => c.owner === owner && c.token === token)) return;
  await saveJson(CLEANUP_KEY, [...list, { owner, token }]);
};
/** 이 기기의 토큰 — 멈춰도 차례(로그아웃의 지우기)를 막지 않게 15초까지만 */
const deviceToken = async (): Promise<string | null> =>
  ((await Promise.race([Notifications.getExpoPushTokenAsync({ projectId: projectId as string }).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 15_000))]))?.data ?? null);

export async function registrationKnown(userId: string) {
  return !!projectId && (await loadLast())?.user === userId;
}

export function registerPush(userId: string): Promise<void> {
  if (!projectId) return Promise.resolve();
  return queue.run(async (stale) => {
    try {
      await retryCleanup(userId, stale);
      const perm = await Notifications.getPermissionsAsync();
      if (perm.status === 'undetermined' || stale()) return;
      const prev = await loadLast();
      /* 허락이 없어도 토큰은 받아 본다(남긴 기록이 없으면 — 옛 앱이 기록 전에 등록한 토큰을 지우려고) */
      const t = isPushEnabled(perm) || !prev ? await deviceToken() : null;
      if (stale()) return;
      /* 토큰을 기다리는 동안 허락을 거뒀을 수 있다 — 지금 허락으로 다시 */
      const granted = isPushEnabled(perm) && isPushEnabled(await Notifications.getPermissionsAsync());
      const plan = pushPlan({ user: userId, granted, token: t, last: prev });
      if (plan.kind === 'keep' || stale()) return;
      if (plan.kind === 'unregister') {
        const r = await rpc<{ ok: boolean }>('push.unregisterPushDevice', { token: plan.token });
        if (r.ok) setLast(null);
        return;
      }
      const r = await rpc<{ ok: boolean }>('push.registerPushDevice', { token: plan.token, app: 'sinker', platform: 'ios' });
      if (!r.ok) return;
      setLast({ user: userId, token: plan.token });
      if (plan.unregisterOld) {
        const u = await rpc<{ ok: boolean }>('push.unregisterPushDevice', { token: plan.unregisterOld }).catch(() => ({ ok: false }));
        if (!u.ok) await keepForCleanup(userId, plan.unregisterOld);
      }
    } catch {
      /* 신호 · 애플 등록 실패 — 다음에 */
    }
  });
}

/** 로그아웃 직전 — 이 폰으로 앞사람 알림이 오지 않게 서버에서 이 토큰을 지운다(로그인이 살아 있을 때 불러야 한다). 앞서 돌던 등록이 끝난 뒤에 돈다 */
export function unregisterPush(): Promise<void> {
  return queue.run(async () => {
    const prev = await loadLast();
    setLast(null);
    if (!prev) return;
    await rpc('push.unregisterPushDevice', { token: prev.token }).catch(() => undefined);
  });
}

/** 알림을 누르면 그 주소로 — 앱이 꺼져 있다가 알림으로 켜진 때(마지막 응답)도. id 는 그 알림의 번호(같은 알림의 두 응답을 한 번으로 — push-intent.ts) */
export function usePushTaps(open: (link: string, id: string, payload: TapPayload) => void) {
  useEffect(() => {
    let active = true;
    let heard = false;
    const go = (r: Notifications.NotificationResponse | null) => {
      if (!active || !r || r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const { identifier, content: { data } } = r.notification.request;
      const target = pushTarget(identifier, data);
      if (target) {
        const link = target.kind === 'legacy' ? target.href : target.kind === 'calendar' ? '/calendar' : '/notice';
        open(link, identifier, { target, data });
      }
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      heard = true;
      go(r);
    });
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (!heard) go(r);
    }).catch(() => undefined);
    return () => { active = false; sub.remove(); };
  }, [open]);
}
