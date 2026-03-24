import { execFile } from 'child_process';
import { promisify } from 'util';
import { unlink } from 'fs/promises';
import chalk from 'chalk';
import { ui } from './prompt.js';

const execFileAsync = promisify(execFile);

const JUNK_FILES = [
  'picasa.ini',
  '.picasa.ini',
  'Thumbs.db',
  '.DS_Store',
  'ZbThumbnail.info',
  'MVI_*.THM',
  'GOPR*.THM',
  'GOPR*.LRV',
];

export async function removeEmptyDirs(sourcePath) {
  // Delete known junk files so they don't prevent otherwise-empty dirs from being removed
  for (const name of JUNK_FILES) {
    await execFileAsync('find', [sourcePath, '-mindepth', '1', '-iname', name, '-delete']);
  }
  await execFileAsync('find', [sourcePath, '-mindepth', '1', '-depth', '-type', 'd', '-empty', '-delete']);
}

/**
 * Move or delete a list of duplicate source files.
 *
 * @param {Array}   duplicates  - [{ srcPath, srcSize, destMatch }]
 * @param {object}  opts
 * @param {boolean} opts.force  - Hard-delete instead of moving to Trash
 */
export async function cleanDuplicates(duplicates, { force = false, sourcePath = null } = {}) {
  const trash = (await import('trash')).default;

  ui(chalk.bold(
    `\n${force ? 'Deleting' : 'Moving to Trash'} ${duplicates.length} duplicate` +
    `${duplicates.length !== 1 ? 's' : ''} ...\n`,
  ));

  let done = 0;
  let failed = 0;

  for (const dup of duplicates) {
    try {
      if (force) {
        await unlink(dup.srcPath);
      } else {
        await trash(dup.srcPath);
      }
      done++;
      process.stderr.write(`\r  ${done}/${duplicates.length} removed...`);
    } catch (err) {
      failed++;
      ui(`\n  ${chalk.red('Error:')} ${dup.srcPath}\n    ${err.message}`);
    }
  }

  process.stderr.write('\r');
  ui(chalk.green(
    `\n  ✓ ${done} file${done !== 1 ? 's' : ''} ${force ? 'deleted' : 'moved to Trash'}`,
  ));
  if (failed > 0) ui(chalk.red(`  ✗ ${failed} failed`));
  ui('');

  if (done > 0 && sourcePath) {
    await removeEmptyDirs(sourcePath);
  }
}
