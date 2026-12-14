/**
 * 첫 운동 가이드 — 항목별 설명 · 클립의 볼 점(FIRST-EXERCISE-GUIDE r2, AC3).
 * 실행: node --import ./scripts/alias-register.mjs scripts/guide-item-copy-selftest.mts
 *
 * 두 갈래 근거를 섞지 않는다:
 *  - 실제 근거: item-copy.json(저장소 안 원문 설명에서 줄인 글, 줄마다 근거 파일 · 줄) — 같은 목적의 다른 드릴(레그 리프트 · 스텝백) · 공 크기 변형
 *  - 시험용 픽스처: FIXTURE_* (화면 · 계산 경로만 본다. 운영 글 · 클립이 아니다)
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { drillPurposeCopy, guideRegisterViolations } from '@/lib/workout/guide/copy';
import type { GuideItemInput } from '@/lib/workout/guide/contract';
import { ITEM_COPY_FILE, itemCopyFor, formalSentences, usableItemCopy, type ItemCopy } from '@/lib/workout/guide/item-copy';
import { buildGuidePlan, guidePurposeOf, shownObservation } from '@/lib/workout/guide/plan';
import type { ApprovedClip } from '@/lib/workout/guide/assets';
import planData from '@/lib/shoot/plan-data.json' with { type: 'json' };

let passed = 0;
const kase = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log('✓', name);
};

const { items, missing } = ITEM_COPY_FILE;
const ORG = /드라이브라인|트레드|패러다임|화이트삭스|driveline|tread|paradigm/i;

/* 촬영 계획의 항목(운영 DB 의 열쇠 · 제목 · 종류 사본) — 열쇠 · 제목 · 종류가 정확히 같은지 본다 */
const planRows = new Map<string, { title: string; kind: string }>();
for (const w of planData.weeks) for (const st of w.stations) for (const it of st.items) planRows.set(it.exerciseId, { title: it.title, kind: (it as { kind?: string }).kind === 'drill' ? 'drill' : 'exercise' });

const byTitle = (t: string) => {
  const c = items.find((x) => x.title === t);
  assert.ok(c, `item-copy 에 '${t}' 가 있어야 한다`);
  return c;
};
const drillOf = (c: ItemCopy, focusPoints: string[] = c.purpose ? [c.purpose] : []): GuideItemInput => ({
  key: { kind: c.kind, id: c.id },
  title: c.title,
  category: '무브먼트',
  equipment: [],
  focusPoints,
  stage: null,
  media: null,
});
const whyOf = (plan: ReturnType<typeof buildGuidePlan>, index = 0) => {
  const step = plan.steps[index];
  assert.ok(step?.id === 'why', `${plan.title}: ${index + 1}순위 이유`);
  return step;
};

kase('목록 모양: 모든 줄을 쓸 수 있고 열쇠가 겹치지 않으며 빠진 목록과 겹치지 않는다', () => {
  assert.ok(items.length > 0);
  for (const c of items) assert.ok(usableItemCopy(c), `${c.title}: 쓸 수 있는 모양`);
  const keys = items.map((c) => `${c.kind}:${c.id}`);
  assert.equal(new Set(keys).size, keys.length, '열쇠 중복 없음');
  for (const m of missing) assert.ok(!keys.includes(`${m.kind}:${m.id}`), `${m.title}: 빠진 항목은 목록에 없다`);
  assert.ok(ITEM_COPY_FILE.scope.length > 0 && ITEM_COPY_FILE.status.length > 0, '범위 · 상태를 밝힌다(전체 목록이 아니다)');
});

kase('열쇠 그대로: 모든 줄 · 빠진 줄의 id · 제목이 촬영 계획(운영 열쇠 사본)과 정확히 같다', () => {
  assert.ok(planRows.size > 0);
  for (const c of [...items, ...missing]) assert.deepEqual(planRows.get(c.id), { title: c.title, kind: c.kind }, `${c.title}: 같은 열쇠 · 같은 제목 · 같은 종류`);
});

kase('근거: 근거 파일이 저장소에 있고 줄 · id 가 그 파일에 있다', () => {
  for (const c of items) {
    const f = c.evidence.file;
    assert.ok(existsSync(f), `${c.title}: ${f}`);
    const text = readFileSync(f, 'utf8');
    for (const m of c.evidence.anchor.matchAll(/line (\d+)/g)) assert.ok(text.split('\n').length >= Number(m[1]), `${c.title}: ${f} ${m[0]}`);
    for (const m of c.evidence.anchor.matchAll(/id ([0-9a-f-]{36})/g)) assert.ok(text.includes(m[1]), `${c.title}: ${f} ${m[0]}`);
  }
});

