/**
 * 투구 탭 목적별 스로잉 프로그램 자료(lib/mechanics/throwing-catalog.ts — 서버 · 앱 공용) 검사 — 2026-12-22(R2: 실행 칸 · 관문).
 *   node --import ./scripts/alias-register.mjs scripts/throwing-programs-selftest.mts
 * 일곱 · id 가 겹치지 않음 · https 주소 · 칸이 비지 않음 · 정확한 양(구 · kg · m)이 글에 없음 · 모르는 id 는 전체로 ·
 * 상세 주소가 투구 레슨과 같은 베타 잠금('mechanics')을 받음 · 원래 수준 넷은 그대로.
 */
import {
  THROWING_COMMON,
  THROWING_PATH,
  THROWING_PROGRAMS,
  THROWING_PROGRAM_GROUPS,
  throwingHref,
  throwingProgram,
  throwingVariant,
  THROWING_CONFIRM_TEXT,
  stepsOf,
} from '@/lib/mechanics/throwing-catalog';
import { accessAllowsPath, capabilityOfPath, RELEASE_POLICY_VERSION, type ReleaseAccess } from '@/lib/release-access';
import { MECHANICS_LEVELS } from '@/lib/mechanics/levels';

let pass = 0;
let fail = 0;
const ok = (cond: unknown, msg: string) => {
  if (cond) pass++;
  else {
    fail++;
    console.error('FAIL', msg);
  }
};

const EXPECTED = [
  'youth-preseason',
  'offseason-velocity',
  'weighted-ball-intro',
  'in-season-starter',
  'in-season-reliever',
  'count-command-bullpen',
  'first-outing-ramp',
];
ok(THROWING_PROGRAMS.length === 7, 'seven programs');
ok(new Set(THROWING_PROGRAMS.map((p) => p.id)).size === 7, 'unique ids');
ok(new Set(THROWING_PROGRAMS.map((p) => p.name)).size === 7, 'unique names');
ok(JSON.stringify(THROWING_PROGRAMS.map((p) => p.id)) === JSON.stringify(EXPECTED), 'expected ids in order');
ok(
  JSON.stringify(THROWING_PROGRAMS.map((p) => p.name)) ===
    JSON.stringify(['유소년 시즌 전 투구', '비시즌 구속 훈련', '가중구 입문', '선발 등판 사이 루틴', '불펜 투수 당일 루틴', '카운트별 제구 불펜', '시즌 첫 등판 준비']),
  'expected Korean names'
);

ok(
  JSON.stringify(THROWING_PROGRAM_GROUPS.map(({ label, programs }) => [label, programs.map((p) => p.id)])) === JSON.stringify([
    ['시즌 준비', ['youth-preseason', 'first-outing-ramp']],
    ['구속·가중구', ['offseason-velocity', 'weighted-ball-intro']],
    ['시즌 중 관리', ['in-season-starter', 'in-season-reliever']],
    ['제구 훈련', ['count-command-bullpen']],
  ]),
  'purpose groups show each stable program ID exactly once, in display order'
);

/* 정확한 양을 적지 않는다 — 숫자 뒤 구 · 개 · 회 · kg · g · m · 피트 · oz 가 오면 실패(주 · 일 · 세 · 쪽 같은 기간 · 나이 · 판은 된다) */
const DOSE = /\d+\s*(?:구|개|회|번|kg|g\b|m\b|미터|피트|ft|oz|온스|mph|km)/i;
const texts = (p: (typeof THROWING_PROGRAMS)[number]) => [
  p.name,
  p.line,
  p.org,
  p.length,
  p.audience,
  p.goal,
  p.load,
  ...p.equipment,
  ...p.readiness,
  ...p.steps.flatMap((s) => [s.when, s.title, s.body]),
  ...(p.variants ?? []).flatMap((v) => [v.label, v.length, ...(v.steps ?? []).flatMap((s) => [s.when, s.title, s.body])]),
];

