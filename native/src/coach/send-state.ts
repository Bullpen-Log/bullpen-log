import type { CoachLocale } from '@/lib/coach/locale';
import { uxCopy } from '~/coach/i18n-ux';

/**
 * 코치 대화 보내기 상태(COACH-UX-135 2) — 순수 파일(시험: scripts/native-coach-ux135-selftest.mts).
 * - 보내기 전 막힘(composerGate): 동의한 사람의 남은 마디가 0 이면 보내기 · [다시 보내기] 모두 서버를 부르기 전에 막는다. 입력은 막지 않는다(쓴 글은 그대로).
 *   하루 · 월 상한이면 서버가 준 다시 쓸 수 있는 때(resetAt)를 함께 — 없으면(옛 서버 · 다른 막힘) 정해진 때를 지어내지 않는다.
 * - 보내기 실패의 까닭(sendFailureOf): 서버가 준 까닭 코드(why)로만 가른다 — 글을 견주지 않는다(옛 서버는 'blocked' 하나).
 *   연결 끊김(offline)과 답 서비스 장애(outage), 하루 · 월 상한, 동의 바뀜, 새 메인(replaced) · 지운 주제(gone), 지운 기록(source)을 가른다.
 *   저절로 다시 보내지 않는다 — 다시 보내기는 같은 번호로 사용자가 누를 때만(서버가 같은 번호의 답을 다시 준다 — 두 번 세지 않는다).
 */
export type GeneralLike = { consented: boolean; left: number; block?: string | null; resetAt?: string | null; blockWhy?: string | null };
export type ComposerGate =
  | { kind: 'ready' }
  | { kind: 'quota'; why: 'daily' | 'budget'; resetAt: string | null }
  | { kind: 'blocked' }
  | { kind: 'consent' }
  | { kind: 'record' };

/** 보내기 전 막힘 — 동의 없음 · 확인 안 된 기록 · 남은 0(하루 · 월 상한이면 'quota' + 다시 쓸 수 있는 때, 그 밖의 막힘은 'blocked') */
export function composerGate(g: GeneralLike, record: { ok: boolean } | null): ComposerGate {
  if (!g.consented) return { kind: 'consent' };
  if (record && record.ok === false) return { kind: 'record' };
  if (g.left > 0) return { kind: 'ready' };
  const resetAt = typeof g.resetAt === 'string' && validIso(g.resetAt) ? g.resetAt : null;
  /* 하루 · 월 상한은 서버가 까닭 코드로 알려 준 때만 — 다른 막힘(동의 · 나이 · 쉼)이나 까닭을 모를 때를 하루 상한으로 짐작하지 않는다(검토 02) */
  if (g.blockWhy === 'daily' || g.blockWhy === 'budget') return { kind: 'quota', why: g.blockWhy, resetAt };
  return { kind: 'blocked' };
}

/**
 * 성공한 답 뒤 계정 전체의 남은 마디(UX-135 2 · 검토 02) — 남은 마디는 대화가 아니라 계정 것이라 다른 대화에 내린 답이어도 같이 바꾼다.
 * 마지막 마디를 썼으면 서버가 준 까닭 · 다시 쓸 수 있는 때를 쓰고, 없으면(옛 서버) 옛 까닭을 남기지 않고 서버에 다시 묻는다(refetch) — 그동안은 '이유 확인 중' 글.
 * 남은 마디가 있으면 막힘 표시를 걷는다.
 */
export function generalAfterReply<G extends GeneralLike>(g: G, r: { left: number; resetAt?: unknown; blockWhy?: unknown }): { next: G; refetch: boolean } {
  const left = Number.isFinite(r.left) ? Math.max(0, r.left) : 0;
  if (left > 0) return { next: { ...g, left, resetAt: null, blockWhy: null, block: null }, refetch: false };
  const why = r.blockWhy === 'daily' || r.blockWhy === 'budget' ? r.blockWhy : null;
  const resetAt = typeof r.resetAt === 'string' && validIso(r.resetAt) ? r.resetAt : null;
  if (why) return { next: { ...g, left: 0, resetAt, blockWhy: why }, refetch: false };
  return { next: { ...g, left: 0, resetAt: null, blockWhy: null, block: null }, refetch: true };
}

