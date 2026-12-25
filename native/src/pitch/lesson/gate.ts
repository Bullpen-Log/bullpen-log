import { LESSON_ISSUES, type LessonIssueId } from '@/lib/mechanics/lesson-issues';
import { eligibleDrill, type LessonTarget } from '@/lib/mechanics/lesson-match';
import { LESSON_HOLD_TEXT, LESSON_PAIN_TEXT, LESSON_SCOPE_TEXT } from '@/lib/mechanics/lesson-turn';
import { LECTURE_PRACTICE, gateWhy, lectureLabel, lectureOf, lectureOfDrill, lectureOfTarget, type Lecture, type LectureKey } from '~/pitch/lesson/course';
import { lessonScreen, type LessonRoomView, type LessonScreenView, type LessonState, type LessonTalkLine } from '~/pitch/lesson/state';

/**
 * 질문 하나 = 먼저 볼 강의 하나(PITCH-LESSON-01 R1) — 화면 · 앞말 · 연습 칸이 같은 판정을 쓴다. 순수 파일(시험 scripts/native-pitch-course-selftest.mts).
 *
 * - 질문의 강의를 마치기 전에는 추천 · 드릴 설명 · 결과 · 연습 · 동작 자세히를 보이지 않고, 질문과 그 강의 하나 · 까닭 한 줄만 보인다
 *   (풀이가 아닌 말 — 되묻는 물음과 그 보기, 레슨 밖이라는 한 줄 — 은 그대로 남긴다).
 *   마치면 같은 질문 · 조건 그대로 지금 자격(오늘 몸 상태 · 수준 · 장비 · 영상)으로 다시 고른다 — 다시 묻거나 보내지 않는다.
 * - 안전이 먼저: 오늘 통증 · 통증 확인 전 · 아프다는 말이면 멈춤을 그대로 보이고 강의 안내를 얹지 않는다. 강의를 봐도 멈춤은 풀리지 않는다.
 *   거꾸로 멈춤이 잠금을 풀지도 않는다 — 통증인 날에도 강의를 마치기 전의 이유 · 동작 자세히는 감춘 채다(resultFace).
 * - 진도를 아직 못 읽었으면 기다린다(waiting) — 저절로 열지 않는다. 못 읽은 채 끝났으면(failed) 그렇게 말하고 다시 읽게 한다(waitingFace).
 * - 고민 없이 드릴만 물었는데 그 드릴이 어느 강의에도 이어지지 않으면 먼저 되묻는다(clarify).
 * - 강의 판정은 방(오늘 몸 상태 · 드릴 목록)과 따로 선다 — 방을 못 읽었다고 잠금이 풀리지 않는다. 방을 못 읽은 동안에도 방과 상관없는 말
 *   (멈춤 · 레슨 밖 · 되묻기 · 강의 안내)은 보인다(bareScreen).
 * - 약속은 지킬 수 있을 때만: 드릴이 없는 강의 · 오늘은 맞는 드릴이 없는 강의에 '끝까지 보면 드릴을 볼 수 있다'고 하지 않는다(practiceOf).
 * 이것은 배움의 규칙이다. 서버 권한 · 드릴 영상 · 3D 처방 · 프로그램 · 기록의 접근은 그대로다.
 */
/** failed — 진도를 못 읽었다(기다려도 오지 않는다, 다시 읽어야 한다) */
export type CourseGateInput = { ready: boolean; failed?: boolean; done: (key: LectureKey) => boolean };
export type LessonGate =
  | { kind: 'open' }
  | { kind: 'waiting' }
  | { kind: 'clarify'; options: LessonIssueId[] }
  | { kind: 'locked'; lecture: Lecture; why: string };
export type GatedScreenView = LessonScreenView & { gate: LessonGate };
/** 한 줄과, 있으면 그 밑 단추의 이름(없으면 기다리는 중) */
export type LessonFace = { text: string; retry: string | null };

const OPEN: LessonGate = { kind: 'open' };
const CLARIFY_OPTIONS: LessonIssueId[] = LESSON_ISSUES.filter((x) => x.common)
  .slice(0, 3)
  .map((x) => x.id);
