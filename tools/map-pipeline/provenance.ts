/**
 * Provenance of pinned raw data: every `data/raw/**` directory with a `provenance.json` lists its
 * files with their sha256 and size. Builds and `validate:data` refuse to run on mismatches.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

export type FileDigest = { sha256: string; bytes: number };
export type ProvenanceMismatch = { file: string; expected: string; actual: string };

export const PROVENANCE_FILE = 'provenance.json';

export function digest(data: Buffer): FileDigest {
  return { sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length };
}

export function fileDigest(path: string): FileDigest {
  return digest(readFileSync(path));
}

/**
 * Checks every file listed under `files` in `<dir>/provenance.json` against its recorded sha256 and
 * byte count. Returns one mismatch per file that is missing, has another hash, or has another size.
 * Throws when provenance.json is missing, is not JSON, or has no `files` object.
 */
export function verifyProvenance(dir: string): ProvenanceMismatch[] {
  const prov = JSON.parse(readFileSync(join(dir, PROVENANCE_FILE), 'utf8')) as { files?: unknown };
  if (typeof prov.files !== 'object' || prov.files === null || Array.isArray(prov.files)) {
    throw new Error(`${join(dir, PROVENANCE_FILE)}: expected a "files" object`);
  }
  const mismatches: ProvenanceMismatch[] = [];
  for (const [file, entry] of Object.entries(prov.files as Record<string, Partial<FileDigest>>).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const expected = String(entry?.sha256);
    if (file !== basename(file) || file === '..' || file === '.' || file === PROVENANCE_FILE) {
      mismatches.push({ file, expected, actual: 'invalid file name' });
      continue;
    }
    const path = join(dir, file);
    if (!existsSync(path)) {
      mismatches.push({ file, expected, actual: 'missing' });
      continue;
    }
    const actual = fileDigest(path);
    if (actual.sha256 !== expected) mismatches.push({ file, expected, actual: actual.sha256 });
    else if (actual.bytes !== entry?.bytes) mismatches.push({ file, expected: `${String(entry?.bytes)} bytes`, actual: `${actual.bytes} bytes` });
  }
  return mismatches;
}

/** All directories below (and including) `root` that contain a provenance.json, sorted. [] if `root` does not exist. */
export function findProvenanceDirs(root: string): string[] {
  if (!existsSync(root) || !statSync(root).isDirectory()) return [];
  const found: string[] = [];
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    if (entries.some((e) => e.isFile() && e.name === PROVENANCE_FILE)) found.push(dir);
    for (const e of entries) if (e.isDirectory()) walk(join(dir, e.name));
  };
  walk(root);
  return found.sort();
}
