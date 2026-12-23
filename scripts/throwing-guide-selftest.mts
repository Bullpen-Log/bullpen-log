/**
 * 스로잉 프로그램 단계 안내(THROWING-R6, 2026-12-23)의 순수 검사 — DB · 서버 없음.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-guide-selftest.mts
 * 안내 순서(lib/mechanics/throwing-guide.ts): 카운트별 제구 네 칸 그대로 · 나머지는 준비 → 그날 할 일 → 몸 상태 확인(팔 쓰는 칸만) ·
 * 회복 · 휴식 · 기록만은 추가 투구 안내 없음 · 원문 목록의 문장만 · 칸 · 갈래마다 다름.
 * 상태(lib/mechanics/throwing.ts): guided 세션의 cursor 저장 · JSON 왕복 · 건너뛰기 · 늦은 화면 · 재시도 · 이른 완료 · 접는 날 · 나이 ·
 * 지난날 · 바꾸기 · 다시 시작 · 예전 앱(안내 없는 세션) 그대로, 오늘 기록 뒤 다음 할 일, 마친 프로그램 확인.
 * 수준 카드 넘기기(native/src/pitch/program-preview.ts): 고른 수준을 레슨 화면에 넘기고, 같은 수준은 이어 하기 · 다른 수준은 바꾸기 확인.
 */
import assert from 'node:assert/strict';
import {
  advancePhase,
  advanceCue,
  completeSession,
  finishedRunOf,
  openSession,
  readThrowingState,
  startPlan,
  throwingView,
  emptyThrowingState,
  type ThrowingFold,
  type ThrowingState,
} from '@/lib/mechanics/throwing';
import { guideCues, RECORD_ONLY_CUE } from '@/lib/mechanics/throwing-guide';
import { THROWING_COMMON, THROWING_PROGRAMS, stepsOf, throwingProgram, type ThrowingStep } from '@/lib/mechanics/throwing-catalog';
import { MECHANICS_LEVELS } from '@/lib/mechanics/levels';
import { levelHandoff, levelLessonHref, lessonLevelParam } from '../native/src/pitch/program-preview.ts';

let n = 0;
const t = (name: string, fn: () => void) => {
  try {
    fn();
    n++;
  } catch (e) {
    console.error('FAIL', name);
    throw e;
  }
};
const D = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString().slice(0, 10);
const NOW = (day: number) => `${D(day)}T03:00:00.000Z`;
const ADULT = 25;
const PAIN: ThrowingFold = { because: 'pain', reason: '오늘 어깨 통증' };
let seq = 0;
const id = (p = 'tok') => `${p}-${String(++seq).padStart(6, '0')}`;
type Ok<T> = Exclude<T, { error: string }>;
function ok<T>(r: T): Ok<T> {
  if (r && typeof r === 'object' && 'error' in (r as object)) throw new Error(`unexpected error: ${(r as unknown as { error: string }).error}`);
  return r as Ok<T>;
}
function err(r: unknown, code?: string, match?: RegExp) {
  assert.ok(r && typeof r === 'object' && 'error' in r, `expected error, got ${JSON.stringify(r)?.slice(0, 200)}`);
  if (code) assert.equal((r as { code?: string }).code, code);
  if (match) assert.match((r as { error: string }).error, match);
  return r as { error: string; code?: string };
}
const save = (s: ThrowingState) => readThrowingState(JSON.parse(JSON.stringify(s)));
const start = (s: ThrowingState, programId: string, o: Partial<Parameters<typeof startPlan>[1]> = {}) =>
  save(
    ok(
      startPlan(s, {
        runId: o.runId ?? id('run'),
        programId,
        variant: null,
        anchor: null,
        confirmations: ['coach', 'equipment'],
        expectedRunId: s.run?.id ?? null,
        today: D(1),
        age: ADULT,
        ...o,
      })
    ).state
  );
