import { COACH_IDS, TOUGH_WARNING_V, type CoachId, type Speech, type Strength, type StylePatch } from '@/lib/coach/style';
import { isCoachLocale, type CoachLocale } from '@/lib/coach/locale';

/**
 * 내 코치 고르기의 상태(2026-12-11, docs/work-orders/coach-final-dec11.md 4절) — 순수 파일. 화면(coach-style-picker.tsx)이 이 규칙대로만 저장을 낸다.
 * 시험: scripts/native-coach-l10n-selftest.mts
 * - 코치 · 말투는 이 화면 안에서 고르고 [저장] · [이 코치로 바꾸기]에서 한 번에 저장한다(코치를 바꾸면 바꾸기 확인을 먼저).
 * - 김강단 강한 표현 스위치는 누르는 순간의 저장이다. 꺼짐 → 켬은 거친 코칭 경고부터 — 취소 · 닫기면 그대로(꺼짐), 확인해야
 *   { kangTough: true, toughAck: TOUGH_WARNING_V }. 켬 → 꺼짐은 { kangStrong: false }(확인 기록도 서버가 지운다).
 *   그 사이 고른 코치 · 말투가 있으면 같은 저장에 싣는다(경고의 미리보기가 고른 말투라서) — 코치가 바뀌면 바꾸기 확인을 거친다.
 * - 예전 판의 단호한 말투(kangStrong 만 켜짐 = firm)는 스위치가 켜진 채 안내 한 줄과 [새 강한 표현 확인하기] — 같은 경고를 거쳐 tough 로.
 *   경고를 확인하기 전에는 거친 코칭을 켜지 않는다(옛 앱의 { kangStrong: true } 는 서버가 firm 만 켠다).
 */

/** 서버가 주는 내 코치 값(app/actions/coach-chat.ts CoachStyleView, 약속 모양) — 화면은 이 모양만 읽는다 */
export type StyleView = {
  coach: CoachId;
  /** 요청 언어의 이름(표시는 coachName(id, 화면 언어)) */
  name: string;
  speech: Record<CoachId, Speech>;
  kangStrong: boolean;
  strong: boolean;
  strength: Strength;
  kangTough: boolean;
  toughWarningV: number;
  locale: CoachLocale;
};

const isCoach = (v: unknown): v is CoachId => typeof v === 'string' && (COACH_IDS as readonly string[]).includes(v);
const isSpeech = (v: unknown): v is Speech => v === 'polite' || v === 'casual';

/**
 * 서버 값 → 화면 값. 모르는 칸은 안전한 쪽으로 — 옛 서버는 kangTough · strength · toughWarningV · locale 이 없다(kangTough 없음 = 예전 단호한 말투로 본다).
 * 세기는 저장된 두 칸에서 다시 센다(lib/coach/style.ts strengthOf 와 같은 규칙). 코치가 없거나 틀리면 null.
 */
export function styleViewOf(raw: unknown, fallbackLocale: CoachLocale): StyleView | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isCoach(r.coach)) return null;
  const sp = r.speech && typeof r.speech === 'object' ? (r.speech as Record<string, unknown>) : {};
  const speech = Object.fromEntries(COACH_IDS.map((id) => [id, isSpeech(sp[id]) ? sp[id] : 'polite'])) as Record<CoachId, Speech>;
  const kangStrong = r.kangStrong === true;
  const kangTough = kangStrong && r.kangTough === true;
  const strength: Strength = r.coach === 'kang' && kangStrong ? (kangTough ? 'tough' : 'firm') : 'normal';
  return {
    coach: r.coach,
    name: typeof r.name === 'string' ? r.name : '',
    speech,
    kangStrong,
    strong: strength !== 'normal',
    strength,
    kangTough,
    toughWarningV: typeof r.toughWarningV === 'number' && Number.isInteger(r.toughWarningV) ? r.toughWarningV : TOUGH_WARNING_V,
    locale: isCoachLocale(r.locale) ? r.locale : fallbackLocale,
  };
}

/** 저장 하나 — 바꾸는 칸만(lib/coach/style.ts readStylePatch 가 받는 모양) */
export type StyleSave = { patch: StylePatch; coachChanged: boolean };

export type DraftState = {
  coach: CoachId;
  speech: Record<CoachId, Speech>;
  /** 화면 위에 뜬 것 — 거친 코칭 경고 · 코치 바꾸기 확인 */
  overlay: 'none' | 'warning' | 'switch';
  /** 경고를 연 길 — 스위치(꺼짐 → 켬) · 예전 판 안내의 단추 */
  warnFrom: 'toggle' | 'legacy' | null;
  /** 바꾸기 확인을 기다리는 저장 · 서버에 간 저장(그동안 스위치는 보낸 값으로 보인다) */
  pending: StyleSave | null;
  inFlight: StyleSave | null;
};

export const draftFrom = (saved: StyleView): DraftState => ({
  coach: saved.coach,
  speech: { ...saved.speech },
  overlay: 'none',
  warnFrom: null,
  pending: null,
  inFlight: null,
});

