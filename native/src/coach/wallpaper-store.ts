/** Files and the selected filename live on this device. Only Apply calls this module's writer. */
export interface WallpaperFiles {
  current(): Promise<string | null>;
  copy(uri: string, name: string): Promise<void>;
  select(name: string | null): Promise<void>;
  remove(name: string): void;
}

// A case-insensitive file system must not fold two account IDs together.
export function wallpaperKey(owner: string) {
  if (!owner || owner.length > 120) return null;
  return owner.split('').map(ch => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('');
}

export const validPhoto = (name: string) => /^photo-[a-z0-9-]+\.(jpg|jpeg|heic|heif|png|webp|avif)$/.test(name);

export async function commitWallpaper(io: WallpaperFiles, source: string | null, next: string, live: () => boolean) {
  if (!live() || !validPhoto(next) || (source !== null && !source.startsWith('file:///'))) throw Error('invalid');
  const old = await io.current();
  if (!live() || old === next) throw Error('stale');
  const discard = (name: string) => {
    try { io.remove(name); } catch { /* Cleanup must not undo a committed selection. */ }
  };
  try {
    if (source) await io.copy(source, next);
    if (!live()) throw Error('stale');
    await io.select(source ? next : null);
  } catch (err) {
    if (source) discard(next);
    throw err;
  }
  if (old && validPhoto(old)) discard(old);
  return source ? next : null;
}

// Only release the temporary picker output passed to this preview, never a library asset or arbitrary file.
export function isPickerCopy(cache: string, uri: string) {
  const canonical = (s: string) => s.replace('file:///private/var/', 'file:///var/');
  const prefix = canonical(cache).replace(/\/?$/, '/') + 'ImagePicker/';
  const path = canonical(uri);
  return path.startsWith(prefix) && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-z0-9]+$/i.test(path.slice(prefix.length));
}