const RELOAD = '다시 불러오기';
export const LESSON_CLARIFY_TEXT = '어떤 고민에 가까운가요?';
export const LESSON_WAITING_TEXT = '강의 진도를 확인하고 있어요.';
export const LESSON_UNREAD_TEXT = '강의 진도를 불러오지 못했어요.';
/** 강의의 드릴 칸 — 아직 안 봤다 · 봤지만 진도에 못 남겼다 · 드릴 목록을 기다린다 · 못 읽었다 · 이어 둔 드릴이 없다 · 지금 맞는 드릴이 없다 · 오늘은 팔을 쉰다 */
export const PRACTICE_LOCKED_TEXT = '끝까지 보면 이 강의의 드릴을 볼 수 있어요.';
export const PRACTICE_UNSAVED_TEXT = '방금 본 기록이 남으면 이 강의의 드릴을 볼 수 있어요.';
export const PRACTICE_LOADING_TEXT = '드릴 목록을 불러오는 중이에요.';
export const PRACTICE_UNREAD_TEXT = '드릴 목록을 불러오지 못했어요.';
export const PRACTICE_MISSING_TEXT = '이 강의에 맞는 드릴은 아직 고르는 중이에요.';
export const PRACTICE_EMPTY_TEXT = '이 강의의 드릴 가운데 지금 조건에 맞는 것이 없어요.';
export const PRACTICE_REST_TEXT = '오늘 팔을 많이 써서 이 강의의 드릴은 쉬어요.';
/** 이름으로 물은 드릴이 지금은 볼 수 없는 드릴이다 — 팔을 많이 쓴 날이라 빠졌으면 그 까닭을 말한다 */
export const ASKED_GONE_TEXT = '물어본 드릴은 지금 볼 수 없어요.';
export const ASKED_REST_TEXT = '오늘 팔을 많이 써서 물어본 드릴은 쉬어요.';
/** 잠긴 질문에서 화면 읽기가 말할 한 줄 */
export const gateSaid = (l: Lecture) => `${lectureLabel(l)} 강의를 먼저 보면 이 질문의 드릴을 볼 수 있어요.`;

/** 지금 질문을 여는 강의 — 질문이 없으면 null, 강의에 이어지지 않는 드릴 답이면 'none' */
export function lessonGateKey(s: Pick<LessonState, 'target' | 'focus'>): LectureKey | 'none' | null {
  if (s.target) return lectureOfTarget(s.target) ?? 'none';
  if (s.focus) return lectureOfDrill(s.focus) ?? 'none';
  return null;
}

export function lessonGate(s: LessonState, course: CourseGateInput): LessonGate {
  const key = lessonGateKey(s);
  if (key === null) return OPEN;
  if (key === 'none') return { kind: 'clarify', options: CLARIFY_OPTIONS };
  if (!course.ready) return { kind: 'waiting' };
  if (course.done(key)) return OPEN;
  return { kind: 'locked', lecture: lectureOf(key), why: gateWhy(s.target) };
}

/** 진도를 기다리는 자리에 보일 것 — 읽는 중이면 기다리는 한 줄, 못 읽었으면 그렇게 말하고 다시 불러오게 한다. 끝나지 않는 돌개를 두지 않는다 */
export const waitingFace = (course: Pick<CourseGateInput, 'failed'>): LessonFace =>
  course.failed ? { text: LESSON_UNREAD_TEXT, retry: RELOAD } : { text: LESSON_WAITING_TEXT, retry: null };

/** 드릴 목록(방)을 기다리는 자리에 보일 것 — 읽는 중이면 기다리는 한 줄, 못 읽었으면 그렇게 말하고 다시 불러오게 한다 */
export const roomFace = (failed: boolean): LessonFace => (failed ? { text: PRACTICE_UNREAD_TEXT, retry: RELOAD } : { text: PRACTICE_LOADING_TEXT, retry: null });

/** 팔을 많이 쓴 날이라서 빠진 드릴인가 — 그 멈춤만 없으면 지금 조건 · 수준 · 영상으로는 볼 수 있다 */
const restsToday = (id: string, s: Pick<LessonState, 'conditions'>, room: LessonRoomView): boolean =>
  room.hold === 'armSpent' && eligibleDrill(id, s.conditions, room.library, { ...room, hold: null }) !== null;

