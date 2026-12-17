import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_DIR, loadDataBundle, validateDataDir } from './validate-data';
import { TOPOLOGY_FILE } from '../map-pipeline/build/files';
import { PROVENANCE_FILE } from '../map-pipeline/provenance';
import { SCENARIO_ID } from '../../src/content/scenarioId';
import type { MapAttribution } from '../../src/content/schema';

const OUT_DIR = resolve(import.meta.dirname, '../../public/generated');

type ProvenanceAttribution = { ruleId: string; licenseId: string; attributionText: string; verified: boolean; displayOnMap: boolean };

/**
 * The credit lines of an OHM snapshot's provenance.json (`attributions`, written by map:fetch from
 * the license policy), without the way/relation bookkeeping. Throws if the list is missing.
 */
export function mapAttributionsFrom(provenance: unknown): MapAttribution[] {
  const list = (provenance as { attributions?: unknown } | null)?.attributions;
  if (!Array.isArray(list)) throw new Error('provenance.json has no attributions array');
  return (list as ProvenanceAttribution[]).map((a) => ({
    ruleId: a.ruleId,
    licenseId: a.licenseId,
    text: a.attributionText,
    displayOnMap: a.displayOnMap,
    verified: a.verified,
  }));
}

/**
 * Validates the data and writes `<outDir>/<id>/bundle.json` (the bundle with `topology: null`) and a
 * copy of `regions.topo.json`. The bundle carries the map attributions of `<dataDir>/raw/ohm/<id>/provenance.json`. Returns the validation errors; nothing is written if there are any.
 */
export function buildBundle(dataDir: string = DATA_DIR, outDir: string = OUT_DIR, id: string = SCENARIO_ID): string[] {
  const issues = validateDataDir(dataDir);
  for (const i of issues) console.log(`${i.severity === 'warning' ? 'WARNING' : i.severity} ${i.path}: ${i.message}`);
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return errors.map((i) => `${i.path}: ${i.message}`);
  const bundle = loadDataBundle(dataDir);
  const provenance = JSON.parse(readFileSync(join(dataDir, 'raw', 'ohm', id, PROVENANCE_FILE), 'utf8')) as unknown;
  const attributions = mapAttributionsFrom(provenance);
  const dir = join(outDir, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'bundle.json'), JSON.stringify({ ...bundle, topology: null, attributions }));
  copyFileSync(join(dataDir, 'scenarios', id, 'map', TOPOLOGY_FILE), join(dir, TOPOLOGY_FILE));
  return [];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = buildBundle();
  console.log(`build:data: ${errors.length} error(s)`);
  process.exit(errors.length > 0 ? 1 : 0);
}
