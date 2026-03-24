# photos-util — Implementation Plan

## Overview

A single Node.js CLI combining duplicate detection (from photos-compare) and date-based
sorting (from photo-sort) into one unified tool with four subcommands.

The existing scripts in `../photos-compare` and `../photos-sort` are left unchanged.
All code is copied and adapted into this project.

---

## CLI Interface

```
node photos-util.js <command> [options]

Commands:
  scan      Find duplicate files between source and dest
  clean     Remove source duplicates identified by a scan report
  sort      Organize source files into dest by date taken
  organize  Run scan → clean → sort in sequence (single command)

Global options:
  --dry-run   Preview what would happen without touching any files (scan, sort, organize)
  --help      Show usage
```

### Command signatures

```
scan     --source <path>  --dest <path>  [--dry-run]
clean    --report <path>  [--force]
sort     --source <path>  --dest <path>  [--move]  [--dry-run]
organize --source <path>  --dest <path>  [--move]  [--dry-run]
```

**Parameter changes from originals:**
- `scan`: `--target` renamed to `--dest` (was `--target` in photos-compare)
- All other parameters remain the same as their originals

---

## How Each Command Works

### `scan`
Finds files in `--source` that are content-identical to files already in `--dest`.
Uses SHA-256 hashing with a size pre-filter (skip hashing if sizes don't match — large speedup).
Results cached to `.cache.json` keyed by file path + mtime so unchanged files aren't re-hashed.
Writes a human-readable report to `reports/scan-YYYY-MM-DD-HH-MM-SS.md`.

```
node photos-util.js scan --source ./imports --dest ~/Pictures/Library
```

### `clean`
Reads a scan report and moves the identified source duplicates to Trash.
Prompts for confirmation before acting. `--force` hard-deletes instead of trashing.

```
node photos-util.js clean --report ./reports/scan-2026-03-15-09-00-00.md
node photos-util.js clean --report ./reports/scan-2026-03-15-09-00-00.md --force
```

### `sort`
Organizes source files into `--dest` using the date waterfall (EXIF → file creation date
→ filename pattern). Renames files to `YYYY-MM-DD HH.MM.SS.ext` and places them into
`YYYY/YYYY-MM/` subfolders. Prompts for date conflicts and non-media files.
Writes a log to `logs/log-YYYY-MM-DD-HH-MM-SS.txt`.

```
node photos-util.js sort --source ./imports --dest ~/Pictures/Library
node photos-util.js sort --source ./imports --dest ~/Pictures/Library --move --dry-run
```

### `organize`
Runs all three steps in sequence with interactive prompts between each phase:

```
1. Scan  — hash source against dest, find duplicates (in-memory, no report file)
2. Review — display the full scan report, prompt user before proceeding to clean
3. Clean — prompt user to confirm removal of duplicates from source
4. Copy/move prompt — ask whether to copy or move files before sort begins
5. Sort  — sort the remaining unique source files into dest
```

The key advantage over running commands separately: scan results flow directly into
clean in-memory, prompts guide the user through each decision point, and a single
log covers the full operation.

```
node photos-util.js organize --source ./imports --dest ~/Pictures/Library
node photos-util.js organize --source ./imports --dest ~/Pictures/Library --dry-run
node photos-util.js organize --source ./imports --dest ~/Pictures/Library --move
```

---

## File Structure

```
photos-util/
├── photos-util.js              # Entry point — parses subcommand, delegates to commands
├── package.json                # All dependencies merged
├── lib/
│   │
│   │   ── Shared ──────────────────────────────────────────────
│   ├── walker.js               # Unified walker (merges both originals):
│   │                           #   - skips SKIP_DIRS and ignored files
│   │                           #   - yields { path, name, size, birthtime, mtimeMs }
│   ├── prompt.js               # Shared readline prompt helper (extracted from
│   │                           #   photo-sort's conflict-resolver)
│   │
│   │   ── Scan / Clean (from photos-compare) ───────────────────
│   ├── hasher.js               # SHA-256 hashing + concurrency scheduler (copied as-is)
│   ├── cache.js                # Hash cache keyed by path+mtime (new — was planned in
│   │                           #   photos-compare but not built)
│   ├── scanner.js              # Scan logic: build dest index, compare source, classify
│   ├── cleaner.js              # Clean logic: read report, confirm, trash or delete
│   ├── scan-reporter.js        # Writes scan report markdown + embedded JSON
│   │
│   │   ── Sort (from photo-sort) ────────────────────────────────
│   ├── media-types.js          # Extension lists, ignore list (copied, no changes)
│   ├── filename-parser.js      # Filename date patterns (copied, no changes)
│   ├── metadata.js             # Date waterfall: EXIF → birthtime → filename (copied)
│   ├── organizer.js            # Dest path builder, collision resolver, copy/move
│   ├── conflict-resolver.js    # Batch conflict + non-media prompts (refactored to use
│   │                           #   shared prompt.js)
│   ├── sort-reporter.js        # Sort execution log writer (was reporter.js in photo-sort)
│   │
│   │   ── Commands ─────────────────────────────────────────────
│   ├── cmd-scan.js             # `scan` subcommand — arg parsing + orchestration
│   ├── cmd-clean.js            # `clean` subcommand — arg parsing + orchestration
│   ├── cmd-sort.js             # `sort` subcommand — arg parsing + orchestration
│   └── cmd-organize.js         # `organize` subcommand — runs all three in sequence
│
├── reports/                    # Scan reports (created at runtime)
└── logs/                       # Sort logs (created at runtime)
```

---

## Key Architectural Decisions

### Command modules own their orchestration
Each `cmd-*.js` file is responsible for:
- Parsing its own arguments
- Calling library functions in the right order
- Handling dry-run branching
- Writing output (report or log)

`photos-util.js` does nothing except read `process.argv[2]` and `import` the right
command module.

### Prompt helper extracted to `prompt.js`
The readline prompt helper in photo-sort was embedded in `conflict-resolver.js`.
In photos-util it's extracted to `lib/prompt.js` so `cmd-clean.js` and
`cmd-organize.js` can also use it for their confirmation prompts.

### `organize` passes data in-memory
`cmd-organize.js` imports and calls the same functions as `cmd-scan.js` and
`cmd-sort.js` but skips writing/reading the report file — scan results are passed
directly as a JavaScript object. This makes organize faster and avoids report
file clutter for routine use.

### Walker unified
Both originals have a `walker.js`. The photos-compare version skips all hidden
files (`.startsWith('.')`). The photo-sort version uses an explicit `SKIP_DIRS`
set and passes through other hidden files for the ignore-list check. The unified
walker uses the photo-sort approach (explicit skip list) since it's more precise.
It yields all fields needed by both commands: `{ path, name, size, birthtime, mtimeMs }`.

### Cache built for scan
The photos-compare plan included a cache but it wasn't built. This is worth
implementing here since the dest library can be very large and re-hashing thousands
of unchanged files on every scan would be slow. Cache is stored at `.cache.json`
in the working directory, keyed by `filePath + ":" + mtimeMs`.

---

## Dependencies

| Package  | Used by       | Purpose                                   |
|----------|---------------|-------------------------------------------|
| `chalk`  | all commands  | Colored terminal output                   |
| `exifr`  | sort, organize | EXIF/metadata date extraction            |
| `trash`  | clean, organize | Safe move-to-Trash for duplicates       |

`sharp` from photos-compare is **not needed** — photos-compare only used it for
perceptual hashing which is out of scope. Content comparison is done with SHA-256
via Node's built-in `crypto` module.

---

## What's Copied vs. What's New

| File | Origin | Changes |
|---|---|---|
| `lib/hasher.js` | photos-compare | Copied as-is |
| `lib/media-types.js` | photo-sort | Copied as-is |
| `lib/filename-parser.js` | photo-sort | Copied as-is |
| `lib/metadata.js` | photo-sort | Copied as-is |
| `lib/organizer.js` | photo-sort | Copied as-is |
| `lib/walker.js` | photo-sort | Minor: add `mtimeMs` to yielded object |
| `lib/conflict-resolver.js` | photo-sort | Refactored to use shared `prompt.js` |
| `lib/sort-reporter.js` | photo-sort `reporter.js` | Renamed, copied as-is |
| `lib/cache.js` | — | New (planned in photos-compare, not built) |
| `lib/scanner.js` | — | New (extracts scan logic, planned in photos-compare) |
| `lib/cleaner.js` | — | New (extracts clean logic, planned in photos-compare) |
| `lib/scan-reporter.js` | — | New (planned in photos-compare, not built) |
| `lib/prompt.js` | photo-sort | Extracted from `conflict-resolver.js` |
| `lib/cmd-scan.js` | — | New |
| `lib/cmd-clean.js` | — | New |
| `lib/cmd-sort.js` | — | New (extracts top-level logic from photo-sort.js) |
| `lib/cmd-organize.js` | — | New |
| `photos-util.js` | — | New |

---

## Scan Report Format

```markdown
# Scan Report — 2026-03-15T09:00:00

## Summary
- Source : /Users/dave/imports  (142 files, 4.2 GB)
- Dest   : /Users/dave/Pictures/Library  (18,430 files, 312 GB)
- Duplicates found : 89 files (2.8 GB)
- Unique files     : 53 files (1.4 GB)

## Duplicates (safe to remove from source)
| Source file | Matches dest file |
|---|---|
| imports/IMG_1234.jpg | Library/2023/2023-07/2023-07-04 14.32.10.jpg |
...

## Unique files (not in dest)
- imports/IMG_9999.jpg
...

<!-- JSON data for `clean` command
{ "duplicates": [...], "unique": [...] }
-->
```

The embedded JSON block lets `cmd-clean.js` parse the report without re-scanning.

---

## `organize` Flow in Detail

```
1. Validate args (--source exists, --dest provided)

2. Scan phase
   a. Walk dest → build size-keyed hash index (with cache)
   b. Walk source → for each file, size-filter then hash → classify DUPLICATE | UNIQUE
   c. Print scan summary and full report to screen:
        - X duplicates found (list with source → matching dest file)
        - Y unique files ready to sort

3. Clean phase (if duplicates found)
   a. Prompt: "Remove X duplicates from source? [y]es / [n]o / [s]kip to sort"
        - [y] → move duplicates to Trash, then continue to sort
        - [n] → exit (user can review and re-run)
        - [s] → skip clean, proceed to sort with duplicates still in source
              (they will sort as normal files — use if you want to review first)

4. Copy or move prompt (before sort begins)
   a. Prompt: "Copy or move unique files to dest? [c]opy / [m]ove"
        - [c] → copy files (default, non-destructive)
        - [m] → move files (removes from source after sorting)
        Note: --move flag bypasses this prompt and moves automatically

5. Sort phase
   a. Walk source (unique files only if clean was run)
   b. Run date waterfall on each file
   c. Batch-prompt for date conflicts and non-media files
   d. If --dry-run: print what would happen and exit (skips steps 3 and 4)
   e. Otherwise: copy/move files into dest, write log
```

---

## Out of Scope

- Perceptual / fuzzy image matching
- EXIF rewriting or re-encoding
- GUI
- Network calls
