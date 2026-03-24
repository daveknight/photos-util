import { stat, mkdir } from 'fs/promises';
import { removeEmptyDirs } from './cleaner.js';
import { resolve, relative, extname } from 'path';
import chalk from 'chalk';
import { getArg, hasFlag, makeTimestamp } from './args.js';
import { ui } from './prompt.js';
import { walk } from './walker.js';
import { isIgnoredFile, isMediaFile, isXmpSidecar } from './media-types.js';
import { resolveDate } from './metadata.js';
import { buildDestPath, executeOperation } from './organizer.js';
import { resolveConflicts, resolveNonMedia } from './conflict-resolver.js';
import { printDryRun, writeExecutionLog } from './sort-reporter.js';

/**
 * Run the sort command.
 *
 * Can be called from the CLI (pass args array) or from cmd-organize
 * (pass opts directly to skip arg parsing).
 *
 * @param {string[]} args   - Raw CLI args (used when opts not provided)
 * @param {object}   opts   - Pre-parsed options (used by cmd-organize)
 * @param {string}   opts.sourcePath
 * @param {string}   opts.destRoot
 * @param {string}   opts.action   - 'copy' | 'move'
 * @param {boolean}  opts.dryRun
 */
export async function cmdSort(args, opts = {}) {
  // ── Arg parsing (skipped when called from organize with opts) ────────────────
  const sourcePath = opts.sourcePath ?? resolve(getArg(args, '--source'));
  const destRoot   = opts.destRoot   ?? resolve(getArg(args, '--dest'));
  const action     = opts.action     ?? (hasFlag(args, '--move') ? 'move' : 'copy');
  const dryRun     = opts.dryRun     ?? hasFlag(args, '--dry-run');

  if (!sourcePath || !destRoot) {
    process.stderr.write(
      'Usage: photos-util.js sort --source <path> --dest <path> [--move] [--dry-run]\n',
    );
    process.exit(1);
  }

  try { await stat(sourcePath); } catch {
    process.stderr.write(`Error: --source does not exist: ${sourcePath}\n`);
    process.exit(1);
  }

  // ── Scan source ──────────────────────────────────────────────────────────────
  ui(chalk.bold(`\nScanning ${sourcePath} ...\n`));

  const allFiles  = [];
  const xmpFiles  = [];
  let ignoredCount = 0;

  for await (const file of walk(sourcePath)) {
    if (isIgnoredFile(file.name)) { ignoredCount++; continue; }

    if (isXmpSidecar(file.name)) { xmpFiles.push(file); continue; }

    const isMedia    = isMediaFile(file.name);
    const dateResult = await resolveDate(file.path, file.birthtime);

    allFiles.push({ ...file, isMedia, dateResult });
    process.stderr.write(`\r  ${allFiles.length} files scanned...`);
  }

  process.stderr.write('\r');
  ui(`  ${allFiles.length} files found  (${ignoredCount} ignored, ${xmpFiles.length} XMP sidecars)\n`);

  // ── Categorise ───────────────────────────────────────────────────────────────
  const ready     = [];
  const conflicts = [];
  const nonMedia  = [];
  const noDate    = [];

  for (const file of allFiles) {
    if (!file.isMedia) { nonMedia.push(file); continue; }
    const { date, conflict } = file.dateResult;
    if (conflict)  { conflicts.push(file); }
    else if (!date){ noDate.push(file); }
    else           { ready.push(file); }
  }

  // ── XMP sidecar pairing ──────────────────────────────────────────────────────
  const rawByBase = new Map();
  for (const file of [...ready, ...conflicts]) {
    rawByBase.set(file.name.replace(/\.[^.]+$/, '').toLowerCase(), file);
  }

  const pairedXmps = [];
  for (const xmp of xmpFiles) {
    const base = xmp.name.replace(/\.xmp$/i, '').toLowerCase();
    const raw  = rawByBase.get(base);
    if (raw) {
      pairedXmps.push({ xmp, raw });
    } else {
      const dateResult = await resolveDate(xmp.path, xmp.birthtime);
      nonMedia.push({ ...xmp, isMedia: false, dateResult });
    }
  }

  // ── Interactive prompts ──────────────────────────────────────────────────────
  let nonMediaIncluded = [];
  if (nonMedia.length > 0) {
    nonMediaIncluded = await resolveNonMedia(nonMedia);
  }

  let resolvedConflicts = [];
  if (conflicts.length > 0) {
    resolvedConflicts = await resolveConflicts(conflicts, destRoot);
  }

  // ── Build operation list ─────────────────────────────────────────────────────
  const operations = [];

  for (const file of ready) {
    operations.push({
      srcPath: file.path,
      destPath: buildDestPath(destRoot, file.dateResult.date, file.path),
      action,
      method: file.dateResult.method,
    });
  }

  for (const resolved of resolvedConflicts) {
    if (resolved.skip) continue;
    operations.push({
      srcPath: resolved.file.path,
      destPath: buildDestPath(destRoot, resolved.date, resolved.file.path),
      action,
      method: 'conflict-resolved',
    });
  }

  for (const file of nonMediaIncluded) {
    const { date } = file.dateResult;
    if (!date) { noDate.push(file); continue; }
    operations.push({
      srcPath: file.path,
      destPath: buildDestPath(destRoot, date, file.path),
      action,
      method: 'non-media',
    });
  }

  // XMP sidecars — same dest folder as paired RAW, renamed to match
  const destByRawSrc = new Map(operations.map((op) => [op.srcPath, op.destPath]));
  for (const { xmp, raw } of pairedXmps) {
    const rawDest = destByRawSrc.get(raw.path);
    if (!rawDest) continue;
    const rawDestBase = rawDest.slice(0, -extname(rawDest).length);
    operations.push({
      srcPath: xmp.path,
      destPath: `${rawDestBase}.xmp`,
      action,
      method: 'xmp-sidecar',
    });
  }

  // ── Dry run ──────────────────────────────────────────────────────────────────
  if (dryRun) {
    const skippedConflicts = resolvedConflicts.filter((r) => r.skip).map((r) => r.file);
    const skippedNonMedia  = nonMedia.filter(
      (f) => !nonMediaIncluded.some((i) => i.path === f.path),
    );
    printDryRun({ operations, skippedConflicts, skippedNonMedia, noDate, sourceRoot: sourcePath, destRoot });
    return;
  }

  // ── Execute ──────────────────────────────────────────────────────────────────
  ui(chalk.bold(
    `\n${action === 'move' ? 'Moving' : 'Copying'} ${operations.length} ` +
    `file${operations.length !== 1 ? 's' : ''} ...\n`,
  ));

  let done = 0;
  let failed = 0;
  const results = [];

  for (const op of operations) {
    try {
      const finalDest = await executeOperation(op);
      done++;
      results.push({ op, finalDest, error: null });
      process.stderr.write(`\r  ${done}/${operations.length} files processed...`);
    } catch (err) {
      failed++;
      results.push({ op, finalDest: null, error: err.message });
      process.stderr.write(
        `\n  ${chalk.red('Error:')} ${relative(sourcePath, op.srcPath)}\n    ${err.message}\n`,
      );
    }
  }

  process.stderr.write('\r');
  ui(chalk.green(
    `\n  ✓ ${done} file${done !== 1 ? 's' : ''} ${action === 'move' ? 'moved' : 'copied'} successfully`,
  ));

  if (noDate.length > 0) {
    ui(chalk.yellow(`  ⚠ ${noDate.length} file${noDate.length !== 1 ? 's' : ''} skipped — no date could be determined`));
    for (const f of noDate) ui(chalk.dim(`      ${relative(sourcePath, f.path)}`));
  }
  if (failed > 0) ui(chalk.red(`  ✗ ${failed} file${failed !== 1 ? 's' : ''} failed`));

  // ── Write log ────────────────────────────────────────────────────────────────
  const logPath = `logs/log-${makeTimestamp()}.txt`;
  await mkdir('logs', { recursive: true });
  await writeExecutionLog({
    logPath,
    results,
    skippedConflicts: resolvedConflicts.filter((r) => r.skip).map((r) => r.file),
    skippedNonMedia: nonMedia.filter((f) => !nonMediaIncluded.some((i) => i.path === f.path)),
    noDate,
    sourceRoot: sourcePath,
    destRoot,
    action,
  });

  ui(chalk.dim(`\n  Log written to ${logPath}`));

  if (action === 'move' && done > 0) {
    await removeEmptyDirs(sourcePath);
  }

  ui('');
}
