/**
 * Gaps: land (minus lakes) that no region covers, split into connected pieces.
 *
 * A gap touches a region when they share a stretch of boundary: the midpoint of some gap edge lies
 * within {@link TOUCH_TOLERANCE_DEG} of one of the region's edges. Meeting at a single point does
 * not count. The auto-gap rule (brief): a gap under {@link AUTO_GAP_MAX_KM2} that touches exactly
 * one region is merged into it; every other gap is unresolved unless a rule resolves it.
 */
import type { MultiPolygon, Polygon, Position } from 'geojson';
import { geoDistance } from 'd3-geo';
import type { RegionId } from '../../../src/content/schema/region';
import { EARTH_RADIUS_KM } from '../naturalearth';
import { areaKm2 } from './area';
import { eraseEach, type RegionGeometry } from './geometry';
import { interiorPoint, pointSegmentDistance, signedArea, type Pt } from './planar';

export const AUTO_GAP_MAX_KM2 = 1000;
/**
 * Slivers (ruling R29). Rounding to the output grid (planar.ts, 1e-6°) moves each vertex by at most
 * 0.5e-6° per axis (under 8 cm), which opens thin seams along coasts and borders. A piece is a
 * sliver, not a gap, only when ALL of these hold:
 * - it touches at least one region (an uncovered island is always a gap);
 * - it is thin: its mean width 2·area/perimeter is at most {@link SLIVER_MAX_WIDTH_M}
 *   (for a long strip of width w this is w);
 * - its area is under {@link SLIVER_MAX_AREA_KM2} (the overlap epsilon).
 * On the 1936 snapshot, 451 of the 566 pieces under 0.01 km² are at most 0.05 m wide; the rest
 * spread from 0.05 m to over 50 m with no gap in between. 1 m is over ten times the widest rounding
 * seam and keeps every piece of real width a gap.
 */
export const SLIVER_MAX_WIDTH_M = 1;
export const SLIVER_MAX_AREA_KM2 = 0.01;
/** Gap edges come from region edges (mapshaper only snaps within ~1e-13°), so 1e-9° (0.1 mm) is ample. */
export const TOUCH_TOLERANCE_DEG = 1e-9;

export type Gap = { near: [number, number]; areaKm2: number; resolved: 'auto' | 'rule' | 'unresolved' };
/**
 * One connected gap; `near` is a point inside it, `touches` the sorted ids of regions it touches,
 * `widthM` its mean width 2·area/perimeter in metres.
 */
export type GapPiece = { geometry: Polygon; near: Pt; areaKm2: number; widthM: number; touches: RegionId[] };

const CELL_DEG = 1;
const cellKey = (cx: number, cy: number): string => `${cx},${cy}`;

/** Region edges in a 1° grid, for "which regions have an edge through this point" queries. */
class EdgeIndex {
  private readonly cells = new Map<string, { id: RegionId; a: Position; b: Position }[]>();

  constructor(regions: RegionGeometry[]) {
    for (const { id, geometry } of regions) {
      for (const ring of geometry.coordinates.flat()) {
        for (let i = 0; i + 1 < ring.length; i++) {
          const a = ring[i]!;
          const b = ring[i + 1]!;
          const t = TOUCH_TOLERANCE_DEG;
          const [x0, x1] = [Math.floor((Math.min(a[0]!, b[0]!) - t) / CELL_DEG), Math.floor((Math.max(a[0]!, b[0]!) + t) / CELL_DEG)];
          const [y0, y1] = [Math.floor((Math.min(a[1]!, b[1]!) - t) / CELL_DEG), Math.floor((Math.max(a[1]!, b[1]!) + t) / CELL_DEG)];
          for (let cx = x0; cx <= x1; cx++) {
            for (let cy = y0; cy <= y1; cy++) {
              const k = cellKey(cx, cy);
              let list = this.cells.get(k);
              if (!list) this.cells.set(k, (list = []));
              list.push({ id, a, b });
            }
          }
        }
      }
    }
  }

  /** Sorted ids of the regions sharing an edge stretch with these rings. */
  touching(rings: Position[][]): RegionId[] {
    const found = new Set<RegionId>();
    for (const ring of rings) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const m: Pt = [(ring[i]![0]! + ring[i + 1]![0]!) / 2, (ring[i]![1]! + ring[i + 1]![1]!) / 2];
        for (const e of this.cells.get(cellKey(Math.floor(m[0] / CELL_DEG), Math.floor(m[1] / CELL_DEG))) ?? []) {
          if (!found.has(e.id) && pointSegmentDistance(m, e.a, e.b) <= TOUCH_TOLERANCE_DEG) found.add(e.id);
        }
      }
    }
    return [...found].sort();
  }
}

/** Mean width 2·area/perimeter of a polygon, in metres (perimeter of all rings, great-circle edges). */
export function meanWidthM(rings: Position[][]): number {
  let perimeterKm = 0;
  for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) perimeterKm += geoDistance(ring[i] as Pt, ring[i + 1] as Pt) * EARTH_RADIUS_KM;
  return perimeterKm === 0 ? 0 : ((2 * areaKm2({ type: 'Polygon', coordinates: rings })) / perimeterKm) * 1000;
}

/** The gaps between `regions` on land outside lakes, sorted by `near` (longitude, then latitude). */
export async function findGaps(regions: RegionGeometry[], land: MultiPolygon, lakes: MultiPolygon[]): Promise<GapPiece[]> {
  const uncovered = (await eraseEach([{ key: 'land', geometry: land }], [...lakes, ...regions.map((r) => r.geometry)])).get('land')!;
  const index = new EdgeIndex(regions);
  return uncovered.coordinates
    .filter((rings) => rings[0] !== undefined && signedArea(rings[0]) !== 0)
    .map((rings) => {
      const geometry: Polygon = { type: 'Polygon', coordinates: rings };
      return { geometry, near: interiorPoint(rings), areaKm2: areaKm2(geometry), widthM: meanWidthM(rings), touches: index.touching(rings) };
    })
    .sort((a, b) => a.near[0] - b.near[0] || a.near[1] - b.near[1]);
}

/** Ruling R29: a sliver touches a region, is at most 1 m wide and is under 0.01 km² (see above). */
export const isSliver = (p: Pick<GapPiece, 'areaKm2' | 'widthM' | 'touches'>): boolean =>
  p.touches.length > 0 && p.widthM <= SLIVER_MAX_WIDTH_M && p.areaKm2 < SLIVER_MAX_AREA_KM2;

/** The brief's auto-gap rule. */
export function autoResolution(gap: Pick<GapPiece, 'areaKm2' | 'touches'>): 'auto' | 'unresolved' {
  return gap.areaKm2 < AUTO_GAP_MAX_KM2 && gap.touches.length === 1 ? 'auto' : 'unresolved';
}
