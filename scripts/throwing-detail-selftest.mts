/**
 * 투구 프로그램 미리보기(R4 Task 1, 2026-12-22) — 주소 · 자료 검사. 화면을 그리지 않는다.
 *   node --import ./scripts/alias-register.mjs scripts/throwing-detail-selftest.mts
 * 열한 카드(수준 넷 · 공개 일곱)가 저마다 미리보기 주소로 열리고, 모르는 값은 전체로 간다. 시작 · 이어 하기는 따로 된 실행 화면(view=plan).
 * 사실 네 칸 · 일정 미리보기는 실제 목록(levels · throwing-catalog)에서 읽는다. 투구 탭 줄과 전체 목록이 미리보기 주소를 쓴다(원문 검사).
 * 문구(program-copy.ts)는 GPT 담당 · 따로 검사한다 — 여기서는 열쇠만 넘긴다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MECHANICS_LEVELS, levelSession, SESSIONS_PER_LEVEL } from '@/lib/mechanics/levels';
import { THROWING_PATH, THROWING_PROGRAMS, stepsOf, throwingProgram } from '@/lib/mechanics/throwing-catalog';
import { capabilityOfPath } from '@/lib/release-access';
import {
  PROGRAM_KEYS,
  SCHEDULE_PREVIEW_ROWS,
  levelPreviewHref,
  levelSchedule,
  previewFacts,
  previewSchedule,
  programPlanHref,
  programPreviewHref,
  programRoute,
  programShareText,
  heroOf,
  variantCaption,
} from '../native/src/pitch/program-preview.ts';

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
const query = (href: string) => Object.fromEntries(new URL(href, 'https://x').searchParams);

t('eleven keys: four levels then seven programs', () => {
  assert.deepEqual(PROGRAM_KEYS, [...MECHANICS_LEVELS.map((l) => l.key), ...THROWING_PROGRAMS.map((p) => p.id)]);
  assert.equal(PROGRAM_KEYS.length, 11);
});

t('every card opens its own preview in the programs route; gate is mechanics', () => {
  for (const l of MECHANICS_LEVELS) {
    const href = levelPreviewHref(l.key);
    assert.ok(href.startsWith(`${THROWING_PATH}?`));
    const r = programRoute(query(href));
    assert.equal(r.kind, 'level');
    assert.equal(r.kind === 'level' && r.level.key, l.key);
    assert.equal(capabilityOfPath(href, 'native').capability, 'mechanics');
  }
  for (const p of THROWING_PROGRAMS) {
    for (const href of [programPreviewHref(p.id), programPreviewHref(p.id, 'all'), programPlanHref(p.id)]) {
      assert.ok(href.startsWith(`${THROWING_PATH}?`));
      assert.equal(capabilityOfPath(href, 'native').capability, 'mechanics');
    }
    const pre = programRoute(query(programPreviewHref(p.id)));
    assert.equal(pre.kind === 'program' && pre.program.id, p.id);
    assert.equal(pre.kind === 'program' && pre.view, 'preview');
    const plan = programRoute(query(programPlanHref(p.id)));
    assert.equal(plan.kind === 'program' && plan.view, 'plan');
  }
});

t('unknown, malformed and mixed queries', () => {
  for (const q of [{}, { id: 'nope' }, { level: 'nope' }, { id: ['youth-preseason'] }, { level: ['intro'] }, { level: 'master' }, { id: '' }])
    assert.deepEqual(programRoute(q as never), { kind: 'overview' });
  /* 예전 ?id= 그대로 — 기존 주소가 미리보기로 열린다, 모르는 view 는 미리보기 */
  const legacy = programRoute({ id: 'in-season-starter', from: 'all' });
  assert.equal(legacy.kind === 'program' && legacy.view, 'preview');
  assert.equal(programRoute({ id: 'in-season-starter', view: 'weird' }).kind === 'program', true);
  assert.equal((programRoute({ id: 'in-season-starter', view: 'weird' }) as { view: string }).view, 'preview');
  /* 둘 다 오면 공개 프로그램 id 가 먼저 — level 은 따로 확인한다 */
  const both = programRoute({ id: 'in-season-starter', level: 'intro' });
  assert.equal(both.kind, 'program');
  assert.equal(programRoute({ id: 'nope', level: 'intro' }).kind, 'level');
  assert.equal(programRoute({ level: 'intro', view: 'plan' }).kind, 'level');
});

t('four facts for every card, real catalog values', () => {
  for (const key of PROGRAM_KEYS) {
    const facts = previewFacts(key);
    assert.equal(facts.length, 4, key);
    for (const f of facts) {
      assert.ok(f.label.trim() && f.value.trim(), `${key} fact filled`);
      assert.ok(!/[—]/.test(f.value), `${key} no em dash`);
    }
  }
  const starter = throwingProgram('in-season-starter')!;
  assert.equal(previewFacts(starter.id)[0].value, starter.length);
  assert.ok(previewFacts(starter.id)[3].value.includes(starter.equipment[0]));
  assert.ok(previewFacts('intro')[0].value.includes(String(SESSIONS_PER_LEVEL)));
});

