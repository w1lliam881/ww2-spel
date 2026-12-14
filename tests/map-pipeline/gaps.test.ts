// @vitest-environment node
import type { MultiPolygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { AUTO_GAP_MAX_KM2, autoResolution, findGaps, GAP_EPSILON_KM2, isSliver } from '../../tools/map-pipeline/curate/gaps';
import { pointInPolygon } from '../../tools/map-pipeline/curate/planar';
import { inside, multi, rectKm2, relDiff, square } from './fixtures/curation';

const LAND: MultiPolygon = multi([square(-10, -10, 10, 10)]);
const region = (id: string, geometry: MultiPolygon) => ({ id, geometry });

describe('findGaps (synthetic squares, land covering everything)', () => {
  it('finds a 0.01 deg² hole touching only A; it is auto-resolved', async () => {
    const a = region('R_A', multi([square(0, 0, 2, 2), square(0.5, 0.5, 0.6, 0.6)]));
    const gaps = await findGaps([a], LAND, []);
    const hole = gaps.filter((g) => inside(g.near, 0.5, 0.5, 0.6, 0.6));
    expect(hole).toHaveLength(1);
    expect(hole[0]!.touches).toEqual(['R_A']);
    expect(relDiff(hole[0]!.areaKm2, rectKm2(0.5, 0.5, 0.6, 0.6))).toBeLessThan(1e-3);
    expect(autoResolution(hole[0]!)).toBe('auto');
  });

  it('a gap touching A and B is unresolved', async () => {
    const a = region('R_A', multi([square(0, 0, 1.9, 2)]));
    const b = region('R_B', multi([square(2, 0, 4, 2)]));
    const frame = region('R_F', multi([square(-1, -1, 5, 3), square(0, 0, 4, 2)]));
    const gaps = await findGaps([b, a, frame], LAND, []);
    const strip = gaps.filter((g) => inside(g.near, 1.9, 0, 2, 2));
    expect(strip).toHaveLength(1);
    expect(strip[0]!.touches).toEqual(['R_A', 'R_B', 'R_F']);
    expect(autoResolution(strip[0]!)).toBe('unresolved');
  });

  it('a gap touching one region but 1,000 km² or larger is unresolved', async () => {
    const a = region('R_A', multi([square(0, 0, 2, 2), square(0.5, 0.5, 1, 1)]));
    const gaps = await findGaps([a], LAND, []);
    const hole = gaps.find((g) => inside(g.near, 0.5, 0.5, 1, 1))!;
    expect(hole.areaKm2).toBeGreaterThan(AUTO_GAP_MAX_KM2);
    expect(hole.touches).toEqual(['R_A']);
    expect(autoResolution(hole)).toBe('unresolved');
    expect(AUTO_GAP_MAX_KM2).toBe(1000);
  });

  it('a gap touching no region is unresolved', async () => {
    const islandLand = multi([square(-10, -10, 10, 10)], [square(20, 20, 21, 21)]);
    const gaps = await findGaps([region('R_A', multi([square(0, 0, 2, 2)]))], islandLand, []);
    const island = gaps.find((g) => inside(g.near, 20, 20, 21, 21))!;
    expect(island.touches).toEqual([]);
    expect(autoResolution(island)).toBe('unresolved');
  });

  it('touching only at a corner does not count as touching', async () => {
    // The gap G = (1..2, 0..1) is enclosed by A (left), B (above), D (right) and E (below).
    // C = (2..3, 1..2) meets G only at the corner (2, 1).
    const regions = [
      region('R_A', multi([square(0, 0, 1, 1)])),
      region('R_B', multi([square(1, 1, 2, 2)])),
      region('R_C', multi([square(2, 1, 3, 2)])),
      region('R_D', multi([square(2, 0, 3, 1)])),
      region('R_E', multi([square(1, -1, 2, 0)])),
    ];
    const gaps = await findGaps(regions, LAND, []);
    const g = gaps.filter((x) => inside(x.near, 1, 0, 2, 1));
    expect(g).toHaveLength(1);
    expect(g[0]!.touches).toEqual(['R_A', 'R_B', 'R_D', 'R_E']);
  });

  it('lakes are not gaps', async () => {
    const a = region('R_A', multi([square(0, 0, 2, 2), square(0.5, 0.5, 0.6, 0.6)]));
    const lake = multi([square(0.5, 0.5, 0.6, 0.6)]);
    const gaps = await findGaps([a], LAND, [lake]);
    expect(gaps.filter((g) => inside(g.near, 0.5, 0.5, 0.6, 0.6))).toEqual([]);
  });

  it('every near point lies inside its gap, and gaps are sorted by near', async () => {
    const a = region('R_A', multi([square(0, 0, 2, 2), square(0.5, 0.5, 0.6, 0.6), square(1.2, 1.2, 1.25, 1.9)]));
    const gaps = await findGaps([a], LAND, []);
    expect(gaps.length).toBe(3);
    for (const g of gaps) expect(pointInPolygon(g.near, g.geometry.coordinates)).toBe(true);
    const sorted = [...gaps].sort((p, q) => p.near[0] - q.near[0] || p.near[1] - q.near[1]);
    expect(gaps).toEqual(sorted);
  });

  it('the auto rule is strictly under 1,000 km² (review m7)', () => {
    expect(autoResolution({ areaKm2: 999.999, touches: ['R_A'] })).toBe('auto');
    expect(autoResolution({ areaKm2: 1000, touches: ['R_A'] })).toBe('unresolved');
    expect(autoResolution({ areaKm2: 1, touches: [] })).toBe('unresolved');
    expect(autoResolution({ areaKm2: 1, touches: ['R_A', 'R_B'] })).toBe('unresolved');
  });

  it('pieces under 0.01 km² are slivers (rounding noise), not gaps', () => {
    expect(GAP_EPSILON_KM2).toBe(0.01);
    expect(isSliver({ areaKm2: 0.00999 })).toBe(true);
    expect(isSliver({ areaKm2: 0.01 })).toBe(false);
  });
});
