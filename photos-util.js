#!/usr/bin/env node
import { cmdScan }     from './lib/cmd-scan.js';
import { cmdClean }    from './lib/cmd-clean.js';
import { cmdSort }     from './lib/cmd-sort.js';
import { cmdOrganize } from './lib/cmd-organize.js';
import { cmdInfo }     from './lib/cmd-info.js';

const [,, command, ...args] = process.argv;

const help = `
Usage: photos-util.js <command> [options]

Commands:
  scan      Compare source against dest and report duplicates
  clean     Remove duplicates from source using a saved scan report
  sort      Copy or move files from source into dest, organised by date
  organize  Run scan → clean → sort in one interactive flow
  info      Show date metadata for all files in source, written to reports/

Options vary by command. Run any command without args for usage details.
`;

switch (command) {
  case 'scan':     await cmdScan(args);     break;
  case 'clean':    await cmdClean(args);    break;
  case 'sort':     await cmdSort(args);     break;
  case 'organize': await cmdOrganize(args); break;
  case 'info':     await cmdInfo(args);     break;
  default:
    process.stderr.write(help);
    process.exit(command ? 1 : 0);
}
