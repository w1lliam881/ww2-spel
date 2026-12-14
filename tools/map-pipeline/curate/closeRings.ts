/**
 * Polygonises the raw linework of an OHM relation that failed assembly (rulings R24, R28).
 *
 * The ways (the relation's linework, indexed in input order) form an endpoint graph: a node is a way
 * end, and ways whose ends are equal meet at the same node. A closed way counts twice at its node.
 *
 * 1. Dangling spurs. A chain of ways that starts at a free end (a node only one way end touches) and
 *    runs through nodes where exactly two ends meet to a junction where three or more ends meet is a
 *    dead-end overshoot. It is trimmed, repeatedly, and reported in `trimmed` with its length,
 *    junction J and free end F. A spur longer than `maxSpurKm` throws.
 * 2. Any node where three or more ends still meet throws: rings touching or crossing at a node cannot
 *    be told apart, and joining them would build a figure-8.
 * 3. Ways are joined at the remaining two-end nodes into chains; a chain that comes back to its start
 *    is a ring.
 * 4. Gaps. Every open chain end must have exactly one other open end within `maxGapKm` (great-circle
 *    distance, R = 6371.0088 km); the two are then joined by a straight segment, reported in
 *    `snapped`. An end with no other end within `maxGapKm` throws a gap error; an end with two or
 *    more throws "ambiguous gap" — closeRings never guesses which ring an end belongs to, so two
 *    open rings close together are never bridged into one.
 * 5. Every ring is checked: closed, no repeated vertex, non-zero area, no self-intersection; every
 *    way is in exactly one ring or trimmed. Any violation throws, naming the label.
 * 6. Nesting (even-odd): a ring inside an even number of rings is an outer ring, one inside an odd
 *    number is a hole of the ring directly around it.
 */
import type { MultiPolygon, Position } from 'geojson';
import { geoDistance } from 'd3-geo';
import { EARTH_RADIUS_KM } from '../naturalearth';
import { interiorPoint, pointInRing, signedArea, type Pt } from './planar';

export type CloseRingsLimits = { maxGapKm: number; maxSpurKm: number };
/** A gap joined by a straight segment from one chain end to another. */
export type SnappedGap = { km: number; from: Pt; to: Pt };
/** A dangling chain of ways removed from junction J to free end F; `ways` are input indices. */
export type TrimmedSpur = { km: number; junction: Pt; free: Pt; ways: number[] };
export type CloseRingsResult = {
  geometry: MultiPolygon;
  snapped: SnappedGap[];
  trimmed: TrimmedSpur[];
  /** The input way indices of each ring, ascending. */
  rings: number[][];
};

const same = (a: Position, b: Position): boolean => a[0] === b[0] && a[1] === b[1];
const gapKm = (a: Position, b: Position): number => geoDistance(a as Pt, b as Pt) * EARTH_RADIUS_KM;
const pt = (p: Position): Pt => [p[0]!, p[1]!];
const fmt = (p: Position): string => `[${p[0]}, ${p[1]}]`;
const key = (p: Position): string => `${p[0]},${p[1]}`;
const byLonLat = (a: Position, b: Position): number => a[0]! - b[0]! || a[1]! - b[1]!;

function lengthKm(line: Position[]): number {
  let km = 0;
  for (let i = 0; i + 1 < line.length; i++) km += gapKm(line[i]!, line[i + 1]!);
  return km;
}

/** End `side` (0 = first point, 1 = last point) of way `way`. */
type End = { way: number; side: 0 | 1 };

class Graph {
  readonly nodes = new Map<string, { at: Pt; ends: End[] }>();
  readonly active: boolean[];

  constructor(readonly ways: Position[][]) {
    this.active = ways.map(() => true);
    ways.forEach((w, way) => {
      for (const side of [0, 1] as const) {
        const at = pt(side === 0 ? w[0]! : w[w.length - 1]!);
        const node = this.nodes.get(key(at)) ?? { at, ends: [] };
        node.ends.push({ way, side });
        this.nodes.set(key(at), node);
      }
    });
  }

  endPoint(e: End): Pt {
    const w = this.ways[e.way]!;
    return pt(e.side === 0 ? w[0]! : w[w.length - 1]!);
  }

  /** The active way ends at a point. */
  endsAt(p: Position): End[] {
    return (this.nodes.get(key(p))?.ends ?? []).filter((e) => this.active[e.way]);
  }

