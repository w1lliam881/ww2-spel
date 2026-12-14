/**
 * Overlaps: area covered by two or more regions.
 *
 * mapshaper `-mosaic` cuts the regions into a flat mosaic; every piece covered by several regions
 * adds its spherical area to each pair of them. Pairs whose total is at most
 * {@link OVERLAP_EPSILON_KM2} are not reported: that is numerical noise (output coordinates are
 * rounded to 1e-6°, which can shift a vertex that only one neighbour has by up to ~0.07 m, i.e. a
 * sliver of a few thousand m² along a long edge), and 100 times smaller than the 1 km² Stage 1
 * acceptance limit (Task 6).
 */
import type { RegionId } from '../../../src/content/schema/region';
import { areaKm2 } from './area';
import { mosaic, type RegionGeometry } from './geometry';

export const OVERLAP_EPSILON_KM2 = 0.01;

export type Overlap = { a: RegionId; b: RegionId; areaKm2: number };

/** Every pair of regions that overlaps by more than the epsilon, `a < b`, sorted by (a, b). */
export async function findOverlaps(regions: RegionGeometry[]): Promise<Overlap[]> {
  const totals = new Map<string, Overlap>();
  for (const piece of await mosaic(regions.map((r) => ({ key: r.id, geometry: r.geometry })))) {
    const ids = [...new Set(piece.keys)].sort();
    if (ids.length < 2) continue;
    const km2 = areaKm2(piece.geometry);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}|${ids[j]}`;
        const o = totals.get(key) ?? { a: ids[i]!, b: ids[j]!, areaKm2: 0 };
        o.areaKm2 += km2;
        totals.set(key, o);
      }
    }
  }
  return [...totals.values()]
    .filter((o) => o.areaKm2 > OVERLAP_EPSILON_KM2)
    .sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : x.b > y.b ? 1 : 0));
}
