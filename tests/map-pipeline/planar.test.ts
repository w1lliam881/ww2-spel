// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { assertHolesInside, assertLonLat, canonicalize, regroupHoles } from '../../tools/map-pipeline/curate/planar';
import { multi, polygon, square, type Ring } from './fixtures/curation';

describe('canonicalize', () => {
  it('counts the holes and polygons that collapse when rounded (review m6)', () => {
    const g = multi([square(0, 0, 2, 2), square(1, 1, 1 + 3e-7, 1 + 3e-7), square(0.5, 0.5, 0.7, 0.7)], [square(5, 5, 5 + 3e-7, 5 + 3e-7), square(5, 5, 5 + 1e-7, 5 + 1e-7)]);
    const c = canonicalize(g);
    expect(c.droppedHoles).toBe(1);
    expect(c.droppedPolygons).toBe(1);
    expect(c.geometry.coordinates).toHaveLength(1);
    expect(c.geometry.coordinates[0]).toHaveLength(2);
  });

  it('drops nothing from geometry already on the grid', () => {
    expect(canonicalize(multi([square(0, 0, 1, 1)]))).toMatchObject({ droppedHoles: 0, droppedPolygons: 0 });
  });
});

describe('assertLonLat (review m4)', () => {
  it('accepts geometry up to ±180° and ±90°, including edges along the antimeridian', () => {
    expect(() => assertLonLat(polygon([[170, -90], [180, -90], [180, 90], [170, 90], [170, -90]]), 'g')).not.toThrow();
    expect(() => assertLonLat(polygon([[-180, 0], [-170, 0], [-170, 1], [-180, 1], [-180, 0]]), 'g')).not.toThrow();
    expect(() => assertLonLat(null, 'g')).not.toThrow();
  });

  it('rejects an edge spanning more than 180° of longitude, in any geometry type', () => {
    expect(() => assertLonLat(polygon([[179, 0], [-179, 0], [-179, 1], [179, 1], [179, 0]]), 'r 1')).toThrow(/r 1: the edge from \[179, 0\] to \[-179, 0\] spans more than 180° of longitude/);
    expect(() => assertLonLat({ type: 'MultiLineString', coordinates: [[[-100, 0], [100, 0]]] }, 'l')).toThrow(/l: the edge from \[-100, 0\] to \[100, 0\]/);
    expect(() => assertLonLat({ type: 'GeometryCollection', geometries: [{ type: 'LineString', coordinates: [[-100, 0], [100, 0]] }] }, 'c')).toThrow(/c: the edge/);
    expect(() => assertLonLat({ type: 'LineString', coordinates: [[0, 0], [180, 0]] }, 'ok')).not.toThrow();
  });

  it('rejects a vertex outside [-180, 180] × [-90, 90]', () => {
    expect(() => assertLonLat({ type: 'Point', coordinates: [181, 0] }, 'p')).toThrow(/p: \[181, 0\] is not a valid \[lon, lat\]/);
    expect(() => assertLonLat(multi([square(0, 0, 1, 91)]), 'm')).toThrow(/m: \[1, 91\] is not a valid/);
    expect(() => assertLonLat({ type: 'Point', coordinates: [Number.NaN, 0] }, 'n')).toThrow(/n: \[NaN, 0\] is not a valid/);
  });
});

describe('regroupHoles and assertHolesInside (review P-1)', () => {
  const big = square(0, 0, 10, 10);
  const small = square(20, 0, 22, 2);

  it('moves a hole to the outer ring that contains it and drops a hole inside no outer ring', () => {
    // The hole (20.5..21) belongs to the small polygon but was grouped with the big one; (30..31) is in neither.
    const r = regroupHoles(multi([big, square(20.5, 0.5, 21, 1), square(30, 0, 31, 1)], [small]));
    expect(r.orphans).toBe(1);
    expect(r.geometry.coordinates).toEqual([[big], [small, square(20.5, 0.5, 21, 1)]]);
  });

  it('keeps a hole with its outer ring when an island lies inside the hole', () => {
    const g = multi([big, square(2, 2, 8, 8)], [square(4, 4, 5, 5)]);
    expect(regroupHoles(g)).toEqual({ geometry: g, orphans: 0 });
  });

  it('assertHolesInside throws, naming the polygon and hole, when a hole lies outside its outer ring', () => {
    expect(() => assertHolesInside(multi([big, square(2, 2, 3, 3)], [small]), 'R_X')).not.toThrow();
    expect(() => assertHolesInside(multi([big], [small, square(30, 0, 31, 1)]), 'R_X')).toThrow(/R_X: hole 1 of polygon 1 lies outside its outer ring/);
    const bigger: Ring = square(-1, -1, 11, 11);
    expect(() => assertHolesInside(multi([big, bigger]), 'R_Y')).toThrow(/R_Y: hole 1 of polygon 0 lies outside its outer ring/);
  });
});