  /** The other active end at the node of `e`, when exactly two ends meet there. */
  next(e: End): End | null {
    const ends = this.endsAt(this.endPoint(e));
    return ends.length === 2 ? ends.find((x) => x.way !== e.way || x.side !== e.side)! : null;
  }
}

const isClosedWay = (w: Position[]): boolean => same(w[0]!, w[w.length - 1]!);

/** Walks from free end `start` through two-end nodes; returns the ways and the far node. */
function walkSpur(g: Graph, start: End): { ways: number[]; km: number; far: Pt } {
  const ways = [start.way];
  let km = lengthKm(g.ways[start.way]!);
  let exit: End = { way: start.way, side: start.side === 0 ? 1 : 0 };
  for (let guard = 0; guard < g.ways.length; guard++) {
    const n = g.next(exit);
    if (n === null || n.way === start.way) break;
    ways.push(n.way);
    km += lengthKm(g.ways[n.way]!);
    exit = { way: n.way, side: n.side === 0 ? 1 : 0 };
  }
  return { ways, km, far: g.endPoint(exit) };
}

function trimSpurs(g: Graph, maxSpurKm: number, label: string): TrimmedSpur[] {
  const trimmed: TrimmedSpur[] = [];
  for (let found = true; found; ) {
    found = false;
    for (let way = 0; way < g.ways.length && !found; way++) {
      if (!g.active[way] || isClosedWay(g.ways[way]!)) continue;
      for (const side of [0, 1] as const) {
        const free = g.endPoint({ way, side });
        if (g.endsAt(free).length !== 1) continue;
        const spur = walkSpur(g, { way, side });
        if (g.endsAt(spur.far).length < 3) continue; // an open chain with two free ends: a gap, not a spur
        if (spur.km > maxSpurKm) {
          throw new Error(`${label}: dangling way of ${spur.km.toFixed(3)} km from ${fmt(spur.far)} to ${fmt(free)} exceeds maxSpurKm ${maxSpurKm}`);
        }
        for (const w of spur.ways) g.active[w] = false;
        trimmed.push({ km: spur.km, junction: spur.far, free, ways: [...spur.ways].sort((a, b) => a - b) });
        found = true;
        break;
      }
    }
  }
  return trimmed;
}

type Chain = { ways: number[]; coords: Position[]; closed: boolean };

/** Joins the active ways at two-end nodes into chains, in order of their lowest way index. */
function chains(g: Graph): Chain[] {
  const seen = new Set<number>();
  const out: Chain[] = [];
  const oriented = (e: End): Position[] => (e.side === 0 ? g.ways[e.way]! : [...g.ways[e.way]!].reverse());
  for (let way = 0; way < g.ways.length; way++) {
    if (!g.active[way] || seen.has(way)) continue;
    seen.add(way);
    const ways = [way];
    if (isClosedWay(g.ways[way]!)) {
      out.push({ ways, coords: [...g.ways[way]!], closed: true });
      continue;
    }
    let coords = [...g.ways[way]!];
    let closed = false;
    // Forward from the way's last point.
    for (let exit: End = { way, side: 1 }; ; ) {
      const n = g.next(exit);
      if (n === null) break;
      if (n.way === way) {
        closed = true;
        break;
      }
      seen.add(n.way);
      ways.push(n.way);
      coords = [...coords, ...oriented(n).slice(1)];
      exit = { way: n.way, side: n.side === 0 ? 1 : 0 };
    }
    // Backward from the way's first point.
    for (let exit: End = { way, side: 0 }; !closed; ) {
      const n = g.next(exit);
      if (n === null) break;
      seen.add(n.way);
      ways.push(n.way);
      coords = [...[...oriented(n)].reverse().slice(0, -1), ...coords];
      exit = { way: n.way, side: n.side === 0 ? 1 : 0 };
    }
    out.push({ ways, coords, closed });
  }
  return out;
}

type ChainEnd = { chain: number; side: 0 | 1; at: Position };

