// Files to silently ignore — never prompted, never copied.
// All entries must be lowercase; comparison is case-insensitive.
const IGNORE_NAMES = new Set([
  '.ds_store',
  '.localized',
  'thumbs.db',
  'ehthumbs.db',
  'desktop.ini',
  'zbthumbnail.info',
  'picasa.ini',
  '.picasa.ini',
]);

// Directories to skip entirely during walk
export const SKIP_DIRS = new Set([
  '.Spotlight-V100',
  '.Trashes',
  '.fseventsd',
  '.git',
]);

export function isIgnoredFile(filename) {
  if (IGNORE_NAMES.has(filename.toLowerCase())) return true;
  if (filename.startsWith('._')) return true; // macOS resource fork shadow files
  if (/^MVI_.*\.THM$/i.test(filename)) return true;   // Canon video thumbnail sidecar
  if (/^GOPR.*\.THM$/i.test(filename)) return true;  // GoPro thumbnail sidecar
  if (/^GOPR.*\.LRV$/i.test(filename)) return true;  // GoPro low-resolution proxy
  return false;
}

export const PHOTO_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'heic', 'heif', 'png', 'gif', 'tiff', 'tif',
  'webp', 'bmp', 'raw', 'cr2', 'cr3', 'arw', 'nef', 'nrw',
  'dng', 'raf', 'rw2', 'orf', 'pef', 'srw',
]);

export const VIDEO_EXTENSIONS = new Set([
  'mov', 'mp4', 'm4v', 'avi', 'mkv', 'mts', 'm2ts', '3gp', 'wmv', 'flv',
]);

export function isMediaFile(filename) {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return PHOTO_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext);
}

export function isXmpSidecar(filename) {
  return filename.toLowerCase().endsWith('.xmp');
}
