// @vitest-environment node
import { geoArea } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import { areaKm2 } from '../../tools/map-pipeline/curate/area';
import { multi, polygon, rectKm2, relDiff, square } from './fixtures/curation';

describe('areaKm2 (spherical, d3-geo geoArea per ring × R², R = 6371.0088 km)', () => {
  it('a 1° square at the equator is about 12,364 km²', () => {
    expect(relDiff(areaKm2(polygon(square(0, 0, 1, 1))), rectKm2(0, 0, 1, 1))).toBeLessThan(1e-3);
    expect(areaKm2(polygon(square(0, 0, 1, 1)))).toBeCloseTo(12364, -1);
  });

  it('does not depend on ring winding', () => {
    const ccw = square(0, 60, 2, 61);
    const cw = [...ccw].reverse();
    expect(areaKm2(polygon(cw))).toBeCloseTo(areaKm2(polygon(ccw)), 6);
    expect(relDiff(areaKm2(polygon(ccw)), rectKm2(0, 60, 2, 61))).toBeLessThan(1e-3);
  });

  it('subtracts holes and sums MultiPolygon parts', () => {
    const holed = polygon(square(0, 0, 2, 2), square(0.5, 0.5, 1, 1));
    expect(relDiff(areaKm2(holed), rectKm2(0, 0, 2, 2) - rectKm2(0.5, 0.5, 1, 1))).toBeLessThan(1e-3);
    expect(relDiff(areaKm2(multi([square(0, 0, 1, 1)], [square(10, 10, 11, 11)])), rectKm2(0, 0, 1, 1) + rectKm2(10, 10, 11, 11))).toBeLessThan(1e-3);
  });

  it('is 0 for an empty MultiPolygon and for non-areal geometry', () => {
    expect(areaKm2(multi())).toBe(0);
    expect(areaKm2({ type: 'LineString', coordinates: [[0, 0], [1, 1]] })).toBe(0);
    expect(areaKm2({ type: 'Point', coordinates: [0, 0] })).toBe(0);
  });

  it('treats edges as great-circle arcs, as d3-geo does (so long edges along a parallel bulge poleward)', () => {
    const box = polygon(square(20, 40, 180, 80));
    const sr = geoArea({ type: 'Feature', properties: {}, geometry: box });
    expect(areaKm2(box)).toBeCloseTo(Math.min(sr, 4 * Math.PI - sr) * 6371.0088 ** 2, 3);
    expect(areaKm2(box)).toBeLessThan(rectKm2(20, 40, 180, 80) / 2);
  });
});
