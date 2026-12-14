/**
 * 첫 운동 가이드 카드 렌더 시험(FIRST-EXERCISE-GUIDE r1) — 진짜 native/src/workout/guide/guide-card.tsx 를 가짜 부품으로 그려 본다.
 * 실행: node --import ./scripts/guide-card-render/hooks.mjs scripts/guide-card-render/card.mts
 * 기기 화면 · 영상 재생 · VoiceOver 확인이 아니다 — 단계 · 단추 차례 · 글 · 각주 · 영상 고르기만 본다.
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
  observation: '견본 클립: 앞발이 닿을 때 글러브 팔이 몸 쪽으로 접혀 있는지 확인합니다.',
  rights: 'first-party',
  source: { kind: 'owned', path: 'fixtures/clip-small.mp4' },
  reviewedOn: '2026-12-09',
  reviewer: 'TEST FIXTURE',
};
const adult = { youth: false, painOrRehab: false, references: [{ key: BENCH, valueKg: 100, reps: 5, on: '2026-12-01' }] };

type Opts = {
  mode?: 'auto' | 'manual' | 'preview';
  canStart?: boolean;
  canHide?: boolean;
  hideBusy?: boolean;
  hideError?: string | null;
  visible?: boolean;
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

kase('목적 하나만 펼친 상태에서 바로 운동 시작', () => {
  const html = keep(render(drillPlan));
  assert.ok(has(html, '이 운동을 하는 이유'), text(html));
  assert.ok(has(html, '1순위 · 탑 포지션') && has(html, '2순위 · 블록'));
  assert.ok(has(html, drillPlan.steps[0].text) && !has(html, drillPlan.steps[1].text));
  assert.ok(!html.includes('<iframe'));
  assert.ok(html.includes(FIXTURE_CLIP.mediaId) && has(html, FIXTURE_CLIP.observation));
  assert.ok(!html.includes('fixture-small.mp4') && !has(html, '다음') && !has(html, '어떤 운동인가요?'));
  assert.deepEqual(buttons(), [GUIDE_LABELS.hide, GUIDE_LABELS.start]);
  return '1순위 · 2순위 선택 · 시작';
});
kase('무게 정책이 있는 일반 운동도 목적 설명만 표시', () => {
  const html = keep(render(benchPlan));
  assert.ok(has(html, '이 운동을 하는 이유') && has(html, benchPlan.steps[0].text));
  assert.ok(!/순위|강도 선택|어떤 운동|기준 무게|<input|<video|단계| kg/.test(html));
  return '이유만 표시';
});
kase('1순위만 있는 드릴은 그 순위의 참고 장면만 표시', () => {
  const plan = buildGuidePlan(drill({ focusPoints: ['드리프트'] }) as never, null);
  const html = keep(render(plan));
  assert.ok(has(html, '1순위 · 드리프트') && !has(html, '2순위'));
  assert.ok(!html.includes('<video') && !has(html, GUIDE_MESSAGES.clipMissing));
  assert.ok(html.includes('data-purpose="드리프트"'));
  assert.ok(!html.includes('data-purpose="드롭"'));
  return '1순위만 표시';
});
kase('작은 화면 또는 큰 글씨에서 목적 설명은 영상 위에 둔다', () => {
  const plan = buildGuidePlan(drill({ focusPoints: ['드리프트'] }) as never, null);
  const normal = G.__win;
  try {
    for (const [height,fontScale] of [[844,1.65],[600,1]]) {
      G.__win={width:390,height,fontScale,scale:3};
      const html=render(plan);
      assert.ok(html.indexOf(plan.steps[0].text)>=0 && html.indexOf(plan.steps[0].text)<html.indexOf('<iframe'));
    }
  } finally { G.__win=normal; }
  return '이유 먼저';
});
kase('마지막 단계(시작할 수 있음): 왼쪽 다시 보지 않기 · 오른쪽 운동 시작', () => {
  keep(render(drillPlan));
  assert.deepEqual(buttons(), [GUIDE_LABELS.hide, GUIDE_LABELS.start]);
  return buttons().join(' | ');
});
kase('상세에서 연 가이드(시작 없음): 다시 보지 않기 · 확인', () => {
  keep(render(drillPlan, { canStart: false }));
  assert.deepEqual(buttons(), [GUIDE_LABELS.hide, GUIDE_LABELS.confirm]);
  return buttons().join(' | ');
});
kase('저장소를 못 쓰거나 이미 숨김: 다시 보지 않기 없음', () => {
  keep(render(drillPlan, { canHide: false }));
  assert.deepEqual(buttons(), [GUIDE_LABELS.start]);
  return buttons().join(' | ');
});
kase('설정 미리 보기: 돌아가기만(시작 · 숨김 없음)', () => {
  keep(render(drillPlan, { mode: 'preview', canStart: false, canHide: false }));
  assert.deepEqual(buttons(), [GUIDE_LABELS.back]);
  return buttons().join(' | ');
});
kase('숨김 저장 실패: 오류 알림 · 다시 시도 · 시작은 그대로', () => {
  const html = keep(render(drillPlan, { hideError: GUIDE_MESSAGES.saveFailed }));
  assert.ok(html.includes('role="alert"') && has(html, GUIDE_MESSAGES.saveFailed));
  assert.deepEqual(buttons(), [GUIDE_LABELS.retry, GUIDE_LABELS.start]);
  const start = G.__presses.find((p) => p.label === GUIDE_LABELS.start);
  assert.ok(start && !start.disabled, '시작은 누를 수 있다');
  return 'alert + retry + start enabled';
});
kase('숨김 저장 중: 시작을 잠깐 막는다(저장 결과 전에 시작하지 않게)', () => {
  keep(render(drillPlan, { hideBusy: true }));
  const start = G.__presses.find((p) => p.label === GUIDE_LABELS.start);
  const hide = G.__presses.find((p) => p.label === GUIDE_LABELS.hide);
  assert.ok(start?.disabled === true && hide?.busy === true);
  return 'start disabled while saving';
});
kase('넓은 화면: 영상 왼쪽 · 글 오른쪽 / 큰 글씨: 쌓기', () => {
  G.__win = { width: 1024, height: 768, fontScale: 1, scale: 2 };
  const roomy = render(drillPlan);
  G.__win = { width: 1024, height: 768, fontScale: 1.6, scale: 2 };
  const big = render(drillPlan);
  G.__win = { width: 390, height: 844, fontScale: 1, scale: 3 };
  /* 둘 다 같은 내용 · 단추를 그린다(배치는 card-frame 시험이 숫자로 본다) */
  assert.ok(has(roomy, GUIDE_LABELS.stepWhy) && has(big, GUIDE_LABELS.stepWhy));
  return 'renders in roomy and large-text frames';
});
kase('닫힌 카드는 아무것도 그리지 않는다', () => {
  const html = render(drillPlan, { visible: false });
  assert.equal(html, '');
  return 'empty';
});
kase('화면 읽기와 표시 문구에서 반말 평서문을 쓰지 않는다', () => {
  const bad = [...new Set(allText)].flatMap((t) => guideRegisterViolations(t).map((v: string) => `${t} → ${v}`));
  assert.deepEqual(bad, []);
  return `${new Set(allText).size} strings checked`;
});

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name} — ${r.observed}`);
console.log(`guide-card render: ${results.length - failed.length} 통과 · ${failed.length} 실패 (가짜 부품 · 기기 확인 아님)`);
if (failed.length) process.exit(1);
