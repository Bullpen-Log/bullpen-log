/**
 * 첫 운동 가이드(FIRST-EXERCISE-GUIDE r1) — 서버 · 앱 · 시험이 함께 쓰는 약속. 순수 모듈(DB · react-native · expo 없음).
 *
 * 열쇠: 운동은 ExerciseVideo.id, 드릴은 MechanicsGuide.id. 작은 공 · 큰 공처럼 따로 등록된 영상은 각각의 열쇠다 — 이름이나
 * 드릴 묶음(familyTitle)으로 줄이지 않는다. 계정은 늘 서버가 로그인에서 정한다(앱이 보낸 계정을 믿지 않는다).
 *
 * 표시 규칙(decideAuto):
 *  - 상세(detail): 숨기지 않았고, (다시 자동 표시가 걸려 있거나) (수행 기록이 없고 상세에서 본 적이 없으면) 띄운다.
 *  - 시작(start): 숨기지 않았고, (다시 자동 표시가 걸려 있거나) (수행 기록이 없으면) 띄운다. 상세에서 봤어도 첫 수행 때 한 번 더 안내한다.
 *  - 수행 기록을 모르면(오프라인 · 응답 없음) 처음이라고 보지 않는다 — 자동으로 띄우지 않고 운동은 제때 시작한다.
 *  - 다시 자동 표시(rearm)는 실제로 띄울 때만 쓴다(claim).
 */

export const GUIDE_CONTRACT_VERSION = 1 as const;

export type GuideKind = 'exercise' | 'drill';
export type GuideItemKey = { kind: GuideKind; id: string };

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const guideKeyString = (k: GuideItemKey) => `${k.kind}:${k.id}`;

/** 밖에서 온 값을 열쇠로 — 모양이 틀리면 null(서버 · 앱 모두 이것으로 거른다) */
export function parseGuideKey(value: unknown): GuideItemKey | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { kind?: unknown; id?: unknown };
  if (v.kind !== 'exercise' && v.kind !== 'drill') return null;
  if (typeof v.id !== 'string' || !ID_RE.test(v.id)) return null;
  return { kind: v.kind, id: v.id };
}

export const sameGuideKey = (a: GuideItemKey | null | undefined, b: GuideItemKey | null | undefined) =>
  !!a && !!b && a.kind === b.kind && a.id === b.id;

/** 한 번에 물을 수 있는 열쇠 수 — 운동 한 세션 · 메커니즘 한 세션이 넉넉히 든다. 목록 카드마다 묻지 않는다 */
export const GUIDE_CONTEXT_LIMIT = 40;

/** 어디서 자동으로 띄우나 */
export type GuideRoute = 'detail' | 'start';
/** 어떻게 열었나 — auto: 상세 · 시작에서 자동, manual: 상세의 '가이드 보기', preview: 설정의 '가이드 보기' */
export type GuideMode = 'auto' | 'manual' | 'preview';

/** 계정 · 열쇠 하나의 상태(서버가 낸다) */
export type GuideItemState = {
  key: GuideItemKey;
  /** 실제로 수행한 기록이 있나 — 모르면 null */
  performed: boolean | null;
  hidden: boolean;
  detailSeen: boolean;
  rearmPending: boolean;
};

/** busy: 다른 기기가 막 띄우는 중(짧은 띄울 권리를 쥐고 있다) — 띄우지 않는다. 서버만 낸다 */
export type GuideDecisionReason = 'first' | 'rearm' | 'hidden' | 'performed' | 'seen' | 'busy' | 'unknown';
export type GuideDecision = { present: boolean; reason: GuideDecisionReason };

/** 자동 표시 판정 — 서버의 claim 과 앱의 미리 판정이 같은 규칙을 쓴다 */
export function decideAuto(route: GuideRoute, state: GuideItemState | null | undefined): GuideDecision {
  if (!state) return { present: false, reason: 'unknown' };
  if (state.hidden) return { present: false, reason: 'hidden' };
  if (state.rearmPending) return { present: true, reason: 'rearm' };
  if (state.performed == null) return { present: false, reason: 'unknown' };
  if (state.performed) return { present: false, reason: 'performed' };
  if (route === 'detail' && state.detailSeen) return { present: false, reason: 'seen' };
  return { present: true, reason: 'first' };
}

/* ------------------------------------ RPC 응답 ------------------------------------ */

/** store: 계정 설정 저장소를 쓸 수 있나 — 'unavailable' 이면 자동 표시 · 숨김 · 다시 표시를 하지 않는다(직접 보기는 된다) */
export type GuideStoreStatus = 'ok' | 'unavailable';

export type GuideContextResponse =
  | { ok: true; store: GuideStoreStatus; items: GuideItemState[]; intensity: GuideIntensityContext }
  | { ok: false; error: 'invalid' };

