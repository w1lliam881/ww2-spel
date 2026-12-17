// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { Topology } from 'topojson-specification';
import { afterEach, describe, expect, it } from 'vitest';
import type { PolityData, RegionData } from '../../src/content/schema';
import { deriveClaims, LAND_MIN_LAT, prepareLand, pruneUnusedArcs, readPolities } from '../../tools/map-pipeline/build/buildMap';
import { applyRules } from '../../tools/map-pipeline/curate/applyRules';
import { areaKm2 } from '../../tools/map-pipeline/curate/area';
import { minimalBundle, pol } from '../content/fixtures/minimalBundle';

const square = (x0: number, y0: number, x1: number, y1: number): Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [x0, y0],
      [x0, y1],
      [x1, y1],
      [x1, y0],
      [x0, y0],
    ],
  ],
});
const land = (...polygons: Polygon[]): FeatureCollection => ({ type: 'FeatureCollection', features: polygons.map((geometry) => ({ type: 'Feature', properties: {}, geometry })) });
const relation = (id: number, geometry: Polygon): Feature => ({ type: 'Feature', properties: { ohmRelation: id, name: `R${id}` }, geometry });
const polygonsOf = (f: Feature): number[][][][] => {
  const g = f.geometry as Polygon | MultiPolygon;
  return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
};

describe('prepareLand', () => {
  it(`clips land to latitude ≥ ${LAND_MIN_LAT}° (ruling R31)`, async () => {
    const out = await prepareLand(land(square(0, -70, 2, -50)));
    const lats = polygonsOf(out).flat(2).map((p) => p[1]!);
    expect(Math.min(...lats)).toBe(-60);
    expect(Math.max(...lats)).toBe(-50);
  });

  it('drops land entirely south of the limit', async () => {
    const out = await prepareLand(land(square(0, -80, 2, -65), square(10, 0, 11, 1)));
    expect(polygonsOf(out)).toHaveLength(1);
  });

  it('merges land parts that share an edge, so a gap across the seam is one gap, not two', async () => {
    // Two Natural Earth land parts meeting along x = 1 (like the seam at Jebel Ali); one region covers the
    // west half of each, so the uncovered east strip crosses the seam.
    const prepared = await prepareLand(land(square(0, 0, 1, 1), square(1, 0, 2, 1)));
    expect(polygonsOf(prepared)).toHaveLength(1);
    const rules = [{ op: 'assign' as const, ohmRelation: 1, polity: 'AAA', sources: ['s'] }];
    const r = await applyRules([relation(1, square(0, 0, 1.5, 1))], rules, prepared, []);
    const gaps = r.gaps.filter((g) => g.resolved !== 'auto');
    expect(gaps).toHaveLength(1);
    expect(gaps[0]!.areaKm2).toBeCloseTo(areaKm2(square(1.5, 0, 2, 1)), 3);
  });
});

