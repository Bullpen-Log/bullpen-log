import { useSyncExternalStore } from 'react';
import { newEventId } from '@/lib/calendar-edit';
import type { ThreadSource } from '@/lib/coach/thread-rules';
import type { SentAttach } from '~/coach/attach-model';

/**
 * 코치 대화 여러 개 — 앱 안 저장소(2026-12-07, docs/superpowers/specs/2026-12-07-coach-conversations-design.md 6-3 · 6-5).
 * 계정마다 메모리에만 둔다(디스크에 안 둔다 — 건강 이야기가 적힐 수 있어서). 앱을 끄거나 계정이 바뀌면 버린다.
 * - 대화 번호는 앱이 만든다(uuid). 새 대화는 첫 마디가 저장될 때 서버가 이 번호로 만든다.
 * - 쓰던 글은 대화마다 따로. 목록 · 설정 창을 오가도 그대로.
 * - 보낸 마디의 답은 보낸 대화로만 돌아간다(그새 다른 대화를 열었으면 그 대화에 '새 답' 표시만).
 */
export type ThreadKey = string;
/** at — 보내기를 처음 누른 때(COACH-DM-1212 날짜 줄, 보내는 중 · 못 보냄 줄에만 — 다시 보내도 그대로, 저장되면 서버 시각으로 바뀐다) */
export type Pending = { requestId: string; text: string; state: 'sending' | 'failed'; at?: string };

/** attach — 그 보내기에 실은 자료(R2): 다시 보내기는 늘 이것만 싣는다(같은 보내기 번호에 다른 자료를 싣지 않는다) */
type Send = Pending & { key: ThreadKey; attach: SentAttach | null };

