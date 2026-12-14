/**
 * Spherical area in km², with polygon edges as straight lines in lon/lat.
 *
 * Every other curation step (mapshaper clipping, gaps, overlaps, point-in-polygon) treats edges as
 * straight lines in the lon/lat plane, so the area does too: it is the exact area on the sphere
 * (R = 6371.0088 km, the IUGG mean radius, as used for the Natural Earth lake filter in Task 4) of
 * the region the planar ring encloses. An edge from (λ1, φ1) to (λ2, φ2) with φ linear in λ adds
 *
 *     R² ∫ sin φ dλ = R² Δλ · sin φm · sinc(Δφ / 2),   φm = (φ1 + φ2) / 2,  sinc x = sin x / x,
 *
 * the signed area between the edge and the equator (Δλ (cos φ1 − cos φ2) / Δφ, written in a form
 * that stays accurate for tiny Δφ). The integral is additive along the edge, so inserting a vertex
 * on an edge (as mapshaper does where lines cross) does not change the area; d3-geo's great-circle
 * edges did. A ring's area is the absolute value of its sum, so winding does not matter. A polygon's
 * area is its outer ring minus its holes; a MultiPolygon's is the sum of its polygons. Other
 * geometry types have no area (0). Edges must not span more than 180° of longitude (planar.ts
 * `assertLonLat`).
 */
import type { Geometry, Position } from 'geojson';
import { EARTH_RADIUS_KM } from '../naturalearth';

const RAD = Math.PI / 180;
const sinc = (x: number): number => (x === 0 ? 1 : Math.sin(x) / x);

/** |∫ sin φ dλ| around a closed ring, in steradians. */
function ringSteradians(ring: Position[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [l1, p1] = [ring[i]![0]! * RAD, ring[i]![1]! * RAD];
    const [l2, p2] = [ring[i + 1]![0]! * RAD, ring[i + 1]![1]! * RAD];
    sum += (l2 - l1) * Math.sin((p1 + p2) / 2) * sinc((p2 - p1) / 2);
  }
  return Math.abs(sum);
}

function polygonSteradians(rings: Position[][]): number {
  const [outer, ...holes] = rings;
  if (!outer) return 0;
  return Math.max(0, holes.reduce((a, h) => a - ringSteradians(h), ringSteradians(outer)));
}

export function areaKm2(g: Geometry): number {
  let sr = 0;
  if (g.type === 'Polygon') sr = polygonSteradians(g.coordinates);
  else if (g.type === 'MultiPolygon') for (const p of g.coordinates) sr += polygonSteradians(p);
  else if (g.type === 'GeometryCollection') return g.geometries.reduce((a, x) => a + areaKm2(x), 0);
  return sr * EARTH_RADIUS_KM * EARTH_RADIUS_KM;
}
