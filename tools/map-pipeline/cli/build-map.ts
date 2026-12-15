/**
 * map:build: builds the 1 January 1936 map offline from the pinned inputs (see build/buildMap.ts)
 * and writes regions.topo.json, regions.json and validation-report.json to
 * data/scenarios/1936-01-01/map/.
 *
 *   tsx tools/map-pipeline/cli/build-map.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { buildMap, defaultMapPaths, MAP_OUTPUT_FILES, REPORT_FILE, type ValidationReport } from '../build/buildMap';

const ROOT = resolve(import.meta.dirname, '../../..');
const log = (msg: string): void => console.log(`map:build: ${msg}`);

async function main(): Promise<void> {
  const paths = defaultMapPaths(ROOT);
  const files = await buildMap(paths);
  mkdirSync(paths.outDir, { recursive: true });
  for (const name of MAP_OUTPUT_FILES) {
    const file = join(paths.outDir, name);
    writeFileSync(file, files[name]);
    log(`wrote ${relative(ROOT, file)} (${Buffer.byteLength(files[name])} bytes)`);
  }
  const report = JSON.parse(files[REPORT_FILE]) as ValidationReport;
  const count = (r: string) => report.gaps.filter((g) => g.resolved === r).length;
  log(`${report.gaps.length} gaps (${count('auto')} auto, ${count('rule')} by rule, ${report.unresolvedCount} unresolved), ${report.overlaps.length} overlaps`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
