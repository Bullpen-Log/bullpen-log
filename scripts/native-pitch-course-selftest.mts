/**
 * 투구 레슨 강의 과정(PITCH-LESSON-01 R1) — 질문 하나에 강의 하나, 21강 진도, 시청 구간 셈, 이 폰에만 두는 진도. 화면 없이 셈만.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-pitch-course-selftest.mts
 * DB · 네트워크 · AI · 영상 재생을 쓰지 않는다. 드릴 목록은 승인된 분류 표의 실제 ID 로 만든 시험 목록이다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SELECTOR_DRILLS } from '@/lib/mechanics/drill-selector-data';
import { isHeldDrill } from '@/lib/mechanics/hold';
import { FAULT_DRILLS } from '@/lib/mechanics/prescriptions';
import { LESSON_DRILL_NAMES, LESSON_ISSUES, type LessonElementKey, type LessonIssueId } from '@/lib/mechanics/lesson-issues';
import { EMPTY_CONDITIONS, eligibleDrill, matchLesson, type LessonConditions, type LessonLibraryRow, type LessonTarget } from '@/lib/mechanics/lesson-match';
import { EMPTY_READING, LESSON_HOLD_TEXT, LESSON_PAIN_TEXT, LESSON_SCOPE_TEXT, answerOf, type LessonAnswer } from '@/lib/mechanics/lesson-turn';
import {
  COURSE,
  COURSE_CHAPTERS,
  ELEMENT_LECTURE,
  ISSUE_LECTURE,
  LECTURE_PRACTICE,
  PRACTICE_MISSING,
  courseMedia,
  lectureLabel,
  lectureOf,
  lectureOfDrill,
  lectureOfTarget,
  recommendedNext,
  type LectureKey,
} from '~/pitch/lesson/course';
import { LESSON_DOCK, lessonKeyboardLift, lessonSpot } from '~/coach/dock-lesson';
import {
  LESSON_CLARIFY_TEXT,
  LESSON_REFUSED_TEXT,
  LESSON_UNREAD_TEXT,
  PRACTICE_EMPTY_TEXT,
  PRACTICE_LOADING_TEXT,
  PRACTICE_LOCKED_TEXT,
  PRACTICE_MISSING_TEXT,
  PRACTICE_REST_TEXT,
  PRACTICE_UNSAVED_TEXT,
  bareScreen,
  completionLine,
  completionSay,
  drillNote,
  gatedScreen,
  lessonGate,
  lessonGateKey,
  lineShown,
  openableDrills,
  painHeld,
  practiceOf,
  practiceText,
  presetNeed,
  resultFace,
  returnFits,
  returnIntentOf,
  returnOf,
  roomFace,
  roomWait,
  stopLine,
  toldAt,
  unsavedLine,
  waitingFace,
  type CourseGateInput,
  type Practice,
} from '~/pitch/lesson/gate';
import { COURSE_STORE_PREFIX, courseEntry, courseLine, createCourseStore, createSaver, lectureStateText, lectureStatus, seenCount } from '~/pitch/lesson/progress';
import { createLessonRoom, dropsPending, type LessonAskWire, type LessonReplyWire } from '~/pitch/lesson/room';
import { LESSON_FOOT, LESSON_SPACE, lessonEdge, lessonFieldHeight, lessonFootHeight, lessonSpace, playerEnd } from '~/pitch/lesson/space';
import { EMPTY_LESSON, answerLecture, lessonHistory, lessonReduce, type LessonEvent, type LessonState } from '~/pitch/lesson/state';
import { WATCH, startWatch, watchCoverage, watchGap, watchReduce, type WatchEvent, type WatchState } from '~/pitch/lesson/watch';

let passed = 0;
const test = (name: string, run: () => void) => {
  try {
    run();
    passed += 1;
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
};
const testA = async (name: string, run: () => Promise<void>) => {
  try {
    await run();
    passed += 1;
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
};

const pickable = SELECTOR_DRILLS.filter((d) => d.drill && !d.powerOnly && !d.deferred && !d.provisional && !isHeldDrill(d.id));
const LIB: LessonLibraryRow[] = pickable.map((d) => ({ id: d.id, playable: true }));
const ROOM = { library: LIB, hold: null, cap: null };
const byId = new Map(SELECTOR_DRILLS.map((d) => [d.id, d]));
const issue = (id: LessonIssueId): LessonTarget => ({ kind: 'issue', id });
const element = (key: LessonElementKey): LessonTarget => ({ kind: 'element', key });
const cond = (patch: Partial<LessonConditions>): LessonConditions => ({ ...EMPTY_CONDITIONS, ...patch });
const course = (...done: LectureKey[]): CourseGateInput => ({ ready: true, done: (k) => done.includes(k) });
const ALL = course(...COURSE.map((l) => l.key));
const NONE = course();
const at = (target: LessonTarget, conditions = EMPTY_CONDITIONS): LessonState => ({ ...EMPTY_LESSON, target, conditions });
const run = (...events: LessonEvent[]) => events.reduce(lessonReduce, EMPTY_LESSON);
const matched = (target: LessonTarget, conditions = EMPTY_CONDITIONS): LessonAnswer => ({
  kind: 'match',
  state: { target, conditions },
  result: matchLesson(target, conditions, LIB),
  reply: '골랐어요.',
});
const ask = (id: string, text: string): LessonEvent => ({ type: 'ask', requestId: id, text });
const reply = (id: string, answer: LessonAnswer): LessonEvent => ({ type: 'reply', requestId: id, answer, left: 5 });

/* ─────────────── 21강 ─────────────── */

const MANIFEST: [number, number, string, string, LessonElementKey][] = [
  [1, 1, '드리프트', 'drift', 'drift'],
  [2, 1, '코일', 'coil', 'separation'],
  [3, 2, '힙 힌지', 'hip-hinge', 'drop'],
  [4, 2, '드롭', 'drop', 'drop'],
  [5, 2, '드라이브', 'drive', 'drift'],
  [6, 3, '핸드브레이크', 'hand-break', 'throwing'],
  [7, 3, '다운스윙', 'downswing', 'throwing'],
  [8, 3, '스캡 리트랙션', 'scap-retraction', 'throwing'],
  [9, 3, '착지 때 팔 위치', 'arm-at-contact', 'throwing'],
  [10, 4, '앞발 착지', 'front-foot-contact', 'brake'],
  [11, 4, '골반 회전', 'pelvis-rotation', 'separation'],
  [12, 4, '힙숄더 세퍼레이션', 'hip-shoulder-separation', 'separation'],
  [13, 4, '블록', 'block', 'brake'],
  [14, 5, '몸통 회전', 'trunk-rotation', 'rotation'],
  [15, 5, '레이백', 'layback', 'throwing'],
  [16, 5, '암 스파이럴', 'arm-spiral', 'throwing'],
  [17, 5, '글러브 쪽 고정', 'glove-side', 'brake'],
  [18, 5, '팔 가속', 'arm-acceleration', 'throwing'],
  [19, 6, '암 슬롯', 'arm-slot', 'throwing'],
  [20, 6, '몸통 전방 기울기', 'forward-tilt', 'rotation'],
  [21, 6, '팔의 감속 궤적', 'arm-deceleration', 'throwing'],
];
const GATES: [LessonIssueId, LectureKey, number][] = [
  ['opens-early', 'hip-shoulder-separation', 12],
  ['stuck-at-leg-lift', 'drift', 1],
  ['front-knee-bends', 'block', 13],
  ['arm-late', 'arm-at-contact', 9],
  ['jumps-off-rubber', 'drop', 4],
  ['throws-with-arm', 'drift', 1],
  ['bends-at-waist', 'forward-tilt', 20],
  ['pushes-ball', 'arm-acceleration', 18],
  ['effort-not-speed', 'arm-acceleration', 18],
  ['velocity-stuck', 'drift', 1],
];

test('R1 21강 — 차례 · 장 · 제목 · 안정 키 · 찾기용 동작이 표와 같다', () => {
  assert.deepEqual(
    COURSE.map((l) => [l.order, l.chapter, l.title, l.key, l.area]),
    MANIFEST
  );
  assert.equal(new Set(COURSE.map((l) => l.key)).size, 21);
});
test('여섯 장은 2 · 3 · 4 · 4 · 5 · 3강, 기존 여섯 동작과 다른 이름이다', () => {
  assert.deepEqual(COURSE_CHAPTERS.map((c) => COURSE.filter((l) => l.chapter === c.no).length), [2, 3, 4, 4, 5, 3]);
  assert.deepEqual(COURSE_CHAPTERS.map((c) => c.title), ['이니셜 무브', '로딩 · 드라이브', '암 액션(착지 전)', '랜딩 · 골반 회전', '로테이션 · 엑셀러레이션', '릴리스 · 피니시']);
  assert.equal(lectureLabel(lectureOf('hip-shoulder-separation')), '12강 힙숄더 세퍼레이션');
});
test('고민 열 개는 안정 번호로 강의 하나에 이어진다(표 그대로)', () => {
  assert.deepEqual(Object.keys(ISSUE_LECTURE).sort(), LESSON_ISSUES.map((x) => x.id).sort());
  for (const [id, key, order] of GATES) {
    assert.equal(ISSUE_LECTURE[id], key, id);
    assert.equal(lectureOf(key).order, order, id);
    assert.equal(lectureOfTarget(issue(id)), key, id);
  }
});
test('동작만 고른 질문 — 드리프트 1 · 드롭 4 · 세퍼레이션 12 · 브레이크 13 · 로테이션 14 · 스로잉 9', () => {
  assert.deepEqual(ELEMENT_LECTURE, { drift: 'drift', drop: 'drop', separation: 'hip-shoulder-separation', brake: 'block', rotation: 'trunk-rotation', throwing: 'arm-at-contact' });
  for (const [key, lecture] of Object.entries(ELEMENT_LECTURE)) assert.equal(lectureOfTarget(element(key as LessonElementKey)), lecture);
});
test('번역 글 · 차례 번호 · 영상 주소는 여는 열쇠가 아니다', () => {
  assert.equal(lectureOfTarget({ kind: 'issue', id: '몸이 일찍 열려요' as never }), null);
  assert.equal(lectureOfTarget({ kind: 'element', key: 'separation ' as never }), null);
  assert.equal(lectureOfTarget({ kind: 'issue', id: '12' as never }), null);
  assert.equal(lectureOfDrill('https://example.test/lesson.mp4'), null);
});

/* ─────────────── 질문 하나 = 강의 하나 ─────────────── */

test('고민 10개 × 한 강의만 마침 21개 — 이어진 강의를 봤을 때만 열린다', () => {
  for (const [id, key] of GATES)
    for (const l of COURSE) {
      const g = lessonGate(at(issue(id)), course(l.key));
      assert.equal(g.kind, l.key === key ? 'open' : 'locked', `${id} × ${l.key}`);
      if (g.kind === 'locked') assert.equal(g.lecture.key, key);
    }
});
test('하나도 안 봤으면 모두 잠기고, 다 봤으면 모두 열린다', () => {
  for (const x of LESSON_ISSUES) {
    assert.equal(lessonGate(at(issue(x.id)), NONE).kind, 'locked');
    assert.equal(lessonGate(at(issue(x.id)), ALL).kind, 'open');
  }
  for (const key of Object.keys(ELEMENT_LECTURE)) {
    assert.equal(lessonGate(at(element(key as LessonElementKey)), NONE).kind, 'locked');
    assert.equal(lessonGate(at(element(key as LessonElementKey)), ALL).kind, 'open');
  }
});
test('같은 강의를 함께 쓰는 질문 — 1강은 셋, 18강은 둘을 연다(다른 것은 안 연다)', () => {
  const open = (key: LectureKey) => LESSON_ISSUES.filter((x) => lessonGate(at(issue(x.id)), course(key)).kind === 'open').map((x) => x.id);
  assert.deepEqual(open('drift'), ['stuck-at-leg-lift', 'throws-with-arm', 'velocity-stuck']);
  assert.deepEqual(open('arm-acceleration'), ['pushes-ball', 'effort-not-speed']);
  assert.deepEqual(open('coil'), []);
});
test('차례를 건너뛰어 봐도 그 강의에 이어진 질문만 열린다(20강만 → 허리 꺾음)', () => {
  const c = course('forward-tilt');
  assert.deepEqual(LESSON_ISSUES.filter((x) => lessonGate(at(issue(x.id)), c).kind === 'open').map((x) => x.id), ['bends-at-waist']);
});
test('관련 없는 강의를 다 봐도 그 질문은 열리지 않는다', () => {
  const c = course(...COURSE.filter((l) => l.key !== 'hip-shoulder-separation').map((l) => l.key));
  assert.equal(lessonGate(at(issue('opens-early')), c).kind, 'locked');
});
test('고민 번호가 동작보다 먼저 — 허리 꺾음은 동작(로테이션 14강)이 아니라 20강', () => {
  assert.equal(lessonGate(at(issue('bends-at-waist')), course('trunk-rotation')).kind, 'locked');
  assert.equal(lessonGate(at(element('rotation')), course('trunk-rotation')).kind, 'open');
});
test('진도를 아직 못 읽었으면 기다린다 — 저절로 열지 않는다', () => {
  for (const x of LESSON_ISSUES) assert.equal(lessonGate(at(issue(x.id)), { ready: false, done: () => true }).kind, 'waiting');
  assert.equal(lessonGate(EMPTY_LESSON, { ready: false, done: () => false }).kind, 'open');
});

/* ─────────────── 잠긴 동안 보이는 것 ─────────────── */

test('잠긴 질문 — 추천 · 드릴 설명 · 결과를 빼고 강의 하나와 까닭만', () => {
  for (const x of LESSON_ISSUES) {
    const v = gatedScreen(at(issue(x.id)), ROOM, NONE);
    assert.equal(v.gate.kind, 'locked');
    assert.deepEqual([v.picks, v.drill, v.result], [[], null, null], x.id);
    assert.ok(v.said?.includes(lectureLabel(lectureOf(ISSUE_LECTURE[x.id]))), v.said ?? '');
    assert.ok(v.gate.kind === 'locked' && v.gate.why.length > 0 && v.gate.why.length <= 60 && /요\.$/.test(v.gate.why), x.id);
  }
});
test('열린 질문은 바뀌지 않은 추천 그대로(직접 고르기와 같은 규칙)', () => {
  for (const x of LESSON_ISSUES) {
    const v = gatedScreen(at(issue(x.id)), ROOM, ALL);
    assert.equal(v.gate.kind, 'open');
    assert.deepEqual(v.picks, matchLesson(issue(x.id), EMPTY_CONDITIONS, LIB).picks);
  }
});
test('잠긴 질문의 드릴 답 — 드릴 · 설명 글이 화면에도 다음 질문의 앞말에도 없다', () => {
  const swivel = pickable.find((d) => d.title === '힙 스위블')!.id;
  const drill: LessonAnswer = { kind: 'drill', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, drill: swivel, reply: '발은 그대로 두고 골반만 먼저 돌려 보세요.' };
  const s = run(ask('1', '힙 스위블은 어떻게 해요?'), reply('1', drill));
  const v = gatedScreen(s, ROOM, NONE);
  assert.equal(v.drill, null);
  assert.ok(!(v.note ?? '').includes('골반만'));
  assert.ok(!(v.said ?? '').includes('골반만'));
  assert.ok(!s.lines.filter((l) => lineShown(l, NONE, false)).some((l) => l.text.includes('골반만')));
  assert.deepEqual(lessonHistory(s, NONE.done), [{ role: 'user', text: '힙 스위블은 어떻게 해요?' }]);
  /* 강의를 본 뒤에는 같은 답이 그대로 보인다 — 다시 묻지 않는다 */
  const open = course('hip-shoulder-separation');
  assert.equal(gatedScreen(s, ROOM, open).drill?.id, swivel);
  assert.ok(lessonHistory(s, open.done).some((l) => l.text.includes('골반만')));
  assert.ok(lessonHistory(s, open.done).every((l) => Object.keys(l).sort().join() === 'role,text'), '앞말은 역할 · 글만');
});
test('고민 없는 드릴 질문 — 이어진 강의가 있으면 그 강의, 없으면 먼저 되묻는다', () => {
  const swivel = pickable.find((d) => d.title === '힙 스위블')!.id;
  const s = run(ask('1', '힙 스위블 알려 주세요'), reply('1', { kind: 'drill', state: { target: null, conditions: EMPTY_CONDITIONS }, drill: swivel, reply: '골반만 먼저 돌려요.' }));
  const g = lessonGate(s, NONE);
  assert.ok(g.kind === 'locked' && g.lecture.key === lectureOfDrill(swivel));
  assert.equal(gatedScreen(s, ROOM, course(lectureOfDrill(swivel)!)).drill?.id, swivel);
  const loose = pickable.find((d) => lectureOfDrill(d.id) === null)!;
  const t = run(ask('1', '이 드릴 알려 주세요'), reply('1', { kind: 'drill', state: { target: null, conditions: EMPTY_CONDITIONS }, drill: loose.id, reply: '천천히 해요.' }));
  const v = gatedScreen(t, ROOM, ALL);
  assert.equal(v.gate.kind, 'clarify');
  assert.equal(v.drill, null);
  assert.ok(v.options.length >= 2);
  assert.deepEqual(lessonHistory(t, ALL.done), [{ role: 'user', text: '이 드릴 알려 주세요' }], '강의에 이어지지 않은 드릴 글은 보내지 않는다');
});
test('코치 말의 강의 표시 — 추천 · 드릴 답만, 고민 번호가 먼저', () => {
  assert.equal(answerLecture(matched(issue('opens-early'))), 'hip-shoulder-separation');
  assert.equal(answerLecture(matched(element('rotation'))), 'trunk-rotation');
  assert.equal(answerLecture({ kind: 'scope', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT }), null);
  assert.equal(answerLecture({ kind: 'pain', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, reply: LESSON_PAIN_TEXT }), null);
  assert.equal(answerLecture({ kind: 'clarify', state: { target: null, conditions: EMPTY_CONDITIONS }, options: ['opens-early', 'arm-late'], reply: '어떤 고민에 가까운가요?' }), null);
  const s = run(ask('1', '몸이 일찍 열려요'), reply('1', matched(issue('opens-early'))));
  assert.equal(s.lines.at(-1)?.about, 'hip-shoulder-separation');
  assert.deepEqual(run(ask('1', '가'), { type: 'clear' }).lines, []);
});
test('되묻기 · 레슨 밖 · 통증의 말은 잠그지 않는다', () => {
  const scope = run({ type: 'pick', target: issue('opens-early') }, ask('1', '비 와요?'), reply('1', { kind: 'scope', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT }));
  assert.equal(gatedScreen(scope, ROOM, NONE).note, LESSON_SCOPE_TEXT);
  assert.equal(lessonHistory(scope, NONE.done).at(-1)?.text, LESSON_SCOPE_TEXT);
  const clar = run(ask('1', '공 없이'), reply('1', { kind: 'clarify', state: { target: null, conditions: cond({ noBall: true }) }, options: ['opens-early', 'arm-late'], reply: '어떤 고민에 가까운가요?' }));
  const v = gatedScreen(clar, ROOM, NONE);
  assert.equal(v.gate.kind, 'open');
  assert.deepEqual(v.options, ['opens-early', 'arm-late']);
});
test('안전이 먼저 — 오늘 통증 · 통증 확인 전 · 아프다는 말이면 강의 안내 대신 멈춤, 강의를 봐도 그대로', () => {
  for (const hold of ['pain', 'painUnknown'] as const)
    for (const c of [NONE, ALL]) {
      const v = gatedScreen(at(issue('opens-early')), { ...ROOM, hold }, c);
      assert.equal(v.gate.kind, 'open', '멈춤 위에 강의 안내를 얹지 않는다');
      assert.deepEqual(v.picks, []);
      assert.ok(v.note);
    }
  const hurt = run({ type: 'pick', target: issue('opens-early') }, ask('1', '팔꿈치가 아파요'), reply('1', { kind: 'pain', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, reply: LESSON_PAIN_TEXT }));
  for (const c of [NONE, ALL]) {
    const v = gatedScreen(hurt, ROOM, c);
    assert.deepEqual([v.gate.kind, v.picks, v.note], ['open', [], LESSON_PAIN_TEXT]);
  }
});
test('강의를 본 뒤 다시 셈 — 오늘 몸 상태 · 수준 · 장비 · 영상이 지금 것으로', () => {
  const open = course('hip-shoulder-separation');
  const s = at(issue('opens-early'));
  assert.deepEqual(gatedScreen(s, { ...ROOM, hold: 'armSpent' }, open).picks, matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB, { hold: 'armSpent' }).picks);
  assert.deepEqual(gatedScreen(s, { ...ROOM, cap: 0 }, open).picks, matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB, { cap: 0 }).picks);
  const noGear = at(issue('opens-early'), cond({ tools: [] }));
  assert.deepEqual(gatedScreen(noGear, ROOM, open).picks, matchLesson(issue('opens-early'), cond({ tools: [] }), LIB).picks);
  const noVideo = gatedScreen(s, { ...ROOM, library: LIB.map((x) => ({ ...x, playable: false })) }, open);
  assert.deepEqual([noVideo.picks, noVideo.result?.empty?.why], [[], 'unavailable']);
});
test('잠긴 고민 줄 — 제목과 정확한 강의 조건, 본 뒤에는 조건 없음', () => {
  for (const [id, key] of GATES) {
    const need = presetNeed(issue(id), NONE);
    assert.ok(need && need.lecture.key === key && !need.done, id);
    assert.equal(presetNeed(issue(id), course(key))?.done, true);
  }
  assert.equal(presetNeed(issue('opens-early'), { ready: false, done: () => true }), null, '읽기 전에는 말하지 않는다');
});

