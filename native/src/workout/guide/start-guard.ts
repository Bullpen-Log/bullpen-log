import { guideKeyString, type GuideItemInput, type GuideItemKey } from '@/lib/workout/guide/contract';
import type { GuideAutoResult, GuideGate } from './gate';

/**
 * 실제 시작 앞의 관문(FIRST-EXERCISE-GUIDE r2) — 화면 없이 시험한다(scripts/native-guide-start-selftest.mts · native-guide-flow-selftest.mts).
 * use-guide.tsx useStartGuide 가 쓴다. 판정은 늘 서버(gate.requestAuto — 받아 둔 상태로 띄우거나 거르지 않는다).
 *
 *  - arrive(item): 그 운동 · 드릴이 지금 할 항목이 됐다(운동 화면을 처음 열 때 · 이어 하기 · 바꿔 넣기 · 화면으로 돌아옴). 서버에 묻고, 처음이거나
 *    다시 표시면 가이드를 띄운다. '운동 시작' → 그대로 이어 하기(세트 · 기록을 남기지 않는다). 닫기 → onCancel(들어온 화면으로 등 — 부르는 쪽이 정한다).
 *    같은 방문에서 판정을 받았거나(띄움 · 띄울 일 없음) 시작한 항목은 다시 묻지 않는다(다시 그리기 · 다시 도착이 조용하게).
 *  - advance(item, run): 사람이 다른 항목으로 옮기려 한다(다음 운동 · 목록에서 고르기 · 건너뛰기 · 다른 동작으로). 실제 시작이라 옮기기 전에 늘 서버에
 *    묻는다(이 방문에서 '운동 시작'을 누른 · 수행을 남긴 항목만 묻지 않는다 — 닫은 가이드 · 그 사이 다른 기기의 다시 표시도 서버가 판정한다).
 *    가이드 → '운동 시작'이면 run 한 번, 닫으면 옮기지 않는다. 띄울 일이 없거나 답이 없으면(시간 초과 · 연결 없음) run 한 번.
 *    다른 항목의 도착 판정이 오는 중이면 그 뒤로 미룬다 — 도착한 항목의 가이드가 뜨면 옮기지 않는다(그 항목을 가이드 없이 지나치지 않게).
 *  - defer(item, act): 지금 항목의 수행 동작(세트 남기기 · 버티기 시계 · 세트 체크 · 드릴 마치기). 가이드를 스스로 띄우지 않는다 — 그 항목의
 *    도착 판정이 아직 오는 중이면 기다렸다가, 가이드가 뜨면 버리고(가이드 확인이 세트를 남기지 않게), 안 뜨면 한 번 한다.
 *  - 늦은 답: 화면을 떠났거나 · 가려졌거나(다른 화면이 위에) · 계정이 바뀌었거나 · 다른 항목으로 옮겼거나(isStillValid) · 새 요청에 밀렸으면
 *    띄우지도 하지도 않는다. 가려져서 버린 도착은 화면이 돌아올 때 다시 묻는다(부르는 쪽이 arrive 를 다시 부른다).
 */
export type PresentOptions = {
  /** '운동 시작' — 시작 경로를 한 번 */
  onStart: () => void;
  /** 그냥 닫기 */
  onCancel?: () => void;
};

export type StartGuardDeps = {
  gate: Pick<GuideGate, 'requestAuto' | 'releaseClaim'>;
  scope: string;
  account: () => string | null;
  /** 화면이 아직 붙어 있나 */
  mounted: () => boolean;
  /** 화면이 앞에 보이나(다른 화면이 위에 쌓이지 않았나) — 없으면 늘 보이는 것으로 */
  focused?: () => boolean;
  /** 가이드가 이미 떠 있나 */
  isOpen: () => boolean;
  /** 가이드를 띄운다 — claimId 는 카드를 실제로 띄운 뒤 확인(ack)할 번호 */
  present: (item: GuideItemInput, claimId: string, options: PresentOptions) => void;
  /** 이 방문에서 '운동 시작'을 누른 · 수행을 남긴 열쇠 */
  started: Set<string>;
  /** 상세 가이드의 '운동 시작'으로 바로 넘어온 한 번짜리 이어 하기 — 있으면 쓰고(지우고) true */
  consumeContinuation?: (key: GuideItemKey) => boolean;
};

export type ArriveOptions = {
  isStillValid?: () => boolean;
  onCancel?: () => void;
  /** 이 도착의 판정이 끝났다(가이드를 띄웠거나 띄울 일이 없었다) — 버려진 도착(떠남 · 가려짐 · 밀림)에는 부르지 않는다 */
  onSettled?: () => void;
};
export type AdvanceOptions = { isStillValid?: () => boolean; onCancel?: () => void };

type Pending = { key: string; token: number; mode: 'arrive' | 'advance'; valid: () => boolean; queued: (() => void) | null; after: (() => void) | null };

/** 판정을 못 받은 채 끝난 요청(밀림 · 늦음) — 아무것도 하지 않는다 */
const DROPPED = new Set(['stale', 'superseded']);

/** '운동 시작' · 닫기 중 처음 하나만, 한 번만(연타 · 닫히는 동안의 두 번째 탭이 시작을 두 번 하지 않게) */
function once(start: () => void, cancel?: () => void): PresentOptions {
  let done = false;
  return {
    onStart: () => {
      if (done) return;
      done = true;
      start();
    },
    onCancel: () => {
      if (done) return;
      done = true;
      cancel?.();
    },
  };
}