const open = (s: ThrowingState, day: number, stepKey: string, o: { guided?: boolean; fold?: ThrowingFold; age?: number | null; token?: string } = {}) => {
  const token = o.token ?? id();
  const r = ok(openSession(s, { runId: s.run!.id, stepKey, token, today: D(day), now: NOW(day), age: o.age ?? ADULT, fold: o.fold ?? null, guided: o.guided ?? true }));
  return { state: save(r.state), token };
};
const adv = (s: ThrowingState, token: string, to: number, day: number, o: { fold?: ThrowingFold; age?: number | null } = {}) =>
  advanceCue(s, { runId: s.run!.id, token, to, today: D(day), age: o.age === undefined ? ADULT : o.age, fold: o.fold ?? null });
const view = (s: ThrowingState, day: number, fold: ThrowingFold = null, age: number | null = ADULT) => throwingView(s, { today: D(day), age, fold });

/* 원문 목록에 있는 문장들 — 안내의 모든 줄은 여기서만 나온다 */
const catalogLines = new Set<string>();
const addLines = (text: string) => text.split('\n').forEach((l) => catalogLines.add(l));
for (const p of THROWING_PROGRAMS) {
  [...p.readiness, p.load, p.goal].forEach(addLines);
  for (const st of [...p.steps, ...(p.variants ?? []).flatMap((v) => v.steps ?? [])]) addLines(st.body);
}
Object.values(THROWING_COMMON).forEach(addLines);
addLines(RECORD_ONLY_CUE);

const allSteps = () =>
  THROWING_PROGRAMS.flatMap((p) => {
    const variants = p.variants?.length ? p.variants.map((v) => v.key) : [null];
    return variants.flatMap((variant) =>
      p.mode === 'single'
        ? [{ p, variant, step: { key: 'session', when: p.length, title: p.name, body: p.goal, load: 'arm' } as ThrowingStep }]
        : stepsOf(p, variant).map((step) => ({ p, variant, step }))
    );
  });

/* ---------------- 안내 순서 ---------------- */
t('count-command = exactly its four catalog cues in order', () => {
  const p = throwingProgram('count-command-bullpen')!;
  const cues = guideCues(p, null, { key: 'session', when: p.length, title: p.name, body: p.goal, load: 'arm' }, { annotation: false });
  assert.deepEqual(
    cues.map((c) => [c.key, c.when, c.title, c.body]),
    p.steps.map((s) => [s.key, s.when, s.title, s.body])
  );
  assert.equal(cues.length, 4);
});

t('every program · variant · step: ordered cues from catalog sentences only, 니다 endings', () => {
  let count = 0;
  for (const { p, variant, step } of allSteps()) {
    const cues = guideCues(p, variant, step, { annotation: false });
    assert.ok(cues.length >= 1, `${p.id}/${variant}/${step.key}`);
    assert.equal(new Set(cues.map((c) => c.key)).size, cues.length, 'unique keys');
    for (const c of cues) {
      for (const line of c.body.split('\n')) {
        assert.ok(catalogLines.has(line), `${p.id}/${step.key}/${c.key}: not from catalog: ${line}`);
        assert.match(line, /니다\.?$/, `ending: ${line}`);
      }
      assert.ok(c.title.length > 0 && c.title.length <= 14, `short title ${c.title}`);
    }
    if (p.mode !== 'single') {
      const work = cues.find((c) => c.key === step.key);
      assert.ok(work, 'the day work cue is present');
      assert.equal(work!.body, step.body, 'work cue keeps the catalog body (conditions included)');
      assert.equal(work!.title, step.title);
    }
    count++;
  }
  assert.ok(count >= 30, `covered ${count}`);
});

t('recovery · rest · game (load none) never get throwing or extra cues', () => {
  for (const { p, variant, step } of allSteps()) {
    if (step.load !== 'none') continue;
    const cues = guideCues(p, variant, step, { annotation: false });
    assert.equal(cues.length, 1, `${p.id}/${step.key}`);
    assert.equal(cues[0].throwing, false);
    assert.equal(cues[0].body, step.body);
  }
});

t('arm steps: preparation → work (throwing) → body check; prep and check never throwing', () => {
  for (const { p, variant, step } of allSteps()) {
    if (step.load !== 'arm' || p.mode === 'single') continue;
    const cues = guideCues(p, variant, step, { annotation: false });
    assert.deepEqual(cues.map((c) => c.key), ['prep', step.key, 'check'], `${p.id}/${step.key}`);
    assert.deepEqual(cues.map((c) => c.throwing), [false, true, false]);
    assert.ok(cues[2].body.includes(THROWING_COMMON.painStop));
  }
});