/* ─────────────── 대화 — 다시 보내지 않고 같은 질문으로 ─────────────── */

type Sent = { args: { requestId: string; text: string; state: unknown; history: { role: string; text: string }[] }; done: (r: LessonReplyWire) => void };
function roomWith(open: (key: LectureKey | 'none') => boolean) {
  const sent: Sent[] = [];
  let n = 0;
  const room = createLessonRoom({
    ask: (args) => new Promise((done) => sent.push({ args: args as Sent['args'], done })),
    epoch: () => 1,
    newId: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    later: () => () => undefined,
    onBlocked: () => undefined,
    onClosed: () => undefined,
    open,
  });
  return { room, sent };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

await testA('“몸이 일찍 열려요” → 12강 안내 → 12강만 보면 같은 답이 보이고 두 번 보내지 않는다 → “공 없이”는 이어서', async () => {
  const done = new Set<LectureKey>();
  const c: CourseGateInput = { ready: true, done: (k) => done.has(k) };
  const { room, sent } = roomWith((k) => k !== 'none' && done.has(k));
  room.send('몸이 일찍 열려요');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, answer: matched(issue('opens-early')), left: 3 });
  await settle();
  const before = gatedScreen(room.now(), ROOM, c);
  assert.ok(before.gate.kind === 'locked' && before.gate.lecture.order === 12);
  assert.deepEqual(before.picks, []);
  done.add('hip-shoulder-separation');
  const after = gatedScreen(room.now(), ROOM, c);
  assert.equal(after.gate.kind, 'open');
  assert.deepEqual(after.picks, matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB).picks);
  assert.equal(sent.length, 1, '다시 보내지 않는다');
  room.send('공 없이');
  assert.deepEqual(sent[1].args.state, { target: issue('opens-early'), conditions: EMPTY_CONDITIONS });
  sent[1].done({ ok: true, requestId: sent[1].args.requestId, answer: matched(issue('opens-early'), cond({ noBall: true })), left: 2 });
  await settle();
  const noBall = gatedScreen(room.now(), ROOM, c);
  assert.deepEqual(noBall.picks, matchLesson(issue('opens-early'), cond({ noBall: true }), LIB).picks);
  assert.notDeepEqual(noBall.picks, after.picks);
  /* 고민이 바뀌면 그 고민의 강의를 다시 본다 */
  room.send('앞무릎이 계속 굽어요');
  sent[2].done({ ok: true, requestId: sent[2].args.requestId, answer: matched(issue('front-knee-bends'), cond({ noBall: true })), left: 1 });
  await settle();
  const knee = gatedScreen(room.now(), ROOM, c);
  assert.ok(knee.gate.kind === 'locked' && knee.gate.lecture.order === 13);
});
await testA('잠긴 동안 말한 조건(“공 없이”)은 남았다가 강의를 본 뒤 그 조건으로 고른다', async () => {
  const done = new Set<LectureKey>();
  const { room, sent } = roomWith((k) => k !== 'none' && done.has(k));
  room.dispatch({ type: 'pick', target: issue('arm-late') });
  room.send('공 없이 할래요');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, answer: matched(issue('arm-late'), cond({ noBall: true })), left: 3 });
  await settle();
  assert.deepEqual(room.now().conditions, cond({ noBall: true }));
  done.add('arm-at-contact');
  const v = gatedScreen(room.now(), ROOM, { ready: true, done: (k) => done.has(k) });
  assert.deepEqual(v.result, matchLesson(issue('arm-late'), cond({ noBall: true }), LIB));
});
await testA('잠긴 답의 코치 말은 다음 질문의 앞말에 싣지 않고, 강의를 본 뒤에는 싣는다', async () => {
  const done = new Set<LectureKey>();
  const { room, sent } = roomWith((k) => k !== 'none' && done.has(k));
  room.send('앞무릎이 계속 굽어요');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, answer: matched(issue('front-knee-bends')), left: 3 });
  await settle();
  room.send('더 쉽게요');
  assert.deepEqual(sent[1].args.history, [{ role: 'user', text: '앞무릎이 계속 굽어요' }]);
  sent[1].done({ ok: true, requestId: sent[1].args.requestId, answer: matched(issue('front-knee-bends'), cond({ level: 0 })), left: 2 });
  await settle();
  done.add('block');
  room.send('밴드만 있어요');
  assert.equal(sent[2].args.history.length, 4);
});
await testA('기다리는 질문이 있는 동안 강의를 마쳐도 답은 그대로 받고, 그사이 직접 고른 고민은 늦은 답이 바꾸지 않는다', async () => {
  const done = new Set<LectureKey>();
  const { room, sent } = roomWith((k) => k !== 'none' && done.has(k));
  room.send('몸이 일찍 열려요');
  done.add('hip-shoulder-separation');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, answer: matched(issue('opens-early')), left: 3 });
  await settle();
  assert.equal(gatedScreen(room.now(), ROOM, { ready: true, done: (k) => done.has(k) }).gate.kind, 'open');
  room.send('팔이 늦어요');
  room.dispatch({ type: 'pick', target: issue('front-knee-bends') });
  sent[1].done({ ok: true, requestId: sent[1].args.requestId, answer: matched(issue('arm-late')), left: 2 });
  await settle();
  assert.deepEqual(room.now().target, issue('front-knee-bends'));
});

/* ─────────────── 강의에서 질문으로 돌아가기 ─────────────── */

test('돌아갈 질문 — 같은 고민 · 같은 강의일 때만, 새 대화는 덮지 않는다', () => {
  const s = at(issue('opens-early'));
  assert.ok(returnFits({ lecture: 'hip-shoulder-separation', target: issue('opens-early') }, s));
  assert.ok(!returnFits({ lecture: 'hip-shoulder-separation', target: issue('opens-early') }, at(issue('front-knee-bends'))));
  assert.ok(!returnFits({ lecture: 'block', target: issue('opens-early') }, s));
  assert.ok(!returnFits(null, s));
  assert.ok(!returnFits({ lecture: 'hip-shoulder-separation', target: issue('opens-early') }, EMPTY_LESSON));
});

/* ─────────────── 강의 뒤 연습 ─────────────── */

const VETTED = new Set(Object.values(LESSON_DRILL_NAMES));
/* R2 검토 — 스캡 리트랙션은 견갑 자리를 직접 말하는 드릴 하나를 이었다. 남은 넷은 맞는 드릴이 없다(보류된 드릴은 잇지 않는다) */
const NO_SPECIFIC: LectureKey[] = ['layback', 'arm-spiral', 'arm-slot', 'arm-deceleration'];
test('강의별 연습 드릴 — 검수된 드릴 번호만, 셋 이하, 까닭 한 줄', () => {
  for (const l of COURSE) {
    const list = LECTURE_PRACTICE[l.key];
    assert.ok(list.length <= 3, l.key);
    for (const p of list) {
      assert.ok(VETTED.has(p.id), `${l.key} ${p.id}`);
      assert.ok(pickable.some((d) => d.id === p.id), `${l.key} ${p.id}`);
      assert.ok(p.why.length > 0 && p.why.length <= 80, `${l.key} ${p.why}`);
      /* 검토 등급 — 드릴의 적힌 목적이 강의 주제 그대로(supported)인지, 곁 목적 · 같은 구간(plausible)인지. 낱말만 닮은 연결은 두지 않는다 */
      assert.ok(p.status === 'supported' || p.status === 'plausible', `${l.key} ${p.id}`);
    }
  }
});
test('레이백 · 암 스파이럴 · 암 슬롯 · 팔 감속은 맞는 드릴이 없다고 밝힌다(일반 드릴 · 보류된 드릴로 채우지 않는다)', () => {
  for (const key of NO_SPECIFIC) {
    assert.deepEqual(LECTURE_PRACTICE[key], [], key);
    assert.ok(PRACTICE_MISSING.some((m) => m.key === key), key);
  }
  assert.deepEqual(new Set(PRACTICE_MISSING.map((m) => m.key)), new Set(COURSE.filter((l) => LECTURE_PRACTICE[l.key].length === 0).map((l) => l.key)));
});
test('질문에 이어진 강의의 연습은 그 고민의 검수 후보와 겹친다', () => {
  for (const [id, key] of GATES) {
    const issueDrills = new Set(LESSON_ISSUES.find((x) => x.id === id)!.drills);
    assert.ok(LECTURE_PRACTICE[key].some((p) => issueDrills.has(p.id)), `${id} ${key}`);
  }
});
/* 드릴 → 강의 표의 시험은 파일 끝 'R2 검토 반영'에 있다(규칙을 베끼지 않고 손으로 적은 표와 견준다) */
test('R2 연결 검토 — 38개 · 17강, 약한 연결 셋을 근거 있는 드릴로 바꾸고 스캡 리트랙션에 하나를 잇는다', () => {
  const name = (key: LectureKey) => LECTURE_PRACTICE[key].map((p) => Object.entries(LESSON_DRILL_NAMES).find(([, id]) => id === p.id)![0]);
  const links = COURSE.flatMap((l) => LECTURE_PRACTICE[l.key]);
  assert.equal(links.length, 38);
  assert.equal(COURSE.filter((l) => LECTURE_PRACTICE[l.key].length > 0).length, 17);
  /* 코일 — 다리를 들며 골반을 감아 닫는 드릴이 먼저. 상체 반대회전이 든 드릴은 곁 */
  assert.deepEqual(name('coil'), ['다르빗슈 드릴', '레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전']);
  assert.deepEqual(LECTURE_PRACTICE.coil.map((p) => p.status), ['supported', 'plausible']);
  /* 다운스윙 — 팔을 머리 둘레로 돌리는 라소가 아니라, 손을 모으는 자리에서 팔의 길을 그리는 8자 */
  assert.deepEqual(name('downswing'), ['8자 리듬 로커']);
  assert.equal(LECTURE_PRACTICE.downswing[0].status, 'plausible');
  /* 몸통 전방 기울기 — '공을 놓을 때 몸통이 서 있음' 처방의 기초 드릴 둘(막대가 옆으로 기우는 Hip rotation + turn 은 뺀다) */
  assert.deepEqual(name('forward-tilt'), ['앞다리 찹 스로우 (큰 공)', '스플릿 스탠스 슬램 (큰 공)']);
  for (const title of FAULT_DRILLS['trunk.upright'].기초) assert.ok(name('forward-tilt').some((n) => n.startsWith(title)), title);
  /* 스캡 리트랙션 — 견갑을 당겨 두는 자리를 적은 피벗 픽오프 하나(곁 목적). 피벗 픽오프만 물으면 여전히 주제 그대로 이은 14강 */
  assert.deepEqual(name('scap-retraction'), ['피벗 픽오프']);
  assert.equal(LECTURE_PRACTICE['scap-retraction'][0].status, 'plausible');
  assert.equal(lectureOfDrill(LESSON_DRILL_NAMES['피벗 픽오프']), 'trunk-rotation');
  /* 보류된 드릴(텐 토즈 스로우 · 스플릿 스탠스 피니시 스로우)은 잇지 않는다 */
  for (const id of ['60682fda-35b3-46b0-ba04-ac3eb90166c6', '298daabe-8a34-4f55-8d6c-9b7b995af037']) {
    assert.ok(isHeldDrill(id));
    assert.ok(!links.some((p) => p.id === id));
  }
});
test('직접 질문에서 통증으로 멈춘 뒤 수강한 강의를 다시 열어도 연습을 권하지 않는다', () => {
  const hurt = run(ask('1', '팔꿈치가 아파요'), reply('1', {
    kind: 'pain', state: { target: null, conditions: EMPTY_CONDITIONS }, reply: LESSON_PAIN_TEXT,
  }));
  assert.equal(hurt.stopped, true);
  const p = practiceOf('hip-shoulder-separation', hurt, ROOM, ALL);
  assert.deepEqual([p.status, p.ids, p.note], ['held', [], LESSON_PAIN_TEXT]);
});
test('연습 칸 — 강의를 마치기 전에는 잠김, 마치면 지금 자격으로 고른 것만, 통증이면 멈춤, 맞는 드릴이 없으면 그렇게', () => {
  for (const l of COURSE) {
    /* 이어 둔 드릴이 없는 강의는 보기 전에도 잠김이 아니다 — 끝까지 보면 드릴을 볼 수 있다고 약속하지 않는다(R2) */
    assert.equal(practiceOf(l.key, EMPTY_LESSON, ROOM, NONE).status, LECTURE_PRACTICE[l.key].length ? 'locked' : 'missing', l.key);
    const p = practiceOf(l.key, EMPTY_LESSON, ROOM, ALL);
    assert.equal(p.status, LECTURE_PRACTICE[l.key].length ? 'ok' : 'missing', l.key);
    for (const id of p.ids) assert.ok(LECTURE_PRACTICE[l.key].some((x) => x.id === id));
    for (const hold of ['pain', 'painUnknown'] as const) {
      const h = practiceOf(l.key, EMPTY_LESSON, { ...ROOM, hold }, ALL);
      assert.deepEqual([h.status, h.ids], ['held', []]);
    }
  }
  for (const id of practiceOf('drift', { ...EMPTY_LESSON, conditions: cond({ noBall: true }) }, ROOM, ALL).ids) assert.ok(!byId.get(id)!.release || !byId.get(id)!.alt.flat().some((k) => ['b', 'p', 's', 'l', 'o'].includes(k)));
  const spent = practiceOf('arm-at-contact', EMPTY_LESSON, { ...ROOM, hold: 'armSpent' }, ALL);
  for (const id of spent.ids) assert.equal(byId.get(id)!.release, false);
  assert.equal(practiceOf('block', EMPTY_LESSON, { ...ROOM, library: LIB.map((x) => ({ ...x, playable: false })) }, ALL).status, 'empty');
});
test('추천 차례 — 아직 안 본 가장 앞 강의, 다 보면 없음', () => {
  assert.equal(recommendedNext(() => false)?.order, 1);
  assert.equal(recommendedNext((k) => ['drift', 'coil', 'drop'].includes(k))?.order, 3);
  assert.equal(recommendedNext((k) => k !== 'arm-deceleration')?.order, 21);
  assert.equal(recommendedNext(() => true), null);
});
test('지금은 모든 강의가 같은 시험 영상 — 강의마다 따로 진도, 정식 영상과 섞이지 않는 이름', () => {
  for (const l of COURSE) {
    const m = courseMedia(l.key);
    assert.equal(m.demo, true);
    assert.equal(m.namespace, 'demo');
    assert.ok(m.revision.length > 0);
  }
});

/* ─────────────── 본 구간 셈 ─────────────── */

const D = 30;
const SRC = 'drift@demo-r1#1';
function play(s: WatchState, from: number, to: number, opt: { at?: number; step?: number; rate?: number; jitter?: (i: number) => number; source?: string } = {}) {
  const step = opt.step ?? 0.25;
  const rate = opt.rate ?? 1;
  let clock = opt.at ?? 0;
  let t = from;
  let i = 0;
  s = watchReduce(s, { type: 'tick', source: opt.source ?? SRC, t, at: clock, playing: true, rate });
  while (t < to - 1e-9) {
    const next = Math.min(to, t + step * rate);
    clock += ((next - t) / rate) * 1000 + (opt.jitter?.(i) ?? 0);
    t = next;
    i += 1;
    s = watchReduce(s, { type: 'tick', source: opt.source ?? SRC, t, at: clock, playing: true, rate });
  }
  return { s, clock };
}
const fresh = () => watchReduce(startWatch(SRC), { type: 'duration', source: SRC, duration: D });
const end = (s: WatchState, clock: number): WatchState => watchReduce(s, { type: 'end', source: SRC, at: clock + 120 });

