// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { closeRings } from '../../tools/map-pipeline/curate/closeRings';
import { planarArea, square, type Ring } from './fixtures/curation';

/** Splits a closed ring into two open ways at vertex `at`. */
const split = (ring: Ring, at: number): Ring[] => [ring.slice(0, at + 1), ring.slice(at)];
/** 1 km in degrees of longitude at the equator (R = 6371.0088 km). */
const KM = 180 / (Math.PI * 6371.0088);

describe('closeRings', () => {
  it('joins ways that meet exactly, in either direction, without snapping', () => {
    const [w1, w2] = split(square(0, 0, 1, 1), 2);
    const { geometry, snapped } = closeRings([w1!, [...w2!].reverse()], 1, 'relation 1');
    expect(snapped).toEqual([]);
    expect(geometry.type).toBe('MultiPolygon');
    expect(planarArea(geometry)).toBeCloseTo(1, 12);
  });

  it('closes a gap no wider than maxGapKm with a straight segment and reports its size', () => {
    const ways = split(square(0, 0, 1, 1), 2);
    ways[0]![0] = [0.4 * KM, 0]; // open the ring by 0.4 km at (0, 0)
    const { geometry, snapped } = closeRings(ways, 1, 'relation 1');
    expect(snapped).toHaveLength(1);
    expect(snapped[0]!.km).toBeCloseTo(0.4, 6);
    expect(snapped[0]!.from).toEqual([0, 0]);
    expect(snapped[0]!.to).toEqual([0.4 * KM, 0]);
    expect(planarArea(geometry)).toBeCloseTo(1, 12);
  });

  it('closes several gaps, smallest first', () => {
    const ways: Ring[] = [
      [[0.3 * KM, 0], [1, 0], [1, 1]],
      [[1, 1 + 0.2 * KM], [0, 1], [0, 0]],
    ];
    const { snapped, geometry } = closeRings(ways, 1, 'relation 1');
    expect(snapped.map((s) => Math.round(s.km * 1000) / 1000)).toEqual([0.2, 0.3]);
    expect(planarArea(geometry)).toBeCloseTo(1, 2);
  });

  it('throws on a gap wider than maxGapKm, naming the label and the gap size', () => {
    const ways = split(square(0, 0, 1, 1), 2);
    ways[0]![0] = [1.5 * KM, 0];
    expect(() => closeRings(ways, 1, 'relation 9 (Syria)')).toThrow(/relation 9 \(Syria\): .*gap of 1\.500 km .*maxGapKm 1/);
  });

  it('builds holes and islands from ring nesting (even-odd)', () => {
    const outer = split(square(0, 0, 10, 10), 2);
    const hole = split(square(2, 2, 8, 8), 1);
    const island = [square(4, 4, 5, 5)];
    const { geometry } = closeRings([...outer, ...hole, ...island], 1, 'relation 1');
    expect(geometry.coordinates).toHaveLength(2);
    expect(planarArea(geometry)).toBeCloseTo(100 - 36 + 1, 9);
    const withHole = geometry.coordinates.find((p) => p.length === 2);
    expect(withHole).toBeDefined();
  });

  it('a dangling way (spur) is closed back on itself and dropped as a ring with no area', () => {
    const ring = square(0, 0, 1, 1);
    const spur: Ring = [
      [0, 0],
      [-0.3 * KM, 0],
    ];
    const { geometry, snapped, degenerateRings } = closeRings([...split(ring, 2), spur], 1, 'relation 1');
    expect(snapped).toHaveLength(1);
    expect(snapped[0]!.km).toBeCloseTo(0.3, 6);
    expect(planarArea(geometry)).toBeCloseTo(1, 12);
    expect(geometry.coordinates).toHaveLength(1);
    expect(degenerateRings).toBe(1);
  });

  it('throws when the linework closes into nothing with area', () => {
    expect(() => closeRings([[[0, 0], [0.1 * KM, 0]]], 1, 'relation 4')).toThrow(/relation 4: the linework closes into no ring with area/);
  });

  it('throws when there is no linework', () => {
    expect(() => closeRings([], 1, 'relation 3')).toThrow(/relation 3: no linework/);
  });

  it('is deterministic', () => {
    const ways = split(square(0, 0, 1, 1), 2);
    ways[0]![0] = [0.4 * KM, 0];
    expect(JSON.stringify(closeRings(ways, 1, 'r'))).toBe(JSON.stringify(closeRings(structuredClone(ways), 1, 'r')));
  });
});
