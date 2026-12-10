import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { AccessibilityInfo, type View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { buildGuidePlan } from '@/lib/workout/guide/plan';
import { numericInputFor } from '@/lib/workout/guide/intensity';
import { GUIDE_MESSAGES } from '@/lib/workout/guide/copy';
import { guideKeyString, type GuideIntensityContext, type GuideItemInput, type GuideItemKey, type GuideMode } from '@/lib/workout/guide/contract';
import { rpc } from '~/lib/rpc';
import { useWeightUnit } from '~/lib/weight-unit';
import { toast } from '~/shell/toast';
import { outboxOwner, subscribeOutboxOwner } from '~/workout/outbox';
import { createGuideGate, type GuideGate } from './gate';
import { createStartGuard, type AdvanceOptions, type ArriveOptions, type StartGuard } from './start-guard';
import { GuideCard } from './guide-card';
import { mergeGuideItem } from './items';

/** 가이드를 연 단추 — 닫은 뒤 화면 읽기 초점을 돌려준다 */
export type GuideOpener = RefObject<ComponentRef<typeof View> | null>;

/**
 * 첫 운동 가이드를 화면에 잇는 곳(FIRST-EXERCISE-GUIDE r1).
 *  - guideGate(): 앱 하나에 하나 — 계정마다 상태를 따로 쥐고, 계정이 바뀌면 비운다.
 *  - useGuideHost(): 화면 하나의 가이드 카드(한 번에 하나). open · element.
 *  - useDetailGuide(): 상세를 연 때 한 번 자동으로(처음 연 상세 · 수행 기록 없음 · 숨기지 않음), '가이드 보기'로 직접.
 *  - useStartGuide(): 운동 · 드릴을 실제로 시작하는 순간을 막고 가이드를 띄운다. '운동 시작'을 누르면 그 시작을 한 번만 그대로 한다.
 * 기록을 모르거나(연결 없음) 저장소를 못 쓰면 자동으로 띄우지 않는다 — 운동은 늘 제때 시작한다.
 */

const randomId = () => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 24 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
};

let shared: GuideGate | null = null;
let sharedOwner: string | null = null;

/*
 * 상세 가이드에서 바로 이어 하기(r2) — 상세 가이드의 '운동 시작'으로 운동 · 드릴 화면에 돌아간 항목은, 그 실제 시작에서 같은 가이드를 한 번 더
 * 띄우지 않는다(계정 · 항목마다 한 번). 그 흐름 안에서만 — 짧게만 살고, 그 사이 떠 있던 운동 · 드릴 화면이 닫히면 함께 지운다(다음 방문의
 * 처음 가이드를 가리지 않게). 계정이 바뀌면 지운다.
 */
const CONTINUATION_MS = 2 * 60_000;
const continuations = new Map<string, { until: number; at: number }>();
const continuationKey = (key: GuideItemKey) => `${outboxOwner() ?? ''}\u0000${guideKeyString(key)}`;
let continuationSeq = 0;
export function grantContinuation(key: GuideItemKey) {
  if (!outboxOwner()) return;
  continuations.set(continuationKey(key), { until: Date.now() + CONTINUATION_MS, at: ++continuationSeq });
}
export function consumeContinuation(key: GuideItemKey): boolean {
  const k = continuationKey(key);
  const c = continuations.get(k);
  continuations.delete(k);
  return c != null && c.until > Date.now() && !!outboxOwner();
}
/** 운동 · 드릴 화면이 닫힐 때 — 그 화면이 떠 있는 동안 생긴 이어 하기를 지운다 */
function dropContinuationsSince(seq: number) {
  for (const [k, c] of continuations) if (c.at > seq) continuations.delete(k);
}
export function guideGate(): GuideGate {
  if (!shared) {
    shared = createGuideGate({ rpc: (action, ...args) => rpc(action, ...args), account: outboxOwner, newId: randomId });
    sharedOwner = outboxOwner();
    /* 계정이 바뀌면(로그아웃 → 다른 계정) 받아 둔 상태 · 진행 중인 요청을 모두 버린다 */
    subscribeOutboxOwner(() => {
      if (outboxOwner() === sharedOwner) return;
      sharedOwner = outboxOwner();
      continuations.clear();
      shared?.reset();
    });
  }
  return shared;
}

