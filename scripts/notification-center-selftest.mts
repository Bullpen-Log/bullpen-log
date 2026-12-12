import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
assert.ok(
  existsSync('lib/notification-center.ts'),
  'shared notification contract required'
);
const { parsePrefs, validPrefs, parseRequest, categoryFor } =
  await import('@/lib/notification-center');
const prefs = parsePrefs(null);
assert.equal(prefs.start, '21:30');
assert.equal(prefs.end, '08:00');
assert.equal(prefs.preview, false);
assert.ok(!Object.values(prefs.reminders).some(Boolean));
assert.ok(validPrefs(prefs));
assert.equal(categoryFor('chat'), 'social');
assert.equal(categoryFor('lesson'), 'team');
assert.equal(
  parsePrefs({ ...prefs, muted: ['team:12', 'team:12', 'https://bad.example'] }).muted
    .length,
  1
);
for (const v of [
  { ...prefs, preview: 'true' },
  { ...prefs, start: '25:60' },
  { ...prefs, zone: 'oops' },
  { ...prefs, reminders: {} },
  { ...prefs, modes: {} },
])
  assert.equal(validPrefs(v), false);
const cmd = {
  op: 'change',
  filter: 'all',
  action: 'delete',
  target: 'all',
  before: new Date().toISOString(),
  requestId: 'test-0123456789',
};
assert.deepEqual(parseRequest(cmd), cmd);
for (const v of [
  { ...cmd, target: [] },
  { ...cmd, target: ['x'] },
  { ...cmd, action: 'restore' },
  { ...cmd, requestId: 'x' },
  { ...cmd, before: 'today' },
  { ...cmd, filter: 'trash' },
  { op: 'lookup', ids: [] },
  { op: 'undo', requestId: cmd.requestId, batches: [] },
  { op: 'page', filter: 'all', before: cmd.before },
  { op: 'save', prefs, version: 5 },
  null,
])
  assert.equal(parseRequest(v), null);
console.log('center contract and validation passed');
