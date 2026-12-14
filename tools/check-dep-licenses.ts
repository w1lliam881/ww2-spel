import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export interface LockEntry {
  name?: string;
  version?: string;
  license?: unknown;
  dev?: boolean;
  devOptional?: boolean;
  peer?: boolean;
  link?: boolean;
}

export interface PackageLock {
  packages: Record<string, LockEntry>;
}

export interface LicenseRecord {
  name: string;
  version: string;
  license: string;
}

export interface LicenseCheckResult {
  violations: LicenseRecord[];
  devReport: LicenseRecord[];
}

/** SPDX ids allowed for production dependencies (plan Global Constraints). */
export const ALLOWED_LICENSES: ReadonlySet<string> = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'MPL-2.0',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'CC-BY-4.0',
]);

/** Evaluates a simple SPDX expression: `A OR B` needs one allowed side, `A AND B` needs both. */
export function isLicenseAllowed(expression: string): boolean {
  const cleaned = expression.replace(/[()]/g, ' ');
  return cleaned
    .split(/\s+OR\s+/)
    .some((alt) =>
      alt
        .trim()
        .split(/\s+AND\s+/)
        .every((id) => ALLOWED_LICENSES.has(id.trim())),
    );
}

function packageName(path: string): string | undefined {
  const marker = 'node_modules/';
  const at = path.lastIndexOf(marker);
  return at === -1 ? undefined : path.slice(at + marker.length);
}

/**
 * Only entries flagged `dev: true` count as dev dependencies. `devOptional` (needed by dev tooling or
 * by an optional production dependency) and `peer` entries are deliberately treated as production:
 * the check fails safe, at the cost of occasionally blocking a license that is in fact dev-only.
 */
export function checkDependencyLicenses(lock: PackageLock): LicenseCheckResult {
  const violations: LicenseRecord[] = [];
  const devReport: LicenseRecord[] = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    const name = packageName(path);
    if (name === undefined || entry.link) continue;
    const license = typeof entry.license === 'string' ? entry.license : 'UNKNOWN';
    const record: LicenseRecord = { name, version: entry.version ?? 'UNKNOWN', license };
    if (entry.dev) {
      if (!isLicenseAllowed(license)) devReport.push(record);
    } else if (!isLicenseAllowed(license)) {
      violations.push(record);
    }
  }
  return { violations, devReport };
}

function main(): void {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as PackageLock;
  const { violations, devReport } = checkDependencyLicenses(lock);
  if (devReport.length > 0) {
    console.log('Dev dependencies outside the production allow-list (reported, not blocked):');
    for (const r of devReport) console.log(`  ${r.name}@${r.version}: ${r.license}`);
  }
  if (violations.length > 0) {
    console.error('Production dependencies with disallowed licenses:');
    for (const r of violations) console.error(`  ${r.name}@${r.version}: ${r.license}`);
    process.exit(1);
  }
  console.log('check:licenses: all production dependency licenses are on the allow-list.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
