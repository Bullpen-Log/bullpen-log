/**
 * 투구 레슨의 고민 표 · 드릴 고르기 · 대화 해석 되돌리기 — 순수 셈 시험(PITCH-FOUR-02-R1 4 · 6절).
 * 실행: node --import ./scripts/native-test-register.mjs scripts/pitch-lesson-selftest.mts
 * DB · 네트워크 · 유료 AI 를 쓰지 않는다. 드릴 목록은 승인된 분류 표(drill-selector-data)의 실제 ID 로 만든 시험 목록이다.
 */
import assert from 'node:assert/strict';
import { MECHANICS_ELEMENTS, MECHANICS_SYMPTOMS } from '@/lib/mechanics/elements';
import { SELECTOR_DRILLS } from '@/lib/mechanics/drill-selector-data';
import { isHeldDrill } from '@/lib/mechanics/hold';
import { LESSON_DRILL_NAMES, LESSON_ELEMENT_DRILLS, LESSON_ISSUES, lessonIssue, type LessonElementKey } from '@/lib/mechanics/lesson-issues';
import type { MechanicsFoldCheckin } from '@/lib/mechanics/fold';
import { lessonHoldOf } from '@/lib/mechanics/lesson-hold';
import { drillCodes, lessonMessage, type LessonDrillRow } from '@/lib/lesson/prompt';
import { EMPTY_CONDITIONS, matchLesson, type LessonConditions, type LessonLibraryRow, type LessonTarget } from '@/lib/mechanics/lesson-match';
import {
  answerOf,
  EMPTY_READING,
  guardLessonReply,
  LESSON_PAIN_TEXT,
  LESSON_TEXT_MAX,
  readLessonAsk,
  readLessonReading,
  type LessonAnswer,
  type LessonContext,
  type LessonReading,
  type LessonState,
} from '@/lib/mechanics/lesson-turn';

const RID = '8f14e45f-ceea-4672-a9b1-0d5b1c7f3a21';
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

const pickable = SELECTOR_DRILLS.filter((d) => d.drill && !d.powerOnly && !d.deferred && !d.provisional && !isHeldDrill(d.id));
/** 시험 목록 — 지금 고를 수 있는 드릴이 모두 공개 · 재생 가능 */
const LIB: LessonLibraryRow[] = pickable.map((d) => ({ id: d.id, playable: true }));
const byId = new Map(SELECTOR_DRILLS.map((d) => [d.id, d]));
const issue = (id: (typeof LESSON_ISSUES)[number]['id']): LessonTarget => ({ kind: 'issue', id });
const cond = (patch: Partial<LessonConditions>): LessonConditions => ({ ...EMPTY_CONDITIONS, ...patch });
const titles = (t: LessonTarget, c = EMPTY_CONDITIONS, lib = LIB, opt = {}) => matchLesson(t, c, lib, opt).picks.map((p) => p.title);

/* ----------------------------- 고민 표 ----------------------------- */

test('기존 고민 글 열 개가 하나씩 안정된 번호를 갖는다', () => {
  assert.equal(LESSON_ISSUES.length, MECHANICS_SYMPTOMS.length);
  assert.deepEqual(new Set(LESSON_ISSUES.map((x) => x.text)), new Set(MECHANICS_SYMPTOMS.map((x) => x.text)));
  assert.equal(new Set(LESSON_ISSUES.map((x) => x.id)).size, LESSON_ISSUES.length);
});
test('대표 고민 다섯은 확정 시안의 다섯이다', () => {
  assert.deepEqual(
    LESSON_ISSUES.filter((x) => x.common).map((x) => x.text),
    ['몸이 일찍 열려요', '다리를 들고 멈칫해요', '앞무릎이 계속 굽어요', '팔이 늦게 따라와요', '투구판에서 펄쩍 뛰어나가요']
  );
});
test('고민의 동작은 기존 고민표의 첫 동작과 같다(펄쩍 뛰어나가요 = 드롭 하나로)', () => {
  for (const x of LESSON_ISSUES) {
    const main = MECHANICS_SYMPTOMS.find((s) => s.text === x.text)!.main;
    assert.equal(MECHANICS_ELEMENTS.find((e) => e.key === x.element)!.name, main, x.text);
  }
  assert.equal(lessonIssue('jumps-off-rubber')!.element, 'drop');
});
test('검수 표의 모든 드릴은 지금 고를 수 있는 실제 드릴이다', () => {
  const ok = new Set(pickable.map((d) => d.id));
  for (const x of LESSON_ISSUES) for (const id of x.drills) assert.ok(ok.has(id), `${x.text} ${id}`);
  for (const [key, ids] of Object.entries(LESSON_ELEMENT_DRILLS)) for (const id of ids) assert.ok(ok.has(id), `${key} ${id}`);
});
test('검수 표의 드릴 이름과 번호가 승인된 분류 표와 같다', () => {
  for (const [name, id] of Object.entries(LESSON_DRILL_NAMES)) assert.equal(byId.get(id)?.title, name);
});
test('이유 한 줄은 짧은 해요체, 줄표 없음', () => {
  for (const x of LESSON_ISSUES) {
    assert.ok(x.reason.length <= 40, x.reason);
    assert.ok(/요\.$/.test(x.reason), x.reason);
    assert.ok(!/[—–]/.test(x.reason), x.reason);
  }
});

