// @vitest-environment node
/**
 * Task 6 fix round 1: the controller rulings R34 to R38 on the 1936 roster and map.
 *   R34: South West Africa, French Togoland, the Territory of New Guinea and the Territory of Papua
 *        are their own polities, drawn with approximate (modern Natural Earth) boundaries; the
 *        Kuwait–Najd neutral zone is a zone claimed by both.
 *   R35: the Interior Oman zone holds the Imamate's core (Nizwa, Ibri); Dhofar is Muscat and Oman's.
 *   R36: Muscat and Oman's de facto status agrees with its cited source.
 *   R37: the Italo-Ethiopian War is recorded on ETH and ITA; the controller of R_ETH stays ETH.
 *   R38: Kamaran is administered from Aden (British India in 1936).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Position } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import type { PolityData, RegionData } from '../../src/content/schema';
import { loadDataBundle } from '../../tools/data/validate-data';
import { pointInPolygon } from '../../tools/map-pipeline/curate/planar';
import { ROOT } from '../guardrails/root';

const MAP_DIR = join(ROOT, 'data', 'scenarios', '1936-01-01', 'map');
const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const regions = readJson<Record<string, RegionData>>(join(MAP_DIR, 'regions.json'));
const topology = readJson<Topology>(join(MAP_DIR, 'regions.topo.json'));
const polities = loadDataBundle().polities as Record<string, PolityData>;
const shapes = feature(topology, topology.objects['regions'] as GeometryCollection).features.map((f) => {
  const g = f.geometry;
  const polygons: Position[][][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return { id: String(f.id), polygons };
});
const regionAt = (lon: number, lat: number): string[] => shapes.filter((s) => s.polygons.some((rings) => pointInPolygon([lon, lat], rings))).map((s) => s.id);
const overlords = (id: string): string[] => polities[id]!.relationships.filter((r) => r.type === 'overlord').map((r) => r.with);

describe('R34: dependencies drawn with approximate boundaries', () => {
  const table: [id: string, status: string, overlord: string, parent: string][] = [
    ['SWA', 'mandate', 'SAF', 'R_SAF'],
    ['FTG', 'mandate', 'FRA', 'R_AOF'],
    ['NGU', 'mandate', 'AUS', 'R_AUS'],
    ['PAP', 'colony', 'AUS', 'R_AUS'],
  ];
  it.each(table)('%s is a %s under %s with its own approximate region, and %s becomes approximate too', (id, status, overlord, parent) => {
    const p = polities[id]!;
    expect(p.legalStatus.value).toBe(status);
    expect(p.legalStatus.sources.length).toBeGreaterThan(0);
    expect(overlords(id)).toEqual([overlord]);
    expect(p.playability.playable).toBe(false);
    expect(regions[`R_${id}`]).toMatchObject({ kind: 'territory', owner: id, boundaryBasis: 'approximate' });
    expect(regions[`R_${id}`]!.note).toMatch(/approximat/i);
    expect(regions[parent]!.boundaryBasis).toBe('approximate');
  });

  it('the Kuwait–Najd neutral zone is a zone claimed by Kuwait and Saudi Arabia, with an approximate boundary', () => {
    const z = regions['R_DISPUTED_KUW_SAU_NEUTRAL_ZONE'];
    expect(z).toMatchObject({ kind: 'disputed_zone', owner: null, claims: ['KUW', 'SAU'], boundaryBasis: 'approximate' });
    expect(z!.sources).toContain('wp-saudi-arabian-kuwaiti-neutral-zone');
  });
});

describe('R35: Oman', () => {
  it('Nizwa, the Imamate capital, and Ibri lie in the Interior Oman zone', () => {
    expect(regionAt(57.533, 22.933)).toEqual(['R_UNDEF_OMAN_INTERIOR']);
    expect(regionAt(56.505, 23.236)).toEqual(['R_UNDEF_OMAN_INTERIOR']);
    expect(regions['R_UNDEF_OMAN_INTERIOR']).toMatchObject({ kind: 'undefined_zone', owner: null, claims: ['OMA'], boundaryBasis: 'approximate' });
  });

  it('Dhofar belongs to Muscat and Oman', () => {
    expect(regionAt(54.0, 18.0)).toEqual(['R_OMA']);
  });
});

describe('R36 to R38', () => {
  it('Muscat and Oman is not recorded as de facto independent against its source', () => {
    expect(polities['OMA']!.deFactoStatus.value).not.toBe('independent');
    expect(polities['OMA']!.deFactoStatus.note).toMatch(/protect/);
  });

  it('the Italo-Ethiopian War is recorded on Ethiopia and Italy, and Ethiopia still controls its region', () => {
    for (const id of ['ETH', 'ITA']) {
      const f = polities[id]!.deFactoStatus;
      expect(f.sources, id).toContain('wp-second-italo-ethiopian-war');
      expect(f.note, id).toMatch(/Italo-Ethiopian War/);
    }
    expect(regions['R_ETH']).toMatchObject({ owner: 'ETH', controller: 'ETH' });
    expect(regions['R_ETH']!.note).toMatch(/occup/);
  });

  it('Kamaran is administered from Aden, then part of British India', () => {
    expect(regionAt(42.59, 15.35)).toEqual(['R_IND']);
    expect(regions['R_IND']!.note).toMatch(/Kamaran/);
  });
});
