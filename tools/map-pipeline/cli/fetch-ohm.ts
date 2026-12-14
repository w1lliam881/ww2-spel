/**
 * map:fetch (OHM part): fetches country-level boundaries valid on a date from OpenHistoricalMap,
 * checks licenses, assembles and simplifies them, and writes the pinned snapshot
 * `data/raw/ohm/<date>/snapshot.topo.json.gz` with its `provenance.json`.
 *
 *   tsx tools/map-pipeline/cli/fetch-ohm.ts --date 1936-01-01
 *
 * This is the only OHM step that touches the network; map:build works offline from the snapshot.
 * Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node ≥ 22.21) so fetch() uses it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FeatureCollection } from 'geojson';
import { assembleRelations } from '../ohm/assemble';
import { isValidOn, parseOhmDate } from '../ohm/dates';
import { checkLicenseTags } from '../ohm/license';
import { geometryQuery, runOverpass, tagsQuery, wayTagsQuery, type OverpassElement } from '../ohm/overpass';
import { SIMPLIFY_COMMAND, simplifyToTopoJSON } from '../ohm/simplify';
import { digest, PROVENANCE_FILE } from '../provenance';
import { gzipStable } from '../stable';

const ROOT = resolve(import.meta.dirname, '../../..');
const SNAPSHOT_FILE = 'snapshot.topo.json.gz';
const MAX_SNAPSHOT_BYTES = 15 * 1024 * 1024;
/** Relations per geometry query, so no single Overpass response gets too large. */
const GEOMETRY_BATCH = 25;

const log = (msg: string): void => console.log(`fetch-ohm: ${msg}`);

function parseArgs(argv: string[]): { date: string } {
  const i = argv.indexOf('--date');
  const date = i >= 0 ? argv[i + 1] : undefined;
  if (!date || !parseOhmDate(date)?.precise) throw new Error('usage: fetch-ohm.ts --date YYYY-MM-DD');
  return { date };
}

type Member = { type: string; ref: number };

function mapshaperVersion(): string {
  return (JSON.parse(readFileSync(join(ROOT, 'node_modules', 'mapshaper', 'package.json'), 'utf8')) as { version: string }).version;
}

