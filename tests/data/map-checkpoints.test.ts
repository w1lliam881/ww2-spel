// @vitest-environment node
/**
 * Location checkpoints: each place in data/scenarios/1936-01-01/map/checkpoints.json is located in
 * regions.topo.json (point in polygon), its region's owner is read from regions.json, and the owner is
 * compared with `expectPolity` exactly, or its top overlord (engine `topOverlord`) with `expectTop`.
 *
 * PLAN_ROWS is the Stage 1 plan's checkpoint table (Task 6). Ruling R30: a row whose source contradicts
 * the plan is not added and not altered, but recorded in docs/research/owner-review-stage1.md. So every
 * plan row is either in checkpoints.json with exactly the plan's expectation, or named there.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Position } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import type { RegionData } from '../../src/content/schema';
import { toScenarioInput } from '../../src/content/toScenarioInput';
import { createInitialState, topOverlord } from '../../src/engine';
import { loadDataBundle } from '../../tools/data/validate-data';
import { pointInPolygon } from '../../tools/map-pipeline/curate/planar';
import { ROOT } from '../guardrails/root';

type Checkpoint = { place: string; lon: number; lat: number; expectPolity?: string; expectTop?: string; sources: string[] };
type PlanRow = [place: string, lon: number, lat: number, kind: 'top' | 'polity', polity: string];

const PLAN_ROWS: PlanRow[] = [
  ['Saarbrücken', 7.0, 49.23, 'top', 'GER'],
  ['Strasbourg', 7.75, 48.58, 'top', 'FRA'],
  ['Eupen', 6.03, 50.63, 'top', 'BEL'],
  ['Sønderborg', 9.79, 54.91, 'top', 'DEN'],
  ['Königsberg (Kaliningrad)', 20.51, 54.71, 'top', 'GER'],
  ['Breslau (Wrocław)', 17.04, 51.11, 'top', 'GER'],
  ['Stettin (Szczecin)', 14.55, 53.43, 'top', 'GER'],
  ['Danzig (Gdańsk)', 18.65, 54.35, 'polity', 'DAN'],
  ['Memel (Klaipėda)', 21.13, 55.71, 'top', 'LTU'],
  ['Vilnius', 25.28, 54.69, 'top', 'POL'],
  ['Lwów (Lviv)', 24.03, 49.84, 'top', 'POL'],
  ['Kishinev (Chișinău)', 28.86, 47.01, 'top', 'ROU'],
  ['Uzhhorod', 22.29, 48.62, 'top', 'CSK'],
  ['Bolzano', 11.35, 46.5, 'top', 'ITA'],
  ['Trieste', 13.77, 45.65, 'top', 'ITA'],
  ['Fiume (Rijeka)', 14.44, 45.33, 'top', 'ITA'],
  ['Zara (Zadar)', 15.23, 44.12, 'top', 'ITA'],
  ['Rhodes', 28.22, 36.43, 'top', 'ITA'],
  ['Tirana', 19.82, 41.33, 'top', 'ALB'],
  ['Viipuri (Vyborg)', 28.75, 60.71, 'top', 'FIN'],
  ['Petsamo (Pechenga)', 31.17, 69.55, 'top', 'FIN'],
  ['Reykjavík', -21.94, 64.15, 'polity', 'ISL'],
  ['Dublin', -6.26, 53.35, 'top', 'IRL'],
  ['Antakya', 36.16, 36.2, 'top', 'FRA'],
  ['Damascus', 36.29, 33.51, 'top', 'FRA'],
  ['Jerusalem', 35.22, 31.78, 'top', 'GBR'],
  ['Amman', 35.93, 31.95, 'top', 'GBR'],
  ['Baghdad', 44.37, 33.31, 'top', 'IRQ'],
  ['Mosul', 43.13, 36.34, 'top', 'IRQ'],
  ['Aden', 45.03, 12.79, 'top', 'GBR'],
  ['Mukden (Shenyang)', 123.43, 41.8, 'polity', 'MAN'],
  ['Chengde', 117.96, 40.95, 'polity', 'MAN'],
  ['Dairen (Dalian)', 121.61, 38.91, 'top', 'JPN'],
  ['Keijō (Seoul)', 126.98, 37.57, 'top', 'JPN'],
  ['Pyongyang', 125.76, 39.04, 'top', 'JPN'],
  ['Taihoku (Taipei)', 121.56, 25.03, 'top', 'JPN'],
  ['Toyohara (Yuzhno-Sakhalinsk)', 142.74, 46.96, 'top', 'JPN'],
  ['Kyzyl', 94.45, 51.72, 'polity', 'TUV'],
  ['Ulaanbaatar', 106.92, 47.92, 'polity', 'MNG'],
  ['Lhasa', 91.13, 29.65, 'polity', 'TIB'],
  ['Hong Kong (Victoria)', 114.16, 22.28, 'top', 'GBR'],
  ['Macau', 113.54, 22.19, 'top', 'POR'],
  ['Panaji (Goa)', 73.83, 15.49, 'top', 'POR'],
  ['Pondichéry', 79.83, 11.93, 'top', 'FRA'],
  ['Hanoi', 105.85, 21.03, 'top', 'FRA'],
  ['Batavia (Jakarta)', 106.85, -6.21, 'top', 'NLD'],
  ['Manila', 120.98, 14.6, 'top', 'USA'],
  ['Addis Ababa', 38.74, 9.03, 'polity', 'ETH'],
  ['Asmara', 38.93, 15.32, 'top', 'ITA'],
  ['Mogadishu', 45.34, 2.05, 'top', 'ITA'],
  ['Tripoli', 13.19, 32.89, 'top', 'ITA'],
  ['Khartoum', 32.53, 15.5, 'polity', 'SUD'],
  ['Tangier', -5.81, 35.77, 'polity', 'TGR'],
  ['Tetuan', -5.37, 35.57, 'top', 'ESP'],
  ['Algiers', 3.06, 36.75, 'top', 'FRA'],
  ['Léopoldville (Kinshasa)', 15.31, -4.32, 'top', 'BEL'],
  ['Luanda', 13.23, -8.84, 'top', 'POR'],
  ['Windhoek', 17.08, -22.56, 'top', 'SAF'],
  ['Dar es Salaam', 39.28, -6.79, 'top', 'GBR'],
  ["St. John's", -52.71, 47.56, 'top', 'GBR'],
];

const MAP_DIR = join(ROOT, 'data', 'scenarios', '1936-01-01', 'map');
const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const checkpoints = readJson<Checkpoint[]>(join(MAP_DIR, 'checkpoints.json'));
const regions = readJson<Record<string, RegionData>>(join(MAP_DIR, 'regions.json'));
const topology = readJson<Topology>(join(MAP_DIR, 'regions.topo.json'));
const ownerReview = readFileSync(join(ROOT, 'docs', 'research', 'owner-review-stage1.md'), 'utf8');
const sources = readJson<Record<string, unknown>>(join(ROOT, 'data', 'sources.json'));

const bundle = loadDataBundle();
const state = createInitialState(toScenarioInput(bundle), { playerPolity: null, seed: 1 });
const shapes = feature(topology, topology.objects['regions'] as GeometryCollection).features.map((f) => {
  const g = f.geometry;
  const polygons: Position[][][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return { id: String(f.id), polygons };
});

/** Ids of the regions whose polygons contain the point. */
function regionsAt(lon: number, lat: number): string[] {
  return shapes.filter((s) => s.polygons.some((rings) => pointInPolygon([lon, lat], rings))).map((s) => s.id);
}

