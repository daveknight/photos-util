import { stat } from 'fs/promises';
import { resolve, relative } from 'path';
import chalk from 'chalk';
import { getArg, hasFlag, makeTimestamp } from './args.js';
import { ask, ui } from './prompt.js';
import { scan } from './scanner.js';
import { printScanResults, writeScanReport } from './scan-reporter.js';
import { cleanDuplicates } from './cleaner.js';
import { cmdSort } from './cmd-sort.js';

export async function cmdOrganize(args) {
  const sourceArg = getArg(args, '--source');
  const destArg   = getArg(args, '--dest');
  const forceMove = hasFlag(args, '--move');
  const dryRun    = hasFlag(args, '--dry-run');
  const force     = hasFlag(args, '--force');

  if (!sourceArg || !destArg) {
    process.stderr.write(
      'Usage: photos-util.js organize --source <path> --dest <path> [--move] [--dry-run]\n',
    );
    process.exit(1);
  }

  const sourcePath = resolve(sourceArg);
  const destPath   = resolve(destArg);

  try { await stat(sourcePath); } catch {
    process.stderr.write(`Error: --source does not exist: ${sourcePath}\n`);
    process.exit(1);
  }
  try { await stat(destPath); } catch {
    process.stderr.write(`Error: --dest does not exist: ${destPath}\n`);
    process.exit(1);
  }

  // ── Step 1: Scan ─────────────────────────────────────────────────────────────
  const { duplicates, unique } = await scan(sourcePath, destPath);

  // ── Step 2: Review scan results ──────────────────────────────────────────────
  printScanResults({ duplicates, unique, sourcePath, destPath });

  let reportPath = null;
  if (duplicates.length > 0) {
    reportPath = `reports/scan-${makeTimestamp()}.md`;
    await writeScanReport({ reportPath, duplicates, unique, sourcePath, destPath });
  }

  if (dryRun) {
    ui(chalk.bold.cyan('DRY RUN — no files will be removed or copied/moved\n'));
    ui(`  ${duplicates.length} duplicate${duplicates.length !== 1 ? 's' : ''} would be removed from source`);
    ui(`  ${unique.length} unique file${unique.length !== 1 ? 's' : ''} would be sorted into dest`);
    ui('');
    return;
  }

  // ── Step 3: Clean prompt ─────────────────────────────────────────────────────
  if (duplicates.length > 0) {
    ui(chalk.dim(`  Review the report at ${reportPath}\n`));
    ui(`  ${chalk.green('[y]')} Remove duplicates from source, then sort unique files`);
    ui(`  ${chalk.green('[s]')} Skip duplicate removal and sort all source files`);
    ui(`  ${chalk.green('[a]')} Abort — leave everything as-is`);
    ui('');
    const cleanKey = await ask(
      chalk.bold(`Remove ${duplicates.length} duplicate${duplicates.length !== 1 ? 's' : ''} from source?`),
      ['y', 's', 'a'],
    );
    ui('');

    if (cleanKey === 'a') {
      ui('Aborted — no files changed.\n');
      return;
    }

    if (cleanKey === 'y') {
      await cleanDuplicates(duplicates, { force, sourcePath });
    }
    // 's' falls through — sort runs on all source files including duplicates
  }

  // ── Step 4: Copy or move prompt ──────────────────────────────────────────────
  let action;
  if (forceMove) {
    action = 'move';
    ui(chalk.dim('  --move flag set: files will be moved\n'));
  } else {
    ui(`  ${chalk.green('[c]')} Copy — sort files into dest, keep originals in source`);
    ui(`  ${chalk.green('[m]')} Move — sort files into dest, remove from source`);
    ui('');
    const moveKey = await ask(
      chalk.bold('Copy or move unique files to dest?'),
      ['c', 'm'],
    );
    ui('');
    action = moveKey === 'm' ? 'move' : 'copy';
  }

  // ── Step 5: Sort ─────────────────────────────────────────────────────────────
  await cmdSort([], {
    sourcePath,
    destRoot: destPath,
    action,
    dryRun: false,
  });
}
