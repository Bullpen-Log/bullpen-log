import { lessonIssue, type LessonElementKey, type LessonIssueId } from '@/lib/mechanics/lesson-issues';
import {
  EMPTY_CONDITIONS,
  eligibleDrill,
  matchLesson,
  type ConditionKey,
  type LessonConditions,
  type LessonHold,
  type LessonLevel,
  type LessonLibraryRow,
  type LessonPick,
  type LessonResult,
  type LessonTarget,
} from '@/lib/mechanics/lesson-match';
import { LESSON_HISTORY_MAX, LESSON_HOLD_TEXT, matchReply, type LessonAnswer, type LessonLine } from '@/lib/mechanics/lesson-turn';
import { lectureOfDrill, lectureOfTarget, type LectureKey } from '~/pitch/lesson/course';

/**
 * 레슨 화면의 상태(PITCH-FOUR-02-R1 4 · 6절) — 직접 고르기와 대화가 같은 고민 · 조건 하나를 바꾼다. 순수 파일(scripts/native-pitch-four-selftest.mts).
 *
 * 추천은 상태에 담지 않는다. 그릴 때마다 같은 규칙(lib/mechanics/lesson-match.ts)으로 지금 볼 수 있는 드릴에서 고른다(lessonScreen) — 서버 답에
 * 든 목록 · 드릴도 여기서 자격을 다시 본다. 답은 요청 번호가 맞을 때만 받는다: 그새 고민이나 조건을 직접 바꿨거나 계정이 바뀌었으면 버린다.
 *
 * 강의 과정(PITCH-LESSON-01): 추천 · 드릴 답의 코치 말에는 그 답을 여는 강의(about)를 붙인다. 강의를 마치기 전에는 화면 · 다음 질문의 앞말에
 * 싣지 않는다(gate.ts lineShown · lessonHistory). 강의에 이어지지 않은 드릴 답은 'none' — 되묻기 전에는 싣지 않는다.
 */
export type LessonTalkLine = LessonLine & { about?: LectureKey | 'none' };
export type LessonMode = 'issue' | 'element';
export type LessonState = {
  mode: LessonMode;
  /** 고민 더보기 */
  more: boolean;
  target: LessonTarget | null;
  conditions: LessonConditions;
  /** 이 레슨에서 주고받은 말(이 폰에만, 다시 선택하면 비운다) */
  lines: LessonTalkLine[];
  pending: { requestId: string; text: string } | null;
  /** 마지막 답의 한 줄 — 추천 답(match)은 화면에 이미 있는 말(이유 · 켠 조건)이라 두지 않는다 */
  note: string | null;
  options: LessonIssueId[];
  /** 대화가 짚은 드릴 */
  focus: string | null;
  /** 아프다고 말했다 — '다시 선택'을 누를 때까지 추천하지 않는다(다른 고민을 누르거나 이어 물어도) */
  stopped: boolean;
  /** 답을 못 받았다 — retry 는 다시 보낼 글, to 는 풀 수 있는 화면 */
  problem: { text: string; retry: string | null; to: string | null } | null;
};
export const EMPTY_LESSON: LessonState = {
  mode: 'issue',
  more: false,
  target: null,
  conditions: EMPTY_CONDITIONS,
  lines: [],
  pending: null,
  note: null,
  options: [],
  focus: null,
  stopped: false,
  problem: null,
};

/** 화면의 조건 칩 — 켜고 끄기만(대화로 고른 '밴드만' · 난이도는 칩을 누르면 풀린다) */
export type LessonEvent =
  | { type: 'mode'; mode: LessonMode }
  | { type: 'more'; on: boolean }
  | { type: 'pick'; target: LessonTarget }
  | { type: 'toggle'; key: ConditionKey }
  | { type: 'relax'; keys: readonly ConditionKey[] }
  /** 다시 선택 — 고민 · 조건 · 주고받은 말을 비우고 목록으로 */
  | { type: 'clear' }
  | { type: 'ask'; requestId: string; text: string }
  | { type: 'reply'; requestId: string; answer: LessonAnswer; left: number | null }
  | { type: 'fail'; requestId: string; text: string; retry: boolean; to?: string | null }
  | { type: 'cancel' }
  | { type: 'reset' };

const ON: LessonConditions = { noBall: true, tools: [], noThrow: true, tight: true, level: null };
const flip = (c: LessonConditions, key: ConditionKey): LessonConditions => ({ ...c, [key]: c[key] === EMPTY_CONDITIONS[key] ? ON[key] : EMPTY_CONDITIONS[key] });
/** 손으로 바꾸면 받고 있던 답과 지난 답의 말은 더 이상 이 화면의 것이 아니다 */
const byHand = (s: LessonState): LessonState => ({ ...s, pending: null, note: null, options: [], focus: null, problem: null, lines: dropOpen(s) });
/** 답을 못 받은 마지막 말은 뺀다 */
const dropOpen = (s: LessonState) => (s.pending ? s.lines.slice(0, -1) : s.lines);
/** 이 답을 여는 강의 — 추천 · 드릴 답만(되묻기 · 레슨 밖 · 통증은 잠그지 않는다) */
export function answerLecture(a: LessonAnswer): LectureKey | 'none' | null {
  if (a.kind !== 'match' && a.kind !== 'drill') return null;
  const t = a.state.target;
  if (t) return lectureOfTarget(t) ?? 'none';
  return a.kind === 'drill' ? (lectureOfDrill(a.drill) ?? 'none') : null;
}
const coachLine = (a: LessonAnswer): LessonTalkLine => {
  const about = answerLecture(a);
  return about ? { role: 'coach', text: a.reply, about } : { role: 'coach', text: a.reply };
};