describe('checkpoints.json', () => {
  it('every row has one expectation and at least one source that exists in sources.json', () => {
    for (const c of checkpoints) {
      expect((c.expectPolity === undefined) !== (c.expectTop === undefined), c.place).toBe(true);
      expect(c.sources.length, c.place).toBeGreaterThan(0);
      for (const s of c.sources) expect(Object.hasOwn(sources, s), `${c.place}: source ${s}`).toBe(true);
    }
    const places = checkpoints.map((c) => c.place);
    expect(new Set(places).size).toBe(places.length);
  });

  it('every plan row is in checkpoints.json unaltered, or withheld and named in the owner review (ruling R30)', () => {
    const byPlace = new Map(checkpoints.map((c) => [c.place, c]));
    for (const [place, lon, lat, kind, polity] of PLAN_ROWS) {
      const row = byPlace.get(place);
      if (row === undefined) {
        expect(ownerReview, `${place} is neither a checkpoint nor in the owner review`).toContain(place);
        continue;
      }
      expect({ lon: row.lon, lat: row.lat, expectPolity: row.expectPolity, expectTop: row.expectTop }, place).toEqual({
        lon,
        lat,
        expectPolity: kind === 'polity' ? polity : undefined,
        expectTop: kind === 'top' ? polity : undefined,
      });
    }
  });
});

describe.each(checkpoints)('$place', (c) => {
  it(c.expectPolity !== undefined ? `is in a region owned by ${c.expectPolity}` : `is in a region whose top overlord is ${c.expectTop}`, () => {
    const hits = regionsAt(c.lon, c.lat);
    expect(hits, `${c.place} (${c.lon}, ${c.lat}) must be in exactly one region`).toHaveLength(1);
    const region = regions[hits[0]!]!;
    expect(region.owner, `${c.place}: region ${region.id} has no owner`).not.toBeNull();
    const owner = region.owner!;
    if (c.expectPolity !== undefined) expect(owner).toBe(c.expectPolity);
    else expect(topOverlord(state, owner)).toBe(c.expectTop);
  });
});
