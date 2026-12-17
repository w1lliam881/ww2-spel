/**
 * The offline map build (`npm run map:build`): pinned OHM snapshot + Natural Earth + the curation
 * rules → `regions.topo.json`, `regions.json` and `validation-report.json`.
 *
 * Steps:
 *   1. Refuse to run unless every pinned input matches its provenance.json, and the license policy
 *      file is the one the OHM snapshot was fetched under (its sha256 is in the OHM provenance).
 *   2. Prepare the land (ruling R31: clipped to latitude ≥ {@link LAND_MIN_LAT}; Antarctica is out of
 *      Stage 1 scope) and dissolve it, so that two Natural Earth land parts sharing an edge are one
 *      piece and a gap across their seam is reported once.
 *   3. `applyRules` (curate/applyRules.ts).
 *   4. Territory claims are derived from the owner polity's `sovereignty_claimed_by` relationships
 *      (ruling R32); zones keep their explicit claims.
 *   5. Serialise. regions.json and the report are `stableStringify`d; the topology is simplified and
 *      quantised by mapshaper (shared arcs, so neighbours stay consistent), with object keys sorted.
 *
 * `buildMap` returns the file contents and writes nothing; the CLI (cli/build-map.ts) writes them.
 * Nothing time-dependent enters the outputs, so two runs are byte-identical.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Feature, FeatureCollection, GeoJSON } from 'geojson';
import mapshaper from 'mapshaper';
import type { Topology } from 'topojson-specification';
import { polityDataSchema, type PolityData, type PolityId } from '../../../src/content/schema/polity';
import type { RegionData, RegionId } from '../../../src/content/schema/region';
import { applyRules, NOT_A_RULE, type CurationResult } from '../curate/applyRules';
import { snapshotFeatures } from '../ohm/snapshot';
import { PROVENANCE_FILE, verifyProvenance } from '../provenance';
import { parseRules } from '../rules/schema';
import { stableStringify } from '../stable';
import { REGIONS_FILE, REPORT_FILE, TOPOLOGY_FILE, TOPOLOGY_OBJECT, type MapOutputFile } from './files';

/** Ruling R31: land south of this latitude (Antarctica) is out of Stage 1 scope. */
export const LAND_MIN_LAT = -60;

export { MAP_OUTPUT_FILES, REGIONS_FILE, REPORT_FILE, TOPOLOGY_FILE, TOPOLOGY_OBJECT, type MapOutputFile } from './files';

/**
 * Output simplification (topology-preserving, so shared borders stay shared): Douglas–Peucker at this
 * tolerance, keeping every region's shapes, then quantised to {@link TOPOLOGY_QUANTIZATION} steps per
 * axis. 1 km keeps regions.topo.json under 2 MB (about 1.5 MB) and keeps the coastal checkpoints
 * (Reykjavík, Hong Kong, Macau) inside their regions, which 1.5 km and 2.5 km do not; the curation itself (gaps, overlaps) runs on the
 * full-resolution geometry and is reported in validation-report.json.
 */
export const TOPOLOGY_SIMPLIFY = 'dp interval=1000 keep-shapes';
export const TOPOLOGY_QUANTIZATION = 100000;

const OHM_SNAPSHOT = 'snapshot.topo.json.gz';
const NE_LAND = 'ne_10m_land.geojson.gz';
const NE_LAKES = 'ne_50m_lakes_min5000km2.geojson.gz';
const NE_ADMIN0 = 'ne_10m_admin_0_aus_nam_png_sau_tgo_yem.geojson.gz';
const NE_ADMIN1 = 'ne_10m_admin_1_chn_mng_omn_png_twn.geojson.gz';

export type MapPaths = {
  /** data/raw/ohm/<date>: the pinned snapshot and its provenance.json. */
  ohmDir: string;
  /** data/raw/naturalearth: land, lakes, admin-0, admin-1 and provenance.json. */
  naturalEarthDir: string;
  /** The license policy the snapshot must have been fetched under. */
  licensePolicy: string;
  /** The curation rules (rules/schema.ts); files named by rules are resolved relative to it. */
  rules: string;
  /** polities/*.json, read for the claims of each territory (ruling R32). */
  polityDir: string;
  /** Where the CLI writes the outputs. */
  outDir: string;
};

export function defaultMapPaths(root: string): MapPaths {
  return {
    ohmDir: join(root, 'data', 'raw', 'ohm', '1936-01-01'),
    naturalEarthDir: join(root, 'data', 'raw', 'naturalearth'),
    licensePolicy: join(root, 'tools', 'map-pipeline', 'ohm', 'license-policy.json'),
    rules: join(root, 'tools', 'map-pipeline', 'rules', '1936-01-01.json'),
    polityDir: join(root, 'data', 'scenarios', '1936-01-01', 'polities'),
    outDir: join(root, 'data', 'scenarios', '1936-01-01', 'map'),
  };
}

