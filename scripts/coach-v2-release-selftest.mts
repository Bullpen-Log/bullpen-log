// Run with node --conditions=react-server --import ./scripts/alias-register.mjs scripts/coach-v2-release-selftest.mts
/** Deployment availability only. Per-account opt-in is tested in the DB suites. */
import { knowBlock } from '@/lib/coach/know';
import { originText } from '@/lib/coach/rule-origins';
import assert from 'node:assert/strict';
import { rulesReady } from '@/lib/coach/rules';
import { memoryReady } from '@/lib/coach/memory-db';

const present = (ok: boolean) => ({ $queryRaw: async () => [{ ok }] }) as unknown as Parameters<typeof memoryReady>[0];
for (const key of ['COACH_RULES', 'COACH_MEMORY', 'VERCEL_ENV']) delete process.env[key];
assert.equal(rulesReady(), false);
assert.equal(await memoryReady(present(true)), false);
process.env.VERCEL_ENV = 'preview';
assert.equal(rulesReady(), false);
assert.equal(await memoryReady(present(true)), false);
process.env.VERCEL_ENV = 'production';
assert.equal(await memoryReady(present(false)), false);
assert.equal(rulesReady(), true);
assert.equal(await memoryReady(present(true)), true);
for (const value of ['off', '', 'invalid', 'on']) {
  process.env.COACH_RULES = process.env.COACH_MEMORY = value;
  assert.equal(rulesReady(), value === 'on');
  assert.equal(await memoryReady(present(true)), value === 'on');
}
console.log('Production switches, old schema, preview and local defaults passed');

for (const source of [knowBlock(), originText('나이별 하루 한도')]) {
  assert(source.includes('만 8세 이하 50구'));
  assert(source.includes('만 19~22세 120구'));
}
assert(knowBlock().includes('한도는 채울 목표가 아니다'));
