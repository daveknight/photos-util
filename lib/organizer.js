import { mkdir, copyFile, rename, access } from 'fs/promises';
import { join, extname, dirname } from 'path';

function pad(n) {
  return String(n).padStart(2, '0');
}

/**
 * Build the destination file path from a resolved date and source path.
 * Format: <destRoot>/YYYY/YYYY-MM/YYYY-MM-DD HH.MM.SS.ext
 */
export function buildDestPath(destRoot, date, srcPath) {
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hour = pad(date.getHours());
  const min = pad(date.getMinutes());
  const sec = pad(date.getSeconds());
  const ext = extname(srcPath).toLowerCase();

  return join(
    destRoot,
    String(year),
    `${year}-${month}`,
    `${year}-${month}-${day} ${hour}.${min}.${sec}${ext}`,
  );
}

async function fileExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * If destPath already exists, increment a counter suffix until a free slot is found.
 * e.g. "2024-07-04 14.32.10.jpg" → "2024-07-04 14.32.10-1.jpg"
 */
export async function resolveCollision(destPath) {
  if (!(await fileExists(destPath))) return destPath;

  const ext = extname(destPath);
  const base = destPath.slice(0, -ext.length);
  let counter = 1;
  while (true) {
    const candidate = `${base}-${counter}${ext}`;
    if (!(await fileExists(candidate))) return candidate;
    counter++;
  }
}

/**
 * Execute a single copy or move operation.
 * Returns the final destination path (after collision resolution).
 */
export async function executeOperation({ srcPath, destPath, action }) {
  await mkdir(dirname(destPath), { recursive: true });
  const finalDest = await resolveCollision(destPath);

  if (action === 'move') {
    await rename(srcPath, finalDest);
  } else {
    await copyFile(srcPath, finalDest);
  }

  return finalDest;
}
