/**
 * Small planar helpers on lon/lat coordinates (no spherical maths; areas here are in square
 * degrees and only used for orientation, centroids and point-in-polygon tests).
 */
import type { Geometry, MultiPolygon, Position } from 'geojson';

export type Pt = [number, number];
export type Bbox = [number, number, number, number];

/** Decimal places of every output coordinate: 1e-6° is about 0.11 m. */
export const OUTPUT_DECIMALS = 6;

export const EMPTY: MultiPolygon = { type: 'MultiPolygon', coordinates: [] };
export const isEmpty = (g: MultiPolygon): boolean => g.coordinates.length === 0;

/** Shoelace area of a closed ring in square degrees; > 0 for counter-clockwise (y north). */
export function signedArea(ring: Position[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i++) sum += ring[i]![0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * ring[i]![1]!;
  return sum / 2;
}

/** Even-odd ray cast. Points exactly on an edge may go either way. */
export function pointInRing(p: Pt, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as Pt;
    const [xj, yj] = ring[j] as Pt;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Inside the outer ring and outside every hole (even-odd over all rings). */
export function pointInPolygon(p: Pt, rings: Position[][]): boolean {
  return rings.reduce((inside, ring) => (pointInRing(p, ring) ? !inside : inside), false);
}

/** Planar area-weighted centroid of a polygon with holes; the outer ring's vertex mean if it has no area. */
export function polygonCentroid(rings: Position[][]): Pt {
  let area = 0;
  let cx = 0;
  let cy = 0;
  rings.forEach((ring, r) => {
    let a = 0;
    let x = 0;
    let y = 0;
    for (let i = 0; i + 1 < ring.length; i++) {
      const [x1, y1] = ring[i] as Pt;
      const [x2, y2] = ring[i + 1] as Pt;
      const cross = x1 * y2 - x2 * y1;
      a += cross;
      x += (x1 + x2) * cross;
      y += (y1 + y2) * cross;
    }
    if (a === 0) return;
    // Ring centroid (x, y) / 3a is independent of winding; weight by |area|, holes negative.
    const w = (r === 0 ? 1 : -1) * Math.abs(a / 2);
    area += w;
    cx += (w * x) / (3 * a);
    cy += (w * y) / (3 * a);
  });
  if (area === 0) {
    const pts = rings[0] ?? [];
    const n = Math.max(1, pts.length);
    return [pts.reduce((s, q) => s + q[0]!, 0) / n, pts.reduce((s, q) => s + q[1]!, 0) / n];
  }
  return [cx / area, cy / area];
}

/**
 * A point strictly inside a polygon: on a horizontal line between two vertex latitudes near the
 * middle of the polygon, the midpoint of the widest inside interval. Deterministic.
 */
export function interiorPoint(rings: Position[][]): Pt {
  const ys = [...new Set(rings.flat().map((p) => p[1]!))].sort((a, b) => a - b);
  const mid = (ys[0]! + ys[ys.length - 1]!) / 2;
  // Candidate scan lines halfway between consecutive vertex latitudes, nearest the middle first.
  const lines: number[] = [];
  for (let i = 0; i + 1 < ys.length; i++) lines.push((ys[i]! + ys[i + 1]!) / 2);
  lines.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
  for (const y of lines) {
    const xs: number[] = [];
    for (const ring of rings) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const [x1, y1] = ring[i] as Pt;
        const [x2, y2] = ring[i + 1] as Pt;
        if (y1 > y !== y2 > y) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((a, b) => a - b);
    let best: Pt | null = null;
    let width = 0;
    for (let i = 0; i + 1 < xs.length; i += 2) {
      if (xs[i + 1]! - xs[i]! > width) {
        width = xs[i + 1]! - xs[i]!;
        best = [(xs[i]! + xs[i + 1]!) / 2, y];
      }
    }
    if (best) return best;
  }
  throw new Error('interiorPoint: polygon has no interior');
}

/** Distance from p to the segment ab, in degrees. */
export function pointSegmentDistance(p: Pt, a: Position, b: Position): number {
  const [ax, ay] = a as Pt;
  const [bx, by] = b as Pt;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2));
  return Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy));
}

/** Kilometres per degree of latitude (R = 6371.0088 km). */
const KM_PER_DEG = (6371.0088 * Math.PI) / 180;

/**
 * Distance in km from a polygon to the nearest of some areas: 0 when a point inside the polygon lies
 * in an area, else the smallest vertex-to-segment distance between the polygon's outer ring and the
 * areas' rings, both ways. Degrees are scaled to km at the polygon's mean latitude (equirectangular;
 * good to a few per cent within the window). Only area segments within `maxKm` of the polygon's bbox
 * are looked at: farther than that gives Infinity.
 */