kase('말투 · 길이: 운동 설명은 합니다체, 기관 이름 없음, 짧게, 볼 점은 한 문장 …확인합니다.', () => {
  for (const c of items) {
    for (const t of c.why == null ? [c.what] : [c.what, c.why]) {
      assert.ok(formalSentences(t), `${c.title}: ${t}`);
      assert.ok(!ORG.test(t), `${c.title}: 기관 이름`);
    }
    assert.ok(c.what.length <= 130 && (c.why ?? '').length <= 140, `${c.title}: 길이 ${c.what.length}/${(c.why ?? '').length}`);
    if (c.observation != null) {
      assert.ok(formalSentences(c.observation) && c.observation.endsWith('확인합니다.') && !ORG.test(c.observation), `${c.title}: ${c.observation}`);
      assert.equal(c.observation.split(/(?<=\.)\s+/).length, 1, `${c.title}: 볼 점은 한 문장`);
    }
  }
  const bad = items.flatMap((c) => [c.what, c.why ?? '', c.observation ?? ''].flatMap((t) => guideRegisterViolations(t, 'exercise').map((v) => `${c.title}: ${v}`)));
  assert.deepEqual(bad, [], '가이드 말투 검사기(copy.ts)로도 통과');
  assert.equal(formalSentences('좋아요.'), false);
  assert.equal(formalSentences('합니다.'), true);
  assert.equal(formalSentences('무게를 낮춘다.'), false);
  assert.equal(formalSentences('확인합니다. 다시 본다.'), false);
  assert.equal(formalSentences('시작한다.확인합니다.'), false);
  assert.equal(formalSentences('확인합니다. 0.5초간 유지합니다.'), true);
  assert.equal(formalSentences('본다?'), false);
});

kase('원문 동작 설명은 목록에만 보관하고 가이드에는 해당 영상의 이유만 남긴다', () => {
  for (const c of items) {
    const item = drillOf(c);
    assert.equal(itemCopyFor(item)?.copy.what, c.what);
    const plan = buildGuidePlan(item, null);
    assert.deepEqual(plan.steps.map((s) => s.id), ['why'], c.title);
    if (c.why) assert.equal(whyOf(plan).text, c.why, c.title);
  }
});

kase('실제 근거 — 같은 목적의 다른 드릴(레그 리프트 · 스텝백): r1 은 같은 글, r2 는 그 동작의 글', () => {
  const lift = byTitle('워터백 레그 리프트 플로우');
  const step = byTitle('스텝백 스로우 드릴');
  assert.equal(lift.purpose, step.purpose, '같은 목적(드리프트)');
  /* r1 재현: 항목별 설명이 없으면(목적 글만) 둘이 같다 */
  const r1Lift = buildGuidePlan(drillOf(lift), null, { itemCopy: [] });
  const r1Step = buildGuidePlan(drillOf(step), null, { itemCopy: [] });
  assert.equal(whyOf(r1Lift).text, whyOf(r1Step).text, 'r1: 같은 왜');
  /* r2 */
  const a = buildGuidePlan(drillOf(lift), null);
  const b = buildGuidePlan(drillOf(step), null);
  assert.notEqual(whyOf(a).text, whyOf(b).text);
  assert.equal(whyOf(a).text, lift.why);
  assert.equal(whyOf(b).text, step.why);
  assert.equal(whyOf(a).purposeLabel, whyOf(b).purposeLabel, '목적 이름표는 그대로 같은 목적');
});

kase('실제 근거 — 공 크기 변형: 작은 공 · 큰 공은 열쇠가 따로이고 하는 동작 글이 다르다', () => {
  const pairs = new Map<string, ItemCopy[]>();
  for (const c of items) {
    const m = c.title.match(/^(.*) \((작은|큰) 공\)$/);
    if (m) pairs.set(m[1], [...(pairs.get(m[1]) ?? []), c]);
  }
  let both = 0;
  for (const [base, vs] of pairs) {
    if (vs.length < 2) continue;
    both++;
    const [x, y] = vs;
    assert.notEqual(x.id, y.id, base);
    assert.notEqual(x.what, y.what, `${base}: 변형마다 다른 글`);
    assert.ok(x.what.includes(x.title.includes('작은 공') ? '작은' : '큰'), `${x.title}: 그 공을 말한다`);
    const px = buildGuidePlan(drillOf(x), null);
    const py = buildGuidePlan(drillOf(y), null);
    assert.notDeepEqual(px.key, py.key);
    assert.equal(itemCopyFor(drillOf(x))?.copy.what, x.what);
    assert.equal(itemCopyFor(drillOf(y))?.copy.what, y.what);
  }
  assert.ok(both >= 5, `두 변형이 모두 있는 묶음 ${both}개`);
});