test('처음부터 끝까지 이어 보면 마친다', () => {
  const { s, clock } = play(fresh(), 0, 29.9);
  const e = end(s, clock);
  assert.ok(watchCoverage(e) >= 0.99 * D);
  assert.equal(e.complete, true);
});
test('끝까지 가지 않으면 90%를 넘게 봐도 아직이다(자연스러운 끝이 있어야)', () => {
  const { s } = play(fresh(), 0, 28);
  assert.equal(s.complete, false);
});
test('끝으로 끌어 넘기면 마치지 않는다', () => {
  let s = watchReduce(fresh(), { type: 'break', source: SRC });
  ({ s } = play(s, 29.8, 29.95, { at: 1000 }));
  const e = end(s, 1300);
  assert.equal(e.complete, false);
  assert.equal(e.ended, false);
});
test('가운데를 건너뛰면 끝까지 가도 아직이고, 놓친 곳부터 보면 마친다', () => {
  let { s, clock } = play(fresh(), 0, 10);
  s = watchReduce(s, { type: 'break', source: SRC });
  ({ s, clock } = play(s, 20, 29.95, { at: clock + 500 }));
  s = end(s, clock);
  assert.equal(s.ended, true);
  assert.equal(s.complete, false);
  assert.ok(Math.abs(watchGap(s)! - 10) < 0.3);
  s = watchReduce(s, { type: 'break', source: SRC });
  ({ s } = play(s, watchGap(s)!, 20, { at: clock + 5000 }));
  assert.equal(s.complete, true);
});
test('멈춘 시간 · 받는 중 · 앱이 뒤로 간 동안은 세지 않는다', () => {
  const { s: playing, clock } = play(fresh(), 0, 5);
  let s = playing;
  s = watchReduce(s, { type: 'tick', source: SRC, t: 5, at: clock, playing: false, rate: 1 });
  /* 멈춘 채 10초 — 다음 장면이 6초로 와도 멈춤 동안은 없다 */
  s = watchReduce(s, { type: 'tick', source: SRC, t: 6, at: clock + 10_000, playing: true, rate: 1 });
  assert.ok(Math.abs(watchCoverage(s) - 5) < 0.01);
  for (const reason of ['buffer', 'background'] as const) {
    const w = play(fresh(), 0, 5);
    w.s = watchReduce(w.s, { type: 'break', source: SRC, reason } as WatchEvent);
    w.s = watchReduce(w.s, { type: 'tick', source: SRC, t: 9, at: w.clock + 4000, playing: true, rate: 1 });
    assert.ok(Math.abs(watchCoverage(w.s) - 5) < 0.01, reason);
  }
});
test('알림 간격이 들쭉날쭉해도 이어 본 것은 센다', () => {
  const { s, clock } = play(fresh(), 0, 29.9, { jitter: (i) => (i % 3 === 0 ? 180 : i % 3 === 1 ? -90 : 40) });
  assert.ok(watchCoverage(s) >= 0.95 * D);
  assert.equal(end(s, clock).complete, true);
});
test('같은 곳을 두 번 봐도 한 번만 센다 · 다시 보기는 마친 것을 거두지 않는다', () => {
  let { s, clock } = play(fresh(), 0, 15);
  s = watchReduce(s, { type: 'break', source: SRC });
  ({ s, clock } = play(s, 0, 15, { at: clock + 300 }));
  assert.ok(Math.abs(watchCoverage(s) - 15) < 0.01);
  ({ s, clock } = play(s, 15, 29.9, { at: clock + 300 }));
  s = end(s, clock);
  assert.equal(s.complete, true);
  s = watchReduce(s, { type: 'break', source: SRC });
  ({ s, clock } = play(s, 0, 3, { at: clock + 300 }));
  s = watchReduce(s, { type: 'break', source: SRC });
  assert.equal(s.complete, true);
});
test('2배속으로 이어 보아도 본 구간이다', () => {
  const { s, clock } = play(fresh(), 0, 29.9, { rate: 2 });
  assert.equal(end(s, clock).complete, true);
});
test('앞 영상의 늦은 알림은 버린다', () => {
  let s = fresh();
  s = watchReduce(s, { type: 'tick', source: 'drift@demo-r1#0', t: 0, at: 0, playing: true, rate: 1 });
  s = watchReduce(s, { type: 'tick', source: 'drift@demo-r1#0', t: 20, at: 20_000, playing: true, rate: 1 });
  s = watchReduce(s, { type: 'end', source: 'drift@demo-r1#0', at: 30_000 });
  assert.deepEqual([watchCoverage(s), s.ended, s.complete], [0, false, false]);
});
test('길이가 30.0 에서 조금 바뀌어도 · 끝 알림 없이 끝에 닿아도 마친다', () => {
  let { s, clock } = play(fresh(), 0, 25);
  s = watchReduce(s, { type: 'duration', source: SRC, duration: 30.033 });
  ({ s, clock } = play(s, 25, 30.033, { at: clock }));
  assert.equal(s.complete, true);
  assert.ok(clock > 0);
});
test('찾기 막대로 앞으로 뛴 거리는 세지 않는다(뒤로 가기 · 크게 뛰기)', () => {
  let s = fresh();
  s = watchReduce(s, { type: 'tick', source: SRC, t: 0, at: 0, playing: true, rate: 1 });
  s = watchReduce(s, { type: 'tick', source: SRC, t: 20, at: 250, playing: true, rate: 1 });
  s = watchReduce(s, { type: 'tick', source: SRC, t: 3, at: 500, playing: true, rate: 1 });
  assert.equal(watchCoverage(s), 0);
  assert.ok(WATCH.need === 0.9);
});
test('저장해 둔 구간에서 다시 시작해 이어 볼 수 있다', () => {
  const { s } = play(fresh(), 0, 10);
  const saved = { spans: s.spans, ended: s.ended, complete: s.complete, duration: s.duration, position: s.position };
  let again = startWatch('drift@demo-r1#2', saved);
  assert.ok(Math.abs(watchCoverage(again) - 10) < 0.01);
  assert.equal(again.position, 10);
  ({ s: again } = play(again, 10, 29.95, { source: 'drift@demo-r1#2', at: 99_000 }));
  again = watchReduce(again, { type: 'end', source: 'drift@demo-r1#2', at: 200_000 });
  assert.equal(again.complete, true);
});

/* ─────────────── 이 폰의 진도 ─────────────── */

function memory() {
  const m = new Map<string, string>();
  return {
    m,
    load: async (k: string) => (m.has(k) ? JSON.parse(m.get(k)!) : null),
    save: async (k: string, v: unknown) => void m.set(k, JSON.stringify(v)),
  };
}
const progress = (complete: boolean, extra: Partial<{ position: number; ended: boolean }> = {}) => ({
  spans: complete ? [[0, D] as const] : [[0, 10] as const],
  ended: complete,
  complete,
  position: extra.position ?? (complete ? D : 10),
  duration: D,
});

await testA('진도 — 확인된 계정마다 · 강의 키마다 따로, 다시 열어도 남는다', async () => {
  const disk = memory();
  let user: string | null = 'user-a';
  const env = { me: async () => user, epoch: () => '1', load: disk.load, save: disk.save, now: () => 1000 };
  const a = createCourseStore(env);
  assert.equal(a.done('drift'), false);
  await a.ensure();
  assert.equal(a.ready(), true);
  assert.equal(await a.record('drift', progress(true)), true);
  assert.equal(await a.record('coil', progress(false)), true);
  assert.equal(a.done('drift'), true);
  assert.equal(a.done('coil'), false);
  const again = createCourseStore(env);
  await again.ensure();
  assert.deepEqual([again.done('drift'), again.done('coil'), again.now().items.coil?.position], [true, false, 10]);
  user = 'user-b';
  const b = createCourseStore(env);
  await b.ensure();
  assert.equal(b.done('drift'), false, '다른 계정의 진도는 보이지 않는다');
  for (const raw of disk.m.values()) assert.ok(!/질문|몸이|공 없이|pain|통증/.test(raw), '글 · 몸 상태는 남기지 않는다');
  assert.ok([...disk.m.keys()].every((k) => k.startsWith(COURSE_STORE_PREFIX)));
});
await testA('진도 — 마친 것은 거두지 않고 구간은 합친다', async () => {
  const disk = memory();
  const s = createCourseStore({ me: async () => 'u', epoch: () => '1', load: disk.load, save: disk.save, now: () => 1 });
  await s.ensure();
  await s.record('block', progress(true));
  await s.record('block', { spans: [[0, 3]], ended: false, complete: false, position: 3, duration: D });
  assert.equal(s.done('block'), true);
  assert.deepEqual(s.now().items.block?.spans, [[0, D]]);
  assert.equal(s.now().items.block?.position, 3, '다시 본 자리는 남긴다');
});
await testA('진도 — 영상 판이 바뀌거나 정식 영상이 되면 시험 영상 진도는 세지 않는다', async () => {
  const disk = memory();
  const env = { me: async () => 'u', epoch: () => '1', load: disk.load, save: disk.save, now: () => 1 };
  const demo = createCourseStore(env);
  await demo.ensure();
  await demo.record('drift', progress(true));
  const nextRev = createCourseStore({ ...env, media: (k: LectureKey) => ({ ...courseMedia(k), revision: 'demo-r2' }) });
  await nextRev.ensure();
  assert.equal(nextRev.done('drift'), false);
  const real = createCourseStore({ ...env, media: () => ({ namespace: 'media' as const, revision: 'final-1', demo: false }) });
  await real.ensure();
  assert.equal(real.done('drift'), false);
  await real.record('coil', progress(true));
  const back = createCourseStore(env);
  await back.ensure();
  assert.deepEqual([back.done('drift'), back.done('coil')], [true, false], '한 이름의 기록이 다른 이름을 지우지 않는다');
});
await testA('진도 — 읽는 중에 계정이 바뀌거나 비우면 늦게 온 값을 쓰지 않는다', async () => {
  const disk = memory();
  disk.m.set(`${COURSE_STORE_PREFIX}u-old`, JSON.stringify({ v: 1, items: { demo: { drift: { rev: 'demo-r1', spans: [[0, 30]], ended: true, complete: true, position: 30, duration: 30, updated: 1 } } } }));
  let release: () => void = () => undefined;
  const slow = new Promise<void>((r) => (release = r));
  let epoch = '1';
  const s = createCourseStore({ me: async () => 'u-old', epoch: () => epoch, load: async (k) => (await slow, disk.load(k)), save: disk.save, now: () => 1 });
  const pending = s.ensure();
  s.reset();
  epoch = '2';
  release();
  await pending;
  assert.equal(s.done('drift'), false);
  assert.notEqual(s.now().status, 'ready');
});
await testA('진도 — 읽는 중에 세대만 바뀌면 읽는 중에 멈춰 있지 않고 다시 읽는다', async () => {
  const disk = memory();
  let release: () => void = () => undefined;
  const slow = new Promise<void>((r) => (release = r));
  let epoch = '1';
  let first = true;
  const load = async (k: string) => {
    if (first) {
      first = false;
      await slow;
    }
    return disk.load(k);
  };
  const s = createCourseStore({ me: async () => 'u', epoch: () => epoch, load, save: disk.save, now: () => 1 });
  const pending = s.ensure();
  epoch = '2';
  release();
  await pending;
  assert.equal(s.now().status, 'idle');
  await s.ensure();
  assert.equal(s.ready(), true);
});
await testA('진도 — 비운 뒤에 끝난 저장은 쓰지 않고, 세대가 바뀌면 열지 않는다', async () => {
  const disk = memory();
  let epoch = '1';
  const s = createCourseStore({ me: async () => 'u', epoch: () => epoch, load: disk.load, save: disk.save, now: () => 1 });
  await s.ensure();
  await s.record('drift', progress(true));
  epoch = '2';
  assert.equal(s.done('drift'), false, '세대가 바뀌면 앞사람 진도로 열지 않는다');
  assert.equal(await s.record('coil', progress(true)), false);
  assert.ok(!disk.m.get(`${COURSE_STORE_PREFIX}u`)!.includes('"coil"'));
  s.reset();
  assert.equal(s.now().status, 'idle');
});
await testA('진도 — 깨진 값은 버리고 모르는 강의 · 구간은 걸러 읽는다', async () => {
  const disk = memory();
  disk.m.set(`${COURSE_STORE_PREFIX}u`, JSON.stringify({ v: 1, items: { demo: { drift: { rev: 'demo-r1', spans: [[0, 'x'], [5, 2], [-3, 31]], ended: 'yes', complete: 1, position: -1, duration: 30 }, nope: { rev: 'demo-r1', complete: true } } } }));
  const s = createCourseStore({ me: async () => 'u', epoch: () => '1', load: disk.load, save: disk.save, now: () => 1 });
  await s.ensure();
  assert.equal(s.done('drift'), false);
  assert.deepEqual(s.now().items.drift?.spans, [[0, 30]]);
  assert.equal((s.now().items as Record<string, unknown>).nope, undefined);
  const broken = memory();
  broken.m.set(`${COURSE_STORE_PREFIX}u`, '"oops"');
  const t = createCourseStore({ me: async () => 'u', epoch: () => '1', load: broken.load, save: broken.save, now: () => 1 });
  await t.ensure();
  assert.equal(t.ready(), true);
  assert.equal(t.done('drift'), false);
});
await testA('진도 — 세대가 바뀌면 화면 값은 읽기 전(idle)으로 보이고, 같은 물건을 거듭 돌려주며, 다시 읽으면 새 계정 것', async () => {
  const disk = memory();
  let epoch = '1';
  let user = 'a';
  const s = createCourseStore({ me: async () => user, epoch: () => epoch, load: disk.load, save: disk.save, now: () => 1 });
  await s.ensure();
  await s.record('drift', progress(true));
  assert.equal(s.snapshot(), s.now());
  epoch = '2';
  user = 'b';
  const stale = s.snapshot();
  assert.equal(stale.status, 'idle');
  assert.deepEqual(stale.items, {});
  assert.equal(s.snapshot(), stale, '같은 물건');
  await s.ensure();
  assert.deepEqual([s.snapshot().status, s.snapshot().owner, s.done('drift')], ['ready', 'b', false]);
});
test('강의 상태 · 강의 줄 — 처음 · 보는 중 · 봤어요, 이어 볼 강의는 가장 최근에 보던 것', () => {
  assert.deepEqual(lectureStatus(undefined), { kind: 'new', share: 0, position: 0 });
  assert.equal(lectureStatus({ ...progress(false), updated: 1 }).kind, 'started');
  assert.ok(Math.abs(lectureStatus({ ...progress(false), updated: 1 }).share - 1 / 3) < 0.01);
  assert.equal(lectureStatus({ ...progress(true), updated: 1 }).kind, 'done');
  assert.deepEqual(courseLine({}), { done: 0, total: 21, lecture: lectureOf('drift'), resume: false });
  const items = { drift: { ...progress(true), updated: 1 }, block: { ...progress(false), updated: 5 }, coil: { ...progress(false), updated: 3 } };
  const line = courseLine(items);
  assert.deepEqual([line.done, line.lecture?.key, line.resume], [1, 'block', true]);
  assert.equal(courseLine({ drift: { ...progress(true), updated: 1 } }).lecture?.key, 'coil');
});
await testA('진도 — 계정을 확인하지 못하면 저장하지 않고 열지 않는다', async () => {
  const disk = memory();
  const s = createCourseStore({ me: async () => null, epoch: () => '1', load: disk.load, save: disk.save, now: () => 1 });
  await s.ensure();
  assert.equal(s.now().status, 'failed');
  assert.equal(await s.record('drift', progress(true)), false);
  assert.equal(disk.m.size, 0);
  const t = createCourseStore({ me: () => Promise.reject(new Error('offline')), epoch: () => '1', load: disk.load, save: disk.save, now: () => 1 });
  await t.ensure();
  assert.equal(t.now().status, 'failed');
});

/* ─────────────── 들어오는 길마다 같은 잠금(R2) ─────────────── */

/** 레슨 안에서 열 수 있는 드릴 상세 — 화면(pane.tsx)이 쓰는 같은 셈 */
const openable = (s: LessonState, c: CourseGateInput, lecture: LectureKey | null = null, room: Parameters<typeof gatedScreen>[1] = ROOM) =>
  openableDrills(gatedScreen(s, room, c), lecture ? practiceOf(lecture, s, room, c) : null);

await testA('고민 줄을 누름(프리셋) — AI 를 부르지 않고 그 고민의 강의 하나만 묻는다. 열 수 있는 드릴은 없다', async () => {
  for (const [id, key, order] of GATES) {
    const { room, sent } = roomWith(() => false);
    room.dispatch({ type: 'pick', target: issue(id) });
    await settle();
    assert.equal(sent.length, 0, `${id}: 질문을 보내지 않는다`);
    const v = gatedScreen(room.now(), ROOM, NONE);
    assert.ok(v.gate.kind === 'locked' && v.gate.lecture.key === key && v.gate.lecture.order === order, id);
    assert.equal(openable(room.now(), NONE).size, 0, id);
    /* 그 강의만 보면 같은 고민 그대로 열린다 — 보내지 않는다 */
    assert.equal(gatedScreen(room.now(), ROOM, course(key)).gate.kind, 'open', id);
    assert.equal(sent.length, 0, id);
  }
});
test('동작 줄을 누름 — 여섯 동작 모두 기본 강의 하나, 다른 강의를 다 봐도 열리지 않는다', () => {
  for (const [key, lecture] of Object.entries(ELEMENT_LECTURE) as [LessonElementKey, LectureKey][]) {
    const s = run({ type: 'mode', mode: 'element' }, { type: 'pick', target: element(key) });
    const others = course(...COURSE.map((l) => l.key).filter((k) => k !== lecture));
    const v = gatedScreen(s, ROOM, others);
    assert.ok(v.gate.kind === 'locked' && v.gate.lecture.key === lecture, key);
    assert.equal(openable(s, others).size, 0, key);
    assert.equal(gatedScreen(s, ROOM, course(lecture)).gate.kind, 'open', key);
  }
});
test('12강을 봐도 13강 질문은 그대로 잠긴다 — “몸이 일찍 열려요”와 “앞무릎이 계속 굽어요”는 따로', () => {
  const twelve = course('hip-shoulder-separation');
  assert.equal(gatedScreen(at(issue('opens-early')), ROOM, twelve).gate.kind, 'open');
  const knee = gatedScreen(at(issue('front-knee-bends')), ROOM, twelve);
  assert.ok(knee.gate.kind === 'locked' && knee.gate.lecture.order === 13);
  assert.equal(openable(at(issue('front-knee-bends')), twelve).size, 0);
});
test('잠긴 질문 — 드릴 상세로 들어갈 길이 없다: 추천 · 짚은 드릴 · 다른 강의의 연습 어느 것도 열 수 없다', () => {
  const picks = matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB).picks;
  assert.ok(picks.length > 0);
  const s: LessonState = { ...at(issue('opens-early')), focus: picks[0].id, note: '이 드릴은 이렇게 해요.' };
  assert.equal(openable(s, NONE).size, 0);
  /* 강의를 열어 둔 채여도(끝까지 보기 전) 그 강의의 연습은 열 수 없다 */
  assert.equal(openable(s, NONE, 'hip-shoulder-separation').size, 0);
  /* 다른 강의를 마쳐 그 강의의 연습이 열려도, 이 질문의 추천 · 짚은 드릴은 열리지 않는다 */
  const drift = course('drift');
  const viaOther = openable(s, drift, 'drift');
  assert.deepEqual([...viaOther].sort(), practiceOf('drift', s, ROOM, drift).ids.slice().sort());
  for (const p of picks) assert.ok(!viaOther.has(p.id) || LECTURE_PRACTICE.drift.some((x) => x.id === p.id), p.id);
  /* 마치면 추천 · 짚은 드릴이 열린다 */
  const open = openable(s, course('hip-shoulder-separation'));
  for (const p of picks) assert.ok(open.has(p.id), p.id);
});
test('멈춘 흐름 · 오늘 통증 — 강의를 다 봤어도 레슨 안에서 열 수 있는 드릴이 없다(강의 연습도)', () => {
  const stopped: LessonState = { ...at(issue('opens-early')), stopped: true, note: LESSON_PAIN_TEXT };
  assert.equal(openable(stopped, ALL, 'hip-shoulder-separation').size, 0);
  for (const hold of ['pain', 'painUnknown'] as const) {
    assert.equal(openable(at(issue('opens-early')), ALL, 'hip-shoulder-separation', { ...ROOM, hold }).size, 0, hold);
  }
});
await testA('이어 묻기 — 잠긴 고민에서 조건만 말하면 같은 강의가 그대로 걸리고, 고민이 바뀌면 그 고민의 강의로 다시 건다', async () => {
  const done = new Set<LectureKey>(['hip-shoulder-separation']);
  const c: CourseGateInput = { ready: true, done: (k) => done.has(k) };
  const { room, sent } = roomWith((k) => k !== 'none' && done.has(k));
  room.dispatch({ type: 'pick', target: issue('front-knee-bends') });
  room.send('좁은 곳에서 할래요');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, answer: matched(issue('front-knee-bends'), cond({ tight: true })), left: 3 });
  await settle();
  const still = gatedScreen(room.now(), ROOM, c);
  assert.ok(still.gate.kind === 'locked' && still.gate.lecture.order === 13);
  assert.deepEqual(room.now().conditions, cond({ tight: true }));
  assert.equal(openable(room.now(), c).size, 0);
  room.send('몸이 일찍 열려요');
  sent[1].done({ ok: true, requestId: sent[1].args.requestId, answer: matched(issue('opens-early'), cond({ tight: true })), left: 2 });
  await settle();
  assert.equal(gatedScreen(room.now(), ROOM, c).gate.kind, 'open');
  assert.equal(lessonGateKey(room.now()), 'hip-shoulder-separation');
});
await testA('남아 있던 대화로 돌아옴 — 진도를 다시 읽는 동안은 기다리고(열지 않음), 다른 계정의 빈 진도면 다시 잠근다', async () => {
  const { room, sent } = roomWith(() => true);
  room.send('몸이 일찍 열려요');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, answer: matched(issue('opens-early')), left: 3 });
  await settle();
  const s = room.now();
  const seen = course('hip-shoulder-separation');
  assert.equal(gatedScreen(s, ROOM, seen).gate.kind, 'open');
  assert.ok(openable(s, seen).size > 0);
  /* 다른 투구 칸에 다녀오거나 앱을 다시 열어 진도를 읽는 중 */
  const reading: CourseGateInput = { ready: false, done: () => false };
  const wait = gatedScreen(s, ROOM, reading);
  assert.equal(wait.gate.kind, 'waiting');
  assert.deepEqual(wait.picks, []);
  assert.equal(openable(s, reading).size, 0);
  assert.ok(s.lines.filter((l) => l.role === 'coach').every((l) => !lineShown(l, reading, false)), '코치 말도 감춘다');
  /* 계정이 바뀌어 진도가 비었다 */
  assert.equal(gatedScreen(s, ROOM, NONE).gate.kind, 'locked');
  assert.equal(openable(s, NONE).size, 0);
  /* 같은 계정의 진도가 돌아오면 같은 질문 그대로 — 다시 보내지 않는다 */
  assert.equal(gatedScreen(s, ROOM, seen).gate.kind, 'open');
  assert.equal(sent.length, 1);
});
await testA('드릴만 물음 — 이어진 강의를 보기 전에는 그 드릴도 열 수 없고, 본 뒤에는 그 드릴만 열린다(다시 보내지 않는다)', async () => {
  const done = new Set<LectureKey>();
  const c: CourseGateInput = { ready: true, done: (k) => done.has(k) };
  const { room, sent } = roomWith((k) => k !== 'none' && done.has(k));
  const drillId = LECTURE_PRACTICE.drop[0].id;
  room.send('훅엠 드릴 어떻게 해요?');
  sent[0].done({ ok: true, requestId: sent[0].args.requestId, answer: { kind: 'drill', state: { target: null, conditions: EMPTY_CONDITIONS }, drill: drillId, reply: '뒷다리를 굽혀 낮게 나가요.' }, left: 3 });
  await settle();
  const locked = gatedScreen(room.now(), ROOM, c);
  assert.ok(locked.gate.kind === 'locked' && locked.gate.lecture.key === 'drop');
  assert.equal(locked.note, null);
  assert.equal(openable(room.now(), c).size, 0);
  done.add('drop');
  assert.deepEqual([...openable(room.now(), c)], [drillId]);
  assert.equal(sent.length, 1);
});

