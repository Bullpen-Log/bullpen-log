/**
 * 첫 운동 가이드 — 서버 판정(FIRST-EXERCISE-GUIDE). 계정 · 항목 접근 · 수행 기록 · 설정 표(store)를 넣어 받는 순수 조립이라
 * 실제 서버(service.ts — Prisma 를 넣는다)와 시험(격리 PGlite · 두 기기)이 같은 규칙을 쓴다.
 *
 * - 계정은 부르는 쪽이 로그인에서 정해 넘긴다(앱이 보낸 계정 · 수행 여부를 믿지 않는다 — 수행 기록은 여기서 다시 읽는다).
 * - 볼 수 없는 항목은 상태 없음(context) · forbidden(그 밖).
 * - 설정 표가 없거나 DB 가 실패하면 'unavailable' — 자동 표시 · 숨김 · 다시 표시를 하지 않고 직접 보기는 된다.
 * - 자동 표시: claim 은 띄울 권리(lease, 짧은 시간)를 주고, 실제로 띄운 뒤 ack 가 '본 상세' · '다시 표시 씀'을 적는다(store.ts).
 */
import {
  GUIDE_CONTEXT_LIMIT,
  guideKeyString,
  parseGuideKey,
  type GuideAckResponse,
  type GuideClaimResponse,
  type GuideContextResponse,
  type GuideHiddenListResponse,
  type GuideIntensityContext,
  type GuideItemInput,
  type GuideItemKey,
  type GuideItemState,
  type GuidePrefResponse,
  type GuideReleaseResponse,
  type GuideRoute,
} from '@/lib/workout/guide/contract';
import { GuideStoreInputError, isGuideToken, isMissingGuideTableError, type GuidePrefState, type GuideStore } from '@/lib/workout/guide/store';

/** 가이드를 부르는 사람 — 로그인에서 온 칸만 */
export type GuideUser = { id: string; birthDate: Date | null };

/** 한 항목 열기(설정의 '가이드 보기' · 상세의 '가이드 보기') */
export type GuideItemResponse =
  | { ok: true; item: GuideItemInput; intensity: GuideIntensityContext }
  | { ok: false; error: 'invalid' | 'forbidden' };

export type GuideServerDeps = {
  /** 설정 표 — 만들다 실패하면 unavailable */
  store: () => GuideStore;
  /** 열쇠마다 실제 수행 기록이 있나 — 못 읽으면 null(모름) */
  performed: (userId: string, keys: readonly GuideItemKey[]) => Promise<Map<string, boolean> | null>;
  /** 이 사람이 지금 볼 수 있는 항목만 — 열쇠 문자열 → 항목 */
  accessible: (keys: readonly GuideItemKey[]) => Promise<Map<string, GuideItemInput>>;
  intensity: (user: GuideUser) => Promise<GuideIntensityContext>;
  /** 오류는 코드 · 이름만(값 · 주소 없이) */
  log?: (op: string, e: unknown) => void;
};

type StoreOutcome<T> = { ok: true; value: T } | { ok: false; error: 'invalid' | 'unavailable' };

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const isRoute = (v: unknown): v is GuideRoute => v === 'detail' || v === 'start';
const DEFAULT_PREF: GuidePrefState = { hidden: false, detailSeen: false, rearmPending: false };

/** 열쇠 목록 — 배열 · 한도 안 · 모두 올바른 모양일 때만(같은 열쇠는 한 번) */
function keyList(raw: unknown): GuideItemKey[] | null {
  if (!Array.isArray(raw) || raw.length > GUIDE_CONTEXT_LIMIT) return null;
  const seen = new Map<string, GuideItemKey>();
  for (const v of raw) {
    const key = parseGuideKey(v);
    if (!key) return null;
    seen.set(guideKeyString(key), key);
  }
  return [...seen.values()];
}