for (const p of THROWING_PROGRAMS) {
  ok(/^[a-z0-9-]+$/.test(p.id), `${p.id}: id is url-safe`);
  for (const k of ['name', 'line', 'org', 'length', 'audience', 'goal', 'load'] as const) ok(p[k].trim().length > 0, `${p.id}: ${k} filled`);
  ok(p.equipment.length > 0, `${p.id}: equipment`);
  ok(p.readiness.length > 0, `${p.id}: readiness limits`);
  ok(p.steps.length >= 3, `${p.id}: concrete outline (>=3 steps)`);
  ok(p.sources.length > 0, `${p.id}: at least one source`);
  for (const src of p.sources) {
    let u: URL | null = null;
    try {
      u = new URL(src.url);
    } catch {
      u = null;
    }
    ok(u && u.protocol === 'https:' && !!u.hostname, `${p.id}: https url ${src.url}`);
    ok(src.label.trim().length > 0, `${p.id}: source label`);
  }
  for (const t of texts(p)) {
    ok(!DOSE.test(t), `${p.id}: no exact dosage in "${t}"`);
    ok(!t.includes('—'), `${p.id}: no em dash in "${t}"`);
    ok(!/[a-z]{4,}/.test(t.replace(/Pitch Smart|MLB|USA Baseball|Driveline Baseball|Driveline|Tread Athletics|Tread|Grady’s Pitching School|Pitching Coach U|PBSCCS|PlyoCare|Plyo/g, '')), `${p.id}: Korean copy (no stray English) "${t}"`);
  }
  if (p.variants) {
    ok(p.variants.length >= 2, `${p.id}: variants are a real choice`);
    ok(new Set(p.variants.map((v) => v.key)).size === p.variants.length, `${p.id}: unique variant keys`);
    ok(!!p.variantLabel, `${p.id}: variant label`);
    ok(throwingVariant(p, 'nope')?.key === p.variants[0].key, `${p.id}: unknown variant falls back to first`);
    for (const v of p.variants) ok(throwingVariant(p, v.key)?.key === v.key, `${p.id}: variant ${v.key} selectable`);
  } else ok(throwingVariant(p, null) === null, `${p.id}: no variants -> null`);
}

/* 갈래가 요구대로 — 나이대 넷, 선발 간격 셋(5 · 6 · 7) */
const youth = throwingProgram('youth-preseason')!;
ok(JSON.stringify(youth.variants?.map((v) => [v.label, v.length])) === JSON.stringify([['9~10세', '3~4주'], ['11~12세', '3~4주'], ['13~14세', '4~6주'], ['15~18세', '6~8주']]), 'youth age bands');
const starter = throwingProgram('in-season-starter')!;
ok(JSON.stringify(starter.variants?.map((v) => v.steps?.length)) === JSON.stringify([5, 6, 7]), 'starter 5/6/7-day outlines');
ok(starter.variants!.every((v) => v.steps!.at(-1)!.title === '다음 등판' && v.steps![0].title === '회복'), 'starter recovery -> next start');
ok(starter.variants!.every((v) => v.steps!.some((s) => s.title === '제구 불펜')), 'starter mid-cycle command bullpen');
ok(
  JSON.stringify(starter.variants!.map((v) => v.steps?.find((step) => step.title === '제구 불펜')?.when)) ===
    JSON.stringify(['등판 후 3일째', '등판 후 3일째', '등판 후 4일째']),
  'Tread p.70 command bullpen after three, three, or four days'
);
ok(youth.variants?.at(-1)?.steps?.some((s) => s.title === '투구 휴식'), 'Pitch Smart 15–18 mid-progression rest');
const reliever = throwingProgram('in-season-reliever')!;
ok(JSON.stringify(reliever.steps.map((s) => s.when)) === JSON.stringify(['등판 예정', '등판 가능', '어제 던짐', '내일 등판 유력', '전후 등판 없음']), 'reliever five states');
ok(throwingProgram('offseason-velocity')!.steps.map((s) => s.when).join(',') === '1~4주,5~10주,11~14주,15~16주', 'driveline 16-week phases');

/* 주소 · 모르는 id */
ok(throwingProgram('nope') === null && throwingProgram(undefined) === null && throwingProgram(['youth-preseason']) === null, 'unknown / array id -> overview');
ok(throwingProgram('youth-preseason')?.name === '유소년 시즌 전 투구', 'known id');
ok(throwingHref() === THROWING_PATH && throwingHref('a b') === `${THROWING_PATH}?id=a%20b`, 'href encoding');

/* 잠금 — 상세 · 전체 주소가 투구 레슨과 같은 칸 */
const lesson = capabilityOfPath('/training-mechanics', 'native').capability;
for (const href of [THROWING_PATH, throwingHref('youth-preseason'), `${throwingHref('in-season-starter')}&from=all`])
  ok(capabilityOfPath(href, 'native').capability === lesson && lesson === 'mechanics', `gate ${href} = mechanics`);
const beta = (allowed: string[]): ReleaseAccess =>
  ({ stage: 'beta', policyVersion: RELEASE_POLICY_VERSION, restricted: true, allowed, adminPerms: [] }) as unknown as ReleaseAccess;