kase('영상의 1순위 목적과 글의 목적이 다르면 왜만 목적 글로 돌아간다(하는 동작 · 볼 점은 그 영상 그대로)', () => {
  const c = items.find((x) => x.kind === 'drill' && x.purpose === '드리프트' && x.observation);
  assert.ok(c);
  const plan = buildGuidePlan(drillOf(c, ['브레이크']), null);
  assert.equal(itemCopyFor(drillOf(c, ['브레이크']))?.copy.what, c.what);
  assert.equal(whyOf(plan).text, drillPurposeCopy('브레이크')?.why);
  assert.equal(whyOf(plan).observation, c.observation, '볼 점은 그 영상의 동작이라 목적과 상관없이 그 항목의 것');
  assert.equal(itemCopyFor(drillOf(c, ['브레이크']))?.why, null);
  /* 이유를 비워 둔 줄(1순위 목적과 맞지 않음)은 목적 글 */
  const empty = items.find((x) => x.why === null);
  assert.ok(empty && empty.purpose);
  assert.equal(whyOf(buildGuidePlan(drillOf(empty, [empty.purpose!]), null)).text, drillPurposeCopy(empty.purpose!)?.why);
});

/* ------------------------- 저장소 기록과의 맞춤 — 검수 뒤 바뀐 설명 · 지금 분류(r2 검토) ------------------------- */

const VR = 'docs/reviews/handoff/mechanics/yunho/video-records.json';
const AC = 'docs/reviews/handoff/exercise/min/armcare-20261120.json';
const IG = 'docs/reviews/handoff/mechanics/yunho/instagram-title-review-20261121.json';
type Rec = { drill_id?: string; focusPoints?: string[] | null } & Record<string, unknown>;
const records = (JSON.parse(readFileSync(VR, 'utf8')) as { records: Rec[] }).records;
const REVISED = /^(latest_applied_revision|latest_user_revision|pre_review|user_revision|edit_|revision_|rulebook_review|user_correction|body_movement_instruction|drop_to_throw_explanation)/;

kase('검수 뒤 운영 설명이 바뀐 항목은 최종 글을 근거로 다시 썼거나 missing 이다(옛 글로 설명하지 않는다)', () => {
  const missingIds = new Set(missing.map((m) => m.id));
  let revised = 0;
  for (const r of records) {
    if (!r.drill_id || !Object.keys(r).some((k) => REVISED.test(k))) continue;
    const c = items.find((x) => x.id === r.drill_id);
    if (!c && !missingIds.has(r.drill_id)) continue; // 촬영 계획 밖
    revised++;
    assert.ok(missingIds.has(r.drill_id) || c?.evidence.file === VR, `${r.drill_id}: 바뀐 설명인데 ${c?.evidence.file} 로 썼다`);
  }
  assert.ok(revised >= 10, `검수 뒤 바뀐 촬영 계획 항목 ${revised}개`);
  /* 2026-11-21 인스타그램 연결 드릴 제목 · 설명 검수 — 그 뒤의 글(linked-drills.json)을 근거로 썼거나 missing */
  const ig = (JSON.parse(readFileSync(IG, 'utf8')) as { records: { drill_id: string }[] }).records;
  for (const r of ig) {
    const c = items.find((x) => x.id === r.drill_id);
    if (c) assert.equal(c.evidence.file, 'lib/shoot/linked-drills.json', `${c.title}: 11-21 검수 뒤 글이 아니다`);
  }
  const armcare = readFileSync(AC, 'utf8');
  for (const c of items) if (c.kind === 'exercise') assert.ok(!armcare.includes(c.id) || c.evidence.file === AC, `${c.title}: 2026-11-20 암케어 검수에서 바뀐 설명`);
});

