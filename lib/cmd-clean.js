import { readFile } from 'fs/promises';
import { resolve, relative } from 'path';
import chalk from 'chalk';
import { getArg, hasFlag } from './args.js';
import { ask, ui } from './prompt.js';
import { parseScanReport } from './scan-reporter.js';
import { cleanDuplicates } from './cleaner.js';

export async function cmdClean(args) {
  const reportArg = getArg(args, '--report');
  const force     = hasFlag(args, '--force');

  if (!reportArg) {
    process.stderr.write(
      'Usage: photos-util.js clean --report <path> [--force]\n',
    );
    process.exit(1);
  }

  let content;
  try {
    content = await readFile(resolve(reportArg), 'utf8');
  } catch {
    process.stderr.write(`Error: could not read report file: ${reportArg}\n`);
    process.exit(1);
  }

  let data;
  try {
    data = parseScanReport(content);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }

  const { sourcePath, destPath, duplicates } = data;

  if (duplicates.length === 0) {
    ui(chalk.green('\nNo duplicates found in report — nothing to clean.\n'));
    return;
  }

  // Show what will be removed
  ui(chalk.bold(`\n${duplicates.length} duplicate${duplicates.length !== 1 ? 's' : ''} to remove from source:\n`));
  for (const d of duplicates) {
    ui(`  ${relative(sourcePath, d.srcPath)}`);
    ui(chalk.dim(`     matches → ${relative(destPath, d.destMatch)}`));
  }
  ui('');

  if (force) {
    ui(chalk.red('  --force flag set: files will be permanently deleted (not Trash)\n'));
  }

  const answer = await ask(
    `${force ? 'Permanently delete' : 'Move to Trash'} ${duplicates.length} file${duplicates.length !== 1 ? 's' : ''}?`,
    ['y', 'n'],
  );

  if (answer === 'n') {
    ui('\nAborted — no files removed.\n');
    return;
  }

  await cleanDuplicates(duplicates, { force, sourcePath });
}
