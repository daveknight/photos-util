import pkg from 'exifr';
const { parse: exifrParse } = pkg;
import { basename } from 'path';
import { parseDateFromFilename } from './filename-parser.js';

const EXIF_DATE_FIELDS = [
  'DateTimeOriginal',
  'CreateDate',
  'DateTime',
  'TrackCreateDate',
  'MediaCreateDate',
  'CreationDate',
];

function isValidDate(d) {
  if (!d || !(d instanceof Date) || isNaN(d)) return false;
  const year = d.getFullYear();
  return year >= 1990 && year <= new Date().getFullYear() + 2;
}

function datesAgreeByDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export async function getExifDate(filePath) {
  try {
    const data = await exifrParse(filePath, { pick: EXIF_DATE_FIELDS });
    if (!data) return null;
    for (const field of EXIF_DATE_FIELDS) {
      const val = data[field];
      if (val instanceof Date && isValidDate(val)) return val;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolve the best date for a file using the waterfall:
 *   1. EXIF metadata
 *   2. File creation date (birthtime)
 *   3. Filename pattern
 *
 * Returns:
 *   { date, method: 1|2|3|'2+3' }
 *   { date: null, method: '2+3', conflict: true, creationDate, filenameDate }
 *   { date: null, method: null }
 */
export async function resolveDate(filePath, birthtime) {
  const exifDate = await getExifDate(filePath);
  if (exifDate) return { date: exifDate, method: 1 };

  const creationDate =
    birthtime && isValidDate(new Date(birthtime)) ? new Date(birthtime) : null;

  const filenameDate = parseDateFromFilename(basename(filePath));

  if (creationDate && filenameDate) {
    if (datesAgreeByDay(creationDate, filenameDate)) {
      return { date: filenameDate, method: '2+3' };
    }
    return { date: null, method: '2+3', conflict: true, creationDate, filenameDate };
  }

  if (creationDate) return { date: creationDate, method: 2 };
  if (filenameDate) return { date: filenameDate, method: 3 };

  return { date: null, method: null };
}