/** 아프다고 말한 흐름의 한 줄 — 방(드릴 목록)을 못 읽었어도 남는다. 멈추지 않았으면 null */
export const stopLine = (s: Pick<LessonState, 'stopped' | 'note'>): string | null => (s.stopped ? (s.note ?? LESSON_PAIN_TEXT) : null);

/**
 * 드릴 이야기를 쉬는가 — 아프다는 말 · 오늘 통증 · 통증 확인 전. 방을 아직 못 읽었으면(오늘 몸 상태를 모르면) 쉰다고 본다:
 * 어제 받아 둔 몸 상태로는 드릴을 말하지 않는다. 팔을 많이 쓴 날(armSpent)은 멈춤이 아니다.
 */
export const painHeld = (s: Pick<LessonState, 'stopped'>, room: Pick<LessonRoomView, 'hold'> | null): boolean =>
  s.stopped || room === null || room.hold === 'pain' || room.hold === 'painUnknown';

/** 지금 그릴 것 — lessonScreen 위에 강의 판정을 얹는다. 잠긴 동안은 고른 결과 · 드릴 · 설명을 아예 넘기지 않는다 */
export function gatedScreen(s: LessonState, room: LessonRoomView, course: CourseGateInput): GatedScreenView {
  const base = lessonScreen(s, room);
  if (painHeld(s, room)) return { ...base, gate: OPEN };
  const gate = lessonGate(s, course);
  /* 레슨 밖이라는 한 줄은 풀이가 아니니 늘 남긴다(되묻는 글 · 강의 안내 · 사라진 드릴이 덮지 않는다) */
  const scope = s.note === LESSON_SCOPE_TEXT ? s.note : null;
  if (gate.kind === 'open') {
    if (!s.focus || base.drill) return { ...base, gate };
    /*
     * 이름으로 물은 드릴이 지금은 볼 수 없는 드릴이다(팔을 많이 쓴 날 · 조건 · 수준 · 영상) — lessonScreen 은 그 드릴의 설명을 뺀다. 드릴만 물은
     * 질문이면 화면에 아무것도 남지 않으니 그렇게 말한다(강의를 보면 볼 수 있다고 했었다). 고른 질문이 있으면 그 질문의 추천 · 까닭이 그대로 보인다.
     */
    const note = scope ?? (s.target ? null : restsToday(s.focus, s, room) ? ASKED_REST_TEXT : ASKED_GONE_TEXT);
    return note ? { ...base, note, said: note, gate } : { ...base, gate };
  }
  if (gate.kind === 'clarify') {
    const options = base.options.length ? base.options : gate.options;
    const note = scope ?? LESSON_CLARIFY_TEXT;
    return { ...base, result: null, picks: [], drill: null, options, note, said: note, gate };
  }
  /* 되물음이 와 있으면 그 물음 한 줄도 남긴다(보기 단추만 덩그러니 두지 않는다). 드릴 설명 · 추천 한 줄은 뺀다 */
  const note = scope ?? (base.options.length ? LESSON_CLARIFY_TEXT : null);
  const said = gate.kind === 'locked' ? gateSaid(gate.lecture) : waitingFace(course).text;
  return { ...base, result: null, picks: [], drill: null, note, said: note ?? said, gate };
}

/**
 * 방(오늘 몸 상태 · 드릴 목록)을 못 읽었을 때 보일 것(R2) — 방 없이도 참인 것만: 아프다는 말의 멈춤, 레슨 밖이라는 한 줄, 되묻는 물음과 그 보기,
 * 강의 판정(잠김 · 진도 확인). 드릴 설명 · 추천은 자격을 모르니 싣지 않는다. 방이 있을 때의 gatedScreen 과 같은 글 · 같은 보기다.
 * needsRoom — 드릴을 이름으로 물었고 강의도 봤다: 방을 읽어야 그 드릴을 보일 수 있다(화면은 기다리는 줄 · 다시 불러오기를 둔다).
 */
