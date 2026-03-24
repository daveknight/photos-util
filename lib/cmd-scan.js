import { stat, mkdir } from 'fs/promises';
import { resolve } from 'path';
import chalk from 'chalk';
import { getArg, hasFlag, makeTimestamp } from './args.js';
import { ui } from './prompt.js';
import { scan } from './scanner.js';
import { printScanResults, writeScanReport } from './scan-reporter.js';

export async function cmdScan(args) {
  const sourceArg = getArg(args, '--source');
  const destArg   = getArg(args, '--dest');
  const dryRun    = hasFlag(args, '--dry-run');

  if (!sourceArg || !destArg) {
    process.stderr.write(
      'Usage: photos-util.js scan --source <path> --dest <path> [--dry-run]\n',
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

  const { duplicates, unique } = await scan(sourcePath, destPath);

  printScanResults({ duplicates, unique, sourcePath, destPath });

  if (!dryRun) {
    const reportPath = `reports/scan-${makeTimestamp()}.md`;
    await writeScanReport({ reportPath, duplicates, unique, sourcePath, destPath });
    ui(chalk.dim(`Report written to ${reportPath}\n`));
  }
}
