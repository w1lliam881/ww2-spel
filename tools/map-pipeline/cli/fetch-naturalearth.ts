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
import { EARTH_RADIUS_KM, filterAdmin1, filterLakes } from '../naturalearth';
import { digest, PROVENANCE_FILE } from '../provenance';
import { gzipStable, stableStringify } from '../stable';

/** HEAD of github.com/nvkelso/natural-earth-vector on 2026-12-14 (`git ls-remote … HEAD`). */
const NE_COMMIT = 'ca96624a56bd078437bca8184e78163e5039ad19';
/** Committer date of {@link NE_COMMIT}. */
const NE_COMMIT_DATE = '2022-06-02T00:25:00-07:00';
const NE_REPOSITORY = 'https://github.com/nvkelso/natural-earth-vector';
const LAKE_MIN_KM2 = 5000;
const ADMIN1_COUNTRIES = ['CHN', 'MNG', 'TWN'] as const;

const ROOT = resolve(import.meta.dirname, '../../..');
const OUT_DIR = join(ROOT, 'data', 'raw', 'naturalearth');
const urlOf = (name: string): string => `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_COMMIT}/geojson/${name}.geojson`;
const log = (msg: string): void => console.log(`fetch-naturalearth: ${msg}`);

type Layer = { name: string; output: string; filter: string; transform: (raw: Buffer) => Buffer; count: (out: Buffer) => string };

const featureCount = (buf: Buffer): number => (JSON.parse(buf.toString('utf8')) as FeatureCollection).features.length;
const filtered = (raw: Buffer, f: (fc: FeatureCollection) => FeatureCollection): Buffer =>
  Buffer.from(stableStringify(f(JSON.parse(raw.toString('utf8')) as FeatureCollection)), 'utf8');

const LAYERS: Layer[] = [
  {
    name: 'ne_10m_land',
    output: 'ne_10m_land.geojson.gz',
    filter: 'none: the downloaded bytes, gzipped unchanged',
    transform: (raw) => raw,
    count: (out) => `${featureCount(out)} features`,
  },
  {
    name: 'ne_50m_lakes',
    output: 'ne_50m_lakes_min5000km2.geojson.gz',
    filter: `features with spherical area >= ${LAKE_MIN_KM2} km² (d3-geo geoArea × ${EARTH_RADIUS_KM}² km², winding-independent: min(a, 4π − a)); re-serialised with sorted keys`,
    transform: (raw) => filtered(raw, (fc) => filterLakes(fc, LAKE_MIN_KM2)),
    count: (out) => `${featureCount(out)} features`,
  },
  {
    name: 'ne_10m_admin_1_states_provinces',
    output: 'ne_10m_admin_1_chn_mng_twn.geojson.gz',
    filter: `features with adm0_a3 in {${ADMIN1_COUNTRIES.join(', ')}}; re-serialised with sorted keys`,
    transform: (raw) => filtered(raw, (fc) => filterAdmin1(fc, ADMIN1_COUNTRIES)),
    count: (out) => `${featureCount(out)} features`,
  },
];

async function download(url: string): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 5000 * 3 ** (attempt - 1)));
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastError = e;
      log(`download attempt ${attempt + 1} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const files: Record<string, { sha256: string; bytes: number }> = {};
  const downloads: Record<string, { url: string; sha256: string; bytes: number; output: string; filter: string; kept: string }> = {};
  for (const layer of LAYERS) {
    const url = urlOf(layer.name);
    const raw = await download(url);
    const out = layer.transform(raw);
    const gz = gzipStable(out);
    writeFileSync(join(OUT_DIR, layer.output), gz);
    files[layer.output] = digest(gz);
    const kept = layer.count(out);
    downloads[layer.name] = { url, ...digest(raw), output: layer.output, filter: layer.filter, kept };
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