export type BareView = { gate: LessonGate; note: string | null; said: string | null; options: LessonIssueId[]; needsRoom: boolean };
export function bareScreen(s: LessonState, course: CourseGateInput): BareView {
  const stop = stopLine(s);
  if (stop !== null) return { gate: OPEN, note: stop, said: stop, options: [], needsRoom: false };
  const gate = lessonGate(s, course);
  const scope = s.note === LESSON_SCOPE_TEXT ? s.note : null;
  if (gate.kind === 'clarify') {
    const note = scope ?? LESSON_CLARIFY_TEXT;
    return { gate, note, said: note, options: s.options.length ? s.options : gate.options, needsRoom: false };
  }
  if (gate.kind === 'open') {
    /* 짚은 드릴이 있으면 남은 한 줄은 그 드릴의 설명이다 — 방을 읽기 전에는 보이지 않는다 */
    const note = s.focus ? scope : s.note;
    return { gate, note, said: note, options: s.options, needsRoom: s.focus !== null };
  }
  const note = scope ?? (s.options.length ? LESSON_CLARIFY_TEXT : null);
  const said = gate.kind === 'locked' ? gateSaid(gate.lecture) : waitingFace(course).text;
  return { gate, note, said: note ?? said, options: s.options, needsRoom: false };
}

/** 고른 질문의 추천을 기다리는 자리의 글 — 결과 칸의 글과 화면 읽기가 같은 말을 한다 */
export const PICKS_UNREAD_TEXT = '추천 드릴을 불러오지 못했어요.';
export const PICKS_LOADING_TEXT = '추천 드릴을 불러오는 중이에요.';
/**
 * 방을 못 읽은 채 답이 왔을 때 화면 읽기가 말할 한 줄 — 강의는 봤는데 드릴 목록을 기다리는 자리(드릴만 물은 답 · 고른 질문의 추천)다.
 * 멈춤 · 레슨 밖 · 되묻기 · 강의 안내처럼 제 말이 있으면(bare.said) 그 말이 먼저고, 여기서는 null.
 */
export function roomWait(bare: BareView, s: Pick<LessonState, 'target'>, failed: boolean): string | null {
  if (bare.gate.kind !== 'open' || bare.said !== null) return null;
  if (s.target) return failed ? PICKS_UNREAD_TEXT : PICKS_LOADING_TEXT;
  return bare.needsRoom ? roomFace(failed).text : null;
}

/**
 * 고른 질문의 결과 칸이 보일 모습(R2) — 강의 판정은 방(view) · 통증과 따로 센다.
 * - quiet: 이 질문의 강의를 마치기 전 — 이유 한 줄 · 동작 자세히를 감춘다. 방을 못 읽었어도, 통증인 날에도 같다(멈춤이 잠금을 풀지 않는다).
 * - gate: 강의 안내(locked) · 진도 확인(waiting). 멈춘 날에는 얹지 않는다(null) — 멈춤만 보인다.
 * - held · note: 오늘 통증 · 통증 확인 전 · 아프다는 말과 그 한 줄. 아프다는 말은 방을 못 읽었어도 남는다.
 */
export type ResultFace = { held: boolean; quiet: boolean; gate: LessonGate | null; note: string | null };
export function resultFace(s: LessonState, view: Pick<GatedScreenView, 'result' | 'note'> | null, course: CourseGateInput): ResultFace {
  const lecture = lessonGate(s, course);
  const held = view?.result?.status === 'held' || s.stopped;
  return { held, quiet: lecture.kind !== 'open', gate: held ? null : lecture, note: held ? (view?.note ?? stopLine(s)) : null };
}

/**
 * 주고받은 말 가운데 보여도 되는 줄 — 마치지 않은 강의 뒤의 코치 말 · 강의에 이어지지 않은 드릴 답은 감춘다.
 * held(painHeld) — 멈춘 동안에는 강의를 봤어도 지난 추천 · 드릴 설명(about 이 붙은 줄)을 보이지 않는다. 멈춤 · 레슨 밖 · 되묻기의 말은 그대로 보인다.
 */
export const lineShown = (l: LessonTalkLine, course: CourseGateInput, held: boolean) => !l.about || (!held && l.about !== 'none' && course.ready && course.done(l.about));

