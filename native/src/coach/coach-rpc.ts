import { appCoachLocale } from '~/lib/app-language';
import { rpc } from '~/lib/rpc';
import { clearCoachChatCache } from './chat-cache';
import { devCoachLocal, onCoachLocalReset } from './chat-fixture';
import { localCoachCall } from './chat-fixture-local';
import { forgetCoachHistory, noteCoachHistory } from './chat-size';
import { dockShellNow } from './dock-store';
import { resetThreadStores } from './thread-store';

/**
 * 코치 대화 · 코치 알림 서버 동작 부르기 — 보통은 rpc 그대로. 개발 빌드에서 '이 기기 안의 코치'(coach/chat-fixture.ts CoachLocal)를 열었으면
 * 같은 이름 · 같은 인자로 이 기기 메모리의 시험 대화 · 시험 알림 설정이 답한다(공유 DB · AI 를 부르지 않는다). 실제 앱에서는 늘 rpc.
 */
export function coachRpc<T>(action: string, ...args: unknown[]): Promise<T> {
  if (devCoachLocal() && (action.startsWith('coach-chat.') || action.startsWith('coach-notify.'))) return localCoachCall(action, args, appCoachLocale()) as Promise<T>;
  return rpc<T>(action, ...args);
}

/** 대화 저장소 · 받아 둔 대화의 계정 열쇠 — 이 기기 코치는 진짜 계정의 쓰던 글 · 받아 둔 대화와 섞이지 않게 따로 */
export const coachOwnerKey = (owner: string): string => (devCoachLocal() ? `local:${owner}` : owner);

/* 다른 시험으로 바꾸면 이 기기 코치의 쓰던 글 · 받아 둔 대화도 처음으로. 빈 시험은 '대화 없음이 확인된 계정'처럼 낮은 창부터 */
onCoachLocalReset((scene) => {
  const key = `local:${dockShellNow().owner ?? ''}`;
  resetThreadStores(key);
  clearCoachChatCache();
  forgetCoachHistory();
  if (scene === 'local-empty') noteCoachHistory(key, 0);
});
