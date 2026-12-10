/**
 * 첫 운동 가이드 카드 렌더 시험(FIRST-EXERCISE-GUIDE r1) — 진짜 native/src/workout/guide/guide-card.tsx 를 가짜 부품으로 그려 본다.
 * 실행: node --import ./scripts/guide-card-render/hooks.mjs scripts/guide-card-render/card.mts
 * 기기 화면 · 영상 재생 · VoiceOver 확인이 아니다 — 단계 · 단추 차례 · 글 · 각주 · 영상 고르기만 본다.
 * 숫자 강도는 '시험용 견본(FIXTURE)' 정책으로만 그린다(검토한 정책이 아니다).
 */
import assert from 'node:assert/strict';

const REPO = process.env.REPO!;
const { renderToStaticMarkup } = await import(REPO + '/node_modules/react-dom/server.node.js');
type Press = Record<string, unknown> & { label?: string };
const G = globalThis as unknown as {
  __R: typeof import('react');
  __presses: Press[];
  __announced: string[];
  __win: { width: number; height: number; fontScale: number; scale: number };
};
const React = G.__R;
const { GuideCard } = await import(REPO + '/native/src/workout/guide/guide-card.tsx');
const { buildGuidePlan } = await import(REPO + '/lib/workout/guide/plan.ts');
const { GUIDE_LABELS, GUIDE_MESSAGES, guideRegisterViolations } = await import(REPO + '/lib/workout/guide/copy.ts');
const { INTENSITY_FOOTNOTE } = await import(REPO + '/lib/workout/guide/contract.ts');
const { numericInputFor } = await import(REPO + '/lib/workout/guide/intensity.ts');
type Plan = ReturnType<typeof buildGuidePlan>;

