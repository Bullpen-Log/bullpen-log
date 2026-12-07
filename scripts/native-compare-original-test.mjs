import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function appModule(file, mocks) {
  const source = readFileSync(new URL('../native/src/' + file, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const exports = {};
  new Function('require', 'exports', js)(name => mocks[name] ?? {}, exports);
  return exports;
}

const pickerUri = 'file:///cache/ImagePicker/selected.mov';
const originalUri = 'file:///Photos/DCIM/IMG_1234.MOV';
const photoUri = 'ph://recording/L0/001';
const recent = { uri: photoUri, filename: 'IMG_1234.MOV', creationTime: 1, duration: 5, width: 3840, height: 2160 };

function importer({ photoResult = originalUri, assetId = 'recording/L0/001', bytes = 2048, rawPicker, os = 'ios' } = {}) {
  const reads = [], copies = [], releases = [], deleted = [], pickerOptions = [];
  const pick = async opts => {
    pickerOptions.push(opts);
    return { assets: [{ uri: pickerUri, assetId, duration: 2000, width: 320, height: 180 }] };
  };
  const store = appModule('compare/store.ts', {
    'react-native': { Platform: { OS: os } },
    'expo-modules-core': { requireOptionalNativeModule: () => rawPicker },
    'expo-image-picker': {
      VideoExportPreset: { Passthrough: 0 }, UIImagePickerControllerQualityType: { High: 0 },
      requestCameraPermissionsAsync: async () => ({ granted: true }),
      launchImageLibraryAsync: pick, launchCameraAsync: pick,
    },
    'expo-media-library': {
      AssetUriVersion: { ORIGINAL: 'original' },
      Asset: class {
        constructor(uri) { this.uri = uri; }
        async getUri({ version }) {
          reads.push([this.uri, version]);
          if (photoResult instanceof Error) throw photoResult;
          return photoResult;
        }
      },
    },
    'expo-file-system': { Paths: { document: { uri: 'file:///var/test/Documents/' } }, File: class {
      constructor(uri) { this.uri = uri; }
      delete() { deleted.push(this.uri); }
      get size() { return bytes; }
      static async pickFileAsync() { return { result: { uri: 'file:///Inbox/exact.m4v', name: 'exact.m4v' } }; }
    } },
    '~/pitch/attach': {
      PICK_ORIGINAL: { mediaTypes: ['videos'], preferredAssetRepresentationMode: 'current', quality: 1 },
      dropPickerTemp: uri => releases.push(uri), readVideoFacts: async () => ({ durationSec: 9 }),
      saveToPhone: async uri => { copies.push(uri); return 'local-id'; },
    },
    '@/lib/phone-video-path': { phoneVideoPath: (owner, id) => owner + '/' + id },
    '~/compare/fs': { compareFs: () => ({}) },
    '~/compare/storage': { createStorage: () => ({ recent: async () => [], references: async () => [] }) },
    '~/compare/note-drafts': { createDraftStore: () => ({}) },
    '~/compare/timing': { normalizeFacts: facts => facts },
  });
  store.setCompareOwner('owner');
  return { store, copies, reads, releases, deleted, pickerOptions };
}

test('system Photos copies the unmodified asset and releases only its picker copy', async () => {
  const { store, copies, reads, releases, pickerOptions } = importer();
  const result = await store.importForCompare('photos', false, 'picker');
  assert.equal(result.error, null);
  assert.deepEqual(copies, [originalUri]);
  assert.deepEqual(reads, [[photoUri, 'original']]);
  assert.deepEqual(releases, [pickerUri]);
  assert.equal(result.sources[0].facts.durationSec, 9);
  assert.equal(pickerOptions[0].videoExportPreset, 0);
  assert.equal(pickerOptions[0].shouldDownloadFromNetwork, true);
});

test('iOS single Photos picker copies the PhotoKit video resource directly, even when Photos would render its slow motion edit', async () => {
  const raw = { uri: 'file:///tmp/intake-original/raw.MOV', name: 'Slow motion.MOV' };
  const { store, copies, reads, deleted, pickerOptions } = importer({ rawPicker: { pick: async () => raw } });
  const result = await store.importForCompare('photos', false, 'original');
  assert.equal(result.error, null);
  assert.deepEqual(copies, [raw.uri]);
  assert.equal(result.sources[0].label, raw.name);
  assert.deepEqual(reads, []);
  assert.deepEqual(deleted, [raw.uri]);
  assert.deepEqual(pickerOptions, []);
});

test('recent Photos resolves a full original file and does not dispose of it', async () => {
  const { store, copies, reads, releases } = importer();
  assert.equal((await store.importRecentForCompare([recent], 'recent')).error, null);
  assert.deepEqual(reads, [[photoUri, 'original']]);
  assert.deepEqual(copies, [originalUri]);
  assert.deepEqual(releases, []);
});

test('PhotoKit URL metadata stays out of the stored movie extension while encoded filename characters survive', async () => {
  const file = 'file:///Photos/DCIM/capture%23one.MP4';
  for (const suffix of ['#YnBsaXN0', '?v=2#YnBsaXN0']) {
    const { store, copies } = importer({ photoResult: file + suffix });
    assert.equal((await store.importRecentForCompare([recent], 'recent')).error, null);
    assert.deepEqual(copies, [file]);
  }
});

test('comparison playback recovers legacy PhotoKit filenames without changing the stored movie', async () => {
  const id = '12345678-1234-4234-8234-123456789ABC';
  const store = 'file:///var/data/Library/Application%20Support/bullpen-videos/';
  const normal = store + id + '.mov';
  const legacy = store + id + '.mov%23ynbsaxn0mda';
  const cache = 'file:///var/data/Library/Caches';
  const bytes = new Map([[legacy, 'exact original'], [normal, 'ordinary']]);
  const copies = [];
  class File {
    constructor(...parts) { this.uri = parts.join('/'); }
    get exists() { return bytes.has(this.uri); }
    get size() { return bytes.get(this.uri)?.length ?? 0; }
    delete() { bytes.delete(this.uri); }
    async copy(dest) { copies.push(this.uri); bytes.set(dest.uri, bytes.get(this.uri)); }
    async move(dest) { bytes.set(dest.uri, bytes.get(this.uri)); bytes.delete(this.uri); this.uri = dest.uri; }
  }
  const { compareLocalUri } = appModule('compare/playback-source.ts', { 'expo-file-system': { File, Paths: { cache } } });
  for (const ordinary of [normal, 'https://example.invalid/clip.mov%23metadata', legacy.replace('bullpen-videos/', 'Documents/')]) {
    assert.equal(await compareLocalUri(ordinary), ordinary);
  }
  assert.deepEqual(copies, []);
  const [a, b] = await Promise.all([compareLocalUri(legacy), compareLocalUri(legacy)]);
  assert.ok(a.startsWith(cache + '/') && a.endsWith('.mov'));
  assert.equal(a, b);
  assert.equal(await compareLocalUri(legacy), a);
  assert.equal(bytes.get(a), 'exact original');
  assert.equal(bytes.get(legacy), 'exact original');
  assert.deepEqual(copies, [legacy]);
});

test('missing original and an SDK-rendered slow motion composition cannot become a session source', async () => {
  for (const options of [{ photoResult: new Error('iCloud offline') }, { assetId: null },
    { photoResult: 'file:///tmp/MediaLibraryUriExtractorDirectory/slowMoVideo-id.mov' },
    { photoResult: '' }, { bytes: 0 }]) {
    const { store, copies } = importer(options);
    assert.deepEqual(await store.importForCompare('photos', false, 'picker'), { sources: [], error: 'original' });
    assert.deepEqual(copies, []);
  }
});

test('only the SDK export inside this app’s temporary directory is removed', async () => {
  const suffix = '/tmp/MediaLibraryUriExtractorDirectory/slowMoVideo-12345678-1234-1234-abcd-1234567890ab.mov';
  for (const root of ['file:///private/var/test', 'file:///private/var/other']) {
    const uri = root + suffix;
    const { store, deleted } = importer({ photoResult: uri });
    assert.equal((await store.importRecentForCompare([recent], 'recent')).error, 'original');
    assert.deepEqual(deleted, root.endsWith('/test') ? [uri] : []);
  }
});

test('camera and Files retain the selected bytes without a Photos lookup', async () => {
  const { store, copies, reads, pickerOptions } = importer();
  await store.importForCompare('camera', false, 'camera');
  await store.importForCompare('files', false, 'files');
  assert.deepEqual(copies, [pickerUri, 'file:///Inbox/exact.m4v']);
  assert.deepEqual(reads, []);
  assert.equal(pickerOptions[0].videoQuality, 0);
  assert.equal(pickerOptions[0].videoExportPreset, 0);
  assert.equal(pickerOptions[0].allowsEditing, false);
});

test('Android retains the system picker byte copy without requiring an iOS asset identifier', async () => {
  const { store, copies, reads } = importer({ os: 'android', assetId: null });
  assert.equal((await store.importForCompare('photos', true, 'picker')).error, null);
  assert.deepEqual(reads, []);
  assert.deepEqual(copies, [pickerUri]);
});

test('iOS restores the destination orientation after leaving comparison and cancels a superseded lock', () => {
  /* 가로로 보던 비교에서 나갈 때 — 넘김이 끝난 뒤에 돌린다(넘기는 중에 돌리면 나가는 화면 그림이 남는다) */
  let path = '/pitch/compare';
  const applied = [];
  const quiet = new Set();
  const effects = [];
  let hook = 0;
  let previousPath;
  const jsx = (type, props) => ({ type, props });
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useRef: initial => (previousPath ??= { current: initial }),
      useEffect(fn, deps) {
        const index = hook++;
        const prior = effects[index];
        if (prior && deps.every((value, i) => value === prior.deps[i])) return;
        prior?.cleanup?.();
        effects[index] = { deps, cleanup: fn() };
      },
    },
    'react-native': { Platform: { OS: 'ios' }, Appearance: { setColorScheme() {} }, Dimensions: { get: () => ({ width: 874, height: 402 }) } },
    'expo-router': { router: { push() {} }, Stack: { Screen: 'screen' }, usePathname: () => path },
    'expo-splash-screen': { preventAutoHideAsync() {} },
    'expo-screen-orientation': { OrientationLock: { DEFAULT: 0, LANDSCAPE: 5, PORTRAIT_UP: 3 },
      lockAsync: async orientation => { applied.push(orientation); } },
    '~/shell/release': { useRelease() {}, useReleaseDecided: () => false },
    '~/shell/transition': { whenStill(fn) { quiet.add(fn); return () => quiet.delete(fn); } },
    '~/lib/ui': { useTheme: () => 'light' }, '~/shell/app-update': { useAppUpdateOnReturn() {} },
    '~/lib/prefs': { usePrefs: () => ({ theme: 'system' }), prefsReady: Promise.resolve(), currentPrefs: () => ({ theme: 'system' }) },
    '../../modules/bullpen-native': { BullpenNative: {} }, '~/shell/intro': { hideSplashUnlessIntro() {} },
    '~/coach/dock': { CoachDock: 'dock', useDockStack: () => [] },
  };
  const render = appModule('app/_layout.tsx', mocks).default;
  const visit = next => { hook = 0; path = next; render(); };
  visit('/pitch/compare');
  visit('/pitch-reading');
  assert.deepEqual(applied, [0]);
  assert.equal(quiet.size, 1);
  visit('/pitch/compare');
  assert.equal(quiet.size, 0);
  visit('/my-videos/view');
  assert.deepEqual(applied, [0, 0]);
  for (const apply of quiet) apply();
  visit('/pitch-reading');
  assert.deepEqual(applied, [0, 0, 3, 5]);
});

