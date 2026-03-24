import { readdir, stat } from 'fs/promises';
import { join } from 'path';
import { SKIP_DIRS } from './media-types.js';

/**
 * Recursively walk a directory, yielding all files.
 * Skips known system directories (SKIP_DIRS) but passes all files through
 * so callers can apply their own ignore logic.
 *
 * Yields: { path, name, size, birthtime, mtimeMs }
 */
export async function* walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    process.stderr.write(`  Warning: cannot read directory ${dir} — ${err.message}\n`);
    return;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      yield* walk(join(dir, entry.name));
    } else if (entry.isFile()) {
      const fullPath = join(dir, entry.name);
      const stats = await stat(fullPath);
      yield {
        path: fullPath,
        name: entry.name,
        size: stats.size,
        birthtime: stats.birthtime,
        mtimeMs: stats.mtimeMs,
      };
    }
  }
}