export type ValidationReport = Pick<CurationResult, 'gaps' | 'overlaps' | 'log'> & { unresolvedCount: number };

const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');
const readGzJson = <T>(file: string): T => JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as T;

/**
 * Step 1. Throws, listing every problem, if a pinned input differs from its provenance.json or the
 * license policy differs from the one recorded in the OHM provenance.
 */
export function checkInputs(paths: Pick<MapPaths, 'ohmDir' | 'naturalEarthDir' | 'licensePolicy'>): void {
  const problems: string[] = [];
  for (const dir of [paths.ohmDir, paths.naturalEarthDir]) {
    for (const m of verifyProvenance(dir)) problems.push(`${join(dir, m.file)} does not match ${PROVENANCE_FILE}: expected ${m.expected}, got ${m.actual}`);
  }
  if (problems.length === 0) {
    const prov = JSON.parse(readFileSync(join(paths.ohmDir, PROVENANCE_FILE), 'utf8')) as { licensePolicy?: { sha256?: unknown } };
    const expected = prov.licensePolicy?.sha256;
    const actual = sha256(readFileSync(paths.licensePolicy));
    if (expected !== actual) {
      problems.push(`license policy ${paths.licensePolicy} has sha256 ${actual}, but the OHM snapshot was fetched under sha256 ${String(expected)}; re-run map:fetch or restore the policy`);
    }
  }
  if (problems.length > 0) throw new Error(`map:build: pinned inputs do not match their provenance:\n  ${problems.join('\n  ')}`);
}

/** Step 2: land clipped to latitude ≥ {@link LAND_MIN_LAT} and dissolved into one feature. */
export async function prepareLand(land: FeatureCollection): Promise<Feature> {
  const out = await mapshaper.applyCommands(`-quiet -i land.json -clip bbox=-180,${LAND_MIN_LAT},180,90 -dissolve2 -o out.json geojson-type=FeatureCollection`, {
    'land.json': structuredClone(land),
  });
  const content = out['out.json'];
  if (content === undefined) throw new Error('prepareLand: mapshaper produced no output');
  const features = (JSON.parse(content.toString()) as FeatureCollection).features;
  if (features.length !== 1) throw new Error(`prepareLand: expected one dissolved land feature, got ${features.length}`);
  return features[0]!;
}

type ClaimSource = Pick<PolityData, 'relationships'>;

/**
 * Step 4 (ruling R32): every territory's claims are the sorted, unique `sovereignty_claimed_by`
 * targets of its owner. Zones keep their explicit claims. Throws for a territory whose owner is not
 * a polity.
 */
export function deriveClaims(regions: Record<RegionId, RegionData>, polities: Record<PolityId, ClaimSource>): Record<RegionId, RegionData> {
  const out: Record<RegionId, RegionData> = {};
  for (const [id, r] of Object.entries(regions)) {
    if (r.kind !== 'territory' || r.owner === null) {
      out[id] = r;
      continue;
    }
    const owner = Object.hasOwn(polities, r.owner) ? polities[r.owner] : undefined;
    if (!owner) throw new Error(`deriveClaims: territory ${id} is owned by ${r.owner}, which has no polity file`);
    const claims = [...new Set(owner.relationships.filter((rel) => rel.type === 'sovereignty_claimed_by').map((rel) => rel.with))].sort();
    out[id] = { ...r, claims };
  }
  return out;
}

/**
 * The relationships of every polity file in `dir`, each file checked against the polity schema, so a
 * malformed file stops the build instead of silently giving its territory no claims (review m-5).
 */