let visitSeq = 0;
/** 화면 방문 하나의 이름 — 같은 방문 안에서만 '이미 보여 줌' · '시작 한 번 통과'를 기억한다 */
export function useVisitScope(prefix: string): string {
  const [scope] = useState(() => `${prefix}:${++visitSeq}`);
  useEffect(() => () => guideGate().clearScope(scope), [scope]);
  return scope;
}

/* ------------------------------------------ 카드 하나 ------------------------------------------ */

export type GuideOpen = {
  item: GuideItemInput;
  mode: GuideMode;
  /** 마지막 단계에 '운동 시작'을 보이나 */
  canStart: boolean;
  intensity?: GuideIntensityContext | null;
  onStart?: () => void;
  /** 그냥 닫았을 때(시작은 하지 않는다) */
  onClose?: () => void;
  /** 닫은 뒤 화면 읽기 포커스를 돌려줄 단추 */
  opener?: GuideOpener | null;
  /** 자동 표시의 서버 허락 번호 — 카드가 실제로 뜨면 확인(ack), 뜨기 전에 닫히거나 바뀌면 내려놓는다(release) */
  claimId?: string | null;
  /** 카드가 실제로 떴다(자동 표시 확인 뒤) */
  onShown?: () => void;
};

export function useGuideHost() {
  const unit = useWeightUnit();
  const [open, setOpen] = useState<GuideOpen | null>(null);
  const [manualKg, setManualKg] = useState<number | null>(null);
  const [hideBusy, setHideBusy] = useState(false);
  const [hideError, setHideError] = useState<string | null>(null);
  const hideRequest = useRef<string | null>(null);
  const returnFocus = useRef<GuideOpener | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const openSeq = useRef(0);
  /* 지금 카드의 서버 허락 — 뜨면 ack, 뜨기 전에 닫히면 release(한 번만) */
  const claim = useRef<{ id: string; shown: boolean } | null>(null);
  const dropClaim = useCallback(() => {
    const c = claim.current;
    claim.current = null;
    if (c && !c.shown) guideGate().releaseClaim(c.id);
  }, []);
  const show = useCallback((o: GuideOpen) => {
    dropClaim();
    claim.current = o.claimId ? { id: o.claimId, shown: false } : null;
    setManualKg(null);
    setHideBusy(false);
    setHideError(null);
    hideRequest.current = null;
    returnFocus.current = o.opener ?? null;
    setOpen(o);
    /*
     * 서버가 같은 열쇠의 항목(동작 유형 · 영상)과 강도 정보를 채워 주면 바꿔 쓴다 — 못 받으면 화면 값 그대로. 그새 다른 가이드를 열었거나
     * 닫았거나 계정이 바뀌었으면 버린다.
     */
    const seq = ++openSeq.current;
    const account = outboxOwner();
    void guideGate()
      .loadItem(o.item.key)
      .then((r) => {
        if (!r.ok || !alive.current || openSeq.current !== seq || outboxOwner() !== account) return;
        setOpen((cur) => (cur && cur.item.key.id === o.item.key.id && cur.item.key.kind === o.item.key.kind ? { ...cur, item: mergeGuideItem(cur.item, r.item), intensity: cur.intensity ?? r.intensity } : cur));
      });
  }, [dropClaim]);

  /*
   * 닫는다 — 그다음 할 일(시작 · 취소)이 있으면 한 번. 화면 읽기 초점은 연 단추로 돌려준다(iOS Modal 도 닫힐 때 앞 초점을 되살리지만,
   * 화면 · 상태가 바뀌어 그 요소가 없어졌을 때를 위해 연 단추를 한 번 더 짚는다).
   */
  const finish = useCallback((then?: () => void) => {
    openSeq.current++;
    dropClaim();
    setOpen(null);
    const el = returnFocus.current?.current;
    returnFocus.current = null;
    if (el) setTimeout(() => AccessibilityInfo.sendAccessibilityEvent(el, 'focus'), 450);
    then?.();
  }, [dropClaim]);

  /* 계정이 바뀌면 열린 카드를 닫는다(다른 계정의 가이드가 남지 않게 — 그 허락은 서버 권리 시간이 지나면 풀린다) */
  useEffect(
    () =>
      subscribeOutboxOwner(() => {
        claim.current = null;
        setOpen(null);
      }),
    []
  );
  /* 화면이 떠나면 뜨지 못한 허락을 내려놓는다 */
  useEffect(() => () => dropClaim(), [dropClaim]);

  /* 카드가 실제로 떴다 — 자동 표시면 서버에 확인 */
  const onShown = useCallback(() => {
    const c = claim.current;
    if (c && !c.shown) {
      c.shown = true;
      void guideGate().acknowledge(c.id);
    }
    open?.onShown?.();
  }, [open]);

  const ctx = open ? (open.intensity ?? guideGate().intensity()) : null;
  const plan = useMemo(() => (open ? buildGuidePlan(open.item, ctx, { manualReferenceKg: manualKg, unit }) : null), [open, ctx, manualKg, unit]);
  /* 숫자 강도의 기준값 칸 — 승인된 정책이 있고 기준값이 필요하거나(없음 · 오래됨 · 잘못 넣음) 준비됐을 때만 연다 */
  const referenceInput = useMemo(() => (open ? numericInputFor(open.item, ctx, { manualReferenceKg: manualKg, unit }) : null), [open, ctx, manualKg, unit]);
  const state = open ? guideGate().stateOf(open.item.key) : null;
  const canHide = !!open && open.mode !== 'preview' && guideGate().storeOf() !== 'unavailable' && !state?.hidden;

  const onHide = useCallback(async () => {
    if (!open) return;
    const key = open.item.key;
    /* 저장을 기다리는 사이 이 카드를 닫거나 다른 가이드를 열었으면 그 결과를 새 카드에 쓰지 않는다 */
    const seq = openSeq.current;
    setHideBusy(true);
    setHideError(null);
    const res = await guideGate().hide(key, hideRequest.current ? { requestId: hideRequest.current } : undefined);
    if (!alive.current || openSeq.current !== seq) return;
    hideRequest.current = res.requestId;
    setHideBusy(false);
    if (res.ok && !res.hidden) {
      /* 재전송한 숨김이 그 사이 다른 기기의 다시 표시에 졌다 — 숨겼다고 하지 않는다 */
      toast(GUIDE_MESSAGES.rearmedElsewhere);
      finish();
      return;
    }
    if (res.ok) {
      toast(GUIDE_MESSAGES.hideSaved);
      /*
       * 숨긴 뒤 카드만 닫는다 — 시작도 취소도 하지 않는다(시작 경로의 '닫기'는 들어온 화면으로 돌아가는 것이라 여기서 부르지 않는다).
       * 화면의 시작 단추는 그대로 쓸 수 있고, 이제 가이드가 끼지 않는다.
       */
      finish();
      return;
    }
    /* 저장되지 않았으면 저장됐다고 하지 않는다 — 다시 시도하거나 그대로 계속한다 */
    setHideError(res.error === 'offline' ? GUIDE_MESSAGES.saveOffline : res.error === 'unavailable' ? GUIDE_MESSAGES.storeUnavailable : GUIDE_MESSAGES.saveFailed);
  }, [open, finish]);

  const element = plan && open ? (
    <GuideCard
      visible
      plan={plan}
      mode={open.mode}
      canStart={open.canStart}
      canHide={canHide}
      hideBusy={hideBusy}
      hideError={hideError}
      onClose={() => finish(open.onClose)}
      onStart={() => finish(open.onStart)}
      onHide={() => void onHide()}
      referenceInput={referenceInput}
      unit={unit}
      onManualReference={setManualKg}
      onShown={onShown}
    />
  ) : null;

  return { open: show, close: () => setOpen(null), isOpen: open != null, openKey: open ? guideKeyString(open.item.key) : null, element };
}