export function polygonDistanceKm(rings: Position[][], areas: MultiPolygon[], maxKm: number): number {
  const outer = rings[0]!;
  const lat = outer.reduce((s, p) => s + p[1]!, 0) / outer.length;
  const kx = KM_PER_DEG * Math.cos((lat * Math.PI) / 180);
  const ky = KM_PER_DEG;
  const box = bboxOf({ type: 'MultiPolygon', coordinates: [rings] });
  const ex = maxKm / kx;
  const ey = maxKm / ky;
  const win: Bbox = [box[0] - ex, box[1] - ey, box[2] + ex, box[3] + ey];
  const km = (p: Position): Pt => [p[0]! * kx, p[1]! * ky];
  const part = outer.map(km);
  const inside = interiorPoint(rings);
  let best = Infinity;
  for (const area of areas) {
    for (const poly of area.coordinates) {
      if (pointInPolygon(inside, poly)) return 0;
      for (const ring of poly) {
        for (let i = 0; i + 1 < ring.length; i++) {
          const a = ring[i]!;
          const b = ring[i + 1]!;
          if (Math.max(a[0]!, b[0]!) < win[0] || Math.min(a[0]!, b[0]!) > win[2] || Math.max(a[1]!, b[1]!) < win[1] || Math.min(a[1]!, b[1]!) > win[3]) continue;
          const ak = km(a);
          const bk = km(b);
          for (const v of part) best = Math.min(best, pointSegmentDistance(v, ak, bk));
          for (let j = 0; j + 1 < part.length; j++) best = Math.min(best, pointSegmentDistance(ak, part[j]!, part[j + 1]!));
        }
      }
    }
  }
  return best <= maxKm ? best : Infinity;
}

export function bboxOf(g: MultiPolygon): Bbox {
  const b: Bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poly of g.coordinates) {
    for (const [x, y] of poly[0] ?? []) {
      if (x! < b[0]) b[0] = x!;
      if (y! < b[1]) b[1] = y!;
      if (x! > b[2]) b[2] = x!;
      if (y! > b[3]) b[3] = y!;
    }
  }
  return b;
}

export const bboxesIntersect = (a: Bbox, b: Bbox): boolean => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Polygon or MultiPolygon (or null) as a MultiPolygon; anything else is an error. */
export function toMultiPolygon(g: Geometry | null, what: string): MultiPolygon {
  if (g === null) return EMPTY;
  if (g.type === 'Polygon') return { type: 'MultiPolygon', coordinates: [g.coordinates] };
  if (g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: g.coordinates };
  throw new Error(`${what}: expected Polygon or MultiPolygon geometry, got ${g.type}`);
}

/** All polygons of several MultiPolygons in one (overlaps are not resolved). */
export const concat = (gs: MultiPolygon[]): MultiPolygon => ({ type: 'MultiPolygon', coordinates: gs.flatMap((g) => g.coordinates) });

const round = (v: number): number => Math.round(v * 10 ** OUTPUT_DECIMALS) / 10 ** OUTPUT_DECIMALS + 0; // + 0 turns -0 into 0

const comparePt = (a: Position, b: Position): number => a[0]! - b[0]! || a[1]! - b[1]!;

/** Rounds, drops repeated vertices and degenerate rings, winds as asked and starts at the smallest vertex. */
function canonicalRing(ring: Position[], clockwise: boolean): Position[] | null {
  const pts: Position[] = [];
  for (const p of ring) {
    const q = [round(p[0]!), round(p[1]!)];
    const last = pts[pts.length - 1];
    if (!last || last[0] !== q[0] || last[1] !== q[1]) pts.push(q);
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && last && first[0] === last[0] && first[1] === last[1]) pts.pop();
  if (pts.length < 3) return null;
  const area = signedArea([...pts, pts[0]!]);
  if (area === 0) return null;
  if (area < 0 !== clockwise) pts.reverse();
  let start = 0;
  for (let i = 1; i < pts.length; i++) if (comparePt(pts[i]!, pts[start]!) < 0) start = i;
  const rotated = [...pts.slice(start), ...pts.slice(0, start)];
  return [...rotated, rotated[0]!];
}

const compareRings = (a: Position[], b: Position[]): number => comparePt(a[0]!, b[0]!) || a.length - b.length || (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);

/** A canonical MultiPolygon and what rounding dropped from it. */
export type Canonical = { geometry: MultiPolygon; droppedHoles: number; droppedPolygons: number };

/**
 * The canonical output form: coordinates rounded to {@link OUTPUT_DECIMALS} decimals; outer rings
 * clockwise and holes counter-clockwise (y north), the winding d3-geo and TopoJSON expect; every
 * ring starting at its smallest vertex (by lon, then lat); holes and polygons sorted by that vertex.
 * Rings that collapse when rounded are dropped (a polygon whose outer ring collapses goes with its
 * holes) and counted, so the caller can log them.
 */
export function canonicalize(g: MultiPolygon): Canonical {
  const polys: Position[][][] = [];
  let droppedHoles = 0;
  let droppedPolygons = 0;
  for (const poly of g.coordinates) {
    const outer = poly[0] ? canonicalRing(poly[0], true) : null;
    if (!outer) {
      droppedPolygons++;
      continue;
    }
    const holes = poly
      .slice(1)
      .map((h) => canonicalRing(h, false))
      .filter((h): h is Position[] => h !== null)
      .sort(compareRings);
    droppedHoles += poly.length - 1 - holes.length;
    polys.push([outer, ...holes]);
  }
  polys.sort((a, b) => compareRings(a[0]!, b[0]!));
  return { geometry: { type: 'MultiPolygon', coordinates: polys }, droppedHoles, droppedPolygons };
}

