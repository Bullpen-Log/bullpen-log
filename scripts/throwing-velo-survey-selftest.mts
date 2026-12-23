/**
 * 비시즌 구속 훈련 첫 등록 대화(VELO-CHAT-01)의 순수 상태 — 한 번에 한 질문 · 이전 · 고치기 · 아직 · 직접 입력 · 준비물 안내.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-velo-survey-selftest.mts
 * DB · 통신 없음. 화면은 scripts/throwing-velo-ui-test.mjs 가 그린다.
 */
import assert from 'node:assert/strict';
import { throwingProgram } from '@/lib/mechanics/throwing-catalog';
import { VELO_CONFIRM_TEXT } from '@/lib/mechanics/throwing-velo';
import {
  initialSurvey,
  normalizeStartInput,
  surveyConfirmations,
  surveyCtx,
  surveyKey,
  surveyDraft,
  surveyReduce,
  surveyView,
  veloGearGuide,
  type SurveyAction,
  type SurveyState,
} from '../native/src/training/velocity-survey-model.ts';

const program = throwingProgram('offseason-velocity')!;
const START = {
  today: '2026-12-23',
  schedule: 'velo-16w-1',
  starts: ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18'],
  roles: [
    { key: 'starter', label: '선발' },
    { key: 'reliever', label: '구원' },
  ],
  drills: [
    { key: 'roll-in', label: '롤인', colors: [['녹색', '파랑'], ['파랑', '빨강']] },
    { key: 'step-back', label: '스텝백', colors: [] },
    { key: 'drop-step', label: '드롭 스텝', colors: [] },
    { key: 'janitor', label: '재니터', colors: [] },
    { key: 'rocker', label: '로커', colors: [] },
  ],
  confirms: Object.entries(VELO_CONFIRM_TEXT).map(([key, text]) => ({ key, text })),
  hybridB: [
    { key: '60-70' as const, label: '체감 60~70%' },
    { key: '70-80' as const, label: '체감 70~80%' },
  ],
};
const ctx = surveyCtx(program, START);

let groups = 0;
const t = (name: string, fn: () => void) => {
  try {
    fn();
    groups++;
  } catch (e) {
    console.error('FAIL', name, '\n    ', String((e as Error)?.message ?? e).slice(0, 700));
    process.exitCode = 1;
  }
};
const run = (actions: SurveyAction[], from: SurveyState = initialSurvey(), c = ctx) => actions.reduce((s, a) => surveyReduce(s, a, c), from);
const pick = (s: SurveyState, label: string, c = ctx): SurveyAction => {
  const v = surveyView(s, c);
  const ch = v.choices.find((x) => x.label.startsWith(label));
  assert.ok(ch, `'${label}' 고를 수 없음 — ${v.current}: ${v.choices.map((x) => x.label).join(' | ')}`);
  return { type: 'answer', step: v.current, value: ch.value, label: ch.label };
};
/** 라벨 차례로 하나씩 답한다 */
const say = (labels: string[], from: SurveyState = initialSurvey(), c = ctx) => labels.reduce((s, l) => surveyReduce(s, pick(s, l, c), c), from);
const INTRO = ['네, 좋습니다', '첫 주에는 뭘 하나요?', '어떤 장비가 필요한가요?', '제 일정도 정해 볼까요?'];
const YES = ctx.confirms.map((k) => k.text);

t('한 번에 한 질문 — 안내 넷 뒤 역할, 앞 질문을 건너뛴 답은 무시', () => {
  let s = initialSurvey();
  assert.equal(surveyView(s, ctx).current, 'hello');
  const early = surveyReduce(s, { type: 'answer', step: 'role', value: 'starter', label: '선발' }, ctx);
  assert.deepEqual(early, s, '지금 질문이 아닌 답은 받지 않는다');
  s = say(INTRO);
  const v = surveyView(s, ctx);
  assert.equal(v.current, 'role');
  assert.deepEqual(v.choices.map((x) => x.label), ['선발', '구원']);
  assert.equal(v.transcript.filter((m) => m.from === 'me').length, 4, '내 답은 오른쪽 말풍선 넷');
  assert.equal(v.transcript.at(-1)?.from, 'coach', '마지막은 지금 질문');
});

t('같은 답을 빠르게 두 번 눌러도 한 번만', () => {
  const s = say(INTRO);
  const a = pick(s, '선발');
  const twice = run([a, a], s);
  assert.equal(twice.answers.filter((x) => x.step === 'role').length, 1);
  assert.equal(surveyView(twice, ctx).current, 'start');
});

