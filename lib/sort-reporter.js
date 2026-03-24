import chalk from 'chalk';
import { relative } from 'path';
import { writeFile } from 'fs/promises';

function methodLabel(method) {
  if (method === 1) return 'EXIF';
  if (method === 2) return 'file creation date';
  if (method === 3) return 'filename';
  if (method === '2+3') return 'filename (creation+filename agree)';
  if (method === 'xmp-sidecar') return 'XMP sidecar';
  if (method === 'non-media') return 'non-media (included)';
  if (method === 'conflict-resolved') return 'conflict resolved';
  return String(method);
}

/**
 * Print the dry-run report to stdout.
 */
export function printDryRun({ operations, skippedConflicts, skippedNonMedia, noDate, sourceRoot, destRoot }) {
  const src = (p) => relative(sourceRoot, p);
  const dst = (p) => relative(destRoot, p);

  console.log(chalk.bold.cyan('\nDRY RUN — no files will be moved or copied\n'));

  for (const op of operations) {
    console.log(
      chalk.green('✓ ') + chalk.dim(src(op.srcPath)) +
      `\n     → ${dst(op.destPath)}  ` + chalk.dim(`[${methodLabel(op.method)}]`),
    );
  }

  for (const file of skippedConflicts) {
    console.log(
      chalk.yellow('⚠ ') + chalk.dim(src(file.path)) +
      '\n     → SKIPPED BY USER' + chalk.dim('  [conflict — user chose to skip]'),
    );
  }

  for (const file of skippedNonMedia) {
    console.log(
      chalk.dim('– ') + chalk.dim(src(file.path)) +
      '\n     → EXCLUDED' + chalk.dim('  [non-media — user excluded]'),
    );
  }

  for (const file of noDate) {
    console.log(
      chalk.red('✗ ') + chalk.dim(src(file.path)) +
      '\n     → NO DATE FOUND' + chalk.dim('  [will be skipped]'),
    );
  }

  const total =
    operations.length + skippedConflicts.length + skippedNonMedia.length + noDate.length;

  console.log(chalk.bold('\nSummary:'));
  console.log(`  Total files   : ${total}`);
  console.log(`  Ready to sort : ${chalk.green(operations.length)}`);
  if (skippedConflicts.length > 0)
    console.log(`  Skipped (conflict)   : ${chalk.yellow(skippedConflicts.length)}`);
  if (skippedNonMedia.length > 0)
    console.log(`  Excluded (non-media) : ${chalk.dim(skippedNonMedia.length)}`);
  if (noDate.length > 0)
    console.log(`  No date found : ${chalk.red(noDate.length)}`);
  console.log('');
}

/**
 * Write a plain-text sort execution log.
 */
export async function writeExecutionLog({
  logPath,
  results,
  skippedConflicts,
  skippedNonMedia,
  noDate,
  sourceRoot,
  destRoot,
  action,
}) {
  const src = (p) => relative(sourceRoot, p);
  const dst = (p) => relative(destRoot, p);
  const verb = action === 'move' ? 'MOVE' : 'COPY';
  const lines = [];

  lines.push(`${verb} LOG — ${new Date().toISOString()}`);
  lines.push(`Source : ${sourceRoot}`);
  lines.push(`Dest   : ${destRoot}`);
  lines.push('');

  for (const { op, finalDest, error } of results) {
    if (error) {
      lines.push(`✗ ${src(op.srcPath)}`);
      lines.push(`     ERROR: ${error}`);
    } else {
      lines.push(`✓ ${src(op.srcPath)}`);
      lines.push(`     → ${dst(finalDest)}  [${methodLabel(op.method)}]`);
    }
  }

  for (const file of skippedConflicts) {
    lines.push(`⚠ ${src(file.path)}`);
    lines.push(`     → SKIPPED BY USER  [conflict — user chose to skip]`);
  }

  for (const file of skippedNonMedia) {
    lines.push(`– ${src(file.path)}`);
    lines.push(`     → EXCLUDED  [non-media — user excluded]`);
  }

  for (const file of noDate) {
    lines.push(`✗ ${src(file.path)}`);
    lines.push(`     → NO DATE FOUND  [skipped]`);
  }

  lines.push('');
  const total = results.length + skippedConflicts.length + skippedNonMedia.length + noDate.length;
  const succeeded = results.filter((r) => !r.error).length;
  const failed = results.filter((r) => r.error).length;

  lines.push('Summary:');
  lines.push(`  Total files            : ${total}`);
  lines.push(`  ${verb === 'MOVE' ? 'Moved' : 'Copied'} successfully : ${succeeded}`);
  if (skippedConflicts.length > 0) lines.push(`  Skipped (conflict)   : ${skippedConflicts.length}`);
  if (skippedNonMedia.length > 0) lines.push(`  Excluded (non-media) : ${skippedNonMedia.length}`);
  if (noDate.length > 0)          lines.push(`  No date found        : ${noDate.length}`);
  if (failed > 0)                 lines.push(`  Errors               : ${failed}`);
  lines.push('');

  await writeFile(logPath, lines.join('\n'), 'utf8');
}