function makeStore() {
  let open: ThreadKey | null = null;
  let lastViewed: ThreadKey | null = null;
  const drafts = new Map<ThreadKey, string>();
  /** 초안을 마지막으로 고친 때(UX-135 5 — '이어서 쓰기'는 가장 최근 초안 하나) */
  const draftAt = new Map<ThreadKey, number>();
  let draftSeq = 0;
  /** 찾기 결과로 열 대화의 마디(UX-135 5) — 한 번 쓰면 버린다 */
  const jumps = new Map<ThreadKey, string>();
  /** 아직 서버에 없는 새 대화(첫 마디 저장 전) */
  const unsaved = new Set<ThreadKey>();
  const sources = new Map<ThreadKey, ThreadSource | null>();
  const unread = new Set<ThreadKey>();
  const sends = new Map<string, Send>();
  const subs = new Set<() => void>();
  let v = 0;
  const changed = () => {
    v++;
    subs.forEach((fn) => fn());
  };

  const forgetKey = (k: ThreadKey) => {
    drafts.delete(k);
    draftAt.delete(k);
    jumps.delete(k);
    unsaved.delete(k);
    sources.delete(k);
    unread.delete(k);
    for (const [id, s] of sends) if (s.key === k) sends.delete(id);
    if (open === k) open = null;
    if (lastViewed === k) lastViewed = null;
    changed();
  };

  return {
    /** 바뀔 때마다 늘어나는 번호 — 화면이 useSyncExternalStore 로 다시 그린다 */
    version: () => v,
    open: (): ThreadKey | null => open,
    lastViewed: (): ThreadKey | null => lastViewed,
    setOpen(k: ThreadKey) {
      open = k;
      lastViewed = k;
      unread.delete(k);
      changed();
    },
    /** 새 초안 대화(번호를 지금 만든다) — 기록 입구면 그 기록을 붙인다. 바로 연다 */
    newDraft(source: ThreadSource | null = null): ThreadKey {
      const k = newEventId();
      unsaved.add(k);
      sources.set(k, source);
      open = k;
      lastViewed = k;
      changed();
      return k;
    },
    isDraft: (k: ThreadKey) => unsaved.has(k),
    /** 저장 전 새 대화에 보내지 않은 글(또는 못 보낸 첫 말)이 있나 — 목록에 없어서, 떠나면 다시 찾을 길이 없다 */
    isBusyDraft: (k: ThreadKey) => unsaved.has(k) && (!!drafts.get(k)?.trim() || [...sends.values()].some((s) => s.key === k)),
    /**
     * 사용자가 고른 초안 지우기(검토 05) — 저장 전 새 대화면 그 대화째, 저장된 대화면 쓰던 글만. 다른 대화로 옮기는 것만으로는 지우지 않는다
     */
    discardDraft(k: ThreadKey) {
      if (unsaved.has(k)) return forgetKey(k);
      drafts.delete(k);
      draftAt.delete(k);
      changed();
    },
    /** '기록 없이 계속' — 초안에서 기록만 뗀다(쓰던 글은 그대로) */
    clearSource(k: ThreadKey) {
      sources.set(k, null);
      changed();
    },
    /** 대화 기록을 모두 지웠을 때 — 같은 저장소를 비운다(열린 화면이 구독한 채로 알게) */
    clear() {
      open = null;
      lastViewed = null;
      drafts.clear();
      draftAt.clear();
      jumps.clear();
      unsaved.clear();
      sources.clear();
      unread.clear();
      sends.clear();
      changed();
    },
    sourceOf: (k: ThreadKey): ThreadSource | null => sources.get(k) ?? null,
    draft: (k: ThreadKey) => drafts.get(k) ?? '',
    setDraft(k: ThreadKey, text: string) {
      if (text) {
        drafts.set(k, text);
        if (text.trim()) draftAt.set(k, ++draftSeq);
        else draftAt.delete(k);
      } else {
        drafts.delete(k);
        draftAt.delete(k);
      }
      changed();
    },
    /**
     * '이어서 쓰기'(UX-135 5) — 지금 연 대화가 아닌 가장 최근 초안 하나. 본문은 돌려주지 않는다(목록 · 잠금 화면에 글을 보이지 않게).
     * unsaved — 아직 서버에 없는 새 대화(목록에 없다)
     */
    latestDraft(exclude: ThreadKey | null): { key: ThreadKey; unsaved: boolean } | null {
      let best: { key: ThreadKey; at: number } | null = null;
      for (const [key, at] of draftAt) if (key !== exclude && drafts.get(key)?.trim() && (!best || at > best.at)) best = { key, at };
      return best ? { key: best.key, unsaved: unsaved.has(best.key) } : null;
    },
    hasDraft: (k: ThreadKey) => !!drafts.get(k)?.trim(),
    setJump(k: ThreadKey, messageId: string) {
      jumps.set(k, messageId);
    },
    takeJump(k: ThreadKey): string | null {
      const m = jumps.get(k) ?? null;
      jumps.delete(k);
      return m;
    },
    /** 보내기 시작 — 글은 쓰던 칸에서 빠져 '보내는 중'으로 그 대화 밑에 남는다 */
    startSend(k: ThreadKey, text: string, attach: SentAttach | null = null): { requestId: string; newThread: boolean } {
      const requestId = newEventId();
      sends.set(requestId, { requestId, key: k, text, state: 'sending', attach, at: new Date().toISOString() });
      drafts.delete(k);
      draftAt.delete(k);
      changed();
      return { requestId, newThread: unsaved.has(k) };
    },
    /** 답이 왔다 — 보낸 대화의 번호를 돌려준다(지금 열린 대화가 아니면 '새 답' 표시). 모르는 번호면 null */
    finishSend(requestId: string, _reply: string): ThreadKey | null {
      const s = sends.get(requestId);
      if (!s) return null;
      sends.delete(requestId);
      unsaved.delete(s.key);
      if (s.key !== open) unread.add(s.key);
      changed();
      return s.key;
    },
    failSend(requestId: string) {
      const s = sends.get(requestId);
      if (!s) return;
      s.state = 'failed';
      changed();
    },
    pending: (k: ThreadKey): Pending[] =>
      [...sends.values()].filter((s) => s.key === k).map(({ requestId, text, state, at }) => ({ requestId, text, state, at })),
    /** [다시 보내기] — 같은 보내기 번호로(서버가 이미 저장했으면 AI 를 다시 부르지 않는다). 실패한 것만 */
    /* 그 보내기 줄의 대화 · 글 · 자료를 그대로 돌려준다 — 부르는 쪽이 지금 열린 대화나 다른 글로 바꿔 보내지 않게(R2) */
    /**
     * canAttach — 지금 서버가 붙인 자료를 받는가(R2). 얼려 둔 자료가 있는 줄인데 false 면 'attach' 를 돌려주고 줄은 실패 그대로 둔다
     * (옛 서버는 붙인 칸을 버리고 마디를 센다 — 나중에 받는 서버가 되면 같은 줄을 그대로 다시 보낸다)
     */
    retry(requestId: string, openKey?: ThreadKey | null, canAttach = true): { requestId: string; key: ThreadKey; text: string; newThread: boolean; attach: SentAttach | null } | 'attach' | null {
      const s = sends.get(requestId);
      if (!s || s.state !== 'failed') return null;
      /* 늦게 불린 콜백 — 그 줄의 대화가 지금 열린 대화가 아니면 보내지 않는다(C04) */
      if (openKey !== undefined && s.key !== openKey) return null;
      if (s.attach && !canAttach) return 'attach';
      s.state = 'sending';
      changed();
      return { requestId, key: s.key, text: s.text, newThread: unsaved.has(s.key), attach: s.attach };
    },
    /** [고치기] — 실패한 글을 쓰던 칸으로 되돌린다 */
    takeBack(requestId: string): string | null {
      const s = sends.get(requestId);
      if (!s || s.state !== 'failed') return null;
      /* 그새 입력칸에 쓴 글이 있으면 덮지 않는다 — 실패한 글은 '보내지 못함' 줄로 남는다(C04, 합쳐 500자를 넘기지도 않는다) */
      if (drafts.get(s.key)?.trim()) return null;
      sends.delete(requestId);
      drafts.set(s.key, s.text);
      draftAt.set(s.key, ++draftSeq);
      changed();
      return s.text;
    },
    /** 다시 읽은 대화에 이미 저장된 보내기(답을 못 받고 끊긴 것) — '보내는 중' · '보내지 못했어요'에서 뺀다 */
    settle(k: ThreadKey, savedRequests: readonly string[]) {
      const saved = new Set(savedRequests);
      let hit = false;
      for (const [id, s] of sends)
        if (s.key === k && saved.has(id)) {
          sends.delete(id);
          hit = true;
        }
      if (saved.size) unsaved.delete(k);
      if (hit) changed();
    },
    /** 서버에 있는 대화로 표시(목록에서 고른 대화 · 첫 마디 저장 뒤) */
    markSaved(k: ThreadKey) {
      unsaved.delete(k);
      changed();
    },
    /** 지운 대화 — 쓰던 글 · 보내는 중 · 표시를 모두 버린다 */
    forget: (k: ThreadKey) => forgetKey(k),
    /**
     * 지워진 메인(AI 끄기 · 다른 기기)에 쓰던 글을 새 메인으로 옮기고 옛 번호는 잊는다(R2) — 새 메인에 이미 쓴 글이 있으면 그 글을 두고 옮기지 않는다
     */
    moveDraft(from: ThreadKey, to: ThreadKey) {
      const text = drafts.get(from);
      if (text?.trim() && !drafts.get(to)?.trim()) {
        drafts.set(to, text);
        draftAt.set(to, ++draftSeq);
      }
      forgetKey(from);
    },
    unread: (k: ThreadKey) => unread.has(k),
    subscribe(fn: () => void): () => void {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

export type ThreadStore = ReturnType<typeof makeStore>;

const stores = new Map<string, ThreadStore>();

/** 그 계정의 저장소(계정마다 하나) */
export function threadStore(owner: string): ThreadStore {
  let s = stores.get(owner);
  if (!s) {
    s = makeStore();
    stores.set(owner, s);
  }
  return s;
}

/** 화면에서 쓰는 저장소 — 바뀌면 다시 그린다(훅이 돌려준 값이라 React 컴파일러가 붙잡은 값으로 본다) */
export function useThreadStore(owner: string): ThreadStore {
  const s = threadStore(owner);
  useSyncExternalStore(s.subscribe, s.version);
  return s;
}

/** 로그아웃 · 계정 전환이면 모두, 대화 기록을 모두 지웠으면 그 계정만 */
export function resetThreadStores(owner?: string): void {
  if (owner !== undefined) return stores.get(owner)?.clear();
  for (const s of stores.values()) s.clear();
  stores.clear();
}

/**
 * 코치를 열 때 보일 대화(설계 6-3) — ① 기록 입구: 같은 기록의 대화, 없으면 그 기록의 새 초안 ② 안 읽은 '먼저 말 걸기'
 * ③ 마지막으로 본 대화 ④ (앱을 다시 켰으면) 가장 최근 대화 ⑤ 없으면 새 초안.
 */
export function pickOpenThread(i: {
  /** 메인 대화(2026-12-09) — 있으면 코치 단추로 열 때 늘 이 대화 */
  main?: string | null;
  sourceThread: string | null;
  source: ThreadSource | null;
  unreadNudge: string | null;
  lastViewed: string | null;
  newest: string | null;
  /** 마지막으로 본 대화가 보내지 않은 글이 있는 새 대화 — 안 읽은 먼저 말 걸기보다 앞(글이 말없이 사라지지 않게, 먼저 말 건 대화는 목록의 점으로) */
  keepLastViewed?: boolean;
}): { kind: 'thread'; id: string } | { kind: 'draft'; source: ThreadSource | null } {
  if (i.source) return i.sourceThread ? { kind: 'thread', id: i.sourceThread } : { kind: 'draft', source: i.source };
  if (i.keepLastViewed && i.lastViewed) return { kind: 'thread', id: i.lastViewed };
  if (i.main) return { kind: 'thread', id: i.main };
  const id = i.unreadNudge ?? i.lastViewed ?? i.newest;
  return id ? { kind: 'thread', id } : { kind: 'draft', source: null };
}

/** 제안 칩을 눌렀을 때 — 쓰던 글이 있으면 바꾸기 전에 묻는다(보내지는 않는다) */
export function suggestionAction(draft: string): 'insert' | 'confirm' {
  return draft.trim() ? 'confirm' : 'insert';
}

/** 지워진 메인을 새로 받는 횟수 상한(R2) — 그 뒤에도 사라지면 새 초안(끝없이 다시 고르지 않는다) */
export const MAIN_RECOVER_MAX = 2;

/**
 * 열려던 대화가 서버에 없을 때(R2) — 주제 대화면 메인은 그대로(화면이 메인을 연다). 메인이면 서버가 함께 준 지금 메인으로 옮긴다.
 * 서버가 같은 번호를 다시 주거나 · 메인을 안 주거나 · 상한을 넘으면 메인을 비운다(화면은 새 초안). tries 는 메인을 제대로 불러오면 0 으로 돌린다.
 */
export function recoverMissing(i: { key: string; main: string | null; serverMain: string | null; tries: number }): { main: string | null; tries: number } {
  if (i.key !== i.main) return { main: i.main, tries: i.tries };
  if (i.serverMain && i.serverMain !== i.key && i.tries < MAIN_RECOVER_MAX) return { main: i.serverMain, tries: i.tries + 1 };
  return { main: null, tries: i.tries };
}

/** 목록 줄(R2) — 서버가 준 메인은 늘 맨 위에 고정, 주제 대화는 받은 차례대로 · 찾기 글로 주제만 거른다. noMatch — 메인만 남고 맞는 주제가 없다 */
export function listRowsOf<T extends { main: boolean; title: string }>(list: readonly T[] | null, query: string): { main: T | null; rows: T[]; noMatch: boolean } {
  const q = query.trim().toLocaleLowerCase();
  const main = (list ?? []).find((t) => t.main) ?? null;
  const topics = (list ?? []).filter((t) => t !== main && (!q || t.title.toLocaleLowerCase().includes(q)));
  return { main, rows: main ? [main, ...topics] : topics, noMatch: !!main && !!q && !topics.length };
}