/** 코치 · 말투만 고른 바꾸기(스위치 칸은 따로 — 누를 때 저장) */
function choicePatch(s: DraftState, saved: StyleView): StylePatch {
  return {
    ...(s.coach !== saved.coach ? { coach: s.coach } : {}),
    ...(s.speech[s.coach] !== saved.speech[s.coach] ? { speech: { coach: s.coach, value: s.speech[s.coach] } } : {}),
  };
}

/** [저장] · [이 코치로 바꾸기]로 보낼 것 — 비면 저장할 것 없음 */
export const choiceSave = (s: DraftState, saved: StyleView): StyleSave | null => {
  const patch = choicePatch(s, saved);
  return Object.keys(patch).length ? { patch, coachChanged: s.coach !== saved.coach } : null;
};
export const isDirty = (s: DraftState, saved: StyleView): boolean => choiceSave(s, saved) !== null;

/** 스위치에 보이는 값 — 보낸(또는 확인을 기다리는) 저장이 있으면 그 값, 아니면 저장된 값 */
export function shownStrong(s: DraftState, saved: StyleView): { on: boolean; tough: boolean } {
  const p = (s.inFlight ?? s.pending)?.patch;
  if (p?.kangStrong === false) return { on: false, tough: false };
  if (p?.kangTough === true) return { on: true, tough: true };
  return { on: saved.kangStrong, tough: saved.kangStrong && saved.kangTough };
}

/** 예전 판의 단호한 말투만 켜진 계정(거친 코칭을 아직 확인하지 않음) — 안내 한 줄과 [새 강한 표현 확인하기] */
export const isLegacyFirm = (s: DraftState, saved: StyleView): boolean => {
  const v = shownStrong(s, saved);
  return v.on && !v.tough;
};

/** 미리보기 세기 — 김강단을 고른 때만(다른 코치는 늘 보통) */
export function previewStrength(s: DraftState, saved: StyleView): Strength {
  if (s.coach !== 'kang') return 'normal';
  const v = shownStrong(s, saved);
  return v.on ? (v.tough ? 'tough' : 'firm') : 'normal';
}

/** 경고의 미리보기 말투 — 지금 고른 김강단 말투 */
export const warningSpeech = (s: DraftState): Speech => s.speech.kang;

export type DraftEvent =
  | { type: 'pickCoach'; coach: CoachId }
  | { type: 'pickSpeech'; value: Speech }
  | { type: 'toggleStrong'; on: boolean }
  | { type: 'legacyAction' }
  | { type: 'warningConfirm' }
  | { type: 'warningCancel' }
  | { type: 'save' }
  | { type: 'switchConfirm' }
  | { type: 'switchCancel' }
  /** 실패한 저장을 같은 바꾸기로 다시 — [다시 시도](바꾸기 확인은 이미 받았다) */
  | { type: 'resend'; save: StyleSave }
  /** 서버에 보낸 저장이 끝났다 — 성공이면 화면이 새 저장값을 넘긴다 */
  | { type: 'settled'; ok: boolean };

/**
 * 한 걸음 — 새 상태와, 지금 서버로 보낼 저장(없으면 undefined). 보내는 동안(inFlight) 들어온 바꾸기는 무시한다(한 번에 하나).
 * 코치가 바뀌는 저장은 바로 보내지 않고 바꾸기 확인(overlay 'switch')을 연다 — 확인해야 보낸다.
 */