/** 고민 줄 · 동작 줄의 조건 — 먼저 볼 강의와 마쳤는지. 진도를 읽기 전이면 말하지 않는다 */
export function presetNeed(target: LessonTarget, course: CourseGateInput): { lecture: Lecture; done: boolean } | null {
  if (!course.ready) return null;
  const key = lectureOfTarget(target);
  return key ? { lecture: lectureOf(key), done: course.done(key) } : null;
}

/**
 * 강의 뒤 연습 칸 — 통증이면 멈춤(강의를 보기 전에도), 마치기 전에는 잠김, 맞는 드릴이 없으면 그렇게. 드릴은 레슨과 같은 자격(eligibleDrill)으로 다시 본다.
 * 약속은 지킬 수 있을 때만 한다(R2): 이어 둔 드릴이 없는 강의는 보기 전에도 '아직 고르는 중'이고, 오늘 몸 상태 · 수준 · 조건으로 맞는 드릴이 없는 줄
 * 이미 알면 '끝까지 보면 볼 수 있다'고 하지 않고 그 까닭을 말한다(진도를 못 읽었을 때도 — '기록이 남으면 볼 수 있다'고 하지 않는다).
 * 방을 아직 못 읽었으면(room null) 알 수 없으니 잠김 한 줄까지만. 차례: 멈춤 → 드릴 없는 강의 → 오늘은 맞는 드릴이 없음 → 진도 → 아직 안 봄 → 방.
 * 잠김의 한 줄(note)은 까닭마다 다르다 — 아직 안 봤다 · 진도를 읽는 중 · 진도를 못 읽었다. 못 읽은 것(진도 · 드릴 목록)에는 다시 불러오기(retry)가 붙는다.
 * roomFailed — 드릴 목록을 못 읽었다(읽는 중과 가른다).
 */
export type Practice = { status: 'locked' | 'held' | 'missing' | 'empty' | 'ok'; ids: string[]; note: string | null; retry?: string };
export function practiceOf(
  key: LectureKey,
  state: Pick<LessonState, 'conditions' | 'stopped' | 'note'>,
  room: LessonRoomView | null,
  course: CourseGateInput,
  roomFailed = false
): Practice {
  if (state.stopped) return { status: 'held', ids: [], note: state.note ?? LESSON_PAIN_TEXT };
  if (room && (room.hold === 'pain' || room.hold === 'painUnknown')) return { status: 'held', ids: [], note: LESSON_HOLD_TEXT[room.hold] };
  const list = LECTURE_PRACTICE[key];
  if (!list.length) return { status: 'missing', ids: [], note: PRACTICE_MISSING_TEXT };
  const ids = room ? list.filter((p) => eligibleDrill(p.id, state.conditions, room.library, room)).map((p) => p.id) : [];
  if (room && !ids.length) return { status: 'empty', ids: [], note: list.some((p) => restsToday(p.id, state, room)) ? PRACTICE_REST_TEXT : PRACTICE_EMPTY_TEXT };
  if (!course.ready) return faced('locked', waitingFace(course));
  if (!course.done(key)) return { status: 'locked', ids: [], note: PRACTICE_LOCKED_TEXT };
  if (!room) return faced('empty', roomFace(roomFailed));
  return { status: 'ok', ids, note: room.hold === 'armSpent' ? LESSON_HOLD_TEXT.armSpent : null };
}
/** 기다리거나 못 읽은 자리의 연습 칸 — 다시 불러올 수 있을 때만 retry 칸을 둔다 */
const faced = (status: 'locked' | 'empty', face: LessonFace): Practice => ({ status, ids: [], note: face.text, ...(face.retry ? { retry: face.retry } : {}) });
/**
 * 연습 칸에 드릴 목록 대신 보일 한 줄 — 드릴이 열렸으면(ok) null(목록을 그린다).
 * unsaved: 끝까지 봤지만 진도에 아직 못 남겼다 — 그동안은 '끝까지 보면'이라고 하지 않는다.
 */
export const practiceText = (p: Practice, unsaved: boolean): string | null => (p.status === 'ok' ? null : p.status === 'locked' && unsaved ? PRACTICE_UNSAVED_TEXT : p.note);

/**
 * 끝까지 봤는데 이 재생을 진도에 남길 수 없을 때(누구의 재생인지 모르는 채 로그인 세대가 바뀜 — progress.ts writer) 한 줄. 기다리거나 다시 불러와도
 * 바뀌지 않으니 돌개도 단추도 없이 글만 둔다.
 */
