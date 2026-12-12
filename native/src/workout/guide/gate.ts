/**
 * 첫 운동 가이드 — 앱 쪽 상태 · 자동 표시 관리(FIRST-EXERCISE-GUIDE r1). 순수 모듈: react-native · expo 를 부르지 않는다.
 * 시험: scripts/native-guide-gate-selftest.mts. 서버 동작은 app-guide.*(rpc 를 주입받는다 — native/src/lib/rpc.ts 를 직접 부르지 않는다).
 *
 * - prefetch: 같은 틱의 요청을 계정마다 한 번으로 모은다. 한 번에 GUIDE_CONTEXT_LIMIT 개까지만 묻고 넘는 열쇠는 묻지 않는다(모르는 채 —
 *   자동으로 띄우지 않는다). 목록 카드마다 묻지 않게 하는 상한이다. 가는 중인 열쇠 · 받아 둔 열쇠(staleMs 안)는 다시 묻지 않는다.
 * - requestAuto(r2): 받아 둔 상태로 띄우거나 거르지 않는다 — 상세를 열거나 실제로 시작하는 순간마다 지금 계정 상태를 서버에 묻는다(claim,
 *   timeoutMs 안). 다른 기기의 숨김 · 다시 표시가 곧바로 이긴다. 허락은 짧은 띄울 권리다 — 카드를 실제로 띄운 뒤 acknowledge(ack) 해야
 *   '본 상세' · '다시 표시 씀'이 적힌다. 띄우지 못하면 releaseClaim. ack 가 끝내 닿지 않으면 권리 시간이 지나 다음 요청이 다시 받는다.
 * - 화면(scope)마다 하나만. 새 요청이 옛 요청을 밀어낸다(옛 것은 'superseded'). 서버 claim 이 늦게 와서 그새 항목이 바뀌었거나
 *   운동을 시작했거나 계정이 바뀌었으면 그 claim 을 풀고(fire and forget) 띄우지 않는다. 응답이 없으면 timeoutMs 안에 'unknown' 으로 끝내
 *   운동 시작을 막지 않는다. 늦게 온 허락(grant)도 풀어 준다. 계정이 바뀐 뒤의 풀기는 서버가 계정을 확인해 무시한다(그 몫은 서버 임대 만료).
 * - 숨김 · 다시 자동 표시: 사용자 동작 하나에 requestId 하나 — 다시 시도는 결과에 실린 requestId 를 넘긴다. 실패를 저장됐다고 하지 않는다.
 * - reset: 계정이 바뀌거나 로그아웃 — 기다리던 것은 모두 곧바로 끝난다(아무것도 띄우지 않고 저장됐다고 하지 않는다).
 */
import { GUIDE_CONTEXT_LIMIT, guideKeyString, parseGuideKey, sameGuideKey } from '@/lib/workout/guide/contract';
import type {
  GuideDecisionReason,
  GuideHiddenItem,
  GuideIntensityContext,
  GuideItemInput,
  GuideItemKey,
  GuideItemState,
  GuideRoute,
  GuideStoreStatus,
} from '@/lib/workout/guide/contract';

export const GUIDE_ACTIONS = {
  context: 'app-guide.loadAppGuideContext',
  claim: 'app-guide.claimAppGuide',
  release: 'app-guide.releaseAppGuideClaim',
  ack: 'app-guide.ackAppGuide',
  hide: 'app-guide.hideAppGuide',
  rearm: 'app-guide.rearmAppGuide',
  hidden: 'app-guide.loadAppGuideHidden',
  item: 'app-guide.loadAppGuideItem',
} as const;

export type GuideRpc = (action: string, ...args: unknown[]) => Promise<unknown>;