export function readPolities(dir: string): Record<PolityId, ClaimSource> {
  const out: Record<PolityId, ClaimSource> = {};
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const file = join(dir, name);
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      throw new Error(`map:build: ${file} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
    const parsed = polityDataSchema.safeParse(json);
    if (!parsed.success) {
      const problems = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
      throw new Error(`map:build: ${file} is not a valid polity: ${problems}`);
    }
    out[name.replace(/\.json$/, '')] = { relationships: parsed.data.relationships };
  }
  return out;
}

/**
 * Removes the arcs no geometry references (mapshaper's simplification can leave some, review m-2) and
 * renumbers the references; a reversed reference `~i` stays reversed. Arc order is kept.
 */
export function pruneUnusedArcs(topology: Topology): Topology {
  const used = new Set<number>();
  const visit = (x: unknown, fn: (i: number) => number): unknown => (typeof x === 'number' ? fn(x) : Array.isArray(x) ? x.map((y) => visit(y, fn)) : x);
  const objects = Object.values(topology.objects) as unknown as { geometries?: { arcs?: unknown }[] }[];
  for (const o of objects) for (const g of o.geometries ?? []) visit(g.arcs, (i) => (used.add(i < 0 ? ~i : i), i));
  if (used.size === topology.arcs.length) return topology;
  const index = new Map<number, number>();
  const arcs = topology.arcs.filter((_, i) => used.has(i));
  [...used].sort((a, b) => a - b).forEach((old, n) => index.set(old, n));
  const remap = (i: number): number => (i < 0 ? ~index.get(~i)! : index.get(i)!);
  const out = structuredClone(topology);
  out.arcs = arcs;
  for (const o of Object.values(out.objects) as unknown as { geometries?: { arcs?: unknown }[] }[]) {
    for (const g of o.geometries ?? []) if (g.arcs !== undefined) g.arcs = visit(g.arcs, remap);
  }
  return out;
}

/** Step 5: the regions as one topology-preserving, simplified and quantised TopoJSON object. */
async function toTopology(result: CurationResult): Promise<string> {
  const input: FeatureCollection = {
    type: 'FeatureCollection',
    features: result.regions.map((r) => ({ type: 'Feature', properties: { id: r.properties.id }, geometry: r.geometry })),
  };
  const command = `-quiet -i ${TOPOLOGY_OBJECT}.json -simplify ${TOPOLOGY_SIMPLIFY} -o ${TOPOLOGY_FILE} format=topojson id-field=id drop-table quantization=${TOPOLOGY_QUANTIZATION} fix-geometry`;
  const out = await mapshaper.applyCommands(command, { [`${TOPOLOGY_OBJECT}.json`]: input });
  const content = out[TOPOLOGY_FILE];
  if (content === undefined) throw new Error(`map:build: mapshaper produced no ${TOPOLOGY_FILE}`);
  const topology = JSON.parse(content.toString()) as Topology;
  const names = Object.keys(topology.objects);
  if (names.length !== 1 || names[0] !== TOPOLOGY_OBJECT) throw new Error(`map:build: expected one topology object "${TOPOLOGY_OBJECT}", got ${names.join(', ')}`);
  return stableStringify(pruneUnusedArcs(topology));
}

/** Runs the whole build and returns the output files' contents, keyed by file name. */
export async function buildMap(paths: MapPaths): Promise<Record<MapOutputFile, string>> {
  checkInputs(paths);
  const snapshot = snapshotFeatures(readGzJson<Topology>(join(paths.ohmDir, OHM_SNAPSHOT)));
  const land = await prepareLand(readGzJson<FeatureCollection>(join(paths.naturalEarthDir, NE_LAND)));
  const lakes = readGzJson<FeatureCollection>(join(paths.naturalEarthDir, NE_LAKES)).features;
  const admin0 = readGzJson<FeatureCollection>(join(paths.naturalEarthDir, NE_ADMIN0)).features;
  const admin1 = readGzJson<FeatureCollection>(join(paths.naturalEarthDir, NE_ADMIN1)).features;
  const rules = parseRules(JSON.parse(readFileSync(paths.rules, 'utf8')) as unknown);
  const rulesDir = dirname(resolve(paths.rules));
  const loadFile = (file: string): GeoJSON => JSON.parse(readFileSync(resolve(rulesDir, file), 'utf8')) as GeoJSON;

  const result = await applyRules(snapshot, rules, land, lakes, admin1, { loadFile, admin0 });

  const curated: Record<RegionId, RegionData> = {};
  for (const r of result.regions) curated[r.properties.id] = r.properties;
  const regions = deriveClaims(curated, readPolities(paths.polityDir));
  const scope = { rule: NOT_A_RULE, op: 'scope', detail: `land clipped to latitude ≥ ${LAND_MIN_LAT}° before curation: Antarctica is out of Stage 1 scope (ruling R31)` };
  const report: ValidationReport = {
    gaps: result.gaps,
    overlaps: result.overlaps,
    log: [scope, ...result.log],
    unresolvedCount: result.gaps.filter((g) => g.resolved === 'unresolved').length,
  };
  return {
    [TOPOLOGY_FILE]: `${await toTopology(result)}\n`,
    [REGIONS_FILE]: `${stableStringify(regions, 2)}\n`,
    [REPORT_FILE]: `${stableStringify(report, 1)}\n`,
  };
}