t('record-only (annotation): one plain cue, no throwing', () => {
  for (const { p, variant, step } of allSteps()) {
    const cues = guideCues(p, variant, step, { annotation: true });
    assert.equal(cues.length, 1);
    assert.equal(cues[0].body, RECORD_ONLY_CUE);
    assert.equal(cues[0].throwing, false);
  }
});

t('cues are distinct by step within a program and variant-specific where the source differs', () => {
  for (const p of THROWING_PROGRAMS) {
    if (p.mode === 'single') continue;
    for (const v of p.variants?.length ? p.variants.map((x) => x.key) : [null]) {
      const sigs = stepsOf(p, v).map((s) => JSON.stringify(guideCues(p, v, s, { annotation: false })));
      assert.equal(new Set(sigs).size, sigs.length, `${p.id}/${v}`);
    }
  }
  const youth = throwingProgram('youth-preseason')!;
  const catchStep = stepsOf(youth, '9-10')[0];
  const young = guideCues(youth, '9-10', catchStep, { annotation: false })[0].body;
  const older = guideCues(youth, '15-18', stepsOf(youth, '15-18')[0], { annotation: false })[0].body;
  assert.ok(young.includes('9~12세는 연속으로 던지는 날을 피합니다.'));
  assert.ok(!older.includes('9~12세'), 'older variant does not get the 9~12 line');
  const wb = throwingProgram('weighted-ball-intro')!;
  const flatPrep = guideCues(wb, null, wb.steps[2], { annotation: false })[0].body;
  const introPrep = guideCues(wb, null, wb.steps[0], { annotation: false })[0].body;
  assert.ok(flatPrep.includes('후반 단계의 평지 투구'), 'flat phase prep mentions coach-set day');
  assert.ok(!introPrep.includes('후반 단계의 평지 투구'));
});

/* ---------------- 상태: 열기 · 넘기기 · 완료 ---------------- */
t('guided open stores cursor 0 and survives JSON round trip; old (unguided) open unchanged', () => {
  let s = start(emptyThrowingState(), 'count-command-bullpen');
  const g = open(s, 1, 'session');
  assert.equal(g.state.run!.open!.guided, true);
  assert.equal(g.state.run!.open!.cursor, 0);
  assert.deepEqual(save(g.state), g.state);
  const legacy = open(s, 1, 'session', { guided: false });
  assert.equal(legacy.state.run!.open!.guided, undefined);
  assert.equal(legacy.state.run!.open!.cursor, undefined);
  assert.equal('guided' in JSON.parse(JSON.stringify(legacy.state)).run.open, false, 'no extra fields for R5 clients');
  /* 나쁜 cursor 는 처음으로(앞으로 건너뛰지 않는다) */
  const raw = JSON.parse(JSON.stringify(g.state));
  raw.run.open.cursor = 99;
  assert.equal(readThrowingState(raw).run!.open!.cursor, 0);
  raw.run.open.cursor = -1;
  assert.equal(readThrowingState(raw).run!.open!.cursor, 0);
  s = legacy.state;
  ok(completeSession(s, { runId: s.run!.id, token: legacy.token, today: D(1), now: NOW(1) }));
});