t('두 번째 드릴은 첫 번째를 빼고, 롤인을 골랐을 때만 색 순서(서버 차례 그대로)', () => {
  let s = say([...INTRO, '선발', '12월 28일', '스텝백']);
  assert.ok(!surveyView(s, ctx).choices.some((x) => x.label === '스텝백'));
  s = say(['드롭 스텝'], s);
  assert.equal(surveyView(s, ctx).current, 'hybridB', '롤인이 없으면 색 질문이 없다');
  let r = say([...INTRO, '구원', '1월 4일', '롤인', '로커']);
  const v = surveyView(r, ctx);
  assert.equal(v.current, 'rollIn');
  assert.deepEqual(v.choices.map((x) => [x.value, x.label]), [['green-blue', '녹색 → 파랑'], ['blue-red', '파랑 → 빨강']]);
  r = say(['파랑 → 빨강'], r);
  assert.equal(surveyView(r, ctx).current, 'hybridB');
});

t('하이브리드 B — 미정은 null, 정한 값은 서버 키 그대로', () => {
  const base = say([...INTRO, '선발', '12월 28일', '스텝백', '드롭 스텝']);
  const v = surveyView(base, ctx);
  assert.ok(v.choices.some((x) => x.value === null && x.label.startsWith('미정')));
  assert.equal(surveyDraft(say(['미정', ...YES], base), ctx)?.hybridB, null);
  assert.equal(surveyDraft(say(['체감 70~80%', ...YES], base), ctx)?.hybridB, '70-80');
});

t('확인 다섯은 하나씩 — 아직이면 승인하지 않고 안내, 이전은 그 답만 되돌림', () => {
  let s = say([...INTRO, '선발', '12월 28일', '스텝백', '드롭 스텝', '미정']);
  const seen: string[] = [];
  for (let i = 0; i < 5; i++) {
    const v = surveyView(s, ctx);
    assert.match(v.current, /^confirm:/);
    seen.push(v.current);
    assert.equal(v.choices.length, 1, '확인 질문의 답은 하나(확인 문구 그대로) — 아직은 따로');
    if (i === 1) {
      const held = surveyReduce(s, { type: 'notReady', step: v.current }, ctx);
      const hv = surveyView(held, ctx);
      assert.equal(hv.current, v.current, '아직이면 같은 질문에 머문다');
      assert.equal(held.answers.length, s.answers.length, '아직은 답으로 남지 않는다');
      assert.equal(hv.transcript.at(-2)?.from, 'me');
      assert.match(hv.transcript.at(-1)!.text, /시작하지 않습니다/);
      assert.equal(surveyDraft(held, ctx), null);
      assert.deepEqual(hv.choices, [], '준비 전에는 동의를 선택할 수 없다');
      assert.deepEqual(surveyReduce(held, { type: 'answer', step: hv.current, ...v.choices[0] }, ctx), held, '남아 있던 동의 이벤트도 무시한다');
      const back = surveyReduce(held, { type: 'back' }, ctx);
      assert.equal(back.hold, null);
      assert.equal(back.answers.length, s.answers.length);
    }
    assert.equal(v.choices[0].label, YES[i]);
    s = say([YES[i]], s);
  }
  assert.deepEqual(seen, ['confirm:coach', 'confirm:equipment', 'confirm:ready', 'confirm:rehab', 'confirm:drills']);
  assert.equal(surveyView(s, ctx).current, 'review');
  assert.deepEqual(surveyConfirmations(s, ctx), { confirmations: ['coach', 'equipment'], confirms: ['ready', 'rehab', 'drills'] });
  const texts = surveyView(s, ctx).transcript.map((m) => m.text).join('\n');
  for (const k of ['코치가 함께 진행합니다.', '필요한 장비를 준비했습니다.', ...Object.values(VELO_CONFIRM_TEXT)]) assert.ok(texts.includes(k), `확인 문구 그대로: ${k}`);
});

t('끝까지 답하면 서버 입력과 같은 값 — 앞을 고치면 뒤 답 · 색 · 확인이 지워진다', () => {
  const all = say([...INTRO, '선발', '12월 28일', '롤인', '스텝백', '녹색 → 파랑', '체감 60~70%', ...YES]);
  assert.deepEqual(surveyDraft(all, ctx), { role: 'starter', startOn: '2026-12-28', drills: ['roll-in', 'step-back'], rollIn: 'green-blue', hybridB: '60-70' });
  const edited = surveyReduce(all, { type: 'edit', step: 'drill1' }, ctx);
  assert.equal(surveyView(edited, ctx).current, 'drill1');
  assert.deepEqual(edited.answers.map((a) => a.step), ['hello', 'plan', 'day', 'gear', 'role', 'start']);
  assert.equal(surveyDraft(edited, ctx), null);
  const redo = say(['재니터', '로커', '미정', ...YES], edited);
  assert.deepEqual(surveyDraft(redo, ctx), { role: 'starter', startOn: '2026-12-28', drills: ['janitor', 'rocker'], rollIn: null, hybridB: null });
  const back = surveyReduce(all, { type: 'back' }, ctx);
  assert.equal(surveyView(back, ctx).current, 'confirm:drills');
});

