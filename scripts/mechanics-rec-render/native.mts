/** Native MechanicsTraining (actual native/src/training/mechanics-home.tsx) — isolated SSR with mocked React Native primitives. */
import assert from 'node:assert/strict';
const REPO = process.env.REPO!;
const { renderToStaticMarkup } = await import(REPO + '/node_modules/react-dom/server.node.js');
const G = globalThis as unknown as { __R: typeof import('react'); __presses: Record<string, unknown>[]; __opened: unknown[][] };
const React = G.__R;
const F = await import('./fixtures.mts');
const { MechanicsTraining } = await import(REPO + '/native/src/training/mechanics-home.tsx');
const c = new Proxy({}, { get: () => '#123456' });
/* AppSessionDrill drops the player-only fields (alternatives, swaps, sets, tempo) exactly like lib/mechanics/home-load.ts */
const APP_FIELDS = ['title', 'guideId', 'element', 'stage', 'tool', 'dose', 'category', 'gearNote', 'rx', 'required', 'cue', 'skill', 'alternativeFor'];
const toApp = (s: Record<string, unknown>[]) => s.map(({ variant, ...item }) => ({ ...Object.fromEntries(Object.entries(item).filter(([k]) => APP_FIELDS.includes(k))), video: { id: (variant as { id: string }).id, videoPath: 'library/x.mp4', referenceVideoId: null, thumbUrl: null, aspectRatio: null, favorite: false } }));
const render = (p: { program: object; session: Record<string, unknown>[] }, opts: { doneToday?: string[]; painFold?: object | null; fresh?: boolean; today?: string } = {}) => {
  G.__presses.length = 0; G.__opened.length = 0;
  const data = { tab: 'program', today: opts.today ?? F.TODAY, program: p.program, session: toApp(p.session), doneToday: opts.doneToday ?? [], painFold: opts.painFold ?? null, throwNote: null };
  return renderToStaticMarkup(React.createElement(MechanicsTraining, { data, fresh: opts.fresh ?? true, reload: async () => {}, openGear: () => {}, c }));
};
const text = (h: string) => h.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
const has = (h: string, s: string) => text(h).includes(s);
const labelOf = (p: Record<string, unknown>): string => {
  const walk = (n: unknown): string => (n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(walk).join('') : walk((n as { props?: { children?: unknown } }).props?.children));
  return (p.label as string) ?? walk(p.children);
};
const results: { name: string; ok: boolean; observed: string }[] = [];
const kase = (name: string, fn: () => string) => { try { results.push({ name, ok: true, observed: fn() }); } catch (e) { results.push({ name, ok: false, observed: String((e as Error).message).slice(0, 600) }); } };

