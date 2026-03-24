import { relative, extname } from 'path';
import chalk from 'chalk';
import { ask, ui } from './prompt.js';
import { buildDestPath } from './organizer.js';

// ─── Formatting helpers ───────────────────────────────────────────────────────

function formatDate(d) {
  if (!d) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

function formatDiff(a, b) {
  const days = Math.round(Math.abs(a - b) / (1000 * 60 * 60 * 24));
  if (days === 0) return '<1 day';
  if (days === 1) return '1 day';
  return `${days} days`;
}

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function truncate(str, len) {
  if (str.length <= len) return str.padEnd(len);
  return str.slice(0, len - 1) + '…';
}

// ─── Date conflict resolution ─────────────────────────────────────────────────

/**
 * Batch-resolve files where method 2 (creation date) and method 3 (filename date) disagree.
 * Returns an array of { file, date, skip } for each conflict.
 */
export async function resolveConflicts(conflicts, destRoot) {
  ui(chalk.yellow(`\n⚠  ${conflicts.length} date conflict${conflicts.length > 1 ? 's' : ''} found:\n`));

  const COL = { num: 4, file: 36, creation: 20, filename: 20, diff: 10 };
  const header =
    '  ' +
    '#'.padEnd(COL.num) +
    'File'.padEnd(COL.file) +
    'Creation Date'.padEnd(COL.creation) +
    'Filename Date'.padEnd(COL.filename) +
    'Diff';
  ui(chalk.dim(header));
  ui(chalk.dim('  ' + '─'.repeat(header.length - 2)));

  for (let i = 0; i < conflicts.length; i++) {
    const { dateResult, name } = conflicts[i];
    const { creationDate, filenameDate } = dateResult;
    const num = String(i + 1).padEnd(COL.num);
    const file = truncate(name, COL.file);
    const creation = formatDate(creationDate).padEnd(COL.creation);
    const filename = formatDate(filenameDate).padEnd(COL.filename);
    const diff = formatDiff(creationDate, filenameDate);
    ui(`  ${num}${file}${creation}${filename}${diff}`);
  }

  ui('');

  ui(`  ${chalk.green('[c]')} Use creation date for all`);
  ui(`  ${chalk.green('[f]')} Use filename date for all`);
  ui(`  ${chalk.green('[r]')} Review each conflict individually`);
  ui('');

  const bulkKey = await ask(chalk.bold('How should conflicts be resolved?'), ['c', 'f', 'r']);

  if (bulkKey === 'c' || bulkKey === 'f') {
    return conflicts.map((file) => ({
      file,
      date: bulkKey === 'c' ? file.dateResult.creationDate : file.dateResult.filenameDate,
      skip: false,
    }));
  }

  // Resolve individually
  ui('');
  const results = [];
  let applyRemainingKey = null;

  for (let i = 0; i < conflicts.length; i++) {
    const file = conflicts[i];
    const { creationDate, filenameDate } = file.dateResult;

    if (applyRemainingKey) {
      results.push({
        file,
        date: applyRemainingKey === 'c' ? creationDate : filenameDate,
        skip: false,
      });
      continue;
    }

    const creationDest = buildDestPath(destRoot, creationDate, file.path);
    const filenameDest = buildDestPath(destRoot, filenameDate, file.path);
    const diffDays = Math.round(Math.abs(creationDate - filenameDate) / (1000 * 60 * 60 * 24));
    const hint = diffDays > 7 ? chalk.dim(' ← likely when file was downloaded/copied') : '';

    ui(chalk.bold(`Conflict ${i + 1} of ${conflicts.length} — ${file.name}`));
    ui(`  File creation date : ${chalk.cyan(formatDate(creationDate))}${hint}`);
    ui(`  Filename date      : ${chalk.cyan(formatDate(filenameDate))}`);
    ui(`  Difference         : ${diffDays === 0 ? '<1' : diffDays} day${diffDays === 1 ? '' : 's'} apart`);
    ui('');
    ui(`  ${chalk.green('[c]')} Use creation date  →  ${relative(destRoot, creationDest)}`);
    ui(`  ${chalk.green('[f]')} Use filename date  →  ${relative(destRoot, filenameDest)}`);
    ui(`  ${chalk.green('[s]')} Skip this file`);
    ui(`  ${chalk.green('[a]')} Apply [c] or [f] to all remaining conflicts`);
    ui('');

    const key = await ask('Choice', ['c', 'f', 's', 'a']);

    if (key === 's') {
      results.push({ file, date: null, skip: true });
    } else if (key === 'a') {
      const applyKey = await ask('Apply to remaining — creation or filename', ['c', 'f']);
      applyRemainingKey = applyKey;
      results.push({
        file,
        date: applyKey === 'c' ? creationDate : filenameDate,
        skip: false,
      });
    } else {
      results.push({
        file,
        date: key === 'c' ? creationDate : filenameDate,
        skip: false,
      });
    }
    ui('');
  }

  return results;
}

// ─── Non-media file resolution ────────────────────────────────────────────────

/**
 * Batch-prompt the user for non-media files.
 * Returns the subset of files the user chose to include.
 */
export async function resolveNonMedia(nonMediaFiles) {
  ui(chalk.yellow(`\n⚠  ${nonMediaFiles.length} non-media file${nonMediaFiles.length > 1 ? 's' : ''} found:\n`));

  const grouped = new Map();
  for (const file of nonMediaFiles) {
    const ext = extname(file.name).toLowerCase() || '(no extension)';
    if (!grouped.has(ext)) grouped.set(ext, []);
    grouped.get(ext).push(file);
  }

  for (const [ext, files] of grouped) {
    if (files.length === 1) {
      ui(`  ${files[0].name}  ${chalk.dim(formatSize(files[0].size))}`);
    } else {
      const totalSize = files.reduce((sum, f) => sum + f.size, 0);
      ui(`  ${files[0].name}  (+${files.length - 1} more ${ext})  ${chalk.dim(formatSize(totalSize))}`);
    }
  }

  ui('');
  ui(`  ${chalk.green('[1]')} Include all — sort using the same date logic`);
  ui(`  ${chalk.green('[2]')} Exclude all — skip these files`);
  ui(`  ${chalk.green('[3]')} Decide per file`);
  ui('');

  const key = await ask('Choice', ['1', '2', '3']);

  if (key === '1') return nonMediaFiles;
  if (key === '2') return [];

  const included = [];
  ui('');

  for (const file of nonMediaFiles) {
    const answer = await ask(`Include "${file.name}"? ${chalk.dim(formatSize(file.size))}  [y]es / [n]o`, ['y', 'n']);
    if (answer === 'y') included.push(file);
    ui('');
  }

  return included;
}
