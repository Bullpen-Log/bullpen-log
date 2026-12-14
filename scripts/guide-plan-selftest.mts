/**
 * 첫 가이드의 훈련 목적(plan) · 승인 자료 목록(assets) · 별도 강도 정책(intensity) 시험. 순수 — DB · 네트워크 없음.
 *
 * 숫자 길은 이 파일 안의 '시험용 견본(FIXTURE)' 정책 · 클립으로만 확인한다. 견본은 검토한 정책이 아니다 — 운영 목록은 비어 있어야 한다.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/guide-plan-selftest.mts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as copy from '@/lib/workout/guide/copy';
import { drillPurposeCopy, exercisePurposeCopy, GUIDE_LABELS, GUIDE_MESSAGES, guideRegisterViolations, INTENSITY_COPY } from '@/lib/workout/guide/copy';
import { INTENSITY_FOOTNOTE, type GuideIntensityContext, type GuideItemInput, type GuideItemKey, type GuidePlan, type IntensityGuidance } from '@/lib/workout/guide/contract';
import { APPROVED_CLIPS, clipFor, EQUIPMENT_PHOTOS, photoFor, type ApprovedClip, type EquipmentPhoto } from '@/lib/workout/guide/assets';
import {
  availableValues,
  GUIDE_YOUTH_AGE,
  guidanceFor,
  INTENSITY_POLICIES,
  intervalFor,
  manualReferenceFrom,
  numericInputFor,
  REFERENCE_STALE_DAYS,
  type IntensityPolicy,
} from '@/lib/workout/guide/intensity';
import { buildGuidePlan, guidePurposeOf } from '@/lib/workout/guide/plan';
import { FOCUS_POINTS, focusPointLabel, MOVEMENT_PATTERNS } from '@/lib/exercise-meta';
import { MECHANICS_CATEGORY_NAMES, TRAINING_CATEGORY_NAMES } from '@/lib/categories';
import { fromWeight, toWeight } from '@/lib/units';
import { YOUTH_AGE_THRESHOLD } from '@/lib/report/plan';

let passed = 0;
const failures: string[] = [];
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push(`✗ ${name}\n    ${(e as Error).message.split('\n').join('\n    ')}`);
  }
}

/* --------------------------------- 공통 견본 --------------------------------- */

const ex = (id: string): GuideItemKey => ({ kind: 'exercise', id });
const dr = (id: string): GuideItemKey => ({ kind: 'drill', id });

function exercise(id: string, over: Partial<GuideItemInput> = {}): GuideItemInput {
  return { key: ex(id), title: `운동 ${id}`, category: '상체 스트렝스', equipment: ['맨몸'], movementPattern: null, intensity: '중간', media: null, ...over };
}
function drill(id: string, over: Partial<GuideItemInput> = {}): GuideItemInput {
  return { key: dr(id), title: `드릴 ${id}`, category: '스로잉 드릴', equipment: ['야구공'], focusPoints: [], stage: '기초', media: null, ...over };
}

