import type { LessonAnswer, LessonLine } from '@/lib/mechanics/lesson-turn';
import type { LectureKey } from '~/pitch/lesson/course';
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
export type LessonAskWire = { requestId: string; text: string; state: Pick<LessonState, 'target' | 'conditions'>; history: LessonLine[] };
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
  /**
   * 이 계정이 이 강의를 마쳤나(PITCH-LESSON-01) — 마치지 않은 강의 뒤의 코치 말은 앞말에 싣지 않는다. 주지 않으면 예전처럼 모두 싣는다.
   * 배움의 규칙일 뿐 서버 권한이 아니다(서버 검사는 그대로).
   */
  open?: (key: LectureKey) => boolean;
};
/** 다시 보내면 될 막힘(나머지는 이용 조건) */
const AGAIN = new Set(['outage', 'busy', 'bad']);
/** 쓸 만큼 썼다는 막힘 — 지금 기다리는 질문이 마지막 자리 · 이달 예약을 쥐고 있어도 이렇게 읽힌다(서버는 답을 부르기 전에 자리를 잡는다) */
const USED_UP = new Set(['daily', 'budget']);
/**
 * 이용 상태를 새로 읽었더니 막혀 있다 — 기다리던 질문을 거둘 까닭인가. 동의를 거둠 · 나이 · 이용권 · 잠김 · 모르는 까닭이면 거둔다(늦게 온 답을 쓰지 않는다).
 * 한도(daily · budget)로는 거두지 않는다: 자리를 이미 받은 질문의 답은 값을 치른 것이고, 자리가 없었다면 서버가 거절해 그 까닭이 그대로 보인다.
 */
export const dropsPending = (ai: { ready: boolean; why?: string }): boolean => !ai.ready && !USED_UP.has(ai.why ?? '');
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
    const args: LessonAskWire = { requestId, text, state: { target: state.target, conditions: state.conditions }, history: lessonHistory(state, env.open) };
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
