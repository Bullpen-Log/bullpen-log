import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { categories, reminders, parsePrefs } from '@/lib/notification-center';
const source = readFileSync('native/src/notifications/settings.tsx', 'utf8');
const {
  applySettingsEdit,
  extraSections,
  pauseHours,
  pauseEnd,
  deliveryGroups,
  reminderGroups,
  groupMode,
  groupFor,
  pausedUntil,
} = await import('../native/src/notifications/settings-model.ts');
assert.deepEqual(extraSections, ['delivery', 'reminders', 'sound', 'device']);
assert.deepEqual(reminderGroups.activity, [
  'checkin',
  'training',
  'pitch',
  'care',
  'weekly',
  'best',
]);
assert.deepEqual(reminderGroups.team, ['deadline']);
assert.deepEqual(pauseHours, [1, 8, 24, 168]);
for (const hours of pauseHours)
  assert.equal(Date.parse(pauseEnd(hours, 1000)), 1000 + hours * 3600000);
assert.match(source, /showAppMenu/);
assert.match(source, /reminderGroups.activity.map/);
assert.deepEqual(Object.values(deliveryGroups).flat().sort(), [...categories].sort());
assert.deepEqual(Object.values(reminderGroups).flat().sort(), [...reminders].sort());
const prefs = parsePrefs({ modes: { team: 'off', social: 'inbox', coach: 'off' } });
const original = JSON.stringify(prefs);
assert.equal(groupMode(prefs.modes, 'community'), 'mixed');
assert.equal(groupMode(prefs.modes, 'activity'), 'push');
assert.equal(groupMode(prefs.modes, 'coach'), 'off');
assert.equal(JSON.stringify(prefs), original);
for (const key of categories)
  assert.ok((deliveryGroups[groupFor(key)] as readonly string[]).includes(key));
// Two handlers can run before React renders either update. Merge into the latest draft.
const first = applySettingsEdit(prefs, {
  reminders: { checkin: true },
  modes: { team: 'push' },
  muted: (ids) => [...ids, 'team:first'],
});
const second = applySettingsEdit(first, {
  reminders: { training: true },
  modes: { social: 'off' },
  muted: (ids) => [...ids, 'post:second'],
});
assert.deepEqual(second.reminders, {
  ...prefs.reminders,
  checkin: true,
  training: true,
});
assert.deepEqual(second.modes, { ...prefs.modes, team: 'push', social: 'off' });
assert.deepEqual(second.muted, ['team:first', 'post:second']);
assert.equal(JSON.stringify(prefs), original);
assert.equal(first.reminders.training, false);
assert.equal(first.modes.social, 'inbox');
assert.deepEqual(first.muted, ['team:first']);
assert.doesNotMatch(source, /\.\.\.draft\.(reminders|modes)|toggleMuted\(prefs\.muted/);
const now = Date.parse('2026-12-21T09:00:00Z');
assert.equal(pausedUntil(null, now), null);
assert.equal(pausedUntil(new Date(now).toISOString(), now), null);
assert.equal(pausedUntil(new Date(now + 1).toISOString(), now)?.getTime(), now + 1);
const update = source.slice(
  source.indexOf('const update ='),
  source.indexOf('const saving =')
);
assert.match(
  update,
  /if \(guard.current\) return;/,
  'Reject any edit queued while save is pending'
);
const quietActions = source
  .slice(source.indexOf("page === 'quiet'"), source.indexOf("page === 'reminders'"))
  .split('<SettingAction')
  .slice(1);
assert.equal(quietActions.length, 1);
for (const action of quietActions)
  assert.match(
    action.split('/>')[0],
    /disabled=\{busy\}/,
    'Disable changing zone during save'
  );
assert.match(source, /disabled=\{busy \|\| locked\}/);
console.log(
  'Settings: inline reminders, pause times, grouped delivery, mixed modes and pending save checks passed'
);