export type SendFailureKind = 'offline' | 'outage' | 'daily' | 'budget' | 'consent' | 'replaced' | 'gone' | 'source' | 'busy' | 'cleared' | 'blocked' | 'error';
export type SendFailure = {
  kind: SendFailureKind;
  /** 쓴 글을 입력칸으로 돌려주나(서버가 저장하지 않았다) — 아니면 못 보낸 줄로 남겨 같은 번호로 다시 보내게 */
  keepDraft: boolean;
  /** 못 보낸 줄의 [다시 보내기]가 뜻이 있나(같은 번호 — 서버가 저장했으면 그 답을 다시 준다) */
  retryable: boolean;
  resetAt: string | null;
  /** 서버가 준 글(그 언어) — 앱 글로 바꾸지 않는 까닭에서 그대로 보인다 */
  text: string | null;
};

const WHY = new Set(['daily', 'budget', 'consent', 'age', 'key', 'off', 'outage', 'cleared', 'busy', 'gone']);

/** 보내기 결과 · 'network'(요청이 던졌다) → 까닭. 성공 결과면 null */
export function sendFailureOf(r: unknown): SendFailure | null {
  if (r === 'network') return { kind: 'offline', keepDraft: false, retryable: true, resetAt: null, text: null };
  if (!r || typeof r !== 'object') return { kind: 'error', keepDraft: true, retryable: false, resetAt: null, text: null };
  const o = r as Record<string, unknown>;
  const text = typeof o.blocked === 'string' ? o.blocked : typeof o.error === 'string' ? o.error : null;
  if ('error' in o) return { kind: o.why === 'source' ? 'source' : 'error', keepDraft: true, retryable: false, resetAt: null, text };
  if (typeof o.blocked !== 'string') return null;
  const why = typeof o.why === 'string' && WHY.has(o.why) ? o.why : null;
  const resetAt = typeof o.resetAt === 'string' && validIso(o.resetAt) ? o.resetAt : null;
  if (o.pending === true) return { kind: 'busy', keepDraft: false, retryable: true, resetAt: null, text };
  if (o.gone === true) return { kind: typeof o.mainId === 'string' ? 'replaced' : 'gone', keepDraft: true, retryable: false, resetAt: null, text };
  const kind: SendFailureKind =
    why === 'daily' || why === 'budget' || why === 'outage' || why === 'cleared' ? why : why === 'consent' ? 'consent' : 'blocked';
  return { kind, keepDraft: true, retryable: false, resetAt, text };
}

const validIso = (s: string) => /^\d{4}-\d{2}-\d{2}T/.test(s) && Number.isFinite(Date.parse(s));

const TAG: Record<CoachLocale, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' };
const DAY_WORD: Record<CoachLocale, { today: string; tomorrow: string }> = {
  ko: { today: '오늘', tomorrow: '내일' },
  en: { today: 'today', tomorrow: 'tomorrow' },
  ja: { today: '今日', tomorrow: '明日' },
};

