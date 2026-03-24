/** Get the value following a named argument, e.g. --source <value> */
export function getArg(args, name) {
  const idx = args.indexOf(name);
  return idx !== -1 ? args[idx + 1] : null;
}

/** Check whether a flag is present, e.g. --dry-run */
export function hasFlag(args, name) {
  return args.includes(name);
}

/** Build a YYYY-MM-DD-HH-MM-SS timestamp string for log/report filenames */
export function makeTimestamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return [
    d.getFullYear(),
    p(d.getMonth() + 1),
    p(d.getDate()),
    p(d.getHours()),
    p(d.getMinutes()),
    p(d.getSeconds()),
  ].join('-');
}
