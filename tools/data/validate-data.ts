import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseBundle, validateBundle } from '../../src/content/validate';
import type { ValidationIssue } from '../../src/content/schema';
import { findProvenanceDirs, PROVENANCE_FILE, verifyProvenance } from '../map-pipeline/provenance';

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
 * Verifies every `<dataDir>/raw/**` directory that has a provenance.json: each pinned file must match
 * its recorded sha256 and size. Issue paths are relative to `dataDir` (e.g. `raw/ohm/1936-01-01/x.gz`).
 */
export function validateRawProvenance(dataDir: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const dir of findProvenanceDirs(join(dataDir, 'raw'))) {
    const rel = relative(dataDir, dir);
    try {
      for (const m of verifyProvenance(dir)) {
        issues.push({ severity: 'error', path: join(rel, m.file), message: `does not match provenance.json: expected ${m.expected}, got ${m.actual}` });
      }
    } catch (e) {
      issues.push({ severity: 'error', path: join(rel, PROVENANCE_FILE), message: `cannot verify provenance: ${e instanceof Error ? e.message : String(e)}` });
    }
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
  for (const i of issues) console.log(`${i.severity} ${i.path}: ${i.message}`);
  const errors = issues.filter((i) => i.severity === 'error').length;
  console.log(`validate:data: ${errors} error(s), ${issues.length - errors} warning(s)`);
  process.exit(errors > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
