import type {
  CenterItem,
  CenterFilter,
  CenterPage,
  CenterRequest,
  CenterResult,
} from '@/lib/notification-center';
import { parseRequest } from '@/lib/notification-center';

type Change = Extract<CenterRequest, { op: 'change' }>;
type Write = Change | Extract<CenterRequest, { op: 'undo' }>;
type Snapshot = { before: string; filter: CenterFilter };
type Undo = { batches: string[]; count: number; until: number };
const commandId = () =>
  [
    Date.now().toString(36),
    Math.random().toString(36).slice(2),
    Math.random().toString(36).slice(2),
  ].join('-');
function validJournal(value: unknown): value is Write {
  const command = parseRequest(value);
  return command?.op === 'change' || command?.op === 'undo';
}
type State = {
  page: CenterPage | null;
  unread: number | null;
  filter: CenterFilter;
  loading: boolean;
  more: boolean;
  writing: boolean;
  ready: boolean;
  error: boolean;
  moreError: boolean;
  pending: Write | null;
  retry: Write | null;
  undo: Undo | null;
};
const empty: State = {
  page: null,
  unread: null,
  filter: 'all',
  loading: false,
  more: false,
  writing: false,
  ready: false,
  error: false,
  moreError: false,
  pending: null,
  retry: null,
  undo: null,
};

// Keep data on the device limited to an account-scoped receipt, never message text.
type Dependencies = {
  epoch: () => number;
  owner: () => Promise<string>;
  now: () => number;
  read: (key: string) => Promise<{ ok: false } | { ok: true; value: unknown }>;
  store: (key: string, v: unknown) => Promise<boolean>;
  count: () => Promise<number>;
  send: (req: CenterRequest, owner: string) => Promise<CenterResult>;
};

