/** Synthetic squares and helpers shared by the curation tests. */
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';

export type Ring = [number, number][];

/** A closed square ring from (x0, y0) to (x1, y1), wound counter-clockwise. */
export const square = (x0: number, y0: number, x1: number, y1: number): Ring => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];

export const polygon = (...rings: Ring[]): Polygon => ({ type: 'Polygon', coordinates: rings });
export const multi = (...polys: Ring[][]): MultiPolygon => ({ type: 'MultiPolygon', coordinates: polys });

/** An OHM-like snapshot feature (the properties fetch-ohm writes). */
export function ohmFeature(ohmRelation: number, geometry: Polygon | MultiPolygon, name = `Relation ${ohmRelation}`): Feature {
  return {
    type: 'Feature',
    properties: { ohmRelation, name, nameEn: null, startDate: '1900-01-01', endDate: null, ambiguousDate: false },
    geometry,
  };
}

/** A relation that failed assembly, kept as raw linework (R24). */
export function failedFeature(ohmRelation: number, lines: Ring[], reason = 'unclosed ring(s): 2 dangling way end(s) among the outer/inner ways'): Feature {
  return {
    type: 'Feature',
    properties: {
      ohmRelation,
      name: `Relation ${ohmRelation}`,
      nameEn: null,
      startDate: '1900-01-01',
      endDate: null,
      ambiguousDate: false,
      assemblyFailed: true,
      assemblyFailure: reason,
    },
    geometry: { type: 'MultiLineString', coordinates: lines },
  };
}

/** The brief's "land square covering everything". */
export const LAND: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(-10, -10, 10, 10)) };

/** Brief squares: A(0..2, 0..2) and B(1..3, 0..2). */
export const A = polygon(square(0, 0, 2, 2));
export const B = polygon(square(1, 0, 3, 2));

/** Planar shoelace area of a ring in square degrees, signed (counter-clockwise > 0). */
export function signedRingArea(ring: Position[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x1, y1] = ring[i] as [number, number];
    const [x2, y2] = ring[i + 1] as [number, number];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

/** Planar area of a (Multi)Polygon in square degrees: outer rings minus holes. */
export function planarArea(g: Polygon | MultiPolygon): number {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  let total = 0;
  for (const rings of polys) {
    rings.forEach((ring, i) => {
      total += (i === 0 ? 1 : -1) * Math.abs(signedRingArea(ring));
    });
  }
  return total;
}

/**
 * Area of a lon/lat rectangle bounded by meridians and parallels, in km² (R = 6371.0088 km).
 * areaKm2 follows d3-geo, which treats polygon edges as great-circle arcs, so for these small
 * test squares it differs from this by up to about 1e-4 (relative); compare with {@link relDiff}.
 */
export function rectKm2(x0: number, y0: number, x1: number, y1: number): number {
  const R = 6371.0088;
  const rad = Math.PI / 180;
  return R * R * (x1 - x0) * rad * Math.abs(Math.sin(y1 * rad) - Math.sin(y0 * rad));
}

export const inside = (p: [number, number], x0: number, y0: number, x1: number, y1: number): boolean =>
  p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1;

/** Relative difference |a − b| / |b|. */
export const relDiff = (a: number, b: number): number => Math.abs(a - b) / Math.abs(b);