t('count-command: next through four cues in order, no skipping, retry safe, final complete once', () => {
  let s = start(emptyThrowingState(), 'count-command-bullpen');
  const o = open(s, 1, 'session');
  s = o.state;
  let v = view(s, 1).active!.open!.guide!;
  assert.equal(v.cursor, 0);
  assert.equal(v.total, 4);
  assert.equal(v.current.key, 'setup');
  assert.equal(v.next!.key, 'first');
  assert.equal(v.isLast, false);
  err(completeSession(s, { runId: s.run!.id, token: o.token, today: D(1), now: NOW(1) }), 'order');
  err(adv(s, o.token, 2, 1), 'stale', /순서/);
  s = save(ok(adv(s, o.token, 1, 1)).state);
  err(adv(s, o.token, 0, 1), 'stale', /순서/);
  const again = ok(adv(s, o.token, 1, 1));
  assert.equal(again.already, true, 'same step retry does not advance twice');
  assert.equal(save(again.state).run!.open!.cursor, 1);
  s = save(ok(adv(s, o.token, 2, 1)).state);
  s = save(ok(adv(s, o.token, 3, 1)).state);
  v = view(s, 1).active!.open!.guide!;
  assert.equal(v.current.key, 'review');
  assert.equal(v.next, null);
  assert.equal(v.isLast, true);
  err(adv(s, o.token, 4, 1), 'stale');
  err(completeSession(s, { runId: s.run!.id, token: o.token, today: D(1), now: NOW(1), cursor: 2 }), 'stale');
  const done = ok(completeSession(s, { runId: s.run!.id, token: o.token, today: D(1), now: NOW(1), cursor: 3 }));
  s = save(done.state);
  assert.equal(s.run, null, 'single program finished');
  const retry = ok(completeSession(s, { runId: done.entry.runId, token: o.token, today: D(1), now: NOW(1), cursor: 3 }));
  assert.equal(retry.already, true);
  assert.equal(save(retry.state).history.length, 1, 'recorded exactly once');
  const fin = finishedRunOf(view(s, 1), 'count-command-bullpen');
  assert.ok(fin && fin.reason === 'finished' && fin.sessions === 1, 'finished confirmation available');
});

t('stale run / token / date rejected', () => {
  let s = start(emptyThrowingState(), 'offseason-velocity');
  const o = open(s, 1, 'adapt');
  s = o.state;
  err(advanceCue(s, { runId: id('run'), token: o.token, to: 1, today: D(1), age: ADULT, fold: null }), 'stale');
  err(advanceCue(s, { runId: s.run!.id, token: id(), to: 1, today: D(1), age: ADULT, fold: null }), 'stale');
  err(adv(s, o.token, 1, 2), 'stale', /어제/);
  const legacy = start(emptyThrowingState(), 'offseason-velocity');
  const lo = open(legacy, 1, 'adapt', { guided: false });
  err(adv(lo.state, lo.token, 1, 1), 'stale');
  /* 지난날 연 세션은 오늘 다시 시작 — 일정 칸의 기록은 하지 않는다 */
  const v2 = view(s, 2).active!;
  assert.equal(v2.open, null);
  assert.match(v2.note!, /지난날/);
  const reopen = open(s, 2, 'adapt');
  assert.equal(reopen.state.run!.open!.cursor, 0);
});

t('fold mid-session: no next throwing cue, may leave the work cue, completion only at the end', () => {
  let s = start(emptyThrowingState(), 'offseason-velocity');
  const o = open(s, 1, 'adapt');
  s = o.state;
  err(adv(s, o.token, 1, 1, { fold: PAIN }), 'fold');
  const vfa = view(s, 1, PAIN).active!;
  const vf = vfa.open!.guide!;
  assert.ok(vf.blocked, 'next blocked shown');
  assert.equal(vfa.note, '오늘은 추가로 던지지 않습니다.\n이미 진행한 순서까지만 이어갑니다.', 'guided note does not promise completion');
  assert.equal(vf.next!.throwing, true);
  s = save(ok(adv(s, o.token, 1, 1)).state);
  /* 이미 던진 뒤 접는 날이 됨 — 확인 칸으로만 넘어간다 */
  s = save(ok(adv(s, o.token, 2, 1, { fold: PAIN })).state);
  assert.equal(view(s, 1, PAIN).active!.open!.guide!.isLast, true);
  ok(completeSession(s, { runId: s.run!.id, token: o.token, today: D(1), now: NOW(1), cursor: 2 }));
});

t('age gate revalidated on progression', () => {
  let s = start(emptyThrowingState(), 'weighted-ball-intro');
  const o = open(s, 1, 'intro');
  s = o.state;
  err(adv(s, o.token, 1, 1, { age: 17 }), 'gate');
  err(adv(s, o.token, 1, 1, { age: null }), 'gate');
  ok(adv(s, o.token, 1, 1));
});