test('iOS keeps the comparison orientation while AI Coach is open over it (2026-12-06)', () => {
  let path = '/pitch/compare';
  let stack = [{ name: 'index', key: 'i' }, { name: 'pitch/compare', key: 'c' }];
  const applied = [];
  const effects = [];
  let hook = 0;
  let previousPath;
  const jsx = (type, props) => ({ type, props });
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useRef: initial => (previousPath ??= { current: initial }),
      useEffect(fn, deps) {
        const index = hook++;
        const prior = effects[index];
        if (prior && deps.every((value, i) => value === prior.deps[i])) return;
        prior?.cleanup?.();
        effects[index] = { deps, cleanup: fn() };
      },
    },
    'react-native': { Platform: { OS: 'ios' }, Appearance: { setColorScheme() {} }, Dimensions: { get: () => ({ width: 402, height: 874 }) } },
    'expo-router': { router: { push() {} }, Stack: { Screen: 'screen' }, usePathname: () => path },
    'expo-splash-screen': { preventAutoHideAsync() {} },
    'expo-screen-orientation': { OrientationLock: { DEFAULT: 0, LANDSCAPE: 5, PORTRAIT_UP: 3 },
      lockAsync: async orientation => { applied.push(orientation); } },
    '~/shell/release': { useRelease() {}, useReleaseDecided: () => false },
    '~/shell/transition': { whenStill(fn) { fn(); return () => {}; } },
    '~/lib/ui': { useTheme: () => 'light' }, '~/shell/app-update': { useAppUpdateOnReturn() {} },
    '~/lib/prefs': { usePrefs: () => ({ theme: 'system' }), prefsReady: Promise.resolve(), currentPrefs: () => ({ theme: 'system' }) },
    '../../modules/bullpen-native': { BullpenNative: {} }, '~/shell/intro': { hideSplashUnlessIntro() {} },
    '~/coach/dock': { CoachDock: 'dock', useDockStack: () => stack },
  };
  const render = appModule('app/_layout.tsx', mocks).default;
  const visit = (next, routes) => { hook = 0; path = next; stack = routes; render(); };
  const compare = [{ name: 'index', key: 'i' }, { name: 'pitch/compare', key: 'c' }];
  visit('/pitch/compare', compare);
  assert.deepEqual(applied, [0]);
  /* 코치 대화 · 그 위 코치 설정 — 세로로 잠그지 않는다 */
  visit('/coach-chat', [...compare, { name: 'coach-chat', key: 'k' }]);
  visit('/coach-settings', [...compare, { name: 'coach-chat', key: 'k' }, { name: 'coach-settings', key: 's' }]);
  visit('/pitch/compare', compare);
  assert.deepEqual(applied, [0]);
  /* 홈 위 코치는 예전처럼 세로 */
  visit('/coach-chat', [{ name: 'index', key: 'i' }, { name: 'coach-chat', key: 'k2' }]);
  assert.deepEqual(applied, [0, 3]);
});

