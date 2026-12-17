// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { areaKm2 } from '../../tools/map-pipeline/curate/area';
import { multi, polygon, rectKm2, relDiff, square, type Ring } from './fixtures/curation';

describe('areaKm2 (spherical, straight lon/lat edges, R = 6371.0088 km)', () => {
  it('a 1° square at the equator is about 12,364 km², exactly the lon/lat rectangle', () => {
    expect(relDiff(areaKm2(polygon(square(0, 0, 1, 1))), rectKm2(0, 0, 1, 1))).toBeLessThan(1e-12);
    expect(areaKm2(polygon(square(0, 0, 1, 1)))).toBeCloseTo(12364, -1);
  });

  it('does not depend on ring winding', () => {
    const ccw = square(0, 60, 2, 61);
    const cw = [...ccw].reverse();
    expect(areaKm2(polygon(cw))).toBeCloseTo(areaKm2(polygon(ccw)), 6);
    expect(relDiff(areaKm2(polygon(ccw)), rectKm2(0, 60, 2, 61))).toBeLessThan(1e-12);
  });

  it('subtracts holes and sums MultiPolygon parts', () => {
    const holed = polygon(square(0, 0, 2, 2), square(0.5, 0.5, 1, 1));
    expect(relDiff(areaKm2(holed), rectKm2(0, 0, 2, 2) - rectKm2(0.5, 0.5, 1, 1))).toBeLessThan(1e-12);
    expect(relDiff(areaKm2(multi([square(0, 0, 1, 1)], [square(10, 10, 11, 11)])), rectKm2(0, 0, 1, 1) + rectKm2(10, 10, 11, 11))).toBeLessThan(1e-12);
  });

  it('is 0 for an empty MultiPolygon and for non-areal geometry', () => {
    expect(areaKm2(multi())).toBe(0);
    expect(areaKm2({ type: 'LineString', coordinates: [[0, 0], [1, 1]] })).toBe(0);
    expect(areaKm2({ type: 'Point', coordinates: [0, 0] })).toBe(0);
  });

  it('treats edges as straight lon/lat lines, like the planar operations: a long edge along a parallel does not bulge', () => {
    expect(relDiff(areaKm2(polygon(square(20, 40, 180, 80))), rectKm2(20, 40, 180, 80))).toBeLessThan(1e-12);
  });

  it('does not change when a vertex is inserted on an edge (review m2)', () => {
    const triangle: Ring = [[0, 0], [20, 0], [10, 50], [0, 0]];
    const split: Ring = [[0, 0], [20, 0], [15, 25], [10, 50], [5, 25], [0, 0]];
    expect(relDiff(areaKm2(polygon(split)), areaKm2(polygon(triangle)))).toBeLessThan(1e-12);
  });

  it('is accurate for edges with a tiny latitude change', () => {
    const r: Ring = [[0, 10], [1, 10 + 1e-12], [1, 11], [0, 11], [0, 10]];
    expect(relDiff(areaKm2(polygon(r)), rectKm2(0, 10, 1, 11))).toBeLessThan(1e-9);
  });
});
