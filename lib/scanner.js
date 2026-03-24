import chalk from 'chalk';
import { ui } from './prompt.js';
import { walk } from './walker.js';
import { isIgnoredFile } from './media-types.js';
import { hashFile, withConcurrency } from './hasher.js';
import { loadCache, saveCache, cacheKey } from './cache.js';

/**
 * Scan source against dest to find content-identical duplicates.
 *
 * Algorithm:
 *   1. Walk dest, build a size → [{ path, hash }] index (hashes cached by path+mtime)
 *   2. Walk source, for each file: size-filter first, then hash to confirm duplicate
 *
 * Returns:
 *   {
 *     duplicates: [{ srcPath, srcSize, destMatch }],
 *     unique:     [{ path, size }],
 *   }
 */
export async function scan(sourcePath, destPath) {
  const cache = await loadCache();
  const schedule = withConcurrency(4);

  // ── Phase 1: index dest ──────────────────────────────────────────────────────
  ui(chalk.bold(`\nIndexing dest: ${destPath} ...\n`));

  const destIndex = new Map(); // size → [{ path, hash }]
  let destCount = 0;

  for await (const file of walk(destPath)) {
    if (isIgnoredFile(file.name)) continue;

    const key = cacheKey(file.path, file.mtimeMs);
    let hash = cache.get(key);

    if (!hash) {
      hash = await schedule(() => hashFile(file.path));
      cache.set(key, hash);
    }

    if (!destIndex.has(file.size)) destIndex.set(file.size, []);
    destIndex.get(file.size).push({ path: file.path, hash });

    destCount++;
    process.stderr.write(`\r  ${destCount} dest files indexed...`);
  }

  process.stderr.write('\r');
  ui(`  ${destCount} files indexed in dest\n`);
  await saveCache(cache);

  // ── Phase 2: compare source ──────────────────────────────────────────────────
  ui(chalk.bold(`Scanning source: ${sourcePath} ...\n`));

  const duplicates = [];
  const unique = [];
  let srcCount = 0;

  for await (const file of walk(sourcePath)) {
    if (isIgnoredFile(file.name)) continue;

    const sizeMatches = destIndex.get(file.size);

    if (!sizeMatches) {
      unique.push({ path: file.path, size: file.size });
    } else {
      const srcHash = await schedule(() => hashFile(file.path));
      const destMatch = sizeMatches.find((d) => d.hash === srcHash);
      if (destMatch) {
        duplicates.push({ srcPath: file.path, srcSize: file.size, destMatch: destMatch.path });
      } else {
        unique.push({ path: file.path, size: file.size });
      }
    }

    srcCount++;
    process.stderr.write(`\r  ${srcCount} source files checked...`);
  }

  process.stderr.write('\r');
  ui(`  ${srcCount} source files checked\n`);

  return { duplicates, unique };
}