ok(!accessAllowsPath(null, throwingHref('youth-preseason'), 'native'), 'unknown policy blocks deep link');
ok(!accessAllowsPath(beta([]), throwingHref('youth-preseason'), 'native'), 'beta without mechanics blocks deep link');
ok(accessAllowsPath(beta(['mechanics']), throwingHref('youth-preseason'), 'native'), 'beta with mechanics opens');

/* R2 실행 칸 — 방식 · 칸 열쇠 · 부담 표시 · 관문(2026-12-22) */
const MODES: Record<string, string> = {
  'youth-preseason': 'phases',
  'offseason-velocity': 'phases',
  'weighted-ball-intro': 'phases',
  'in-season-starter': 'starter',
  'in-season-reliever': 'daily',
  'count-command-bullpen': 'single',
  'first-outing-ramp': 'phases',
};
for (const p of THROWING_PROGRAMS) {
  ok(p.mode === MODES[p.id], `${p.id}: mode ${MODES[p.id]}`);
  for (const list of [p.steps, ...(p.variants ?? []).map((v) => v.steps ?? p.steps)]) {
    ok(new Set(list.map((st) => st.key)).size === list.length, `${p.id}: unique step keys`);
    ok(list.every((st) => /^[a-z0-9-]+$/.test(st.key) && (st.load === 'arm' || st.load === 'none')), `${p.id}: key/load shape`);
  }
  ok(Array.isArray(p.gate.confirm), `${p.id}: gate confirm list`);
  for (const k of p.gate.confirm) ok(!!THROWING_CONFIRM_TEXT[k], `${p.id}: confirm ${k} has copy`);
}
const loads = (id: string, variant: string | null = null) => {
  const p = throwingProgram(id)!;
  return stepsOf(p, variant)
    .map((st) => `${st.key}:${st.load}`)
    .join(',');
};
ok(loads('in-season-starter', '5') === 'recover:none,catch:arm,bullpen-3:arm,light-4:arm,start:none', 'starter 5 keys/loads');
ok(loads('in-season-starter', '7').split(',').length === 7 && loads('in-season-starter', '6').split(',').length === 6, 'starter one step per day');
ok(loads('youth-preseason', '15-18') === 'catch:arm,flat:arm,rest:none,mound:arm', 'youth 15-18 keeps rest phase');
ok(loads('youth-preseason', '9-10') === 'catch:arm,flat:arm,mound:arm', 'youth 9-10 phases');
ok(loads('in-season-reliever') === 'game:none,available:arm,recover:none,tomorrow:arm,command:arm', 'reliever five situations');
ok(loads('first-outing-ramp').endsWith('first-start:none'), 'first outing game itself is annotation');
ok(
  JSON.stringify(throwingProgram('offseason-velocity')!.steps.map((st) => st.weeks)) ===
    JSON.stringify([
      [1, 4],
      [5, 10],
      [11, 14],
      [15, 16],
    ]),
  'velocity week spans'
);
ok(stepsOf(throwingProgram('in-season-starter')!, null).length === 0, 'starter needs an interval choice');
ok(stepsOf(throwingProgram('youth-preseason')!, 'nope').length === 0, 'unknown variant -> no steps');
const gate = (id: string) => throwingProgram(id)!.gate;
for (const id of ['offseason-velocity', 'weighted-ball-intro'])
  ok(
    gate(id).adult === true && gate(id).confirm.join() === 'coach,equipment' && throwingProgram(id)!.restBetween === true,
    `${id}: adult + coach + equipment + rest between`
  );
ok(gate('first-outing-ramp').minAge === 15, 'first outing 15+');
ok(
  JSON.stringify(youth.variants!.map((v) => [v.ages, v.expectedWeeks, v.restBetween ?? false])) ===
    JSON.stringify([
      [[9, 10], [3, 4], true],
      [[11, 12], [3, 4], true],
      [[13, 14], [4, 6], false],
      [[15, 18], [6, 8], false],
    ]),
  'youth bands ages / weeks / 9-12 rest between'
);
ok(!('noRecord' in THROWING_COMMON), 'reference-only copy removed');

/* 원래 수준 넷 그대로 */
ok(MECHANICS_LEVELS.length === 4, 'original four levels untouched');
ok(THROWING_COMMON.notice.includes('공식 싱커 프로그램이 아닙니다'), 'no-affiliation notice');

console.log(`throwing-programs selftest: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
