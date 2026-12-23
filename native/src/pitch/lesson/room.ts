import type { LessonAnswer } from '@/lib/mechanics/lesson-turn';
import { EMPTY_LESSON, lessonHistory, lessonReduce, type LessonEvent, type LessonState } from '~/pitch/lesson/state';

/**
 * 레슨 질문 하나를 보내고 받는 차례(PITCH-FOUR-02-R1 6절) — 부르는 길(서버 · 계정 세대 · 시계)은 밖에서 준다(store.ts, 시험 scripts/native-pitch-four-selftest.mts).
 * 보내기를 누를 때만 부른다. 답은 같은 계정 · 같은 요청 번호 · 아직 기다리는 질문의 것일 때만 받는다: 그새 직접 고르거나, 화면이 거두거나, 계정이
 * 바뀌거나, 너무 늦었으면 버린다. 고른 고민 · 조건 · 이 레슨의 앞말만 싣는다(일반 코치 대화 · 기록 · 영상은 싣지 않는다).
 */
export type LessonReplyWire =
  | { ok: true; requestId: string; answer: LessonAnswer; left: number | null }
  | { ok: true; requestId: string; blocked: string; why: string; to: string | null }
  | { ok: false; to: string };
export type LessonAskWire = { requestId: string; text: string; state: Pick<LessonState, 'target' | 'conditions'>; history: LessonState['lines'] };
type Env = {
  ask: (a: LessonAskWire) => Promise<LessonReplyWire>;
  /** 계정 세대 — 보낼 때와 다르면 앞사람의 답 */
  epoch: () => number;
  newId: () => string;
  /** WAIT_MS 뒤에 부른다. 돌려주는 함수로 그만둔다 */
  later: (run: () => void) => () => void;
  /** 이용 조건으로 막혔다 — 화면이 이용 상태를 새로 읽는다 */
  onBlocked: () => void;
  /** 로그인이 풀렸다 */
  onClosed: (to: string) => void;
};
/** 다시 보내면 될 막힘(나머지는 이용 조건) */
const AGAIN = new Set(['outage', 'busy', 'bad']);
export const LESSON_LATE_TEXT = '답이 늦어지고 있어요. 다시 보내 주세요.';
export const LESSON_LOST_TEXT = '질문을 보내지 못했어요. 다시 보내 주세요.';

export function createLessonRoom(env: Env) {
  let state = EMPTY_LESSON;
  const subs = new Set<() => void>();
  const dispatch = (e: LessonEvent) => {
    const next = lessonReduce(state, e);
    if (next === state) return;
    state = next;
    subs.forEach((f) => f());
  };
  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || state.pending) return;
    const requestId = env.newId();
    const at = env.epoch();
    const args: LessonAskWire = { requestId, text, state: { target: state.target, conditions: state.conditions }, history: lessonHistory(state) };
    dispatch({ type: 'ask', requestId, text });
    const stop = env.later(() => dispatch({ type: 'fail', requestId, text: LESSON_LATE_TEXT, retry: true, to: null }));
    const mine = () => {
      stop();
      return at === env.epoch() && state.pending?.requestId === requestId;
    };
    env.ask(args).then(
      (r) => {
        if (!mine()) return;
        if (!r.ok) {
          dispatch({ type: 'cancel' });
          env.onClosed(r.to);
          return;
        }
        if (r.requestId !== requestId) return dispatch({ type: 'fail', requestId, text: LESSON_LOST_TEXT, retry: true, to: null });
        if ('answer' in r) return dispatch({ type: 'reply', requestId, answer: r.answer, left: r.left });
        const again = AGAIN.has(r.why);
        dispatch({ type: 'fail', requestId, text: r.blocked, retry: again, to: r.to });
        if (!again) env.onBlocked();
      },
      (e: unknown) => {
        if (mine()) dispatch({ type: 'fail', requestId, text: (e instanceof Error && e.message) || LESSON_LOST_TEXT, retry: true, to: null });
      }
    );
  };
  return {
    now: () => state,
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    dispatch,
    send,
    retry: () => {
      if (state.problem?.retry) send(state.problem.retry);
    },
    /** 로그아웃 · 계정 바뀜 */
    reset: () => dispatch({ type: 'reset' }),
  };
}