export function createStartGuard(deps: StartGuardDeps) {
  let pending: Pending | null = null;
  let attempt = 0;
  /** 이 방문에서 도착 판정을 받은 열쇠(띄웠거나 띄울 일이 없었다) — 다시 도착해도 묻지 않는다. 옮기기(실제 시작)는 이것으로 거르지 않는다 */
  const arrived = new Set<string>();

  const continued = (s: string, key: GuideItemKey) => {
    if (!deps.consumeContinuation?.(key)) return false;
    deps.started.add(s);
    return true;
  };

  function ask(item: GuideItemInput, mode: Pending['mode'], valid: () => boolean): { token: number; result: Promise<GuideAutoResult> } {
    const token = ++attempt;
    pending = { key: guideKeyString(item.key), token, mode, valid, queued: null, after: null };
    return { token, result: deps.gate.requestAuto({ route: 'start', key: item.key, scope: deps.scope, isStillValid: valid }) };
  }

  const validOf = (opts: { isStillValid?: () => boolean }) => {
    const account = deps.account();
    return () => {
      try {
        return deps.mounted() && (deps.focused?.() ?? true) && deps.account() === account && (opts.isStillValid?.() ?? true);
      } catch {
        return false;
      }
    };
  };

  function arrive(item: GuideItemInput | null, opts: ArriveOptions = {}): void {
    if (!item) return;
    const s = guideKeyString(item.key);
    if (deps.started.has(s) || arrived.has(s)) return;
    if (continued(s, item.key)) return opts.onSettled?.();
    if (pending?.key === s && pending.mode === 'arrive') return;
    const valid = validOf(opts);
    const { token, result } = ask(item, 'arrive', valid);
    void result.then((r) => {
      const mine = pending?.token === token ? pending : null;
      if (mine) pending = null;
      const queued = mine?.queued ?? null;
      const after = mine?.after ?? null;
      const ok = !!mine && valid();
      if (r.present) {
        if (ok && !deps.isOpen()) {
          arrived.add(s);
          opts.onSettled?.();
          /* 이 항목의 가이드가 뜬다 — 미뤄 둔 수행 동작과 다른 항목으로 옮기기는 버린다(가이드를 지나쳐 기록 · 이동하지 않게) */
          deps.present(
            item,
            r.claimId,
            once(() => {
              deps.started.add(s);
            }, opts.onCancel)
          );
        } else deps.gate.releaseClaim(r.claimId);
        return;
      }
      if (!ok || DROPPED.has(r.reason)) return;
      /* 띄울 일이 없다(수행함 · 숨김 · 본 적 있음 · 다른 기기가 띄우는 중 · 모름 · 쓸 수 없음 · 볼 수 없는 항목) — 미뤄 둔 것을 차례로 한 번 */
      arrived.add(s);
      opts.onSettled?.();
      queued?.();
      after?.();
    });
  }

  function advance(item: GuideItemInput | null, run: () => void, opts: AdvanceOptions = {}): boolean {
    if (!item || deps.isOpen()) return false;
    const s = guideKeyString(item.key);
    if (deps.started.has(s) || continued(s, item.key)) return false;
    /* 기다리던 판정이 이제 맞지 않는다(그 사이 다른 항목으로 바로 옮겼다 등) — 버리고 이 옮기기를 새로 묻는다(늦은 답은 아무것도 하지 않는다) */
    if (pending && !pending.valid()) pending = null;
    /* 다른 항목의 도착 판정이 오는 중 — 그 판정 뒤로 미룬다(지금 항목의 가이드가 뜨면 옮기지 않는다). 마지막 탭 하나만 */
    if (pending?.mode === 'arrive' && pending.key !== s) {
      pending.after = () => {
        if (!advance(item, run, opts)) run();
      };
      return true;
    }
    /* 같은 이동을 서버에 묻는 중 — 다시 눌러도 하지 않는다(답이 오면 한 번만) */
    if (pending?.key === s) return true;
    const valid = validOf(opts);
    const { token, result } = ask(item, 'advance', valid);
    void result.then((r) => {
      const mine = pending?.token === token;
      if (mine) pending = null;
      const ok = mine && valid();
      if (r.present) {
        if (ok && !deps.isOpen())
          deps.present(
            item,
            r.claimId,
            once(() => {
              deps.started.add(s);
              run();
            }, opts.onCancel)
          );
        else deps.gate.releaseClaim(r.claimId);
        return;
      }
      if (!ok || DROPPED.has(r.reason)) return;
      run();
    });
    return true;
  }

  return {
    arrive,
    advance,

    defer(item: GuideItemInput | null, act: () => void): boolean {
      if (!item) return false;
      const s = guideKeyString(item.key);
      if (pending?.key !== s || pending.mode !== 'arrive') return false;
      pending.queued = act;
      return true;
    },

    /** 화면을 떠나거나 가려질 때 — 기다리던 판정 · 동작을 잊는다(늦은 답은 아무것도 하지 않는다) */
    clearPending() {
      pending = null;
    },

    /** 이 방문에서 판정을 받았거나 시작한 항목인가(시험 · 화면의 표시용) */
    isSettled(key: GuideItemKey) {
      const s = guideKeyString(key);
      return deps.started.has(s) || arrived.has(s);
    },
  };
}

export type StartGuard = ReturnType<typeof createStartGuard>;
