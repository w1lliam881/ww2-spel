/**
 * map:fetch (OHM part): fetches country-level boundaries valid on a date from OpenHistoricalMap,
 * applies the license policy, assembles and simplifies them, and writes the pinned snapshot
 * `data/raw/ohm/<date>/snapshot.topo.json.gz` with its `provenance.json`. Relations that fail
 * assembly are kept as raw linework in the snapshot's `ohmFailed` object (see ohm/snapshot.ts).
 *
 *   tsx tools/map-pipeline/cli/fetch-ohm.ts --date 1936-01-01
 *
 * This is the only OHM step that touches the network; map:build works offline from the snapshot.
 * Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node ≥ 22.21) so fetch() uses it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { FeatureCollection } from 'geojson';
import { assertFetchEnvironment } from '../http';
import { assembleRelations } from '../ohm/assemble';
import { parseOhmDate } from '../ohm/dates';
import { LICENSE_POLICY, LICENSE_POLICY_PATH, planLicenses } from '../ohm/license';
import { geometryQuery, runOverpass, tagsQuery, wayTagsQuery, type OverpassElement } from '../ohm/overpass';
import { buildOhmProvenance, selectValidRelations, singleTimestamp } from '../ohm/pipeline';
import { simplifyToTopoJSON } from '../ohm/simplify';
import { digest, gzDigest, PROVENANCE_FILE } from '../provenance';
import { gzipStable } from '../stable';

const ROOT = resolve(import.meta.dirname, '../../..');
const SNAPSHOT_FILE = 'snapshot.topo.json.gz';
/** The brief's limit: 15 MB (decimal). */
const MAX_SNAPSHOT_BYTES = 15_000_000;
/** Relations per geometry query, so no single Overpass response gets too large. */
const GEOMETRY_BATCH = 25;

const TAG = 'fetch-ohm';
const log = (msg: string): void => console.log(`${TAG}: ${msg}`);

function parseArgs(argv: string[]): { date: string } {
  const i = argv.indexOf('--date');
  const date = i >= 0 ? argv[i + 1] : undefined;
  if (!date || !parseOhmDate(date)?.precise) throw new Error('usage: fetch-ohm.ts --date YYYY-MM-DD');
  return { date };
}

function packageVersion(name: string): string {
  return (JSON.parse(readFileSync(join(ROOT, 'node_modules', name, 'package.json'), 'utf8')) as { version: string }).version;
}

type Member = { type: string; ref: number };