export const LESSON_REFUSED_TEXT = '이 재생은 기록에 남길 수 없어요. 강의를 닫고 다시 봐 주세요.';
/** 본 기록이 이 폰에 아직 안 쓰였을 때(저장 공간이 가득 참 등 — progress.ts unwritten). 이 세션에서는 본 것으로 열려 있지만 앱을 끄면 사라진다 */
export const UNWRITTEN_FACE: LessonFace = { text: '강의를 본 기록을 이 폰에 저장하지 못했어요. 앱을 끄면 사라질 수 있어요.', retry: '다시 저장하기' };
/**
 * 강의를 끝까지 봤는데(seen) 진도에는 아직 없다(kept 아님) — 남기는 중인지, 진도를 다시 불러와야 하는지. 남았거나 아직 다 안 봤으면 null.
 * 이 줄이 있는 동안에는 '질문으로 돌아가기'를 권하지 않는다(질문이 아직 열리지 않는다). 진도를 읽었으면(ready) 말하지 않는다 — 읽힌 진도에는
 * 바로 남는다(재생이 곧 쓴다). 그 사이 한 장면에 '남지 않았어요'라고 했다가 거두지 않는다. 쓰고도 남지 않은 재생은 LESSON_REFUSED_TEXT.
 */
export function unsavedLine(seen: boolean, kept: boolean, status: 'idle' | 'loading' | 'ready' | 'failed'): LessonFace | null {
  if (!seen || kept || status === 'ready') return null;
  if (status === 'failed') return { text: `${LESSON_UNREAD_TEXT} 방금 본 기록은 아직 남지 않았어요.`, retry: RELOAD };
  return { text: '방금 본 기록을 남기고 있어요.', retry: null };
}

/**
 * 레슨 안에서 열 수 있는 드릴 상세(R2) — 지금 화면이 보여 주는 추천 · 짚은 드릴, 열어 둔 강의의 연습 드릴뿐이다. 화면(pane.tsx)은 이 집합에 없는
 * 드릴 상세를 열지 않고, 열려 있던 것도 닫는다. 잠긴 질문 · 진도를 읽는 중 · 멈춘 흐름에서는 view 가 드릴을 넘기지 않으니 비어 있다 —
 * 다른 길(앞서 연 상세 · 짚은 드릴 · 강의 연습)로 돌아 들어갈 수 없다. 레슨 밖의 드릴 영상 목록은 이 규칙과 상관없다.
 * 짚은 드릴은 대화가 이름으로 물은 드릴이다 — 고른 질문이 열려 있으면 그 질문의 추천 후보가 아니어도 그 질문의 강의로 열린다(고민 번호가 먼저,
 * R1 계약 6항). 이 드릴의 강의를 따로 물을지는 발주 쪽 결정으로 남겨 두었다(R2 납품서).
 */
export function openableDrills(view: Pick<GatedScreenView, 'picks' | 'drill'> | null, practice: Pick<Practice, 'ids'> | null): Set<string> {
  return new Set([...(view?.picks.map((p) => p.id) ?? []), ...(view?.drill ? [view.drill.id] : []), ...(practice?.ids ?? [])]);
}

/** 짚은 드릴 칸의 설명 — 드릴 설명만. 레슨 밖이라는 한 줄은 드릴 설명이 아니다(따로 한 줄로 보인다). 짚은 드릴이 없으면 null */
export const drillNote = (view: Pick<LessonScreenView, 'drill' | 'note'>): string | null => (view.drill && view.note !== LESSON_SCOPE_TEXT ? view.note : null);

/** 돌아갈 질문이 지금 보여 줄 것 — 고민 글 · 동작 이름(드릴만 물었으면 null), 추천 수, 짚은 드릴이 보이는지. 잠김 · 진도 확인 · 멈춤 · 방을 못 읽음이면 0 · false */
export type ReturnView = { title: string | null; picks: number; drill: boolean };
export const returnOf = (view: Pick<GatedScreenView, 'picks' | 'drill'> | null, title: string | null): ReturnView => ({ title, picks: view?.picks.length ?? 0, drill: Boolean(view?.drill) });