/* ─────────────── 본문 자리(R2) — 질문 칸이 본문을 덮지 않는다 ─────────────── */

/**
 * 창 좌표(위 0 → 아래)로 본 세 자리 — 본문(굴리는 영역) · 질문 칸 · 하단바. 화면이 쓰는 같은 셈(space.ts lessonSpace · lessonEdge, dock-lesson.ts lessonSpot)에서 읽는다.
 * R1 은 본문이 창 바닥까지 깔리고 질문 칸이 그 위에 떠 있어, 끝까지 굴리기 전에는 줄이 질문 칸 뒤 · 질문 칸과 하단바 사이로 보였다(GPT 08 측정).
 */
const frames = (o: { winH: number; top: number; cover: number; field: number | null; lift?: number }) => {
  const space = lessonSpace(o.cover, o.field);
  const lift = o.field == null ? 0 : (o.lift ?? 0);
  const spot = lessonSpot({ left: 0, line: 300 }, o.winH, o.cover);
  return {
    space,
    viewport: { top: o.top, bottom: o.winH - lessonEdge(space.reserve, lift) },
    composer: o.field == null ? null : { top: o.winH - spot.bottom - o.field - lift, bottom: o.winH - spot.bottom - lift },
    rail: o.winH - o.cover,
  };
};
/** GPT 08 이 iPhone 16(393 × 852)에서 잰 값 — 본문 115부터, 하단바가 덮는 높이 85, 질문 칸 56.33 */
const QA = { winH: 852, top: 115, cover: 85, field: 56.33 };
const near = (a: number, b: number, eps = 0.05) => Math.abs(a - b) <= eps;

test('본문 자리 — 잰 화면에서 질문 칸은 698.67~755, 본문은 그 위에서 끝난다(R1 은 852 까지 깔렸다)', () => {
  const f = frames(QA);
  assert.ok(near(f.composer!.top, 698.67) && near(f.composer!.bottom, 755), `${f.composer!.top}..${f.composer!.bottom}`);
  assert.ok(f.viewport.bottom <= f.composer!.top - LESSON_SPACE.above + 1e-9, `본문 끝 ${f.viewport.bottom}`);
  /* 다섯째 고민 줄(660.3~726.3) · 고민 더보기(726.3~778.3)가 보이는 부분은 본문 안뿐 — 질문 칸과 겹치는 높이가 없다 */
  for (const [top, bottom] of [[660.3, 726.3], [726.3, 778.3]]) {
    const shownBottom = Math.min(bottom, f.viewport.bottom);
    assert.ok(Math.max(0, shownBottom - Math.max(top, f.composer!.top)) === 0, `${top}..${bottom}`);
  }
});
test('본문 자리 — 질문 칸과 하단바 사이(12)는 본문 밖이다', () => {
  const f = frames(QA);
  assert.ok(near(f.rail - f.composer!.bottom, LESSON_DOCK.gap));
  assert.ok(f.viewport.bottom < f.composer!.bottom && f.viewport.bottom < f.rail);
});
test('본문 자리 — 잰 높이를 그대로 쓴다: 여러 줄 · 큰 글씨로 질문 칸이 커지면 본문 끝이 그만큼 올라간다', () => {
  for (const field of [56, 56.33, 78, 116, 148]) {
    const f = frames({ ...QA, field });
    assert.ok(near(f.viewport.bottom, f.composer!.top - LESSON_SPACE.above), `${field}`);
  }
  assert.ok(frames({ ...QA, field: 116 }).viewport.bottom < frames(QA).viewport.bottom - 59);
});
test('본문 자리 — 자판이 오르내리는 모든 장면에서 본문 끝은 질문 칸 바로 위다', () => {
  const rest = lessonSpot({ left: 0, line: 300 }, QA.winH, QA.cover).bottom;
  const full = 336;
  let top = 0;
  for (let h = 0; h <= full; h += 4) {
    const lift = lessonKeyboardLift(h, rest, full);
    const f = frames({ ...QA, lift });
    assert.ok(near(f.viewport.bottom, f.composer!.top - LESSON_SPACE.above), `자판 ${h}`);
    /* 질문 칸은 자판 뒤로 숨지 않는다 */
    assert.ok(f.composer!.bottom <= QA.winH - h + 1e-9 || h < full, `자판 ${h}`);
    top = f.viewport.bottom;
  }
  /* 다 오르면 질문 칸은 자판 위 keyboardGap, 본문은 그 위 */
  const up = frames({ ...QA, lift: lessonKeyboardLift(full, rest, full) });
  assert.ok(near(up.composer!.bottom, QA.winH - full - LESSON_DOCK.keyboardGap));
  assert.ok(near(top, up.viewport.bottom) && up.viewport.bottom - QA.top > 150, `자판 위 본문 높이 ${up.viewport.bottom - QA.top}`);
});
test('본문 자리 — 질문 칸이 없으면(잠금 · 아직 읽는 중) 자리를 비워 두지 않고 다른 투구 칸처럼 하단바 뒤까지 굴린다', () => {
  const f = frames({ ...QA, field: null, lift: 240 });
  assert.equal(f.space.reserve, 0);
  assert.equal(f.viewport.bottom, QA.winH);
  assert.equal(f.space.pad, QA.cover + 24);
  assert.equal(f.space.fade, 0);
});
test('본문 자리 — 끝까지 굴리면 마지막 줄이 흐려지는 끝자락 위에 온전히 선다', () => {
  const f = frames(QA);
  assert.ok(f.space.fade > 0 && f.space.pad >= f.space.fade, `${f.space.pad} · ${f.space.fade}`);
  /* 끝까지 굴렸을 때 마지막 줄의 밑변 = 본문 끝 − pad */
  assert.ok(f.viewport.bottom - f.space.pad <= f.composer!.top - LESSON_SPACE.above - f.space.fade + 1e-9);
  /* 임의의 큰 여백으로 때우지 않는다 — 질문 칸 위에 남는 빈자리는 끝자락과 숨 한 칸뿐 */
  assert.ok(f.space.pad <= 32);
});
test('본문 자리 — 작은 폰 · 큰 폰에서도 같은 규칙이고 본문이 남는다', () => {
  for (const [winH, top, cover] of [[667, 76, 72], [844, 115, 85], [932, 121, 85], [956, 124, 87]] as const) {
    for (const field of [56, 116]) {
      const f = frames({ winH, top, cover, field });
      assert.ok(near(f.viewport.bottom, f.composer!.top - LESSON_SPACE.above), `${winH}`);
      assert.ok(f.viewport.bottom - f.viewport.top >= 300, `${winH} · ${field} → ${f.viewport.bottom - f.viewport.top}`);
    }
  }
});

test('본문 자리 — 질문 칸이 접혀 높이가 0 으로 재져도(S 가 오가는 동안 · 상세가 덮은 동안) 비운 자리는 출렁이지 않는다', () => {
  let h: number = LESSON_DOCK.field;
  const seen: number[] = [];
  for (const measured of [56, 0, 0, 56.33, 78, 0, 116, 0, 56]) {
    h = lessonFieldHeight(h, measured);
    seen.push(lessonSpace(QA.cover, h).reserve);
  }
  /* 0 은 버리고 마지막으로 잰 높이를 쥔다 — 접힌 동안 본문 끝이 내려갔다 올라오지 않는다 */
  assert.deepEqual(seen, [161, 161, 161, 162, 183, 183, 221, 221, 161]);
  assert.equal(lessonFieldHeight(56, Number.NaN), 56);
  assert.equal(lessonFieldHeight(56, -4), 56);
});

test('본문 자리 — 화면이 이 셈으로 배치한다: 굴리는 본문을 감싼 칸이 질문 칸만큼 비우고, 질문 칸은 그 밖에 있다', () => {
  const src = (name: string) => readFileSync(new URL(`../native/src/pitch/lesson/${name}`, import.meta.url), 'utf8');
  const pane = src('pane.tsx');
  assert.match(pane, /const space = lessonSpace\(bottom, field \? fieldH : null\);/);
  assert.match(pane, /marginBottom: lessonEdge\(reserve, active \? sinkerLessonLift\.value : 0\)/);
  assert.match(pane, /<Animated\.View testID="lesson-viewport" style=\{\[st\.viewport, edge\]\}>\s*<ScrollView/);
  assert.match(pane, /paddingBottom: space\.pad,/);
  assert.match(pane, /onHeight=\{\(h\) => setFieldH\(\(was\) => lessonFieldHeight\(was, h\)\)\}/);
  /* R1 의 배치로 돌아가지 않는다 — 끝 여백만 두기 · 자판 여백을 따로 맡기기 */
  assert.doesNotMatch(pane, /automaticallyAdjustKeyboardInsets/);
  assert.doesNotMatch(pane, /paddingBottom: bottom \+ 24 \+/);
  /* 질문 칸 · 덮는 화면은 굴리는 칸의 형제다(안에 넣으면 본문과 함께 굴러간다) */
  const end = pane.indexOf('</Animated.View>');
  assert.ok(end > 0 && pane.indexOf('<LessonField') > end && pane.indexOf('<CourseList') > end && pane.indexOf('<LecturePlayer') > end);
  /* 강의 화면 — 닫기는 굴리는 칸 밖(위 막대), 돌아가기는 굴리는 칸 밖(하단바 위)에 있고 아래 여백은 하단바가 덮는 높이를 쓴다 */
  const player = src('player.tsx');
  const scroll = [player.indexOf('<ScrollView'), player.indexOf('</ScrollView>')];
  const close = player.indexOf('closeId="lesson-player-close"');
  const back = player.indexOf('testID="lesson-player-return"');
  assert.ok(close > 0 && close < scroll[0], '닫기는 굴리는 칸 앞');
  assert.ok(back > scroll[1], '돌아가기는 굴리는 칸 뒤');
  assert.match(player, /paddingBottom: bottom \+ LESSON_FOOT\.gap/);
  const list = src('course-list.tsx');
  const listClose = list.indexOf('closeId="lesson-course-close"');
  assert.ok(listClose > 0 && listClose < list.indexOf('<ScrollView'), '강의 목록 닫기는 굴리는 칸 앞');
});

/* ─────────────── 화면 글(R2) — 짧게, 되풀이 없이, 무엇이 열렸는지 ─────────────── */

test('강의 줄(R2) — 보이는 글은 짧게: 보던 강의가 있으면 이어서 보기, 아니면 강의(번호 · 제목 · 진도는 화면 읽기와 목록에 — 좁은 폰 · 큰 글씨에서 제목을 밀지 않는다)', () => {
  const fresh = courseEntry({}, false);
  assert.deepEqual([fresh.label, fresh.count], ['강의', '0/21']);
  assert.equal(fresh.spoken, '강의, 다음 강의 · 1강 드리프트, 21강 가운데 0강 봤어요');
  const mid = courseEntry({ drift: { ...progress(true), updated: 1 }, block: { ...progress(false), updated: 5 } }, false);
  assert.deepEqual([mid.label, mid.count], ['이어서 보기', '1/21']);
  assert.equal(mid.spoken, '강의, 이어서 보기 · 13강 블록, 21강 가운데 1강 봤어요');
  const all = courseEntry(Object.fromEntries(COURSE.map((l) => [l.key, { ...progress(true), updated: 1 }])), false);
  assert.deepEqual([all.label, all.count], ['강의', '21/21']);
  assert.match(all.spoken, /모든 강의를 봤어요/);
  /* 진도를 못 읽었으면 보던 강의를 지어내지 않는다 */
  const failed = courseEntry({ block: { ...progress(false), updated: 5 } }, true);
  assert.equal(failed.label, '강의');
  assert.match(failed.spoken, /강의 진도를 불러오지 못했어요/);
  assert.equal(failed.count, '', '본 수도 지어내지 않는다');
  /* 보이는 글에는 숫자가 없고 여섯 자를 넘지 않는다(가장 넓은 20/21 과 함께여도 320pt · 큰 글씨에서 제목이 꺾이지 않는 폭) */
  for (const x of [fresh, mid, all, failed]) assert.ok(!/\d/.test(x.label) && x.label.length <= 6, x.label);
});
test('강의 목록의 줄(R2) — 안 본 강의에는 상태 글을 되풀이하지 않는다(처음 21번 대신 다음 추천 하나)', () => {
  assert.equal(lectureStateText(lectureStatus(undefined), false), null);
  assert.equal(lectureStateText(lectureStatus(undefined), true), '다음 추천');
  assert.equal(lectureStateText(lectureStatus({ ...progress(false), updated: 1 }), false), '33% 봤어요');
  assert.equal(lectureStateText(lectureStatus({ ...progress(false), updated: 1 }), true), '33% 봤어요 · 이어서 보기');
  assert.equal(lectureStateText(lectureStatus({ ...progress(true), updated: 1 }), false), '봤어요');
});
test('강의를 마친 순간(R2) — 무엇이 열렸는지 한 줄: 돌아갈 질문 · 물어본 드릴 · 함께 해 볼 드릴. 멈춤이면 열렸다고 말하지 않는다', () => {
  const ok: Practice = { status: 'ok', ids: ['a', 'b', 'c'], note: null };
  assert.equal(completionLine(ok, { title: '몸이 일찍 열려요', picks: 2, drill: false }), '이제 ‘몸이 일찍 열려요’의 추천 드릴을 볼 수 있어요.');
  assert.equal(completionLine(ok, { title: null, picks: 0, drill: true }), '이제 물어본 드릴을 볼 수 있어요.');
  assert.equal(completionLine(ok, null), '함께 해 볼 드릴 3개가 열렸어요.');
  assert.equal(completionLine({ status: 'ok', ids: ['a'], note: null }, null), '함께 해 볼 드릴 1개가 열렸어요.');
  /* 돌아갈 질문에 지금 추천이 없으면 그 질문의 추천을 말하지 않는다 — 이 강의의 드릴 수만(아래 목록과 같은 수) */
  assert.equal(completionLine(ok, { title: '몸이 일찍 열려요', picks: 0, drill: false }), '함께 해 볼 드릴 3개가 열렸어요.');
  /* 맞는 드릴이 없거나 지금 조건으로 없으면 연습 칸의 말 그대로 — 열렸다고 하지 않는다 */
  assert.equal(completionLine({ status: 'missing', ids: [], note: PRACTICE_MISSING_TEXT }, null), null);
  assert.equal(completionLine({ status: 'empty', ids: [], note: PRACTICE_EMPTY_TEXT }, null), null);
  /* 통증 · 통증 확인 전 · 아프다는 말 — 돌아갈 질문이 있어도(그 화면은 추천을 넘기지 않는다) 드릴이 열렸다고 하지 않는다 */
  assert.equal(completionLine({ status: 'held', ids: [], note: LESSON_PAIN_TEXT }, { title: '몸이 일찍 열려요', picks: 0, drill: false }), null);
  assert.equal(completionLine({ status: 'held', ids: [], note: LESSON_PAIN_TEXT }, null), null);
  /* 아직 진도에 없으면 없다 */
  assert.equal(completionLine({ status: 'locked', ids: [], note: PRACTICE_LOCKED_TEXT }, { title: '몸이 일찍 열려요', picks: 0, drill: false }), null);
});

/* ─────────────── R2 검토 반영 — 독립 검토 두 건과 교차 검증에서 나온 것 ─────────────── */

const lessonSource = (name: string) => readFileSync(new URL(`../native/src/pitch/lesson/${name}`, import.meta.url), 'utf8');
const UNREAD: CourseGateInput = { ready: false, done: () => false };
const FAILED: CourseGateInput = { ready: false, failed: true, done: () => false };
const TARGETS: LessonTarget[] = [...LESSON_ISSUES.map((x) => issue(x.id)), ...(Object.keys(ELEMENT_LECTURE) as LessonElementKey[]).map(element)];
const lectureOfT = (t: LessonTarget): LectureKey => (t.kind === 'issue' ? ISSUE_LECTURE[t.id] : ELEMENT_LECTURE[t.key]);
const PAIN: LessonAnswer = { kind: 'pain', state: { target: null, conditions: EMPTY_CONDITIONS }, reply: LESSON_PAIN_TEXT };
const HOOK = LESSON_DRILL_NAMES['훅엠 드릴'];
const hookAnswer: LessonAnswer = { kind: 'drill', state: { target: null, conditions: EMPTY_CONDITIONS }, drill: HOOK, reply: '뒷다리를 굽혀 낮게 나가요.' };

/* ── 결과 칸의 모습 ── */