kase('gear-blocked rotation → general preview with omission sentence; blockers card has no swap', () => {
  const html = render(F.build({ owned: [] }));
  assert.ok(has(html, '|오늘 훈련|일반 드릴|큰 메디신볼이 없어 오늘은 로테이션 드릴을 건너뛰어요.|1. 서포티드 레그리프트 드리프트|2. 힙 스위블|3. 핸드홀드 고관절 내회전|'), text(html).slice(0, 900));
  assert.ok(!has(html, '3D 분석에서'));
  assert.ok(has(html, '장비를 확인해 주세요') && has(html, 'Rotation Drill: 장비 확인 필요 · 큰 메디신볼'));
  assert.ok(!G.__presses.some((p) => labelOf(p) === '대체 드릴로 하기'));
  assert.ok(has(html, '큰 메디신볼을 준비해 주세요.'), text(html).slice(0, 1200));
  assert.ok(!has(html, '필수 드릴을 먼저 수행'));
  return 'general + omission sentence; blockers kept; no swap button';
});
kase('focus drill available → linked preview; drill press opens the same session item', () => {
  const html = render(F.build({ owned: ['큰 메디신볼'] }));
  assert.ok(has(html, '|오늘 훈련|로테이션|3D 분석에서 로테이션이 경계로 나왔어요.|1. Rotation Drill|그 밖 2개는 아래 목록에 있어요|'), text(html).slice(0, 900));
  const presses = G.__presses.filter((p) => p.accessibilityHint === '드릴 상세를 열어요');
  assert.ok(presses.length >= 2 && presses.every((p) => typeof p.onPress === 'function'), 'summary + list rows open detail');
  return `linked preview; detail presses=${presses.length}`;
});
kase('reviewed alternative → offered on the blockers card, opens play with ?alt only on tap; chosen → linked', () => {
  const html = render(F.build({ owned: ['밴드'], reviewed: [F.pair] }));
  assert.ok(has(html, '같은 목표로 검토한 대체 · Rotation Drill 대신 Band Rotation · 밴드'), text(html).slice(0, 900));
  const swap = G.__presses.find((p) => labelOf(p) === '대체 드릴로 하기');
  assert.ok(swap && typeof swap.onPress === 'function', 'swap button');
  assert.ok(has(html, '아래에서 같은 목표의 대체 드릴을 골라 주세요.'));
  assert.equal(G.__opened.length, 0, 'nothing opened before the tap');
  (swap!.onPress as () => void)();
  assert.deepEqual(G.__opened.find((o) => o[0] === 'push'), ['push', '/mechanics?alt=pair-rot']);
  const chosen = render(F.build({ owned: ['밴드'], reviewed: [F.pair], accepted: ['pair-rot'] }));
  assert.ok(has(chosen, '|오늘 훈련|로테이션|') && has(chosen, '|1. Band Rotation|') && !has(chosen, '장비를 확인해 주세요'));
  assert.ok(!has(chosen, '대체 드릴을 골라 주세요.'));
  return 'offer line + explicit tap → /mechanics?alt=pair-rot; chosen → linked, unblocked';
});
kase('current vs upcoming labels follow the shared phase', () => {
  const next = render(F.build({ owned: ['큰 메디신볼'], program: { finishedToday: true } }));
  assert.ok(has(next, '|다음 훈련|로테이션|') && has(next, '|다음 훈련|1개|') === false && has(next, '오늘 훈련 끝'), text(next).slice(0, 700));
  assert.ok(text(next).includes('|다음 훈련|') && /\|다음 훈련\|\d+개\|/.test(text(next)), 'list title 다음 훈련');
  const awaiting = render(F.build({ owned: ['큰 메디신볼'], program: { finishedToday: true, canFinalize: true, activeAttempt: true } }), { doneToday: ['rot-large'] });
  assert.ok(has(awaiting, '세션 완료를 확인해 주세요') && has(awaiting, '|훈련 구성|') && has(awaiting, '|오늘 훈련|로테이션|'), text(awaiting).slice(0, 700));
  assert.ok(has(awaiting, '|다음 할 일 · |세션 완료를 확인해 주세요.|'));
  const opened = render(F.build({ owned: ['큰 메디신볼'], program: { finishedToday: true, activeAttempt: true } }));
  assert.ok(has(opened, '|훈련 구성|') && !has(opened, '오늘 훈련 끝'), 'opened next session is current');
  return 'finished → 다음 훈련 (card 오늘 훈련 끝); awaiting/opened → 훈련 구성 + 오늘 훈련';
});
kase('next step and safety precedence; stale data shows neither', () => {
  assert.ok(has(render(F.build({ owned: ['큰 메디신볼'] })), '|다음 할 일 · |로테이션 · 현재 단계의 필수 드릴을 먼저 수행해 주세요.|'));
  const ev = { id: 'e', fault: 'trunk.upright', stage: '기초', on: '2000-01-01', quality: 'yes', transferred: 'yes', during: 'clear', nextDay: 'unknown', responseOn: null, source: 'self' };
  assert.ok(has(render(F.build({ owned: ['큰 메디신볼'], evidence: [ev] })), '|다음 할 일 · |로테이션 · 다음 날 반응을 남겨 주세요.|'));
  const fold = { joints: ['shoulder'], label: '어깨', reason: '어깨 통증으로 던지기 드릴을 쉬어요.', because: 'pain', canUnfold: true, cause: '어깨 통증으로' };
  const safety = render(F.build({ owned: ['큰 메디신볼'], evidence: [ev] }), { painFold: fold });
  assert.ok(has(safety, '|다음 할 일 · |어깨 통증으로 던지기 드릴을 쉬어요.|') && has(safety, '오늘은 몸 상태에 맞춰 로테이션 드릴을 접어 두었어요.'));
  const stale = render(F.build({ owned: ['큰 메디신볼'] }), { fresh: false, today: '2000-01-01' });
  assert.ok(!has(stale, '다음 할 일') && !has(stale, '3D 분석에서') && has(stale, '어제 불러온 내용이에요'));
  return 'practice / respond / safety; stale → none';
});
kase('no research or citation UI; no external link opened during render', () => {
  for (const p of [F.build({ owned: [] }), F.build({ owned: ['큰 메디신볼'] }), F.build({ owned: [], withFocus: false })]) {
    const html = render(p);
    assert.ok(!/근거|출처/.test(text(html)), 'research UI found');
    assert.ok(!G.__opened.some((o) => o[0] === 'url'), 'Linking.openURL called');
  }
  return 'no 근거/출처; no openURL';
});
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}\n   ${r.observed}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\nnative ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