t('직접 입력 — 여덟 자리 · YYYY-MM-DD, 실제 날짜 · 월요일 · 8주 안, 제안 넷 밖의 월요일도', () => {
  const today = '2026-12-23';
  assert.deepEqual(normalizeStartInput('20270125', today), { value: '2027-01-25' });
  assert.deepEqual(normalizeStartInput(' 2027-02-15 ', today), { value: '2027-02-15' });
  assert.match((normalizeStartInput('20270230', today) as { error: string }).error, /없는 날짜/);
  assert.match((normalizeStartInput('2027-01-05', today) as { error: string }).error, /월요일/);
  assert.match((normalizeStartInput('2027-02-22', today) as { error: string }).error, /8주/);
  assert.match((normalizeStartInput('2026-12-21', today) as { error: string }).error, /오늘/);
  assert.match((normalizeStartInput('1월 4일', today) as { error: string }).error, /숫자 여덟 자리/);
  assert.match((normalizeStartInput('', today) as { error: string }).error, /입력/);
  let s = say([...INTRO, '선발']);
  s = say(['직접 입력'], s);
  assert.equal(s.manual, true);
  assert.equal(surveyView(s, ctx).current, 'start', '직접 입력은 답이 아니다');
  s = surveyReduce(s, { type: 'manual', on: false }, ctx);
  assert.equal(s.manual, false, '고르기로 돌아간다');
  s = surveyReduce(s, { type: 'answer', step: 'start', value: '2027-01-25', label: '1월 25일(월)' }, ctx);
  assert.equal(surveyView(s, ctx).current, 'drill1');
  const bad = surveyReduce(say([...INTRO, '선발']), { type: 'answer', step: 'start', value: '2027-01-26', label: 'x' }, ctx);
  assert.equal(surveyView(bad, ctx).current, 'start', '틀린 날짜는 답으로 받지 않는다');
});

