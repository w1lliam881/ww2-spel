// @vitest-environment node
/**
 * The committed 1 January 1936 map (data/scenarios/1936-01-01/map), built by `npm run map:build`
 * from the pinned OHM and Natural Earth inputs and the curation rules.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { afterAll, describe, expect, it } from 'vitest';
import { validateBundle } from '../../src/content/validate';
import type { PolityData, RegionData, ValidationIssue } from '../../src/content/schema';
import { loadDataBundle } from '../../tools/data/validate-data';
import { buildMap, defaultMapPaths, LAND_MIN_LAT, MAP_OUTPUT_FILES, type MapPaths } from '../../tools/map-pipeline/build/buildMap';
import type { Gap, Overlap } from '../../tools/map-pipeline/curate/applyRules';
import { parseRules } from '../../tools/map-pipeline/rules/schema';
import { ROOT } from '../guardrails/root';

const MAP_DIR = join(ROOT, 'data', 'scenarios', '1936-01-01', 'map');
const RULES_FILE = join(ROOT, 'tools', 'map-pipeline', 'rules', '1936-01-01.json');
const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

type Report = { gaps: Gap[]; overlaps: Overlap[]; log: unknown[]; unresolvedCount: number };
const report = readJson<Report>(join(MAP_DIR, 'validation-report.json'));
const regions = readJson<Record<string, RegionData>>(join(MAP_DIR, 'regions.json'));
const topology = readJson<Topology>(join(MAP_DIR, 'regions.topo.json'));
const errors = (issues: ValidationIssue[]) => issues.filter((i) => i.severity === 'error');
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

const tmp: string[] = [];
afterAll(() => {
  for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
});
function tmpDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'ww2-map-'));
  tmp.push(d);
  return d;
}

describe('1936 map output', () => {
  it('has no overlaps above 1 km²', () => expect(report.overlaps.filter((o) => o.areaKm2 > 1)).toEqual([]));

  it('has no unresolved gaps above 1,000 km²', () => expect(report.gaps.filter((g) => g.resolved === 'unresolved' && g.areaKm2 > 1000)).toEqual([]));

  it('every region id in topology exists in regions.json and vice versa', () => {
    const object = topology.objects['regions'] as GeometryCollection;
    expect(Object.keys(topology.objects)).toEqual(['regions']);
    const ids = object.geometries.map((g) => String(g.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(Object.keys(regions).sort());
  });

  it('bundle validates with zero errors', () => expect(errors(validateBundle(loadDataBundle()))).toEqual([]));

  it('topology file is at most 2 MB uncompressed', () => {
    expect(statSync(join(MAP_DIR, 'regions.topo.json')).size).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it('every rule cites at least one source (subtract: when it encodes a historical claim), and every cited source exists in sources.json', () => {
    const rules = parseRules(readJson<unknown>(RULES_FILE));
    const sources = readJson<Record<string, unknown>>(join(ROOT, 'data', 'sources.json'));
    const missing: string[] = [];
    rules.forEach((r, i) => {
      const cited = r.op === 'subtract' ? (r.sources ?? []) : r.sources;
      if (r.op !== 'subtract') expect(cited.length, `rule ${i}`).toBeGreaterThan(0);
      for (const s of cited) if (!Object.hasOwn(sources, s)) missing.push(`rule ${i}: ${s}`);
    });
    expect(missing).toEqual([]);
    // Data review M6: the subtract rules that encode a historical claim cite it.
    const claimSubtracts: [from: string, minus: string][] = [
      ['ALB', 'ITA'],
      ['EGY', 'SUD'],
      ['GER', 'LUX'],
      ['NOR', 'SOV'],
    ];
    for (const [from, minus] of claimSubtracts) {
      const rule = rules.find((r) => r.op === 'subtract' && r.from === from && r.minus.includes(minus));
      expect(rule, `subtract ${from} minus ${minus}`).toBeDefined();
      expect(rule!.op === 'subtract' && (rule!.sources ?? []).length > 0, `subtract ${from} minus ${minus} cites a source`).toBe(true);
    }
  });

  it('every arc of regions.topo.json is used by some region (review m-2)', () => {
    const used = new Set<number>();
    const walk = (x: unknown): void => {
      if (typeof x === 'number') used.add(x < 0 ? ~x : x);
      else if (Array.isArray(x)) x.forEach(walk);
    };
    for (const g of (topology.objects['regions'] as unknown as { geometries: { arcs?: unknown }[] }).geometries) walk(g.arcs);
    expect(used.size).toBe(topology.arcs.length);
  });

  it('the validation report counts its unresolved gaps and gives each gap a distinct near point (the seam double count itself is guarded by the prepareLand seam test in buildMap.test.ts)', () => {
    expect(report.unresolvedCount).toBe(report.gaps.filter((g) => g.resolved === 'unresolved').length);
    const nears = report.gaps.map((g) => g.near.join(','));
    expect(new Set(nears).size).toBe(nears.length);
  });

  it(`has no land south of latitude ${LAND_MIN_LAT}° (ruling R31: Antarctica is out of Stage 1 scope)`, () => {
    expect(LAND_MIN_LAT).toBe(-60);
    const { scale, translate } = topology.transform ?? { scale: [1, 1], translate: [0, 0] };
    let minLat = Infinity;
    for (const arc of topology.arcs) {
      let y = 0;
      for (const p of arc) {
        y = topology.transform ? y + p[1]! : p[1]!;
        minLat = Math.min(minLat, y * scale[1] + translate[1]);
      }
    }
    expect(minLat).toBeGreaterThanOrEqual(LAND_MIN_LAT - 1e-6);
  });

  it('territory claims mirror the owner polity’s sovereignty_claimed_by relationships (ruling R32)', () => {
    const polities = loadDataBundle().polities;
    for (const r of Object.values(regions)) {
      if (r.kind !== 'territory' || r.owner === null) continue;
      const owner = polities[r.owner] as PolityData;
      const claimants = [...new Set(owner.relationships.filter((rel) => rel.type === 'sovereignty_claimed_by').map((rel) => rel.with))].sort();
      expect(r.claims, r.id).toEqual(claimants);
    }
    for (const id of ['R_TIB', 'R_MNG', 'R_MAN']) expect(regions[id]?.claims, id).toEqual(['CHN']);
  });
});

describe('1936 Chinese regional regimes (Task 7, owner decision CP-B; docs/research/china-1936-factions.md)', () => {
  const polities = loadDataBundle().polities;
  /** id → [legal status, the relationships it must have]. */
  const factions: [id: string, status: string, relationships: [type: string, target: string][]][] = [
    ['SHX', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['GXI', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['GDG', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['YUN', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['SCH', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['XIN', 'autonomous_regime', [['nominal_authority_of', 'CHN'], ['client_of', 'SOV']]],
    ['QIN', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['NXA', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['XIK', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['HBC', 'autonomous_regime', [['nominal_authority_of', 'CHN']]],
    ['CSR', 'unrecognised_state', [['sovereignty_claimed_by', 'CHN']]],
    ['EHB', 'unrecognised_state', [['client_of', 'JPN'], ['sovereignty_claimed_by', 'CHN']]],
  ];

  it.each(factions)('%s is a playable %s with its own approximate region', (id, status, relationships) => {
    const p = polities[id] as PolityData | undefined;
    expect(p, id).toBeDefined();
    expect(p!.legalStatus.value).toBe(status);
    expect(p!.playability.playable).toBe(true);
    for (const [type, other] of relationships) expect(p!.relationships.some((r) => r.type === type && r.with === other), `${id} ${type} ${other}`).toBe(true);
    // Owner decision 17: every new fact is single source (Wikipedia), so none may be verified, and each
    // estimated fact carries the house single-source note. Relationship facts included.
    const facts: [string, { confidence?: unknown; note?: unknown }][] = [
      ...Object.entries(p!).filter(([, v]) => (v as { confidence?: unknown } | null)?.confidence !== undefined),
      ...p!.relationships.map((r, i): [string, { confidence?: unknown; note?: unknown }] => [`relationships.${i} (${r.type} ${r.with})`, r.fact]),
    ] as [string, { confidence?: unknown; note?: unknown }][];
    expect(facts.length).toBeGreaterThan(p!.relationships.length);
    for (const [field, fact] of facts) {
      expect(fact.confidence, `${id}.${field}`).not.toBe('verified');
      if (fact.confidence === 'estimated') expect(String(fact.note), `${id}.${field}`).toContain('single source; not cross-checked');
    }
    expect(regions[`R_${id}`]).toMatchObject({ kind: 'territory', owner: id, boundaryBasis: 'approximate' });
  });

  it('factions away from the Tibet border do not inherit the sources of the Tibet redraw (review I1)', () => {
    const tibetSources = ['wp-kham', 'wp-xikang', 'wp-sino-tibetan-war-of-1930-1932', 'wp-qinghai-tibet-war', 'wp-tibet-1912-1951'];
    for (const id of ['SHX', 'GXI', 'GDG', 'NXA', 'CSR', 'HBC', 'EHB']) {
      expect(regions[`R_${id}`]?.sources.filter((s) => tibetSources.includes(s)), `R_${id}`).toEqual([]);
    }
  });

  it('China and Tibet, which the factions are carved from, are approximate too (ruling R27; Tibet option A)', () => {
    expect(regions['R_CHN']?.boundaryBasis).toBe('approximate');
    expect(regions['R_TIB']?.boundaryBasis).toBe('approximate');
  });

  it('the India–Tibet and Bhutan–Tibet disputed zones are the same size as before Tibet was redrawn', () => {
    const area = (id: string) => (report.log as { op: string; detail: string; areaKm2?: number }[]).find((e) => e.op === 'zone' && e.detail.startsWith(`${id}:`))?.areaKm2;
    expect(area('R_DISPUTED_IND_TIB')).toBeCloseTo(3242.81335, 2);
    expect(area('R_DISPUTED_BHU_TIB')).toBeCloseTo(1275.56516, 2);
  });
});

describe('map:build', () => {
  it(
    'map build is reproducible: two runs of map:build give byte-identical outputs, equal to the committed files',
    async () => {
      const paths = defaultMapPaths(ROOT);
      const first = await buildMap(paths);
      const second = await buildMap(paths);
      for (const file of MAP_OUTPUT_FILES) {
        expect(sha256(second[file]!), `${file}: second run`).toBe(sha256(first[file]!));
        expect(sha256(first[file]!), `${file}: committed file is stale; run npm run map:build`).toBe(sha256(readFileSync(join(MAP_DIR, file), 'utf8')));
      }
    },
    180_000,
  );

  it('build fails when a pinned input does not match its provenance sha256', async () => {
    const paths = defaultMapPaths(ROOT);
    const ohmDir = tmpDir();
    cpSync(paths.ohmDir, ohmDir, { recursive: true });
    const snapshot = join(ohmDir, 'snapshot.topo.json.gz');
    const bytes = readFileSync(snapshot);
    const at = bytes.length - 5;
    bytes.writeUInt8(bytes.readUInt8(at) ^ 0xff, at);
    writeFileSync(snapshot, bytes);
    await expect(buildMap({ ...paths, ohmDir })).rejects.toThrow(/snapshot\.topo\.json\.gz.*provenance/s);

    const neDir = tmpDir();
    cpSync(paths.naturalEarthDir, neDir, { recursive: true });
    rmSync(join(neDir, 'ne_10m_land.geojson.gz'));
    await expect(buildMap({ ...paths, naturalEarthDir: neDir })).rejects.toThrow(/ne_10m_land\.geojson\.gz.*provenance/s);
  });

  it('build fails when the license policy differs from the one recorded in the OHM provenance', async () => {
    const paths: MapPaths = defaultMapPaths(ROOT);
    const policy = join(tmpDir(), 'license-policy.json');
    writeFileSync(policy, readFileSync(paths.licensePolicy, 'utf8').replace('"rules"', '"rules" '));
    expect(existsSync(policy)).toBe(true);
    await expect(buildMap({ ...paths, licensePolicy: policy })).rejects.toThrow(/license policy.*sha256/i);
  });
});
