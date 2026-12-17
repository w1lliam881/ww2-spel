// @vitest-environment node
/**
 * Task 6 fix round 2, rulings R39 and R40 on the 1936 map.
 *   R39: the admin carves left dependency land drawn as metropolitan territory (South African strips
 *        along Namibia's borders, Papuan islands in Australia, French Togoland strips in French West
 *        Africa). Detached parent parts in or near the carve areas now go to the carved polity.
 *   R40: the land of the Oman gap west of the modern Oman–Yemen line is not given to Muscat and Oman.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { FeatureCollection, MultiPolygon, Position } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import type { RegionData } from '../../src/content/schema';
import { RESIDUE_MAX_KM } from '../../tools/map-pipeline/curate/applyRules';
import { areaKm2 } from '../../tools/map-pipeline/curate/area';
import { pointInPolygon, polygonDistanceKm, toMultiPolygon } from '../../tools/map-pipeline/curate/planar';
import { ROOT } from '../guardrails/root';

const MAP_DIR = join(ROOT, 'data', 'scenarios', '1936-01-01', 'map');
const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const regions = readJson<Record<string, RegionData>>(join(MAP_DIR, 'regions.json'));
const topology = readJson<Topology>(join(MAP_DIR, 'regions.topo.json'));
const shapes = new Map(
  feature(topology, topology.objects['regions'] as GeometryCollection).features.map((f) => {
    const g = f.geometry;
    const polygons: Position[][][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return [String(f.id), polygons] as const;
  }),
);
const regionAt = (lon: number, lat: number): string[] => [...shapes].filter(([, polys]) => polys.some((rings) => pointInPolygon([lon, lat], rings))).map(([id]) => id);
const multi = (id: string): MultiPolygon => ({ type: 'MultiPolygon', coordinates: shapes.get(id)! });
const admin0 = (code: string): MultiPolygon => {
  const fc = JSON.parse(gunzipSync(readFileSync(join(ROOT, 'data', 'raw', 'naturalearth', 'ne_10m_admin_0_aus_nam_png_sau_tgo_yem.geojson.gz'))).toString()) as FeatureCollection;
  return toMultiPolygon(fc.features.find((f) => f.properties?.['ADM0_A3'] === code)!.geometry, code);
};
/** The parts of a region other than its largest one. */
const detached = (id: string): Position[][][] => {
  const parts = shapes.get(id)!;
  const sizes = parts.map((p) => areaKm2({ type: 'MultiPolygon', coordinates: [p] }));
  const largest = sizes.indexOf(Math.max(...sizes));
  return parts.filter((_, k) => k !== largest);
};

describe('R39: carve residue goes to the carved polity', () => {
  it.each([
    ['Daru, Western Province', 143.21, -9.09, 'R_PAP'],
    ['Watom, off New Britain', 152.07, -4.11, 'R_NGU'],
    ['the strip at 21° E by the Botswana border', 20.99, -20.0, 'R_SWA'],
    ['the strip west of the Togo–Ghana line', 0.97, 6.29, 'R_FTG'],
    ['Saibai, Torres Strait (stays Australian)', 142.62, -9.39, 'R_AUS'],
  ])('%s (%f, %f) is in %s only', (_place, lon, lat, id) => {
    expect(regionAt(lon, lat)).toEqual([id]);
  });

  it.each([
    ['R_SAF', ['R_SWA']],
    ['R_AOF', ['R_FTG']],
  ])('no detached part of %s lies within the residue tolerance of %s', (parent, carved) => {
    const near = detached(parent).filter((p) => polygonDistanceKm(p, carved.map(multi), RESIDUE_MAX_KM) <= RESIDUE_MAX_KM);
    expect(near).toEqual([]);
  });

  it('every detached part of R_AUS within the tolerance of Papua or New Guinea is nearer Natural Earth admin-0 Australia (the Torres Strait islands)', () => {
    const aus = [admin0('AUS')];
    const png = [multi('R_PAP'), multi('R_NGU')];
    const wrong = detached('R_AUS').filter((p) => {
      const d = polygonDistanceKm(p, png, RESIDUE_MAX_KM);
      return d <= RESIDUE_MAX_KM && polygonDistanceKm(p, aus, RESIDUE_MAX_KM) > d;
    });
    expect(wrong).toEqual([]);
  });

  it('names the carve in the notes of R_SAF, R_AUS, R_AOF and R_KUW', () => {
    expect(regions['R_SAF']!.note).toMatch(/SWA carved out \(admin-0 NAM\)/);
    expect(regions['R_AUS']!.note).toMatch(/PAP carved out .*NGU carved out \(admin-0 PNG\)/);
    expect(regions['R_AOF']!.note).toMatch(/FTG carved out \(admin-0 TGO\)/);
    expect(regions['R_KUW']!.note).toMatch(/R_DISPUTED_KUW_SAU_NEUTRAL_ZONE taken out \(admin-0 SAU\)/);
  });
});

describe('R40: the Oman gap west of the modern Oman–Yemen line', () => {
  it('is an undefined zone with no claims and a note, not Muscat and Oman', () => {
    expect(regionAt(52.24, 18.19)).toEqual(['R_UNDEF_OMAN_YEMEN_BORDER']);
    expect(regions['R_UNDEF_OMAN_YEMEN_BORDER']).toMatchObject({ kind: 'undefined_zone', owner: null, controller: null, claims: [], boundaryBasis: 'approximate' });
    expect(regions['R_UNDEF_OMAN_YEMEN_BORDER']!.note).toMatch(/No source read places it/);
    expect(regions['R_OMA']!.note).not.toMatch(/modern Yemen/);
    expect(regionAt(54.0, 18.0)).toEqual(['R_OMA']);
  });
});