/** 그 시간대의 날짜(YYYY-MM-DD) */
function dayIn(d: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * 서버가 준 다시 쓸 수 있는 때 → 기기 시간대의 '내일 오전 12:00' · 'today at 7:00 AM' · '明日 0:00'. 같은 순간을 기기 시간대로 보인다(서버 창은 한국 날짜).
 * 없거나 읽을 수 없으면 null — 부르는 쪽이 '다음 이용 시간' 글을 쓴다.
 */
export function resetLabel(locale: CoachLocale, iso: string | null | undefined, now: Date, timeZone?: string): string | null {
  if (!iso || !validIso(iso)) return null;
  const at = new Date(iso);
  const time = new Intl.DateTimeFormat(TAG[locale] ?? 'ko-KR', { timeZone, hour: 'numeric', minute: '2-digit' }).format(at);
  const today = dayIn(now, timeZone);
  const that = dayIn(at, timeZone);
  const tomorrow = dayIn(new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000), 'UTC');
  const w = DAY_WORD[locale] ?? DAY_WORD.ko;
  if (that === today) return locale === 'en' ? `${w.today} at ${time}` : `${w.today} ${time}`;
  if (that === tomorrow) return locale === 'en' ? `${w.tomorrow} at ${time}` : `${w.tomorrow} ${time}`;
  const date = new Intl.DateTimeFormat(TAG[locale] ?? 'ko-KR', { timeZone, month: locale === 'en' ? 'short' : 'long', day: 'numeric' }).format(at);
  return locale === 'en' ? `${date} at ${time}` : `${date} ${time}`;
}

/** setTimeout 상한(약 24.8일) */
const MAX_TIMER = 2_147_483_647;
/** 다시 쓸 수 있는 때 조금 뒤(서버 시계와의 차이 몫 3초)에 다시 확인 — 지났거나 없으면 null */
export function recheckDelay(iso: string | null | undefined, now: Date): number | null {
  if (!iso || !validIso(iso)) return null;
  const ms = Date.parse(iso) - now.getTime();
  if (ms <= 0) return null;
  return Math.min(MAX_TIMER, ms + 3_000);
}

/* ── 화면 글(그 언어) — 대화 화면이 클로저에서 부르는 순수 함수(UX-135 2) ── */

/** 보내기 전 막힘의 글 — 상한은 다시 쓸 수 있는 때(기기 시간대)와 쓴 질문이 남아 있다는 말, 그 밖은 서버 글(block) */
export function gateText(locale: CoachLocale, gate: ComposerGate, block: string | null, now: Date, timeZone?: string): string | null {
  if (gate.kind === 'ready' || gate.kind === 'record') return null;
  if (gate.kind === 'quota') {
    const u = uxCopy(locale);
    const when = resetLabel(locale, gate.resetAt, now, timeZone);
    return gate.why === 'budget' ? u.budgetBlocked(when) : u.quotaBlocked(when);
  }
  /* 까닭을 아직 모름(서버에 다시 묻는 중) — 하루 상한이라고 짐작하지 않고 쓴 질문이 남았다는 것만 */
  return block ?? uxCopy(locale).blockedChecking();
}

/** 보내기 실패의 글 — 까닭 코드가 있으면 할 일이 보이는 앱 글, 없으면 서버 글(fallback) 그대로 */
export function failureText(locale: CoachLocale, f: SendFailure | null, fallback: string, now: Date, timeZone?: string): string {
  const u = uxCopy(locale);
  switch (f?.kind) {
    case 'offline':
      return u.sendOffline();
    case 'daily':
      return u.quotaBlocked(resetLabel(locale, f.resetAt, now, timeZone));
    case 'budget':
      return u.budgetBlocked(resetLabel(locale, f.resetAt, now, timeZone));
    case 'outage':
      return u.sendOutage();
    case 'consent':
      return u.sendConsent();
    case 'gone':
      return u.sendGoneTopic();
    case 'source':
      return u.sendSource();
    default:
      return fallback;
  }
}

/**
 * 서버가 목록(loadCoachThreads)에서 알린 기능(R2) — 화면 자료 붙이기 · 본문 찾기를 받는 서버만 features 를 보낸다.
 * 옛 서버는 붙인 칸을 말없이 버리고 마디는 세며 searchCoachChats 도 없다 — 표시가 없거나 목록을 못 받았으면 옛 서버로 본다.
 */
export type ServerFeatures = { attach: boolean; search: boolean };
export function featuresOf(list: unknown): ServerFeatures {
  const f = list && typeof list === 'object' ? (list as { features?: { attach?: unknown; search?: unknown } }).features : undefined;
  return { attach: f?.attach === true, search: f?.search === true };
}