const NOW = '2026-12-09';
const adult = (refs: GuideIntensityContext['references'] = []): GuideIntensityContext => ({ youth: false, painOrRehab: false, references: refs });
const daysBefore = (n: number) => {
  const d = new Date(`${NOW}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

const BENCH = ex('fixture-bench-barbell');
const BENCH_ITEM = exercise(BENCH.id, { title: '벤치 프레스(견본)', equipment: ['바벨', '벤치'], movementPattern: '밀기', intensity: '높음' });

/** 시험용 견본 — 검토한 정책이 아니다. 계산 길만 확인한다 */
const FIXTURE_POLICY_KG: IntensityPolicy = {
  id: 'FIXTURE-bench-kg',
  key: BENCH,
  apparatus: { equipment: '바벨', massBasis: 'barbellTotal' },
  intendedUse: 'TEST FIXTURE ONLY',
  boundaries: { minAgeYears: 16, painOrRehab: 'excluded' },
  unit: 'kg',
  input: 'history-e1rm',
  bounds: { lowRatio: 0.6, highRatio: 0.7 },
  clamp: { minKg: 20, maxKg: 130 },
  availableWeights: { kind: 'increment', step: 2.5, min: 20, max: 200 },
  source: 'TEST FIXTURE — not a reviewed policy',
  policyVersion: 1,
  approval: 'approved',
};
const FIXTURE_POLICY_LB: IntensityPolicy = {
  ...FIXTURE_POLICY_KG,
  id: 'FIXTURE-bench-lb',
  unit: 'lb',
  availableWeights: { kind: 'list', values: [45, 95, 135, 145, 155, 165, 185, 225] },
};
const withPolicy = (over: Partial<IntensityPolicy>): IntensityPolicy => ({ ...FIXTURE_POLICY_KG, ...over });

const numeric = (g: IntensityGuidance | null) => {
  assert.ok(g && g.kind === 'numeric', `숫자 안내가 아니다: ${JSON.stringify(g)}`);
  return g as Extract<IntensityGuidance, { kind: 'numeric' }>;
};
const notNumeric = (g: IntensityGuidance | null) => {
  assert.ok(g, '안내가 null 이다');
  assert.notEqual(g!.kind, 'numeric');
  const s = JSON.stringify(g);
  assert.ok(!('interval' in g!) && !('offered' in g!), `숫자 칸이 있다: ${s}`);
  assert.ok(!s.includes(INTENSITY_FOOTNOTE), '숫자가 아닌 안내에 각주가 붙었다');
  return g!;
};

/* --------------------------------- 1. 드릴 목적 --------------------------------- */

const EXPECTED_LABEL: Record<(typeof FOCUS_POINTS)[number], string> = {
  드리프트: '드리프트',
  드롭: '드롭',
  '상하체 분리': '세퍼레이션',
  브레이크: '블록',
  '몸통 회전': '로테이션',
  스로잉: '탑 포지션',
};

check('첫 가이드는 이 운동을 하는 이유만, 훈련 목적은 저장한 순서대로 두 개까지', () => {
  const item = drill('rank', { focusPoints: ['몸통 회전', '상하체 분리', '드리프트'], equipment: ['메디신볼'] });
  const { steps } = buildGuidePlan(item, adult());
  assert.deepEqual(steps.map((s) => s.id), ['why', 'why']);
  assert.deepEqual(steps.map((s) => s.title), ['이 운동을 하는 이유', '이 운동을 하는 이유']);
  assert.deepEqual(steps.map((s) => s.id === 'why' && s.purposeLabel), ['로테이션', '세퍼레이션']);
});

for (const fp of FOCUS_POINTS) {
  check(`드릴 1·2순위의 이름표와 글 확인 — ${fp} → ${EXPECTED_LABEL[fp]}`, () => {
    for (const other of FOCUS_POINTS) {
      if (other === fp) continue;
      const item = drill(`fp-${FOCUS_POINTS.indexOf(fp)}`, { focusPoints: [fp, other] });
      const { steps } = buildGuidePlan(item, null);
      assert.deepEqual(steps.map((s) => s.id), ['why', 'why']);
      for (const [i, purpose] of [fp, other].entries()) {
        const why = steps[i];
        assert.ok(why.id === 'why');
        const c = drillPurposeCopy(purpose)!;
        assert.equal(why.purposeLabel, EXPECTED_LABEL[purpose]);
        assert.equal(why.purposeLabel, focusPointLabel(purpose));
        assert.equal(why.text, c.why);
        assert.equal(why.observation, c.observation);
        assert.equal(why.title, GUIDE_LABELS.stepWhy);
        assert.equal(why.reference?.purpose, purpose);
        assert.ok(why.reference && why.reference.end > why.reference.start);
      }
      assert.equal(guidePurposeOf(item).purpose, fp);
    }
  });
}

check('드릴 — 맨 앞 목적을 모르면 다음 목적으로 건너뛰지 않고 운동처럼 말한다', () => {
  for (const fps of [['모르는 목적', '드롭'], [], ['constructor', '드롭'], ['__proto__'], ['', '브레이크', '드리프트'], [null as never, '드리프트', '드롭']]) {
    const { steps } = buildGuidePlan(drill('fp-unknown', { focusPoints: fps }), null);
    assert.equal(steps.length, 1);
    const [why] = steps;
    assert.ok(why.id === 'why' && why.purposeLabel === null, `focusPoints=${JSON.stringify(fps)}`);
    assert.equal(why.text, exercisePurposeCopy(null, '스로잉 드릴').why);
  }
});

check('2순위가 없거나 중복 · 미등록이면 3순위를 올리지 않는다', () => {
  for (const fps of [['드롭'], ['드롭', '드롭', '브레이크'], ['드롭', '모르는 목적', '드리프트'], ['드롭', '', '스로잉'], ['드롭', '__proto__', '스로잉'], ['드롭', 4 as never, '브레이크']]) {
    const { steps } = buildGuidePlan(drill('fp-invalid-second', { focusPoints: fps }), null);
    assert.equal(steps.length, 1, JSON.stringify(fps));
    assert.ok(steps[0].id === 'why' && steps[0].purposeLabel === '드롭');
  }
});

/* ------------------------------- 2. 영상 그대로 ------------------------------- */

const SMALL = drill('medball-small', {
  title: '메디신볼 회전 스로우',
  equipment: ['메디신볼'],
  focusPoints: ['스로잉', '몸통 회전'],
  media: { kind: 'owned', path: 'library/small-ball.mp4', aspectRatio: 0.5625 },
});
const LARGE = drill('medball-large', {
  title: '메디신볼 회전 스로우',
  equipment: ['메디신볼'],
  focusPoints: ['몸통 회전', '스로잉'],
  media: { kind: 'reference', referenceVideoId: 'ref-large', aspectRatio: 1.7778 },
});

check('작은 공 · 큰 공 — 제목이 같아도 해당 영상의 열쇠와 훈련 순위를 지킨다', () => {
  const s = buildGuidePlan(SMALL, null);
  const l = buildGuidePlan(LARGE, null);
  assert.deepEqual(s.steps.map((step) => step.id === 'why' && step.purposeLabel), ['탑 포지션', '로테이션']);
  assert.deepEqual(l.steps.map((step) => step.id === 'why' && step.purposeLabel), ['로테이션', '탑 포지션']);
  assert.deepEqual(s.key, SMALL.key);
  assert.deepEqual(l.key, LARGE.key);
  assert.equal(s.title, SMALL.title);
  assert.equal(l.title, LARGE.title);
});

check('시범 영상 · 장비 · 단계 유무에 따라 다른 안내를 추가하지 않는다', () => {
  const base = buildGuidePlan(SMALL, null);
  const without = buildGuidePlan({ ...SMALL, media: null, stage: null, equipment: [] }, null);
  assert.deepEqual(base, without);
  for (const step of base.steps) {
    assert.ok(step.id === 'why' && step.clip === null);
    assert.ok(!('facts' in step || 'media' in step || 'guidance' in step));
  }
});

check('운동 목적 — 동작 유형 → 분류 → 기본, 저장 목록 밖 이름은 쓰지 않는다', () => {
  const hinge = guidePurposeOf(exercise('p1', { movementPattern: '힌지', category: '하체 스트렝스' }));
  assert.equal(hinge.purpose, 'movement:힌지');
  assert.equal(hinge.copy, exercisePurposeCopy('힌지', null));
  assert.equal(hinge.label, null);
  const power = guidePurposeOf(exercise('p2', { movementPattern: null, category: '파워' }));
  assert.equal(power.purpose, 'category:파워');
  const none = guidePurposeOf(exercise('p3', { movementPattern: '모르는', category: '모르는' }));
  assert.equal(none.purpose, 'exercise');
  assert.equal(none.copy, exercisePurposeCopy(null, null));
  for (const bad of ['constructor', 'toString', '__proto__']) {
    const g = guidePurposeOf(exercise('p4', { movementPattern: bad, category: bad }));
    assert.equal(g.purpose, 'exercise', bad);
    assert.equal(typeof g.copy.why, 'string');
  }
  const { steps } = buildGuidePlan(exercise('p5', { movementPattern: '힌지', focusPoints: ['드롭', '드리프트'] }), null);
  assert.equal(steps.length, 1);
  const [why] = steps;
  assert.ok(why.id === 'why' && why.purposeLabel === null && why.clip === null);
});

/* --------------------------------- 3. 클립 · 사진 --------------------------------- */

check('자체 영상 목록에는 외부 참고 영상을 등록하지 않는다', () => {
  assert.equal(APPROVED_CLIPS.length, 0);
  assert.equal(Object.keys(EQUIPMENT_PHOTOS).length, 0);
  assert.equal(INTENSITY_POLICIES.length, 0);
  const all = JSON.stringify([APPROVED_CLIPS, EQUIPMENT_PHOTOS, INTENSITY_POLICIES]);
  assert.ok(!/07Zzfa5kZAA|yamamoto|야마모토/i.test(all));
  assert.equal(clipFor(SMALL.key, '스로잉'), null);
  assert.equal(photoFor('덤벨'), null);
});

/** 시험용 견본 — 검토한 영상이 아니다 */
const FIXTURE_CLIPS: ApprovedClip[] = [
  {
    mediaId: 'FIXTURE-clip-small-top',
    key: SMALL.key,
    purpose: '스로잉',
    phase: '다리 들기 → 앞발 닿음',
    start: 1.2,
    end: 2.4,
    observation: '앞발이 닿는 순간 공을 든 손이 머리 높이까지 올라와 있는지 확인합니다.',
    rights: 'first-party',
    source: { kind: 'owned', path: 'fixtures/clip-small.mp4' },
    reviewedOn: '2026-12-09',
    reviewer: 'TEST FIXTURE',
  },
  {
    mediaId: 'FIXTURE-clip-hinge',
    key: ex('fixture-rdl'),
    purpose: 'movement:힌지',
    phase: '내려가기',
    start: 0,
    end: 1.5,
    observation: '접을 때 허리가 둥글게 말리지 않는지 확인합니다.',
    rights: 'licensed',
    source: { kind: 'owned', path: 'fixtures/clip-rdl.mp4' },
    reviewedOn: '2026-12-09',
    reviewer: 'TEST FIXTURE',
  },
];
const BROKEN_CLIPS = [
  { ...FIXTURE_CLIPS[0], mediaId: 'bad-bounds', end: 1.2 },
  { ...FIXTURE_CLIPS[0], mediaId: 'bad-rights', rights: 'public' },
  { ...FIXTURE_CLIPS[0], mediaId: 'bad-source', source: { kind: 'youtube', path: 'x' } },
  { ...FIXTURE_CLIPS[0], mediaId: 'bad-reviewer', reviewer: '' },
  { ...FIXTURE_CLIPS[0], mediaId: 'bad-date', reviewedOn: '어제' },
  { ...FIXTURE_CLIPS[0], mediaId: 'bad-nan', start: Number.NaN },
] as unknown as ApprovedClip[];

check('클립 — 열쇠 그대로 · 목적 그대로만', () => {
  const c = clipFor(SMALL.key, '스로잉', FIXTURE_CLIPS);
  assert.deepEqual(c, {
    mediaId: 'FIXTURE-clip-small-top',
    source: { kind: 'owned', path: 'fixtures/clip-small.mp4' },
    start: 1.2,
    end: 2.4,
    observation: FIXTURE_CLIPS[0].observation,
  });
  assert.equal(clipFor(LARGE.key, '스로잉', FIXTURE_CLIPS), null, '다른 공 크기');
  assert.equal(clipFor(SMALL.key, '몸통 회전', FIXTURE_CLIPS), null, '다른 목적');
  assert.equal(clipFor(ex(SMALL.key.id), '스로잉', FIXTURE_CLIPS), null, '같은 id 다른 종류');
  assert.equal(clipFor(SMALL.key, null, FIXTURE_CLIPS), null);
  assert.equal(clipFor(SMALL.key, '', FIXTURE_CLIPS), null);
  assert.equal(clipFor(SMALL.key, '스로잉', BROKEN_CLIPS), null, '모양이 틀린 줄은 없는 것');
  assert.equal(clipFor(SMALL.key, '스로잉', [...BROKEN_CLIPS, FIXTURE_CLIPS[0]])?.mediaId, 'FIXTURE-clip-small-top');
});

check('계획 — 작은 공에만 클립, 큰 공 · 운영 목록은 없음, 운동은 목적 열쇠로', () => {
  const s = buildGuidePlan(SMALL, null, { clips: FIXTURE_CLIPS }).steps[0];
  const l = buildGuidePlan(LARGE, null, { clips: FIXTURE_CLIPS }).steps[0];
  const p = buildGuidePlan(SMALL, null).steps[0];
  assert.ok(s.id === 'why' && s.clip?.mediaId === 'FIXTURE-clip-small-top');
  assert.ok(l.id === 'why' && l.clip === null);
  assert.ok(p.id === 'why' && p.clip === null);
  const rdl = buildGuidePlan(exercise('fixture-rdl', { movementPattern: '힌지', equipment: ['바벨'] }), null, { clips: FIXTURE_CLIPS }).steps[0];
  assert.ok(rdl.id === 'why' && rdl.clip?.mediaId === 'FIXTURE-clip-hinge');
  const otherRdl = buildGuidePlan(exercise('fixture-rdl-2', { movementPattern: '힌지', equipment: ['바벨'] }), null, { clips: FIXTURE_CLIPS }).steps[0];
  assert.ok(otherRdl.id === 'why' && otherRdl.clip === null, '같은 목적이어도 다른 운동의 클립은 쓰지 않는다');
});

check('2순위 클립도 그 영상의 열쇠와 해당 순위의 목적이 모두 맞아야 한다', () => {
  const second = { ...FIXTURE_CLIPS[0], mediaId: 'FIXTURE-clip-small-rotation', purpose: '몸통 회전' };
  const clips = [second, ...FIXTURE_CLIPS];
  const ids = (item: GuideItemInput) => buildGuidePlan(item, null, { clips }).steps.map((s) => s.id === 'why' && s.clip?.mediaId);
  assert.deepEqual(ids(SMALL), [FIXTURE_CLIPS[0].mediaId, second.mediaId]);
  assert.deepEqual(ids(LARGE), [undefined, undefined]);
  assert.deepEqual(ids({ ...SMALL, focusPoints: ['브레이크', '몸통 회전'] }), [undefined, second.mediaId]);
});

check('장비 사진 — 그 이름 그대로만', () => {
  const photo = (asset: number, over: Partial<EquipmentPhoto> = {}): EquipmentPhoto => ({ asset, rights: 'first-party', reviewedOn: '2026-12-09', reviewer: 'TEST FIXTURE', ...over });
  const reg: Record<string, EquipmentPhoto> = { 덤벨: photo(7), 밴드: photo(8, { rights: 'stock' as never }), 케틀벨: photo(9, { reviewer: '' }) };
  assert.equal(photoFor('덤벨', reg), 7);
  assert.equal(photoFor('바벨', reg), null);
  assert.equal(photoFor('밴드', reg), null, '권리 모름');
  assert.equal(photoFor('케틀벨', reg), null, '검토자 없음');
  assert.equal(photoFor('constructor', reg), null);
  assert.equal(photoFor(null, reg), null);
});

/* ------------------------------- 4. 숫자 길(견본 정책) ------------------------------- */

const P = [FIXTURE_POLICY_KG];

check('기록 기준값 → 구간 · 실제 무게(내림)', () => {
  const ctx = adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }]);
  const g = numeric(guidanceFor(BENCH_ITEM, ctx, { policies: P, now: NOW }));
  assert.equal(g.policyId, 'FIXTURE-bench-kg');
  assert.equal(g.policyVersion, 1);
  assert.equal(g.equipment, '바벨');
  assert.deepEqual(g.reference, { valueKg: 93.3, source: 'history', on: '2026-12-01' });
  assert.deepEqual(g.interval, { lowKg: 55.98, highKg: 65.31 });
  assert.deepEqual(g.offered, [57.5, 60, 62.5, 65]);
  assert.equal(g.unit, 'kg');
  assert.equal(g.footnote, '운동을 시작할 때 참고하는 강도입니다. 실제 강도는 코치 또는 운동 전문가와 함께 정합니다.');
  assert.equal(g.text, INTENSITY_COPY.numeric);
});

check('기록이나 입력값으로 강도를 계산할 수 있어도 첫 가이드는 달라지지 않는다', () => {
  const base = buildGuidePlan(BENCH_ITEM, null);
  const ctx = adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }]);
  assert.deepEqual(base.steps.map((s) => s.id), ['why']);
  assert.deepEqual(buildGuidePlan(BENCH_ITEM, ctx, { policies: P, now: NOW }), base);
  assert.deepEqual(buildGuidePlan(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: 100 }), base);
});

check('가장 최근 기록 · 같은 날이면 큰 값 · 다른 열쇠 기록은 안 씀', () => {
  const ctx = adult([
    { key: BENCH, valueKg: 100, reps: 1, on: '2026-11-01' },
    { key: BENCH, valueKg: 70, reps: 3, on: '2026-12-05' },
    { key: BENCH, valueKg: 75, reps: 3, on: '2026-12-05' },
    { key: ex('other-bench'), valueKg: 140, reps: 1, on: '2026-12-08' },
  ]);
  const g = numeric(guidanceFor(BENCH_ITEM, ctx, { policies: P, now: NOW }));
  assert.equal(g.reference.valueKg, 82.5);
  assert.equal(g.reference.on, '2026-12-05');
});

check('직접 넣은 기준값(기록을 고침)이 이긴다', () => {
  const ctx = adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }]);
  const g = numeric(guidanceFor(BENCH_ITEM, ctx, { policies: P, now: NOW, manualReferenceKg: 100 }));
  assert.deepEqual(g.reference, { valueKg: 100, source: 'manual', on: null });
  assert.deepEqual(g.interval, { lowKg: 60, highKg: 70 });
  assert.deepEqual(g.offered, [60, 62.5, 65, 67.5, 70]);
});

check('구간 끝 — 위 끝을 넘는 무게는 내지 않는다(내림)', () => {
  const g = numeric(guidanceFor(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: 101 }));
  assert.deepEqual(g.interval, { lowKg: 60.6, highKg: 70.7 });
  assert.deepEqual(g.offered, [62.5, 65, 67.5, 70]);
  assert.ok(g.offered.every((w) => w >= g.interval.lowKg && w <= g.interval.highKg));
  const r = intervalFor(FIXTURE_POLICY_KG, 93.333333)!;
  assert.ok(r.lowKg >= 93.333333 * 0.6 && r.highKg <= 93.333333 * 0.7, '아래는 올림 · 위는 내림');
  for (let ref = 30; ref <= 210; ref += 0.37) {
    const x = intervalFor(FIXTURE_POLICY_KG, ref);
    if (!x) continue;
    assert.ok(x.highKg <= Math.min(ref * 0.7, 130) + 1e-9 && x.lowKg >= Math.max(ref * 0.6, 20) - 1e-9, `ref=${ref}`);
    assert.ok(x.offered.every((w) => w <= x.highKg + 1e-9 && w >= x.lowKg - 1e-9), `ref=${ref}`);
    for (const v of [x.lowKg, x.highKg]) assert.ok(Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, `소수 둘째 자리까지: ${v}`);
  }
});

check('한계(clamp) — 위로 자르고 · 아래로 자르고 · 겹치지 않으면 숫자 없음', () => {
  const hi = numeric(guidanceFor(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: 200 }));
  assert.deepEqual(hi.interval, { lowKg: 120, highKg: 130 });
  assert.deepEqual(hi.offered, [120, 122.5, 125, 127.5, 130]);
  const lo = numeric(guidanceFor(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: 30 }));
  assert.deepEqual(lo.interval, { lowKg: 20, highKg: 21 });
  assert.deepEqual(lo.offered, [20]);
  const none = notNumeric(guidanceFor(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: 400 }));
  assert.equal(none.kind, 'qualitative');
  if (none.kind === 'qualitative') {
    assert.equal(none.points[0], GUIDE_LABELS.noOfferedWeight);
    assert.equal(none.text, INTENSITY_COPY.freeWeight.text);
    assert.equal(none.equipment, '바벨');
  }
  const tiny = notNumeric(guidanceFor(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: 25 }));
  if (tiny.kind === 'qualitative') assert.equal(tiny.points[0], GUIDE_LABELS.noOfferedWeight, '구간 위 끝이 장비 최소보다 아래 — 올리지 않는다');
});

check('오래된 기록(180일 넘음)은 직접 확인 · 180일은 그대로', () => {
  const at = (n: number) => adult([{ key: BENCH, valueKg: 80, reps: 5, on: daysBefore(n) }]);
  assert.equal(REFERENCE_STALE_DAYS, 180);
  numeric(guidanceFor(BENCH_ITEM, at(180), { policies: P, now: NOW }));
  const stale = notNumeric(guidanceFor(BENCH_ITEM, at(181), { policies: P, now: NOW }));
  assert.ok(stale.kind === 'qualitative' && stale.points[0] === GUIDE_MESSAGES.staleReference);
  assert.deepEqual(numericInputFor(BENCH_ITEM, at(181), { policies: P, now: NOW }), { state: 'needs-input', policy: FIXTURE_POLICY_KG, reason: 'stale' });
  const fixed = numeric(guidanceFor(BENCH_ITEM, at(400), { policies: P, now: NOW, manualReferenceKg: 90 }));
  assert.equal(fixed.reference.source, 'manual');
  const badNow = notNumeric(guidanceFor(BENCH_ITEM, at(3), { policies: P, now: '언젠가' }));
  assert.ok(badNow.kind === 'qualitative' && badNow.points[0] === GUIDE_MESSAGES.staleReference, '오늘을 모르면 새 기록인지 모른다');
});

check('잘못 넣은 값 · 없는 값 — 숫자 없음', () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -5, 0, 0.001, 600, '80' as unknown as number]) {
    const g = notNumeric(guidanceFor(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: bad }));
    assert.ok(g.kind === 'qualitative' && g.points[0] === GUIDE_MESSAGES.invalidInput, `값 ${String(bad)}`);
    assert.equal(numericInputFor(BENCH_ITEM, adult(), { policies: P, manualReferenceKg: bad }).state, 'needs-input');
  }
  const missing = notNumeric(guidanceFor(BENCH_ITEM, adult(), { policies: P, now: NOW }));
  assert.deepEqual(missing, { kind: 'qualitative', equipment: '바벨', text: INTENSITY_COPY.freeWeight.text, points: [...INTENSITY_COPY.freeWeight.points] });
  assert.deepEqual(numericInputFor(BENCH_ITEM, adult(), { policies: P }), { state: 'needs-input', policy: FIXTURE_POLICY_KG, reason: 'missing' });
  const junk = adult([
    { key: BENCH, valueKg: 80, reps: 0, on: '2026-12-01' },
    { key: BENCH, valueKg: 80, reps: 13, on: '2026-12-01' },
    { key: BENCH, valueKg: 80, reps: 2.5, on: '2026-12-01' },
    { key: BENCH, valueKg: -80, reps: 5, on: '2026-12-01' },
    { key: BENCH, valueKg: 80, reps: 5, on: '어제' },
    { key: BENCH, valueKg: 80, reps: 5, on: '2026-02-30' },
    { key: BENCH, valueKg: 80, reps: 5, on: '2026-12-20' },
  ]);
  assert.equal(numericInputFor(BENCH_ITEM, junk, { policies: P, now: NOW }).state, 'needs-input');
  notNumeric(guidanceFor(BENCH_ITEM, junk, { policies: P, now: NOW }));
});

check('직접 입력만 받는 정책 — 기록이 있어도 입력을 받는다', () => {
  const pol = withPolicy({ id: 'FIXTURE-manual-only', input: 'manual-reference' });
  const ctx = adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }]);
  assert.equal(numericInputFor(BENCH_ITEM, ctx, { policies: [pol], now: NOW }).state, 'needs-input');
  const g = numeric(guidanceFor(BENCH_ITEM, ctx, { policies: [pol], now: NOW, manualReferenceKg: 100 }));
  assert.equal(g.reference.source, 'manual');
});

check('단위 — lb 정책은 lb 화면에서만, 비교는 한 단위로', () => {
  const refKg = manualReferenceFrom(225, 'lb')!;
  assert.ok(Math.abs(refKg - fromWeight(225, 'lb')) < 1e-9);
  const g = numeric(guidanceFor(BENCH_ITEM, adult(), { policies: [FIXTURE_POLICY_LB], unit: 'lb', manualReferenceKg: refKg }));
  assert.equal(g.unit, 'lb');
  const lowLb = toWeight(g.interval.lowKg, 'lb');
  const highLb = toWeight(g.interval.highKg, 'lb');
  assert.deepEqual(g.offered, [45, 95, 135, 145, 155, 165, 185, 225].filter((w) => w >= lowLb && w <= highLb));
  assert.deepEqual(g.offered, [145, 155]);
  const mismatch = notNumeric(guidanceFor(BENCH_ITEM, adult(), { policies: [FIXTURE_POLICY_LB], unit: 'kg', manualReferenceKg: refKg }));
  assert.ok(mismatch.kind === 'qualitative' && mismatch.points[0] === GUIDE_MESSAGES.unitMismatch);
  assert.equal(numericInputFor(BENCH_ITEM, adult(), { policies: [FIXTURE_POLICY_LB] }).state, 'unit-mismatch');
  const both = [FIXTURE_POLICY_LB, FIXTURE_POLICY_KG];
  assert.equal(numeric(guidanceFor(BENCH_ITEM, adult(), { policies: both, unit: 'kg', manualReferenceKg: 100 })).policyId, 'FIXTURE-bench-kg');
  assert.equal(numeric(guidanceFor(BENCH_ITEM, adult(), { policies: both, unit: 'lb', manualReferenceKg: 100 })).policyId, 'FIXTURE-bench-lb');
  assert.equal(manualReferenceFrom(-1, 'kg'), null);
  assert.equal(manualReferenceFrom(2000, 'lb'), null, '500kg 넘음');
});

check('간격이 맞지 않거나 쓸 수 있는 무게가 없으면 숫자 없음', () => {
  for (const aw of [
    { kind: 'increment', step: 0, min: 20, max: 100 },
    { kind: 'increment', step: -2.5, min: 20, max: 100 },
    { kind: 'increment', step: 2.5, min: 0, max: 100 },
    { kind: 'increment', step: 2.5, min: 100, max: 20 },
    { kind: 'increment', step: 0.001, min: 1, max: 100 },
    { kind: 'list', values: [] },
    { kind: 'list', values: [5, 10, 200] },
    { kind: 'list', values: [Number.NaN, -60, 0] },
    { kind: 'plates' },
  ] as const) {
    const pol = withPolicy({ id: 'FIXTURE-aw', availableWeights: aw as never });
    const g = notNumeric(guidanceFor(BENCH_ITEM, adult(), { policies: [pol], manualReferenceKg: 100 }));
    assert.ok(g.kind === 'qualitative' && g.points[0] === GUIDE_LABELS.noOfferedWeight, JSON.stringify(aw));
  }
  assert.deepEqual(availableValues({ kind: 'increment', step: 2.5, min: 20, max: 30 }), [20, 22.5, 25, 27.5, 30]);
  assert.deepEqual(availableValues({ kind: 'increment', step: 0.1, min: 1, max: 1.5 }), [1, 1.1, 1.2, 1.3, 1.4, 1.5]);
  assert.deepEqual(availableValues({ kind: 'list', values: [12.5, 10, 12.5, 7.25] }), [7.25, 10, 12.5]);
  const dec = numeric(
    guidanceFor(BENCH_ITEM, adult(), {
      policies: [withPolicy({ id: 'FIXTURE-dec', bounds: { lowRatio: 0.55, highRatio: 0.675 }, availableWeights: { kind: 'list', values: [55.25, 57.75, 62.5, 67.5, 67.6] } })],
      manualReferenceKg: 100.1,
    })
  );
  assert.deepEqual(dec.interval, { lowKg: 55.06, highKg: 67.56 });
  assert.deepEqual(dec.offered, [55.25, 57.75, 62.5, 67.5]);
});

check('변형 · 장비가 다르면 숫자 없음', () => {
  const variantB = { ...BENCH_ITEM, key: ex('fixture-bench-barbell-b') };
  assert.equal(numericInputFor(variantB, adult(), { policies: P, manualReferenceKg: 100 }).state, 'none', '같은 제목 다른 변형');
  const asDrill = { ...BENCH_ITEM, key: dr(BENCH.id) };
  assert.equal(numericInputFor(asDrill, adult(), { policies: P, manualReferenceKg: 100 }).state, 'none');
  const dumbbell = { ...BENCH_ITEM, equipment: ['덤벨', '벤치'] };
  assert.equal(numericInputFor(dumbbell, adult(), { policies: P, manualReferenceKg: 100 }).state, 'none', '장비 다름');
  const mixed = { ...BENCH_ITEM, equipment: ['바벨', '덤벨'] };
  assert.equal(numericInputFor(mixed, adult(), { policies: P, manualReferenceKg: 100 }).state, 'none', '계약이 정해지지 않음');
  const banded = { ...BENCH_ITEM, equipment: ['바벨', '밴드'] };
  assert.equal(numericInputFor(banded, adult(), { policies: P, manualReferenceKg: 100 }).state, 'none', '밴드 섞임');
  const basis = withPolicy({ id: 'FIXTURE-basis', apparatus: { equipment: '바벨', massBasis: 'platesHeld' } });
  assert.equal(numericInputFor(BENCH_ITEM, adult(), { policies: [basis], manualReferenceKg: 100 }).state, 'none', '무게 뜻 다름');
  const g = notNumeric(guidanceFor(dumbbell, adult(), { policies: P, manualReferenceKg: 100 }));
  assert.ok(g.kind === 'qualitative' && g.equipment === '덤벨' && g.text === INTENSITY_COPY.freeWeight.text);
});

check('승인 전(pending) · 모양이 틀린 정책은 숫자를 내지 않고 입력도 받지 않는다', () => {
  const bad: IntensityPolicy[] = [
    withPolicy({ id: 'FIXTURE-pending', approval: 'pending' }),
    withPolicy({ id: 'FIXTURE-ratio', bounds: { lowRatio: 0.8, highRatio: 1.1 } }),
    withPolicy({ id: 'FIXTURE-ratio2', bounds: { lowRatio: 0.7, highRatio: 0.6 } }),
    withPolicy({ id: 'FIXTURE-youth', boundaries: { minAgeYears: 12, painOrRehab: 'excluded' } }),
    withPolicy({ id: 'FIXTURE-pain', boundaries: { minAgeYears: 16, painOrRehab: 'allowed' as never } }),
    withPolicy({ id: 'FIXTURE-clamp', clamp: { minKg: 50, maxKg: 20 } }),
    withPolicy({ id: 'FIXTURE-clamp2', clamp: { minKg: 0, maxKg: 900 } }),
    withPolicy({ id: 'FIXTURE-cable', apparatus: { equipment: '케이블', massBasis: 'stackSetting' } }),
    withPolicy({ id: 'FIXTURE-added', apparatus: { equipment: '바벨', massBasis: 'added' } }),
    withPolicy({ id: 'FIXTURE-version', policyVersion: 0 }),
    withPolicy({ id: '', source: 'x' }),
    withPolicy({ id: 'FIXTURE-source', source: '' }),
    withPolicy({ id: 'FIXTURE-unit', unit: 'g' as never }),
    withPolicy({ id: 'FIXTURE-input', input: 'height' as never }),
  ];
  for (const p of bad) {
    assert.deepEqual(numericInputFor(BENCH_ITEM, adult(), { policies: [p], manualReferenceKg: 100 }), { state: 'none' }, p.id);
    const g = notNumeric(guidanceFor(BENCH_ITEM, adult(), { policies: [p], manualReferenceKg: 100 }));
    assert.deepEqual(g, { kind: 'qualitative', equipment: '바벨', text: INTENSITY_COPY.freeWeight.text, points: [...INTENSITY_COPY.freeWeight.points] }, p.id);
  }
  assert.equal(numeric(guidanceFor(BENCH_ITEM, adult(), { policies: [...bad, FIXTURE_POLICY_KG], manualReferenceKg: 100 })).policyId, 'FIXTURE-bench-kg');
  const v2 = withPolicy({ id: 'FIXTURE-v2', policyVersion: 2 });
  assert.equal(numeric(guidanceFor(BENCH_ITEM, adult(), { policies: [FIXTURE_POLICY_KG, v2], manualReferenceKg: 100 })).policyId, 'FIXTURE-v2');
});

check('운영 목록(비어 있음)으로는 숫자가 나오지 않는다', () => {
  const ctx = adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }]);
  notNumeric(guidanceFor(BENCH_ITEM, ctx, { now: NOW, manualReferenceKg: 100 }));
  assert.equal(numericInputFor(BENCH_ITEM, ctx, { manualReferenceKg: 100 }).state, 'none');
});

/* ------------------------------- 5. 안전 조건 ------------------------------- */

check('성장기 · 통증/재활 — 숫자 없이 코치와 정한 강도', () => {
  assert.equal(GUIDE_YOUTH_AGE, YOUTH_AGE_THRESHOLD);
  const refs = [{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }];
  for (const ctx of [
    { youth: true, painOrRehab: false, references: refs },
    { youth: false, painOrRehab: true, references: refs },
    { youth: true, painOrRehab: true, references: refs },
  ]) {
    const g = notNumeric(guidanceFor(BENCH_ITEM, ctx, { policies: P, now: NOW, manualReferenceKg: 100 }));
    assert.deepEqual(g, { kind: 'qualitative', equipment: '바벨', text: INTENSITY_COPY.youthOrPain, points: [...INTENSITY_COPY.freeWeight.points] });
    assert.equal(numericInputFor(BENCH_ITEM, ctx, { policies: P, manualReferenceKg: 100 }).state, 'none');
  }
  const body = notNumeric(guidanceFor(exercise('pushup'), { youth: true, painOrRehab: null, references: [] }));
  assert.deepEqual(body, { kind: 'qualitative', equipment: null, text: INTENSITY_COPY.youthOrPain, points: [...INTENSITY_COPY.effort.points] });
  const ball = notNumeric(guidanceFor(SMALL, { youth: false, painOrRehab: true, references: [] }));
  assert.ok(ball.kind === 'qualitative' && ball.equipment === '메디신볼' && ball.text === INTENSITY_COPY.youthOrPain);
});

check('모르는 계정(null) · 모르는 나이/통증 — 숫자 없음, 보통 안내', () => {
  for (const ctx of [null, { youth: null, painOrRehab: false, references: [] }, { youth: false, painOrRehab: null, references: [] }]) {
    const g = notNumeric(guidanceFor(BENCH_ITEM, ctx, { policies: P, manualReferenceKg: 100 }));
    assert.deepEqual(g, { kind: 'qualitative', equipment: '바벨', text: INTENSITY_COPY.freeWeight.text, points: [...INTENSITY_COPY.freeWeight.points] });
  }
});

check('던지는 공 · 물 도구 · 야구공이 든 항목은 승인 정책이 있어도 숫자 없음', () => {
  for (const extra of ['메디신볼', '플라이오볼', '워터볼', '워터백', '야구공']) {
    const item = { ...BENCH_ITEM, equipment: ['바벨', extra] };
    assert.equal(numericInputFor(item, adult(), { policies: P, manualReferenceKg: 100 }).state, 'none', extra);
    notNumeric(guidanceFor(item, adult(), { policies: P, manualReferenceKg: 100 }));
  }
  const plyo = notNumeric(guidanceFor(drill('plyo', { equipment: ['플라이오볼'] }), adult()));
  assert.deepEqual(plyo, { kind: 'qualitative', equipment: '플라이오볼', text: INTENSITY_COPY.medicineBall.text, points: [...INTENSITY_COPY.medicineBall.points] });
  const mb = notNumeric(guidanceFor({ ...SMALL, equipment: ['메디신볼', '덤벨'] }, adult()));
  assert.ok(mb.kind === 'qualitative' && mb.equipment === '메디신볼' && mb.text === INTENSITY_COPY.medicineBall.text);
});

/* ------------------------------- 6. 글 안내 · 빠지는 단계 ------------------------------- */

check('장비별 글 안내', () => {
  const q = (equipment: string[], category = '상체 스트렝스') => guidanceFor(exercise(`q-${equipment.join('-')}`, { equipment, category }), adult());
  const expect = (g: IntensityGuidance | null, equipment: string, c: { text: string; points: readonly string[] }) =>
    assert.deepEqual(g, { kind: 'qualitative', equipment, text: c.text, points: [...c.points] });
  expect(q(['덤벨', '벤치']), '덤벨', INTENSITY_COPY.freeWeight);
  expect(q(['케틀벨']), '케틀벨', INTENSITY_COPY.freeWeight);
  expect(q(['원판']), '원판', INTENSITY_COPY.freeWeight);
  expect(q(['바벨']), '바벨', INTENSITY_COPY.freeWeight);
  expect(q(['케이블']), '케이블', INTENSITY_COPY.machine);
  expect(q(['머신']), '머신', INTENSITY_COPY.machine);
  expect(q(['밴드']), '밴드', INTENSITY_COPY.band);
  expect(q(['밴드'], '모빌리티'), '밴드', INTENSITY_COPY.band);
  expect(q(['메디신볼', '박스'], '파워'), '메디신볼', INTENSITY_COPY.medicineBall);
  expect(q(['워터백'], '코어'), '워터백', INTENSITY_COPY.freeWeight);
  expect(guidanceFor(drill('band-drill', { equipment: ['밴드', '야구공'] }), adult()), '밴드', INTENSITY_COPY.band);
  const band = q(['밴드']);
  assert.ok(band && !JSON.stringify(band).includes('kg'), '밴드에 kg 없음');
});

check('맨몸 근력 · 파워 · 코어 — 힘든 정도 안내', () => {
  const effort = { kind: 'effort', text: INTENSITY_COPY.effort.text, points: [...INTENSITY_COPY.effort.points] };
  assert.deepEqual(guidanceFor(exercise('pushup', { equipment: ['맨몸'], category: '상체 스트렝스' }), adult()), effort);
  assert.deepEqual(guidanceFor(exercise('jump', { equipment: ['맨몸', '박스'], category: '파워', intensity: '매우 높음' }), adult()), effort);
  assert.deepEqual(guidanceFor(exercise('plank', { equipment: [], category: '코어', intensity: '낮음' }), adult()), effort);
  assert.deepEqual(guidanceFor(exercise('pullup', { equipment: ['철봉'], category: '상체 스트렝스' }), null), effort);
  assert.deepEqual(guidanceFor(exercise('arm-mid', { equipment: ['맨몸'], category: '암케어', intensity: '중간' }), adult()), effort);
  assert.equal(guidanceFor(exercise('arm-low', { equipment: ['맨몸'], category: '암케어', intensity: '낮음' }), adult()), null);
  assert.equal(guidanceFor(exercise('arm-none', { equipment: ['맨몸'], category: '암케어', intensity: null }), adult()), null);
  const squat = exercise('squat', { equipment: ['맨몸'], category: '하체 스트렝스', movementPattern: '스쿼트' });
  assert.deepEqual(guidanceFor(squat, adult()), effort);
  assert.deepEqual(buildGuidePlan(squat, adult()).steps.map((s) => s.id), ['why']);
});

check('강도 판단을 하지 않는 항목도 이유만 표시한다', () => {
  const omitted: GuideItemInput[] = [
    exercise('mob', { equipment: ['맨몸'], category: '모빌리티', intensity: '매우 낮음' }),
    exercise('warm', { equipment: ['맨몸', '박스'], category: '워밍업', intensity: '중간' }),
    exercise('rec', { equipment: [], category: '회복 및 보강' }),
    exercise('cardio', { equipment: ['맨몸'], category: '유산소', intensity: '중간' }),
    exercise('unknown-eq', { equipment: ['로잉머신'], category: '상체 스트렝스' }),
    drill('body', { equipment: ['맨몸'] }),
    drill('ball', { equipment: ['야구공'] }),
    drill('ball-body', { equipment: ['맨몸', '야구공'], focusPoints: ['드롭'] }),
    drill('stick', { equipment: ['막대'] }),
    drill('viper', { equipment: ['바이퍼'] }),
    drill('none', { equipment: [] }),
  ];
  for (const item of omitted) {
    assert.equal(guidanceFor(item, adult(), { policies: P, manualReferenceKg: 100 }), null, item.key.id);
    const plan = buildGuidePlan(item, adult(), { policies: P, manualReferenceKg: 100 });
    assert.deepEqual(plan.steps.map((s) => s.id), ['why'], item.key.id);
  }
});

/* ------------------------------- 7. 쓰지 않는다 ------------------------------- */

function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
  }
  return v;
}

check('계산은 입력을 바꾸지 않는다(얼린 입력으로도 돈다)', () => {
  const item = deepFreeze(structuredClone(BENCH_ITEM));
  const ctx = deepFreeze(adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }]));
  const policies = deepFreeze(structuredClone([FIXTURE_POLICY_KG, FIXTURE_POLICY_LB]));
  const clips = deepFreeze(structuredClone(FIXTURE_CLIPS));
  const before = JSON.stringify([item, ctx, policies, clips]);
  const a = buildGuidePlan(item, ctx, { policies, clips, now: NOW });
  const b = buildGuidePlan(item, ctx, { policies, clips, now: NOW });
  assert.deepEqual(a, b, '같은 입력 → 같은 결과');
  assert.equal(JSON.stringify([item, ctx, policies, clips]), before);
});

/* ------------------------------- 8. 말투 ------------------------------- */

check('해요체 안내와 합니다체 설명을 구분하고, 이름표와 소수점은 보존한다', () => {
  for (const bad of ['적용한다.', '설정이 없다', '가이드가 켜집니다.', '설정했어요. 숨겼다.', '설정한다.다시 봐요.', '기록이 남는다?']) {
    assert.ok(guideRegisterViolations(bad, 'ui').length, bad);
  }
  for (const good of ['저장했어요.', '어떤 운동인가요?', '다시 시도해 주세요.', '운동은 바로 시작해요. 가이드는 상세 화면에서 볼 수 있어요.']) {
    assert.deepEqual(guideRegisterViolations(good, 'ui'), [], good);
  }
  for (const bad of ['본다.', '아니다.', '앞을 봐요.', '시작합니다. 고른다.', '끝까지 합니다?', '운동 시작']) {
    assert.ok(guideRegisterViolations(bad, 'exercise').length, bad);
  }
  assert.deepEqual(guideRegisterViolations('0.5초 동안 멈춥니다. 시선은 앞을 향합니다.', 'exercise'), []);
  for (const label of ['필요', '확인할 장면', '운동 시작', '불러오는 중']) {
    assert.deepEqual(guideRegisterViolations(label, 'label'), []);
  }
  assert.ok(guideRegisterViolations('이 장면을 본다', 'label').length);
  assert.ok(guideRegisterViolations('가이드 설정을 저장할 수 없다.').length);
});

check('설정 변경의 범위와 한 번만 다시 보기, 안내 문구의 조건을 유지한다', () => {
  assert.match(GUIDE_LABELS.autoHint, /이 기기.*처음.*운동.*드릴.*목적/);
  assert.match(GUIDE_LABELS.autoOffHint, /바로 시작.*상세 화면/);
  for (const message of [GUIDE_MESSAGES.rearmSaved, copy.GUIDE_A11Y.rearmHint]) {
    assert.match(message, /자동 표시가 켜져 있으면.*한 번 더/);
  }
  assert.match(copy.GUIDE_A11Y.previewHint, /운동은 시작하지 않아요/);
  assert.match(INTENSITY_COPY.youthOrPain, /성장기.*통증.*재활.*무게를 숫자로 안내하지 않습니다.*코치와 정한 강도/);
  assert.ok(INTENSITY_COPY.effort.points.includes('통증이 생기면 멈춥니다.'));
  for (const kind of ['machine', 'freeWeight'] as const) {
    assert.ok(INTENSITY_COPY[kind].points.includes('통증이 생기면 무게를 내리거나 멈춥니다.'));
  }
});

check('트레이닝 설정과 첫 설정 화면의 안내는 해요체를 쓴다', () => {
  // 주석과 코드 내부의 설명을 화면 문구로 세지 않는다.
  for (const path of ['native/src/app/training/settings.tsx', 'native/src/app/setup/training.tsx']) {
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    const lines: string[] = [];
    function visit(node: ts.Node) {
      if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) {
        const text = node.text.trim();
        if (/[가-힣]/u.test(text) && /[.!?다요]$/u.test(text)) lines.push(text);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    assert.ok(lines.length >= 2, path);
    if (path.endsWith('/settings.tsx')) {
      assert.ok(lines.some((line) => /새 운동 일정.*설정.*반영/.test(line)));
      assert.ok(lines.some((line) => /오늘 일정은 그대로.*장비는 일정을 만들 때/.test(line)));
    }
    for (const line of lines) assert.deepEqual(guideRegisterViolations(line, 'ui'), [], path + ' ' + line);
  }
});

/** copy.ts 가 내보내는 모든 글 — 객체 · 배열은 안으로, 함수는 견본 인자로 불러 본다 */
function copyStrings(): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  const categories = [...TRAINING_CATEGORY_NAMES, ...MECHANICS_CATEGORY_NAMES, '모르는 분류', null];
  const movements = [...MOVEMENT_PATTERNS.map((m) => m.name), '모르는 동작', null];
  const samples: Record<string, unknown[][]> = {
    drillPurposeCopy: [...FOCUS_POINTS.map((p) => [p]), [null], ['모르는 목적']],
    exercisePurposeCopy: [...movements.flatMap((m) => categories.map((c) => [m, c]))],
    'GUIDE_A11Y.card': [['메디신볼 회전 스로우']],
    'GUIDE_A11Y.step': [[1, 1, GUIDE_LABELS.stepWhy], [2, 2, GUIDE_LABELS.stepWhy]],
    'GUIDE_A11Y.media': [['메디신볼 회전 스로우']],
    'GUIDE_A11Y.clip': [['탑 포지션', GUIDE_LABELS.rateNormal, 1], ['탑 포지션', GUIDE_LABELS.rateHalf, 4]],
    'GUIDE_A11Y.clipPaused': [['탑 포지션']],
    'GUIDE_A11Y.photo': [['덤벨']],
    guideYoutubeErrorText: [[0], [2], [5], [100], [101], [150], [153], [999]],
  };
  const walk = (v: unknown, path: string, depth: number) => {
    if (depth > 6) return;
    if (typeof v === 'string') out.push({ path, text: v });
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, depth + 1));
    else if (typeof v === 'function') {
      if (v === guideRegisterViolations) return;
      const argsList = samples[path] ?? [Array.from({ length: v.length }, (_, i) => (i % 2 === 0 ? '샘플' : i))];
      argsList.forEach((args, i) => walk((v as (...a: unknown[]) => unknown)(...args), `${path}(${i})`, depth + 1));
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k, depth + 1);
    }
  };
  for (const [k, v] of Object.entries(copy)) walk(v, k, 0);
  return out;
}

const TEST_ITEMS: GuideItemInput[] = [
  ...FOCUS_POINTS.map((fp, i) => drill(`reg-${i}`, { focusPoints: [fp], equipment: ['메디신볼'], stage: '통합' })),
  SMALL,
  LARGE,
  BENCH_ITEM,
  drill('reg-plain', { equipment: ['맨몸'] }),
  ...MOVEMENT_PATTERNS.map((m, i) => exercise(`reg-m${i}`, { movementPattern: m.name, equipment: ['덤벨'] })),
  ...TRAINING_CATEGORY_NAMES.map((c, i) => exercise(`reg-c${i}`, { category: c, equipment: ['밴드', '박스', '케이블'] })),
  exercise('reg-body', { equipment: ['맨몸'], category: '코어' }),
];

function planStrings(plan: GuidePlan): string[] {
  const out: string[] = [];
  for (const s of plan.steps) {
    assert.equal(s.id, 'why');
    for (const text of [s.text, s.observation, s.clip?.observation, s.reference?.observation]) {
      if (text != null) assert.deepEqual(guideRegisterViolations(text, 'exercise'), [], text);
    }
    out.push(s.title, s.text, s.observation, ...(s.purposeLabel ? [s.purposeLabel] : []), ...(s.clip ? [s.clip.observation] : []));
  }
  return out;
}

check('copy.ts 의 모든 글 · 만든 계획의 모든 글이 말투를 지킨다', () => {
  const strings = copyStrings();
  assert.ok(strings.length > 150, `글이 너무 적다(${strings.length}) — 걷기가 빠졌다`);
  assert.ok(strings.some((s) => s.text === INTENSITY_FOOTNOTE));
  const uiLabels = new Set(['stepWhat', 'autoHint', 'autoOffHint', 'settingsHint', 'settingsEmpty', 'noOfferedWeight']);
  const bad = strings.filter(({ path, text }) => {
    const [group, key] = path.split('.');
    const exercise = group === 'INTENSITY_COPY' || path === 'GUIDE_LABELS.footnote' ||
      (group.endsWith(')') && ['what', 'why', 'observation'].includes(key));
    const ui = group === 'GUIDE_MESSAGES' || group.startsWith('guideYoutubeErrorText(') ||
      (group === 'GUIDE_A11Y' && key.endsWith('Hint')) ||
      (group === 'GUIDE_PLAYER_COPY' && !['tapToPlay', 'offscreenHint'].includes(key)) ||
      (group === 'GUIDE_LABELS' && uiLabels.has(key));
    return guideRegisterViolations(text, exercise ? 'exercise' : ui ? 'ui' : 'label').length > 0;
  });
  assert.deepEqual(bad, []);

  const ctxs: (GuideIntensityContext | null)[] = [
    null,
    adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2026-12-01' }]),
    adult([{ key: BENCH, valueKg: 80, reps: 5, on: '2025-01-01' }]),
    { youth: true, painOrRehab: false, references: [] },
  ];
  const optsList = [
    { policies: P, now: NOW, clips: FIXTURE_CLIPS },
    { policies: P, now: NOW, manualReferenceKg: 400 },
    { policies: P, now: NOW, manualReferenceKg: Number.NaN },
    { policies: [FIXTURE_POLICY_LB], now: NOW, unit: 'kg' as const, manualReferenceKg: 100 },
  ];
  const texts = new Set<string>();
  for (const item of TEST_ITEMS) for (const ctx of ctxs) for (const o of optsList) planStrings(buildGuidePlan(item, ctx, o)).forEach((t) => texts.add(t));
  assert.ok(texts.has('이 운동을 하는 이유'));
  for (const excluded of [INTENSITY_FOOTNOTE, GUIDE_MESSAGES.staleReference, GUIDE_LABELS.noOfferedWeight, '통합 단계', '어떤 운동인가요?', '강도 선택']) {
    assert.ok(!texts.has(excluded), excluded);
  }
  const badPlan = [...texts].filter((t) => guideRegisterViolations(t).length > 0);
  assert.deepEqual(badPlan, []);
});

check('각주 — 숫자 안내에만, 글자 그대로', () => {
  assert.equal(INTENSITY_FOOTNOTE, '운동을 시작할 때 참고하는 강도입니다. 실제 강도는 코치 또는 운동 전문가와 함께 정합니다.');
  for (const item of TEST_ITEMS) {
    for (const ctx of [adult(), null]) {
      const g = guidanceFor(item, ctx, { policies: P, manualReferenceKg: 100 });
      if (!g) continue;
      if (g.kind === 'numeric') assert.equal(g.footnote, INTENSITY_FOOTNOTE);
      else assert.ok(!JSON.stringify(g).includes(INTENSITY_FOOTNOTE), item.key.id);
    }
  }
});

/* --------------------------------- 결과 --------------------------------- */

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`\n가이드 내용 · 강도 시험: ${passed} 통과, ${failures.length} 실패`);
  process.exit(1);
}
console.log(`가이드 내용 · 강도 시험: ${passed}개 통과`);
