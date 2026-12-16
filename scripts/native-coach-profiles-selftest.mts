import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { COACH_LOCALES } from '@/lib/coach/locale';
import { COACH_IDS } from '@/lib/coach/style';
import { coachAvatar, headerLines } from '~/coach/chat-edges';

const root = new URL('../native/assets/coach/profiles/', import.meta.url);
const view = readFileSync(new URL('../native/src/coach/chat-veil.tsx', import.meta.url), 'utf8');
const expected = new Set<string>();
const hashes = new Set<string>();
for (const locale of COACH_LOCALES) {
  for (const coach of COACH_IDS) {
    const portrait = `${locale}-${coach}`;
    assert.deepEqual(coachAvatar(coach, locale), { kind: 'photo', portrait, strong: false });
    assert.deepEqual(coachAvatar(coach, locale, true), coach === 'kang'
      ? { kind: 'photo', portrait: `${locale}-kang-strong`, strong: true }
      : { kind: 'photo', portrait, strong: false });
    expected.add(portrait);
  }
  expected.add(`${locale}-kang-strong`);
  const header = headerLines({ coach: 'kang', title: 'Session', isDraft: false, main: false, locale, kangStrong: true });
  assert.deepEqual(header.avatar, coachAvatar('kang', locale, true));
  assert.equal(header.secondary, 'Session');
}
assert.deepEqual(coachAvatar(null, 'ja', true), { kind: 'neutral' });
assert.deepEqual(coachAvatar('missing' as never, 'en'), { kind: 'neutral' });
assert.deepEqual(readdirSync(root).sort(), [...expected].map(key => key + '.jpg').sort());
for (const key of expected) {
  assert.ok(view.includes(`require('../../assets/coach/profiles/${key}.jpg')`), `bundled source for ${key}`);
  const jpg = readFileSync(new URL(key + '.jpg', root));
  assert.ok(jpg[0] === 0xff && jpg[1] === 0xd8 && jpg.length > 2_000, key);
  hashes.add(createHash('sha256').update(jpg).digest('hex'));
}
assert.equal(hashes.size, expected.size, 'each portrait has its own image');
console.log('Coach profiles: 12 localized portraits, 3 strong portraits, and neutral fallback passed');
