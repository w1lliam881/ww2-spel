/**
 * Spherical area in km².
 *
 * Method: d3-geo `geoArea` of each ring on its own (steradians on the unit sphere) × R², with
 * R = 6371.0088 km (the IUGG mean radius, as used for the Natural Earth lake filter in Task 4).
 * Like d3-geo, polygon edges are great-circle arcs between the vertices. `geoArea` depends on ring
 * winding, so each ring counts as the smaller of a and 4π − a: every ring on our map is far smaller
 * than a hemisphere, and the result is then the same whatever the winding. A polygon's area is its
 * outer ring minus its holes; a MultiPolygon's is the sum of its polygons. Other geometry types have
 * no area (0).
 */
import type { Geometry, Position } from 'geojson';
import { geoArea } from 'd3-geo';
import { EARTH_RADIUS_KM } from '../naturalearth';

function ringSteradians(ring: Position[]): number {
  if (ring.length < 4) return 0;
  const sr = geoArea({ type: 'Polygon', coordinates: [ring] });
  return Math.min(sr, 4 * Math.PI - sr);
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