test('결과 칸 — 방(오늘 몸 상태 · 드릴 목록)을 못 읽었어도 강의 판정은 한다: 안 본 강의의 질문은 이유 · 동작 자세히를 감추고 강의 안내를 보인다', () => {
  for (const t of TARGETS) {
    const f = resultFace(at(t), null, NONE);
    assert.deepEqual([f.held, f.quiet, f.gate?.kind, f.note], [false, true, 'locked', null], JSON.stringify(t));
    assert.ok(f.gate?.kind === 'locked' && f.gate.lecture.key === lectureOfT(t), JSON.stringify(t));
    const w = resultFace(at(t), null, UNREAD);
    assert.deepEqual([w.held, w.quiet, w.gate?.kind], [false, true, 'waiting']);
    const o = resultFace(at(t), null, course(lectureOfT(t)));
    assert.deepEqual([o.held, o.quiet, o.gate?.kind], [false, false, 'open']);
  }
});
test('결과 칸 — 방이 있고 멈춘 날이 아니면 화면 판정(gatedScreen)과 늘 같다', () => {
  for (const t of TARGETS)
    for (const c of [NONE, ALL, UNREAD])
      for (const hold of [null, 'armSpent'] as const) {
        const v = gatedScreen(at(t), { ...ROOM, hold }, c);
        const f = resultFace(at(t), v, c);
        assert.deepEqual(f.gate, v.gate);
        assert.equal(f.quiet, v.gate.kind !== 'open');
        assert.deepEqual([f.held, f.note], [false, null]);
      }
});
test('결과 칸 — 통증인 날에도 강의를 안 봤으면 이유 · 동작 자세히는 열리지 않는다(통증이 잠금을 풀지 않는다). 강의 안내는 얹지 않고 멈춤을 보인다', () => {
  for (const hold of ['pain', 'painUnknown'] as const)
    for (const t of TARGETS) {
      const room = { ...ROOM, hold };
      const before = resultFace(at(t), gatedScreen(at(t), room, NONE), NONE);
      assert.deepEqual([before.held, before.quiet, before.gate, before.note], [true, true, null, LESSON_HOLD_TEXT[hold]]);
      const seen = resultFace(at(t), gatedScreen(at(t), room, ALL), ALL);
      assert.deepEqual([seen.held, seen.quiet, seen.gate, seen.note], [true, false, null, LESSON_HOLD_TEXT[hold]]);
    }
});
test('아프다고 말한 흐름 — 방을 못 읽었어도 멈춤 글이 남는다(추천 드릴 칸 · 고르기 목록으로 바뀌지 않는다)', () => {
  const hurt = run({ type: 'pick', target: issue('opens-early') }, ask('1', '팔꿈치가 아파요'), reply('1', { ...PAIN, state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS } }));
  for (const c of [NONE, ALL]) {
    const f = resultFace(hurt, null, c);
    assert.deepEqual([f.held, f.note, f.gate], [true, LESSON_PAIN_TEXT, null]);
  }
  /* 고민 없이 아프다고만 했을 때 — 화면 · 화면 읽기가 쓸 한 줄 */
  const bare = run(ask('1', '팔꿈치가 아파요'), reply('1', PAIN));
  assert.equal(stopLine(bare), LESSON_PAIN_TEXT);
  assert.equal(stopLine({ stopped: true, note: null }), LESSON_PAIN_TEXT);
  assert.equal(stopLine(EMPTY_LESSON), null);
  assert.equal(stopLine(at(issue('opens-early'))), null);
});
test('결과 칸 — 팔을 많이 쓴 날(armSpent)은 멈춤이 아니다', () => {
  const s = at(issue('opens-early'));
  const f = resultFace(s, gatedScreen(s, { ...ROOM, hold: 'armSpent' }, ALL), ALL);
  assert.deepEqual([f.held, f.quiet, f.gate?.kind], [false, false, 'open']);
});

/* ─────────────── 진도를 못 읽었을 때 ─────────────── */

test('진도를 못 읽었다 — 끝나지 않는 돌개 대신 그렇게 말하고 다시 불러오게 한다(화면 · 화면 읽기 모두)', () => {
  assert.deepEqual(waitingFace(FAILED), { text: '강의 진도를 불러오지 못했어요.', retry: '다시 불러오기' });
  assert.deepEqual(waitingFace(UNREAD), { text: '강의 진도를 확인하고 있어요.', retry: null });
  const v = gatedScreen(at(issue('opens-early')), ROOM, FAILED);
  assert.equal(v.gate.kind, 'waiting', '열지 않는다');
  assert.equal(v.said, '강의 진도를 불러오지 못했어요.');
  assert.equal(gatedScreen(at(issue('opens-early')), ROOM, UNREAD).said, '강의 진도를 확인하고 있어요.');
  /* 고민 없이 드릴만 물었을 때도 같은 판정 — 화면이 같은 얼굴을 그린다 */
  const drillOnly = gatedScreen({ ...EMPTY_LESSON, focus: HOOK }, ROOM, FAILED);
  assert.deepEqual([drillOnly.gate.kind, drillOnly.drill, drillOnly.said], ['waiting', null, '강의 진도를 불러오지 못했어요.']);
  /* 방을 못 읽은 결과 칸도 같은 판정 */
  assert.equal(resultFace(at(issue('opens-early')), null, FAILED).gate?.kind, 'waiting');
});
test('강의의 드릴 칸 — 진도를 모르면 “끝까지 보면”이라고 하지 않는다', () => {
  const unread = practiceOf('drift', EMPTY_LESSON, ROOM, UNREAD);
  assert.deepEqual([unread.status, unread.note], ['locked', '강의 진도를 확인하고 있어요.']);
  const lost = practiceOf('drift', EMPTY_LESSON, ROOM, FAILED);
  assert.deepEqual([lost.status, lost.note], ['locked', '강의 진도를 불러오지 못했어요.']);
  const unseen = practiceOf('drift', EMPTY_LESSON, ROOM, NONE);
  assert.deepEqual([unseen.status, unseen.note], ['locked', '끝까지 보면 이 강의의 드릴을 볼 수 있어요.']);
  assert.equal(PRACTICE_LOCKED_TEXT, '끝까지 보면 이 강의의 드릴을 볼 수 있어요.');
});
test('끝까지 봤지만 진도에 아직 없는 동안 — 드릴 칸은 “끝까지 보면”이라고 하지 않는다', () => {
  const locked = practiceOf('drift', EMPTY_LESSON, ROOM, NONE);
  assert.equal(practiceText(locked, true), '방금 본 기록이 남으면 이 강의의 드릴을 볼 수 있어요.');
  assert.equal(practiceText(locked, false), '끝까지 보면 이 강의의 드릴을 볼 수 있어요.');
  const held = practiceOf('drift', EMPTY_LESSON, { ...ROOM, hold: 'pain' }, ALL);
  assert.equal(practiceText(held, true), LESSON_HOLD_TEXT.pain, '멈춤은 그대로 말한다');
  assert.equal(practiceText(practiceOf('drift', EMPTY_LESSON, ROOM, ALL), false), null, '드릴이 열렸으면 한 줄이 아니라 목록');
});
await testA('재생 하나의 저장 — 같은 값은 한 번만, 남지 않은 값은 다음에 다시 쓴다(진도를 다시 읽은 뒤 저장이 이어진다)', async () => {
  const calls: boolean[] = [];
  let ok = false;
  const save = createSaver(async () => (calls.push(ok), ok), progress(false));
  save(progress(false));
  assert.equal(calls.length, 0, '처음 값 그대로면 쓰지 않는다');
  save(progress(true));
  save(progress(true));
  assert.equal(calls.length, 1, '쓰는 동안 같은 값을 거듭 쓰지 않는다');
  await settle();
  ok = true;
  save(progress(true));
  await settle();
  save(progress(true));
  assert.deepEqual(calls, [false, true], '남지 않았으면 다시, 남았으면 그만');
});
await testA('진도를 못 읽은 동안 끝까지 본 강의 — 그동안은 열지도 쓰지도 않고, 다시 읽은 뒤 같은 재생의 저장이 다시 가면 남는다', async () => {
  const disk = memory();
  const net = { online: false };
  const s = createCourseStore({ me: async () => { if (!net.online) throw new Error('offline'); return 'u'; }, epoch: () => '1', load: disk.load, save: disk.save, now: () => 1 });
  await s.ensure();
  assert.equal(s.now().status, 'failed');
  const save = createSaver((x) => s.record('drift', x), progress(false));
  save(progress(true));
  await settle();
  assert.deepEqual([s.done('drift'), disk.m.size], [false, 0], '확인 전에는 열지도 쓰지도 않는다');
  net.online = true;
  await s.ensure();
  assert.equal(s.done('drift'), false, '읽기만으로는 생기지 않는다');
  save(progress(true));
  await settle();
  assert.equal(s.done('drift'), true, '같은 재생의 다음 저장이 남긴다');
  assert.ok(disk.m.get(`${COURSE_STORE_PREFIX}u`)!.includes('"drift"'));
});

/* ─────────────── 멈춘 동안의 지난 말 · 연습 칸 · 되물음 ─────────────── */

