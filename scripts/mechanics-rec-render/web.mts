/** Web SessionCard (actual app/(app)/training/mechanics-program.tsx) — isolated SSR render with real lib code and stubbed UI deps. */
import assert from 'node:assert/strict';
const REPO = process.env.REPO!;
const { renderToStaticMarkup } = await import(REPO + '/node_modules/react-dom/server.node.js');
const React = (globalThis as unknown as { __R: typeof import('react') }).__R;
const F = await import('./fixtures.mts');
const web = await import(REPO + '/app/(app)/training/mechanics-program.tsx');
const render = (p: { program: object; session: object[] }, doneToday: string[] = [], painFold: object | null = null) =>
  renderToStaticMarkup(React.createElement(web.MechanicsProgram, { ...p, doneToday, painFold }));
const text = (h: string) => h.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
const summaryOf = (h: string) => { const i = h.indexOf('aria-label="추천 요약"'); return i < 0 ? null : h.slice(i, h.indexOf('</section>', i)); };
const results: { name: string; ok: boolean; observed: string }[] = [];
const kase = (name: string, fn: () => string) => { try { results.push({ name, ok: true, observed: fn() }); } catch (e) { results.push({ name, ok: false, observed: String((e as Error).message).slice(0, 500) }); } };

kase('gear-blocked rotation → explicit general preview with the omission sentence', () => {
  const html = render(F.build({ owned: [] }));
  const t = text(summaryOf(html)!);
  assert.ok(t.includes('|오늘 훈련 · |일반 드릴|'), t);
  assert.ok(t.includes('|큰 메디신볼이 없어 오늘은 로테이션 드릴을 건너뛰어요.|'), t);
  assert.ok(!t.includes('3D 분석에서'), t);
  assert.equal((summaryOf(html)!.match(/<li/g) || []).length, 3);
  assert.ok(html.includes('Rotation Drill: 장비 확인 필요 · 큰 메디신볼'), 'existing omission notice kept');
  assert.ok(!html.includes('대체 드릴로 하기'), 'no offer without a reviewed pair');
  assert.ok(t.includes('큰 메디신볼을 준비해 주세요.'), t);
  assert.ok(!t.includes('필수 드릴을 먼저 수행'), t);
  return t;
});
kase('focus drill available → linked 3D preview only', () => {
  const html = render(F.build({ owned: ['큰 메디신볼'] }));
  const t = text(summaryOf(html)!);
  assert.ok(t.includes('|오늘 훈련 · |로테이션|') && t.includes('|3D 분석에서 로테이션이 경계로 나왔어요.|'), t);
  assert.ok(t.includes('|1. Rotation Drill|') && (summaryOf(html)!.match(/<li/g) || []).length === 1, t);
  assert.ok(t.includes('|그 밖 2개는 아래 목록에 있어요|'), t);
  assert.ok(html.includes('href="/mechanics/play"'), 'start link unchanged');
  return t;
});
kase('reviewed alternative → offered as an explicit choice, then used only when chosen', () => {
  const offered = render(F.build({ owned: ['밴드'], reviewed: [F.pair] }));
  assert.ok(offered.includes('Rotation Drill 대신 Band Rotation · 밴드'), 'offer line');
  assert.ok(offered.includes('href="/mechanics/play?alt=pair-rot"'), 'choice link');
  assert.ok(text(summaryOf(offered)!).includes('아래에서 같은 목표의 대체 드릴을 골라 주세요.'));
  assert.ok(!offered.includes('href="/mechanics/play"'), 'no plain start while blocked');
  assert.ok(text(summaryOf(offered)!).includes('|큰 메디신볼이 없어 로테이션 드릴 대신 같은 목표의 대체 드릴을 고를 수 있어요.|'));
  const chosen = render(F.build({ owned: ['밴드'], reviewed: [F.pair], accepted: ['pair-rot'] }));
  const t = text(summaryOf(chosen)!);
  assert.ok(t.includes('|오늘 훈련 · |로테이션|') && t.includes('|1. Band Rotation|'), t);
  assert.ok(!chosen.includes('장비 확인 필요') && chosen.includes('href="/mechanics/play"'), 'unblocked after choice');
  assert.ok(!t.includes('대체 드릴을 골라 주세요.'));
  return 'offer + ?alt link; chosen → linked Band Rotation, start unblocked';
});
kase('current vs upcoming labels', () => {
  const next = render(F.build({ owned: ['큰 메디신볼'], program: { finishedToday: true } }));
  assert.ok(text(next).includes('|다음 훈련|') && text(summaryOf(next)!).includes('|다음 훈련 · |'), 'next');
  assert.ok(!next.includes('다음 세션'));
  const awaiting = render(F.build({ owned: ['큰 메디신볼'], program: { finishedToday: true, canFinalize: true, activeAttempt: true } }), ['rot-large']);
  assert.ok(text(awaiting).includes('|오늘의 세션|') && text(summaryOf(awaiting)!).includes('|오늘 훈련 · |'), 'awaiting confirmation is current');
  assert.ok(awaiting.includes('세션 완료 확인'));
  assert.ok(text(summaryOf(awaiting)!).includes('|다음 할 일 · |세션 완료를 확인해 주세요.|'));
  const opened = render(F.build({ owned: ['큰 메디신볼'], program: { finishedToday: true, activeAttempt: true } }));
  assert.ok(text(opened).includes('|오늘의 세션|'), 'opened next session is current');
  return 'finished → 다음 훈련; awaiting confirmation / opened → 오늘의 세션 + 오늘 훈련';
});
kase('next step: one action from readiness', () => {
  const none = text(summaryOf(render(F.build({ owned: ['큰 메디신볼'] })))!);
  assert.ok(none.includes('|다음 할 일 · |로테이션 · 현재 단계의 필수 드릴을 먼저 수행해 주세요.|'), none);
  const ev = { id: 'e', fault: 'trunk.upright', stage: '기초', on: '2000-01-01', quality: 'yes', transferred: 'yes', during: 'clear', nextDay: 'unknown', responseOn: null, source: 'self' };
  const respond = text(summaryOf(render(F.build({ owned: ['큰 메디신볼'], evidence: [ev] })))!);
  assert.ok(respond.includes('|다음 할 일 · |로테이션 · 다음 날 반응을 남겨 주세요.|'), respond);
  const fold = { joints: ['shoulder'], label: '어깨', reason: '어깨 통증으로 던지기 드릴을 쉬어요.', because: 'pain', canUnfold: true, cause: '어깨 통증으로' };
  const safety = render(F.build({ owned: ['큰 메디신볼'], evidence: [ev] }), [], fold);
  assert.ok(text(summaryOf(safety)!).includes('|다음 할 일 · |어깨 통증으로 던지기 드릴을 쉬어요.|'), 'safety first');
  assert.ok(text(summaryOf(safety)!).includes('|오늘은 몸 상태에 맞춰 로테이션 드릴을 접어 두었어요.|'), 'folded linked drill');
  const level = render(F.build({ owned: [], withFocus: false }));
  assert.ok(!text(summaryOf(level)!).includes('다음 할 일'), 'no skill progression → no next step');
  return 'practice / respond / safety precedence / none';
});
kase('no research or citation UI on the normal entry point', () => {
  for (const p of [F.build({ owned: [] }), F.build({ owned: ['큰 메디신볼'] }), F.build({ owned: [], withFocus: false })]) {
    const html = render(p);
    assert.ok(!/근거|출처|target="_blank"/.test(html), 'research UI found');
  }
  return 'no 근거/출처/external links in 3 fixtures';
});
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}\n   ${r.observed}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\nweb ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
