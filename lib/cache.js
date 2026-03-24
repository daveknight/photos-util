import { readFile, writeFile } from 'fs/promises';

const CACHE_FILE = '.cache.json';

/** Load the hash cache from disk. Returns an empty Map if not found. */
export async function loadCache() {
  try {
    const raw = await readFile(CACHE_FILE, 'utf8');
    return new Map(Object.entries(JSON.parse(raw)));
  } catch {
    return new Map();
  }
}

/** Persist the hash cache to disk. */
export async function saveCache(cache) {
  await writeFile(
    CACHE_FILE,
    JSON.stringify(Object.fromEntries(cache), null, 2),
    'utf8',
  );
}

/** Build the cache key for a file: path + mtime ensures stale entries are ignored. */
export function cacheKey(filePath, mtimeMs) {
  return `${filePath}:${mtimeMs}`;
}