test('주고받은 말 — 멈춘 동안(아프다는 말 · 오늘 통증 · 통증 확인 전 · 오늘 몸 상태를 아직 모름)에는 지난 추천 · 드릴 설명을 펼쳐도 보이지 않는다', () => {
  const told = run(ask('1', '훅엠 드릴 어떻게 해요?'), reply('1', hookAnswer));
  const c = course('drop');
  const line = told.lines.at(-1)!;
  assert.equal(line.about, 'drop');
  assert.equal(painHeld(told, ROOM), false);
  assert.ok(lineShown(line, c, painHeld(told, ROOM)), '평소에는 보인다');
  const hurt = [ask('2', '팔꿈치가 아파요'), reply('2', PAIN)].reduce(lessonReduce, told);
  assert.equal(hurt.stopped, true);
  assert.equal(painHeld(hurt, ROOM), true);
  assert.ok(!lineShown(line, c, painHeld(hurt, ROOM)), '아프다고 말한 뒤');
  for (const hold of ['pain', 'painUnknown'] as const) assert.ok(!lineShown(line, c, painHeld(told, { ...ROOM, hold })), hold);
  assert.ok(lineShown(line, c, painHeld(told, { ...ROOM, hold: 'armSpent' })), '팔을 많이 쓴 날은 멈춤이 아니다');
  assert.ok(!lineShown(line, c, painHeld(told, null)), '오늘 몸 상태를 모르면 드릴 글을 보이지 않는다');
  /* 멈춤의 말 자체는 보인다. 강의를 다 봐도 멈춘 동안에는 드릴 글이 돌아오지 않는다 */
  const stop = hurt.lines.at(-1)!;
  assert.equal(stop.text, LESSON_PAIN_TEXT);
  assert.ok(lineShown(stop, c, true));
  assert.ok(!lineShown(line, ALL, true));
  /* 추천 답의 말(강의 표시가 붙은 줄)도 같다 */
  const matched = run(ask('1', '몸이 일찍 열려요'), reply('1', { kind: 'match', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, result: null as never, reply: '골랐어요.' }));
  assert.equal(matched.lines.at(-1)!.about, 'hip-shoulder-separation');
  assert.ok(!lineShown(matched.lines.at(-1)!, ALL, true));
});
test('연습 칸 — 통증인 날에는 강의를 보기 전에도 멈춤을 말한다(끝까지 보면 드릴을 볼 수 있다고 약속하지 않는다)', () => {
  for (const hold of ['pain', 'painUnknown'] as const)
    for (const c of [NONE, ALL, UNREAD]) {
      const p = practiceOf('drift', EMPTY_LESSON, { ...ROOM, hold }, c);
      assert.deepEqual([p.status, p.ids, p.note], ['held', [], LESSON_HOLD_TEXT[hold]]);
    }
  /* 팔을 많이 쓴 날은 멈춤이 아니다 — 잠금이 먼저 */
  assert.equal(practiceOf('drift', EMPTY_LESSON, { ...ROOM, hold: 'armSpent' }, NONE).status, 'locked');
});
test('연습 칸 — 방을 못 읽은 동안: 아프다고 했으면 멈춤, 강의를 안 봤으면 잠김, 봤으면 드릴 목록을 기다린다', () => {
  const hurt = run(ask('1', '팔꿈치가 아파요'), reply('1', PAIN));
  assert.deepEqual([practiceOf('drift', hurt, null, ALL).status, practiceOf('drift', hurt, null, ALL).note], ['held', LESSON_PAIN_TEXT]);
  assert.equal(practiceOf('drift', EMPTY_LESSON, null, NONE).status, 'locked');
  const wait = practiceOf('drift', EMPTY_LESSON, null, ALL);
  assert.deepEqual([wait.status, wait.ids, wait.note], ['empty', [], '드릴 목록을 불러오는 중이에요.']);
});
test('잠긴 질문에서 되물음이 오면 물음 한 줄이 보기 단추 위에 남는다(풀이는 그대로 감춘다) — 레슨 밖이라는 한 줄이 먼저다', () => {
  const clarify = (options: LessonIssueId[]): LessonAnswer => ({ kind: 'clarify', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, options, reply: '어떤 고민에 가까운가요?' });
  const s = run({ type: 'pick', target: issue('opens-early') }, ask('1', '잘 모르겠어요'), reply('1', clarify(['arm-late', 'front-knee-bends'])));
  for (const c of [NONE, UNREAD]) {
    const v = gatedScreen(s, ROOM, c);
    assert.deepEqual([v.note, v.said, v.options, v.picks, v.drill, v.result], [LESSON_CLARIFY_TEXT, LESSON_CLARIFY_TEXT, ['arm-late', 'front-knee-bends'], [], null, null]);
  }
  assert.equal(gatedScreen(s, ROOM, NONE).gate.kind, 'locked');
  /* 되물음이 없으면 예전 그대로 — 풀이 한 줄을 넘기지 않는다 */
  assert.equal(gatedScreen(at(issue('opens-early')), ROOM, NONE).note, null);
  /* 되물음 뒤에 레슨 밖의 말을 하면 — 보기 단추는 남고(상태 그대로), 한 줄은 레슨 밖이라는 말이다 */
  const out = [ask('2', '오늘 비 와요?'), reply('2', { kind: 'scope', state: { target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT })].reduce(lessonReduce, s);
  const v = gatedScreen(out, ROOM, NONE);
  assert.deepEqual([v.note, v.said, v.options.length], [LESSON_SCOPE_TEXT, LESSON_SCOPE_TEXT, 2]);
});
test('강의에 이어지지 않은 드릴을 물은 뒤 레슨 밖의 말 — 되묻는 글이 아니라 레슨 밖이라는 한 줄을 그대로 말한다', () => {
  const loose = pickable.find((d) => lectureOfDrill(d.id) === null)!;
  const t = run(ask('1', '이 드릴 알려 주세요'), reply('1', { kind: 'drill', state: { target: null, conditions: EMPTY_CONDITIONS }, drill: loose.id, reply: '천천히 해요.' }));
  assert.deepEqual([gatedScreen(t, ROOM, ALL).gate.kind, gatedScreen(t, ROOM, ALL).note], ['clarify', LESSON_CLARIFY_TEXT]);
  const out = [ask('2', '오늘 비 와요?'), reply('2', { kind: 'scope', state: { target: null, conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT })].reduce(lessonReduce, t);
  const v = gatedScreen(out, ROOM, ALL);
  assert.deepEqual([v.gate.kind, v.note, v.said, v.drill], ['clarify', LESSON_SCOPE_TEXT, LESSON_SCOPE_TEXT, null]);
  assert.ok(v.options.length >= 2);
});
test('짚은 드릴 칸의 설명 — 드릴 설명만. 레슨 밖이라는 한 줄을 드릴 설명 자리에 쓰지 않는다', () => {
  const s = run(ask('1', '훅엠 드릴 어떻게 해요?'), reply('1', hookAnswer));
  const v = gatedScreen(s, ROOM, course('drop'));
  assert.deepEqual([v.drill?.id, drillNote(v)], [HOOK, '뒷다리를 굽혀 낮게 나가요.']);
  const out = [ask('2', '오늘 비 와요?'), reply('2', { kind: 'scope', state: { target: null, conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT })].reduce(lessonReduce, s);
  const w = gatedScreen(out, ROOM, course('drop'));
  assert.deepEqual([w.drill?.id, w.note, drillNote(w)], [HOOK, LESSON_SCOPE_TEXT, null]);
  assert.equal(drillNote(gatedScreen(at(issue('opens-early')), ROOM, ALL)), null, '짚은 드릴이 없으면 없다');
});

/* ─────────────── 강의를 마친 순간의 한 줄 ─────────────── */

const CONDS: LessonConditions[] = [EMPTY_CONDITIONS, cond({ noBall: true }), cond({ tools: [] }), cond({ noThrow: true }), cond({ tight: true })];
test('마친 순간의 한 줄 — 돌아갈 질문의 추천을 말하는 것은 그 질문에 실제로 추천이 있을 때뿐이다(강의의 연습 목록으로 짐작하지 않는다)', () => {
  let said = 0;
  let other = 0;
  for (const t of TARGETS)
    for (const conditions of CONDS)
      for (const cap of [null, 0, 1] as const)
        for (const hold of [null, 'armSpent', 'pain', 'painUnknown'] as const) {
          const room = { ...ROOM, cap, hold };
          const s = at(t, conditions);
          const key = lectureOfT(t);
          const c = course(key);
          const view = gatedScreen(s, room, c);
          const practice = practiceOf(key, s, room, c);
          const line = completionLine(practice, returnOf(view, '질문'));
          const tag = `${JSON.stringify(t)} ${JSON.stringify(conditions)} cap=${cap} hold=${hold}`;
          if (view.picks.length > 0) {
            assert.equal(line, '이제 ‘질문’의 추천 드릴을 볼 수 있어요.', tag);
            said += 1;
          } else {
            /* 추천이 없으면 질문의 추천을 말하지 않는다 — 이 강의의 드릴이 열렸으면 그 수만(화면 아래 목록과 같은 수) */
            assert.equal(line, practice.status === 'ok' ? `함께 해 볼 드릴 ${practice.ids.length}개가 열렸어요.` : null, tag);
            if (hold === 'pain' || hold === 'painUnknown') assert.equal(line, null, tag);
            other += 1;
          }
        }
  assert.ok(said > 0 && other > 0, `${said} ${other}`);
});
test('마친 순간의 한 줄 — 드릴만 물은 질문은 그 드릴을 볼 수 있을 때만 물어본 드릴이라고 말한다. 잠김 · 방을 못 읽음 · 멈춤이면 열렸다고 하지 않는다', () => {
  const s = run(ask('1', '훅엠 드릴 어떻게 해요?'), reply('1', hookAnswer));
  const c = course('drop');
  const open = gatedScreen(s, ROOM, c);
  assert.equal(open.drill?.id, HOOK);
  assert.deepEqual(returnOf(open, null), { title: null, picks: 0, drill: true });
  assert.equal(completionLine(practiceOf('drop', s, ROOM, c), returnOf(open, null)), '이제 물어본 드릴을 볼 수 있어요.');
  /* 그 드릴을 지금은 볼 수 없으면(영상 없음) 물어본 드릴이 열렸다고 하지 않는다 — 이 강의의 다른 드릴 수만 */
  const gone = { ...ROOM, library: LIB.map((x) => (x.id === HOOK ? { ...x, playable: false } : x)) };
  const rest = practiceOf('drop', s, gone, c);
  assert.equal(completionLine(rest, returnOf(gatedScreen(s, gone, c), null)), `함께 해 볼 드릴 ${rest.ids.length}개가 열렸어요.`);
  /* 아직 잠겼거나(진도에 남기 전) 방을 못 읽었으면 말하지 않는다 */
  assert.equal(completionLine(practiceOf('drop', s, ROOM, NONE), returnOf(gatedScreen(s, ROOM, NONE), null)), null);
  assert.deepEqual(returnOf(null, '질문'), { title: '질문', picks: 0, drill: false });
  /* 멈춘 날 */
  for (const hold of ['pain', 'painUnknown'] as const) {
    const room = { ...ROOM, hold };
    assert.equal(completionLine(practiceOf('drop', s, room, c), returnOf(gatedScreen(s, room, c), null)), null, hold);
  }
});
test('마친 순간의 한 줄 — 돌아갈 질문이 없으면 이 강의와 함께 해 볼 드릴 수(멈춤 · 없음 · 잠김이면 말하지 않는다)', () => {
  const ok = practiceOf('drift', EMPTY_LESSON, ROOM, ALL);
  assert.equal(completionLine(ok, null), `함께 해 볼 드릴 ${ok.ids.length}개가 열렸어요.`);
  assert.equal(completionLine(practiceOf('layback', EMPTY_LESSON, ROOM, ALL), null), null);
  assert.equal(completionLine(practiceOf('drift', EMPTY_LESSON, { ...ROOM, hold: 'pain' }, ALL), null), null);
  assert.equal(completionLine(practiceOf('drift', EMPTY_LESSON, ROOM, NONE), null), null);
});
test('마친 순간을 화면 읽기에 — 한 번만. 열린 것 · 못 남긴 까닭이 늦게 오면 그 줄만 한 번 더, 이미 마친 강의를 다시 열 때는 말하지 않는다', () => {
  const say = completionSay;
  const OPEN = '이제 ‘질문’의 추천 드릴을 볼 수 있어요.';
  const LOST = unsavedLine(true, false, 'failed')!.text;
  /* 이미 마친 강의를 다시 열었다 — 다시 끝까지 봐도, 한 줄이 늦게 와도 말하지 않는다 */
  assert.deepEqual(say(toldAt(true), '드리프트', { complete: true, opened: '함께 해 볼 드릴 3개가 열렸어요.', unsaved: null }), { told: toldAt(true), say: null });
  /* 아직 안 마쳤다 */
  const t0 = toldAt(false);
  assert.deepEqual(say(t0, '드리프트', { complete: false, opened: null, unsaved: null }), { told: t0, say: null });
  /* 마치는 순간 한 줄이 함께 온다 */
  const both = say(t0, '드리프트', { complete: true, opened: OPEN, unsaved: null });
  assert.equal(both.say, `드리프트 강의를 마쳤어요. ${OPEN}`);
  assert.equal(say(both.told, '드리프트', { complete: true, opened: OPEN, unsaved: null }).say, null);
  /* 마친 순간에는 아직 없고(방을 늦게 읽음) 뒤에 온다 */
  const first = say(t0, '드리프트', { complete: true, opened: null, unsaved: null });
  assert.equal(first.say, '드리프트 강의를 마쳤어요.');
  assert.equal(say(first.told, '드리프트', { complete: true, opened: null, unsaved: null }).say, null);
  const late = say(first.told, '드리프트', { complete: true, opened: OPEN, unsaved: null });
  assert.equal(late.say, OPEN);
  assert.equal(say(late.told, '드리프트', { complete: true, opened: OPEN, unsaved: null }).say, null);
  /* 진도에 못 남겼다 → 다시 불러와 남긴 뒤 열렸다 */
  const lost = say(t0, '드리프트', { complete: true, opened: null, unsaved: LOST });
  assert.equal(lost.say, `드리프트 강의를 마쳤어요. ${LOST}`);
  assert.equal(say(lost.told, '드리프트', { complete: true, opened: null, unsaved: LOST }).say, null);
  assert.equal(say(lost.told, '드리프트', { complete: true, opened: OPEN, unsaved: null }).say, OPEN);
});

/* ─────────────── 기다리던 질문을 거두는 까닭 ─────────────── */

type Ai = { ready: boolean; why?: string };
/** 보냄 → 서버가 자리를 잡음 → 답이 오기 전에 이용 상태를 다시 읽음 → 값을 치른 답이 옴 */
async function lateAnswer(ai: Ai) {
  const sent: { args: LessonAskWire; ok: (r: LessonReplyWire) => void }[] = [];
  const room = createLessonRoom({ ask: (args) => new Promise((ok) => sent.push({ args, ok })), epoch: () => 1, newId: () => 'q1', later: () => () => undefined, onBlocked: () => undefined, onClosed: () => undefined });
  room.dispatch({ type: 'pick', target: issue('opens-early') });
  room.send('공 없이');
  if (dropsPending(ai) && room.now().pending !== null) room.dispatch({ type: 'cancel' });
  sent[0].ok({ ok: true, requestId: 'q1', left: 0, answer: answerOf(sent[0].args.state, { ...EMPTY_READING, ball: 'without' }, ROOM) });
  await settle();
  return room.now();
}
for (const why of ['daily', 'budget'])
  await testA(`기다리는 질문이 쥔 마지막 자리(${why})는 그 질문을 거두지 않는다 — 값을 치른 답이 보인다`, async () => {
    assert.equal(dropsPending({ ready: false, why }), false);
    const s = await lateAnswer({ ready: false, why });
    assert.equal(s.conditions.noBall, true, '늦은 답의 조건');
    assert.equal(s.lines.at(-1)?.role, 'coach', '질문과 답이 남는다');
  });
for (const why of ['consent', 'age', 'paid', 'locked', 'off', 'key', '모르는 까닭'])
  await testA(`이용 조건(${why})이 바뀌면 지금처럼 거두고 늦은 답을 쓰지 않는다`, async () => {
    assert.equal(dropsPending({ ready: false, why }), true);
    const s = await lateAnswer({ ready: false, why });
    assert.deepEqual([s.pending, s.conditions.noBall, s.lines.length], [null, false, 0]);
  });
await testA('쓸 수 있으면 거두지 않는다 · 까닭이 없는 막힘은 거둔다', async () => {
  assert.equal(dropsPending({ ready: true }), false);
  assert.equal(dropsPending({ ready: false }), true);
  assert.equal((await lateAnswer({ ready: true })).conditions.noBall, true);
});

/* ─────────────── 드릴 → 강의 ─────────────── */

/* 손으로 적은 표 — LECTURE_PRACTICE 나 고르는 규칙에서 셈하지 않는다. 연결이나 등급을 바꾸면 여기서 드러난다 */
const MAIN: readonly [string, number][] = [
  ['레그 리프트 드리프트', 1],
  ['레그 리프트 드리프트 → 힌지', 1],
  ['밴드 저항 레터럴 푸시 투 베이스', 1],
  ['다르빗슈 드릴', 2],
  ['레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전', 2],
  ['스위치 풋 드롭 힌지 스로우', 3],
  ['훅엠 드릴', 4],
  ['기쿠치 드릴', 4],
  ['뎁스 드롭 힌지 스로우', 4],
  ['스트레치 스로우 (작은 공)', 5],
  ['롤인 스로우', 5],
  ['스텝백 스로우 드릴', 5],
  ['라소 드릴', 9],
  ['8자 리듬 로커', 9],
  ['호버 드릴', 9],
  ['레터럴 힌지 바운드 + 정지', 10],
  ['힙 스위블', 11],
  ['핸드홀드 고관절 내회전', 11],
  ['Hip rotation + turn', 11],
  ['막대 스플릿 스탠스 분리 회전', 12],
  ['스플릿 스탠스 스로우', 12],
  ['Hip-Shoulder Separation V2 (Stop & go)', 12],
  ['지지 홀드 TKE', 13],
  ['글러브손 밴드 앞발 블로킹', 13],
  ['몸통 밴드 앞발 블로킹 섀도피칭', 13],
  ['회전 무릎 슬램', 14],
  ['피벗 픽오프', 14],
  ['힌지 홉 스로우 (작은 메디신볼)', 14],
  ['무릎 꿇고 짧은 팔 스로우', 18],
  ['앞다리 찹 스로우 (큰 공)', 20],
  ['스플릿 스탠스 슬램 (큰 공)', 20],
];
test('드릴만 물으면 — 곁 목적으로만 이은 강의가 주제 그대로 이은 강의를 두고 앞을 막지 않는다', () => {
  const wrong: string[] = [];
  for (const [title, id] of Object.entries(LESSON_DRILL_NAMES)) {
    const key = lectureOfDrill(id);
    if (!key) continue;
    const direct = COURSE.filter((l) => LECTURE_PRACTICE[l.key].some((p) => p.id === id && p.status === 'supported')).map((l) => l.key);
    if (direct.length && !direct.includes(key)) wrong.push(`${title}: ${lectureOf(key).order}강 ${key} 이(가) 막음, 주제 그대로는 ${direct.join(' · ')}`);
  }
  assert.deepEqual(wrong, []);
});
test('드릴 → 먼저 볼 강의 표 — 이어진 드릴 31개를 손으로 적은 답과 견준다', () => {
  assert.deepEqual(MAIN.map(([t]) => [t, lectureOf(lectureOfDrill(LESSON_DRILL_NAMES[t])!).order]), MAIN.map((r) => [...r]));
  const linked = new Set(COURSE.flatMap((l) => LECTURE_PRACTICE[l.key].map((p) => p.id)));
  assert.deepEqual(new Set(MAIN.map(([t]) => LESSON_DRILL_NAMES[t])), linked, '새로 이은 드릴은 이 표에도 적는다');
});
test('8자 리듬 로커 · Hip-Shoulder Separation V2 만 물음 — 9강 · 12강을 묻고, 그 강의를 봤으면 바로 연다(곁으로 이은 6 · 10강만 봐서는 열리지 않는다)', () => {
  for (const [title, main, side] of [
    ['8자 리듬 로커', 'arm-at-contact', 'hand-break'],
    ['Hip-Shoulder Separation V2 (Stop & go)', 'hip-shoulder-separation', 'front-foot-contact'],
  ] as const) {
    const answer: LessonAnswer = { kind: 'drill', state: { target: null, conditions: EMPTY_CONDITIONS }, drill: LESSON_DRILL_NAMES[title], reply: `${title} 방법이에요.` };
    const state = run(ask('1', `${title} 어떻게 해요?`), reply('1', answer));
    assert.equal(answerLecture(answer), main, title);
    const g = lessonGate(state, NONE);
    assert.ok(g.kind === 'locked' && g.lecture.key === main, title);
    assert.equal(gatedScreen(state, ROOM, course(side)).drill, null, `${title} — ${side} 만 봄`);
    assert.equal(gatedScreen(state, ROOM, course(main)).drill?.id, LESSON_DRILL_NAMES[title], `${title} — ${main} 을 봄`);
    assert.ok(lessonHistory(state, course(main).done).some((l) => l.text.includes('방법이에요')));
    assert.ok(!lessonHistory(state, course(side).done).some((l) => l.text.includes('방법이에요')));
    /* 강의의 연습 목록은 그대로다 — 6 · 7 · 10강을 본 사람은 그 강의 화면에서 이 드릴을 볼 수 있다 */
    assert.ok(practiceOf(side, EMPTY_LESSON, ROOM, course(side)).ids.includes(LESSON_DRILL_NAMES[title]));
  }
  assert.ok(COURSE.every((l) => LECTURE_PRACTICE[l.key].every((p) => !('secondary' in p))), '곁들인 연결 표시는 쓰지 않는다(등급 하나로 정한다)');
});

/* ─────────────── 강의 줄 · 돌아가기 · 재생 화면 끝 ─────────────── */

test('돌아갈 질문 — 강의가 그 질문을 여는 것이었을 때만 돌아와 답의 맨 위부터 보인다. 이미 열린 질문에서 강의를 다시 본 것이면 굴린 자리를 지킨다', () => {
  const s = at(issue('opens-early'));
  assert.equal(returnIntentOf(s, 'block', NONE), null, '이 질문의 강의가 아니면 기억하지 않는다');
  assert.equal(returnIntentOf(EMPTY_LESSON, 'drift', NONE), null);
  assert.deepEqual(returnIntentOf(s, 'hip-shoulder-separation', NONE), { lecture: 'hip-shoulder-separation', target: issue('opens-early'), opens: true });
  assert.deepEqual(returnIntentOf(s, 'hip-shoulder-separation', UNREAD), { lecture: 'hip-shoulder-separation', target: issue('opens-early'), opens: true });
  assert.deepEqual(returnIntentOf(s, 'hip-shoulder-separation', ALL), { lecture: 'hip-shoulder-separation', target: issue('opens-early'), opens: false });
  const drillOnly = run(ask('1', '훅엠 드릴 어떻게 해요?'), reply('1', hookAnswer));
  assert.deepEqual(returnIntentOf(drillOnly, 'drop', NONE), { lecture: 'drop', target: null, opens: true });
  assert.ok(returnFits(returnIntentOf(s, 'hip-shoulder-separation', NONE), s));
});
test('강의 화면의 끝 여백 — 돌아가기 단추를 재기 전 한 장면에도 줄지 않고, 잰 뒤에는 마지막 줄이 단추 · 흐려지는 끝자락 위에 선다', () => {
  const F = LESSON_FOOT;
  assert.deepEqual(F, { top: 8, button: 52, gap: 12, fade: 20, end: 4 });
  for (const cover of [76, 85, 146, 155]) {
    const plain = playerEnd(cover, 0, false);
    assert.equal(plain, cover + 24);
    const known = F.top + F.button + cover + F.gap;
    const first = playerEnd(cover, 0, true);
    assert.equal(first, known + F.fade + F.end, '재기 전에는 아는 높이로');
    assert.ok(first >= plain);
    assert.equal(playerEnd(cover, known, true), first, '잰 높이가 같으면 그대로');
    assert.equal(playerEnd(cover, known + 30, true), known + 30 + F.fade + F.end, '큰 글씨로 단추가 커지면 잰 높이로');
    assert.equal(playerEnd(cover, known, true) - known - F.fade, F.end, '마지막 줄은 끝자락 위에 온전히');
    assert.equal(playerEnd(cover, 999, false), plain, '단추가 없으면 잰 높이가 남아 있어도 쓰지 않는다');
  }
  /* 잰 화면(하단바가 덮는 높이 85): 단추 157, 끝 여백 181 */
  assert.equal(playerEnd(85, 157, true), 181);
  /* 끝자락도 같은 높이 위에 선다 — 재기 전 한 장면에 단추 밑으로 내려가지 않는다 */
  assert.deepEqual([lessonFootHeight(85, 0), lessonFootHeight(85, 157), lessonFootHeight(85, 190)], [157, 157, 190]);
  assert.match(lessonSource('player.tsx'), /lift=\{lessonFootHeight\(bottom, footH\)\}/);
});

/* ─────────────── 화면 배선(원문) ─────────────── */

test('화면 배선(R2 검토) — 결과 칸 · 지난 말 · 연습 칸 · 거두기 · 돌아가기가 위의 셈을 쓴다', () => {
  const pane = lessonSource('pane.tsx');
  const player = lessonSource('player.tsx');
  assert.match(pane, /resultFace\(s, view, course\)/, '결과 칸의 모습');
  assert.doesNotMatch(pane, /const gate = held \? null : \(view\?\.gate \?\? null\)/, '방이 없다고 잠금을 풀지 않는다');
  assert.match(pane, /lineShown\(l, course, painHeld\(s, room\)\)/, '멈춘 동안의 지난 말');
  assert.match(pane, /practiceOf\(lecture, s, room, course, roomFailed\)/, '연습 칸은 방이 없어도 같은 셈 — 못 읽은 것과 읽는 중을 가른다');
  assert.doesNotMatch(pane, /드릴 목록을 불러오는 중이에요/, '글은 ts 하나에서');
  assert.match(pane, /dropsPending\(data\.ai\)/, '거두는 까닭');
  assert.doesNotMatch(pane, /if \(data && !ready && asking\) lessonRoom\.dispatch/, '한도로 막혔다고 기다리던 질문을 거두지 않는다');
  assert.match(pane, /failed: courseView\.status === 'failed'/, '진도를 못 읽음');
  assert.match(pane, /!s\.target && gateNow\?\.kind === 'waiting'/, '고민 없는 드릴 질문도 같은 얼굴');
  assert.match(pane, /returnIntentOf\(s, key, course\)/);
  assert.match(pane, /returnOf\(view, asked\)/, '돌아갈 질문의 지금 추천');
  assert.match(pane, /bareScreen\(s, course\)/, '멈춤 · 레슨 밖 · 되묻기의 글은 방이 없어도');
  assert.match(pane, /const reload = \(\) => \{\n\s+void courseStore\.ensure\(\);\n\s+void load\(\);/, '다시 불러오기는 진도도 다시 읽는다');
  assert.match(pane, /onRefresh=\{\(\) => \{\n\s+void courseStore\.ensure\(\);/, '당겨서 새로고침도');
  assert.match(player, /const back = kept && onReturn \? onReturn : null;/, '진도에 남은 뒤에만 돌아가기를 권한다');
  assert.match(player, /playerEnd\(bottom, footH, back !== null\)/);
  assert.match(player, /completionSay\(/);
  assert.match(player, /createSaver\(courseStore\.writer\(key\), /, '저장은 이 재생의 계정에만');
  assert.doesNotMatch(player, /'끝까지 보면 이 강의의 드릴을 볼 수 있어요\.'/, '글은 ts practiceOf 하나에서');
  assert.match(player, /paddingBottom: bottom \+ LESSON_FOOT\.gap/);
});

/* ─────────────── R2 최종 검토 반영 ─────────────── */

const NO_DRILLS = COURSE.filter((l) => LECTURE_PRACTICE[l.key].length === 0).map((l) => l.key);

/* ── 계정이 바뀐 뒤의 늦은 저장 ── */

/** 계정 확인을 손으로 끝내는 진도 — 로그인 세대(epoch)도 손으로 바꾼다 */
function heldStore() {
  const disk = memory();
  const calls: { ok: (id: string | null) => void; fail: () => void }[] = [];
  const world = { epoch: 'e1' };
  const store = createCourseStore({
    me: () => new Promise<string | null>((ok, fail) => calls.push({ ok, fail: () => fail(new Error('offline')) })),
    epoch: () => world.epoch,
    load: disk.load,
    save: disk.save,
    now: () => 1,
  });
  return { disk, calls, store, world };
}
await testA('늦은 저장은 계정을 넘지 않는다 — 다시 불러오기가 걸린 채 로그아웃하고 다른 계정이 들어와도 앞사람의 시청은 남지 않는다', async () => {
  const w = heldStore();
  const first = w.store.ensure();
  w.calls[0].fail();
  await first;
  assert.equal(w.store.now().status, 'failed');
  const keep = w.store.writer('drift');
  assert.equal(await keep(progress(true)), false, '못 읽은 동안은 남지 않는다');
  /* A 가 다시 불러오기를 눌렀다 — 계정 확인이 걸려 있는 동안 로그아웃하고 B 가 들어온다 */
  const retry = w.store.ensure().then(() => keep(progress(true)));
  w.store.reset();
  const b = w.store.ensure();
  w.calls[2].ok('B');
  await b;
  assert.equal(w.store.now().owner, 'B');
  w.calls[1].fail();
  assert.equal(await retry, false, '앞사람의 저장은 버린다');
  assert.equal(w.store.done('drift'), false, 'B 의 질문이 열리지 않는다');
  await settle();
  assert.equal(w.disk.m.has(COURSE_STORE_PREFIX + 'B'), false, 'B 의 열쇠에 쓰지 않는다');
});
await testA('같은 계정이면 다시 불러온 뒤 남는다 — 진도를 못 읽은 채 본 강의도, 읽는 중에 연 재생도', async () => {
  const w = heldStore();
  const first = w.store.ensure();
  w.calls[0].fail();
  await first;
  const keep = w.store.writer('drift');
  const again = w.store.ensure();
  w.calls[1].ok('A');
  await again;
  assert.equal(await keep(progress(true)), true);
  assert.equal(w.store.done('drift'), true);
  const v = heldStore();
  const loading = v.store.ensure();
  const early = v.store.writer('block');
  assert.equal(await early(progress(true)), false, '읽는 중');
  v.calls[0].ok('A');
  await loading;
  assert.equal(await early(progress(true)), true);
  assert.equal(v.store.done('block'), true);
});
await testA('비우지 않고 세대만 바뀌어 다른 계정이 읽혀도 — 앞 계정으로 남기던 저장은 새 계정에 쓰지 않는다. 같은 계정이 다시 읽히면 이어 남긴다', async () => {
  const w = heldStore();
  const a = w.store.ensure();
  w.calls[0].ok('A');
  await a;
  const keep = w.store.writer('drift');
  /* 한 번도 쓰지 않은 저장도 만들 때 읽혀 있던 계정을 제 계정으로 안다 */
  const fresh = w.store.writer('block');
  assert.equal(await keep(progress(false)), true);
  w.world.epoch = 'e2';
  const b = w.store.ensure();
  w.calls[1].ok('B');
  await b;
  assert.equal(await keep(progress(true)), false);
  assert.equal(w.store.done('drift'), false);
  assert.equal(await fresh(progress(true)), false, '쓰기 전이었어도');
  assert.equal(w.store.done('block'), false);
  /* 비밀번호를 바꾼 것처럼 세대만 바뀌고 같은 계정 */
  const v = heldStore();
  const one = v.store.ensure();
  v.calls[0].ok('A');
  await one;
  const same = v.store.writer('drift');
  v.world.epoch = 'e2';
  const two = v.store.ensure();
  v.calls[1].ok('A');
  await two;
  assert.equal(await same(progress(true)), true);
  assert.equal(v.store.done('drift'), true);
});
await testA('로그아웃했다가 같은 계정으로 다시 들어오면 — 제 계정을 알던 저장은 이어 남긴다. 제 계정을 모르던 저장은 비운 뒤로는 쓰지 않는다(누구 것인지 알 수 없다)', async () => {
  const w = heldStore();
  const a = w.store.ensure();
  w.calls[0].ok('A');
  await a;
  const known = w.store.writer('drift');
  assert.equal(await known(progress(false)), true);
  w.store.reset();
  assert.equal(await known(progress(true)), false, '비운 동안에는 쓰지 않는다');
  const again = w.store.ensure();
  w.calls[1].ok('A');
  await again;
  assert.equal(await known(progress(true)), true, '같은 계정');
  assert.equal(w.store.done('drift'), true);
  /* 진도를 못 읽은 채 만든 저장 — 비운 뒤 같은 번호의 계정이 읽혀도 쓰지 않는다 */
  const v = heldStore();
  const first = v.store.ensure();
  v.calls[0].fail();
  await first;
  const unknown = v.store.writer('drift');
  v.store.reset();
  const next = v.store.ensure();
  v.calls[1].ok('A');
  await next;
  assert.equal(await unknown(progress(true)), false);
  assert.equal(v.store.done('drift'), false);
});

/* ── 나눠 본 강의 ── */

await testA('나눠 본 것을 합쳐 끝까지 본 셈이면 마친 것이다 — 자연스러운 끝과 90% 가 서로 다른 재생에서 와도. 모자라면 아니다', async () => {
  const mk = async () => {
    const w = heldStore();
    const a = w.store.ensure();
    w.calls[0].ok('A');
    await a;
    return w.store;
  };
  const half = (from: number, to: number, ended: boolean) => ({ spans: [[from, to] as const], ended, complete: false, position: to, duration: D });
  const s1 = await mk();
  await s1.record('drift', half(0, 16, false));
  await s1.record('drift', half(15, D, true));
  assert.equal(s1.done('drift'), true, '0~16 과 15~끝');
  const s2 = await mk();
  await s2.record('drift', half(29, D, true));
  await s2.record('drift', half(0, 20, false));
  assert.equal(s2.done('drift'), false, '끝만 보고 앞의 3분의 2 — 90% 에 못 미친다');
  const s3 = await mk();
  await s3.record('drift', half(0, 16, false));
  await s3.record('drift', half(15, D, false));
  assert.equal(s3.done('drift'), false, '다 덮었어도 자연스러운 끝이 없으면 아니다');
});

/* ── 강의의 드릴 칸이 하는 약속 ── */

test('드릴이 없는 강의는 보기 전 · 본 뒤 · 진도를 모를 때 · 방을 못 읽은 때 모두 같은 말을 한다 — 끝까지 보면 드릴을 볼 수 있다고 하지 않는다', () => {
  assert.equal(NO_DRILLS.length, 4);
  for (const key of NO_DRILLS)
    for (const room of [ROOM, null])
      for (const c of [NONE, ALL, UNREAD, FAILED]) {
        const p = practiceOf(key, EMPTY_LESSON, room, c);
        assert.deepEqual([p.status, p.ids, p.note], ['missing', [], PRACTICE_MISSING_TEXT], `${key} ${c === NONE ? 'none' : c === ALL ? 'all' : c === UNREAD ? 'unread' : 'failed'}`);
        assert.equal(practiceText(p, true), PRACTICE_MISSING_TEXT, '못 남긴 동안에도');
        assert.equal(practiceText(p, false), PRACTICE_MISSING_TEXT);
      }
});
test('끝까지 보면 드릴을 볼 수 있다고 했으면 본 뒤에 드릴이 있다 — 오늘 몸 상태 · 수준 · 조건으로 이미 없는 줄 알면 미리 그렇게 말한다', () => {
  let promised = 0;
  let dry = 0;
  for (const l of COURSE)
    for (const conditions of CONDS)
      for (const cap of [null, 0, 1, 2] as const)
        for (const hold of [null, 'armSpent'] as const) {
          const room = { ...ROOM, cap, hold };
          const s = { ...EMPTY_LESSON, conditions };
          const before = practiceOf(l.key, s, room, NONE);
          const after = practiceOf(l.key, s, room, ALL);
          const why = `${l.key} ${JSON.stringify(conditions)} ${cap} ${hold}`;
          if (before.note === PRACTICE_LOCKED_TEXT) {
            promised += 1;
            assert.equal(after.status, 'ok', why);
          } else {
            dry += 1;
            assert.deepEqual([before.status, before.note], [after.status, after.note], `${why} — 보기 전과 본 뒤가 같은 말`);
            assert.deepEqual(before.ids, []);
          }
        }
  assert.ok(promised > 100 && dry > 100, `${promised} ${dry}`);
  /* 방을 아직 못 읽었으면 알 수 없다 — 그때는 잠김 한 줄 */
  assert.equal(practiceOf('drop', EMPTY_LESSON, null, NONE).note, PRACTICE_LOCKED_TEXT);
});
test('팔을 많이 쓴 날이라 이 강의의 드릴이 모두 빠졌으면 그 까닭을 말한다 — 조건 탓이면 조건 탓이라고', () => {
  let rest = 0;
  for (const l of COURSE) {
    const open = practiceOf(l.key, EMPTY_LESSON, ROOM, ALL);
    const spent = practiceOf(l.key, EMPTY_LESSON, { ...ROOM, hold: 'armSpent' }, ALL);
    if (open.status === 'ok' && spent.status === 'empty') {
      rest += 1;
      assert.equal(spent.note, PRACTICE_REST_TEXT, l.key);
    }
  }
  assert.ok(rest >= 5, String(rest));
  assert.equal(PRACTICE_REST_TEXT, '오늘 팔을 많이 써서 이 강의의 드릴은 쉬어요.');
  /* 수준(기초)으로 빠진 것은 팔 탓이 아니다 */
  const capped = COURSE.map((l) => practiceOf(l.key, EMPTY_LESSON, { ...ROOM, cap: 0 }, ALL)).filter((p: Practice) => p.status === 'empty');
  assert.ok(capped.length > 0);
  for (const p of capped) assert.equal(p.note, PRACTICE_EMPTY_TEXT);
  /* 팔을 많이 쓴 날이어도 조건이 먼저 다 뺐으면 조건 탓 */
  const both = practiceOf('drop', { ...EMPTY_LESSON, conditions: cond({ noThrow: true, noBall: true, tools: [], tight: true }) }, { ...ROOM, hold: 'armSpent' }, ALL);
  assert.deepEqual([both.status, both.note], ['empty', PRACTICE_EMPTY_TEXT]);
});
test('드릴 목록 · 진도를 못 읽었으면 그렇게 말하고 다시 불러오게 한다 — 읽는 중이면 단추가 없다', () => {
  const loading = practiceOf('drift', EMPTY_LESSON, null, ALL);
  assert.deepEqual([loading.status, loading.note, loading.retry ?? null], ['empty', PRACTICE_LOADING_TEXT, null]);
  const failed = practiceOf('drift', EMPTY_LESSON, null, ALL, true);
  assert.deepEqual([failed.status, failed.note, failed.retry], ['empty', '드릴 목록을 불러오지 못했어요.', '다시 불러오기']);
  assert.deepEqual(roomFace(true), { text: '드릴 목록을 불러오지 못했어요.', retry: '다시 불러오기' });
  assert.deepEqual(roomFace(false), { text: PRACTICE_LOADING_TEXT, retry: null });
  const unread = practiceOf('drift', EMPTY_LESSON, ROOM, FAILED);
  assert.deepEqual([unread.status, unread.note, unread.retry], ['locked', LESSON_UNREAD_TEXT, '다시 불러오기']);
  assert.equal(practiceOf('drift', EMPTY_LESSON, ROOM, UNREAD).retry ?? null, null);
  /* 방을 못 읽은 것은 강의를 본 뒤의 일이다 — 보기 전에는 잠김 */
  assert.equal(practiceOf('drift', EMPTY_LESSON, null, NONE, true).note, PRACTICE_LOCKED_TEXT);
  /* 다시 불러오기가 없는 줄에는 retry 칸이 없다(예전 모양 그대로) */
  assert.deepEqual(practiceOf('drift', EMPTY_LESSON, ROOM, NONE), { status: 'locked', ids: [], note: PRACTICE_LOCKED_TEXT });
});

/* ── 끝까지 봤지만 진도에 아직 없다 ── */

test('끝까지 봤지만 진도에 아직 없다 — 남기는 중 · 다시 불러오기. 진도를 읽었으면 곧 남으니 아무 말도 하지 않는다', () => {
  assert.equal(unsavedLine(false, false, 'failed'), null, '아직 다 안 봤다');
  assert.equal(unsavedLine(true, true, 'ready'), null);
  assert.deepEqual(unsavedLine(true, false, 'loading'), { text: '방금 본 기록을 남기고 있어요.', retry: null });
  assert.deepEqual(unsavedLine(true, false, 'idle'), { text: '방금 본 기록을 남기고 있어요.', retry: null });
  assert.deepEqual(unsavedLine(true, false, 'failed'), { text: '강의 진도를 불러오지 못했어요. 방금 본 기록은 아직 남지 않았어요.', retry: '다시 불러오기' });
  assert.equal(unsavedLine(true, false, 'ready'), null, '읽힌 진도에는 바로 남는다 — 잠깐 스치는 거짓 한 줄을 두지 않는다');
  assert.equal(PRACTICE_UNSAVED_TEXT, '방금 본 기록이 남으면 이 강의의 드릴을 볼 수 있어요.');
  for (const face of [unsavedLine(true, false, 'failed'), unsavedLine(true, false, 'loading')]) assert.doesNotMatch(face?.text ?? '', /못해 본|[—–]/);
});

/* ── 방을 못 읽었을 때 ── */

const HOVER = LESSON_DRILL_NAMES['호버 드릴'];
const hoverAnswer: LessonAnswer = { kind: 'drill', state: { target: null, conditions: EMPTY_CONDITIONS }, drill: HOVER, reply: '공을 든 손을 잠깐 띄워 둬요.' };
const SCOPE: LessonAnswer = { kind: 'scope', state: { target: null, conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT };
test('방(오늘 몸 상태 · 드릴 목록)을 못 읽어도 방과 상관없는 것은 그대로 보인다 — 멈춤 · 레슨 밖 · 되묻기와 보기 · 강의 판정', () => {
  /* 멈춤 */
  const hurt = run(ask('1', '팔꿈치가 아파요'), reply('1', PAIN));
  assert.deepEqual(bareScreen(hurt, NONE), { gate: { kind: 'open' }, note: LESSON_PAIN_TEXT, said: LESSON_PAIN_TEXT, options: [], needsRoom: false });
  /* 레슨 밖 · 되묻기 — 방이 있을 때와 같은 글 · 같은 보기 */
  const scope = run(ask('1', '오늘 날씨 어때요?'), reply('1', SCOPE));
  const vague = run(ask('1', '잘 안 돼요'), reply('1', answerOf({ target: null, conditions: EMPTY_CONDITIONS }, { ...EMPTY_READING, intent: 'clarify' }, ROOM)));
  assert.ok(vague.options.length > 0, '되묻는 답');
  for (const s of [scope, vague])
    for (const c of [NONE, ALL, UNREAD, FAILED]) {
      const bare = bareScreen(s, c);
      const full = gatedScreen(s, ROOM, c);
      assert.deepEqual([bare.gate, bare.note, bare.said, bare.options], [full.gate, full.note, full.said, full.options]);
      assert.ok(bare.note, '한 줄이 있다');
      assert.equal(bare.needsRoom, false);
    }
  /* 강의 판정이 선 질문(잠김 · 진도 확인 · 되묻기)은 방이 있을 때와 같다 */
  const asked = run(ask('1', '훅엠 드릴 어떻게 해요?'), reply('1', hookAnswer));
  const odd = run(ask('1', '이 드릴 어때요?'), reply('1', { ...hookAnswer, drill: 'no-such-drill' }));
  for (const s of [asked, odd, ...TARGETS.map((t) => at(t)), { ...at(issue('opens-early')), note: LESSON_SCOPE_TEXT }, { ...at(issue('opens-early')), options: ['arm-late' as LessonIssueId] }])
    for (const c of [NONE, UNREAD, FAILED]) {
      const bare = bareScreen(s, c);
      const full = gatedScreen(s, ROOM, c);
      assert.notEqual(full.gate.kind, 'open');
      assert.deepEqual([bare.gate, bare.note, bare.said, bare.options], [full.gate, full.note, full.said, full.options]);
    }
  /* 강의를 본 드릴 질문 — 드릴 설명은 방을 읽어야 보인다(자격을 모른 채 보이지 않는다) */
  const open = bareScreen(asked, ALL);
  assert.deepEqual([open.gate.kind, open.note, open.said, open.needsRoom], ['open', null, null, true]);
  assert.equal(bareScreen({ ...asked, note: LESSON_SCOPE_TEXT }, ALL).note, LESSON_SCOPE_TEXT);
  /* 고른 질문 — 결과 칸이 제 자리에서 기다린다 */
  assert.equal(bareScreen(at(issue('opens-early')), ALL).needsRoom, false);
});

/* ── 짚은 드릴이 지금은 자격이 없다 ── */

test('드릴만 물은 질문 — 강의를 본 뒤 그 드릴이 지금은 볼 수 없는 드릴이면 그렇게 말한다(아무 말 없이 비지 않는다)', () => {
  const asked = run(ask('1', '호버 드릴 어떻게 해요?'), reply('1', hoverAnswer));
  assert.equal(lectureOfDrill(HOVER), 'arm-at-contact');
  const fine = gatedScreen(asked, ROOM, ALL);
  assert.deepEqual([fine.drill?.id, fine.note], [HOVER, hoverAnswer.reply]);
  const spent = gatedScreen(asked, { ...ROOM, hold: 'armSpent' }, ALL);
  assert.deepEqual([spent.gate.kind, spent.drill, spent.note, spent.said], ['open', null, '오늘 팔을 많이 써서 물어본 드릴은 쉬어요.', '오늘 팔을 많이 써서 물어본 드릴은 쉬어요.']);
  const gone = gatedScreen(asked, { ...ROOM, library: LIB.filter((d) => d.id !== HOVER) }, ALL);
  assert.deepEqual([gone.drill, gone.note, gone.said], [null, '물어본 드릴은 지금 볼 수 없어요.', '물어본 드릴은 지금 볼 수 없어요.']);
  assert.equal(drillNote(gone), null, '드릴 설명이 아니다');
  /* 레슨 밖이라는 한 줄은 남는다 — 고른 질문이 있어도 */
  for (const s of [{ ...asked, note: LESSON_SCOPE_TEXT }, { ...asked, target: issue('opens-early'), note: LESSON_SCOPE_TEXT }]) {
    const v = gatedScreen(s, { ...ROOM, hold: 'armSpent' }, ALL);
    assert.deepEqual([v.drill, v.note, v.said], [null, LESSON_SCOPE_TEXT, LESSON_SCOPE_TEXT]);
  }
  /* 고른 질문이 있으면 그 질문의 추천 · 까닭이 그대로다(물어본 드릴 한 줄로 덮지 않는다) */
  const picked = { ...asked, target: issue('opens-early') };
  const base = gatedScreen({ ...picked, focus: null, note: null }, { ...ROOM, hold: 'armSpent' }, ALL);
  const withGone = gatedScreen(picked, { ...ROOM, hold: 'armSpent' }, ALL);
  assert.deepEqual([withGone.note, withGone.picks], [base.note, base.picks]);
  /* 어느 드릴을 물었든 · 팔을 많이 쓴 날이든 조용히 비지 않는다 */
  let quiet = 0;
  for (const l of COURSE)
    for (const p of LECTURE_PRACTICE[l.key])
      for (const hold of [null, 'armSpent'] as const)
        for (const conditions of CONDS) {
          const s = { ...EMPTY_LESSON, focus: p.id, note: '이렇게 해요.', conditions, lines: asked.lines };
          const v = gatedScreen(s, { ...ROOM, hold }, ALL);
          if (!v.drill && !v.note) quiet += 1;
          if (v.drill) assert.equal(v.note, '이렇게 해요.');
          else assert.equal(v.said, v.note);
        }
  assert.equal(quiet, 0);
});

/* ── 강의 줄 · 목록의 본 수 ── */

test('진도를 못 읽었으면 0강을 봤다고 하지 않는다 — 강의 줄은 수를 비우고, 목록은 강의 수만 말한다', () => {
  const failed = courseEntry({}, true);
  assert.deepEqual([failed.label, failed.count], ['강의', '']);
  assert.equal(failed.spoken, '강의, 강의 진도를 불러오지 못했어요');
  assert.doesNotMatch(failed.spoken, /0강/);
  const ok = courseEntry({}, false);
  assert.deepEqual([ok.label, ok.count], ['강의', '0/21']);
  assert.match(ok.spoken, /21강 가운데 0강 봤어요$/);
  assert.deepEqual(seenCount(1, 2, true), { text: '1/2', spoken: '2강 가운데 1강 봤어요' });
  assert.deepEqual(seenCount(0, 2, false), { text: '강의 2개', spoken: '강의 2개' }, '2강(둘째 강의)으로 읽히지 않게');
});

/* ── 최종 검토가 찾은 시험의 빈틈 ── */

test('연습 칸 — 아프다고 한 흐름은 강의를 보기 전 · 진도를 모를 때 · 방을 못 읽은 때에도 멈춤이 먼저다', () => {
  const hurt = run(ask('1', '팔꿈치가 아파요'), reply('1', PAIN));
  for (const room of [ROOM, null])
    for (const c of [NONE, ALL, UNREAD, FAILED]) {
      const p = practiceOf('drift', hurt, room, c);
      assert.deepEqual([p.status, p.ids, p.note], ['held', [], LESSON_PAIN_TEXT]);
    }
  assert.equal(practiceOf('drift', { ...hurt, note: null }, ROOM, NONE).note, LESSON_PAIN_TEXT, '한 줄이 비어도 멈춤은 말한다');
  /* 드릴이 없는 강의에서도 멈춤이 먼저 */
  assert.equal(practiceOf('layback', hurt, ROOM, ALL).status, 'held');
  assert.equal(practiceOf('layback', EMPTY_LESSON, { ...ROOM, hold: 'pain' }, ALL).status, 'held');
});
test('연습 칸 — 고른 조건(공 없이 · 장비 없이 · 던지기 없이 · 좁은 곳) · 수준 · 팔을 많이 쓴 날을 모두 지켜 다시 고른다', () => {
  let narrowed = 0;
  for (const l of COURSE)
    for (const conditions of CONDS)
      for (const cap of [null, 0, 1] as const)
        for (const hold of [null, 'armSpent'] as const) {
          const room = { ...ROOM, cap, hold };
          const p = practiceOf(l.key, { ...EMPTY_LESSON, conditions }, room, ALL);
          assert.deepEqual(p.ids, LECTURE_PRACTICE[l.key].map((x) => x.id).filter((id) => eligibleDrill(id, conditions, LIB, room)), `${l.key} ${JSON.stringify(conditions)} ${cap} ${hold}`);
          if (p.status === 'ok') assert.equal(p.note, hold === 'armSpent' ? LESSON_HOLD_TEXT.armSpent : null);
          if (conditions !== EMPTY_CONDITIONS && cap === null && hold === null && p.ids.length < practiceOf(l.key, EMPTY_LESSON, ROOM, ALL).ids.length) narrowed += 1;
        }
  assert.ok(narrowed > 0, '조건이 실제로 줄인 강의가 있어야 이 시험이 뜻이 있다');
});
test('마친 순간을 화면 읽기에 — 못 남긴 까닭도 늦게 오면 그 줄만 한 번 더, 이미 마친 강의를 다시 열었으면 그 까닭도 말하지 않는다', () => {
  const LOST = unsavedLine(true, false, 'failed')!.text;
  const first = completionSay(toldAt(false), '드리프트', { complete: true, opened: null, unsaved: null });
  const late = completionSay(first.told, '드리프트', { complete: true, opened: null, unsaved: LOST });
  assert.equal(late.say, LOST);
  assert.equal(completionSay(late.told, '드리프트', { complete: true, opened: null, unsaved: LOST }).say, null);
  /* 다시 불러왔는데도 남길 수 없으면 까닭이 바뀐 것이다 — 그 말도 한 번 */
  const waiting = completionSay(late.told, '드리프트', { complete: true, opened: null, unsaved: null });
  assert.equal(waiting.say, null);
  const never = completionSay(waiting.told, '드리프트', { complete: true, opened: null, unsaved: LESSON_REFUSED_TEXT });
  assert.equal(never.say, LESSON_REFUSED_TEXT);
  assert.equal(completionSay(never.told, '드리프트', { complete: true, opened: null, unsaved: LESSON_REFUSED_TEXT }).say, null);
  assert.equal(completionSay(toldAt(true), '드리프트', { complete: true, opened: null, unsaved: LESSON_REFUSED_TEXT }).say, null);
  assert.equal(completionSay(toldAt(true), '드리프트', { complete: true, opened: null, unsaved: LOST }).say, null);
});
test('짚은 드릴이 없으면 드릴 설명도 없다 — 비었거나 줄인 까닭의 한 줄을 드릴 설명으로 세지 않는다', () => {
  const s = at(issue('opens-early'));
  for (const room of [{ ...ROOM, library: [] }, { ...ROOM, hold: 'armSpent' as const }]) {
    const v = gatedScreen(s, room, ALL);
    assert.ok(v.note && !v.drill, '까닭 한 줄은 있고 짚은 드릴은 없다');
    assert.equal(drillNote(v), null);
  }
});
await testA('재생 하나의 저장 — 저장이 던져도 다음에 다시 쓰고, 먼저 보낸 값이 늦게 실패해도 새로 남은 값을 거듭 쓰지 않는다. 이어 볼 자리만 바뀌어도 쓴다', async () => {
  let n = 0;
  const boom = createSaver(() => ((n += 1), Promise.reject(new Error('disk'))), progress(false));
  boom(progress(true));
  await settle();
  boom(progress(true));
  assert.equal(n, 2);
  const done: ((ok: boolean) => void)[] = [];
  const save = createSaver(() => new Promise<boolean>((r) => done.push(r)), progress(false));
  save(progress(false, { position: 12 }));
  save(progress(true));
  assert.equal(done.length, 2, '이어 볼 자리만 바뀌어도 쓴다');
  done[1](true);
  done[0](false);
  await settle();
  save(progress(true));
  assert.equal(done.length, 2, '늦은 실패가 새 값의 표시를 지우지 않는다');
});
await testA('폰에 쓰지 못한 진도는 남았다고 하지 않는다 — 저장이 실패하면 record 가 false, 재생의 저장이 다음에 다시 쓴다', async () => {
  const disk = memory();
  let fail = true;
  let writes = 0;
  const store = createCourseStore({ me: async () => 'A', epoch: () => 'e', load: disk.load, save: async (k: string, v: unknown) => { writes += 1; if (fail) throw new Error('disk full'); await disk.save(k, v); }, now: () => 1 });
  await store.ensure();
  const keep = createSaver(store.writer('drift'), progress(false));
  keep(progress(true));
  await settle();
  assert.equal(disk.m.size, 0);
  fail = false;
  keep(progress(true));
  await settle();
  assert.equal(writes, 2, '같은 값이어도 남지 않았으면 다시 쓴다');
  assert.ok(disk.m.has(COURSE_STORE_PREFIX + 'A'));
  assert.match(lessonSource('course-store.ts'), /trySaveJson/, '폰 저장소가 실패를 알려 주는 쓰기를 쓴다');
  assert.doesNotMatch(lessonSource('course-store.ts'), /save: saveJson/);
});
test('작은 약속들 — 질문의 추천이 먼저 · 같은 강의의 다른 고민 · 진도를 읽기 전의 done · 비었을 때의 글 · 앞말의 강의 조건', () => {
  assert.equal(completionLine({ status: 'ok', ids: ['a'], note: null }, { title: '몸이 일찍 열려요', picks: 2, drill: true }), '이제 ‘몸이 일찍 열려요’의 추천 드릴을 볼 수 있어요.');
  assert.ok(!returnFits({ lecture: 'drift', target: issue('stuck-at-leg-lift') }, at(issue('velocity-stuck'))), '1강을 함께 쓰는 다른 고민');
  const lying: CourseGateInput = { ready: false, done: () => true };
  const told = run(ask('1', '훅엠 드릴 어떻게 해요?'), reply('1', hookAnswer));
  assert.ok(!lineShown(told.lines.at(-1)!, lying, false));
  assert.equal(returnIntentOf(at(issue('opens-early')), 'hip-shoulder-separation', lying)?.opens, true);
  assert.equal(PRACTICE_EMPTY_TEXT, '이 강의의 드릴 가운데 지금 조건에 맞는 것이 없어요.');
  assert.match(lessonSource('store.ts'), /open: \(key\) => courseStore\.done\(key\),/);
});

/* ── 마지막 검토 반영 ── */

test('강의 줄 — 진도를 읽는 동안에도 0강을 봤다고 하지 않고 1강을 권하지 않는다', () => {
  const x = courseEntry({}, false, false);
  assert.deepEqual([x.label, x.count], ['강의', '']);
  assert.equal(x.spoken, '강의, 강의 진도를 확인하고 있어요');
  assert.doesNotMatch(x.spoken, /0강|다음 강의/);
  /* 읽은 때의 글은 그대로(화면 검사가 읽는다) */
  assert.equal(courseEntry({}, false, true).spoken, '강의, 다음 강의 · 1강 드리프트, 21강 가운데 0강 봤어요');
  assert.deepEqual(courseEntry({}, false), courseEntry({}, false, true));
  assert.match(lessonSource('course-list.tsx'), /courseEntry\(view\.items, view\.status === 'failed', view\.status === 'ready'\)/);
});
await testA('진도를 한 번도 못 읽은 채 본 강의 — 비우지 않고 세대만 바뀌어 다른 계정이 읽히면 그 계정에 남기지 않는다', async () => {
  const w = heldStore();
  const a = w.store.ensure();
  w.calls[0].fail();
  await a;
  const keep = w.store.writer('drift');
  assert.equal(await keep(progress(true)), false);
  w.world.epoch = 'e2';
  const b = w.store.ensure();
  w.calls[1].ok('B');
  await b;
  assert.equal(await keep(progress(true)), false);
  assert.equal(w.store.done('drift'), false);
  /* 읽는 중에 열어 한 번도 쓰지 않은 저장 — 그새 읽힌 계정이 있어도, 세대가 바뀌어 다른 계정이 읽히면 쓰지 않는다 */
  const v = heldStore();
  const loading = v.store.ensure();
  const early = v.store.writer('block');
  v.calls[0].ok('A');
  await loading;
  v.world.epoch = 'e2';
  const next = v.store.ensure();
  v.calls[1].ok('B');
  await next;
  assert.equal(await early(progress(true)), false);
  assert.equal(v.store.done('block'), false);
});
await testA('읽기 전에 만든 저장은 처음 남긴 계정을 제 계정으로 삼는다 — 세대만 바뀌어 다른 계정이 읽히면 쓰지 않는다. 세대가 바뀐 뒤에 연 재생은 새 계정의 것', async () => {
  const w = heldStore();
  const first = w.store.ensure();
  w.calls[0].fail();
  await first;
  const keep = w.store.writer('drift');
  const a = w.store.ensure();
  w.calls[1].ok('A');
  await a;
  assert.equal(await keep(progress(false)), true);
  w.world.epoch = 'e2';
  const later = w.store.writer('coil');
  const b = w.store.ensure();
  w.calls[2].ok('B');
  await b;
  assert.equal(await keep(progress(true)), false);
  assert.equal(w.store.done('drift'), false);
  assert.equal(await later(progress(true)), true, '새 계정에서 연 재생');
  await settle();
  const kept = JSON.parse(w.disk.m.get(COURSE_STORE_PREFIX + 'B')!).items.demo;
  assert.deepEqual(Object.keys(kept), ['coil'], 'B 의 열쇠에는 B 의 재생만');
});
await testA('나눠 본 몫 — 90% 에 조금 모자라면 끝에 닿았어도 아니고, 다른 판의 몫은 합치지 않는다', async () => {
  let revision = 'demo-r1';
  const store = createCourseStore({ me: async () => 'A', epoch: () => 'e', load: async () => null, save: async () => {}, now: () => 1, media: () => ({ namespace: 'demo', revision, demo: true }) });
  await store.ensure();
  const part = (from: number, to: number, ended: boolean) => ({ spans: [[from, to] as const], ended, complete: false, position: to, duration: D });
  await store.record('drift', part(0, 13, false));
  await store.record('drift', part(17, D, true));
  assert.equal(store.done('drift'), false, '87%');
  await store.record('drift', part(13, 15, false));
  assert.equal(store.done('drift'), true, '93%');
  await store.record('coil', part(0, 16, false));
  revision = 'demo-r2';
  await store.record('coil', part(15, D, true));
  assert.equal(store.done('coil'), false, '앞 판에서 본 몫은 새 판의 것이 아니다');
  await store.record('drift', part(0, 1, false));
  assert.equal(store.done('drift'), false, '앞 판에서 마친 것도');
});
test('오늘 팔을 쉰다는 말은 그 멈춤만 없으면 볼 수 있을 때만 — 수준 · 조건이 먼저 다 뺐으면 조건 탓, 하나라도 팔 때문에 빠졌으면 팔', () => {
  let level = 0;
  let chips = 0;
  for (const l of COURSE)
    for (const conditions of CONDS)
      for (const cap of [null, 0, 1] as const) {
        const s = { ...EMPTY_LESSON, conditions };
        const p = practiceOf(l.key, s, { ...ROOM, cap, hold: 'armSpent' }, NONE);
        if (p.status !== 'empty') continue;
        const byArm = practiceOf(l.key, s, { ...ROOM, cap }, ALL).status === 'ok';
        assert.equal(p.note, byArm ? PRACTICE_REST_TEXT : PRACTICE_EMPTY_TEXT, `${l.key} ${JSON.stringify(conditions)} ${cap}`);
        if (!byArm && cap !== null) level += 1;
        if (!byArm && conditions !== EMPTY_CONDITIONS) chips += 1;
      }
  assert.ok(level > 0 && chips > 0, `${level} ${chips}`);
  const spent = { ...ROOM, hold: 'armSpent' as const };
  /* 좁은 곳 + 기초 — 팔을 안 썼어도 없다 */
  const tight = { ...EMPTY_LESSON, conditions: cond({ tight: true }) };
  assert.equal(practiceOf('drift', tight, { ...ROOM, cap: 0 }, ALL).status, 'empty');
  assert.equal(practiceOf('drift', tight, { ...spent, cap: 0 }, ALL).note, PRACTICE_EMPTY_TEXT);
  /* 하나는 수준, 하나는 팔 */
  assert.equal(practiceOf('drop', EMPTY_LESSON, { ...spent, cap: 1 }, ALL).note, PRACTICE_REST_TEXT);
});
test('강의의 드릴 칸 — 진도를 못 읽었어도 오늘은 맞는 드릴이 없는 줄 알면 약속하지 않는다(기록이 남으면 드릴을 볼 수 있다고 하지 않는다)', () => {
  let dry = 0;
  for (const l of COURSE)
    for (const conditions of CONDS)
      for (const cap of [null, 0, 1] as const)
        for (const hold of [null, 'armSpent'] as const)
          for (const c of [UNREAD, FAILED]) {
            const room = { ...ROOM, cap, hold };
            const s = { ...EMPTY_LESSON, conditions };
            const after = practiceOf(l.key, s, room, ALL);
            const now = practiceOf(l.key, s, room, c);
            const why = `${l.key} ${JSON.stringify(conditions)} ${cap} ${hold}`;
            if (after.status === 'ok') {
              assert.deepEqual([now.status, now.note], ['locked', waitingFace(c).text], why);
              continue;
            }
            dry += 1;
            assert.deepEqual([now.status, now.note, now.retry], [after.status, after.note, undefined], `${why} — 읽은 뒤와 같은 말`);
            assert.equal(practiceText(now, true), after.note, `${why} — 못 남긴 동안에도`);
          }
  assert.ok(dry > 100, String(dry));
  /* 방을 못 읽었으면 알 수 없다 — 진도 이야기가 먼저 */
  assert.deepEqual(practiceOf('drop', EMPTY_LESSON, null, FAILED).note, LESSON_UNREAD_TEXT);
});
test('방을 못 읽은 채 답이 왔을 때 화면 읽기가 말할 한 줄 — 드릴 답은 드릴 목록, 고른 질문은 추천 드릴(화면의 글과 같게)', () => {
  const drillAsked = run(ask('1', '훅엠 드릴 어떻게 해요?'), reply('1', hookAnswer));
  assert.equal(roomWait(bareScreen(drillAsked, ALL), drillAsked, false), '드릴 목록을 불러오는 중이에요.');
  assert.equal(roomWait(bareScreen(drillAsked, ALL), drillAsked, true), '드릴 목록을 불러오지 못했어요.');
  const picked = at(issue('opens-early'));
  assert.equal(roomWait(bareScreen(picked, ALL), picked, false), '추천 드릴을 불러오는 중이에요.');
  assert.equal(roomWait(bareScreen(picked, ALL), picked, true), '추천 드릴을 불러오지 못했어요.');
  /* 기다릴 것이 없는 때 — 잠김 · 진도 확인 · 멈춤 · 되묻기 · 레슨 밖은 제 말이 있다 */
  assert.equal(roomWait(bareScreen(picked, NONE), picked, true), null);
  assert.equal(roomWait(bareScreen(picked, UNREAD), picked, true), null);
  const hurt = run(ask('1', '팔꿈치가 아파요'), reply('1', PAIN));
  assert.equal(roomWait(bareScreen(hurt, ALL), hurt, true), null);
  const none = run(ask('1', '오늘 날씨 어때요?'), reply('1', { kind: 'scope', state: { target: null, conditions: EMPTY_CONDITIONS }, reply: LESSON_SCOPE_TEXT }));
  assert.equal(roomWait(bareScreen(none, ALL), none, true), null);
  /* 고른 질문 안에서도 — 멈춤 · 레슨 밖의 말이 먼저다 */
  const hurtPicked = [ask('1', '팔꿈치가 아파요'), reply('1', PAIN)].reduce((x, e) => lessonReduce(x, e), at(issue('opens-early')));
  assert.ok(hurtPicked.target);
  assert.equal(roomWait(bareScreen(hurtPicked, ALL), hurtPicked, true), null);
});

/* ── 폰에 못 쓴 진도(GPT 08 검수 03:04 · 03:46) ── */

const failingStore = () => {
  /** hold — 쓰기를 걸어 두었다가 시험이 풀 때 끝난다 */
  const world = { fail: true, epoch: 'e', me: 'A', hold: null as Promise<void> | null };
  const disk = new Map<string, string>();
  const make = () =>
    createCourseStore({
      me: async () => world.me,
      epoch: () => world.epoch,
      load: async (k) => (disk.has(k) ? JSON.parse(disk.get(k)!) : null),
      save: async (k, v) => {
        const { fail, hold } = world;
        await hold;
        if (fail) throw new Error('disk full');
        disk.set(k, JSON.stringify(v));
      },
      now: () => 1,
      media: () => ({ namespace: 'demo', revision: 'demo-r1', demo: true }),
    });
  return { world, disk, make, store: make() };
};
await testA('폰에 못 쓴 진도는 못 썼다고 안다 — 이 세션에서는 열려 있고, 다시 쓰면 걷히고, 앱을 다시 켜도 남는다', async () => {
  const w = failingStore();
  await w.store.ensure();
  assert.equal(w.store.now().unwritten, false);
  assert.equal(await w.store.writer('drift')(progress(true)), false);
  assert.equal(w.store.done('drift'), true);
  assert.equal(w.store.now().unwritten, true);
  assert.equal(w.store.snapshot().unwritten, true, '화면이 읽는 값에도');
  /* 다시 해도 못 쓰면 그대로 */
  assert.equal(await w.store.rewrite(), false);
  assert.equal(w.store.now().unwritten, true);
  /* 앱을 다시 켰다 — 못 쓴 것은 정말 없다(그래서 알려야 한다) */
  const relaunched = w.make();
  await relaunched.ensure();
  assert.equal(relaunched.done('drift'), false);
  w.world.fail = false;
  assert.equal(await w.store.rewrite(), true);
  assert.equal(w.store.now().unwritten, false);
  const again = w.make();
  await again.ensure();
  assert.equal(again.done('drift'), true);
});
await testA('못 쓴 진도는 다음 강의의 저장이 함께 쓴다. 밀린 것이 없으면 다시 쓰지 않는다', async () => {
  const w = failingStore();
  await w.store.ensure();
  await w.store.record('drift', progress(true));
  w.world.fail = false;
  await w.store.record('coil', progress(false));
  assert.equal(w.store.now().unwritten, false);
  assert.deepEqual(Object.keys(JSON.parse(w.disk.get(COURSE_STORE_PREFIX + 'A')!).items.demo).sort(), ['coil', 'drift']);
  w.disk.clear();
  assert.equal(await w.store.rewrite(), false);
  assert.equal(w.disk.size, 0);
});
await testA('못 썼다는 표시도 그 계정의 것 — 비우면 걷히고, 늦게 끝난 실패가 다음 사람에게 붙지 않는다', async () => {
  const w = failingStore();
  await w.store.ensure();
  let free = () => {};
  w.world.hold = new Promise<void>((r) => (free = r));
  const late = w.store.record('drift', progress(true));
  await settle();
  w.world.hold = null;
  w.store.reset();
  w.world.me = 'B';
  w.world.epoch = 'e2';
  await w.store.ensure();
  assert.equal(w.store.now().status, 'ready');
  free();
  assert.equal(await late, false);
  assert.deepEqual([w.store.now().owner, w.store.now().unwritten], ['B', false]);
  await w.store.record('coil', progress(true));
  assert.equal(w.store.now().unwritten, true);
  w.store.reset();
  assert.equal(w.store.now().unwritten, false);
  w.world.fail = false;
  assert.equal(await w.store.rewrite(), false, '비운 뒤에는 쓸 것이 없다');
  assert.equal(w.disk.size, 0);
});

console.log(`투구 레슨 강의 과정 — ${passed}개 통과`);