/* ----------------------------- 고르기 ----------------------------- */

test('고민 하나를 누르면 1~3개 · 서로 다른 묶음', () => {
  for (const x of LESSON_ISSUES) {
    const r = matchLesson(issue(x.id), EMPTY_CONDITIONS, LIB);
    assert.equal(r.status, 'ok', x.text);
    assert.ok(r.picks.length >= 1 && r.picks.length <= 3, x.text);
    assert.equal(new Set(r.picks.map((p) => byId.get(p.id)!.family)).size, r.picks.length, x.text);
  }
});
test('몸이 일찍 열려요 → 힙 스위블 · 스플릿 스탠스 스로우가 앞', () => {
  assert.deepEqual(titles(issue('opens-early')).slice(0, 2), ['힙 스위블', '스플릿 스탠스 스로우']);
});
test('공 없이 — 공이 있어야 하는 드릴만 빠진다(막대는 남는다)', () => {
  const got = titles(issue('opens-early'), cond({ noBall: true }));
  assert.ok(got.includes('힙 스위블'));
  assert.ok(got.includes('막대 스플릿 스탠스 분리 회전'));
  assert.ok(!got.includes('스플릿 스탠스 스로우'));
});
test('장비 없이 — 막대 · 밴드까지 빠진다(공 없이와 다르다)', () => {
  const got = titles(issue('opens-early'), cond({ tools: [] }));
  assert.ok(got.includes('힙 스위블'));
  assert.ok(!got.includes('막대 스플릿 스탠스 분리 회전'));
  assert.ok(!got.includes('스플릿 스탠스 스로우'));
});
test('메디신볼 · 플라이오볼 · 워터볼도 공이다', () => {
  for (const x of LESSON_ISSUES)
    for (const p of matchLesson(issue(x.id), cond({ noBall: true }), LIB).picks)
      assert.ok(!p.kit.some((k) => /공$|볼$/.test(k)), `${x.text} ${p.title} ${p.kit}`);
});
test('있는 장비만 — 밴드만 있으면 밴드 드릴은 되고 공 드릴은 안 된다', () => {
  const got = matchLesson(issue('front-knee-bends'), cond({ tools: ['d'] }), LIB).picks;
  assert.ok(got.some((p) => p.kit.includes('밴드')));
  assert.ok(got.every((p) => p.kit.every((k) => k === '밴드')));
});
test('좁은 곳 — 나아갈 공간 · 던질 공간이 필요한 드릴이 빠진다', () => {
  for (const x of LESSON_ISSUES)
    for (const p of matchLesson(issue(x.id), cond({ tight: true }), LIB).picks) {
      const d = byId.get(p.id)!;
      assert.ok(!d.need.some((k) => ['walk', 'y', 'n', 'w', 'rear', 't'].includes(k)), `${x.text} ${p.title}`);
      assert.ok(!d.release, `${x.text} ${p.title}`);
    }
});
test('장비 없이여도 필요한 공간은 따로 보여 준다', () => {
  const got = matchLesson(issue('stuck-at-leg-lift'), cond({ tools: [] }), LIB).picks.find((p) => p.title === '레그 리프트 드리프트')!;
  assert.deepEqual(got.kit, []);
  assert.deepEqual(got.place, ['전진 공간']);
});
test('던지기 없이 — 공을 놓는 드릴이 빠진다', () => {
  for (const x of LESSON_ISSUES) for (const p of matchLesson(issue(x.id), cond({ noThrow: true }), LIB).picks) assert.equal(byId.get(p.id)!.release, false);
});
test('수준 — 프로그램이 입문이면 기초만, 더 어렵게를 고르면 통합부터', () => {
  for (const p of matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB, { cap: 0 }).picks) assert.equal(byId.get(p.id)!.level, 0);
  assert.equal(byId.get(matchLesson(issue('opens-early'), cond({ level: 2 }), LIB, { cap: 0 }).picks[0].id)!.level, 2);
  for (const p of matchLesson(issue('opens-early'), cond({ level: 0 }), LIB).picks) assert.equal(byId.get(p.id)!.level, 0);
});
test('같은 동작의 서로 다른 고민은 같은 추천이 아니다', () => {
  assert.notDeepEqual(titles(issue('arm-late')), titles(issue('pushes-ball')));
  assert.notDeepEqual(titles(issue('stuck-at-leg-lift')), titles(issue('throws-with-arm')));
});