/** Pairs open chain ends (step 4) and joins the chains into rings. */
function closeGaps(open: Chain[], maxGapKm: number, label: string): { rings: Chain[]; snapped: SnappedGap[] } {
  const ends: ChainEnd[] = open.flatMap((c, chain) => [
    { chain, side: 0 as const, at: c.coords[0]! },
    { chain, side: 1 as const, at: c.coords[c.coords.length - 1]! },
  ]);
  const sorted = [...ends].sort((a, b) => byLonLat(a.at, b.at) || a.chain - b.chain || a.side - b.side);
  const partner = new Map<ChainEnd, ChainEnd>();
  for (const e of sorted) {
    const others = ends.filter((o) => o !== e).map((o) => ({ o, km: gapKm(e.at, o.at) }));
    others.sort((a, b) => a.km - b.km || byLonLat(a.o.at, b.o.at));
    const within = others.filter((x) => x.km <= maxGapKm);
    if (within.length === 0) {
      const nearest = others[0]!;
      throw new Error(`${label}: gap of ${nearest.km.toFixed(3)} km between ${fmt(e.at)} and ${fmt(nearest.o.at)} exceeds maxGapKm ${maxGapKm}`);
    }
    if (within.length > 1) {
      throw new Error(
        `${label}: ambiguous gap near ${fmt(e.at)}: ${within.length} way ends within maxGapKm ${maxGapKm} (at ${within.map((x) => x.km.toFixed(3)).join(', ')} km); closeRings joins an end only to its one candidate`,
      );
    }
    partner.set(e, within[0]!.o);
  }
  const endOf = (chain: number, side: 0 | 1): ChainEnd => ends[chain * 2 + side]!;
  const used = new Set<number>();
  const rings: Chain[] = [];
  const snapped: SnappedGap[] = [];
  for (let start = 0; start < open.length; start++) {
    if (used.has(start)) continue;
    used.add(start);
    const ways = [...open[start]!.ways];
    let coords = [...open[start]!.coords];
    for (let exit = endOf(start, 1); ; ) {
      const p = partner.get(exit)!;
      snapped.push({ km: gapKm(exit.at, p.at), from: pt(exit.at), to: pt(p.at) });
      if (p.chain === start) break;
      used.add(p.chain);
      const c = open[p.chain]!;
      ways.push(...c.ways);
      coords = [...coords, ...(p.side === 0 ? c.coords : [...c.coords].reverse())];
      exit = endOf(p.chain, p.side === 0 ? 1 : 0);
    }
    rings.push({ ways, coords: [...coords, coords[0]!], closed: true });
  }
  snapped.sort((a, b) => a.km - b.km);
  return { rings, snapped };
}

const orient = (a: Position, b: Position, c: Position): number => Math.sign((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!));
const onSegment = (a: Position, b: Position, p: Position): boolean =>
  Math.min(a[0]!, b[0]!) <= p[0]! && p[0]! <= Math.max(a[0]!, b[0]!) && Math.min(a[1]!, b[1]!) <= p[1]! && p[1]! <= Math.max(a[1]!, b[1]!);

function segmentsIntersect(p1: Position, p2: Position, q1: Position, q2: Position): boolean {
  const [o1, o2, o3, o4] = [orient(p1, p2, q1), orient(p1, p2, q2), orient(q1, q2, p1), orient(q1, q2, p2)];
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return (o1 === 0 && onSegment(p1, p2, q1)) || (o2 === 0 && onSegment(p1, p2, q2)) || (o3 === 0 && onSegment(q1, q2, p1)) || (o4 === 0 && onSegment(q1, q2, p2));
}

/** True if any two edges of a closed ring cross or touch, other than neighbours at their shared vertex. */
function selfIntersects(ring: Position[]): boolean {
  const n = ring.length - 1;
  const segs = Array.from({ length: n }, (_, i) => ({ i, a: ring[i]!, b: ring[i + 1]!, x0: Math.min(ring[i]![0]!, ring[i + 1]![0]!), x1: Math.max(ring[i]![0]!, ring[i + 1]![0]!) }));
  // Neighbouring edges share a vertex; they are bad only if the second turns straight back.
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [ring[i]!, ring[i + 1]!, ring[(i + 2) % n]!];
    if (orient(a, b, c) === 0 && (b[0]! - a[0]!) * (c[0]! - b[0]!) + (b[1]! - a[1]!) * (c[1]! - b[1]!) < 0) return true;
  }
  segs.sort((s, t) => s.x0 - t.x0 || s.i - t.i);
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k]!;
    for (let m = k + 1; m < segs.length && segs[m]!.x0 <= s.x1; m++) {
      const t = segs[m]!;
      const d = Math.abs(s.i - t.i);
      if (d === 1 || d === n - 1) continue;
      if (segmentsIntersect(s.a, s.b, t.a, t.b)) return true;
    }
  }
  return false;
}