const drill = (over: Record<string, unknown> = {}) => ({
  key: { kind: 'drill', id: 'fixture-small-ball' },
  title: '숄더 탭 드릴(작은 공)',
  category: '스로잉 드릴',
  equipment: ['야구공'],
  focusPoints: ['스로잉', '브레이크'],
  stage: '기초',
  media: { kind: 'owned', path: 'library/fixture-small.mp4', aspectRatio: 0.5625 },
  ...over,
});
const BENCH = { kind: 'exercise', id: 'fixture-bench-barbell' };
const bench = {
  key: BENCH,
  title: '벤치 프레스(견본)',
  category: '상체 스트렝스',
  equipment: ['바벨', '벤치'],
  movementPattern: '밀기',
  intensity: '높음',
  media: { kind: 'reference', referenceVideoId: 'AAAAAAAAAAA', aspectRatio: null },
};
/** 시험용 견본 — 검토한 정책 · 영상이 아니다 */
const FIXTURE_POLICY = {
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
const FIXTURE_CLIP = {
  mediaId: 'FIXTURE-clip-small-top',
  key: { kind: 'drill', id: 'fixture-small-ball' },
  purpose: '스로잉',
  phase: '다리 들기 → 앞발 닿음',
  start: 1.2,
  end: 2.4,
  /* r2: 일반 볼 점과 다른 견본 한 줄 — 카드가 클립의 볼 점을 쓰는지 가려낸다(r1 견본은 일반 볼 점과 같아 가려내지 못했다) */
  observation: '견본 클립: 앞발이 닿을 때 글러브 팔이 몸 쪽으로 접혀 있는지 본다.',
  rights: 'first-party',
  source: { kind: 'owned', path: 'fixtures/clip-small.mp4' },
  reviewedOn: '2026-12-09',
  reviewer: 'TEST FIXTURE',
};
const adult = { youth: false, painOrRehab: false, references: [{ key: BENCH, valueKg: 100, reps: 5, on: '2026-12-01' }] };

const only = (plan: Plan, id: string): Plan => ({ ...plan, steps: plan.steps.filter((s: { id: string }) => s.id === id) });
type Opts = {
  mode?: 'auto' | 'manual' | 'preview';
  canStart?: boolean;
  canHide?: boolean;
  hideBusy?: boolean;
  hideError?: string | null;
  visible?: boolean;
  referenceInput?: unknown;
};
const render = (plan: Plan, o: Opts = {}) => {
  G.__presses.length = 0;
  G.__announced.length = 0;
  const noop = () => undefined;
  return renderToStaticMarkup(
    React.createElement(GuideCard, {
      visible: o.visible ?? true,
      plan,
      mode: o.mode ?? 'auto',
      canStart: o.canStart ?? true,
      canHide: o.canHide ?? true,
      hideBusy: o.hideBusy ?? false,
      hideError: o.hideError ?? null,
      onClose: noop,
      onStart: noop,
      onHide: noop,
      referenceInput: o.referenceInput ?? null,
      unit: 'kg',
      onManualReference: noop,
    })
  ) as string;
};
const text = (h: string) => h.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
const has = (h: string, s: string) => text(h).includes(s);
const buttons = () => G.__presses.filter((p) => p.label && !['close', 'prev'].includes(p.label)).map((p) => p.label as string);

const results: { name: string; ok: boolean; observed: string }[] = [];
const kase = (name: string, fn: () => string) => {
  try {
    results.push({ name, ok: true, observed: fn() });
  } catch (e) {
    results.push({ name, ok: false, observed: String((e as Error).message).slice(0, 500) });
  }
};
const allText: string[] = [];
const keep = (h: string) => {
  allText.push(...text(h).split('|').filter(Boolean));
  return h;
};

const drillPlan = buildGuidePlan(drill() as never, adult as never, { clips: [FIXTURE_CLIP] as never, now: '2026-12-09' });
const benchPlan = buildGuidePlan(bench as never, adult as never, { policies: [FIXTURE_POLICY] as never, unit: 'kg', now: '2026-12-09' });

kase('첫 단계: 제목 · 실제 단계만큼의 탭 · 다음 단추(마지막 단추 없음)', () => {
  const html = keep(render(drillPlan));
  const steps = drillPlan.steps.map((s: { id: string }) => s.id).join(',');
  assert.ok(has(html, '|숄더 탭 드릴(작은 공)|'), text(html).slice(0, 300));
  assert.ok(has(html, `|${GUIDE_LABELS.stepWhat}|`));
  assert.ok(html.includes('aria-modal="true"') && html.includes('role="dialog"'), '모달 · 화면 읽기 가둠');
  assert.deepEqual(buttons(), [GUIDE_LABELS.next], buttons().join(','));
  assert.ok(G.__presses.some((p) => p.label === 'close' && typeof p.onPress === 'function'), '닫기');
  assert.ok(!G.__presses.some((p) => p.label === 'prev'), '첫 단계에는 이전 없음');
  return `steps=${steps}; buttons=${buttons().join(',')}`;
});
kase('어떤 운동인가요?: 바로 그 변형의 영상(경로) — 다른 공 크기로 바꾸지 않는다', () => {
  const html = keep(render(only(drillPlan, 'what')));
  assert.ok(html.includes('data-path="library/fixture-small.mp4"'), html.slice(0, 400));
  const big = buildGuidePlan(drill({ key: { kind: 'drill', id: 'fixture-big-ball' }, title: '숄더 탭 드릴(큰 공)', media: { kind: 'owned', path: 'library/fixture-big.mp4', aspectRatio: 1 } }) as never, adult as never, {});
  const h2 = keep(render(only(big, 'what')));
  assert.ok(h2.includes('data-path="library/fixture-big.mp4"') && !h2.includes('fixture-small'));
  return 'small → small.mp4, big → big.mp4';
});
kase('영상이 없으면 글로 쓸 수 있는 단계', () => {
  const p = buildGuidePlan(drill({ media: null }) as never, adult as never, {});
  const html = keep(render(only(p, 'what')));
  assert.ok(has(html, GUIDE_MESSAGES.mediaMissing) && !html.includes('<video'));
  return GUIDE_MESSAGES.mediaMissing;
});
kase('왜 하나요?: 1순위 목적 · 관찰 한 줄 · 승인 구간 영상(견본)', () => {
  const html = keep(render(only(drillPlan, 'why')));
  assert.ok(has(html, `|${GUIDE_LABELS.stepWhy}|`));
  assert.ok(has(html, FIXTURE_CLIP.observation), text(html));
  const why = drillPlan.steps.find((s: { id: string }) => s.id === 'why') as { observation: string };
  assert.notEqual(why.observation, FIXTURE_CLIP.observation, '견본 클립의 볼 점은 일반 볼 점과 다르다');
  assert.ok(!has(html, why.observation), '클립이 재생되면 일반 볼 점 대신 클립의 볼 점');
  assert.ok(html.includes('data-clip="FIXTURE-clip-small-top"') && html.includes('data-start="1.2"') && html.includes('data-end="2.4"'), html);
  const none = buildGuidePlan(drill() as never, adult as never, {});
  const h2 = keep(render(only(none, 'why')));
  assert.ok(!h2.includes('<video') && has(h2, GUIDE_LABELS.observation), '승인 클립이 없으면 영상 없이 설명만');
  const noneWhy = none.steps.find((s: { id: string }) => s.id === 'why') as { observation: string };
  assert.ok(has(h2, noneWhy.observation) && !has(h2, FIXTURE_CLIP.observation), '클립이 없으면 항목 · 목적의 볼 점');
  return 'purpose + observation; clip only when approved';
});
kase('마지막 단계(시작할 수 있음): 왼쪽 다시 보지 않기 · 오른쪽 운동 시작', () => {
  keep(render(only(drillPlan, 'why')));
  assert.deepEqual(buttons(), [GUIDE_LABELS.hide, GUIDE_LABELS.start]);
  return buttons().join(' | ');
});
kase('상세에서 연 가이드(시작 없음): 다시 보지 않기 · 확인', () => {
  keep(render(only(drillPlan, 'why'), { canStart: false }));
  assert.deepEqual(buttons(), [GUIDE_LABELS.hide, GUIDE_LABELS.confirm]);
  return buttons().join(' | ');
});
kase('저장소를 못 쓰거나 이미 숨김: 다시 보지 않기 없음', () => {
  keep(render(only(drillPlan, 'why'), { canHide: false }));
  assert.deepEqual(buttons(), [GUIDE_LABELS.start]);
  return buttons().join(' | ');
});
kase('설정 미리 보기: 돌아가기만(시작 · 숨김 없음)', () => {
  keep(render(only(drillPlan, 'why'), { mode: 'preview', canStart: false, canHide: false }));
  assert.deepEqual(buttons(), [GUIDE_LABELS.back]);
  return buttons().join(' | ');
});
kase('숨김 저장 실패: 오류 알림 · 다시 시도 · 시작은 그대로', () => {
  const html = keep(render(only(drillPlan, 'why'), { hideError: GUIDE_MESSAGES.saveFailed }));
  assert.ok(html.includes('role="alert"') && has(html, GUIDE_MESSAGES.saveFailed));
  assert.deepEqual(buttons(), [GUIDE_LABELS.retry, GUIDE_LABELS.start]);
  const start = G.__presses.find((p) => p.label === GUIDE_LABELS.start);
  assert.ok(start && !start.disabled, '시작은 누를 수 있다');
  return 'alert + retry + start enabled';
});
kase('숨김 저장 중: 시작을 잠깐 막는다(저장 결과 전에 시작하지 않게)', () => {
  keep(render(only(drillPlan, 'why'), { hideBusy: true }));
  const start = G.__presses.find((p) => p.label === GUIDE_LABELS.start);
  const hide = G.__presses.find((p) => p.label === GUIDE_LABELS.hide);
  assert.ok(start?.disabled === true && hide?.busy === true);
  return 'start disabled while saving';
});
kase('강도(견본 정책): 구간 · 쓸 수 있는 무게 · 기준 출처 · 정확한 각주', () => {
  const step = benchPlan.steps.find((s: { id: string }) => s.id === 'intensity');
  assert.ok(step && step.guidance.kind === 'numeric', JSON.stringify(step));
  const input = numericInputFor(bench as never, adult as never, { policies: [FIXTURE_POLICY] as never, unit: 'kg', now: '2026-12-09' });
  const html = keep(render(only(benchPlan, 'intensity'), { referenceInput: input }));
  assert.ok(has(html, INTENSITY_FOOTNOTE), '각주');
  assert.equal(INTENSITY_FOOTNOTE, '시작 강도 참고값이다. 실제 강도는 코치 또는 운동 전문가와 함께 정한다.');
  assert.ok(has(html, GUIDE_LABELS.offeredWeights) && has(html, GUIDE_LABELS.referenceHistory) && has(html, '2026-12-01'), text(html));
  assert.ok(/\|\d+(\.\d+)?~\d+(\.\d+)? kg\|/.test(text(html)), text(html));
  assert.ok(html.includes('aria-label="기준 무게 kg"'), '직접 고칠 수 있는 기준 칸');
  assert.ok(!buttons().includes(GUIDE_LABELS.useWeight), '운동에 저절로 쓰지 않는다(이 무게 사용 없음)');
  return text(html).match(/\|\d+(\.\d+)?~\d+(\.\d+)? kg\|/)![0];
});
kase('강도(견본 정책) 기준값을 잘못 넣음: 숫자는 빠지고 칸 · 고칠 안내는 남는다', () => {
  const opts = { policies: [FIXTURE_POLICY] as never, unit: 'kg' as const, now: '2026-12-09', manualReferenceKg: Number.NaN };
  const plan = buildGuidePlan(bench as never, adult as never, opts);
  const input = numericInputFor(bench as never, adult as never, opts);
  assert.equal(input.state, 'needs-input');
  const html = keep(render(only(plan, 'intensity'), { referenceInput: input }));
  assert.ok(html.includes('aria-label="기준 무게 kg"'), '칸이 남는다');
  assert.ok(has(html, GUIDE_MESSAGES.invalidInput) && html.includes('role="alert"'), text(html));
  assert.ok(!has(html, INTENSITY_FOOTNOTE) && !/~[\d.]+ kg\|/.test(text(html)), '숫자 · 각주 없음');
  return 'field kept + invalid note, no number';
});
kase('강도(견본 정책) 기준값이 오래됨: 칸을 열고 확인 안내', () => {
  const old = { ...adult, references: [{ key: BENCH, valueKg: 100, reps: 5, on: '2025-01-01' }] };
  const opts = { policies: [FIXTURE_POLICY] as never, unit: 'kg' as const, now: '2026-12-09' };
  const input = numericInputFor(bench as never, old as never, opts);
  assert.equal(input.state, 'needs-input');
  const html = keep(render(only(buildGuidePlan(bench as never, old as never, opts), 'intensity'), { referenceInput: input }));
  assert.ok(html.includes('aria-label="기준 무게 kg"') && has(html, GUIDE_MESSAGES.staleReference), text(html));
  return 'stale → field + note';
});
kase('강도(맨몸): 숫자 없이 느낌 안내', () => {
  const bw = buildGuidePlan({ ...bench, key: { kind: 'exercise', id: 'fixture-pushup' }, title: '푸시업(견본)', equipment: ['맨몸'], intensity: '중간' } as never, adult as never, {});
  const step = bw.steps.find((s: { id: string }) => s.id === 'intensity');
  if (!step) return 'intensity step omitted for this bodyweight item';
  const html = keep(render(only(bw, 'intensity')));
  assert.ok(!has(html, INTENSITY_FOOTNOTE) && !/ kg\|/.test(text(html)));
  return `effort/qualitative (${step.guidance.kind})`;
});
kase('넓은 화면: 영상 왼쪽 · 글 오른쪽 / 큰 글씨: 쌓기', () => {
  G.__win = { width: 1024, height: 768, fontScale: 1, scale: 2 };
  const roomy = render(only(drillPlan, 'what'));
  G.__win = { width: 1024, height: 768, fontScale: 1.6, scale: 2 };
  const big = render(only(drillPlan, 'what'));
  G.__win = { width: 390, height: 844, fontScale: 1, scale: 3 };
  /* 둘 다 같은 내용 · 단추를 그린다(배치는 card-frame 시험이 숫자로 본다) */
  assert.ok(has(roomy, GUIDE_LABELS.stepWhat) && has(big, GUIDE_LABELS.stepWhat));
  return 'renders in roomy and large-text frames';
});
kase('닫힌 카드는 아무것도 그리지 않는다', () => {
  const html = render(drillPlan, { visible: false });
  assert.equal(html, '');
  return 'empty';
});
kase('화면 읽기 · 보이는 글 모두 다체 규칙(물음만 요)', () => {
  const bad = [...new Set(allText)].flatMap((t) => guideRegisterViolations(t).map((v: string) => `${t} → ${v}`));
  assert.deepEqual(bad, []);
  return `${new Set(allText).size} strings checked`;
});

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name} — ${r.observed}`);
console.log(`guide-card render: ${results.length - failed.length} 통과 · ${failed.length} 실패 (가짜 부품 · 기기 확인 아님)`);
if (failed.length) process.exit(1);