t('schedule previews follow each mode', () => {
  /* 선발: 갈래 미리보기는 고를 때마다 실제 칸, 기본은 예시로 표시 */
  for (const v of ['5', '6', '7']) {
    const s = previewSchedule(throwingProgram('in-season-starter')!, v);
    assert.equal(s.rows.length, Number(v));
    assert.equal(s.example, null);
  }
  const def = previewSchedule(throwingProgram('in-season-starter')!, null);
  assert.equal(def.rows.length, 5);
  assert.match(def.example!, /예시/);
  /* 유소년 15~18 은 중간 휴식 포함 */
  const youth = previewSchedule(throwingProgram('youth-preseason')!, '15-18');
  assert.ok(youth.rows.some((r) => r.title === '투구 휴식'));
  assert.deepEqual(youth.rows.map((r) => r.key), stepsOf(throwingProgram('youth-preseason')!, '15-18').map((x) => x.key));
  /* 단계: 원문 주 표시 */
  assert.deepEqual(previewSchedule(throwingProgram('offseason-velocity')!, null).rows.map((r) => r.when), ['1~4주', '5~10주', '11~14주', '15~16주']);
  /* 불펜: 순서 없음 */
  const daily = previewSchedule(throwingProgram('in-season-reliever')!, null);
  assert.equal(daily.ordered, false);
  assert.equal(daily.rows.length, 5);
  /* 카운트별 제구: 세션 한 번 안의 네 순서 */
  const single = previewSchedule(throwingProgram('count-command-bullpen')!, null);
  assert.equal(single.rows.length, 4);
  assert.match(single.note!, /한 번/);
  /* 수준: 연습 12회, 드릴은 예시 */
  for (const l of MECHANICS_LEVELS) {
    const s = levelSchedule(l);
    assert.equal(s.rows.length, SESSIONS_PER_LEVEL);
    s.rows.forEach((r, i) => assert.equal(r.body, levelSession(l.key, i)!.titles.join(' · ')));
    assert.match(s.example!, /예시/);
  }
  assert.ok(SCHEDULE_PREVIEW_ROWS >= 2 && SCHEDULE_PREVIEW_ROWS <= 3);
});

t('share text is public name and line only; hero art', () => {
  for (const key of PROGRAM_KEYS) {
    const text = programShareText(key);
    assert.ok(text.length > 0 && text.length < 200);
    assert.ok(!/기록|진행 중|\d{4}-\d{2}-\d{2}/.test(text), `${key} share has no history`);
    assert.doesNotMatch(text, /요\s*$/, `${key} share copy is not -요`);
  }
  assert.equal(variantCaption({ label: '5일', length: '5일' }), '5일');
  assert.equal(variantCaption({ label: '9~10세', length: '3~4주' }), '9~10세 · 3~4주');
  assert.equal(heroOf('count-command-bullpen'), 'pitch');
  assert.equal(heroOf('intro'), 'mechanics');
});

t('rail, combined list and screen use preview routes and the approved name', () => {
  const rail = readFileSync('native/src/pitch/lesson-panels.tsx', 'utf8');
  const screen = readFileSync('native/src/app/training-mechanics/programs.tsx', 'utf8');
  assert.match(rail, /levelPreviewHref\(l\.key\)/);
  assert.match(rail, /programPreviewHref\(p\.id\)/);
  assert.ok(!/['>]스로잉 프로그램/.test(rail), 'rail visible/a11y labels renamed');
  assert.match(rail, /label="투구 프로그램"/);
  assert.match(rail, /투구 프로그램 전체 보기/);
  assert.match(screen, /levelPreviewHref\(l\.key/);
  assert.match(screen, /programPlanHref\(active\.programId/);
  assert.ok(!/'스로잉 프로그램'/.test(screen), 'screen titles/back labels renamed');
  assert.match(screen, /<ProgramPreview/);
  /* 수준 미리보기는 실행 자료(서버) 없이 그린다 — 진행 상태를 읽는 훅은 WithPlan 안에만 */
  assert.equal(screen.match(/useScreenData<Plan>/g)?.length, 1);
  assert.ok(screen.indexOf("route.kind === 'level'") < screen.indexOf('function WithPlan'), 'level branch returns before plan hook');
  const detail = readFileSync('native/src/pitch/program-detail.tsx', 'utf8');
  assert.match(detail, /import \{ programCopy \} from '\.\/program-copy'/);
  assert.ok(!/\brpc\b|useScreenData/.test(detail), 'preview never reads or writes the server');
});



t('two columns and shared program covers', () => {
  const screen = readFileSync('native/src/app/training-mechanics/programs.tsx', 'utf8');
  const rail = readFileSync('native/src/pitch/lesson-panels.tsx', 'utf8');
  assert.match(screen, /<ProgramGrid/);
  assert.ok(screen.includes("canOpen('/library/mechanics'") && screen.includes("pushOpen('/library/mechanics'"), 'gated drill library from catalog');
  assert.match(rail, /<ProgramTile/);
  const tile = readFileSync('native/src/pitch/program-tile.tsx', 'utf8');
  for (const key of PROGRAM_KEYS) assert.ok(tile.includes("'" + key + "'"), key);
});

console.log(`throwing-detail selftest: ${n} groups passed`);
