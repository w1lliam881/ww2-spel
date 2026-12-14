// @vitest-environment node
import type { Position } from 'geojson';
import { describe, expect, it } from 'vitest';
import { closeRings } from '../../tools/map-pipeline/curate/closeRings';
import { planarArea, square, type Ring } from './fixtures/curation';

/** Splits a closed ring into two open ways at vertex `at`. */
const split = (ring: Ring, at: number): Ring[] => [ring.slice(0, at + 1), ring.slice(at)];
/** 1 km in degrees of longitude at the equator (R = 6371.0088 km). */
const KM = 180 / (Math.PI * 6371.0088);
const LIMITS = { maxGapKm: 1, maxSpurKm: 1 };

/** No ring of the result repeats a vertex (other than its closing one). */
const simpleRings = (rings: Position[][][]): boolean => rings.flat().every((r) => new Set(r.slice(0, -1).map((p) => `${p[0]},${p[1]}`)).size === r.length - 1);

describe('closeRings', () => {
  it('joins ways that meet exactly, in either direction, without snapping', () => {
    const [w1, w2] = split(square(0, 0, 1, 1), 2);
    const { geometry, snapped, trimmed, rings } = closeRings([w1!, [...w2!].reverse()], LIMITS, 'relation 1');
    expect(snapped).toEqual([]);
    expect(trimmed).toEqual([]);
    expect(rings).toEqual([[0, 1]]);
    expect(geometry.type).toBe('MultiPolygon');
    expect(planarArea(geometry)).toBeCloseTo(1, 12);
  });

  it('closes a gap no wider than maxGapKm with a straight segment and reports its size', () => {
    const ways = split(square(0, 0, 1, 1), 2);
    ways[0]![0] = [0.4 * KM, 0]; // open the ring by 0.4 km at (0, 0)
    const { geometry, snapped } = closeRings(ways, LIMITS, 'relation 1');
    expect(snapped).toHaveLength(1);
    expect(snapped[0]!.km).toBeCloseTo(0.4, 6);
    expect(snapped[0]!.from).toEqual([0, 0]);
    expect(snapped[0]!.to).toEqual([0.4 * KM, 0]);
    expect(planarArea(geometry)).toBeCloseTo(1, 12);
  });

  it('closes several gaps of one ring, smallest first', () => {
    const ways: Ring[] = [
      [[0.3 * KM, 0], [1, 0], [1, 1]],
      [[1, 1 + 0.2 * KM], [0, 1], [0, 0]],
    ];
    const { snapped, geometry, rings } = closeRings(ways, LIMITS, 'relation 1');
    expect(snapped.map((s) => Math.round(s.km * 1000) / 1000)).toEqual([0.2, 0.3]);
    expect(rings).toEqual([[0, 1]]);
    expect(planarArea(geometry)).toBeCloseTo(1, 2);
  });

  it('throws on a gap wider than maxGapKm, naming the label and the gap size', () => {
    const ways = split(square(0, 0, 1, 1), 2);
    ways[0]![0] = [1.5 * KM, 0];
    expect(() => closeRings(ways, LIMITS, 'relation 9 (Syria)')).toThrow(/relation 9 \(Syria\): .*gap of 1\.500 km .*maxGapKm 1/);
  });

  it('builds holes and islands from ring nesting (even-odd)', () => {
    const outer = split(square(0, 0, 10, 10), 2);
    const hole = split(square(2, 2, 8, 8), 1);
    const island = [square(4, 4, 5, 5)];
    const { geometry } = closeRings([...outer, ...hole, ...island], LIMITS, 'relation 1');
    expect(geometry.coordinates).toHaveLength(2);
    expect(planarArea(geometry)).toBeCloseTo(100 - 36 + 1, 9);
    const withHole = geometry.coordinates.find((p) => p.length === 2);
    expect(withHole).toBeDefined();
  });

  it('keeps two closed ways that touch at a vertex as two rings', () => {
    const { geometry } = closeRings([square(0, 0, 1, 1), square(-2, -2, 0, 0)], LIMITS, 'relation 1');
    expect(geometry.coordinates).toHaveLength(2);
    expect(planarArea(geometry)).toBeCloseTo(5, 12);
  });

  describe('dangling spurs (ruling R28)', () => {
    const ring = square(0, 0, 1, 1);
    const spur = (km: number): Ring => [
      [0, 0],
      [-km * KM, 0],
    ];

    it('trims a spur listed before the ring ways: no spike, no snap, logged with its size and ends', () => {
      const { geometry, snapped, trimmed, rings } = closeRings([spur(0.3), ...split(ring, 2)], LIMITS, 'relation 1');
      expect(snapped).toEqual([]);
      expect(trimmed).toHaveLength(1);
      expect(trimmed[0]!.km).toBeCloseTo(0.3, 6);
      expect(trimmed[0]!.junction).toEqual([0, 0]);
      expect(trimmed[0]!.free).toEqual([-0.3 * KM, 0]);
      expect(trimmed[0]!.ways).toEqual([0]);
      expect(rings).toEqual([[1, 2]]);
      expect(geometry.coordinates).toHaveLength(1);
      expect(geometry.coordinates[0]![0]).toHaveLength(5);
      expect(simpleRings(geometry.coordinates)).toBe(true);
      expect(planarArea(geometry)).toBeCloseTo(1, 12);
    });

    it('trims a spur listed after the ring ways the same way', () => {
      const { geometry, trimmed, rings } = closeRings([...split(ring, 2), spur(0.3)], LIMITS, 'relation 1');
      expect(trimmed.map((t) => t.ways)).toEqual([[2]]);
      expect(rings).toEqual([[0, 1]]);
      expect(geometry.coordinates[0]![0]).toHaveLength(5);
    });

    it('trims a spur made of several ways as one, with its total length', () => {
      const s: Ring[] = [
        [[0, 0], [-0.2 * KM, 0]],
        [[-0.2 * KM, 0], [-0.2 * KM, -0.3 * KM]],
      ];
      const { trimmed } = closeRings([s[1]!, ...split(ring, 2), s[0]!], LIMITS, 'relation 1');
      expect(trimmed).toHaveLength(1);
      expect(trimmed[0]!.km).toBeCloseTo(0.5, 4);
      expect(trimmed[0]!.ways).toEqual([0, 3]);
      expect(trimmed[0]!.junction).toEqual([0, 0]);
    });

    it('throws a spur error, not a gap error, for a spur longer than maxSpurKm', () => {
      expect(() => closeRings([...split(ring, 2), spur(0.6)], { maxGapKm: 1, maxSpurKm: 0.5 }, 'relation 5')).toThrow(
        /relation 5: dangling way of 0\.600 km from \[0, 0\] to \[-0\.005\d+, 0\] exceeds maxSpurKm 0\.5/,
      );
    });

    it('applies maxGapKm to gaps and maxSpurKm to spurs separately', () => {
      const open = split(ring, 2);
      open[0]![0] = [0.3 * KM, 0];
      expect(() => closeRings(open, { maxGapKm: 0.2, maxSpurKm: 1 }, 'relation 6')).toThrow(/relation 6: gap of 0\.300 km .*maxGapKm 0\.2/);
      expect(closeRings(open, { maxGapKm: 0.4, maxSpurKm: 0.1 }, 'relation 6').snapped).toHaveLength(1);
    });
  });

  describe('never bridges different rings (review I-1)', () => {
    it('two rings touching at a vertex (ways A1, B1, A2, B2) throws instead of building a figure-8', () => {
      const a = split(square(0, 0, 1, 1), 2); // A1 ends at (1, 1), A2 starts there
      const b = split([[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]], 2);
      const ways = [a[0]!, b[0]!, a[1]!, b[1]!];
      expect(() => closeRings(ways, LIMITS, 'relation 2')).toThrow(/relation 2: 4 way ends meet at \[1, 1\]/);
    });

    it('two equal rings touching at a vertex throw the same clear message', () => {
      const a = split(square(0, 0, 1, 1), 2);
      const b = split([[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]], 2);
      expect(() => closeRings([a[0]!, b[0]!, a[1]!, b[1]!], LIMITS, 'relation 2')).toThrow(/relation 2: 4 way ends meet at \[1, 1\]/);
    });

    it('two open rings 0.05 km apart with facing 0.3 km gaps throw "ambiguous gap" instead of a 50 m channel', () => {
      const h = 0.15 * KM;
      const d = 0.05 * KM;
      const wayA: Ring = [[1, 0.5 + h], [1, 1], [0, 1], [0, 0], [1, 0], [1, 0.5 - h]];
      const wayB: Ring = [[1 + d, 0.5 - h], [1 + d, 0], [2, 0], [2, 1], [1 + d, 1], [1 + d, 0.5 + h]];
      expect(() => closeRings([wayA, wayB], LIMITS, 'relation 3')).toThrow(/relation 3: ambiguous gap near \[1, 0\.49\d+\]: 3 way ends within maxGapKm 1/);
    });

    it('throws where three way ends meet and none is a spur', () => {
      // A square split at (0, 0) and (1, 1) plus a diagonal between them.
      const ways: Ring[] = [
        [[0, 0], [1, 0], [1, 1]],
        [[1, 1], [0, 1], [0, 0]],
        [[0, 0], [1, 1]],
      ];
      expect(() => closeRings(ways, LIMITS, 'relation 4')).toThrow(/relation 4: 3 way ends meet at \[0, 0\]/);
    });
  });

  describe('validates every ring it returns', () => {
    it('throws on a ring with no area (an isolated short line closed on itself)', () => {
      expect(() => closeRings([[[0, 0], [0.1 * KM, 0]]], LIMITS, 'relation 4')).toThrow(/relation 4: the ring through \[0, 0\] has no area/);
    });

    it('throws on a self-intersecting ring', () => {
      const bowtie: Ring = [[0, 0], [1, 1], [1, 0], [0, 2], [0, 0.3 * KM]];
      expect(() => closeRings([bowtie], LIMITS, 'relation 7')).toThrow(/relation 7: the ring through \[0, 0\] intersects itself/);
    });

    it('throws on a ring that repeats a vertex', () => {
      const eight: Ring = [[0, 0], [1, 0], [1, 1], [0, 0], [-1, 0], [-1, -1], [0, 0]];
      expect(() => closeRings([eight], LIMITS, 'relation 8')).toThrow(/relation 8: the ring through \[0, 0\] repeats the vertex \[0, 0\]/);
    });

    it('throws on a way with fewer than two distinct points', () => {
      expect(() => closeRings([square(0, 0, 1, 1), [[5, 5], [5, 5]]], LIMITS, 'relation 9')).toThrow(/relation 9: way 1 has fewer than two distinct points/);
    });

    it('accounts for every way: each is in exactly one ring or trimmed', () => {
      const ring = split(square(0, 0, 1, 1), 2);
      const island = split(square(3, 3, 4, 4), 1);
      const spur: Ring = [[3, 3], [3 - 0.2 * KM, 3]];
      const r = closeRings([island[1]!, spur, ring[0]!, island[0]!, ring[1]!], LIMITS, 'relation 1');
      const used = [...r.rings.flat(), ...r.trimmed.flatMap((t) => t.ways)].sort((a, b) => a - b);
      expect(used).toEqual([0, 1, 2, 3, 4]);
      expect(r.rings).toEqual([
        [0, 3],
        [2, 4],
      ]);
    });
  });

  it('throws when there is no linework', () => {
    expect(() => closeRings([], LIMITS, 'relation 3')).toThrow(/relation 3: no linework/);
  });

  it('is deterministic', () => {
    const ways = split(square(0, 0, 1, 1), 2);
    ways[0]![0] = [0.4 * KM, 0];
    expect(JSON.stringify(closeRings(ways, LIMITS, 'r'))).toBe(JSON.stringify(closeRings(structuredClone(ways), LIMITS, 'r')));
  });
});
