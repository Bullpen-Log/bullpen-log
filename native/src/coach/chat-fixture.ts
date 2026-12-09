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
 */
export type CoachLocal = 'local' | 'local-empty' | 'local-consent' | 'local-limit' | 'local-save-fail' | 'local-stale-main' | 'local-many';
const LOCALS: readonly string[] = ['local', 'local-empty', 'local-consent', 'local-limit', 'local-save-fail', 'local-stale-main', 'local-many'];

const dev = () => typeof __DEV__ !== 'undefined' && __DEV__;
export const coachFixtureOf = (param: string | undefined): CoachFixture | null => (dev() && (param === 'empty' || param === 'history') ? param : null);
export const coachLocalOf = (param: string | undefined): CoachLocal | null => (dev() && param && LOCALS.includes(param) ? (param as CoachLocal) : null);

const CONSENT = {
  version: 'fixture',
  title: '시험 대화',
  to: '-',
  when: '-',
  items: '-',
  notSent: '-',
  purpose: '-',
  retention: '-',
  refusal: '-',
} as unknown as CoachChatData['consent'];

const msg = (id: string, role: 'user' | 'coach', text: string): CoachChatData['messages'][number] =>
  ({ id, role, text, adjusts: [], goal: null, act: null, cards: [] }) as CoachChatData['messages'][number];

export function coachFixtureChat(kind: CoachFixture): CoachChatData {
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
  return { ok: true, consented: true, consent: CONSENT, block: null, left: 20, messages, unreadIds: [], nudges: true } as CoachChatData;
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
  if (LOCALS.includes(f)) localResets.forEach((r) => r(f as CoachLocal));
};
export const devCoachFixture = (): CoachFixture | CoachLocal | null => (dev() ? stickyFixture : null);
/** 지금 이 기기 코치로 도나(개발 빌드에서 local 시험을 연 뒤) */
export const devCoachLocal = (): CoachLocal | null => {
  const f = devCoachFixture();
  return f && LOCALS.includes(f) ? (f as CoachLocal) : null;
};

/** 시험 대화에서 보낸 글의 답 — 화면 안에서만 */
export const coachFixtureReply = (said: string): string => `시험 대화예요. "${said.slice(0, 40)}" 잘 받았어요. 실제 앱에서는 코치가 여기에 답해요.`;
