import type { ScenarioBundle, ValidationIssue } from './schema';
import { parseBundle, validateBundle } from './validate';

export class ScenarioLoadError extends Error {
  readonly issues: ValidationIssue[];
  constructor(message: string, issues: ValidationIssue[] = []) {
    super(message);
    this.name = 'ScenarioLoadError';
    this.issues = issues;
  }
}

async function fetchJson(fetchFn: typeof fetch, url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchFn(url);
  } catch (e) {
    throw new ScenarioLoadError(`cannot fetch ${url}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) throw new ScenarioLoadError(`cannot fetch ${url}: HTTP ${res.status}`);
  try {
    return (await res.json()) as unknown;
  } catch {
    throw new ScenarioLoadError(`${url} is not valid JSON`);
  }
}

/**
 * Loads `<baseUrl>/<id>/bundle.json` (the bundle without its topology) and `regions.topo.json`,
 * shape-checks with zod and applies the cross-reference rules. Throws ScenarioLoadError on any problem.
 */
export async function loadScenario(baseUrl: string, id: string, fetchFn: typeof fetch = fetch): Promise<ScenarioBundle> {
  const root = `${baseUrl.replace(/\/+$/, '')}/${id}`;
  const [raw, topology] = await Promise.all([fetchJson(fetchFn, `${root}/bundle.json`), fetchJson(fetchFn, `${root}/regions.topo.json`)]);
  if (typeof topology !== 'object' || topology === null || (topology as { type?: unknown }).type !== 'Topology') {
    throw new ScenarioLoadError(`scenario ${id} has no valid topology`, [{ severity: 'error', path: 'topology', message: 'expected a TopoJSON Topology object' }]);
  }
  const withTopology = typeof raw === 'object' && raw !== null ? { ...raw, topology } : raw;
  const parsed = parseBundle(withTopology);
  if (!parsed.bundle) throw new ScenarioLoadError(`scenario ${id} has an invalid shape`, parsed.issues);
  const errors = validateBundle(parsed.bundle).filter((i) => i.severity === 'error');
  if (errors.length > 0) throw new ScenarioLoadError(`scenario ${id} failed validation (${errors.length} error(s))`, errors);
  return parsed.bundle;
}
