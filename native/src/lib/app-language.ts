import { useSyncExternalStore } from 'react';
import { Platform, Settings } from 'react-native';
import { DEFAULT_COACH_LOCALE, coachLocaleOf, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';

/**
 * 앱 언어(2026-12-11, docs/work-orders/coach-final-dec11.md 2절 · docs/designs/2026-12-10-coach-voice-localization.md 1절) — 지금 이 앱이 쓰는 표시 언어.
 * iOS 는 앱마다 고른 언어(설정 › 싱커 › 언어)가 있으면 그것을, 없으면 기기의 선호 언어 목록을 NSUserDefaults 'AppleLanguages' 로 준다 — 맨 앞이 지금 언어.
 * 못 읽으면 JS 의 Intl 기본 언어. 새 패키지 · 네이티브 모듈 없이 JS 만 쓴다. 나라 · 시간대 · 이름 · 위치로 짐작하지 않는다.
 * 서버에는 요청마다 머리글 x-bp-lang 으로 그대로 보낸다(native/src/lib/rpc.ts) — 서버는 앱 언어 → 계정에 저장된 언어 → 한국어(lib/coach/locale.ts).
 * 코치 화면의 글은 appCoachLocale() — 지원하는 앱 언어면 그 언어, 아니면 서버가 이 계정에 쓴 언어(rememberServerCoachLocale), 그것도 모르면 한국어.
 * 서버와 같은 차례(lib/coach/locale.ts resolveCoachLocale: 앱 언어 → 저장된 언어 → 한국어)라 화면 글 · 동의 글 · 코치 이름이 한 언어로 맞는다.
 * iOS 는 앱 언어를 바꾸면 앱을 다시 띄우므로 한 번 켜진 동안 값이 바뀌지 않는다 — 개발 빌드의 시험 언어(setDevAppLanguage)만 바뀐다.
 */

/** 순수 — 'AppleLanguages' 목록(또는 글 하나)의 맨 앞, 없으면 Intl 의 언어. 모양이 틀리면 null(BCP 47: 'ko-KR' · 'en' · 'zh-Hans-KR') */
export function languageTagFrom(appleLanguages: unknown, intlLocale: unknown): string | null {
  const first = Array.isArray(appleLanguages) ? appleLanguages[0] : appleLanguages;
  for (const raw of [first, intlLocale]) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().replace(/_/g, '-');
    if (/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(tag)) return tag;
  }
  return null;
}

const isDev = () => typeof __DEV__ !== 'undefined' && __DEV__;
/* 개발 빌드 전용 — 시뮬레이터 증거용으로 기기 언어를 바꾸지 않고 코치 화면 언어를 바꾼다(sinker://coach-chat?fixture=local&lang=en). 실제 앱에서는 무시 */
let devOverride: string | null = null;
const listeners = new Set<() => void>();

function systemTag(): string | null {
  let apple: unknown = null;
  if (Platform.OS === 'ios') {
    try {
      apple = Settings.get('AppleLanguages');
    } catch {
      apple = null;
    }
  }
  let intl: unknown = null;
  try {
    intl = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    intl = null;
  }
  return languageTagFrom(apple, intl);
}

/** 지금 앱 언어 표기(BCP 47) — 모르면 null */
export function appLanguageTag(): string | null {
  return (isDev() && devOverride) || systemTag();
}

/*
 * 서버가 이 계정에 쓴 언어(대화 목록 · 코치 설정의 style.locale) — 앱 언어가 지원 밖일 때만 쓴다. 계정마다(2026-12-11 감사 14) — 로그아웃 · 다른 계정이면 버리고,
 * 앞 계정의 늦게 온 답은 받지 않는다.
 */
let serverLocale: { owner: string; locale: CoachLocale } | null = null;
let localeOwner: string | null = null;

/** 지금 계정(앱 껍데기가 계정을 알게 되면 · 로그아웃이면 null) */
export function setCoachLocaleOwner(owner: string | null): void {
  if (owner === localeOwner) return;
  localeOwner = owner;
  if (serverLocale && serverLocale.owner !== owner) {
    serverLocale = null;
    listeners.forEach((l) => l());
  }
}

/** 코치 화면 언어 — 지원하는 앱 언어 → 이 계정에 서버가 쓴 언어 → 한국어 */
export function appCoachLocale(): CoachLocale {
  return coachLocaleOf(appLanguageTag()) ?? (serverLocale && serverLocale.owner === localeOwner ? serverLocale.locale : null) ?? DEFAULT_COACH_LOCALE;
}

/**
 * 서버가 알려 준 언어(style.locale)를 기억한다 — 그 답을 청한 계정(owner)이 지금 계정일 때만. null 이면 잊고, 모르는 값(옛 서버의 빈 칸 · 틀린 값)은 무시한다.
 * 바뀌면 화면을 다시 그린다
 */
export function rememberServerCoachLocale(locale: unknown, owner: string | null): void {
  if (locale != null && !isCoachLocale(locale)) return;
  if (!owner || owner !== localeOwner) return;
  const next = isCoachLocale(locale) ? { owner, locale } : null;
  if (next?.locale === serverLocale?.locale && next?.owner === serverLocale?.owner) return;
  serverLocale = next;
  listeners.forEach((l) => l());
}

/** 개발 빌드 전용 시험 언어 — 'ko' · 'en' · 'ja' 등. 빈 값이면 기기 언어로 돌아간다. 실제 앱에서는 아무것도 하지 않는다 */
export function setDevAppLanguage(tag: string | null | undefined): void {
  if (!isDev()) return;
  const next = tag ? languageTagFrom(tag, null) : null;
  if (next === devOverride) return;
  devOverride = next;
  listeners.forEach((l) => l());
}

/** 개발 빌드 딥링크의 lang 값 — 'device' · 'system' 은 기기 언어로, 없으면 그대로 둔다(…?lang=en) */
export function applyDevLanguageParam(param: string | string[] | undefined): void {
  const v = Array.isArray(param) ? param[0] : param;
  if (!v) return;
  setDevAppLanguage(v === 'device' || v === 'system' ? null : v);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** 화면에서 — 코치 화면 언어(개발 빌드의 시험 언어가 바뀌면 다시 그린다) */
export function useAppCoachLocale(): CoachLocale {
  return useSyncExternalStore(subscribe, appCoachLocale, appCoachLocale);
}
