import assert from 'node:assert/strict';
import { wallpaperLabels } from '../native/src/coach/i18n-wallpaper.ts';
import { isPickerCopy, wallpaperKey, commitWallpaper, type WallpaperFiles } from '../native/src/coach/wallpaper-store.ts';

const alice = wallpaperKey('alice');
assert.ok(alice && !alice.includes('/'));
assert.notEqual(wallpaperKey('a/b'), wallpaperKey('a_b'));
assert.notEqual(wallpaperKey('A'), wallpaperKey('a'));
assert.equal(wallpaperKey(''), null);
const old = 'photo-1.jpg';
const next = 'photo-2.jpg';
async function exercise(mode: 'ok' | 'copy' | 'save' | 'logout' | 'cleanup' | 'default' | 'remote') {
  let current: string | null = old;
  const files = new Set([old]);
  let live = true;
  const io: WallpaperFiles = {
    current: async () => current,
    copy: async (_, name) => {
      files.add(name);
      if (mode === 'copy') throw Error('disk');
      if (mode === 'logout') live = false;
    },
    select: async name => {
      if (mode === 'save') throw Error('storage');
      current = name;
    },
    remove: name => {
      if (mode === 'cleanup') throw Error('busy');
      files.delete(name);
    },
  };
  const work = commitWallpaper(io, mode === 'default' ? null : mode === 'remote' ? 'https://example.org/photo' : 'file:///picker/asset.jpg', next, () => live);
  if (['copy','save','logout','remote'].includes(mode)) {
    await assert.rejects(work);
    assert.equal(current, old);
    assert.deepEqual([...files], [old]);
  } else {
    await work;
    assert.equal(current, mode === 'default' ? null : next);
    assert.equal(files.has(old), mode === 'cleanup');
    assert.equal(files.has(next), mode !== 'default');
  }
}
for (const mode of ['ok','copy','save','logout','cleanup','default','remote'] as const) await exercise(mode);
console.log('Wallpaper scope + 7 storage paths passed');

const cache = 'file:///var/app/Library/Caches/';
const asset = 'ImagePicker/6D663B59-AECC-4EFF-9E7D-DC808B908A68.jpg';
assert.ok(isPickerCopy(cache, cache + asset));
assert.ok(isPickerCopy(cache, cache.replace('/var/', '/private/var/') + asset));
for (const path of [asset.replace('Picker/', 'Picker/../'), asset.replace('Picker/', 'Picker/%2f'), '../Documents/' + asset, 'other/' + asset, 'ImagePicker/keep.jpg']) {
  assert.ok(!isPickerCopy(cache, cache + path));
}
console.log('Picker cleanup constrained to local picker outputs');

for (const copy of [wallpaperLabels.en, wallpaperLabels.ja]) {
  assert.deepEqual(Object.keys(copy).sort(), Object.keys(wallpaperLabels.ko).sort());
  assert.ok(Object.values(copy).every(line => !!line.trim() && !/[가-힣]/.test(line)));
}
assert.ok(Object.values(wallpaperLabels.ko).every(line => !/요[.!]/.test(line)));
console.log('Wallpaper locale contracts passed');