kase('드릴의 목적은 저장소의 지금 분류(검수 기록 > 10-16 재분류 > 10-04 분류)의 1순위와 같거나, 이유를 비워 둔다', () => {
  const fp = new Map<string, string[]>();
  for (const r of JSON.parse(readFileSync('scripts/mechanics-classify-2026-10-04.json', 'utf8')) as { id: string; focusPoints: string[] }[]) fp.set(r.id, r.focusPoints);
  const byTitle = new Map<string, string[]>();
  for (const r of JSON.parse(readFileSync('scripts/mechanics-add-drills-2026-10-04.json', 'utf8')) as { title: string; focusPoints: string[] }[]) byTitle.set(r.title, r.focusPoints);
  const nd = readFileSync('scripts/mechanics-new-drills-2026-10-04.mts', 'utf8');
  for (const m of nd.matchAll(/title:\s*'([^']+)'[\s\S]{0,600}?focusPoints:\s*\[([^\]]*)\]/g))
    if (!byTitle.has(m[1])) byTitle.set(m[1], m[2].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean));
  const fam = new Map<string, string[]>();
  for (const r of (JSON.parse(readFileSync('scripts/mechanics-reclass-2026-10-16.json', 'utf8')) as { focus: { family: string; focusPoints: string[] }[] }).focus) fam.set(r.family, r.focusPoints);
  const vr = new Map<string, string[]>();
  for (const r of records) if (r.drill_id && Array.isArray(r.focusPoints) && r.focusPoints.length) vr.set(r.drill_id, r.focusPoints);
  for (const r of (JSON.parse(readFileSync(IG, 'utf8')) as { records: { drill_id: string; focus_points?: string[] }[] }).records)
    if (r.focus_points?.length && !vr.has(r.drill_id)) vr.set(r.drill_id, r.focus_points);
  const family = (t: string) => t.replace(/^P[1-5]\s+/, '').replace(/\s*\((작은|큰) 공\)$/, '');
  let compared = 0;
  for (const c of items) {
    if (c.kind !== 'drill') continue;
    const cur = vr.get(c.id) ?? fam.get(family(c.title)) ?? fp.get(c.id) ?? byTitle.get(c.title);
    if (!cur?.length) continue;
    compared++;
    assert.ok(c.purpose === cur[0] || c.why === null, `${c.title}: 목적 ${c.purpose} · 지금 분류 ${cur.join(',')}`);
  }
  assert.ok(compared >= 50, `분류와 견준 드릴 ${compared}개`);
});

kase('분류와 원문 이유가 맞지 않는 항목(labelFits false)은 그 영상의 이유를 쓰고 목적 이름표를 붙이지 않는다', () => {
  const flagged = items.filter((c) => c.labelFits === false);
  assert.deepEqual(flagged.map((c) => c.title).sort(), ['리버스 스로우', '스플릿 스탠스 피니시 스로우']);
  for (const c of flagged) {
    const plan = buildGuidePlan(drillOf(c, [c.purpose!, '브레이크']), null);
    assert.equal(plan.steps.length, 1, `${c.title}: 분류가 맞지 않으면 2순위도 붙이지 않는다`);
    const why = whyOf(plan);
    assert.equal(why.text, c.why, `${c.title}: 그 영상의 이유`);
    assert.equal(why.purposeLabel, null, `${c.title}: 맞지 않는 목적 이름표 없음`);
  }
  const normal = items.find((c) => c.kind === 'drill' && c.purpose && c.labelFits !== false)!;
  assert.ok(whyOf(buildGuidePlan(drillOf(normal), null)).purposeLabel, '다른 드릴은 이름표 그대로');
});

kase('없는 항목은 검증된 짧은 대체 글(목적 · 분류)', () => {
  const item: GuideItemInput = { key: { kind: 'drill', id: '00000000-0000-4000-8000-000000000000' }, title: '없는 드릴', category: '무브먼트', equipment: [], focusPoints: ['드롭'], media: null };
  const plan = buildGuidePlan(item, null);
  assert.equal(itemCopyFor(item), null);
  assert.equal(whyOf(plan).text, guidePurposeOf(item).copy.why);
});

/* ------------------------------------------ 시험용 픽스처 ------------------------------------------ */

const FIXTURE_LIFT: ItemCopy = {
  kind: 'drill',
  id: '99999999-0000-4000-8000-00000000000a',
  title: '픽스처 레그 리프트',
  what: '픽스처: 무릎을 들고 멈춘 뒤 내딛습니다.',
  why: '픽스처: 들어 올린 자세에서 균형을 익힙니다.',
  observation: '픽스처: 무릎을 든 채 몸이 기울지 않는지 확인합니다.',
  purpose: '드리프트',
  evidence: { file: 'fixture', anchor: 'fixture' },
};
const FIXTURE_STEP: ItemCopy = { ...FIXTURE_LIFT, id: '99999999-0000-4000-8000-00000000000b', title: '픽스처 스텝백', what: '픽스처: 한 발 물러섰다가 나갑니다.', why: '픽스처: 물러선 반동으로 앞으로 갑니다.', observation: null };
const FIXTURE_CLIP = (key: GuideItemInput['key']): ApprovedClip => ({
  mediaId: 'fixture-clip',
  key,
  purpose: '드리프트',
  phase: '다리 들기 → 앞발 닿음',
  start: 1,
  end: 2.5,
  observation: '픽스처 클립: 앞발이 닿기 전 골반이 홈 쪽으로 먼저 가는지 확인합니다.',
  rights: 'first-party',
  source: { kind: 'owned', path: 'fixture/clip.mp4' },
  reviewedOn: '2026-12-09',
  reviewer: 'fixture',
});