export function lessonReduce(s: LessonState, e: LessonEvent): LessonState {
  switch (e.type) {
    case 'mode':
      return s.mode === e.mode ? s : { ...s, mode: e.mode };
    case 'more':
      return { ...s, more: e.on };
    case 'pick':
      return { ...byHand(s), target: e.target, note: s.stopped ? s.note : null };
    case 'toggle':
      return { ...byHand(s), conditions: flip(s.conditions, e.key), note: s.stopped ? s.note : null };
    case 'relax':
      return { ...byHand(s), conditions: e.keys.reduce((c, key) => ({ ...c, [key]: EMPTY_CONDITIONS[key] }), s.conditions), note: s.stopped ? s.note : null };
    case 'clear':
      return { ...EMPTY_LESSON, mode: s.mode, more: s.more };
    case 'ask': {
      const text = e.text.trim();
      if (!text || s.pending) return s;
      return { ...s, pending: { requestId: e.requestId, text }, problem: null, lines: [...s.lines, { role: 'user', text }] };
    }
    case 'reply': {
      if (s.pending?.requestId !== e.requestId) return s;
      const a = e.answer;
      /* 통증을 말한 흐름은 다시 선택할 때까지 멈춘 채다 — 이어진 말의 추천 · 드릴 설명을 받지 않는다 */
      if (s.stopped) return { ...s, pending: null, problem: null, lines: s.note ? [...s.lines, { role: 'coach', text: s.note }] : s.lines };
      const base: LessonState = { ...s, pending: null, problem: null, note: (a.kind !== 'match' && a.reply) || null, options: [], focus: null, lines: a.reply ? [...s.lines, coachLine(a)] : s.lines };
      if (a.kind === 'scope') return { ...base, options: s.options, focus: s.focus };
      if (a.kind === 'pain') return { ...base, stopped: true };
      const next = { ...base, target: a.state.target, conditions: a.state.conditions };
      if (a.kind === 'clarify') return { ...next, options: a.options };
      return a.kind === 'drill' ? { ...next, focus: a.drill } : next;
    }
    case 'fail':
      if (s.pending?.requestId !== e.requestId) return s;
      return { ...s, pending: null, lines: dropOpen(s), problem: { text: e.text, retry: e.retry ? s.pending.text : null, to: e.to ?? null } };
    case 'cancel':
      return { ...s, pending: null, lines: dropOpen(s) };
    case 'reset':
      return EMPTY_LESSON;
  }
}

/**
 * 다음 질문에 붙일 앞말 — 역할 · 글만. open 을 주면 아직 마치지 않은 강의 뒤의 코치 말과 강의에 이어지지 않은 드릴 답('none')은 싣지 않는다
 * (잠긴 답을 앞말로 다시 보내지 않게). 주지 않으면 예전 그대로 모두.
 */
export const lessonHistory = (s: LessonState, open?: (key: LectureKey) => boolean): LessonLine[] =>
  s.lines
    .filter((l) => !open || !l.about || (l.about !== 'none' && open(l.about)))
    .slice(-LESSON_HISTORY_MAX)
    .map(({ role, text }) => ({ role, text }));

export type LessonRoomView = { library: readonly LessonLibraryRow[]; hold: LessonHold | null; cap: LessonLevel | null };
export type LessonScreenView = {
  result: LessonResult | null;
  picks: LessonPick[];
  element: LessonElementKey | null;
  /** 한 줄 — 멈춘 까닭 · 되묻기 · 레슨 밖 · 드릴 설명 · 비었거나 줄인 까닭. 화면에 이미 있는 이유 · 켠 조건은 되풀이하지 않는다 */
  note: string | null;
  /** 답이 왔을 때 화면 읽기가 말할 한 줄 */
  said: string | null;
  options: LessonIssueId[];
  drill: { id: string; title: string } | null;
};
/** 띄어쓰기 · 문장부호를 뺀 글 */
const plain = (text: string) => text.normalize('NFC').replace(/[\s.,!?~·…]+/g, '');
/** 보여 줄 마지막 질문(고른 고민과 같은 글이면 제목이 대신한다 — 답을 기다리는 동안은 늘 보인다)과 접어 둔 앞 질문 수 */
export function lessonTalk(s: LessonState): { question: string | null; earlier: number } {
  const asked = s.lines.filter((l) => l.role === 'user');
  const last = asked.at(-1)?.text ?? null;
  const issue = s.target?.kind === 'issue' ? (lessonIssue(s.target.id)?.text ?? '') : '';
  return { question: last && (s.pending || plain(last) !== plain(issue)) ? last : null, earlier: Math.max(0, asked.length - 1) };
}
/** 지금 그릴 것 — 통증이면(체크인이든 말이든) 추천과 드릴 설명을 모두 뺀다 */
export function lessonScreen(s: LessonState, room: LessonRoomView): LessonScreenView {
  const result = s.target ? matchLesson(s.target, s.conditions, room.library, room) : null;
  const held = room.hold === 'pain' || room.hold === 'painUnknown';
  const base = { result, element: result?.element ?? null, options: s.options };
  if (held || s.stopped) {
    const note = s.stopped ? s.note : LESSON_HOLD_TEXT[room.hold!];
    return { ...base, picks: [], options: [], note, said: note, drill: null };
  }
  const d = s.focus ? eligibleDrill(s.focus, s.conditions, room.library, room) : null;
  const words = result ? matchReply(result, s.conditions) : null;
  const note = (s.focus && !d ? null : s.note) ?? (result && (result.status === 'empty' || result.hold === 'armSpent') ? words : null);
  return {
    ...base,
    picks: result?.picks ?? [],
    note,
    said: note ?? words,
    drill: d ? { id: d.id, title: d.title } : null,
  };
}