describe('deriveClaims (ruling R32)', () => {
  const rel = (type: string, w: string) => ({ type, with: w, fact: { value: true, confidence: 'estimated', sources: ['s'], note: 'n' } });
  const polity = (id: string, relationships: ReturnType<typeof rel>[]) => ({ id, relationships }) as unknown as PolityData;
  const region = (id: string, owner: string | null, kind: RegionData['kind'] = 'territory', claims: string[] = []): RegionData => ({
    id,
    kind,
    owner,
    controller: owner,
    claims,
    boundaryBasis: 'historical',
    sources: [],
  });

  it('gives each territory the sorted, unique sovereignty_claimed_by targets of its owner', () => {
    const polities = {
      TIB: polity('TIB', [rel('sovereignty_claimed_by', 'CHN')]),
      MNG: polity('MNG', [rel('client_of', 'SOV'), rel('sovereignty_claimed_by', 'CHN')]),
      XXX: polity('XXX', [rel('sovereignty_claimed_by', 'ZZZ'), rel('sovereignty_claimed_by', 'AAA'), rel('sovereignty_claimed_by', 'ZZZ')]),
      CHN: polity('CHN', []),
    };
    const out = deriveClaims({ R_TIB: region('R_TIB', 'TIB'), R_MNG: region('R_MNG', 'MNG'), R_XXX: region('R_XXX', 'XXX'), R_CHN: region('R_CHN', 'CHN') }, polities);
    expect(out['R_TIB']!.claims).toEqual(['CHN']);
    expect(out['R_MNG']!.claims).toEqual(['CHN']);
    expect(out['R_XXX']!.claims).toEqual(['AAA', 'ZZZ']);
    expect(out['R_CHN']!.claims).toEqual([]);
  });

  it('keeps the explicit claims of zones', () => {
    const polities = { BOL: polity('BOL', [rel('sovereignty_claimed_by', 'PAR')]) };
    const out = deriveClaims({ R_DISPUTED_X: region('R_DISPUTED_X', null, 'disputed_zone', ['BOL', 'PAR']) }, polities);
    expect(out['R_DISPUTED_X']!.claims).toEqual(['BOL', 'PAR']);
  });

  it('throws for a territory whose owner is not a polity', () => {
    expect(() => deriveClaims({ R_NOPE: region('R_NOPE', 'NOPE') }, {})).toThrow(/R_NOPE.*NOPE/);
  });
});

describe('readPolities (review m-5)', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const dirWith = (files: Record<string, unknown>): string => {
    const dir = mkdtempSync(join(tmpdir(), 'ww2-polities-'));
    dirs.push(dir);
    for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
    return dir;
  };

  it('reads the relationships of every valid polity file', () => {
    const bundle = minimalBundle();
    const out = readPolities(dirWith({ 'AAA.json': pol(bundle, 'AAA'), 'BBB.json': pol(bundle, 'BBB') }));
    expect(Object.keys(out)).toEqual(['AAA', 'BBB']);
    expect(out['BBB']!.relationships).toEqual(pol(bundle, 'BBB').relationships);
  });

  it('throws, naming the file, for a polity whose relationships are malformed instead of reading them as none', () => {
    const bundle = minimalBundle();
    const broken = { ...pol(bundle, 'BBB'), relationships: 'none' };
    expect(() => readPolities(dirWith({ 'AAA.json': pol(bundle, 'AAA'), 'BBB.json': broken }))).toThrow(/BBB\.json.*relationships/);
  });

  it('throws for a file that is not JSON', () => {
    expect(() => readPolities(dirWith({ 'AAA.json': '{ nope' }))).toThrow(/AAA\.json/);
  });
});

describe('pruneUnusedArcs (review m-2)', () => {
  it('drops arcs no geometry references and renumbers the rest, keeping reversed references reversed', () => {
    const topology = {
      type: 'Topology',
      arcs: [
        [[0, 0], [1, 0]],
        [[5, 5], [1, 1]],
        [[1, 0], [0, 1]],
        [[9, 9], [1, 1]],
      ],
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'R_A', arcs: [[0, 2, ~0]] },
            { type: 'MultiPolygon', id: 'R_B', arcs: [[[~2]], [[2]]] },
          ],
        },
      },
    } as unknown as Topology;
    const out = pruneUnusedArcs(topology);
    expect(out.arcs).toEqual([
      [[0, 0], [1, 0]],
      [[1, 0], [0, 1]],
    ]);
    const [a, b] = (out.objects['regions'] as unknown as { geometries: { arcs: unknown }[] }).geometries;
    expect(a!.arcs).toEqual([[0, 1, ~0]]);
    expect(b!.arcs).toEqual([[[~1]], [[1]]]);
  });

  it('returns a topology whose arcs are all referenced unchanged', () => {
    const topology = { type: 'Topology', arcs: [[[0, 0], [1, 0]]], objects: { regions: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', id: 'R_A', arcs: [[0]] }] } } } as unknown as Topology;
    expect(pruneUnusedArcs(topology)).toEqual(topology);
  });
});