/* ------------------------------------------ 상세 ------------------------------------------ */

/**
 * 상세를 처음 열 때 한 번 — 둘러보기 · 검색만으로는 띄우지 않는다(이 훅은 상세 화면에서만 쓴다). 서버가 판정하고 실제로 띄울 때만
 * '본 상세'를 남긴다(claim). 늦게 온 허락(다른 항목 · 화면을 떠남 · 다른 계정)은 띄우지 않고 되돌린다.
 */
export function useDetailGuide(item: GuideItemInput | null, opts: { enabled?: boolean; start?: (() => void) | null } = {}) {
  const host = useGuideHost();
  const scope = useVisitScope('detail');
  const key = item?.key ?? null;
  const keyStr = key ? guideKeyString(key) : null;
  const enabled = opts.enabled ?? true;
  const itemRef = useRef(item);
  const hostRef = useRef(host);
  /* 이 상세에서 실제로 시작하는 길(운동 중에 연 상세 → 그 운동으로, 메커니즘에서 연 드릴 → 그 실행으로). 없으면 '확인'만 */
  const startRef = useRef(opts.start ?? null);
  useEffect(() => {
    itemRef.current = item;
    hostRef.current = host;
    startRef.current = opts.start ?? null;
  });
  const startOf = (it: GuideItemInput) => {
    const go = startRef.current;
    return go
      ? () => {
          grantContinuation(it.key);
          go();
        }
      : undefined;
  };

  useEffect(() => {
    if (!key || !enabled) return;
    let live = true;
    const account = outboxOwner();
    void guideGate()
      .requestAuto({
        route: 'detail',
        key,
        scope,
        /* 기다리는 사이 [가이드 보기]로 이미 봤으면(같은 방문) 자동으로 다시 띄우지 않는다 */
        isStillValid: () => live && outboxOwner() === account && !hostRef.current.isOpen && !guideGate().shownInVisit(scope, key),
      })
      .then((r) => {
        const it = itemRef.current;
        if (!r.present) return;
        if (!live || !it || guideKeyString(it.key) !== keyStr || outboxOwner() !== account) {
          guideGate().releaseClaim(r.claimId);
          return;
        }
        const start = startOf(it);
        hostRef.current.open({
          item: it,
          mode: 'auto',
          canStart: !!start,
          onStart: start,
          claimId: r.claimId,
        });
      });
    return () => {
      live = false;
      guideGate().cancelAuto(scope);
    };
    // 열쇠가 바뀔 때만 다시 묻는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyStr, enabled, scope]);

  const openManual = useCallback(
    (opener?: GuideOpener | null) => {
      const it = itemRef.current;
      if (!it) return;
      guideGate().markShown(scope, it.key);
      const start = startOf(it);
      hostRef.current.open({ item: it, mode: 'manual', canStart: !!start, onStart: start, opener });
    },
    [scope]
  );

  return { element: host.element, openManual, scope };
}

/* ------------------------------------------ 실제 시작 ------------------------------------------ */

/**
 * 실제로 시작하는 순간(다음 운동으로 넘어가기 · 첫 세트 저장 · 버티기 시계 · 드릴 마치기 · 첫 화면) 앞에 둔다.
 *  - guard(item, run): 띄울 일이 있으면 시작을 멈추고 가이드를 띄운다. '운동 시작' → run() 한 번. 그냥 닫기 → 시작하지 않는다
 *    (이 방문에서 다시 시작하려 하면 또 묻는다). 띄울 일이 없거나 모르면 run() 을 바로 한다.
 *  - started(key): '운동 시작'을 누른 항목 — 이 방문에서는 다시 막지 않는다.
 * 처음(수행 기록 없음)은 서버를 기다리지 않고 받아 둔 상태로 바로 판정한다. '다시 자동 표시'만 서버에서 한 번 쓰고(claim) 띄운다.
 */
export function useStartGuide(prefix: string) {
  const host = useGuideHost();
  const scope = useVisitScope(prefix);
  const [, force] = useState(0);
  const hostRef = useRef(host);
  const mounted = useRef(true);
  useEffect(() => {
    hostRef.current = host;
  });
  /* 이 방문에서 '운동 시작'을 누른 · 수행을 남긴 열쇠 — 그리고 시작 관문(start-guard.ts). 화면마다 하나 */
  const [started] = useState(() => new Set<string>());
  const guardRef = useRef<StartGuard | null>(null);
  /* 처음 쓸 때 만든다(눌렀을 때 · 효과 안에서만 부른다) */
  const startGuard = () =>
    (guardRef.current ??= createStartGuard({
      gate: guideGate(),
      scope,
      account: outboxOwner,
      mounted: () => mounted.current,
      focused: () => focused.current,
      isOpen: () => hostRef.current.isOpen,
      present: (item, claimId, options) =>
        hostRef.current.open({ item, mode: 'auto', canStart: true, claimId, onStart: options.onStart, onClose: options.onCancel }),
      started,
      consumeContinuation,
    }));
  /* 이 화면이 떠 있는 동안 상세에서 생긴 이어 하기는 이 화면이 닫히면 지운다 */
  const [since] = useState(() => continuationSeq);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      guardRef.current?.clearPending();
      dropContinuationsSince(since);
    };
  }, [since]);
  /*
   * 다른 화면(상세 등)이 위에 쌓이면 기다리던 판정을 버린다 — 늦은 가이드가 가려진 화면 뒤에서 뜨거나 두 번 뜨지 않게. 돌아오면 focusGen 이
   * 올라가 화면이 도착을 다시 묻는다(이미 판정을 받은 항목 · 이어 하기는 start-guard 가 거른다).
   */
  const focused = useRef(true);
  const firstFocus = useRef(true);
  const [focusGen, setFocusGen] = useState(0);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (firstFocus.current) firstFocus.current = false;
      else setFocusGen((n) => n + 1);
      return () => {
        focused.current = false;
        guardRef.current?.clearPending();
      };
    }, [])
  );

  useEffect(() => guideGate().subscribe(() => force((n) => n + 1)), []);
  useEffect(() => subscribeOutboxOwner(() => started.clear()), [started]);

  const prefetch = useCallback((keys: GuideItemKey[]): Promise<void> => (keys.length ? guideGate().prefetch(keys) : Promise.resolve()), []);

  /** 세트를 저장했다 · 드릴 기록을 남겼다 — 이 방문에서 다시 묻지 않는다(서버도 이제 수행 기록으로 거른다) */
  const markPerformed = useCallback(
    (key: GuideItemKey) => {
      started.add(guideKeyString(key));
      guideGate().notePerformed(key);
    },
    [started]
  );

  return {
    element: host.element,
    isOpen: host.isOpen,
    scope,
    prefetch,
    /** 화면이 다시 앞에 왔을 때마다 1 씩 — 도착을 다시 묻는 효과의 의존값으로 쓴다 */
    focusGen,
    /** 지금 할 항목이 됐다(처음 열기 · 이어 하기 · 바꿔 넣기 · 돌아옴) */
    arrive: (item: GuideItemInput | null, opts?: ArriveOptions) => startGuard().arrive(item, opts),
    /** 다른 항목으로 옮기기 전(다음 · 목록 · 건너뛰기) — true 면 옮기기를 가이드 뒤로 미뤘다 */
    advance: (item: GuideItemInput | null, run: () => void, opts?: AdvanceOptions) => startGuard().advance(item, run, opts),
    /** 지금 항목의 수행 동작 — 도착 판정을 기다리는 중이면 true(판정 뒤 한 번 하거나, 가이드가 뜨면 버린다) */
    defer: (item: GuideItemInput | null, act: () => void) => startGuard().defer(item, act),
    markPerformed,
  };
}
