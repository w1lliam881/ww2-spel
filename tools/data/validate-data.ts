import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SCENARIO_ID } from '../../src/content/scenarioId';
import { parseBundle, validateBundle } from '../../src/content/validate';
import type { ScenarioBundle, ValidationIssue } from '../../src/content/schema';
import { TOPOLOGY_FILE, TOPOLOGY_OBJECT } from '../map-pipeline/build/files';
import { findProvenanceDirs, findUncoveredFiles, PROVENANCE_FILE, verifyProvenance } from '../map-pipeline/provenance';

const SCENARIO = join('scenarios', SCENARIO_ID);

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

export type ValidateOptions = { release?: boolean };

/**
 * Verifies the pinned raw inputs under `<dataDir>/raw`. Issue paths are relative to `dataDir`.
 * - Errors: every provenance mismatch (see verifyProvenance), and every file in a directory that has
 *   no provenance.json.
 * - Warnings: each entry of a provenance.json's `unverifiedLicenses` (accepted under the license
 *   policy but not yet verified at its source). With `{ release: true }` (`validate:data --release`, `npm run
 *   validate:release`) each of these is an error instead; that is the release gate.
 */
export function validateRawProvenance(dataDir: string, opts: ValidateOptions = {}): ValidationIssue[] {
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
            severity: opts.release ? 'error' : 'warning',
            path: join(rel, PROVENANCE_FILE),
            message: `unverified license (rule ${String(u.ruleId)}, ${String(u.licenseId)}; tag values ${JSON.stringify(u.values ?? [])}): ${String(u.ways)} way(s) in ${(u.relations ?? []).join(', ')}; blocks a release until verified${opts.release ? ' (release mode)' : ''}`,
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
export function validateDataDir(dataDir: string, opts: ValidateOptions = {}): ValidationIssue[] {
  return [...validateRawProvenance(dataDir, opts), ...validateContent(dataDir)];
}

/** The repository's data directory. */
export const DATA_DIR = resolve(import.meta.dirname, '../../data');

/**
 * Reads `<dataDir>/sources.json`, the scenario manifest, `polities/*.json` (directory optional),
 * `map/regions.json` (optional object keyed by region id) and `map/regions.topo.json` (optional) into
 * a raw bundle. Read problems are returned as issues; `raw` is absent when any is an error.
 */
function readContent(dataDir: string): { raw?: unknown; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const scenarioDir = join(dataDir, SCENARIO);

  const need = (file: string, label: string): unknown => {
    const r = existsSync(file) ? readJson(file, label) : { issue: { severity: 'error', path: label, message: 'file is missing' } as ValidationIssue };
    if (r.issue) issues.push(r.issue);
    return r.value;
  };
  const optional = (file: string, label: string): unknown => {
    if (!existsSync(file)) return undefined;
    const r = readJson(file, label);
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
  const regionsLabel = join(SCENARIO, 'map', 'regions.json');
  const regionsValue = optional(join(scenarioDir, 'map', 'regions.json'), regionsLabel);
  if (regionsValue !== undefined) {
    if (typeof regionsValue === 'object' && regionsValue !== null && !Array.isArray(regionsValue)) regions = regionsValue;
    else issues.push({ severity: 'error', path: regionsLabel, message: 'expected an object keyed by region id' });
  }
  const topology = optional(join(scenarioDir, 'map', TOPOLOGY_FILE), join(SCENARIO, 'map', TOPOLOGY_FILE)) ?? null;

  if (issues.some((i) => i.severity === 'error')) return { issues };
  return { raw: { manifest, sources, polities: keyed(issues, 'polities', polityFiles), regions, topology }, issues };
}

/**
 * The map topology must hold exactly one object, `regions`, whose geometry ids are exactly the
 * region ids of regions.json. A null topology (no map built yet) is not checked.
 */
export function checkTopology(topology: unknown, regions: Record<string, unknown>): ValidationIssue[] {
  if (topology === null || topology === undefined) return [];
  const path = join(SCENARIO, 'map', TOPOLOGY_FILE);
  const objects = (topology as { objects?: Record<string, { geometries?: { id?: unknown }[] }> }).objects;
  const names = objects ? Object.keys(objects) : [];
  if (names.length !== 1 || names[0] !== TOPOLOGY_OBJECT || !Array.isArray(objects?.[TOPOLOGY_OBJECT]?.geometries)) {
    return [{ severity: 'error', path, message: `expected exactly one TopoJSON object "${TOPOLOGY_OBJECT}" with geometries, found: ${names.join(', ') || 'none'}` }];
  }
  const issues: ValidationIssue[] = [];
  const ids = objects[TOPOLOGY_OBJECT]!.geometries!.map((g) => String(g.id));
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) issues.push({ severity: 'error', path, message: `region ${id} has more than one shape` });
    seen.add(id);
    if (!Object.hasOwn(regions, id)) issues.push({ severity: 'error', path, message: `shape ${id} has no entry in regions.json` });
  }
  for (const id of Object.keys(regions)) {
    if (!seen.has(id)) issues.push({ severity: 'error', path: `regions.${id}`, message: `region has no shape in ${TOPOLOGY_FILE}` });
  }
  return issues;
}

/** Shape, cross-reference and topology checks of the content (see {@link readContent}). */
function validateContent(dataDir: string): ValidationIssue[] {
  const { raw, issues } = readContent(dataDir);
  if (raw === undefined) return issues;
  const parsed = parseBundle(raw);
  issues.push(...parsed.issues);
  if (parsed.bundle) issues.push(...validateBundle(parsed.bundle), ...checkTopology(parsed.bundle.topology, parsed.bundle.regions));
  return issues;
}

/**
 * The scenario bundle of `dataDir` (default: the repository's data/), shape-checked by zod.
 * Throws, listing the problems, if a file cannot be read or the shape is invalid. Cross-reference
 * rules are not applied: run `validateBundle` on the result.
 */
export function loadDataBundle(dataDir: string = DATA_DIR): ScenarioBundle {
  const { raw, issues } = readContent(dataDir);
  const parsed = raw === undefined ? { issues: [] } : parseBundle(raw);
  const problems = [...issues, ...parsed.issues].filter((i) => i.severity === 'error');
  if (!('bundle' in parsed) || parsed.bundle === undefined || problems.length > 0) {
    throw new Error(`loadDataBundle: ${problems.map((i) => `${i.path}: ${i.message}`).join('; ') || 'no bundle'}`);
  }
  return parsed.bundle;
}

function main(): void {
  const release = process.argv.includes('--release');
  const issues = validateDataDir(DATA_DIR, { release });
  for (const i of issues) console.log(`${i.severity === 'warning' ? 'WARNING' : i.severity} ${i.path}: ${i.message}`);
  const errors = issues.filter((i) => i.severity === 'error').length;
  console.log(`validate:${release ? 'release' : 'data'}: ${errors} error(s), ${issues.length - errors} warning(s)`);
  process.exit(errors > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