export type GuideGateDeps = {
  rpc: GuideRpc;
  /** 기기의 계정별 자동 표시 선택. 수동 보기와 숨김 설정에는 쓰지 않는다. */
  autoDisplay?: { read: (account: string) => Promise<boolean | null>; current: (account: string) => boolean };
  /** 지금 로그인한 계정 — 없으면 null */
  account: () => string | null;
  /** claimId · requestId — 서버가 [A-Za-z0-9_-] 8~64자만 받는다(UUID 그대로 쓴다) */
  newId: () => string;
  now?: () => number;
  /** 상태 묻기 · 자동 표시(claim) · 띄운 확인(ack) 응답 한도(기본 2500ms) */
  timeoutMs?: number;
  /** 숨김 · 다시 표시 · 목록 · 항목 읽기 응답 한도(기본 10초) */
  actionTimeoutMs?: number;
  /** 받아 둔 상태를 다시 묻기까지(기본 5분) */
  staleMs?: number;
};

export type GuideAutoSkip =
  | Exclude<GuideDecisionReason, 'first' | 'rearm'>
  | 'disabled'
  | 'superseded'
  | 'stale'
  | 'shown'
  | 'unavailable'
  | 'invalid';

export type GuideAutoResult = { present: true; claimId: string; reason: 'first' | 'rearm' } | { present: false; reason: GuideAutoSkip };

export type GuideAutoRequest = { route: GuideRoute; key: GuideItemKey; scope: string; isStillValid: () => boolean };

export type GuideGateError = 'offline' | 'unavailable' | 'failed';

export type GuidePrefResult =
  | { ok: true; hidden: boolean; rearmPending: boolean; requestId: string }
  | { ok: false; error: GuideGateError; requestId: string };

export type GuideHiddenResult = { ok: true; items: GuideHiddenItem[] } | { ok: false; error: GuideGateError };

export type GuideItemResult = { ok: true; item: GuideItemInput; intensity: GuideIntensityContext } | { ok: false; error: GuideGateError };

type Entry = { state: GuideItemState; at: number; mut: number; prefSeq: number };
type AccountCache = {
  items: Map<string, Entry>;
  /** 서버가 답하지 않은 열쇠(권한 없음 · 없는 항목) — 곧바로 다시 묻지 않게 */
  missing: Map<string, number>;
  inflight: Map<string, Promise<void>>;
  store: GuideStoreStatus | null;
  intensity: GuideIntensityContext | null;
};
type Batch = { acc: string; gen: number; keys: Map<string, GuideItemKey>; done: Promise<void>; resolve: () => void };
type Outcome<T> = { kind: 'value'; value: T } | { kind: 'error'; error: unknown } | { kind: 'timeout' } | { kind: 'aborted' };
/** leased: 서버가 띄울 권리를 쥐어 준 claim(상세 · 다시 표시) — 띄운 뒤 ack 해야 기록된다. 처음 시작(start · first)은 권리가 없다 */
type Claim = { acc: string; key: GuideItemKey; scope: string; prev: Entry | null; mut: number; gen: number; leased: boolean };

const CLAIM_MEMORY = 50;
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
const bool = (v: unknown) => typeof v === 'boolean';
const blankState = (key: GuideItemKey): GuideItemState => ({ key, performed: null, hidden: false, detailSeen: false, rearmPending: false });

function parseState(raw: unknown): GuideItemState | null {
  const v = obj(raw);
  const key = v && parseGuideKey(v.key);
  if (!v || !key || !bool(v.hidden) || !bool(v.detailSeen) || !bool(v.rearmPending)) return null;
  const performed = bool(v.performed) ? (v.performed as boolean) : null;
  return { key, performed, hidden: v.hidden as boolean, detailSeen: v.detailSeen as boolean, rearmPending: v.rearmPending as boolean };
}

function parseIntensity(raw: unknown): GuideIntensityContext {
  const v = obj(raw);
  const refs: GuideIntensityContext['references'] = [];
  for (const r of Array.isArray(v?.references) ? v.references : []) {
    const x = obj(r);
    const key = x && parseGuideKey(x.key);
    if (!x || !key || typeof x.valueKg !== 'number' || !Number.isFinite(x.valueKg) || typeof x.reps !== 'number' || !Number.isFinite(x.reps) || typeof x.on !== 'string') continue;
    refs.push({ key, valueKg: x.valueKg, reps: x.reps, on: x.on });
  }
  return {
    youth: bool(v?.youth) ? (v!.youth as boolean) : null,
    painOrRehab: bool(v?.painOrRehab) ? (v!.painOrRehab as boolean) : null,
    references: refs,
  };
}

