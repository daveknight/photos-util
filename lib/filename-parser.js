// Extracts a date from a filename using a broad set of patterns.
// Returns a Date object, or null if no pattern matches.

function makeDate(year, month, day, hour = 0, min = 0, sec = 0) {
  const d = new Date(year, month - 1, day, hour, min, sec);
  return isNaN(d) ? null : d;
}

function isValidDate(d) {
  if (!d || isNaN(d)) return false;
  const year = d.getFullYear();
  return year >= 1990 && year <= new Date().getFullYear() + 2;
}

// Patterns are tried in order — more specific first to avoid partial matches
// by less-specific patterns stealing digits from a longer match.
const PATTERNS = [
  // WhatsApp Image/Video: "WhatsApp Image 2024-07-04 at 14.32.10"
  {
    re: /WhatsApp[ _](?:Image|Video)[ _](\d{4})-(\d{2})-(\d{2})[ _]at[ _](\d{1,2})\.(\d{2})\.(\d{2})(?:\s*(AM|PM))?/i,
    parse([, y, mo, d, h, mi, s, ampm]) {
      let hour = +h;
      if (ampm?.toUpperCase() === 'PM' && hour < 12) hour += 12;
      if (ampm?.toUpperCase() === 'AM' && hour === 12) hour = 0;
      return makeDate(+y, +mo, +d, hour, +mi, +s);
    },
  },

  // macOS/iOS Screenshot: "Screenshot 2024-07-04 at 14.32.10" or "at 2.32.10 PM"
  {
    re: /Screenshot[ _](\d{4})-(\d{2})-(\d{2})[ _]at[ _](\d{1,2})\.(\d{2})\.(\d{2})(?:\s*(AM|PM))?/i,
    parse([, y, mo, d, h, mi, s, ampm]) {
      let hour = +h;
      if (ampm?.toUpperCase() === 'PM' && hour < 12) hour += 12;
      if (ampm?.toUpperCase() === 'AM' && hour === 12) hour = 0;
      return makeDate(+y, +mo, +d, hour, +mi, +s);
    },
  },

  // Signal: "signal-2023-08-12-130522"
  {
    re: /signal-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})/i,
    parse([, y, mo, d, h, mi, s]) {
      return makeDate(+y, +mo, +d, +h, +mi, +s);
    },
  },

  // Android IMG/VID: "IMG_20240704_143210" or "VID_20240704_143210"
  {
    re: /(?:IMG|VID)_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i,
    parse([, y, mo, d, h, mi, s]) {
      return makeDate(+y, +mo, +d, +h, +mi, +s);
    },
  },

  // YYYYMMDD_HHMMSS (generic, e.g. "20240704_143210")
  {
    re: /(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])_(\d{2})(\d{2})(\d{2})/,
    parse([, y, mo, d, h, mi, s]) {
      return makeDate(+y, +mo, +d, +h, +mi, +s);
    },
  },

  // YYYY-MM-DD with time using various separators: "2024-07-04 14.32.10", "2024-07-04_14-32-10"
  {
    re: /(\d{4})-(\d{2})-(\d{2})[ _T](\d{2})[.:h-](\d{2})[.:m-](\d{2})/,
    parse([, y, mo, d, h, mi, s]) {
      return makeDate(+y, +mo, +d, +h, +mi, +s);
    },
  },

  // YYYY-MM-DD (date only)
  {
    re: /(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])/,
    parse([, y, mo, d]) {
      return makeDate(+y, +mo, +d);
    },
  },

  // YYYYMMDD (date only, strict range check to avoid false positives)
  {
    re: /(?<!\d)(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)/,
    parse([, y, mo, d]) {
      return makeDate(+y, +mo, +d);
    },
  },
];

export function parseDateFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, '');

  for (const { re, parse } of PATTERNS) {
    const m = base.match(re);
    if (m) {
      const date = parse(m);
      if (date && isValidDate(date)) return date;
    }
  }
  return null;
}