function project(page: CenterPage, cmd: Change): CenterPage {
  const { target, action, filter } = cmd;
  const ids = Array.isArray(target) ? new Set(target) : null;
  const deleting = action === 'delete' || action === 'restore';
  const items: CenterItem[] = [];
  let read = 0,
    unread = 0;
  for (const item of page.items) {
    if ((target === 'read' && !item.read) || (ids && !ids.has(item.id))) {
      items.push(item);
      continue;
    }
    if (item.read) read++;
    else unread++;
    if (deleting || (filter === 'unread' && action === 'read')) continue;
    items.push({ ...item, read: action === 'read' });
  }
  if (!ids) {
    read = page.readCount;
    unread = target === 'read' ? 0 : page.total - read;
  }
  const remove = deleting
    ? read + unread
    : filter === 'unread' && action === 'read'
      ? unread
      : 0;
  const readDelta =
    deleting || action === 'unread' ? -read : filter === 'unread' ? 0 : unread;
  const unreadDelta =
    action === 'restore' ? unread : action === 'unread' ? read : -unread;
  return {
    ...page,
    items,
    total: Math.max(0, page.total - remove),
    readCount: Math.max(0, page.readCount + readDelta),
    unread: Math.max(0, page.unread + unreadDelta),
  };
}
export function createCenterCache(d: Dependencies) {
  const listeners = new Set<() => void>();
  let epoch = d.epoch(),
    generation = 0,
    seq = 0,
    countSeq = 0;
  let rollback: Pick<State, 'page' | 'unread' | 'filter'> | null = null;
  let state = empty,
    owner = '';
  const snapshot = () => (epoch === d.epoch() ? state : empty);
  const set = (p: Partial<State>) => {
    state = { ...state, ...p };
    listeners.forEach((f) => f());
  };
  const reset = () => {
    generation++;
    seq++;
    countSeq++;
    owner = '';
    epoch = d.epoch();
    rollback = null;
    set(empty);
  };
  const current = (g: number) => g === generation && epoch === d.epoch();
  function sync() {
    if (epoch !== d.epoch()) reset();
  }
  const key = () => 'sinker:notification-center:' + owner;
  async function count() {
    sync();
    if (state.writing || state.pending) return;
    const ticket = ++countSeq,
      g = generation;
    try {
      const unread = await d.count();
      if (current(g) && ticket === countSeq) set({ unread });
    } catch {
      /* Keep the prior count on a network failure. */
    }
  }
  async function load(filter?: CenterFilter, more = false): Promise<void> {
    sync();
    if (state.writing) return;
    const f = filter ?? state.filter;
    const old = state.page;
    if (more && (!old?.next || state.loading || state.more)) return;
    const g = generation,
      ticket = ++seq;
    const active = () => current(g) && ticket === seq;
    set({
      loading: !more,
      more,
      filter: f,
      error: false,
      moreError: false,
      ...(state.filter !== f ? { page: null } : {}),
    });
    try {
      const user = await d.owner();
      if (!active()) return;
      if (!user) throw Error();
      if (owner && owner !== user) {
        reset();
        return load(f);
      }
      owner = user;
      if (!state.ready) {
        const disk = await d.read(key());
        if (!active()) return;
        if (disk.ok && disk.value == null) set({ ready: true });
        else if (disk.ok && validJournal(disk.value))
          set({ ready: true, pending: disk.value });
      }
      if (state.pending && !more) {
        await resolve(state.pending, true);
        return;
      }
      const response = await d.send(
        {
          op: 'page',
          filter: f,
          ...(more && old?.next ? { before: old.before, cursor: old.next } : {}),
        },
        user
      );
      if (!active()) return;
      if (!response.ok || !response.page) throw Error();
      let page = response.page;
      if (more && old) {
        const rows = new Map(old.items.map((n) => [n.id, n]));
        for (const n of page.items) rows.set(n.id, n);
        page = { ...page, items: [...rows.values()] };
      }
      countSeq++;
      set({ page, unread: page.unread });
    } catch {
      if (active()) set(more ? { moreError: true } : { error: true });
    } finally {
      if (active()) set({ loading: false, more: false });
    }
  }
  async function resolve(cmd: Write, verify = false) {
    sync();
    if (!state.ready || state.writing || (!verify && state.pending)) return;
    const g = generation,
      previous =
        verify && rollback?.filter === state.filter
          ? rollback
          : { page: state.page, unread: state.unread, filter: state.filter };
    seq++;
    countSeq++;
    const optimistic =
      cmd.op === 'change' &&
      state.filter === cmd.filter &&
      previous.page?.before === cmd.before
        ? project(previous.page, cmd)
        : null;
    set({
      writing: true,
      loading: false,
      more: false,
      retry: null,
      ...(!verify && optimistic ? { page: optimistic, unread: optimistic.unread } : {}),
    });
    let refresh = false;
    try {
      if (!verify) {
        const saved = await d.store(key(), cmd);
        if (!current(g)) return;
        if (!saved) {
          set({ ...previous, retry: cmd });
          return;
        }
        rollback = previous;
        set({ pending: cmd });
      }
      const r = await d.send(
        verify ? { op: 'verify', requestId: cmd.requestId } : cmd,
        owner
      );
      if (!current(g)) return;
      // Failure to acknowledge a receipt must never result in a blind replay.
      if (verify && (!r.ok || r.applied == null)) return;
      const cleared = await d.store(key(), null);
      if (!current(g) || !cleared) return;
      rollback = null;
      if (!r.ok || r.applied === false) {
        set({ ...previous, pending: null, retry: cmd });
        refresh = verify;
        return;
      }
      let undo = state.undo;
      if (cmd.op === 'change' && cmd.action === 'delete' && r.changed) {
        const now = d.now();
        const prior =
          undo && undo.until > now && undo.batches.length < 100 ? undo : null;
        undo = {
          batches: [...(prior?.batches ?? []), cmd.requestId],
          count: (prior?.count ?? 0) + r.changed,
          until: now + 5000,
        };
      }
      if (cmd.op === 'undo' || cmd.action === 'restore') undo = null;
      set({ pending: null, undo, unread: r.unread ?? state.unread });
      refresh =
        verify ||
        !optimistic ||
        cmd.op === 'undo' ||
        cmd.action !== 'delete' ||
        !optimistic.items.length ||
        r.changed === 0 ||
        (cmd.op === 'change' &&
          previous.page &&
          r.changed !== previous.page.total - optimistic.total) ||
        r.unread !== optimistic.unread;
    } catch {
      if (current(g) && !state.pending) set({ ...previous, retry: cmd });
    } finally {
      if (current(g)) {
        set({ writing: false });
        if (refresh) await load();
      }
    }
  }
  async function change(
    action: Change['action'],
    target: Change['target'],
    scope?: Snapshot
  ) {
    sync();
    const { filter, page } = state;
    if (!page && !scope) return;
    const cmd: Change = {
      op: 'change',
      action,
      target,
      requestId: commandId(),
      filter: scope?.filter ?? filter,
      before: scope?.before ?? page!.before,
    };
    if (validJournal(cmd)) await resolve(cmd);
  }
  async function undo() {
    sync();
    const toast = state.undo;
    if (!toast || toast.until <= d.now()) return;
    await resolve({ op: 'undo', requestId: commandId(), batches: toast.batches });
  }
  return {
    snapshot,
    reset,
    load,
    count,
    change,
    undo,
    subscribe: (f: () => void) => {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
    more: () => load(undefined, true),
    clearUndo: (until: number) => {
      if (state.undo?.until === until) set({ undo: null });
    },
    retry: async () => {
      sync();
      if (state.pending) await resolve(state.pending, true);
      else if (state.retry) await resolve(state.retry);
      else await load();
    },
  };
}
