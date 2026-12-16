/**
 * map:fetch (Natural Earth part): downloads the Natural Earth layers the map pipeline needs from
 * the nvkelso/natural-earth-vector repository at a pinned commit, filters them and writes gzipped
 * copies plus `provenance.json` to `data/raw/naturalearth/`.
 *
 *   tsx tools/map-pipeline/cli/fetch-naturalearth.ts
 *
 * Natural Earth is public domain. Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FeatureCollection } from 'geojson';
import { assertFetchEnvironment, fetchWithRetry } from '../http';
import { dropReservoirs, EARTH_RADIUS_KM, filterAdmin0, filterAdmin1, filterLakes } from '../naturalearth';
import { digest, gzDigest, PROVENANCE_FILE, type GzFileDigest } from '../provenance';
import { gzipStable, stableStringify } from '../stable';

/** HEAD of github.com/nvkelso/natural-earth-vector on 2026-12-14 (`git ls-remote … HEAD`). */
const NE_COMMIT = 'ca96624a56bd078437bca8184e78163e5039ad19';
/** Committer date of {@link NE_COMMIT}. */
const NE_COMMIT_DATE = '2022-06-02T00:25:00-07:00';
const NE_REPOSITORY = 'https://github.com/nvkelso/natural-earth-vector';
const LAKE_MIN_KM2 = 5000;
/**
 * Admin-1 units for China, Mongolia and Taiwan (Task 7 factions), Oman (the Interior Oman zone, ruling
 * R35) and Papua New Guinea (Papua and New Guinea, ruling R34).
 */
const ADMIN1_COUNTRIES = ['CHN', 'MNG', 'OMN', 'PNG', 'TWN'] as const;
/**
 * Admin-0 countries used as approximate 1936 boundaries (ruling R34): Namibia (South West Africa),
 * Papua New Guinea (the Territory of New Guinea), Saudi Arabia (the Kuwait–Najd neutral zone) and Togo
 * (French Togoland); Australia, so that islands nearer Australia than Papua New Guinea stay with it
 * when carve residue is assigned (ruling R39); and Yemen, for the land west of the modern Oman–Yemen
 * line in the Oman gap (ruling R40).
 */
const ADMIN0_COUNTRIES = ['AUS', 'NAM', 'PNG', 'SAU', 'TGO', 'YEM'] as const;

const ROOT = resolve(import.meta.dirname, '../../..');
const OUT_DIR = join(ROOT, 'data', 'raw', 'naturalearth');
const urlOf = (name: string): string => `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_COMMIT}/geojson/${name}.geojson`;
const TAG = 'fetch-naturalearth';
const log = (msg: string): void => console.log(`${TAG}: ${msg}`);

type Layer = { name: string; output: string; filter: string; transform: (raw: Buffer) => { out: Buffer; dropped?: string[] }; count: (out: Buffer) => string };

const featureCount = (buf: Buffer): number => (JSON.parse(buf.toString('utf8')) as FeatureCollection).features.length;
const serialise = (fc: FeatureCollection): Buffer => Buffer.from(stableStringify(fc), 'utf8');
const parse = (raw: Buffer): FeatureCollection => JSON.parse(raw.toString('utf8')) as FeatureCollection;

const LAYERS: Layer[] = [
  {
    name: 'ne_10m_land',
    output: 'ne_10m_land.geojson.gz',
    filter: 'none: the downloaded bytes, gzipped unchanged',
    transform: (raw) => ({ out: raw }),
    count: (out) => `${featureCount(out)} features`,
  },
  {
    name: 'ne_50m_lakes',
    output: 'ne_50m_lakes_min5000km2.geojson.gz',
    filter: `features with spherical area >= ${LAKE_MIN_KM2} km² (d3-geo geoArea × ${EARTH_RADIUS_KM}² km², winding-independent: min(a, 4π − a)), then every featurecla=Reservoir dropped (mostly created after 1936; Natural Earth has no fill date); re-serialised with sorted keys`,
    transform: (raw) => {
      const { kept, dropped } = dropReservoirs(filterLakes(parse(raw), LAKE_MIN_KM2));
      return { out: serialise(kept), dropped };
    },
    count: (out) => `${featureCount(out)} features`,
  },
  {
    name: 'ne_10m_admin_0_countries',
    output: 'ne_10m_admin_0_aus_nam_png_sau_tgo_yem.geojson.gz',
    filter: `features with ADM0_A3 in {${ADMIN0_COUNTRIES.join(', ')}}; re-serialised with sorted keys`,
    transform: (raw) => ({ out: serialise(filterAdmin0(parse(raw), ADMIN0_COUNTRIES)) }),
    count: (out) => `${featureCount(out)} features`,
  },
  {
    name: 'ne_10m_admin_1_states_provinces',
    output: 'ne_10m_admin_1_chn_mng_omn_png_twn.geojson.gz',
    filter: `features with adm0_a3 in {${ADMIN1_COUNTRIES.join(', ')}}; re-serialised with sorted keys`,
    transform: (raw) => ({ out: serialise(filterAdmin1(parse(raw), ADMIN1_COUNTRIES)) }),
    count: (out) => `${featureCount(out)} features`,
  },
];

async function download(url: string): Promise<Buffer> {
  return fetchWithRetry(url, {}, async (res) => Buffer.from(await res.arrayBuffer()), { timeoutMs: 300_000, backoffMs: 5_000, log });
}

async function main(): Promise<void> {
  assertFetchEnvironment(TAG);
  mkdirSync(OUT_DIR, { recursive: true });
  const files: Record<string, GzFileDigest> = {};
  const downloads: Record<string, { url: string; sha256: string; bytes: number; output: string; filter: string; kept: string; dropped?: string[] }> = {};
  for (const layer of LAYERS) {
    const url = urlOf(layer.name);
    const raw = await download(url);
    const { out, dropped } = layer.transform(raw);
    const gz = gzipStable(out);
    writeFileSync(join(OUT_DIR, layer.output), gz);
    files[layer.output] = gzDigest(gz, out);
    const kept = layer.count(out);
    downloads[layer.name] = { url, ...digest(raw), output: layer.output, filter: layer.filter, kept, ...(dropped ? { dropped } : {}) };
    log(`${layer.name}: ${raw.length} bytes downloaded → ${layer.output} ${gz.length} bytes (${kept})`);
  }
  const provenance = {
    source: 'Natural Earth (public domain)',
    repository: NE_REPOSITORY,
    commit: NE_COMMIT,
    commitDate: NE_COMMIT_DATE,
    fetchedAt: new Date().toISOString(),
    downloads,
    files,
  };
  writeFileSync(join(OUT_DIR, PROVENANCE_FILE), `${JSON.stringify(provenance, null, 2)}\n`);
  log(`wrote ${Object.keys(files).length} files and ${PROVENANCE_FILE} to ${OUT_DIR}`);
}

main().catch((e: unknown) => {
  console.error(`fetch-naturalearth: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
