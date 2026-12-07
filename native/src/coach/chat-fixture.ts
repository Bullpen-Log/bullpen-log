import type { CoachChatData } from './chat-cache';

/**
 * 개발 빌드 전용 시험 대화(2026-12-07 R3 시뮬레이터 확인용) — `sinker://coach-chat?fixture=empty|history`. 서버를 부르지 않고(읽기 · 보내기 · 읽음 · 동의
 * 모두), 보내면 화면 안에서만 정해 둔 답 한 줄이 붙는다(돈이 드는 AI 를 부르지 않는다). __DEV__ 가 아니면 무시한다 — 실제 앱에서는 이 길이 없다.
 */
export type CoachFixture = 'empty' | 'history';

export const coachFixtureOf = (param: string | undefined): CoachFixture | null =>
  typeof __DEV__ !== 'undefined' && __DEV__ && (param === 'empty' || param === 'history') ? param : null;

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
let stickyFixture: CoachFixture | null = null;
export const rememberCoachFixture = (f: CoachFixture | null): void => {
  if (f) stickyFixture = f;
};
export const devCoachFixture = (): CoachFixture | null => (typeof __DEV__ !== 'undefined' && __DEV__ ? stickyFixture : null);

/** 시험 대화에서 보낸 글의 답 — 화면 안에서만 */
export const coachFixtureReply = (said: string): string => `시험 대화예요. "${said.slice(0, 40)}" 잘 받았어요. 실제 앱에서는 코치가 여기에 답해요.`;