async function main(): Promise<void> {
  const { date } = parseArgs(process.argv.slice(2));
  const outDir = join(ROOT, 'data', 'raw', 'ohm', date);
  const queries: string[] = [];
  const timestamps = new Set<string>();
  const query = async (q: string) => {
    queries.push(q);
    const res = await runOverpass(q, { log });
    if (res.osm3s?.timestamp_osm_base) timestamps.add(res.osm3s.timestamp_osm_base);
    return res;
  };

  // 1. Tags of all admin_level=2 relations; keep those valid on the date.
  const q1 = await query(tagsQuery());
  const overpassTimestamp = q1.osm3s?.timestamp_osm_base ?? null;
  const all = q1.elements.filter((e) => e.type === 'relation').sort((a, b) => a.id - b.id);
  const unparseableDates: { id: number; name: string; start_date: string | null; end_date: string | null }[] = [];
  const ambiguousDates: typeof unparseableDates = [];
  const valid: OverpassElement[] = [];
  for (const rel of all) {
    const tags = rel.tags ?? {};
    const entry = { id: rel.id, name: tags['name'] ?? '', start_date: tags['start_date'] ?? null, end_date: tags['end_date'] ?? null };
    if ((entry.start_date !== null && !parseOhmDate(entry.start_date)) || (entry.end_date !== null && !parseOhmDate(entry.end_date))) {
      unparseableDates.push(entry);
    }
    const check = isValidOn(tags, date);
    if (!check.valid) continue;
    valid.push(rel);
    if (check.ambiguous) ambiguousDates.push(entry);
  }
  const relationIds = valid.map((r) => r.id);
  const nameOf = new Map(valid.map((r) => [r.id, r.tags?.['name'] ?? '']));
  log(`${all.length} admin_level=2 relations, ${relationIds.length} valid on ${date} (${ambiguousDates.length} ambiguous, ${unparseableDates.length} with unparseable dates)`);

  // 2. Geometry, in batches.
  const geometry: OverpassElement[] = [];
  for (let i = 0; i < relationIds.length; i += GEOMETRY_BATCH) {
    const batch = relationIds.slice(i, i + GEOMETRY_BATCH);
    const res = await query(geometryQuery(batch));
    geometry.push(...res.elements.filter((e) => e.type === 'relation'));
    log(`geometry ${Math.min(i + GEOMETRY_BATCH, relationIds.length)}/${relationIds.length}`);
  }
  const missing = relationIds.filter((id) => !geometry.some((g) => g.id === id));
  if (missing.length > 0) throw new Error(`geometry query returned no element for relations ${missing.join(', ')}`);

  // 3. Member way tags, for the license check.
  const wayTags = await query(wayTagsQuery(relationIds));

  // 4. License check: relation tags (query 1) and member way tags (query 3).
  const waysOf = new Map<number, Set<number>>();
  for (const rel of geometry) {
    for (const m of (rel['members'] as Member[] | undefined) ?? []) {
      if (m.type !== 'way') continue;
      if (!waysOf.has(m.ref)) waysOf.set(m.ref, new Set());
      waysOf.get(m.ref)!.add(rel.id);
    }
  }
  const licenseExclusions: { id: number; name: string; reason: string }[] = [];
  for (const v of checkLicenseTags([...valid, ...wayTags.elements.filter((e) => e.type === 'way')])) {
    const affected = v.type === 'relation' ? [v.id] : [...(waysOf.get(v.id) ?? [])];
    for (const id of affected) licenseExclusions.push({ id, name: nameOf.get(id) ?? '', reason: `${v.type} ${v.id} has license=${v.license}` });
  }
  licenseExclusions.sort((a, b) => a.id - b.id || (a.reason < b.reason ? -1 : 1));
  const excluded = new Set(licenseExclusions.map((e) => e.id));
  log(`license exclusions: ${licenseExclusions.length}`);

  // 5. Assemble.
  const { features, failed: assemblyFailures } = assembleRelations(
    { elements: geometry.filter((g) => !excluded.has(g.id)) },
    { isoDay: date },
  );
  log(`assembled ${features.length} features, ${assemblyFailures.length} failures`);
  for (const f of assemblyFailures) log(`  failed ${f.id} ${f.name}: ${f.reason}`);

  // 6. Simplify; run twice as a determinism self-check.
  const collection: FeatureCollection = { type: 'FeatureCollection', features };
  const topo = await simplifyToTopoJSON(collection);
  if ((await simplifyToTopoJSON(collection)) !== topo) throw new Error('simplification is not deterministic: two runs differ');
  const gz = gzipStable(topo);
  if (!gzipStable(topo).equals(gz)) throw new Error('gzipStable is not deterministic');
  log(`snapshot: ${topo.length} bytes TopoJSON, ${gz.length} bytes gzipped`);
  if (gz.length > MAX_SNAPSHOT_BYTES) throw new Error(`snapshot is ${gz.length} bytes, over the ${MAX_SNAPSHOT_BYTES}-byte limit; not written`);

  // 7–8. Write snapshot and provenance (keys in a fixed order).
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, SNAPSHOT_FILE), gz);
  const provenance = {
    source: 'OpenHistoricalMap (CC0 except where a license=* tag says otherwise)',
    date,
    fetchedAt: new Date().toISOString(),
    overpassTimestamp,
    overpassTimestamps: [...timestamps].sort(),
    queries,
    relationIds,
    ambiguousDates,
    unparseableDates,
    licenseExclusions,
    assemblyFailures,
    simplification: SIMPLIFY_COMMAND,
    simplifier: `mapshaper ${mapshaperVersion()} applyCommands`,
    featureCount: features.length,
    files: { [SNAPSHOT_FILE]: digest(gz) },
  };
  writeFileSync(join(outDir, PROVENANCE_FILE), `${JSON.stringify(provenance, null, 2)}\n`);
  log(`wrote ${join(outDir, SNAPSHOT_FILE)} and ${PROVENANCE_FILE}`);
}

main().catch((e: unknown) => {
  console.error(`fetch-ohm: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
