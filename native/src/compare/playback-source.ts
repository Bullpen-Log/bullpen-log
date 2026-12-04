import { File, Paths } from 'expo-file-system';

// Older Recent Photos imports could save PhotoKit's fragment as part of the extension.
// Only recover files issued by LocalVideo in its UUID-named store.
const legacyMovie = /\/Library\/Application(?:%20| )Support\/bullpen-videos\/([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})\.(mov|mp4|m4v)%23[\da-z%_+=-]+$/i;
const preparing = new Map<string, Promise<string>>();

async function cachedMovie(uri: string, filename: string): Promise<string> {
  const source = new File(uri);
  const size = source.size;
  if (!size || size < 0) throw new Error('missing');
  const movie = new File(Paths.cache, filename);
  if (movie.size === size) return movie.uri;
  const staging = new File(Paths.cache, filename + '.part');
  if (staging.exists) staging.delete();
  try {
    await source.copy(staging);
    if (staging.size !== size) throw new Error('incomplete');
    if (movie.exists) movie.delete();
    await staging.move(movie);
    return movie.uri;
  } catch (error) {
    if (staging.exists) staging.delete();
    throw error;
  }
}

export function compareLocalUri(uri: string): string | Promise<string> {
  const match = uri.startsWith('file://') && legacyMovie.exec(uri);
  if (!match) return uri;
  const active = preparing.get(uri);
  if (active) return active;
  const job = cachedMovie(uri, `compare-original-${match[1]}.${match[2].toLowerCase()}`)
    .finally(() => preparing.delete(uri));
  preparing.set(uri, job);
  return job;
}
