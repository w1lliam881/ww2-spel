/**
 * Provenance of pinned raw data: every `data/raw/**` directory with a `provenance.json` lists, under
 * `files`, every file in that directory with its sha256 and size (and, for gzip files, the sha256 of
 * the uncompressed content). Builds and `validate:data` refuse to run on mismatches.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

export type FileDigest = { sha256: string; bytes: number };
export type GzFileDigest = FileDigest & { contentSha256: string };
export type ProvenanceMismatch = { file: string; expected: string; actual: string };

export const PROVENANCE_FILE = 'provenance.json';

export function digest(data: Buffer): FileDigest {
  return { sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length };
}

/**
 * Digest of a gzip file plus the sha256 of its uncompressed content. The content hash shows that a
 * re-fetch produced the same data even if another zlib build compresses it to different bytes.
 */
export function gzDigest(gz: Buffer, content: Buffer): GzFileDigest {
  return { ...digest(gz), contentSha256: digest(content).sha256 };
}

export function fileDigest(path: string): FileDigest {
  return digest(readFileSync(path));
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function isValidName(file: string): boolean {
  return file !== '' && file !== '.' && file !== '..' && file === basename(file) && !file.includes('\\') && file !== PROVENANCE_FILE;
}

/**
 * Checks `<dir>/provenance.json` against the directory. Returns mismatches, never throws for content
 * problems:
 * - provenance.json missing or not JSON, or its `files` map missing or empty;
 * - a listed file that is missing, not a regular file, has an invalid name (empty, a path, or
 *   provenance.json itself), or has another sha256 or byte count;
 * - a regular file in the directory (other than provenance.json) that `files` does not list.
 * Subdirectories are not files of this directory and are ignored.
 */
export function verifyProvenance(dir: string): ProvenanceMismatch[] {
  const provPath = join(dir, PROVENANCE_FILE);
  if (!existsSync(provPath)) return [{ file: PROVENANCE_FILE, expected: 'present', actual: 'missing' }];
  let prov: { files?: unknown };
  try {
    prov = JSON.parse(readFileSync(provPath, 'utf8')) as { files?: unknown };
  } catch (e) {
    return [{ file: PROVENANCE_FILE, expected: 'valid JSON', actual: e instanceof Error ? e.message : String(e) }];
  }
  const mismatches: ProvenanceMismatch[] = [];
  const files = prov.files;
  let listed: [string, Partial<FileDigest> | null][] = [];
  if (typeof files !== 'object' || files === null || Array.isArray(files)) {
    mismatches.push({ file: PROVENANCE_FILE, expected: 'a non-empty "files" map', actual: 'no "files" map' });
  } else {
    listed = Object.entries(files as Record<string, Partial<FileDigest> | null>);
    if (listed.length === 0) mismatches.push({ file: PROVENANCE_FILE, expected: 'a non-empty "files" map', actual: 'empty "files" map' });
  }

  for (const [file, entry] of listed) {
    const expected = String(entry?.sha256);
    if (!isValidName(file)) {
      mismatches.push({ file, expected, actual: 'invalid file name' });
      continue;
    }
    const path = join(dir, file);
    if (!existsSync(path)) {
      mismatches.push({ file, expected, actual: 'missing' });
      continue;
    }
    if (!statSync(path).isFile()) {
      mismatches.push({ file, expected, actual: 'not a regular file' });
      continue;
    }
    const actual = fileDigest(path);
    if (actual.sha256 !== expected) mismatches.push({ file, expected, actual: actual.sha256 });
    else if (actual.bytes !== entry?.bytes) mismatches.push({ file, expected: `${String(entry?.bytes)} bytes`, actual: `${actual.bytes} bytes` });
  }

  const listedNames = new Set(listed.map(([f]) => f));
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === PROVENANCE_FILE || listedNames.has(e.name)) continue;
    if (statSync(join(dir, e.name)).isFile()) mismatches.push({ file: e.name, expected: 'listed in provenance.json', actual: 'unlisted file' });
  }
  return mismatches.sort((a, b) => byName(a.file, b.file) || byName(a.actual, b.actual));
}

/** All directories below (and including) `root` that contain a provenance.json, sorted. [] if `root` does not exist. */
export function findProvenanceDirs(root: string): string[] {
  if (!existsSync(root) || !statSync(root).isDirectory()) return [];
  const found: string[] = [];
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => byName(a.name, b.name));
    if (entries.some((e) => e.isFile() && e.name === PROVENANCE_FILE)) found.push(dir);
    for (const e of entries) if (e.isDirectory()) walk(join(dir, e.name));
  };
  walk(root);
  return found.sort();
}

/** Regular files below `root` in directories that have no provenance.json, sorted. [] if `root` does not exist. */
export function findUncoveredFiles(root: string): string[] {
  if (!existsSync(root) || !statSync(root).isDirectory()) return [];
  const found: string[] = [];
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => byName(a.name, b.name));
    const covered = entries.some((e) => e.isFile() && e.name === PROVENANCE_FILE);
    for (const e of entries) {
      const path = join(dir, e.name);
      if (e.isDirectory()) walk(path);
      else if (!covered && statSync(path).isFile()) found.push(path);
    }
  };
  walk(root);
  return found.sort();
}
