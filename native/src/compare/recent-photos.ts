import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { getAssetsAsync, getPermissionsAsync, requestPermissionsAsync, type Asset } from 'expo-media-library/legacy';

export type RecentPhoto = Pick<Asset, 'id' | 'uri' | 'filename' | 'creationTime' | 'duration' | 'width' | 'height'>;
type Photos =
  | { status: 'loading' | 'error' }
  | { status: 'permission'; canAsk: boolean }
  | { status: 'ready'; assets: RecentPhoto[] };

export const recentPhotosSupported = Platform.OS === 'ios';

export function useRecentPhotos(active: boolean) {
  const [photos, setPhotos] = useState<Photos>({ status: 'loading' });
  const request = useRef({ id: 0, asking: false });
  const load = useCallback(async (ask = false) => {
    const id = ++request.current.id;
    try {
      const permission = await (ask ? requestPermissionsAsync : getPermissionsAsync)(false, ['video']);
      if (request.current.id !== id) return;
      if (!permission.granted && permission.accessPrivileges !== 'limited') {
        setPhotos({ status: 'permission', canAsk: permission.canAskAgain });
        return;
      }
      // On iOS the unsorted SDK query returns the latest Photos additions first.
      const { assets } = await getAssetsAsync({ mediaType: 'video', first: 24 });
      if (request.current.id !== id) return;
      setPhotos({ status: 'ready', assets: assets.map(({ id, uri, filename, creationTime, duration, width, height }) =>
        ({ id, uri, filename, creationTime, duration, width, height })) });
    } catch {
      if (request.current.id === id) setPhotos({ status: 'error' });
    }
  }, []);

  useEffect(() => {
    if (!active || !recentPhotosSupported) return;
    const ticket = request.current;
    const pending = ticket.id;
    void Promise.resolve().then(() => {
      if (ticket.id === pending && !ticket.asking) return load();
    });
    const sub = AppState.addEventListener('change', state => { if (state === 'active' && !ticket.asking) void load(); });
    return () => { ++ticket.id; sub.remove(); };
  }, [active, load]);

  const requestAccess = async () => {
    if (request.current.asking) return;
    request.current.asking = true;
    setPhotos({ status: 'loading' });
    try {
      await load(true);
    } finally {
      request.current.asking = false;
    }
  };
  return { photos, requestAccess };
}
