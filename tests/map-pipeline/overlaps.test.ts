// @vitest-environment node
import type { MultiPolygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { findOverlaps, OVERLAP_EPSILON_KM2 } from '../../tools/map-pipeline/curate/overlaps';
import { multi, rectKm2, relDiff, square } from './fixtures/curation';

const region = (id: string, geometry: MultiPolygon) => ({ id, geometry });
const A = region('R_A', multi([square(0, 0, 2, 2)]));
const B = region('R_B', multi([square(1, 0, 3, 2)]));

describe('findOverlaps (synthetic squares)', () => {
  it('reports A∩B with its spherical area', async () => {
    const overlaps = await findOverlaps([B, A]);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]).toMatchObject({ a: 'R_A', b: 'R_B' });
    expect(relDiff(overlaps[0]!.areaKm2, rectKm2(1, 0, 2, 2))).toBeLessThan(1e-3);
  });

  it('neighbours that only share an edge do not overlap', async () => {
    expect(await findOverlaps([A, region('R_C', multi([square(2, 0, 4, 2)]))])).toEqual([]);
  });

  it('a three-way overlap is reported once per pair, summed over all pieces, sorted by (a, b)', async () => {
    const C = region('R_C', multi([square(0.5, 0.5, 2.5, 1)]));
    const overlaps = await findOverlaps([C, B, A]);
    expect(overlaps.map((o) => [o.a, o.b])).toEqual([
      ['R_A', 'R_B'],
      ['R_A', 'R_C'],
      ['R_B', 'R_C'],
    ]);
    expect(relDiff(overlaps[0]!.areaKm2, rectKm2(1, 0, 2, 2))).toBeLessThan(1e-3);
    expect(relDiff(overlaps[1]!.areaKm2, rectKm2(0.5, 0.5, 2, 1))).toBeLessThan(1e-3);
    expect(relDiff(overlaps[2]!.areaKm2, rectKm2(1, 0.5, 2.5, 1))).toBeLessThan(1e-3);
  });

  it('ignores overlaps at or below the epsilon (0.01 km²) and reports those just above it', async () => {
    expect(OVERLAP_EPSILON_KM2).toBe(0.01);
    // The overlap is 0.0001° × 0.0001° ≈ 0.00012 km²: noise.
    const tiny = region('R_T', multi([square(1.9999, 0, 2.0004, 0.0001)]));
    expect(await findOverlaps([A, tiny])).toEqual([]);
    // The overlap is 0.001° × 0.001° ≈ 0.012 km²: reported.
    const small = region('R_S', multi([square(1.999, 0, 2.001, 0.001)]));
    const overlaps = await findOverlaps([A, small]);
    expect(overlaps).toHaveLength(1);
    expect(relDiff(overlaps[0]!.areaKm2, rectKm2(1.999, 0, 2, 0.001))).toBeLessThan(1e-3);
  });

  it('an overlap between two parts of different regions far apart is found', async () => {
    const twoParts = region('R_M', multi([square(10, 10, 11, 11)], [square(1.5, 1.5, 2.5, 2.5)]));
    const overlaps = await findOverlaps([A, twoParts]);
    expect(overlaps.map((o) => [o.a, o.b])).toEqual([['R_A', 'R_M']]);
    expect(relDiff(overlaps[0]!.areaKm2, rectKm2(1.5, 1.5, 2, 2))).toBeLessThan(1e-3);
  });

  it('holes are not overlaps, and an overlap inside a hole is not counted', async () => {
    const holed = region('R_H', multi([square(0, 0, 4, 4), square(1, 1, 3, 3)]));
    const inHole = region('R_I', multi([square(1.5, 1.5, 2.5, 2.5)]));
    expect(await findOverlaps([holed, inHole])).toEqual([]);
  });
});