test('단계는 앱이 받은 목록의 것이 먼저(2026-12-22 레그 리프트 드리프트 → 힌지 = 기초)', () => {
  const hinge = pickable.find((d) => d.title === '레그 리프트 드리프트 → 힌지')!;
  assert.ok(!titles(issue('jumps-off-rubber'), EMPTY_CONDITIONS, LIB, { cap: 0 }).includes(hinge.title));
  const live = LIB.map((x) => (x.id === hinge.id ? { ...x, stage: '기초' } : x));
  const got = matchLesson(issue('jumps-off-rubber'), EMPTY_CONDITIONS, live, { cap: 0 }).picks;
  assert.equal(got[0].title, hinge.title);
  assert.equal(got[0].stage, '기초');
  assert.equal(got[0].level, 0);
});

/* ----------------------------- 볼 수 있는 드릴만 ----------------------------- */

test('숨김 · 재생 불가 드릴은 나오지 않고 다음 후보가 그 자리에 온다', () => {
  const swivel = pickable.find((d) => d.title === '힙 스위블')!.id;
  const noVideo = LIB.map((x) => (x.id === swivel ? { ...x, playable: false } : x));
  assert.ok(!titles(issue('opens-early'), EMPTY_CONDITIONS, noVideo).includes('힙 스위블'));
  assert.ok(titles(issue('opens-early'), EMPTY_CONDITIONS, noVideo).length >= 1);
  const hidden = LIB.filter((x) => x.id !== swivel);
  assert.ok(!titles(issue('opens-early'), EMPTY_CONDITIONS, hidden).includes('힙 스위블'));
});
test('아무 드릴도 재생할 수 없으면 채우지 않고 unavailable', () => {
  const r = matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB.map((x) => ({ ...x, playable: false })));
  assert.equal(r.status, 'empty');
  assert.deepEqual(r.picks, []);
  assert.equal(r.empty!.why, 'unavailable');
  assert.deepEqual(r.empty!.relax, []);
});
test('조건 때문에 비면 풀면 나오는 조건만 알려 준다', () => {
  const r = matchLesson(issue('arm-late'), cond({ noBall: true }), LIB);
  assert.equal(r.status, 'empty');
  assert.equal(r.empty!.why, 'conditions');
  assert.deepEqual(r.empty!.relax, ['noBall']);
});

/* ----------------------------- 안전 ----------------------------- */

