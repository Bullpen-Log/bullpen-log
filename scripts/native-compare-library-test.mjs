import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function compile(path, mocks) {
  const file = readFileSync(new URL('../native/src/compare/' + path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(file, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const exports = {};
  new Function('require', 'exports', outputText)(key => mocks[key] ?? {}, exports);
  return exports;
}

const asset = n => ({ id: String(n), uri: 'ph://' + n, filename: n + '.mov', creationTime: n, duration: 3, width: 2, height: 1 });
const result = (ids, next = false) => ({ assets: ids.map(asset), endCursor: String(ids.at(-1)), hasNextPage: next });
function library(fetch, permissions = async () => ({ granted: true })) {
  let state;
  const { createPhotoLibrary } = compile('recent-photos.ts', {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-media-library/legacy': { getPermissionsAsync: permissions, requestPermissionsAsync: permissions, getAssetsAsync: fetch },
  });
  return { model: createPhotoLibrary(s => { state = s; }), state: () => state };
}

test('scroll pages use a descending video cursor, deduplicate and stop at the library end', async () => {
  const queries = [];
  const { model, state } = library(async q => {
    queries.push(q);
    return q.after ? result([53, 52, 51]) : result([55, 54, 53], true);
  });
  await model.refresh();
  await Promise.all([model.loadMore(), model.loadMore()]);
  await model.loadMore();
  assert.deepEqual(state().assets.map(a => a.id), ['55','54','53','52','51']);
  assert.equal(queries.length, 2);
  assert.equal(queries[0].mediaType, 'video');
  assert.deepEqual(queries[0].sortBy, [['creationTime', false]]);
  assert.ok(queries[0].first >= 24 && queries[0].first <= 96);
  assert.equal(queries[1].after, '53');
});

test('an older date performs a bounded native query and invalidates a pending page', async () => {
  const queries = [];
  let stale;
  const { model, state } = library(q => {
    queries.push(q);
    if (q.after) return new Promise(resolve => { stale = resolve; });
    return Promise.resolve(q.createdBefore ? result([11, 10]) : result([60, 58], true));
  });
  await model.refresh();
  const pending = model.loadMore();
  await model.jumpTo(new Date(2018, 3, 8, 14));
  assert.equal(queries.at(-1).createdBefore, new Date(2018, 3, 9).getTime());
  assert.equal(queries.at(-1).after, undefined);
  stale(result([57]));
  await pending;
  assert.deepEqual(state().assets.map(a => a.id), ['11','10']);
  await model.jumpTo(null);
  assert.equal(queries.at(-1).createdBefore, undefined);
});

test('access changes clear old results, and a failed page retries at the same cursor', async () => {
  let granted = true, attempts = 0;
  const { model, state } = library(async q => {
    if (!q.after) return result([3], true);
    if (++attempts === 1) throw new Error('read');
    return result([2]);
  }, async () => granted ? { granted: true, accessPrivileges: 'limited' } : { granted: false, accessPrivileges: 'none', canAskAgain: false });
  await model.refresh();
  assert.ok(state().limited);
  await model.loadMore();
  assert.equal(state().more, 'error');
  assert.equal(state().assets.length, 1);
  await model.loadMore();
  assert.equal(state().assets.length, 2);
  granted = false;
  await model.refresh();
  assert.deepEqual(state(), {status:'permission',canAsk:false});
});

function uiRuntime() {
  let slot = 0;
  const state = [];
  const cleanup = [];
  const effects = [];
  const react = {
    useState(initial) {
      const i = slot++;
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    },
    useCallback: fn => fn,
    useEffect(fn, deps) {
      const i = slot++;
      if (effects[i]?.every((d, k) => d === deps[k])) return;
      cleanup[i]?.();
      effects[i] = deps;
      cleanup[i] = fn();
    },
  };
  const jsx = (type, props) => ({ type, props });
  const mocks = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View', FlatList: 'FlatList', Modal: 'Modal', Pressable: 'Pressable', Text: 'Text',
      ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: v => v, absoluteFill: {} } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    '@expo/ui/swift-ui/modifiers': { datePickerStyle: () => ({}) },
    '~/lib/ui': { usePalette: () => ({}), TYPE: {} }, '~/videos/text': { durationText: () => '0:03' },
    '~/compare/ui/workspace-parts': { TextBtn: 'TextBtn', IconBtn: 'IconBtn' },
    '~/compare/ui/photo-movie-preview': { PhotoMoviePreview: 'PhotoMoviePreview' },
  };
  return { mocks, render(fn) { slot = 0; return fn(); }, unmount() { cleanup.forEach(stop => stop?.()); } };
}

function find(node, match) {
  if (!node || typeof node !== 'object') return null;
  if (match(node)) return node;
  const children = Array.isArray(node) ? node : [node.props?.children];
  return children.map(child => find(child, match)).find(Boolean) ?? null;
}

test('real grid cells keep selection separate from playable preview, including when both slots are full', () => {
  const rt = uiRuntime();
  const { PhotoLibraryGrid } = compile('ui/photo-library-grid.tsx', rt.mocks);
  const movie = asset(6);
  const selected = [];
  const props = { width: 320, max: 2, full: true, picked: ['ph://1','ph://2'], busy: false,
    onPick: item => selected.push(item), library: { photos: { status: 'ready', assets: [movie], more: 'end' } } };
  const render = () => rt.render(() => PhotoLibraryGrid(props));
  const cell = () => find(render(), n => n.type === 'FlatList').props.renderItem({ item: movie });
  assert.equal(cell().type, 'Pressable');
  cell().props.onPress();
  assert.deepEqual(selected, []);
  cell().props.onLongPress();
  const preview = find(render(), n => n.type === 'PhotoMoviePreview');
  assert.deepEqual(preview.props.photo, movie);
  assert.deepEqual(selected, []);
  preview.props.onClose();
  assert.equal(find(render(), n => n.type === 'PhotoMoviePreview'), null);
  props.full = false;
  cell().props.onPress();
  assert.deepEqual(selected, [movie]);
});

test('preview resolves only the held Photos asset, plays it with system controls and leaves its file intact', async () => {
  const rt = uiRuntime();
  const reads = [], deleted = [], played = [];
  const uri = 'file:///Photos/DCIM/6.MOV#ticket';
  const { PhotoMoviePreview } = compile('ui/photo-movie-preview.tsx', { ...rt.mocks,
    'expo-media-library': { AssetUriVersion: { CURRENT: 'current' }, Asset: class {
      constructor(id) { this.id = id; } async getUri(opts) { reads.push([this.id,opts.version]); return uri; }
    } },
    'expo-file-system': { Paths: {document: {uri:'file:///app/Documents/'}}, File: class { delete() { deleted.push(true); } } },
    expo: { useEvent: () => ({ status: 'readyToPlay' }) },
    'expo-video': { useVideoPlayer(source, setup) {
      const player = { play: () => played.push(source) }; setup(player); return player;
    }, VideoView:'VideoView' },
  });
  const render = () => rt.render(() => PhotoMoviePreview({photo:asset(6), onClose() {}}));
  render(); await Promise.resolve();
  const clip = find(render(), n => n.type?.name === 'PreviewPlayer');
  assert.equal(clip.props.uri, uri);
  const video = find(clip.type(clip.props), n => n.type === 'VideoView');
  assert.ok(video.props.nativeControls);
  assert.deepEqual(reads,[['ph://6','current']]);
  assert.deepEqual(played,[uri]);
  rt.unmount();
  assert.deepEqual(deleted,[]);
});

test('foreground refresh keeps an open preview mounted while rechecking access', async () => {
  let finish;
  let count = 0;
  const { model, state } = library(async () => result([3, 2]),
    () => ++count === 1 ? Promise.resolve({granted:true}) : new Promise(resolve => { finish = resolve; }));
  await model.refresh();
  const pending = model.refresh();
  assert.equal(state().status, 'ready');
  assert.equal(state().refreshing, true);
  finish({granted:false,canAskAgain:false});
  await pending;
  assert.equal(state().status, 'permission');
});
