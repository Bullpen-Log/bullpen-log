import { useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  addListener, getAlbumsAsync, getAssetsAsync, getPermissionsAsync, presentPermissionsPickerAsync, requestPermissionsAsync, type Album, type Asset,
} from 'expo-media-library/legacy';

export type RecentPhoto = Pick<Asset, 'id' | 'uri' | 'filename' | 'creationTime' | 'duration' | 'width' | 'height'>;
// PhotoKit also returns the containing folder's localized name on iOS.
export type PhotoCollection = Pick<Album, 'id' | 'title' | 'type'> & { folderName?: string };
type Collections = { status: 'idle' | 'loading' | 'ready' | 'error'; items: PhotoCollection[] };
const EMPTY_COLLECTIONS: Collections = { status: 'idle', items: [] };
type Photos =
  | { status: 'loading' | 'error' }
  | { status: 'permission'; canAsk: boolean }
  | { status: 'ready'; assets: RecentPhoto[]; limited: boolean; refreshing: boolean; before?: number; cursor: string; more: 'idle' | 'loading' | 'error' | 'end' };

export const recentPhotosSupported = Platform.OS === 'ios';

export function createPhotoLibrary(publish: (photos: Photos) => void, publishCollections?: (value: Collections) => void) {
  let generation = 0;
  let state: Photos = { status: 'loading' };
  let before: number | undefined;
  let prompting = false;
  let collection: PhotoCollection | null = null;
  let collections = EMPTY_COLLECTIONS;
  let albumGeneration = 0;
  let albumRequest: Promise<PhotoCollection[] | null> | null = null;
  let fullAccess = false;
  const showCollections = (next: Collections) => { collections = next; publishCollections?.(next); };
  function clearCollections() {
    ++albumGeneration;
    albumRequest = null;
    if (collection) before = undefined;
    collection = null;
    if (collections !== EMPTY_COLLECTIONS) showCollections(EMPTY_COLLECTIONS);
  }

  function readCollections() {
    if (albumRequest) return albumRequest;
    const token = ++albumGeneration;
    showCollections({ status: 'loading', items: collections.items });
    albumRequest = getAlbumsAsync({ includeSmartAlbums: true }).then(albums => {
      if (token !== albumGeneration) return null;
      const byId = new Map<string, PhotoCollection>();
      for (const album of albums as PhotoCollection[]) {
        if (!album?.id || byId.has(album.id)) continue;
        byId.set(album.id, { id: album.id, title: album.title?.trim() || '이름 없는 앨범', type: album.type, folderName: album.folderName || undefined });
      }
      const items = [...byId.values()];
      if (collection && byId.has(collection.id)) collection = byId.get(collection.id)!;
      showCollections({ status: 'ready', items });
      return items;
    }).catch(() => {
      if (token === albumGeneration) showCollections({ status: 'error', items: [] });
      return null;
    }).finally(() => {
      if (token === albumGeneration) albumRequest = null;
    });
    return albumRequest;
  }

  const update = (next: Photos) => { state = next; publish(next); };
  const page = (after?: string) => getAssetsAsync({
    mediaType: 'video', sortBy: [['creationTime', false]], first: 48, after, createdBefore: before, album: collection?.id,
  });
  async function refresh(ask = false, resetPosition = false) {
    if (prompting) return;
    const token = ++generation;
    prompting = ask;
    if (state.status === 'ready' && !resetPosition) update({ ...state, refreshing: true });
    else update({ status: 'loading' });
    try {
      const access = await (ask ? requestPermissionsAsync : getPermissionsAsync)(false, ['video']);
      if (token !== generation) return;
      const limited = access.accessPrivileges === 'limited';
      fullAccess = access.granted && !limited;
      if (!fullAccess) clearCollections();
      if (!access.granted && !limited) return update({ status: 'permission', canAsk: access.canAskAgain });
      if (fullAccess && !resetPosition && collections.status !== 'idle') {
        const current = await readCollections();
        if (token !== generation) return;
        if (collection && !current) return update({ status: 'error' });
        if (collection && current) {
          collection = current.find(item => item.id === collection?.id) ?? null;
          if (!collection) before = undefined;
        }
      }
      const next = await page();
      if (token !== generation) return;
      update({ status: 'ready', assets: next.assets, limited, refreshing: false, before, cursor: next.endCursor,
        more: next.hasNextPage && next.endCursor ? 'idle' : 'end' });
    } catch {
      if (token === generation) update({ status: 'error' });
    } finally {
      if (token === generation) prompting = false;
    }
  }

  async function loadMore() {
    const current = state;
    if (current.status !== 'ready' || current.refreshing || (current.more !== 'idle' && current.more !== 'error')) return;
    const token = generation;
    update({ ...current, more: 'loading' });
    try {
      const next = await page(current.cursor);
      if (token !== generation) return;
      const seen = new Set(current.assets.map(asset => asset.id));
      const assets = current.assets.concat(next.assets.filter(asset => !seen.has(asset.id)));
      update({ ...current, assets, cursor: next.endCursor,
        more: next.hasNextPage && next.endCursor && next.endCursor !== current.cursor ? 'idle' : 'end' });
    } catch {
      if (token === generation) update({ ...current, more: 'error' });
    }
  }

  async function manageAccess() {
    if (prompting) return;
    const token = generation;
    prompting = true;
    try { await presentPermissionsPickerAsync(['video']); }
    catch { /* Re-read the current access even if the picker cannot open. */ }
    finally {
      if (token === generation) {
        prompting = false;
        await refresh();
      }
    }
  }

  return {
    refresh, loadMore, manageAccess,
    get collections() { return collections; },
    get collection() { return collection; },
    async loadCollections() {
      if (!fullAccess || state.status !== 'ready') return;
      const items = await readCollections();
      if (items && collection && !items.some(item => item.id === collection?.id)) {
        collection = null;
        before = undefined;
        await refresh(false, true);
      }
    },
    selectCollection(next: PhotoCollection | null) {
      if (prompting || (next && (!fullAccess || !collections.items.some(item => item.id === next.id)))) return;
      collection = next;
      before = undefined;
      return refresh(false, true);
    },
    jumpTo(date: Date | null) {
      before = date ? new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() : undefined;
      return refresh(false, true);
    },
    cancel() { ++generation; ++albumGeneration; albumRequest = null; prompting = false; fullAccess = false; },
  };
}

export function useRecentPhotos(active: boolean) {
  const [photos, setPhotos] = useState<Photos>({ status: 'loading' });
  const [collections, setCollections] = useState<Collections>(EMPTY_COLLECTIONS);
  const model = useMemo(() => createPhotoLibrary(setPhotos, setCollections), []);
  useEffect(() => {
    if (!active || !recentPhotosSupported) return;
    void model.refresh();
    const app = AppState.addEventListener('change', state => { if (state === 'active') void model.refresh(); });
    const library = addListener(() => { void model.refresh(); });
    return () => { model.cancel(); app.remove(); library.remove(); };
  }, [active, model]);
  return { ...model, photos, collections };
}