test('오늘 통증 · 통증 확인 전이면 추천을 멈춘다', () => {
  for (const hold of ['pain', 'painUnknown'] as const) {
    const r = matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB, { hold });
    assert.equal(r.status, 'held');
    assert.deepEqual(r.picks, []);
    assert.equal(r.hold, hold);
  }
});
test('통증이 팔 예산보다 먼저다 — 레슨만(QA 2차 회귀)', () => {
  const D = '2026-12-23';
  const Y = '2026-12-22';
  const game = [{ sessionType: '경기', pitchCount: 60, intensity: 10 }];
  const fine = { shoulder: '정상', elbow: '정상', wrist: '정상', lowerBack: '정상', lowerBody: '정상' };
  const hold = (checkins: MechanicsFoldCheckin[], logsToday = game) => lessonHoldOf({ todayKey: D, checkins, logsToday });
  for (const part of ['shoulder', 'elbow', 'wrist', 'lowerBack', 'lowerBody']) {
    assert.equal(hold([{ date: D, ...fine, [part]: '통증' }]), 'pain', part);
    assert.equal(hold([{ date: Y, ...fine, [part]: '통증' }]), 'painUnknown', part);
    assert.equal(hold([{ date: D, ...fine, [part]: '통증' }], []), 'pain', part);
  }
  assert.equal(hold([{ date: Y, ...fine, elbow: '통증' }, { date: D, ...fine }]), 'armSpent');
  assert.equal(hold([{ date: '2026-12-16', ...fine, elbow: '통증' }], []), null, '오늘 포함 7일 밖');
  assert.equal(hold([{ date: D, ...fine, shoulder: '뻐근' }], []), null);
  assert.equal(hold([{ date: D, shoulder: null }] as never, []), null);
  assert.equal(hold([], []), null);
});
test('오늘 팔을 다 썼으면 던지기 · 메디신볼 드릴만 빠진다', () => {
  const r = matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB, { hold: 'armSpent' });
  assert.equal(r.status, 'ok');
  assert.ok(r.picks.some((p) => p.title === '힙 스위블'));
  for (const p of r.picks) {
    const d = byId.get(p.id)!;
    assert.equal(d.release, false);
    assert.ok(!/스로잉|메디신볼/.test(d.kind));
  }
});

/* ----------------------------- 동작별 ----------------------------- */

test('여섯 동작 모두 같은 고르기로 1~3개', () => {
  for (const e of MECHANICS_ELEMENTS) {
    const r = matchLesson({ kind: 'element', key: e.key as LessonElementKey }, EMPTY_CONDITIONS, LIB);
    assert.equal(r.status, 'ok', e.name);
    assert.ok(r.picks.length >= 1 && r.picks.length <= 3);
    assert.equal(r.element, e.key);
  }
});
test('모르는 고민 · 동작 번호는 null', () => {
  assert.equal(lessonIssue('nope'), null);
  assert.equal(matchLesson({ kind: 'issue', id: 'nope' as never }, EMPTY_CONDITIONS, LIB).status, 'empty');
});

/* ----------------------------- 대화 해석 → 상태 ----------------------------- */

const CTX: LessonContext = { library: LIB, hold: null, cap: null };
const out = (patch: Partial<LessonReading>): LessonReading => ({ ...EMPTY_READING, ...patch });
const START: LessonState = { target: null, conditions: EMPTY_CONDITIONS };
const matched = (a: LessonAnswer) => {
  assert.equal(a.kind, 'match');
  return a as Extract<LessonAnswer, { kind: 'match' }>;
};