export function stepDraft(s: DraftState, saved: StyleView, e: DraftEvent): { state: DraftState; save?: StyleSave } {
  if (s.inFlight && e.type !== 'settled') return { state: s };
  /* 저장 하나를 보내거나, 코치가 바뀌면 바꾸기 확인부터 */
  const send = (next: DraftState, save: StyleSave) =>
    save.coachChanged ? { state: { ...next, overlay: 'switch' as const, warnFrom: null, pending: save } } : { state: { ...next, overlay: 'none' as const, warnFrom: null, inFlight: save }, save };
  switch (e.type) {
    case 'pickCoach':
      return s.overlay === 'none' ? { state: { ...s, coach: e.coach } } : { state: s };
    case 'pickSpeech':
      return s.overlay === 'none' ? { state: { ...s, speech: { ...s.speech, [s.coach]: e.value } } } : { state: s };
    case 'toggleStrong': {
      if (s.overlay !== 'none' || s.coach !== 'kang') return { state: s };
      const shown = shownStrong(s, saved);
      if (e.on === shown.on) return { state: s };
      /* 꺼짐 → 켬: 저장하지 않고 경고부터 */
      if (e.on) return { state: { ...s, overlay: 'warning', warnFrom: 'toggle' } };
      /* 켬 → 꺼짐: 바로 저장(고른 코치 · 말투도 같은 저장에) */
      return send(s, { patch: { ...choicePatch(s, saved), kangStrong: false }, coachChanged: s.coach !== saved.coach });
    }
    case 'legacyAction':
      if (s.overlay !== 'none' || s.coach !== 'kang' || !isLegacyFirm(s, saved)) return { state: s };
      return { state: { ...s, overlay: 'warning', warnFrom: 'legacy' } };
    case 'warningConfirm':
      if (s.overlay !== 'warning') return { state: s };
      return send(s, { patch: { ...choicePatch(s, saved), kangTough: true, toughAck: TOUGH_WARNING_V }, coachChanged: s.coach !== saved.coach });
    case 'warningCancel':
      /* 취소 · 닫기 — 이전 설정 그대로(아무것도 보내지 않는다) */
      return s.overlay === 'warning' ? { state: { ...s, overlay: 'none', warnFrom: null } } : { state: s };
    case 'save': {
      if (s.overlay !== 'none') return { state: s };
      const save = choiceSave(s, saved);
      return save ? send(s, save) : { state: s };
    }
    case 'switchConfirm':
      if (s.overlay !== 'switch' || !s.pending) return { state: s };
      return { state: { ...s, inFlight: s.pending, pending: null }, save: s.pending };
    case 'switchCancel':
      /* 바꾸기를 취소 — 그 저장(스위치 바꾸기 포함)은 버린다. 고른 코치 · 말투는 화면에 남는다 */
      return s.overlay === 'switch' ? { state: { ...s, overlay: 'none', pending: null } } : { state: s };
    case 'resend':
      return s.overlay === 'none' ? { state: { ...s, inFlight: e.save, pending: null }, save: e.save } : { state: s };
    case 'settled':
      /* 끝 — 성공이면 화면이 새 저장값을 그리고(스위치는 저장값을 따른다), 실패면 저장값 그대로 */
      return { state: { ...s, overlay: 'none', warnFrom: null, inFlight: null } };
  }
}

/** 저장 결과 알림 — 어떤 저장이었나(토스트 · 화면 읽기 글을 고른다) */
export function saveKind(save: StyleSave): 'switch' | 'tough-on' | 'tough-off' | 'style' {
  if (save.coachChanged) return 'switch';
  if (save.patch.kangTough === true) return 'tough-on';
  if (save.patch.kangStrong === false) return 'tough-off';
  return 'style';
}

/* ───────── COACH-UX-135 1 — 저장 중 · 실패 · 적용을 고르기 화면 맨 위에(스크롤 없이), 다시 시도는 같은 바꾸기 ───────── */

export type SaveKind = ReturnType<typeof saveKind>;
/**
 * 저장 결과(화면 ↔ 설정 화면). stale — 기다리는 동안 계정이 바뀌어 이 결과를 쓰지 않았다(감사 14): 실패로 보이지 않고 초안을 저장값으로 되돌린다.
 */
export type StyleSaveResult = { ok: true } | { ok: false; error: string } | { ok: false; stale: true };

/** 마지막 저장의 끝 — 실패면 보낸 저장 그대로(다시 시도가 같은 바꾸기를 보낸다) */
export type SaveOutcome = { kind: 'failed'; save: StyleSave; error: string } | { kind: 'applied'; what: SaveKind } | null;

/** 서버에 보낸 저장이 끝났다 → 표시할 결과 · 초안을 저장값으로 되돌릴지 */
export function settleSave(save: StyleSave, r: StyleSaveResult): { outcome: SaveOutcome; reset: boolean } {
  if (r.ok) return { outcome: { kind: 'applied', what: saveKind(save) }, reset: false };
  if ('stale' in r) return { outcome: null, reset: true };
  return { outcome: { kind: 'failed', save, error: r.error }, reset: false };
}

/** 고르기를 바꾸면(코치 · 말투 · 스위치 · 경고 열기) 지난 결과 표시를 걷는다 — 다시 시도 · 저장은 끝날 때까지 그대로 */
export function outcomeAfter(o: SaveOutcome, e: DraftEvent): SaveOutcome {
  switch (e.type) {
    case 'pickCoach':
    case 'pickSpeech':
    case 'toggleStrong':
    case 'legacyAction':
      return null;
    default:
      return o;
  }
}

/**
 * 맨 위 상태 줄 — 저장 중 · 실패(이유 + 지금 코치 유지 + 다시 시도) · 저장 전(고른 줄만 바뀌었다) · 적용됨. 대화 머리 · 위 띠는 늘 저장된 코치.
 * 차례: 보내는 중 → 실패 → 저장 전(실패 뒤 새로 고르면 결과는 이미 걷혔다) → 적용됨.
 */
export type PickerStatus = { tone: 'saving' } | { tone: 'failed'; error: string; retry: StyleSave } | { tone: 'unsaved' } | { tone: 'applied'; what: SaveKind } | null;
export function pickerStatus(s: DraftState, saved: StyleView, o: SaveOutcome): PickerStatus {
  if (s.inFlight) return { tone: 'saving' };
  if (o?.kind === 'failed') return { tone: 'failed', error: o.error, retry: o.save };
  if (s.pending || isDirty(s, saved)) return { tone: 'unsaved' };
  if (o?.kind === 'applied') return { tone: 'applied', what: o.what };
  return null;
}