/** RpcError(code) · 시간 초과 → 화면이 쓰는 세 가지 */
function errorOf(e: unknown): GuideGateError {
  const code = obj(e)?.code;
  return code === 'offline' || code === 'timeout' ? 'offline' : 'failed';
}

export function createGuideGate(deps: GuideGateDeps) {
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? 2500;
  const actionTimeoutMs = deps.actionTimeoutMs ?? 10_000;
  const staleMs = deps.staleMs ?? 5 * 60_000;

  let gen = 0;
  let mutSeq = 0;
  let prefSeq = 0;
  const accounts = new Map<string, AccountCache>();
  const batches = new Map<string, Batch>();
  const autos = new Map<string, { cancel: (why: GuideAutoSkip) => void }>();
  const prefs = new Map<string, Promise<GuidePrefResult>>();
  const claims = new Map<string, Claim>();
  /** 화면 방문마다: scope → `${계정}\0${열쇠}` */
  const shown = new Map<string, Set<string>>();
  const aborts = new Set<() => void>();
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch {
        /* 듣는 쪽 오류는 관리에 번지지 않는다 */
      }
    }
  };
  const call = (action: string, ...args: unknown[]): Promise<unknown> => {
    try {
      return Promise.resolve(deps.rpc(action, ...args));
    } catch (e) {
      return Promise.reject(e);
    }
  };
  const cacheOf = (acc: string) => {
    let a = accounts.get(acc);
    if (!a) accounts.set(acc, (a = { items: new Map(), missing: new Map(), inflight: new Map(), store: null, intensity: null }));
    return a;
  };
  const current = () => {
    const acc = deps.account();
    return acc ? accounts.get(acc) ?? null : null;
  };

  /** 응답 한도 · reset 을 함께 기다린다. 이미 끝난 뒤 온 값은 onLate 로(늦은 허락을 풀 때) */
  function within<T>(p: Promise<T>, ms: number, onLate?: (value: T) => void): { outcome: Promise<Outcome<T>>; cancel: () => void } {
    let finish!: (o: Outcome<T>) => void;
    const outcome = new Promise<Outcome<T>>((resolve) => {
      let done = false;
      const abort = () => finish({ kind: 'aborted' });
      const timer = setTimeout(() => finish({ kind: 'timeout' }), ms);
      finish = (o) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        aborts.delete(abort);
        resolve(o);
      };
      aborts.add(abort);
      p.then(
        (value) => (done ? onLate?.(value) : finish({ kind: 'value', value })),
        (error) => finish({ kind: 'error', error })
      );
    });
    return { outcome, cancel: () => finish({ kind: 'aborted' }) };
  }

  /* ------------------------------------ 상태 묻기 ------------------------------------ */

  function fresh(a: AccountCache, s: string, t: number) {
    const e = a.items.get(s);
    if (e && t - e.at < staleMs) return true;
    const m = a.missing.get(s);
    return m != null && t - m < staleMs;
  }

  function prefetch(keys: GuideItemKey[]): Promise<void> {
    const acc = deps.account();
    if (!acc) return Promise.resolve();
    const a = cacheOf(acc);
    const t = now();
    const waits = new Set<Promise<void>>();
    for (const raw of keys) {
      const k = parseGuideKey(raw);
      if (!k) continue;
      const s = guideKeyString(k);
      const going = a.inflight.get(s);
      if (going) {
        waits.add(going);
        continue;
      }
      if (fresh(a, s, t)) continue;
      let b = batches.get(acc);
      if (!b) b = openBatch(acc);
      if (b.keys.size >= GUIDE_CONTEXT_LIMIT) continue;
      b.keys.set(s, k);
      a.inflight.set(s, b.done);
      waits.add(b.done);
    }
    return Promise.all(waits).then(() => undefined);
  }

  function openBatch(acc: string): Batch {
    let resolve!: () => void;
    const done = new Promise<void>((r) => (resolve = r));
    const b: Batch = { acc, gen, keys: new Map(), done, resolve };
    batches.set(acc, b);
    const abort = () => b.resolve();
    aborts.add(abort);
    void Promise.resolve().then(() => {
      aborts.delete(abort);
      return flush(b);
    });
    return b;
  }

  async function flush(b: Batch) {
    if (batches.get(b.acc) === b) batches.delete(b.acc);
    const g = b.gen;
    const a = accounts.get(b.acc);
    const finish = () => {
      if (a) for (const s of b.keys.keys()) if (a.inflight.get(s) === b.done) a.inflight.delete(s);
      b.resolve();
    };
    const keys = [...b.keys.values()];
    if (!a || g !== gen || deps.account() !== b.acc || !keys.length) return finish();
    const startMut = mutSeq;
    const o = await within(call(GUIDE_ACTIONS.context, keys), timeoutMs).outcome;
    if (o.kind === 'value' && g === gen && deps.account() === b.acc) applyContext(a, b.keys, o.value, startMut);
    finish();
  }

  function applyContext(a: AccountCache, asked: Map<string, GuideItemKey>, resp: unknown, startMut: number) {
    const r = obj(resp);
    if (!r || r.ok !== true) return;
    const t = now();
    if (r.store === 'ok' || r.store === 'unavailable') a.store = r.store;
    const got = new Set<string>();
    for (const raw of Array.isArray(r.items) ? r.items : []) {
      const st = parseState(raw);
      const s = st && guideKeyString(st.key);
      if (!st || !s || !asked.has(s) || got.has(s)) continue;
      got.add(s);
      a.missing.delete(s);
      const cur = a.items.get(s);
      /* 묻는 사이 이 기기에서 바꾼 것(claim · 숨김)은 옛 응답으로 덮지 않는다 */
      if (cur && cur.mut > startMut) continue;
      a.items.set(s, { state: st, at: t, mut: cur?.mut ?? 0, prefSeq: cur?.prefSeq ?? 0 });
    }
    for (const s of asked.keys()) if (!got.has(s)) a.missing.set(s, t);
    if ('intensity' in r) {
      const next = parseIntensity(r.intensity);
      const kept = (a.intensity?.references ?? []).filter((x) => !asked.has(guideKeyString(x.key)));
      a.intensity = { youth: next.youth, painOrRehab: next.painOrRehab, references: [...kept, ...next.references.filter((x) => asked.has(guideKeyString(x.key)))] };
    }
    emit();
  }

  /** 이 기기에서 알게 된 것을 받아 둔 상태에 — 앞 상태를 돌려준다(claim 을 풀 때 되돌리기) */
  function writeState(acc: string, key: GuideItemKey, next: (s: GuideItemState) => GuideItemState, pref?: number): Entry | null {
    const a = cacheOf(acc);
    const s = guideKeyString(key);
    const cur = a.items.get(s) ?? null;
    if (pref != null && cur && cur.prefSeq > pref) return cur;
    a.items.set(s, { state: next(cur?.state ?? blankState(key)), at: cur?.at ?? now(), mut: ++mutSeq, prefSeq: pref ?? cur?.prefSeq ?? 0 });
    a.missing.delete(s);
    emit();
    return cur;
  }

  /* ------------------------------------ 자동 표시 ------------------------------------ */

  const visitId = (acc: string, key: GuideItemKey) => `${acc}\u0000${guideKeyString(key)}`;
  const inVisit = (m: Map<string, Set<string>>, scope: string, acc: string, key: GuideItemKey) => !!m.get(scope)?.has(visitId(acc, key));
  const addVisit = (m: Map<string, Set<string>>, scope: string, acc: string, key: GuideItemKey) => {
    let s = m.get(scope);
    if (!s) m.set(scope, (s = new Set()));
    s.add(visitId(acc, key));
  };
  const visitArgs = (scope: string, key: GuideItemKey) => {
    const acc = deps.account();
    const k = parseGuideKey(key);
    return acc && k && typeof scope === 'string' ? { acc, k } : null;
  };

  const skip = (reason: GuideAutoSkip): GuideAutoResult => ({ present: false, reason });
  const still = (req: GuideAutoRequest) => {
    try {
      return req.isStillValid() === true;
    } catch {
      return false;
    }
  };
  const release = (key: GuideItemKey, claimId: string) => {
    call(GUIDE_ACTIONS.release, { key, claimId }).catch(() => undefined);
  };
  /** 늦게 · 띄우지 않고 푸는 claim — 그 열쇠의 받아 둔 판정이 그 claim 때문에 틀렸을 수 있어 버린다(다음 요청은 서버에 묻는다) */
  const releaseLate = (acc: string, key: GuideItemKey, claimId: string) => {
    release(key, claimId);
    const a = accounts.get(acc);
    if (a?.items.delete(guideKeyString(key))) emit();
  };

  /** claim 결과로 받아 둔 상태를 고친다 — 띄우지 못한 이유도 서버 판정이라 담아 둔다 */
  function learn(acc: string, key: GuideItemKey, route: GuideRoute, granted: boolean, reason: GuideDecisionReason) {
    if (granted)
      return writeState(acc, key, (s) => ({
        ...s,
        hidden: false,
        performed: reason === 'first' ? false : s.performed,
        detailSeen: route === 'detail' ? true : s.detailSeen,
        rearmPending: reason === 'rearm' ? false : s.rearmPending,
      }));
    if (reason === 'hidden') writeState(acc, key, (s) => ({ ...s, hidden: true }));
    else if (reason === 'performed') writeState(acc, key, (s) => ({ ...s, hidden: false, performed: true, rearmPending: false }));
    else if (reason === 'seen') writeState(acc, key, (s) => ({ ...s, hidden: false, performed: false, detailSeen: true, rearmPending: false }));
    return null;
  }

  async function requestAuto(req: GuideAutoRequest): Promise<GuideAutoResult> {
    const scope = req.scope;
    autos.get(scope)?.cancel('superseded');
    const k = parseGuideKey(req.key);
    const acc = deps.account();
    if (!k || (req.route !== 'detail' && req.route !== 'start')) return Promise.resolve(skip('invalid'));
    if (!acc) return Promise.resolve(skip('unknown'));
    /* 같은 방문에서 이미 띄운 상세는 다시 묻지 않는다. 시작은 늘 묻는다 — 닫은 가이드도 다음 실제 시작에서 서버가 다시 판정한다 */
    if (req.route === 'detail' && inVisit(shown, scope, acc, k)) return Promise.resolve(skip('shown'));
    /*
     * 받아 둔 상태로 거르지 않는다(r2) — 그 사이 다른 기기가 숨겼거나 다시 표시했을 수 있고, 가이드 표가 다시 쓸 수 있게 됐을 수도 있다.
     * 서버가 지금 상태로 판정한다(timeoutMs 안 — 답이 없으면 'unknown' 으로 시작을 막지 않는다).
     */
    if (!still(req)) return Promise.resolve(skip('stale'));

    const g = gen;
    /* 설정 읽기도 같은 방문 · 취소 규칙을 따른다. 꺼 둔 동안에는 서버 허락을 요청하지 않는다. */
    if (deps.autoDisplay) {
      const pref = within(deps.autoDisplay.read(acc), Math.min(timeoutMs, 500));
      let reason: GuideAutoSkip = 'stale';
      const check = { cancel: (why: GuideAutoSkip) => { reason = why; pref.cancel(); } };
      autos.set(scope, check);
      const state = await pref.outcome;
      if (autos.get(scope) !== check || state.kind === 'aborted') return skip(reason);
      autos.delete(scope);
      if (g !== gen || deps.account() !== acc || !still(req)) return skip('stale');
      if (state.kind !== 'value' || state.value == null) return skip('unknown');
      if (!state.value || !deps.autoDisplay.current(acc)) return skip('disabled');
    }
    const sent = deps.newId();
    const grantOf = (resp: unknown) => {
      const r = obj(resp);
      if (!r || r.ok !== true || r.granted !== true) return null;
      return typeof r.claimId === 'string' && r.claimId ? r.claimId : sent;
    };
    const claim = call(GUIDE_ACTIONS.claim, { key: k, route: req.route, claimId: sent });
    /*
     * 띄우지 못한 claim 은 풀어 준다 — 한도를 넘겨 · 밀려나 · reset 된 뒤 온 허락, 그리고 실패(던짐)로 끝난 요청(서버에는 이미 써졌을 수 있다).
     * 서버는 같은 claimId 줄만 되돌리므로 써지지 않은 claim 을 풀어도 아무 일 없다. 늦게 푼 열쇠의 받아 둔 판정은 버린다(다음에 서버에 묻게).
     */
    claim.catch(() => releaseLate(acc, k, sent));
    const w = within(claim, timeoutMs, (late) => {
      const id = grantOf(late);
      if (id) releaseLate(acc, k, id);
    });
    let cancelled: GuideAutoSkip = 'stale';
    const ticket = {
      cancel: (why: GuideAutoSkip) => {
        cancelled = why;
        w.cancel();
      },
    };
    autos.set(scope, ticket);

    return w.outcome.then((o): GuideAutoResult => {
      if (autos.get(scope) === ticket) autos.delete(scope);
      if (o.kind === 'aborted') return skip(cancelled);
      if (o.kind !== 'value') return skip('unknown');
      const r = obj(o.value);
      const id = grantOf(o.value);
      if (g !== gen || deps.account() !== acc || !still(req)) {
        if (id) releaseLate(acc, k, id);
        return skip('stale');
      }
      if (deps.autoDisplay && !deps.autoDisplay.current(acc)) {
        if (id) releaseLate(acc, k, id);
        return skip('disabled');
      }
      if (!r || r.ok !== true) return skip(r?.error === 'unavailable' ? 'unavailable' : r?.error === 'forbidden' || r?.error === 'invalid' ? 'invalid' : 'unknown');
      const reason = typeof r.reason === 'string' ? (r.reason as GuideDecisionReason) : 'unknown';
      if (!id) {
        learn(acc, k, req.route, false, reason);
        return skip(reason === 'hidden' || reason === 'performed' || reason === 'seen' || reason === 'busy' ? reason : 'unknown');
      }
      const prev = learn(acc, k, req.route, true, reason);
      const entry = accounts.get(acc)?.items.get(guideKeyString(k));
      claims.set(id, { acc, key: k, scope, prev, mut: entry?.mut ?? 0, gen, leased: req.route === 'detail' || reason === 'rearm' });
      if (claims.size > CLAIM_MEMORY) claims.delete(claims.keys().next().value as string);
      if (req.route === 'detail') addVisit(shown, scope, acc, k);
      return { present: true, claimId: id, reason: reason === 'rearm' ? 'rearm' : 'first' };
    });
  }

  /**
   * 카드를 실제로 띄웠다 — 권리를 쥔 claim 이면 서버에 확인(ack)한다(한 번 다시 시도). 닿지 않으면 권리 시간이 지나 다음에 다시 띄울 수 있다
   * (한 번뿐인 기회를 잃는 것보다 한 번 더 보이는 쪽을 고른다). 계정이 바뀌었으면 보내지 않는다.
   */
  function acknowledge(claimId: string): Promise<boolean> {
    const c = claims.get(claimId);
    if (!c) return Promise.resolve(false);
    claims.delete(claimId);
    if (!c.leased) return Promise.resolve(true);
    const attempt = async (left: number): Promise<boolean> => {
      if (c.gen !== gen || deps.account() !== c.acc) return false;
      const o = await within(call(GUIDE_ACTIONS.ack, { key: c.key, claimId }), timeoutMs).outcome;
      if (o.kind === 'value') {
        const r = obj(o.value);
        return r?.ok === true && r.acked === true;
      }
      if (o.kind === 'aborted' || left <= 0) return false;
      await new Promise((r) => setTimeout(r, 1000));
      return attempt(left - 1);
    };
    return attempt(1);
  }

  /** 허락을 받았지만 끝내 띄우지 못했을 때 — 서버 claim 을 풀고 이 기기의 상태 · 방문 표시도 되돌린다 */
  function releaseClaim(claimId: string) {
    const c = claims.get(claimId);
    if (!c) return;
    claims.delete(claimId);
    release(c.key, claimId);
    if (c.gen !== gen) return;
    const a = accounts.get(c.acc);
    const s = guideKeyString(c.key);
    const cur = a?.items.get(s);
    if (a && cur && cur.mut === c.mut) {
      if (c.prev) a.items.set(s, { ...c.prev, mut: ++mutSeq });
      else a.items.delete(s);
    }
    shown.get(c.scope)?.delete(visitId(c.acc, c.key));
    emit();
  }

  function cancelAuto(scope: string) {
    autos.get(scope)?.cancel('stale');
  }

  /* ---------------------------------- 숨김 · 다시 표시 ---------------------------------- */

  function pref(kind: 'hide' | 'rearm', rawKey: GuideItemKey, opts?: { requestId?: string }): Promise<GuidePrefResult> {
    const requestId = typeof opts?.requestId === 'string' && opts.requestId ? opts.requestId : deps.newId();
    const k = parseGuideKey(rawKey);
    const acc = deps.account();
    if (!k || !acc) return Promise.resolve({ ok: false, error: 'failed', requestId });
    const flight = `${kind}\u0000${acc}\u0000${requestId}`;
    const going = prefs.get(flight);
    if (going) return going;
    const g = gen;
    const seq = ++prefSeq;
    const fail = (error: GuideGateError): GuidePrefResult => ({ ok: false, error, requestId });
    /* 저장된 상태(서버가 낸 그대로)를 받아 둔 상태에 — 한도를 넘겨 늦게 온 것도(화면에는 이미 실패라고 했다) */
    const commit = (value: unknown) => {
      const r = obj(value);
      if (!r || r.ok !== true || !bool(r.hidden) || !bool(r.rearmPending) || g !== gen || deps.account() !== acc) return null;
      const state = { hidden: r.hidden as boolean, rearmPending: r.rearmPending as boolean };
      writeState(acc, k, (s) => ({ ...s, ...state }), seq);
      return state;
    };
    const action = kind === 'hide' ? GUIDE_ACTIONS.hide : GUIDE_ACTIONS.rearm;
    const p = within(call(action, { key: k, requestId }), actionTimeoutMs, commit).outcome.then((o): GuidePrefResult => {
      if (prefs.get(flight) === p) prefs.delete(flight);
      if (o.kind === 'aborted' || g !== gen || deps.account() !== acc) return fail('failed');
      if (o.kind === 'timeout') return fail('offline');
      if (o.kind === 'error') return fail(errorOf(o.error));
      const r = obj(o.value);
      if (!r || r.ok !== true) return fail(r?.error === 'unavailable' ? 'unavailable' : 'failed');
      const state = commit(o.value);
      return state ? { ok: true, ...state, requestId } : fail('failed');
    });
    prefs.set(flight, p);
    return p;
  }

  /* --------------------------------------- 읽기 --------------------------------------- */

  async function loadHidden(): Promise<GuideHiddenResult> {
    const acc = deps.account();
    if (!acc) return { ok: false, error: 'failed' };
    const g = gen;
    const startMut = mutSeq;
    const o = await within(call(GUIDE_ACTIONS.hidden), actionTimeoutMs).outcome;
    if (o.kind === 'aborted' || g !== gen || deps.account() !== acc) return { ok: false, error: 'failed' };
    if (o.kind === 'timeout') return { ok: false, error: 'offline' };
    if (o.kind === 'error') return { ok: false, error: errorOf(o.error) };
    const r = obj(o.value);
    if (!r || r.ok !== true || !Array.isArray(r.items)) return { ok: false, error: r?.error === 'unavailable' ? 'unavailable' : 'failed' };
    const items: GuideHiddenItem[] = [];
    const listed = new Set<string>();
    for (const raw of r.items) {
      const x = obj(raw);
      const key = x && parseGuideKey(x.key);
      if (!x || !key || !obj(x.item) || typeof x.hiddenAt !== 'string' || listed.has(guideKeyString(key))) continue;
      listed.add(guideKeyString(key));
      items.push({ key, item: x.item as GuideItemInput, hiddenAt: x.hiddenAt });
    }
    /* 목록은 그 계정의 숨김 전부 — 받아 둔 상태를 맞추되 그새 이 기기에서 바꾼 것은 두고 */
    const a = accounts.get(acc);
    if (a) {
      let changed = false;
      for (const [s, e] of a.items) {
        const hidden = listed.has(s);
        if (e.mut > startMut || e.state.hidden === hidden) continue;
        a.items.set(s, { ...e, state: { ...e.state, hidden, rearmPending: hidden ? false : e.state.rearmPending } });
        changed = true;
      }
      if (changed) emit();
    }
    return { ok: true, items };
  }

  async function loadItem(rawKey: GuideItemKey): Promise<GuideItemResult> {
    const k = parseGuideKey(rawKey);
    const acc = deps.account();
    if (!k || !acc) return { ok: false, error: 'failed' };
    const g = gen;
    const o = await within(call(GUIDE_ACTIONS.item, k), actionTimeoutMs).outcome;
    if (o.kind === 'aborted' || g !== gen || deps.account() !== acc) return { ok: false, error: 'failed' };
    if (o.kind === 'timeout') return { ok: false, error: 'offline' };
    if (o.kind === 'error') return { ok: false, error: errorOf(o.error) };
    const r = obj(o.value);
    if (!r || r.ok !== true) return { ok: false, error: r?.error === 'unavailable' ? 'unavailable' : 'failed' };
    const item = obj(r.item);
    /* 다른 항목의 응답을 이 항목으로 쓰지 않는다 */
    if (!item || !sameGuideKey(parseGuideKey(item.key), k) || typeof item.title !== 'string') return { ok: false, error: 'failed' };
    return { ok: true, item: item as GuideItemInput, intensity: parseIntensity(r.intensity) };
  }

  /* --------------------------------------- 공개 --------------------------------------- */

  return {
    prefetch,
    stateOf(key: GuideItemKey): GuideItemState | null {
      const k = parseGuideKey(key);
      return (k && current()?.items.get(guideKeyString(k))?.state) ?? null;
    },
    storeOf(): GuideStoreStatus | null {
      return current()?.store ?? null;
    },
    /** 계정의 강도 정보(받아 둔 열쇠의 기록 기준값 포함) — 모르면 null */
    intensity(): GuideIntensityContext | null {
      return current()?.intensity ?? null;
    },
    requestAuto,
    cancelAuto,
    acknowledge,
    releaseClaim,
    /** 이 기기에서 실제로 수행을 남겼다(세트 저장 · 드릴 기록) — 받아 둔 상태를 '수행함'으로(다시 처음 가이드를 띄우지 않게) */
    notePerformed(key: GuideItemKey) {
      const acc = deps.account();
      const k = parseGuideKey(key);
      if (!acc || !k) return;
      writeState(acc, k, (st) => ({ ...st, performed: true }));
    },
    shownInVisit(scope: string, key: GuideItemKey): boolean {
      const v = visitArgs(scope, key);
      return !!v && inVisit(shown, scope, v.acc, v.k);
    },
    /** 직접 연 가이드(가이드 보기)도 이 방문에서 본 것으로 — 같은 방문에서 다시 자동으로 띄우지 않는다 */
    markShown(scope: string, key: GuideItemKey) {
      const v = visitArgs(scope, key);
      if (v) addVisit(shown, scope, v.acc, v.k);
    },
    /** 화면을 떠날 때 — 방문 표시 · 통과권을 지우고 기다리던 자동 표시를 끝낸다('stale') */
    clearScope(scope: string) {
      cancelAuto(scope);
      shown.delete(scope);
    },
    hide: (key: GuideItemKey, opts?: { requestId?: string }) => pref('hide', key, opts),
    rearm: (key: GuideItemKey, opts?: { requestId?: string }) => pref('rearm', key, opts),
    loadHidden,
    loadItem,
    /** 계정이 바뀌거나 로그아웃 — 받아 둔 것 · 방문 표시를 모두 지우고 기다리던 것을 끝낸다 */
    reset() {
      gen++;
      for (const abort of [...aborts]) abort();
      aborts.clear();
      for (const b of batches.values()) b.resolve();
      batches.clear();
      autos.clear();
      accounts.clear();
      prefs.clear();
      claims.clear();
      shown.clear();
      emit();
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

export type GuideGate = ReturnType<typeof createGuideGate>;
