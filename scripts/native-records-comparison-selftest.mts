import assert from 'node:assert/strict';
import { DEFAULT_CHOICE, restoreStatsPrefs, statsPrefsOf } from '~/records/pitcher-stats';
import { metricMenu, metricId, changeMetric, scopeList, deltaText, spanLabel } from '~/records/compare-view';

const menu = metricMenu(true).flatMap(group => group.options);
assert.deepEqual(menu.map(item => item.label), [
  '투구 수', '투구 횟수', '투구일', '최고 구속', '평균 강도', '운동 일수', '운동 시간', '운동 세트', '암케어', '드릴', '운동별 기록', '부위별 세트',
]);
assert.ok(!metricMenu(false).flatMap(group => group.options).some(o => o.value === 'exercise' || o.value === 'bodyParts'));
for (const { value } of menu) {
  const next = changeMetric(DEFAULT_CHOICE, value);
  assert.equal(metricId(next), value);
  const restored = restoreStatsPrefs(statsPrefsOf('7', next), '2026-12-12');
  assert.equal(metricId({ ...restored.choice, exercise: null }), value);
}
const filtered = { ...DEFAULT_CHOICE, scope: 'game' as const };
assert.deepEqual(scopeList(['all','bullpen'], [], filtered.scope), ['all', 'game', 'bullpen']);
assert.deepEqual(scopeList(['all','game'], ['all','other','bullpen'], 'all'), ['all','game','bullpen','other']);
assert.equal(changeMetric(filtered, 'effort').scope, 'game');
assert.equal(changeMetric(filtered, 'volume', true).scope, 'all');
assert.equal(changeMetric({ ...filtered, source: 'game', band: 'mid' }, 'speed', true).band, 'all');
assert.equal(deltaText(135, 195), '+60구');
assert.equal(deltaText(265, 265), '같음');
assert.equal(deltaText(140, 100), '−40구');
assert.equal(deltaText(null, 195), null);
assert.equal(deltaText(0, 2), '+2구');
assert.equal(spanLabel({ from: '2025-12-26', to: '2026-01-01' }, '2026-01-01'), '25.12.26–1.1');
console.log('Stats metric shortcuts, legacy restore, filter escape, signed changes and paired dates passed');