/**
 * 강의를 마친 순간 무엇이 열렸는지 한 줄(R2) — 돌아갈 질문(back)에 실제로 추천이 있으면 그 질문의 추천, 추천은 없고 짚은 드릴이 보이면 물어본 드릴,
 * 그 밖에는 이 강의와 함께 해 볼 드릴 수(아래 목록과 같은 수). 강의의 연습 목록으로 질문의 추천을 짐작하지 않는다 — 둘은 다른 목록이다.
 * 통증 · 통증 확인 전 · 아프다는 말(held), 맞는 드릴이 없음(missing · empty), 아직 진도에 없음(locked)이면 열렸다고 하지 않는다.
 */
export function completionLine(practice: Practice, back: ReturnView | null): string | null {
  if (back?.title && back.picks > 0) return `이제 ‘${back.title}’의 추천 드릴을 볼 수 있어요.`;
  if (back?.drill) return '이제 물어본 드릴을 볼 수 있어요.';
  return practice.status === 'ok' ? `함께 해 볼 드릴 ${practice.ids.length}개가 열렸어요.` : null;
}

/**
 * 마친 순간을 화면 읽기에 한 번(R2) — 강의를 마쳤다는 말, 열린 것 한 줄, 진도에 못 남겼다는 한 줄을 저마다 한 번씩만 말한다.
 * 열린 것 · 못 남긴 까닭은 마친 뒤에 올 수 있다(방 · 진도를 늦게 읽음) — 늦게 온 줄만 따로 말한다. 이미 마친 강의를 다시 열었으면(toldAt(true)) 말하지 않는다.
 * 못 남긴 까닭은 바뀔 수 있다(아직 못 읽음 → 이 재생은 남길 수 없음) — 말한 글을 기억해 까닭마다 한 번씩. true 면 어떤 까닭도 말하지 않는다.
 */
export type Told = { complete: boolean; opened: boolean; unsaved: boolean | string };
export const toldAt = (complete: boolean): Told => ({ complete, opened: complete, unsaved: complete });
export function completionSay(told: Told, title: string, now: { complete: boolean; opened: string | null; unsaved: string | null }): { told: Told; say: string | null } {
  if (!now.complete) return { told, say: null };
  const say = [told.complete ? null : `${title} 강의를 마쳤어요.`, told.opened ? null : now.opened, told.unsaved === true || told.unsaved === now.unsaved ? null : now.unsaved].filter(Boolean).join(' ');
  const next = { complete: true, opened: told.opened || now.opened !== null, unsaved: told.unsaved === true ? true : (now.unsaved ?? told.unsaved) };
  return { told: next.opened === told.opened && next.unsaved === told.unsaved && told.complete ? told : next, say: say || null };
}

/** 강의를 본 뒤 돌아갈 질문 — 이 폰 메모리에만(세션 하나). opens: 강의가 이 질문을 연다(열 때 아직 마치지 않았다) — 돌아오면 답의 맨 위부터 보인다 */
export type ReturnIntent = { lecture: LectureKey; target: LessonTarget | null; opens?: boolean };
/** 강의를 열 때 기억할 돌아갈 질문 — 지금 질문을 여는 강의가 아니면 null(기억을 바꾸지 않는다) */
export function returnIntentOf(s: Pick<LessonState, 'target' | 'focus'>, key: LectureKey, course: CourseGateInput): ReturnIntent | null {
  return lessonGateKey(s) === key ? { lecture: key, target: s.target, opens: !(course.ready && course.done(key)) } : null;
}
const sameTarget = (a: LessonTarget | null, b: LessonTarget | null) =>
  a === b || (a !== null && b !== null && (a.kind === 'issue' ? b.kind === 'issue' && a.id === b.id : b.kind === 'element' && a.key === b.key));
/** 돌아갈 질문이 지금 화면의 그 질문인가 — 그새 다른 질문을 했으면 돌려놓지 않는다(새 대화를 덮지 않는다) */
export function returnFits(intent: ReturnIntent | null, s: Pick<LessonState, 'target' | 'focus'>): boolean {
  return intent !== null && lessonGateKey(s) === intent.lecture && sameTarget(intent.target, s.target);
}