export type GuideClaimResponse =
  | { ok: true; granted: boolean; reason: GuideDecisionReason; claimId: string }
  | { ok: false; error: 'invalid' | 'forbidden' | 'unavailable' };

export type GuideReleaseResponse = { ok: true; released: boolean } | { ok: false; error: 'invalid' | 'unavailable' };

/** 실제로 띄웠다는 확인 — acked: 그 권리로 기록했다(또는 이미 기록했다). false 면 그 사이 숨김 · 새 다시 표시 · 다른 기기가 이겼다 */
export type GuideAckResponse = { ok: true; acked: boolean } | { ok: false; error: 'invalid' | 'unavailable' };

/** 숨김 · 다시 자동 표시의 저장 결과 — 저장된 상태 그대로 */
export type GuidePrefResponse =
  | { ok: true; hidden: boolean; rearmPending: boolean }
  | { ok: false; error: 'invalid' | 'forbidden' | 'unavailable' };

export type GuideHiddenItem = { key: GuideItemKey; item: GuideItemInput; hiddenAt: string };
export type GuideHiddenListResponse = { ok: true; items: GuideHiddenItem[] } | { ok: false; error: 'unavailable' };

/* ------------------------------------- 내용 ------------------------------------- */

/** 시범 영상 — 그 열쇠의 영상 그대로(다른 공 크기 · 다른 운동으로 바꾸지 않는다) */
export type GuideMedia =
  | { kind: 'owned'; path: string; aspectRatio: number | null }
  | { kind: 'reference'; referenceVideoId: string; aspectRatio: number | null };

/** 가이드를 만드는 데 필요한 항목 정보 — 상세 · 운동 · 메커니즘 화면이 이미 가진 값에서 만든다 */
export type GuideItemInput = {
  key: GuideItemKey;
  title: string;
  category: string;
  equipment: string[];
  /** 드릴의 훈련 목적(맨 앞이 1순위) — 그 영상(variant)의 차례 그대로 */
  focusPoints?: string[];
  stage?: string | null;
  /** 운동의 동작 유형(MOVEMENT_PATTERNS) */
  movementPattern?: string | null;
  /** 운동 강도 단계(INTENSITY_LEVELS) — 맨몸 운동의 강도 안내 여부에만 쓴다 */
  intensity?: string | null;
  media: GuideMedia | null;
};

/** 승인된 구간 클립(목적 영상) — 정상 속도 세 번, 절반 속도 한 번을 되풀이한다 */
export type GuideClip = {
  mediaId: string;
  /** 앱이 재생하는 영상 — 자체 영상 경로 또는 앱에 든 시험 영상 */
  source: { kind: 'owned'; path: string } | { kind: 'fixture'; asset: number };
  start: number;
  end: number;
  observation: string;
};

export const CLIP_RATES = [1, 1, 1, 0.5] as const;

export type GuideStep =
  | { id: 'what'; title: string; media: GuideMedia | null; text: string; facts: string[] }
  | { id: 'why'; title: string; purposeLabel: string | null; text: string; observation: string; clip: GuideClip | null }
  | { id: 'intensity'; title: string; guidance: IntensityGuidance };

export type GuidePlan = { key: GuideItemKey; title: string; steps: GuideStep[] };

/* ------------------------------------- 강도 ------------------------------------- */

/** 강도 계산에 쓰는 계정 정보 — 서버가 낸다. 모르면 null(그때는 수치를 내지 않는다) */
export type GuideIntensityContext = {
  /** 만 16세 미만 — 수치 강도를 내지 않는다 */
  youth: boolean | null;
  /** 오늘 통증 · 재활 중 — 수치 강도를 내지 않는다 */
  painOrRehab: boolean | null;
  /** 열쇠별로 승인된 정책에 맞는 기록 기준값(그 운동 그대로의 기록만) */
  references: { key: GuideItemKey; valueKg: number; reps: number; on: string }[];
};

export const INTENSITY_FOOTNOTE = '시작 강도 참고값이다. 실제 강도는 코치 또는 운동 전문가와 함께 정한다.';

export type IntensityGuidance =
  | {
      kind: 'numeric';
      policyId: string;
      policyVersion: number;
      equipment: string | null;
      /** 기준값 — 기록에서 왔나 · 직접 넣었나 · 날짜 */
      reference: { valueKg: number; source: 'history' | 'manual'; on: string | null };
      interval: { lowKg: number; highKg: number };
      /** 실제로 쓸 수 있는 무게만(구간 안) */
      offered: number[];
      unit: 'kg' | 'lb';
      footnote: typeof INTENSITY_FOOTNOTE;
      text: string;
    }
  | { kind: 'qualitative'; equipment: string | null; text: string; points: string[] }
  | { kind: 'effort'; text: string; points: string[] };
