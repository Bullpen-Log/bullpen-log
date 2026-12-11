import type { CoachAiConsentCopy } from '@/lib/coach/ai-consent';
import type { CoachLocale } from '@/lib/coach/locale';
import type { CoachChatData } from './chat-cache';

/**
 * 개발 빌드 전용 시험 대화(2026-12-07 R3 시뮬레이터 확인용) — `sinker://coach-chat?fixture=empty|history`. 서버를 부르지 않고(읽기 · 보내기 · 읽음 · 동의
 * 모두), 보내면 화면 안에서만 정해 둔 답 한 줄이 붙는다(돈이 드는 AI 를 부르지 않는다). __DEV__ 가 아니면 무시한다 — 실제 앱에서는 이 길이 없다.
 */
export type CoachFixture = 'empty' | 'history';
/**
 * 개발 빌드 전용 '이 기기 안의 코치'(2026-12-08 대화 화면 검수) — 진짜 대화 화면 · 목록 · 메뉴 · 기록 띠 · 보내기 · 실패가 그대로 돌고,
 * 서버 대신 이 기기 메모리의 시험 대화(coach/chat-fixture-local.ts)가 답한다. 공유 DB · AI 를 부르지 않는다.
 * local: 대화 여러 개(긴 제목 · 기록 대화) · local-empty: 대화 없음 · local-consent: 동의 전 · local-limit: 남은 마디 1
 * local-save-fail: local 과 같고, 코치 설정의 첫 저장만 신호 끊김처럼 실패한다(다시 시도는 된다 — 2026-12-09 내 코치 확인용)
 * local-stale-main: local 과 같고, 메인에 처음 보낼 때 다른 기기에서 AI 를 껐다 켠 것처럼 메인이 새 번호가 된다(R2)
 * local-many: 오래된 메인 + 더 새 주제 대화 205개(R2 — 목록 상한 200 안에 메인 자리)
 * local-legacy: local 과 같고, 김강단 코치 + 예전 판의 강한 표현(거친 코칭 경고 확인 전 — 2026-12-11 '다시 확인' 줄)
 * local-tough: local 과 같고, 김강단 코치 거친 코칭을 확인했고 시간 알림이 켜져 있다(다른 시간대 · 거친 잠금 화면 문구를 고를 수 있음)
 */
export type CoachLocal = 'local' | 'local-empty' | 'local-consent' | 'local-limit' | 'local-save-fail' | 'local-stale-main' | 'local-many' | 'local-legacy' | 'local-tough';
const LOCALS: readonly string[] = ['local', 'local-empty', 'local-consent', 'local-limit', 'local-save-fail', 'local-stale-main', 'local-many', 'local-legacy', 'local-tough'];

const dev = () => typeof __DEV__ !== 'undefined' && __DEV__;
export const coachFixtureOf = (param: string | undefined): CoachFixture | null => (dev() && (param === 'empty' || param === 'history') ? param : null);
export const coachLocalOf = (param: string | undefined): CoachLocal | null => (dev() && param && LOCALS.includes(param) ? (param as CoachLocal) : null);

/** 시험 동의 글(2026-12-11) — 서버처럼 요청 언어로. 한국어는 앱 문구 규칙(격식체). 이 기기 코치(chat-fixture-local.ts)도 같은 글 */
const FIXTURE_CONSENT: Record<CoachLocale, Omit<CoachAiConsentCopy, 'version'>> = {
  ko: {
    title: 'AI 코치 대화 · 국외 이전 동의(시험)',
    to: '시험용 — 이 기기 안의 코치(서버로 보내지 않습니다)',
    when: '보내기를 누를 때',
    items: '적은 글',
    notSent: '이름 · 연락처',
    purpose: '시험 대화',
    retention: '앱을 끄면 사라집니다.',
    refusal: '동의하지 않으면 AI 대화를 쓸 수 없습니다.',
  },
  en: {
    title: 'AI coach chat · cross-border transfer consent (test)',
    to: 'Test only — the coach on this device (nothing is sent to a server)',
    when: 'When you tap Send',
    items: 'What you type',
    notSent: 'Name · contact details',
    purpose: 'Test chat',
    retention: 'Cleared when the app closes.',
    refusal: 'Without consent, AI chat isn’t available.',
  },
  ja: {
    title: 'AIコーチとの会話 · 国外移転への同意(テスト)',
    to: 'テスト用 — この端末内のコーチ(サーバーには送信しません)',
    when: '送信を押したとき',
    items: '入力した文',
    notSent: '名前 · 連絡先',
    purpose: 'テスト会話',
    retention: 'アプリを閉じると消えます。',
    refusal: '同意しない場合、AIとの会話は使えません。',
  },
};
export const fixtureConsent = (locale: CoachLocale, version = 'fixture'): CoachAiConsentCopy => ({ version, ...(FIXTURE_CONSENT[locale] ?? FIXTURE_CONSENT.ko) });