test('iOS locks portrait right away when leaving comparison that was already upright (2026-12-07 R3)', () => {
  /* 세로로 보던 비교에서 나갈 때는 돌 일이 없어 넘김을 기다리지 않는다 — 넘김 뒤에 잠그면 막 돌아온 하단바의 누름이 사라졌다 */
  let path = '/pitch/compare';
  const applied = [];
  const quiet = new Set();
  const effects = [];
  let hook = 0;
  let previousPath;
  const jsx = (type, props) => ({ type, props });
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useRef: initial => (previousPath ??= { current: initial }),
      useEffect(fn, deps) {
        const index = hook++;
        const prior = effects[index];
        if (prior && deps.every((value, i) => value === prior.deps[i])) return;
        prior?.cleanup?.();
        effects[index] = { deps, cleanup: fn() };
      },
    },
    'react-native': { Platform: { OS: 'ios' }, Appearance: { setColorScheme() {} }, Dimensions: { get: () => ({ width: 402, height: 874 }) } },
    'expo-router': { router: { push() {} }, Stack: { Screen: 'screen' }, usePathname: () => path },
    'expo-splash-screen': { preventAutoHideAsync() {} },
    'expo-screen-orientation': { OrientationLock: { DEFAULT: 0, LANDSCAPE: 5, PORTRAIT_UP: 3 },
      lockAsync: async orientation => { applied.push(orientation); } },
    '~/shell/release': { useRelease() {}, useReleaseDecided: () => false },
    '~/shell/transition': { whenStill(fn) { quiet.add(fn); return () => quiet.delete(fn); } },
    '~/lib/ui': { useTheme: () => 'light' }, '~/shell/app-update': { useAppUpdateOnReturn() {} },
    '~/lib/prefs': { usePrefs: () => ({ theme: 'system' }), prefsReady: Promise.resolve(), currentPrefs: () => ({ theme: 'system' }) },
    '../../modules/bullpen-native': { BullpenNative: {} }, '~/shell/intro': { hideSplashUnlessIntro() {} },
    '~/coach/dock': { CoachDock: 'dock', useDockStack: () => [] },
  };
  const render = appModule('app/_layout.tsx', mocks).default;
  const visit = next => { hook = 0; path = next; render(); };
  visit('/pitch/compare');
  visit('/today');
  assert.deepEqual(applied, [0, 3]);
  assert.equal(quiet.size, 0);
});