function validateRing(ring: Position[], label: string): void {
  const name = `${label}: the ring through ${fmt(ring[0]!)}`;
  if (!same(ring[0]!, ring[ring.length - 1]!)) throw new Error(`${name} is not closed`);
  if (ring.length < 4) throw new Error(`${name} has no area`);
  const seen = new Set<string>();
  for (const p of ring.slice(0, -1)) {
    if (seen.has(key(p))) throw new Error(`${name} repeats the vertex ${fmt(p)}`);
    seen.add(key(p));
  }
  if (signedArea(ring) === 0) throw new Error(`${name} has no area`);
  if (selfIntersects(ring)) throw new Error(`${name} intersects itself`);
}

/** Removes repeated consecutive points; a way needs two distinct points. */
function cleanWays(lines: Position[][], label: string): Position[][] {
  return lines.map((line, i) => {
    const out: Position[] = [];
    for (const p of line) if (out.length === 0 || !same(out[out.length - 1]!, p)) out.push(pt(p));
    if (new Set(out.map(key)).size < 2) throw new Error(`${label}: way ${i} has fewer than two distinct points`);
    return out;
  });
}

/** Even-odd nesting of validated rings into polygons. */
function nest(rings: Position[][]): Position[][][] {
  const order = rings.map((r, i) => ({ r, i, area: Math.abs(signedArea(r)) })).sort((a, b) => b.area - a.area || a.i - b.i);
  const placed: { ring: Position[]; area: number; depth: number; polygon: number }[] = [];
  const polygons: Position[][][] = [];
  for (const { r, area } of order) {
    const p = interiorPoint([r]);
    let parent: (typeof placed)[number] | null = null;
    for (const q of placed) if (pointInRing(p, q.ring) && (!parent || q.area < parent.area)) parent = q;
    const depth = parent ? parent.depth + 1 : 0;
    if (depth % 2 === 0) {
      polygons.push([r]);
      placed.push({ ring: r, area, depth, polygon: polygons.length - 1 });
    } else {
      polygons[parent!.polygon]!.push(r);
      placed.push({ ring: r, area, depth, polygon: parent!.polygon });
    }
  }
  return polygons;
}

export function closeRings(lines: Position[][], limits: CloseRingsLimits, label: string): CloseRingsResult {
  if (lines.length === 0) throw new Error(`${label}: no linework to close`);
  const g = new Graph(cleanWays(lines, label));
  const trimmed = trimSpurs(g, limits.maxSpurKm, label);

  const crowded = [...g.nodes.values()].filter((n) => g.endsAt(n.at).length > 2).sort((a, b) => byLonLat(a.at, b.at));
  if (crowded.length > 0) {
    const n = crowded[0]!;
    throw new Error(`${label}: ${g.endsAt(n.at).length} way ends meet at ${fmt(n.at)}; closeRings joins ways only where exactly two ends meet (rings touching or crossing there cannot be told apart)`);
  }

  const all = chains(g);
  const { rings: gapRings, snapped } = closeGaps(
    all.filter((c) => !c.closed),
    limits.maxGapKm,
    label,
  );
  const rings = [...all.filter((c) => c.closed), ...gapRings].map((c) => ({ ...c, ways: [...c.ways].sort((a, b) => a - b) })).sort((a, b) => a.ways[0]! - b.ways[0]!);
  for (const r of rings) validateRing(r.coords, label);

  const uses = new Array<number>(lines.length).fill(0);
  for (const w of [...rings.flatMap((r) => r.ways), ...trimmed.flatMap((t) => t.ways)]) uses[w]!++;
  const misused = uses.findIndex((n) => n !== 1);
  if (misused >= 0) throw new Error(`${label}: way ${misused} is used ${uses[misused]} times; every way must be in exactly one ring or trimmed`);

  const polygons = nest(rings.map((r) => r.coords));
  return { geometry: { type: 'MultiPolygon', coordinates: polygons }, snapped, trimmed, rings: rings.map((r) => r.ways) };
}
