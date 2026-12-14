import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseBundle, validateBundle } from '../../src/content/validate';
import type { ValidationIssue } from '../../src/content/schema';
import { findProvenanceDirs, findUncoveredFiles, PROVENANCE_FILE, verifyProvenance } from '../map-pipeline/provenance';

const SCENARIO = join('scenarios', '1936-01-01');

type Loaded = { value?: unknown; issue?: ValidationIssue };

function readJson(file: string, label: string): Loaded {
  try {
    return { value: JSON.parse(readFileSync(file, 'utf8')) as unknown };
  } catch (e) {
    return { issue: { severity: 'error', path: label, message: `cannot read JSON: ${e instanceof Error ? e.message : String(e)}` } };
  }
}

function idOf(value: unknown): string | undefined {
  if (typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string') return value.id;
  return undefined;
}

/** Collects `items` into a record keyed by their `id` (or `fallback`), reporting duplicates. */
function keyed(issues: ValidationIssue[], prefix: string, items: [string, unknown][]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [fallback, item] of items) {
    const key = idOf(item) ?? fallback;
    if (Object.hasOwn(out, key)) issues.push({ severity: 'error', path: `${prefix}.${key}`, message: 'duplicate id across data files' });
    out[key] = item;
  }
  return out;
}

/**
 * Verifies the pinned raw inputs under `<dataDir>/raw`. Issue paths are relative to `dataDir`.
 * - Errors: every provenance mismatch (see verifyProvenance), and every file in a directory that has
 *   no provenance.json.
 * - Warnings: each entry of a provenance.json's `unverifiedLicenses` (accepted under the license
 *   policy but not yet verified at its source; the release gate turns these into errors).
 */
export function validateRawProvenance(dataDir: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const raw = join(dataDir, 'raw');
  for (const dir of findProvenanceDirs(raw)) {
    const rel = relative(dataDir, dir);
    try {
      for (const m of verifyProvenance(dir)) {
        issues.push({ severity: 'error', path: join(rel, m.file), message: `does not match provenance.json: expected ${m.expected}, got ${m.actual}` });
      }
      const prov = JSON.parse(readFileSync(join(dir, PROVENANCE_FILE), 'utf8')) as { unverifiedLicenses?: unknown };
      if (Array.isArray(prov.unverifiedLicenses)) {
        for (const u of prov.unverifiedLicenses as { ruleId?: string; licenseId?: string; values?: string[]; ways?: number; relations?: string[] }[]) {
          issues.push({
            severity: 'warning',
            path: join(rel, PROVENANCE_FILE),
            message: `unverified license (rule ${String(u.ruleId)}, ${String(u.licenseId)}; tag values ${JSON.stringify(u.values ?? [])}): ${String(u.ways)} way(s) in ${(u.relations ?? []).join(', ')}; blocks a release until verified`,
          });
        }
      }
    } catch (e) {
      // verifyProvenance reports bad JSON as a mismatch; this only catches unexpected I/O errors.
      if (!issues.some((i) => i.path === join(rel, PROVENANCE_FILE) && i.severity === 'error')) {
        issues.push({ severity: 'error', path: join(rel, PROVENANCE_FILE), message: `cannot verify provenance: ${e instanceof Error ? e.message : String(e)}` });
      }
    }
  }
  for (const file of findUncoveredFiles(raw)) {
    issues.push({ severity: 'error', path: relative(dataDir, file), message: 'file under data/raw is not covered by any provenance.json' });
  }
  return issues;
}

/**
 * Validates `dataDir`: the pinned raw inputs under `<dataDir>/raw` (see {@link validateRawProvenance})
 * and the content (see {@link validateContent}). Each part reports its issues independently.
 */
export function validateDataDir(dataDir: string): ValidationIssue[] {
  return [...validateRawProvenance(dataDir), ...validateContent(dataDir)];
}

/**
 * Loads `<dataDir>/sources.json`, the scenario manifest, `polities/*.json` (directory optional)
 * and `map/regions.json` (optional object keyed by region id), then validates shape and cross-references.
 */
function validateContent(dataDir: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const scenarioDir = join(dataDir, SCENARIO);

  const need = (file: string, label: string): unknown => {
    const r = existsSync(file) ? readJson(file, label) : { issue: { severity: 'error', path: label, message: 'file is missing' } as ValidationIssue };
    if (r.issue) issues.push(r.issue);
    return r.value;
  };
  const sources = need(join(dataDir, 'sources.json'), 'sources.json');
  const manifest = need(join(scenarioDir, 'scenario.json'), join(SCENARIO, 'scenario.json'));

  const polityFiles: [string, unknown][] = [];
  const polityDir = join(scenarioDir, 'polities');
  if (existsSync(polityDir)) {
    for (const name of readdirSync(polityDir).filter((n) => n.endsWith('.json')).sort()) {
      const r = readJson(join(polityDir, name), join(SCENARIO, 'polities', name));
      if (r.issue) issues.push(r.issue);
      else {
        const stem = name.replace(/\.json$/, '');
        const id = idOf(r.value);
        // Reported at polities.<file stem>: the file name must equal the polity id it contains.
        if (id !== undefined && id !== stem) {
          issues.push({ severity: 'error', path: `polities.${stem}`, message: `file ${name} contains polity id "${id}"; the file name must match the id` });
        }
        polityFiles.push([stem, r.value]);
      }
    }
  }

  let regions: unknown = {};
  const regionsFile = join(scenarioDir, 'map', 'regions.json');
  if (existsSync(regionsFile)) {
    const r = readJson(regionsFile, join(SCENARIO, 'map', 'regions.json'));
    if (r.issue) issues.push(r.issue);
    else if (typeof r.value === 'object' && r.value !== null && !Array.isArray(r.value)) regions = r.value;
    else issues.push({ severity: 'error', path: join(SCENARIO, 'map', 'regions.json'), message: 'expected an object keyed by region id' });
  }

  if (issues.some((i) => i.severity === 'error')) return issues;

  const raw = {
    manifest,
    sources,
    polities: keyed(issues, 'polities', polityFiles),
    regions,
    topology: null,
  };
  const parsed = parseBundle(raw);
  issues.push(...parsed.issues);
  if (parsed.bundle) issues.push(...validateBundle(parsed.bundle));
  return issues;
}

function main(): void {
  const dataDir = resolve(import.meta.dirname, '../../data');
  const issues = validateDataDir(dataDir);
  for (const i of issues) console.log(`${i.severity === 'warning' ? 'WARNING' : i.severity} ${i.path}: ${i.message}`);
  const errors = issues.filter((i) => i.severity === 'error').length;
  console.log(`validate:data: ${errors} error(s), ${issues.length - errors} warning(s)`);
  process.exit(errors > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
