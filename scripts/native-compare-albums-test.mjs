import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from './native-compare-regress-ui.mts';

const album = { id: 'folder/pen', title: '불펜', folderName: '훈련', type: 'album' };
const favorite = { id: 'smart/favorites', title: '즐겨찾는 항목', type: 'smartAlbum' };
const page = (id, hasNextPage = false) => ({ assets: [{ id }], endCursor: id, hasNextPage });

function fixture() {
  const queries = [], albumQueries = [];
  const api = {
    access: { granted: true, accessPrivileges: 'all' },
    entries: [album, favorite, { ...album }],
    getPage: async query => page(query.after ? 'older' : query.album || 'recent', true),
  };
  const media = {
    getPermissionsAsync: async () => api.access,
    getAlbumsAsync: async options => { albumQueries.push(options); return api.entries; },
    getAssetsAsync: async q => { queries.push(q); return api.getPage(q); },
  };
  let photos;
  const { createPhotoLibrary } = compile('native/src/compare/recent-photos.ts', {
    react: {}, 'react-native': { Platform: { OS: 'ios' } }, 'expo-media-library/legacy': media,
  });
  const model = createPhotoLibrary(s => { photos = s; });
  return { model, api, media, queries, albumQueries, photos: () => photos };
}

test('앨범·폴더·스마트 분류는 열 때 조회하고 날짜와 다음 쪽도 같은 앨범을 사용한다', async () => {
  const f = fixture();
  await f.model.refresh();
  assert.equal(f.albumQueries.length, 0);
  await f.model.loadCollections();
  assert.deepEqual(f.albumQueries, [{ includeSmartAlbums: true }]);
  assert.deepEqual(f.model.collections.items.map(x => [x.id, x.title, x.folderName ?? null]), [
    [album.id, album.title, '훈련'], [favorite.id, favorite.title, null],
  ]);
  await f.model.selectCollection(album);
  await f.model.jumpTo(new Date(2024, 6, 10));
  await f.model.loadMore();
  const last = f.queries.at(-1);
  assert.equal(last.album, album.id);
  assert.equal(last.createdBefore, new Date(2024, 6, 11).getTime());
  assert.equal(last.mediaType, 'video');
  assert.equal(last.after, album.id);
  await f.model.selectCollection(favorite);
  assert.equal(f.queries.at(-1).album, favorite.id);
  assert.equal(f.queries.at(-1).createdBefore, undefined);
  assert.equal(f.queries.at(-1).after, undefined);
  await f.model.selectCollection(null);
  assert.equal(f.queries.at(-1).album, undefined);
});

test('이전 앨범의 늦은 응답은 새 앨범 화면을 바꾸지 못한다', async () => {
  const f = fixture();
  await f.model.refresh();
  await f.model.loadCollections();
  await f.model.selectCollection(album);
  let resolvePage;
  f.api.getPage = q => q.after ? new Promise(resolve => { resolvePage = resolve; }) : page(q.album);
  const pending = f.model.loadMore();
  await f.model.selectCollection(favorite);
  resolvePage(page('stale'));
  await pending;
  assert.deepEqual(f.photos().assets.map(a => a.id), [favorite.id]);
});

test('권한 변경과 사라진 앨범을 처리하며 오래된 앨범 이름을 남기지 않는다', async () => {
  const f = fixture();
  await f.model.refresh();
  await f.model.loadCollections();
  await f.model.selectCollection(album);
  f.api.entries = [favorite];
  await f.model.refresh();
  assert.equal(f.model.collection, null);
  assert.equal(f.queries.at(-1).album, undefined);
  await f.model.selectCollection(favorite);
  f.api.access = { granted: true, accessPrivileges: 'limited' };
  const calls = f.albumQueries.length;
  await f.model.refresh();
  await f.model.loadCollections();
  assert.ok(f.photos().limited);
  assert.equal(f.albumQueries.length, calls);
  assert.equal(f.queries.at(-1).album, undefined);
  assert.deepEqual(f.model.collections.items, []);
  assert.equal(f.model.collection, null);
  f.api.access = { granted: false, accessPrivileges: 'none', canAskAgain: false };
  await f.model.refresh();
  assert.equal(f.photos().status, 'permission');
});

test('권한을 거둔 뒤 도착한 앨범 응답은 무시한다', async () => {
  const f = fixture();
  await f.model.refresh();
  let resolveAlbums;
  f.media.getAlbumsAsync = () => new Promise(resolve => { resolveAlbums = resolve; });
  const loading = f.model.loadCollections();
  await new Promise(resolve => setTimeout(resolve, 0));
  f.api.access = { granted: false, accessPrivileges: 'none', canAskAgain: false };
  await f.model.refresh();
  resolveAlbums([album]);
  await loading;
  assert.deepEqual(f.model.collections.items, []);
});

test('이름이 없는 앨범도 선택할 수 있고 새 이름으로 바뀌면 선택 표시가 갱신된다', async () => {
  const f = fixture();
  f.api.entries = [{ id: album.id, title: null }, { id: null, title: '미완성' }];
  await f.model.refresh();
  await f.model.loadCollections();
  assert.deepEqual(f.model.collections.items.map(a => a.title), ['이름 없는 앨범']);
  await f.model.selectCollection(f.model.collections.items[0]);
  f.api.entries = [album];
  await f.model.loadCollections();
  assert.equal(f.model.collection.title, album.title);
});