const msg = (id: string, role: 'user' | 'coach', text: string): CoachChatData['messages'][number] =>
  ({ id, role, text, adjusts: [], goal: null, act: null, cards: [] }) as CoachChatData['messages'][number];

export function coachFixtureChat(kind: CoachFixture, locale: CoachLocale = 'ko'): CoachChatData {
  const messages =
    kind === 'empty'
      ? []
      : [
          msg('fx-1', 'user', '이번 주 불펜은 두 번만 할래'),
          msg('fx-2', 'coach', '좋아요. 화요일과 금요일에 불펜을 두고, 사이 날은 가볍게 회복 운동으로 둘게요. 바꾸고 싶으면 말해 주세요.'),
          msg('fx-3', 'user', '목요일 불펜에서 착지 균형 신경 써 볼게'),
          msg('fx-4', 'coach', '착지할 때 앞발 안쪽으로 무게가 실리는지만 봐 주세요. 끝나고 어땠는지 한 줄 남겨 주면 다음 주에 이어서 볼게요.'),
          msg('fx-5', 'user', '요즘 나 어때?'),
          msg('fx-6', 'coach', '이번 주 투구 수는 지난주와 비슷하고, 체크인 컨디션은 조금 올랐어요. 지금 흐름이면 일정대로 가도 좋아요.'),
        ];
  return { ok: true, consented: true, consent: fixtureConsent(locale), block: null, left: 20, resetAt: null, blockWhy: null, messages, unreadIds: [], nudges: true } as CoachChatData;
}

/*
 * 개발 빌드에서 한 번 시험 대화로 열면(딥링크) 그 뒤 S 로 여는 코치도 같은 시험 대화로 연다(2026-12-07 R4 — S 에서 자라는 창을 서버 없이 시험).
 * 실제 앱에서는 늘 null 이라 아무것도 바뀌지 않는다
 */
let stickyFixture: CoachFixture | CoachLocal | null = null;
const localResets = new Set<(f: CoachLocal) => void>();
/** 다른 시험으로 바꿀 때만 이 기기 코치를 처음 상태로(S 로 다시 열면 그대로 이어진다) */
export const onCoachLocalReset = (f: (scene: CoachLocal) => void): (() => void) => {
  localResets.add(f);
  return () => localResets.delete(f);
};
export const rememberCoachFixture = (f: CoachFixture | CoachLocal | null): void => {
  if (!f || f === stickyFixture) return;
  stickyFixture = f;
  /* 화면이 그리는 중(useState 초기값)에 불려도 다른 화면 상태를 그 자리에서 바꾸지 않게 그리기가 끝난 뒤에 알린다 —
     이 기기 코치의 응답은 모두 잠깐 기다린 뒤 상태를 읽어(chat-fixture-local wait) 첫 불러오기도 새 장면을 본다 */
  if (LOCALS.includes(f)) {
    const scene = f as CoachLocal;
    queueMicrotask(() => {
      if (stickyFixture === scene) localResets.forEach((r) => r(scene));
    });
  }
};
export const devCoachFixture = (): CoachFixture | CoachLocal | null => (dev() ? stickyFixture : null);
/** 지금 이 기기 코치로 도나(개발 빌드에서 local 시험을 연 뒤) */
export const devCoachLocal = (): CoachLocal | null => {
  const f = devCoachFixture();
  return f && LOCALS.includes(f) ? (f as CoachLocal) : null;
};

/** 시험 대화에서 보낸 글의 답 — 화면 안에서만(앱 언어로, 한국어는 격식체) */
export function coachFixtureReply(said: string, locale: CoachLocale = 'ko'): string {
  const quote = said.slice(0, 40);
  if (locale === 'en') return `This is a test chat. Received "${quote}". In the real app, your coach replies here.`;
  if (locale === 'ja') return `テスト会話です。「${quote}」を受け取りました。実際のアプリではここにコーチが返信します。`;
  return `시험 대화입니다. "${quote}" 잘 받았습니다. 실제 앱에서는 코치가 여기에 답합니다.`;
}
