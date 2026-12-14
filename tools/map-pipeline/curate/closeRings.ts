/**
 * Polygonises the raw linework of an OHM relation that failed assembly (ruling R24).
 *
 * 1. Ways whose ends meet exactly are joined (either direction) into chains; closed chains are rings.
 * 2. While chains are open, the closest pair of open ends — the two ends of one chain, or ends of two
 *    chains — is joined by a straight segment if it is at most `maxGapKm` apart (great-circle
 *    distance, R = 6371.0088 km). Each such snap is reported. A remaining gap wider than `maxGapKm`
 *    throws, naming the label and the gap size.
 *    A dangling way (a spur whose far end meets nothing, as in the 1936 Syrian Republic) is closed
 *    back on itself the same way and becomes a ring with no area.
 * 3. Rings with no area are dropped and counted in `degenerateRings`. The others become polygons by
 *    nesting (even-odd): a ring inside an even number of rings is an outer ring, one inside an odd
 *    number is a hole of the ring directly around it. Linework that yields no polygon throws.
 */
import type { MultiPolygon, Position } from 'geojson';
import { geoDistance } from 'd3-geo';
import { EARTH_RADIUS_KM } from '../naturalearth';
import { interiorPoint, pointInRing, signedArea, type Pt } from './planar';

export type SnappedGap = { km: number; from: Pt; to: Pt };

const same = (a: Position, b: Position): boolean => a[0] === b[0] && a[1] === b[1];
const gapKm = (a: Position, b: Position): number => geoDistance(a as Pt, b as Pt) * EARTH_RADIUS_KM;
const isClosed = (c: Position[]): boolean => c.length >= 3 && same(c[0]!, c[c.length - 1]!);

/** Joins b onto a's end when two of their ends coincide; null if none do. */
function joinExact(a: Position[], b: Position[]): Position[] | null {
  const [as, ae, bs, be] = [a[0]!, a[a.length - 1]!, b[0]!, b[b.length - 1]!];
  if (same(ae, bs)) return [...a, ...b.slice(1)];
  if (same(ae, be)) return [...a, ...[...b].reverse().slice(1)];
  if (same(as, be)) return [...b, ...a.slice(1)];
  if (same(as, bs)) return [...[...b].reverse(), ...a.slice(1)];
  return null;
}

type Candidate = { km: number; i: number; j: number; build: () => Position[]; from: Position; to: Position };

/** The closest pair of open ends; `i === j` closes one chain on itself. */
function closestEnds(chains: Position[][]): Candidate {
  let best: Candidate | null = null;
  const consider = (c: Candidate): void => {
    if (!best || c.km < best.km) best = c;
  };
  chains.forEach((a, i) => {
    const [as, ae] = [a[0]!, a[a.length - 1]!];
    consider({ km: gapKm(ae, as), i, j: i, build: () => [...a, as], from: ae, to: as });
    for (let j = i + 1; j < chains.length; j++) {
      const b = chains[j]!;
      const [bs, be] = [b[0]!, b[b.length - 1]!];
      const rb = [...b].reverse();
      consider({ km: gapKm(ae, bs), i, j, build: () => [...a, ...b], from: ae, to: bs });
      consider({ km: gapKm(ae, be), i, j, build: () => [...a, ...rb], from: ae, to: be });
      consider({ km: gapKm(be, as), i, j, build: () => [...b, ...a], from: be, to: as });
      consider({ km: gapKm(bs, as), i, j, build: () => [...rb, ...a], from: bs, to: as });
    }
  });
  return best!;
}

const fmt = (p: Position): string => `[${p[0]}, ${p[1]}]`;

export function closeRings(lines: Position[][], maxGapKm: number, label: string): { geometry: MultiPolygon; snapped: SnappedGap[]; degenerateRings: number } {
  let chains = lines.filter((l) => l.length >= 2).map((l) => l.map((p) => [p[0]!, p[1]!]));
  if (chains.length === 0) throw new Error(`${label}: no linework to close`);
  const rings: Position[][] = [];
  const settle = (): void => {
    rings.push(...chains.filter(isClosed));
    chains = chains.filter((c) => !isClosed(c));
  };
  settle();

  // 1. Exact joins.
  for (let joined = true; joined; ) {
    joined = false;
    for (let i = 0; i < chains.length && !joined; i++) {
      for (let j = i + 1; j < chains.length && !joined; j++) {
        const c = joinExact(chains[i]!, chains[j]!);
        if (c) {
          chains = [...chains.slice(0, i), c, ...chains.slice(i + 1, j), ...chains.slice(j + 1)];
          joined = true;
        }
      }
    }
    settle();
  }

  // 2. Snap the closest open ends, smallest gap first.
  const snapped: SnappedGap[] = [];
  while (chains.length > 0) {
    const c = closestEnds(chains);
    if (c.km > maxGapKm) {
      throw new Error(`${label}: gap of ${c.km.toFixed(3)} km between ${fmt(c.from)} and ${fmt(c.to)} exceeds maxGapKm ${maxGapKm}`);
    }
    snapped.push({ km: c.km, from: [c.from[0]!, c.from[1]!], to: [c.to[0]!, c.to[1]!] });
    const merged = c.build();
    chains = chains.filter((_, k) => k !== c.i && k !== c.j);
    chains.unshift(merged);
    settle();
  }

  // 3. Nesting (even-odd): process rings from largest to smallest; each one's parent is the
  //    smallest ring already placed that contains a point strictly inside it.
  const usable = rings.filter((r) => signedArea(r) !== 0);
  const order = usable.map((r, i) => ({ r, i, area: Math.abs(signedArea(r)) })).sort((a, b) => b.area - a.area || a.i - b.i);
  const placed: { ring: Position[]; depth: number; polygon: number }[] = [];
  const polygons: Position[][][] = [];
  for (const { r } of order) {
    const p = interiorPoint([r]);
    let parent: (typeof placed)[number] | null = null;
    for (const q of placed) if (pointInRing(p, q.ring) && (!parent || Math.abs(signedArea(q.ring)) < Math.abs(signedArea(parent.ring)))) parent = q;
    const depth = parent ? parent.depth + 1 : 0;
    if (depth % 2 === 0) {
      polygons.push([r]);
      placed.push({ ring: r, depth, polygon: polygons.length - 1 });
    } else {
      polygons[parent!.polygon]!.push(r);
      placed.push({ ring: r, depth, polygon: parent!.polygon });
    }
  }
  if (polygons.length === 0) throw new Error(`${label}: the linework closes into no ring with area`);
  return { geometry: { type: 'MultiPolygon', coordinates: polygons }, snapped, degenerateRings: rings.length - usable.length };
}