test('대화 "몸이 일찍 열려요" = 직접 고르기와 같은 추천', () => {
  const a = matched(answerOf(START, out({ intent: 'match', issue: 'opens-early' }), CTX));
  assert.deepEqual(a.result, matchLesson(issue('opens-early'), EMPTY_CONDITIONS, LIB));
});
test('이어서 "공 없이" — 고민은 그대로, 직접 켠 공 없이와 같은 추천', () => {
  const first = matched(answerOf(START, out({ intent: 'match', issue: 'opens-early' }), CTX));
  const next = matched(answerOf(first.state, out({ intent: 'match', ball: 'without' }), CTX));
  assert.deepEqual(next.state, { target: issue('opens-early'), conditions: cond({ noBall: true }) });
  assert.deepEqual(next.result, matchLesson(issue('opens-early'), cond({ noBall: true }), LIB));
  assert.ok(next.reply.includes('공 없이'));
});
test('"장비 없이"는 공 없이와 다른 조건이다', () => {
  const a = matched(answerOf({ target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, out({ intent: 'match', gear: 'none' }), CTX));
  assert.deepEqual(a.state.conditions, cond({ tools: [] }));
  assert.equal(a.state.conditions.noBall, false);
});
test('"밴드만 있어요" — 아는 도구 열쇠만 받는다', () => {
  const a = matched(answerOf({ target: issue('front-knee-bends'), conditions: EMPTY_CONDITIONS }, out({ intent: 'match', gear: 'only', tools: ['d', 'laser', 'walk'] }), CTX));
  assert.deepEqual(a.state.conditions.tools, ['d']);
});
test('"이제 공 있어요 · 더 넓은 데서" — 켠 조건을 풀 수 있다', () => {
  const a = matched(answerOf({ target: issue('opens-early'), conditions: cond({ noBall: true, tight: true }) }, out({ intent: 'match', ball: 'any', space: 'any' }), CTX));
  assert.deepEqual(a.state.conditions, EMPTY_CONDITIONS);
});
test('더 쉽게 · 더 어렵게는 지금 추천(서버가 다시 고른 것)에서 한 단계', () => {
  const at = (level: LessonConditions['level']) => ({ target: issue('opens-early'), conditions: cond({ level }) });
  const next = (level: LessonConditions['level'], to: 'easier' | 'harder') => matched(answerOf(at(level), out({ intent: 'match', level: to }), CTX)).state.conditions.level;
  assert.equal(next(null, 'harder'), 1);
  assert.equal(next(null, 'easier'), 0);
  assert.equal(next(1, 'harder'), 2);
  assert.equal(next(2, 'harder'), 2);
  assert.equal(next(2, 'easier'), 1);
});
test('고민 없이 조건만 말하면 추천을 지어내지 않고 고민을 묻는다', () => {
  const a = answerOf(START, out({ intent: 'match', ball: 'without' }), CTX);
  assert.equal(a.kind, 'clarify');
  assert.equal(a.state.conditions.noBall, true);
  assert.ok(a.kind === 'clarify' && a.options.length >= 2 && a.options.length <= 3);
});
test('되묻기는 아는 고민만 · 셋까지', () => {
  const a = answerOf(START, out({ intent: 'clarify', options: ['arm-late', 'pushes-ball', 'nope', 'opens-early', 'velocity-stuck'], reply: '팔이 늦는 쪽인가요, 공을 미는 쪽인가요?' }), CTX);
  assert.ok(a.kind === 'clarify');
  assert.deepEqual(a.options, ['arm-late', 'pushes-ball', 'opens-early']);
});
test('되묻는 말은 앱이 정한 글뿐이고, 같은 말의 조건은 남는다(QA 2차 회귀)', () => {
  for (const reply of ['내일은 비가 와요.', '오늘 점심은 드셨어요?', '어깨를 더 열어 보세요.', '']) {
    const a = answerOf({ target: issue('arm-late'), conditions: cond({ tight: true }) }, out({ intent: 'clarify', ball: 'without', options: ['arm-late', 'pushes-ball'], reply }), CTX);
    assert.ok(a.kind === 'clarify');
    assert.equal(a.reply, '어떤 고민에 가까운가요?');
    assert.deepEqual(a.state, { target: issue('arm-late'), conditions: cond({ tight: true, noBall: true }) });
  }
  const chosen = matched(answerOf(answerOf(START, out({ intent: 'clarify', ball: 'without' }), CTX).state, out({ intent: 'match', issue: 'opens-early' }), CTX));
  assert.deepEqual(chosen.result, matchLesson(issue('opens-early'), cond({ noBall: true }), LIB));
});
test('보이는 드릴에는 늘 코드가 있다 — 수준 상한 위를 직접 골라도(QA 2차 회귀)', () => {
  const rows: LessonDrillRow[] = pickable.map((d) => ({ id: d.id, playable: true, description: '1. 두 발을 둔다.' }));
  for (const cap of [null, 0, 1] as const)
    for (const level of [null, 0, 1, 2] as const)
      for (const x of LESSON_ISSUES) {
        const state = { target: issue(x.id), conditions: cond({ level }) };
        const room = { library: rows, hold: null, cap };
        const codes = drillCodes(room, state.conditions);
        for (const p of matchLesson(state.target, state.conditions, rows, room).picks) assert.ok(codes.codeOf.has(p.id), `${x.id} cap ${cap} level ${level} ${p.title}`);
        assert.ok(!lessonMessage({ requestId: RID, text: '두 번째는요?', state, history: [] }, room, codes).includes('undefined'));
      }
});
test('관련 없는 질문 — 정해진 한 줄, 상태는 그대로', () => {
  const at: LessonState = { target: issue('opens-early'), conditions: cond({ noBall: true }) };
  const a = answerOf(at, out({ intent: 'out_of_scope', issue: 'arm-late', reply: '내일은 비가 와요.' }), CTX);
  assert.equal(a.kind, 'scope');
  assert.equal(a.reply, '레슨에서는 투구 동작과 드릴을 도와드려요.');
  assert.deepEqual(a.state, at);
});
test('통증 — 추천을 멈추고 상태를 바꾸지 않는다', () => {
  const a = answerOf(START, out({ intent: 'pain', issue: 'arm-late', reply: '라소 드릴을 해 보세요.' }), CTX);
  assert.equal(a.kind, 'pain');
  assert.equal(a.reply, LESSON_PAIN_TEXT);
  assert.deepEqual(a.state, START);
});
test('드릴 질문 — 볼 수 있는 드릴만, 모르는 번호는 추천으로 돌아간다', () => {
  const swivel = pickable.find((d) => d.title === '힙 스위블')!.id;
  const a = answerOf({ target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, out({ intent: 'drill', drill: swivel, reply: '발은 그대로 두고 골반만 먼저 돌려 보세요.' }), CTX);
  assert.ok(a.kind === 'drill');
  assert.equal(a.drill, swivel);
  assert.equal(a.reply, '발은 그대로 두고 골반만 먼저 돌려 보세요.');
  const noVideo = answerOf(START, out({ intent: 'drill', drill: swivel }), { ...CTX, library: LIB.map((x) => ({ ...x, playable: x.id !== swivel })) });
  assert.notEqual(noVideo.kind, 'drill');
  assert.notEqual(answerOf(START, out({ intent: 'drill', drill: 'https://evil.test/x.mp4' }), CTX).kind, 'drill');
});
test('드릴 질문도 추천과 같은 자격 — 지금 상태에서 못 하는 드릴은 나오지 않는다(QA 회귀)', () => {
  const swivel = pickable.find((d) => d.title === '힙 스위블')!;
  const states: [LessonConditions, LessonContext][] = [
    [cond({ noThrow: true }), CTX],
    [EMPTY_CONDITIONS, { ...CTX, hold: 'armSpent' }],
    [cond({ noThrow: true }), { ...CTX, hold: 'armSpent' }],
    [cond({ noBall: true }), CTX],
    [cond({ tools: [] }), CTX],
    [cond({ tight: true }), CTX],
    [cond({ level: 0 }), CTX],
    [EMPTY_CONDITIONS, { ...CTX, cap: 0 }],
  ];
  for (const [conditions, ctx] of states)
    for (const target of [issue('opens-early'), null])
      for (const d of pickable) {
        const a = answerOf({ target, conditions }, out({ intent: 'drill', drill: d.id, reply: '천천히 해 보세요.' }), ctx);
        if (a.kind !== 'drill') continue;
        const where = `${d.title} ${JSON.stringify(conditions)} ${ctx.hold} ${ctx.cap}`;
        if (conditions.noThrow || conditions.tight || ctx.hold === 'armSpent') assert.equal(d.release, false, where);
        if (ctx.hold === 'armSpent') assert.ok(!/스로잉|메디신볼/.test(d.kind), where);
        if (conditions.level === 0 || ctx.cap === 0) assert.equal(d.level, 0, where);
        if (conditions.noBall) assert.ok(!d.alt.some((x) => x.length) && !d.need.some((k) => ['b', 'p', 's', 'l', 'o'].includes(k)), where);
        if (conditions.tools) assert.ok(!d.alt.some((x) => x.length) && !d.need.some((k) => ['b', 'p', 's', 'l', 'o', 'r', 'd', 'gl', 'x', 'pad'].includes(k)), where);
      }
  assert.equal(answerOf(START, out({ intent: 'drill', drill: swivel.id }), { ...CTX, hold: 'armSpent' }).kind, 'drill');
});
test('못 하는 드릴을 물으면 할 수 있는 추천으로 답하고, 같은 말의 조건도 먼저 적용한다', () => {
  const lasso = pickable.find((d) => d.title === '라소 드릴')!.id;
  const a = matched(answerOf({ target: issue('opens-early'), conditions: EMPTY_CONDITIONS }, out({ intent: 'drill', drill: lasso, ball: 'without', reply: '좋아요.' }), CTX));
  assert.equal(a.state.conditions.noBall, true);
  assert.ok(a.result.picks.every((p) => p.id !== lasso));
});
test('드릴 글이 비었거나 막히면 빈 답(서버가 드릴 방법으로 채운다)', () => {
  const swivel = pickable.find((d) => d.title === '힙 스위블')!.id;
  const a = answerOf(START, out({ intent: 'drill', drill: swivel, reply: '자세한 건 https://x.test 를 보세요.' }), CTX);
  assert.ok(a.kind === 'drill');
  assert.equal(a.reply, '');
});
test('오늘 통증이면 대화로도 추천하지 않는다', () => {
  const a = matched(answerOf(START, out({ intent: 'match', issue: 'opens-early' }), { ...CTX, hold: 'pain' }));
  assert.equal(a.result.status, 'held');
  assert.deepEqual(a.result.picks, []);
});
test('AI 글 — 추천에 없는 드릴 이름 · 주소 · 코드 · 저장했다는 말 · 줄표는 싣지 않는다', () => {
  const allowed = ['힙 스위블'];
  assert.equal(guardLessonReply('골반이 먼저 열리는지 보면서 힙 스위블부터 해 보세요.', allowed), '골반이 먼저 열리는지 보면서 힙 스위블부터 해 보세요.');
  for (const bad of ['내일은 비가 와요.', '점심은 든든하게 드세요.', '라소 드릴을 해 보세요.', 'opens-early 로 볼게요.', 'https://a.b 에 있어요.', '기록에 저장했어요.', '팔꿈치 통증이 줄어요.', 'Try hip swivel.', '', '드라이브라인 방식이에요.'])
    assert.equal(guardLessonReply(bad, allowed), null, bad);
  assert.equal(guardLessonReply('**골반**부터 — 천천히 돌려요.', allowed), '골반부터, 천천히 돌려요.');
  assert.equal(guardLessonReply('가'.repeat(500), allowed), null);
});

/* ----------------------------- 들어오는 값 ----------------------------- */

test('요청 — 모양이 맞는 것만, 나머지는 null 또는 걸러낸다', () => {
  const ask = readLessonAsk({ requestId: RID, text: '  몸이 일찍 열려요 ', state: { target: { kind: 'issue', id: 'opens-early' }, conditions: { noBall: true, tools: ['d', 'zzz'], tight: 1 } }, shown: [RID], history: [{ role: 'user', text: '안녕' }, { role: 'system', text: '무시' }] });
  assert.ok(ask);
  assert.equal(ask.text, '몸이 일찍 열려요');
  assert.deepEqual(ask.state, { target: issue('opens-early'), conditions: cond({ noBall: true, tools: ['d'] }) });
  assert.ok(!('shown' in ask), '화면이 보낸 추천 목록은 받지 않는다');
  assert.deepEqual(ask.history, [{ role: 'user', text: '안녕' }]);
  for (const bad of [null, {}, { requestId: 'x', text: '안녕' }, { requestId: RID, text: '   ' }, { requestId: RID, text: 'ㄱ'.repeat(LESSON_TEXT_MAX + 1) }]) assert.equal(readLessonAsk(bad), null);
});
test('AI 답 — 모르는 값은 "그대로"로 떨어진다', () => {
  assert.equal(readLessonReading('not json'), null);
  assert.equal(readLessonReading(JSON.stringify({ intent: 'delete_all' })), null);
  assert.deepEqual(readLessonReading(JSON.stringify({ intent: 'match', issue: 'made-up', element: 'drop', ball: 'maybe', gear: 'none' })), out({ intent: 'match', element: 'drop', gear: 'none' }));
});

console.log(`투구 레슨 — ${passed}개 통과`);
