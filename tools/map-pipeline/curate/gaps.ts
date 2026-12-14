/**
 * Gaps: land (minus lakes) that no region covers, split into connected pieces.
 *
 * A gap touches a region when they share a stretch of boundary: the midpoint of some gap edge lies
 * within {@link TOUCH_TOLERANCE_DEG} of one of the region's edges. Meeting at a single point does
 * not count. The auto-gap rule (brief): a gap under {@link AUTO_GAP_MAX_KM2} that touches exactly
 * one region is merged into it; every other gap is unresolved unless a rule resolves it.
 */
import type { MultiPolygon, Polygon, Position } from 'geojson';
import type { RegionId } from '../../../src/content/schema/region';
import { areaKm2 } from './area';
import { eraseEach, type RegionGeometry } from './geometry';
import { interiorPoint, pointSegmentDistance, signedArea, type Pt } from './planar';

export const AUTO_GAP_MAX_KM2 = 1000;
/**
 * Pieces smaller than this are slivers, not gaps: rounding to the output grid (planar.ts) moves
 * edges by up to 0.5e-6° (about 5 cm), which opens slivers of at most a few hundred m² along
 * coasts and borders. The same floor as overlaps (overlaps.ts OVERLAP_EPSILON_KM2).
 */
export const GAP_EPSILON_KM2 = 0.01;
/** Gap edges come from region edges (mapshaper only snaps within ~1e-13°), so 1e-9° (0.1 mm) is ample. */
export const TOUCH_TOLERANCE_DEG = 1e-9;

export type Gap = { near: [number, number]; areaKm2: number; resolved: 'auto' | 'rule' | 'unresolved' };
/** One connected gap; `near` is a point inside it, `touches` the sorted ids of regions it touches. */
export type GapPiece = { geometry: Polygon; near: Pt; areaKm2: number; touches: RegionId[] };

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

/** The gaps between `regions` on land outside lakes, sorted by `near` (longitude, then latitude). */
export async function findGaps(regions: RegionGeometry[], land: MultiPolygon, lakes: MultiPolygon[]): Promise<GapPiece[]> {
  const uncovered = (await eraseEach([{ key: 'land', geometry: land }], [...lakes, ...regions.map((r) => r.geometry)])).get('land')!;
  const index = new EdgeIndex(regions);
  return uncovered.coordinates
    .filter((rings) => rings[0] !== undefined && signedArea(rings[0]) !== 0)
    .map((rings) => {
      const geometry: Polygon = { type: 'Polygon', coordinates: rings };
      return { geometry, near: interiorPoint(rings), areaKm2: areaKm2(geometry), touches: index.touching(rings) };
    })
    .sort((a, b) => a.near[0] - b.near[0] || a.near[1] - b.near[1]);
}

/** True for a piece below {@link GAP_EPSILON_KM2}: noise, not a gap. */
export const isSliver = (p: Pick<GapPiece, 'areaKm2'>): boolean => p.areaKm2 < GAP_EPSILON_KM2;

/** The brief's auto-gap rule. */
export function autoResolution(gap: Pick<GapPiece, 'areaKm2' | 'touches'>): 'auto' | 'unresolved' {
  return gap.areaKm2 < AUTO_GAP_MAX_KM2 && gap.touches.length === 1 ? 'auto' : 'unresolved';
}