t('guided completion rejects a missing cursor, rechecks age and respects late recovery restrictions', () => {
  const plan = start(emptyThrowingState(), 'weighted-ball-intro');
  const o = open(plan, 1, 'intro');
  let s = save(ok(adv(o.state, o.token, 1, 1)).state);
  const interrupted = view(s, 1, PAIN).active!.open!.guide!;
  assert.equal(interrupted.current.throwing, false);
  assert.doesNotMatch(interrupted.current.body, /캐치볼/);
  assert.equal(interrupted.next!.key, 'check');
  s = save(ok(adv(s, o.token, 2, 1)).state);
  const input = { runId: s.run!.id, token: o.token, today: D(1), now: NOW(1) };
  err(completeSession(s, input), 'stale');
  err(completeSession(s, { ...input, cursor: 2, age: 17 }), 'gate');
  const done = ok(completeSession(s, { ...input, cursor: 2, age: ADULT }));
  const moved = ok(advancePhase(done.state, { runId: input.runId, phase: 0, today: D(1) })).state;
  assert.deepEqual(view(moved, 1).active!.today!.cues, []);
  const rest = open(start(emptyThrowingState(), 'in-season-reliever'), 1, 'recover');
  const saved = ok(completeSession(rest.state, { runId: rest.state.run!.id, token: rest.token, cursor: 0, today: D(1), now: NOW(1), fold: PAIN }));
  assert.equal(saved.entry.annotation, true);
});

t('recovery (none) guided: one cue, complete immediately, record-only on fold', () => {
  let s = start(emptyThrowingState(), 'in-season-starter', { variant: '5', anchor: D(1) });
  const v0 = view(s, 2).active!;
  assert.equal(v0.today!.stepKey, 'recover');
  assert.equal(v0.today!.cues.length, 1);
  assert.equal(v0.today!.cues[0].throwing, false);
  const o = open(s, 2, 'recover', { fold: PAIN });
  s = o.state;
  const g = view(s, 2, PAIN).active!.open!.guide!;
  assert.equal(g.total, 1);
  assert.equal(g.current.body, RECORD_ONLY_CUE);
  assert.equal(g.isLast, true);
  const done = ok(completeSession(s, { runId: s.run!.id, token: o.token, today: D(2), now: NOW(2), cursor: 0 }));
  assert.equal(done.entry.annotation, true);
});

t('starter today only; reliever chosen situation only; phases current phase only', () => {
  const st = start(emptyThrowingState(), 'in-season-starter', { variant: '6', anchor: D(1) });
  const today = view(st, 4).active!.today!;
  assert.equal(today.stepKey, 'bullpen-3');
  assert.deepEqual(today.cues.map((c) => c.key), ['prep', 'bullpen-3', 'check']);
  assert.ok(today.cues[0].body.includes('투구 수는 팀 계획을 따릅니다.'), 'bullpen day prep includes team pitch count line');
  const rel = start(emptyThrowingState(), 'in-season-reliever');
  const ro = open(rel, 1, 'tomorrow');
  const rg = view(ro.state, 1).active!.open!.guide!;
  assert.deepEqual(rg.cues.map((c) => c.key), ['prep', 'tomorrow', 'check']);
  assert.ok(!rg.cues.some((c) => c.key === 'command' || c.key === 'available'), 'only the selected situation');
  const ph = start(emptyThrowingState(), 'first-outing-ramp');
  assert.deepEqual(view(ph, 1).active!.today!.cues.map((c) => c.key), ['prep', 'catch-flat', 'check']);
  /* 막힌 칸(접는 날 팔)은 미리 보이는 안내가 없다 */
  assert.equal(view(ph, 1, PAIN).active!.today!.cues.length, 0);
});

