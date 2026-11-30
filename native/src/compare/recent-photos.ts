import { useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  addListener, getAssetsAsync, getPermissionsAsync, presentPermissionsPickerAsync, requestPermissionsAsync, type Asset,
} from 'expo-media-library/legacy';

export type RecentPhoto = Pick<Asset, 'id' | 'uri' | 'filename' | 'creationTime' | 'duration' | 'width' | 'height'>;
type Photos =
  | { status: 'loading' | 'error' }
  | { status: 'permission'; canAsk: boolean }
  | { status: 'ready'; assets: RecentPhoto[]; limited: boolean; refreshing: boolean; before?: number; cursor: string; more: 'idle' | 'loading' | 'error' | 'end' };

export const recentPhotosSupported = Platform.OS === 'ios';

export function createPhotoLibrary(publish: (photos: Photos) => void) {
  let generation = 0;
  let state: Photos = { status: 'loading' };
  let before: number | undefined;
  let prompting = false;
  const update = (next: Photos) => { state = next; publish(next); };
  const page = (after?: string) => getAssetsAsync({
    mediaType: 'video', sortBy: [['creationTime', false]], first: 48, after, createdBefore: before,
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
      if (!access.granted && !limited) return update({ status: 'permission', canAsk: access.canAskAgain });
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
    jumpTo(date: Date | null) {
      before = date ? new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() : undefined;
      return refresh(false, true);
    },
    cancel() { ++generation; prompting = false; },
  };
}

export function useRecentPhotos(active: boolean) {
  const [photos, setPhotos] = useState<Photos>({ status: 'loading' });
  const model = useMemo(() => createPhotoLibrary(setPhotos), []);
  useEffect(() => {
    if (!active || !recentPhotosSupported) return;
    void model.refresh();
    const app = AppState.addEventListener('change', state => { if (state === 'active') void model.refresh(); });
    const library = addListener(() => { void model.refresh(); });
    return () => { model.cancel(); app.remove(); library.remove(); };
  }, [active, model]);
  return { photos, ...model };
}
