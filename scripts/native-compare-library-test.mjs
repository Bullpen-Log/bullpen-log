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
    useMemo: fn => fn(),
    useDeferredValue: value => value,
    useRef: initial => { const i = slot++; return state[i] ??= { current: initial }; },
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
    'react-native': { View: 'View', FlatList: 'FlatList', SectionList: 'SectionList', TextInput: 'TextInput', Platform: { OS: 'ios' }, Modal: 'Modal', Pressable: 'Pressable', Text: 'Text',
      ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: v => v, absoluteFill: {} } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    '@expo/ui/swift-ui/modifiers': { datePickerStyle: () => ({}) },
    '~/lib/ui': { usePalette: () => ({}), TYPE: {}, SPACE: { side: 16 } }, '~/videos/text': { durationText: () => '0:03' },
    '~/compare/ui/workspace-parts': { TextBtn: 'TextBtn', IconBtn: 'IconBtn' },
    '~/compare/ui/photo-preview-tile': { PhotoPreviewTile: 'PhotoPreviewTile' },
    '~/compare/ui/photo-collection-menu': { PhotoCollectionMenu: 'PhotoCollectionMenu' },
  };
  return { mocks, render(fn) { slot = 0; return fn(); }, unmount() { cleanup.forEach(stop => stop?.()); } };
}

function find(node, match) {
  if (!node || typeof node !== 'object') return null;
  if (match(node)) return node;
  const children = Array.isArray(node) ? node : [node.props?.children];
  return children.map(child => find(child, match)).find(Boolean) ?? null;
}

test('grid fills each row at fractional widths on rotation and keeps partial rows the same size', () => {
  const rt = uiRuntime();
  const { PhotoLibraryGrid } = compile('ui/photo-library-grid.tsx', rt.mocks);
  const movie = asset(6);
  const picks = [];
  const props = { width: 321.5, max: 2, full: true, picked: ['ph://1','ph://2'], busy: false,
    onPick: item => picks.push(item), library: { photos: { status: 'ready', assets: [movie], more: 'end' } } };
  for (const width of [321.5, 873.75, 402]) {
    props.width = width;
    const tree = rt.render(() => PhotoLibraryGrid(props));
    const list = find(tree, n => n.type === 'FlatList');
    const tile = index => list.props.renderItem({item:movie, index});
    const first = tile(0);
    assert.equal(first.type,'PhotoPreviewTile');
    assert.equal(first.props.width, tile(list.props.numColumns).props.width);
    assert.ok(Math.abs(first.props.width * list.props.numColumns + 2 * (list.props.numColumns - 1) - width) < 0.00001);
    first.props.onSelect();
    assert.deepEqual(picks,[]);
  }
  props.full = false;
  const list = find(rt.render(() => PhotoLibraryGrid(props)), n => n.type === 'FlatList');
  list.props.renderItem({item:movie, index:0}).props.onSelect();
  assert.deepEqual(picks,[movie]);
});

test('album menu and scoped empty result stay available without changing the selected videos', () => {
  const rt = uiRuntime(), current = {id:'alpha', title:'연습'};
  let loads = 0;
  const props = { width:390, max:2, full:false, picked: ['ph://6', null], busy:false, onPick:()=>assert.fail('changed slots'),
    library:{ photos:{status:'ready',assets:[],before:new Date(2022,0,2).getTime(),more:'end'}, collection:current,
      collections:{status:'ready',items:[current]},loadCollections(){loads++;} }};
  const { PhotoLibraryGrid } = compile('ui/photo-library-grid.tsx',rt.mocks);
  const render = () => rt.render(() => PhotoLibraryGrid(props));
  const control = find(render(), n => n.props?.accessibilityLabel === '앨범 및 분류' || n.props?.a11y === '앨범 및 분류');
  assert.ok(control);
  control.props.onPress();
  assert.equal(loads,1);
  assert.ok(find(render(),n=>n.type==='PhotoCollectionMenu'));
  const list = find(render(), n=>n.type==='FlatList');
  const words = JSON.stringify(list.props.ListEmptyComponent);
  assert.match(words,/연습/);
  assert.match(words,/2022/);
  assert.deepEqual(props.picked,['ph://6',null]);
});

test('album search includes folders, keeps native IDs, and separates user albums and smart categories', () => {
  const rt = uiRuntime();
  const { photoCollectionSections } = compile('ui/photo-collection-menu.tsx',rt.mocks);
  const items=[
    {id:'one',title:'연습',type:'album',folderName:'팀 / 가을'},
    {id:'two',title:'연습',type:'album',folderName:'팀 / 겨울'},
    {id:'shared-as-album',title:'공유받은 투구',type:'album'},
    {id:'favorite',title:'즐겨찾는 항목',type:'smartAlbum'},
  ];
  const sections=photoCollectionSections(items,'');
  assert.deepEqual(new Set(sections.flatMap(section=>section.data.map(item=>item.id))),new Set(items.map(item=>item.id)));
  assert.equal(sections.find(s=>s.data.some(a=>a.id==='favorite')).data.length,1);
  assert.deepEqual(photoCollectionSections(items,'겨울').flatMap(s=>s.data.map(a=>a.id)),['two']);
  assert.equal(photoCollectionSections(items,'연습').flatMap(s=>s.data).length,2);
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

test('limited Photos offers the two system pickers, and UIKit dismisses the album menu before opening one', () => {
  for (const label of ['시스템 사진 앱에서 선택','파일에서 선택']) {
    const rt = uiRuntime(), events = [];
    const { PhotoCollectionMenu } = compile('ui/photo-collection-menu.tsx', rt.mocks);
    const props = { full: false, busy: false, onClose: () => events.push('closed'),
      onBrowse: () => events.push('photos'), onFiles: () => events.push('files'),
      library: { photos:{status:'ready',limited:true}, collection:null,
        collections:{status:'ready',items:[{id:'hidden',title:'권한 밖 앨범',type:'album'}]} } };
    const render = () => rt.render(() => PhotoCollectionMenu(props));
    const original = render();
    const list = find(original, n=>n.type==='SectionList');
    assert.equal(list.props.sections.length,0);
    assert.ok(find(list.props.ListHeaderComponent,n=>n.props?.label==='사진 접근 관리'));
    assert.equal(find(original,n=>n.type==='TextInput'), null);
    find(list.props.ListHeaderComponent,n=>n.props?.accessibilityLabel===label).props.onPress();
    assert.deepEqual(events,[]);
    const modal = render();
    assert.equal(modal.props.visible, false);
    modal.props.onDismiss();
    assert.deepEqual(events,['closed',label==='파일에서 선택'?'files':'photos']);
  }
});