t('next action after saving today', () => {
  /* 단계 + 회복일: 모레 · 단계 결정 */
  let s = start(emptyThrowingState(), 'weighted-ball-intro');
  let o = open(s, 1, 'intro');
  s = save(ok(adv(o.state, o.token, 1, 1)).state);
  s = save(ok(adv(s, o.token, 2, 1)).state);
  s = save(ok(completeSession(s, { runId: s.run!.id, token: o.token, today: D(1), now: NOW(1), cursor: 2 })).state);
  let nx = view(s, 1).active!.next!;
  assert.equal(nx.date, D(3), 'rest day tomorrow, next eligible the day after');
  assert.equal(nx.rest, true);
  assert.equal(nx.title, '가벼운 가중구 드릴');
  assert.match(nx.decision!, /단계 끝내기/);
  /* 단계 주 구간: 다음 단계 첫날 이전이면 그날 */
  /* 불펜: 내일 상황 선택 */
  s = start(emptyThrowingState(), 'in-season-reliever');
  o = open(s, 1, 'recover');
  s = save(ok(completeSession(o.state, { runId: o.state.run!.id, token: o.token, today: D(1), now: NOW(1), cursor: 0 })).state);
  nx = view(s, 1).active!.next!;
  assert.equal(nx.kind, 'situation');
  assert.equal(nx.date, D(2));
  /* 선발: 내일 칸 */
  s = start(emptyThrowingState(), 'in-season-starter', { variant: '5', anchor: D(1) });
  o = open(s, 2, 'recover');
  s = save(ok(completeSession(o.state, { runId: o.state.run!.id, token: o.token, today: D(2), now: NOW(2), cursor: 0 })).state);
  nx = view(s, 2).active!.next!;
  assert.equal(nx.date, D(3));
  assert.equal(nx.title, '캐치볼');
  /* 마지막 단계: 프로그램 마치기 결정 */
  s = start(emptyThrowingState(), 'youth-preseason', { variant: '13-14', age: 13 });
  s = { ...s, run: { ...s.run!, phase: 2 } };
  o = open(s, 1, 'mound', { age: 13 });
  s = save(ok(adv(o.state, o.token, 1, 1, { age: 13 })).state);
  s = save(ok(adv(s, o.token, 2, 1, { age: 13 })).state);
  s = save(ok(completeSession(s, { runId: s.run!.id, token: o.token, today: D(1), now: NOW(1), cursor: 2 })).state);
  nx = view(s, 1, null, 13).active!.next!;
  assert.equal(nx.rest, false);
  assert.equal(nx.date, D(2));
  assert.match(nx.decision!, /프로그램 마치기/);
  /* 오늘 기록이 없으면 다음 할 일도 없다 */
  assert.equal(view(start(emptyThrowingState(), 'in-season-reliever'), 1).active!.next, null);
});

t('replacement during an open guided session and explicit restart after finish', () => {
  let s = start(emptyThrowingState(), 'offseason-velocity');
  const o = open(s, 1, 'adapt');
  s = start(o.state, 'in-season-reliever', { expectedRunId: o.state.run!.id });
  assert.equal(s.run!.open, null);
  err(advanceCue(s, { runId: s.run!.id, token: o.token, to: 1, today: D(1), age: ADULT, fold: null }), 'stale');
  /* 마친 단일 세션 — 다시 시작은 새 run 으로만 */
  s = start(emptyThrowingState(), 'count-command-bullpen');
  const c = open(s, 1, 'session');
  s = c.state;
  for (let i = 1; i < 4; i++) s = save(ok(adv(s, c.token, i, 1)).state);
  s = save(ok(completeSession(s, { runId: s.run!.id, token: c.token, today: D(1), now: NOW(1), cursor: 3 })).state);
  assert.equal(view(s, 1).active, null);
  assert.equal(finishedRunOf(view(s, 1), 'count-command-bullpen')!.reason, 'finished');
  assert.equal(finishedRunOf(view(s, 1), 'in-season-reliever'), null);
  s = start(s, 'count-command-bullpen', { today: D(2) });
  assert.ok(s.run, 'explicit restart');
});

/* ---------------- 수준 카드 넘기기 ---------------- */
t('level card selection is carried to the lesson screen and resolved without writes', () => {
  for (const l of MECHANICS_LEVELS) {
    const href = levelLessonHref(l.key);
    assert.equal(href, `/training-mechanics?level=${l.key}`);
    assert.equal(lessonLevelParam(new URLSearchParams(href.split('?')[1]).get('level')), l.key);
  }
  assert.equal(lessonLevelParam('nope'), null);
  assert.equal(lessonLevelParam(['intro']), null);
  assert.equal(levelHandoff(null, null), null);
  assert.equal(levelHandoff('intro', null), 'pick');
  assert.equal(levelHandoff('intro', 'intro'), 'resume');
  assert.equal(levelHandoff('advanced', 'intro'), 'change');
});

console.log(`throwing-guide selftest: ${n} groups passed`);
