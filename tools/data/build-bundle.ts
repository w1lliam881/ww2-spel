import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_DIR, loadDataBundle, validateDataDir } from './validate-data';
import { TOPOLOGY_FILE } from '../map-pipeline/build/files';

const SCENARIO_ID = '1936-01-01';
const OUT_DIR = resolve(import.meta.dirname, '../../public/generated');

/**
 * Validates the data and writes `<outDir>/<id>/bundle.json` (the bundle with `topology: null`) and a
 * copy of `regions.topo.json`. Returns the validation errors; nothing is written if there are any.
 */
export function buildBundle(dataDir: string = DATA_DIR, outDir: string = OUT_DIR, id: string = SCENARIO_ID): string[] {
  const issues = validateDataDir(dataDir);
  for (const i of issues) console.log(`${i.severity === 'warning' ? 'WARNING' : i.severity} ${i.path}: ${i.message}`);
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return errors.map((i) => `${i.path}: ${i.message}`);
  const bundle = loadDataBundle(dataDir);
  const dir = join(outDir, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'bundle.json'), JSON.stringify({ ...bundle, topology: null }));
  copyFileSync(join(dataDir, 'scenarios', id, 'map', TOPOLOGY_FILE), join(dir, TOPOLOGY_FILE));
  return [];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = buildBundle();
  console.log(`build:data: ${errors.length} error(s)`);
  process.exit(errors.length > 0 ? 1 : 0);
}
