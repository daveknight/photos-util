import { stat, mkdir, writeFile } from 'fs/promises';
import { resolve, relative, basename } from 'path';
import chalk from 'chalk';
import { getArg, makeTimestamp } from './args.js';
import { ui } from './prompt.js';
import { walk } from './walker.js';
import { isIgnoredFile } from './media-types.js';
import { getExifDate } from './metadata.js';
import { parseDateFromFilename } from './filename-parser.js';

function formatDate(d) {
  if (!d) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function isValidDate(d) {
  if (!d || !(d instanceof Date) || isNaN(d)) return false;
  const year = d.getFullYear();
  return year >= 1990 && year <= new Date().getFullYear() + 2;
}

export async function cmdInfo(args) {
  const sourceArg = getArg(args, '--source');

  if (!sourceArg) {
    process.stderr.write('Usage: photos-util.js info --source <path>\n');
    process.exit(1);
  }

  const sourcePath = resolve(sourceArg);

  try { await stat(sourcePath); } catch {
    process.stderr.write(`Error: --source does not exist: ${sourcePath}\n`);
    process.exit(1);
  }

  ui(chalk.bold(`\nScanning ${sourcePath} ...\n`));

  const files = [];
  let ignoredCount = 0;

  for await (const file of walk(sourcePath)) {
    if (isIgnoredFile(file.name)) { ignoredCount++; continue; }
    files.push(file);
    process.stderr.write(`\r  ${files.length} files scanned...`);
  }

  process.stderr.write('\r');

  // ── Build report ─────────────────────────────────────────────────────────────
  const lines = [];
  lines.push(`# Info Report — ${new Date().toISOString()}`);
  lines.push('');
  lines.push(`- Source  : ${sourcePath}`);
  lines.push(`- Scanned : ${files.length} files (${ignoredCount} ignored)`);
  lines.push('');

  for (const file of files) {
    const rel = relative(sourcePath, file.path);

    const exifDate     = await getExifDate(file.path);
    const creationDate = file.birthtime && isValidDate(new Date(file.birthtime))
      ? new Date(file.birthtime) : null;
    const filenameDate = parseDateFromFilename(basename(file.path));

    // Determine resolved date + method label (mirrors resolveDate logic)
    let resolved, method;
    if (exifDate) {
      resolved = exifDate; method = 'EXIF';
    } else if (creationDate && filenameDate) {
      const sameDay =
        creationDate.getFullYear() === filenameDate.getFullYear() &&
        creationDate.getMonth()    === filenameDate.getMonth() &&
        creationDate.getDate()     === filenameDate.getDate();
      if (sameDay) {
        resolved = filenameDate; method = 'creation + filename agree';
      } else {
        resolved = null; method = 'conflict — creation vs filename';
      }
    } else if (creationDate) {
      resolved = creationDate; method = 'creation date';
    } else if (filenameDate) {
      resolved = filenameDate; method = 'filename';
    } else {
      resolved = null; method = null;
    }

    lines.push(`### ${rel}`);
    lines.push(`- EXIF date    : ${formatDate(exifDate)}`);
    lines.push(`- Creation date: ${formatDate(creationDate)}`);
    lines.push(`- Filename date: ${formatDate(filenameDate)}`);
    if (resolved) {
      lines.push(`- Resolved     : ${formatDate(resolved)}  (${method})`);
    } else if (method) {
      lines.push(`- Resolved     : ⚠ ${method}`);
    } else {
      lines.push(`- Resolved     : ✗ no date available`);
    }
    lines.push('');
  }

  const reportPath = `reports/info-${makeTimestamp()}.md`;
  await mkdir('reports', { recursive: true });
  await writeFile(reportPath, lines.join('\n'), 'utf8');

  ui(`  ${files.length} files processed  (${ignoredCount} ignored)`);
  ui(chalk.dim(`  Report written to ${reportPath}\n`));
}