async function main(): Promise<void> {
  assertFetchEnvironment(TAG);
  const { date } = parseArgs(process.argv.slice(2));
  const outDir = join(ROOT, 'data', 'raw', 'ohm', date);
  const queries: string[] = [];
  const timestamps: (string | undefined)[] = [];
  const query = async (q: string) => {
    queries.push(q);
    const res = await runOverpass(q, { log: (m) => log(`overpass: ${m}`) });
    timestamps.push(res.osm3s?.timestamp_osm_base);
    return res;
  };

  // 1. Tags of all admin_level=2 relations; keep those valid on the date.
  const q1 = await query(tagsQuery());
  const { valid, ambiguousDates, unparseableDates } = selectValidRelations(q1.elements, date);
  const relationIds = valid.map((r) => r.id);
  log(`${q1.elements.length} admin_level=2 relations, ${relationIds.length} valid on ${date} (${ambiguousDates.length} ambiguous, ${unparseableDates.length} with unreadable dates)`);
  for (const u of unparseableDates.filter((x) => x.couldBeValid)) {
    console.warn(`${TAG}: WARNING: relation ${u.id} ${u.name} has an unreadable date (start ${u.start_date}, end ${u.end_date}) and may be valid on ${date}; it is not included`);
  }

  // 2. Geometry, in batches.
  const geometry: OverpassElement[] = [];
  for (let i = 0; i < relationIds.length; i += GEOMETRY_BATCH) {
    const res = await query(geometryQuery(relationIds.slice(i, i + GEOMETRY_BATCH)));
    geometry.push(...res.elements.filter((e) => e.type === 'relation'));
    log(`geometry ${Math.min(i + GEOMETRY_BATCH, relationIds.length)}/${relationIds.length}`);
  }
  const missing = relationIds.filter((id) => !geometry.some((g) => g.id === id));
  if (missing.length > 0) throw new Error(`geometry query returned no element for relations ${missing.join(', ')}`);

  // 3. Member way tags, for the license check.
  const wayTags = await query(wayTagsQuery(relationIds));

  // All responses must come from the same database state.
  const overpassTimestamp = singleTimestamp(timestamps);

  // 4. License policy: a relation is included when it and all its member ways are accepted.
  const plan = planLicenses({
    relations: geometry.map((g) => ({ id: g.id, tags: g.tags, members: (g['members'] as Member[] | undefined) ?? [] })),
    wayTags: wayTags.elements,
    policy: LICENSE_POLICY,
  });
  const included = new Set(plan.included);
  log(`license: ${plan.included.length} included, ${plan.exclusions.length} exclusion entries (${new Set(plan.exclusions.map((e) => e.relationId)).size} relations), ${plan.unverifiedLicenses.length} unverified license rule(s) in use`);

  // 5. Assemble.
  const { features, linework, failed: assemblyFailures, warnings: assemblyWarnings } = assembleRelations(
    { elements: geometry.filter((g) => included.has(g.id)) },
    { isoDay: date },
  );
  log(`assembled ${features.length} features, ${assemblyFailures.length} failures (kept as linework), ${assemblyWarnings.length} warnings`);
  for (const f of assemblyFailures) log(`  failed ${f.id} ${f.name}: ${f.reason}`);

  // 6. Simplify polygons and failed linework together; run twice as a determinism self-check.
  const collection: FeatureCollection = { type: 'FeatureCollection', features };
  const lines: FeatureCollection = { type: 'FeatureCollection', features: linework };
  const topo = await simplifyToTopoJSON(collection, lines);
  if ((await simplifyToTopoJSON(collection, lines)) !== topo) throw new Error('simplification is not deterministic: two runs differ');
  const content = Buffer.from(topo, 'utf8');
  const gz = gzipStable(content);
  if (!gzipStable(content).equals(gz)) throw new Error('gzipStable is not deterministic');
  log(`snapshot: ${content.length} bytes TopoJSON, ${gz.length} bytes gzipped`);
  if (gz.length > MAX_SNAPSHOT_BYTES) throw new Error(`snapshot is ${gz.length} bytes, over the ${MAX_SNAPSHOT_BYTES}-byte limit; not written`);

  // 7–8. Write snapshot and provenance (keys in a fixed order).
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, SNAPSHOT_FILE), gz);
  const provenance = buildOhmProvenance({
    date,
    fetchedAt: new Date().toISOString(),
    overpassTimestamp,
    queries,
    relationIds,
    ambiguousDates,
    unparseableDates,
    licensePolicy: { path: relative(ROOT, LICENSE_POLICY_PATH).replaceAll('\\', '/'), sha256: digest(readFileSync(LICENSE_POLICY_PATH)).sha256 },
    licenseExclusions: plan.exclusions,
    attributions: plan.attributions,
    unverifiedLicenses: plan.unverifiedLicenses,
    assemblyFailures,
    assemblyWarnings,
    simplifier: `mapshaper ${packageVersion('mapshaper')} applyCommands`,
    assembler: `osmtogeojson ${packageVersion('osmtogeojson')}`,
    featureCount: features.length,
    lineworkCount: linework.length,
    files: { [SNAPSHOT_FILE]: gzDigest(gz, content) },
  });
  writeFileSync(join(outDir, PROVENANCE_FILE), `${JSON.stringify(provenance, null, 2)}\n`);
  log(`wrote ${join(outDir, SNAPSHOT_FILE)} and ${PROVENANCE_FILE}`);
}

main().catch((e: unknown) => {
  console.error(`${TAG}: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