t('시작 조건이 바뀌면 낡은 답은 남기지 않는다', () => {
  const s = say([...INTRO, '선발', '12월 28일', '스텝백']);
  const later = surveyCtx(program, { ...START, today: '2026-12-29', starts: ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'] });
  const v = surveyView(s, later);
  assert.equal(v.current, 'start', '지난 시작일 뒤의 답은 쓰지 않는다');
  assert.equal(surveyDraft(s, later), null);
});

t('준비물 안내 — 일정에서 셈한 첫날 · 하이브리드 날 · 나중 · 사람과 장소 · 있으면 좋은 것', () => {
  const g = veloGearGuide(program);
  const names = (k: keyof typeof g) => g[k].map((x) => x.name);
  for (const n of ['튜빙 밴드', '손목 중량', '플라이오볼', '야구공(5oz)', '위로 던지기 공 1kg 또는 2kg']) assert.ok(names('first').includes(n), `첫날 ${n}`);
  assert.deepEqual(names('hybrid'), ['가중 야구공 11 · 9 · 7oz']);
  assert.deepEqual(g.later.map((x) => [x.name, x.week]), [['가중 야구공 3 · 4 · 6 · 7oz', 5], ['촬영 · 측정 장비', 11], ['숄더 튜브', 15]]);
  assert.deepEqual(g.people.map((x) => [x.name, x.week]), [['캐치볼 파트너', 1], ['마운드', 5], ['포수', 8], ['타자', 13]]);
  assert.deepEqual(names('optional'), ['구속 측정기']);
  const all = Object.values(g).flat().map((x) => x.name);
  assert.equal(new Set(all).size, all.length, '한 번씩만');
});

t('짧은 대화와 그림 — 첫 주 일정과 실제 준비물을 사용하고, 조건이 맞을 때만 안내한다', () => {
  const intro = surveyView(say(INTRO), ctx).transcript.filter((m) => m.from === 'coach');
  for (const step of ['hello', 'plan', 'day', 'gear']) {
    assert.ok(intro.filter((m) => m.id.startsWith(step + ':')).length <= 2, step);
  }
  assert.doesNotMatch(intro.map((m) => m.text).join(' '), /포수|타자|마운드|숄더 튜브|세트마다|재니터/);
  const cards = intro.flatMap((m) => m.guide ? [m.guide] : []);
  assert.deepEqual(cards.map((g) => g.kind), ['plan', 'week', 'gear']);
  assert.deepEqual(cards[0].rows.map((r) => r.label), ctx.phases.map((p) => p.when));
  assert.deepEqual(cards[1].rows.map((r) => r.label), ['월·수·금', '화·목·토', '일']);
  assert.deepEqual(cards[0].strip, [0,0,0,0,1,1,1,1,1,1,2,2,2,2,3,3]);
  assert.deepEqual(cards[1].strip, [0,1,0,1,0,1,2]);
  assert.equal(cards[2].rows.length, ctx.gear.first.length);
  const withRole = (role: string, drill: string) => surveyView(say([...INTRO, role, '12월 28일', '스텝백', drill, '미정', YES[0]]), ctx).transcript;
  const pitcher = withRole('선발', '드롭 스텝');
  const relief = withRole('구원', '재니터');
  assert.match(JSON.stringify(pitcher), /숄더 튜브/);
  assert.doesNotMatch(JSON.stringify(relief), /숄더 튜브|드롭 스텝/);
  assert.match(JSON.stringify(relief), /재니터.*투수판/);
  assert.ok(!pitcher.at(-1)?.guide?.rows.some((r) => r.value === '마운드'), '첫 주 마운드를 두 번 요구하지 않는다');
  assert.ok(relief.at(-1)?.guide?.rows.some((r) => r.value === '마운드'));
});

t('대화 글 — 원문 쪽수 · 기술 용어 · 지어낸 수 없이, 합니다체', () => {
  const s = say([...INTRO, '선발', '12월 28일', '롤인', '스텝백', '녹색 → 파랑', '미정', ...YES]);
  const coach = surveyView(s, ctx).transcript.filter((m) => m.from === 'coach').map((m) => m.text);
  assert.doesNotMatch(coach.join('\n'), /시작 전 확인 \d+\/|이 내용이 맞나요|답변을 모두 받았습니다|답변을 고칠 수 있습니다/);
  for (const k of ctx.confirms) assert.ok(!coach.includes(k.text), '코치가 사용자 대신 답하지 않는다');
  /* 서버가 정한 확인 문구는 뜻을 바꾸지 않고 그대로 보인다(쪽수 포함) */
  const fixed = new Set(ctx.confirms.map((k) => k.text));
  for (const line of coach.filter((l) => !fixed.has(l))) {
    assert.doesNotMatch(line, /\d+쪽|원문|null|undefined|rev|rid|runId|AI/, line);
    assert.match(line, /[.?)]$|\n(?:[월화수목금토일]|\d+(?:~\d+)?주)  /, `문장 끝: ${line}`);
  }
  assert.ok(coach.some((l) => /16주/.test(l)) && coach.some((l) => /적응/.test(l)), '16주 흐름');
  assert.ok(coach.some((l) => /휴식/.test(l)), '회복 · 휴식');
  assert.ok(coach.some((l) => /코치/.test(l) && /체감 강도/.test(l)), '시작 전에는 코치가 정한 강도를 확인한다');
  assert.ok(coach.some((l) => /통증/.test(l) && /멈/.test(l)), '통증이면 멈춘다');
});

t('설문 안내 — 첫 주 드릴에 따른 장소, 선발 장비와 강도를 기다리는 날을 구분한다', () => {
  const s = say([...INTRO, '구원', '12월 28일', '스텝백', '드롭 스텝']);
  const v = surveyView(s, ctx);
  const transcript = v.transcript.filter((m) => m.from === 'coach').map((m) => m.text).join('\n');
  assert.match(transcript, /벽.*그물/);
  assert.match(transcript, /드롭 스텝.*첫 주.*마운드/);
  assert.doesNotMatch(transcript, /숄더 튜브/, '구원에게 선발 장비를 안내하지 않는다');
  assert.match(transcript, /하이브리드 B.*B \+ 마운드 제구/);
  assert.doesNotMatch(transcript, /요\./);
  assert.equal(surveyKey(START), surveyKey({ ...START }));
  assert.notEqual(surveyKey(START), surveyKey({ ...START, confirms: START.confirms.map((k) => ({ ...k, text: k.text + ' 추가' })) }));
  assert.notEqual(surveyKey(START), surveyKey({ ...START, drills: START.drills.slice().reverse() }));
});

if (!process.exitCode) console.log(`throwing-velo survey selftest: ${groups} groups passed`);
else console.log(`${groups} groups passed`);
