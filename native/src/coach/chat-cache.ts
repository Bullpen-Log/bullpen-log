import type { loadCoachChat, loadCoachThread } from '@/app/actions/coach-chat';
import type { CoachId } from '@/lib/coach/style';
import { rpc } from '~/lib/rpc';
import { noteCoachHistory } from './chat-size';
import { threadStore } from './thread-store';

/**
 * 코치 대화 미리 받기(2026-12-07 R3) — 코치 버튼이 보이는 동안 한 번 읽어 두어 ① 대화가 비었는지 확인하고(낮게 열지 정한다, chat-size.ts)
 * ② 창이 열리자마자 대화를 그린다(불러오는 동안 빈 창이 낮게 · 높게 출렁이지 않게). 읽기만 한다 — 보내기 · 읽음 표시 · 동의는 창에서만.
 * 이 앱이 켜져 있는 동안 메모리에만, 한 계정 것만 둔다(계정이 바뀌면 버린다). 쓰던 글은 여기 두지 않는다.
 */
export type CoachChatData = Extract<Awaited<ReturnType<typeof loadCoachChat>>, { ok: true }>;

let held: { owner: string; at: number; chat: CoachChatData } | null = null;
let inflight: { owner: string; p: Promise<void> } | null = null;
/** 다시 읽기까지 — 창을 닫았다 곧 다시 열면 받아 둔 것으로 그리고, 창이 뒤에서 새로 읽는다 */
const FRESH_MS = 60_000;

export function prefetchCoachChat(owner: string | null | undefined): void {
  if (!owner) return;
  if (held && held.owner !== owner) held = null;
  if (held && Date.now() - held.at < FRESH_MS) return;
  if (inflight?.owner === owner) return;
  const p = rpc<Awaited<ReturnType<typeof loadCoachChat>>>('coach-chat.loadCoachChat')
    .then((r) => {
      if (!r.ok) return;
      storeCoachChat(owner, r);
    })
    .catch(() => {})
    .finally(() => {
      if (inflight?.p === p) inflight = null;
    });
  inflight = { owner, p };
}

/** 창이 새로 읽었거나 보냈을 때 — 받아 둔 것도 그것으로(다음에 열 때 높이 · 첫 그림이 맞게) */
export function storeCoachChat(owner: string | null | undefined, chat: CoachChatData): void {
  if (!owner) return;
  held = { owner, at: Date.now(), chat };
  /* 대화 여러 개(2026-12-07): 이번에 이미 대화를 열어 봤으면 크기는 그 대화가 정한다(코치 창이 noteCoachHistory) — 옛 '최근 대화' 수로 덮지 않는다 */
  if (!threadStore(owner).lastViewed()) noteCoachHistory(owner, chat.messages.length);
}

export const cachedCoachChat = (owner: string | null | undefined): CoachChatData | null => (owner && held?.owner === owner ? held.chat : null);

export function clearCoachChatCache(): void {
  held = null;
  inflight = null;
  threads = null;
  coachOf = null;
}

/*
 * 이 계정의 지금 코치(2026-12-11) — 서버가 마지막으로 확인한 코치 번호(ai · kang · park · choi). 대화 머리의 코치 이름을 다시 열 때 바로 그린다.
 * 모르면 이름을 그리지 않는다(다른 코치 이름이 잠깐이라도 보이지 않게). 한 계정 · 메모리에만.
 */
let coachOf: { owner: string; coach: CoachId } | null = null;
export function rememberCoachId(owner: string | null | undefined, coach: CoachId): void {
  if (owner) coachOf = { owner, coach };
}
export const cachedCoachId = (owner: string | null | undefined): CoachId | null => (owner && coachOf?.owner === owner ? coachOf.coach : null);

/*
 * 대화 하나씩 받아 둔 것(2026-12-07 대화 여러 개) — 다시 열면 받아 둔 것으로 바로 그리고 뒤에서 새로 읽는다. 한 계정 · 메모리에만.
 */
export type CoachThreadData = Extract<Awaited<ReturnType<typeof loadCoachThread>>, { ok: true }>;
let threads: { owner: string; byKey: Map<string, CoachThreadData> } | null = null;

export function storeCoachThread(owner: string | null | undefined, key: string, data: CoachThreadData): void {
  if (!owner) return;
  if (threads?.owner !== owner) threads = { owner, byKey: new Map() };
  threads.byKey.set(key, data);
  noteCoachHistory(owner, data.messages.length);
}

export const cachedCoachThread = (owner: string | null | undefined, key: string | null): CoachThreadData | null =>
  owner && key && threads?.owner === owner ? (threads.byKey.get(key) ?? null) : null;

export function dropCoachThread(owner: string | null | undefined, key: string): void {
  if (owner && threads?.owner === owner) threads.byKey.delete(key);
}