export function createGuideServer(deps: GuideServerDeps) {
  const log = deps.log ?? (() => undefined);

  async function withStore<T>(op: string, fn: (store: GuideStore) => Promise<T>): Promise<StoreOutcome<T>> {
    try {
      return { ok: true, value: await fn(deps.store()) };
    } catch (e) {
      if (e instanceof GuideStoreInputError) return { ok: false, error: 'invalid' };
      /* 표가 아직 없는 것은 예상된 상태라 남기지 않는다 */
      if (!isMissingGuideTableError(e)) log(op, e);
      return { ok: false, error: 'unavailable' };
    }
  }

  async function performedOf(userId: string, keys: readonly GuideItemKey[]): Promise<Map<string, boolean> | null> {
    if (keys.length === 0) return new Map();
    try {
      return await deps.performed(userId, keys);
    } catch (e) {
      log('performed', e);
      return null;
    }
  }

  async function accessible(key: GuideItemKey): Promise<boolean> {
    return (await deps.accessible([key])).has(guideKeyString(key));
  }

  async function changePref(user: GuideUser, raw: unknown, op: 'hide' | 'rearm'): Promise<GuidePrefResponse> {
    const input = asRecord(raw);
    const key = parseGuideKey(input.key);
    const requestId = input.requestId;
    if (!key || !isGuideToken(requestId)) return { ok: false, error: 'invalid' };
    if (!(await accessible(key))) return { ok: false, error: 'forbidden' };
    const res = await withStore(op, (s) => s[op](user.id, key, requestId));
    return res.ok ? { ok: true, hidden: res.value.hidden, rearmPending: res.value.rearmPending } : { ok: false, error: res.error };
  }

  return {
    /** 화면이 가진 항목들의 상태와 강도 정보 — 볼 수 없는 항목은 빠진다(상태 없음). 화면을 데우는 데만 쓴다(자동 표시 판정은 claim) */
    async context(user: GuideUser, raw: unknown): Promise<GuideContextResponse> {
      const keys = keyList(raw);
      if (!keys) return { ok: false, error: 'invalid' };
      const [items, intensity] = await Promise.all([deps.accessible(keys), deps.intensity(user)]);
      const allowed = keys.filter((k) => items.has(guideKeyString(k)));
      const [performed, prefs] = await Promise.all([
        performedOf(user.id, allowed),
        allowed.length
          ? withStore('read', (s) => s.read(user.id, allowed))
          : Promise.resolve({ ok: true as const, value: new Map<string, GuidePrefState>() }),
      ]);
      const states: GuideItemState[] = allowed.map((key) => {
        const ks = guideKeyString(key);
        const pref = (prefs.ok ? prefs.value.get(ks) : null) ?? DEFAULT_PREF;
        return { key, performed: performed ? (performed.get(ks) ?? null) : null, ...pref };
      });
      return { ok: true, store: prefs.ok ? 'ok' : 'unavailable', items: states, intensity };
    },

    /**
     * 자동으로 띄워도 되나 — 상세를 열거나 실제로 시작하는 순간 지금 계정 상태로 판정한다(받아 둔 상태를 믿지 않는다).
     * 허락이면 짧은 띄울 권리(lease)를 준다 — 실제로 띄운 뒤 ack 해야 '본 상세' · '다시 표시 씀'이 적힌다. 두 기기가 같이 물어도 하나만.
     * 수행 여부는 서버가 다시 읽는다. 모르면 처음으로 보지 않는다(다시 표시가 걸려 있으면 그것은 쓴다).
     */
    async claim(user: GuideUser, raw: unknown): Promise<GuideClaimResponse> {
      const input = asRecord(raw);
      const key = parseGuideKey(input.key);
      const route = input.route;
      const claimId = input.claimId;
      if (!key || !isRoute(route) || !isGuideToken(claimId)) return { ok: false, error: 'invalid' };
      if (!(await accessible(key))) return { ok: false, error: 'forbidden' };
      const known = (await performedOf(user.id, [key]))?.get(guideKeyString(key)) ?? null;
      const res = await withStore('claim', (s) => s.claim(user.id, key, route, known ?? true, claimId));
      if (!res.ok) return { ok: false, error: res.error };
      const reason = known == null && !res.value.granted && res.value.reason === 'performed' ? 'unknown' : res.value.reason;
      return { ok: true, granted: res.value.granted, reason, claimId };
    },

    /** 실제로 띄웠다 — 그 권리 하나로 '본 상세' · '다시 표시 씀'을 적는다. 그 사이 숨김 · 새 다시 표시가 있었으면 아무것도 하지 않는다 */
    async ack(user: GuideUser, raw: unknown): Promise<GuideAckResponse> {
      const input = asRecord(raw);
      const key = parseGuideKey(input.key);
      const claimId = input.claimId;
      if (!key || !isGuideToken(claimId)) return { ok: false, error: 'invalid' };
      const res = await withStore('ack', (s) => s.ack(user.id, key, claimId));
      return res.ok ? { ok: true, acked: res.value } : { ok: false, error: res.error };
    },

    /** 허락받았지만 띄우지 못했다 — 그 권리 하나만 내려놓는다(띄운 뒤의 기록은 무르지 않는다) */
    async release(user: GuideUser, raw: unknown): Promise<GuideReleaseResponse> {
      const input = asRecord(raw);
      const key = parseGuideKey(input.key);
      const claimId = input.claimId;
      if (!key || !isGuideToken(claimId)) return { ok: false, error: 'invalid' };
      const res = await withStore('release', (s) => s.release(user.id, key, claimId));
      return res.ok ? { ok: true, released: res.value } : { ok: false, error: res.error };
    },

    /** '다시 보지 않기' — 이 항목의 자동 표시를 모든 길에서 끈다. 같은 요청 번호의 재전송은 한 번으로 친다 */
    hide: (user: GuideUser, raw: unknown) => changePref(user, raw, 'hide'),

    /** 설정의 '다시 자동 표시' — 숨김을 풀고 다음 한 번을 허락한다(이미 한 운동이어도). 같은 요청 번호는 한 번만 */
    rearm: (user: GuideUser, raw: unknown) => changePref(user, raw, 'rearm'),

    /** 설정 '가이드 다시 보기' — 숨긴 항목(최근 것부터). 이제 볼 수 없는 항목은 뺀다 */
    async hidden(user: GuideUser): Promise<GuideHiddenListResponse> {
      const res = await withStore('listHidden', (s) => s.listHidden(user.id));
      if (!res.ok) return { ok: false, error: 'unavailable' };
      const items = await deps.accessible(res.value.map((r) => r.key));
      return {
        ok: true,
        items: res.value.flatMap((r) => {
          const item = items.get(guideKeyString(r.key));
          return item ? [{ key: r.key, item, hiddenAt: r.hiddenAt }] : [];
        }),
      };
    },

    /** 한 항목의 가이드 내용 재료 — 직접 보기 · 설정 미리 보기. 상태를 바꾸지 않는다 */
    async item(user: GuideUser, raw: unknown): Promise<GuideItemResponse> {
      const key = parseGuideKey(raw);
      if (!key) return { ok: false, error: 'invalid' };
      const [items, intensity] = await Promise.all([deps.accessible([key]), deps.intensity(user)]);
      const item = items.get(guideKeyString(key));
      return item ? { ok: true, item, intensity } : { ok: false, error: 'forbidden' };
    },
  };
}

export type GuideServer = ReturnType<typeof createGuideServer>;