export const canonicalMultiPolygon = (g: MultiPolygon): MultiPolygon => canonicalize(g).geometry;

/**
 * Checks that every vertex is a valid lon/lat and that no edge spans more than 180° of longitude.
 * All geometry is planar in lon/lat, so an edge from 179° to −179° would run the long way round the
 * world: features that cross the antimeridian must be split there, and their parts on either side
 * of ±180° are separate polygons.
 */
export function assertLonLat(g: Geometry | null, what: string): void {
  if (g === null) return;
  const lines: Position[][] =
    g.type === 'Polygon' || g.type === 'MultiLineString'
      ? g.coordinates
      : g.type === 'MultiPolygon'
        ? g.coordinates.flat()
        : g.type === 'LineString' || g.type === 'MultiPoint'
          ? [g.coordinates]
          : g.type === 'Point'
            ? [[g.coordinates]]
            : [];
  if (g.type === 'GeometryCollection') for (const x of g.geometries) assertLonLat(x, what);
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      const [x, y] = line[i] as Pt;
      if (!(Math.abs(x) <= 180 && Math.abs(y) <= 90)) throw new Error(`${what}: [${x}, ${y}] is not a valid [lon, lat]`);
      const next = line[i + 1];
      if (next && Math.abs(next[0]! - x) > 180) {
        throw new Error(`${what}: the edge from [${x}, ${y}] to [${next[0]}, ${next[1]}] spans more than 180° of longitude; split features at the antimeridian`);
      }
    }
  }
}

/** A point strictly inside a ring, or null for a ring with no area. */
function ringInteriorPoint(ring: Position[]): Pt | null {
  if (signedArea(ring) === 0) return null;
  try {
    return interiorPoint([ring]);
  } catch {
    return null;
  }
}

/** True if `hole` lies inside `outer`: smaller, and a point strictly inside it is inside `outer`. */
function holeInside(hole: Position[], outer: Position[]): boolean {
  const p = ringInteriorPoint(hole);
  return p !== null && Math.abs(signedArea(hole)) < Math.abs(signedArea(outer)) && pointInRing(p, outer);
}

/**
 * Gives every hole to the outer ring that contains it (the smallest one, among outer rings larger
 * than the hole) and drops holes that lie inside no outer ring, counting them as `orphans`.
 *
 * mapshaper groups the rings of its output by bbox: a hole goes to an outer ring whose bbox contains
 * it, without a ring-in-ring test. A gap with a huge bbox (inner Arabia, Antarctica) then collects
 * "holes" that are islands covered by other regions and lie outside it. Under the planar point-set
 * reading those rings bound nothing of the polygon, so dropping them keeps the same area of land.
 */
export function regroupHoles(g: MultiPolygon): { geometry: MultiPolygon; orphans: number } {
  const outers = g.coordinates.map((p) => ({ ring: p[0]!, bbox: bboxOf({ type: 'MultiPolygon', coordinates: [[p[0]!]] }), area: Math.abs(signedArea(p[0]!)) }));
  const holes: Position[][][] = outers.map(() => []);
  let orphans = 0;
  let moved = false;
  g.coordinates.forEach((poly, k) => {
    for (const hole of poly.slice(1)) {
      if (holeInside(hole, outers[k]!.ring)) {
        holes[k]!.push(hole);
        continue;
      }
      moved = true;
      const hb = bboxOf({ type: 'MultiPolygon', coordinates: [[hole]] });
      const p = ringInteriorPoint(hole);
      const area = Math.abs(signedArea(hole));
      let best = -1;
      outers.forEach((o, j) => {
        const inBox = o.bbox[0] <= hb[0] && o.bbox[1] <= hb[1] && o.bbox[2] >= hb[2] && o.bbox[3] >= hb[3];
        if (p !== null && inBox && o.area > area && pointInRing(p, o.ring) && (best < 0 || o.area < outers[best]!.area)) best = j;
      });
      if (best < 0) orphans++;
      else holes[best]!.push(hole);
    }
  });
  if (!moved) return { geometry: g, orphans: 0 };
  return { geometry: { type: 'MultiPolygon', coordinates: outers.map((o, k) => [o.ring, ...holes[k]!]) }, orphans };
}

/** Throws unless every hole lies inside its own outer ring (see {@link regroupHoles}). */
export function assertHolesInside(g: MultiPolygon, what: string): void {
  g.coordinates.forEach((poly, k) => {
    poly.slice(1).forEach((hole, h) => {
      if (!holeInside(hole, poly[0]!)) throw new Error(`${what}: hole ${h + 1} of polygon ${k} lies outside its outer ring`);
    });
  });
}