kase('픽스처 — 같은 목적의 두 드릴: 열쇠별 글이 각자 쓰인다 · 볼 점이 없는 줄은 목적의 볼 점', () => {
  const reg = [FIXTURE_LIFT, FIXTURE_STEP];
  const a = buildGuidePlan(drillOf(FIXTURE_LIFT), null, { itemCopy: reg });
  const b = buildGuidePlan(drillOf(FIXTURE_STEP), null, { itemCopy: reg });
  assert.equal(whyOf(a).text, FIXTURE_LIFT.why);
  assert.equal(whyOf(b).text, FIXTURE_STEP.why);
  assert.equal(whyOf(b).observation, drillPurposeCopy('드리프트')?.observation, '볼 점이 없으면 목적의 볼 점');
});

kase('픽스처 — 2순위는 첫 이유 · 볼 점 · 구간 영상을 가져오지 않는다', () => {
  const item = drillOf(FIXTURE_LIFT, ['드리프트', '브레이크']);
  const firstClip = FIXTURE_CLIP(item.key);
  const secondClip = { ...firstClip, purpose: '브레이크', mediaId: 'fixture-block', observation: '앞발을 디디는 장면을 확인합니다.' };
  const opts = { itemCopy: [FIXTURE_LIFT], clips: [firstClip] };
  const plan = buildGuidePlan(item, null, opts);
  assert.equal(plan.steps.length, 2);
  assert.equal(whyOf(plan).text, FIXTURE_LIFT.why);
  assert.equal(whyOf(plan).clip?.mediaId, firstClip.mediaId);
  const second = whyOf(plan, 1);
  assert.equal(second.purposeLabel, '블록');
  assert.equal(second.text, drillPurposeCopy('브레이크')?.why);
  assert.equal(second.observation, drillPurposeCopy('브레이크')?.observation);
  assert.equal(second.clip, null);
  const withClip = whyOf(buildGuidePlan(item, null, { ...opts, clips: [firstClip, secondClip] }), 1);
  assert.equal(withClip.clip?.mediaId, secondClip.mediaId);
  assert.equal(shownObservation(withClip, false), secondClip.observation);
  assert.equal(shownObservation(withClip, true), second.observation);
});

kase('픽스처 — 승인된 구간 클립이 재생되면 그 클립의 볼 점(일반 볼 점과 다르다), 못 틀면 항목 · 목적의 볼 점', () => {
  const item = drillOf(FIXTURE_LIFT);
  const clip = FIXTURE_CLIP(item.key);
  const generic = drillPurposeCopy('드리프트')?.observation;
  assert.notEqual(clip.observation, generic, '클립의 볼 점은 일반 볼 점과 다르다');
  const plan = buildGuidePlan(item, null, { itemCopy: [FIXTURE_LIFT], clips: [clip] });
  const why = whyOf(plan);
  assert.ok(why.clip, '그 항목 · 그 목적의 클립');
  assert.equal(shownObservation(why, false), clip.observation, '재생 중(불러오는 중 포함)');
  assert.equal(shownObservation(why, true), FIXTURE_LIFT.observation, '못 틀면 항목의 볼 점');
  const none = whyOf(buildGuidePlan(item, null, { itemCopy: [FIXTURE_LIFT], clips: [] }));
  assert.equal(shownObservation(none, false), FIXTURE_LIFT.observation, '클립이 없으면 항목의 볼 점');
  /* 다른 변형(다른 열쇠)의 클립은 쓰지 않는다 */
  const other = whyOf(buildGuidePlan(drillOf(FIXTURE_STEP), null, { itemCopy: [FIXTURE_STEP], clips: [clip] }));
  assert.equal(other.clip, null);
});

kase('운영 클립 목록은 비어 있다(승인된 클립 없음) — 운영 볼 점은 항목 · 목적의 한 줄', () => {
  const lift = byTitle('워터백 레그 리프트 플로우');
  const why = whyOf(buildGuidePlan(drillOf(lift), null));
  assert.equal(why.clip, null);
  assert.equal(shownObservation(why, false), lift.observation);
});

console.log(
  `guide-item-copy: ${passed}개 통과 — 항목별 글 ${items.length}개(빠진 촬영 계획 항목 ${missing.length}개, 촬영 계획 밖 항목은 대체 글 — 전체 목록 아님)`
);
