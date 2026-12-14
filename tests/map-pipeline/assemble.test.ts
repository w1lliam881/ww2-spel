// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Polygon, Position } from 'geojson';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../guardrails/root';
import { assembleRelations } from '../../tools/map-pipeline/ohm/assemble';

const squareFixture: unknown = JSON.parse(readFileSync(join(ROOT, 'tests/map-pipeline/fixtures/square-relation.json'), 'utf8'));

/** Planar shoelace area in square degrees. */
function ringArea(ring: Position[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x1, y1] = ring[i] as [number, number];
    const [x2, y2] = ring[i + 1] as [number, number];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

type Member = { type: string; ref: number; role: string; geometry?: { lat: number; lon: number }[] };
const line = (ref: number, role: string, pts: [number, number][]): Member => ({
  type: 'way',
  ref,
  role,
  geometry: pts.map(([lon, lat]) => ({ lat, lon })),
});
const relation = (id: number, members: Member[], tags: Record<string, string> = {}) => ({
  type: 'relation',
  id,
  members,
  tags: { type: 'boundary', boundary: 'administrative', admin_level: '2', name: `R${id}`, ...tags },
});

describe('assembleRelations', () => {
  it('assembles the square fixture into one Polygon of about 1 deg²', () => {
    const { features, failed } = assembleRelations(squareFixture);
    expect(failed).toEqual([]);
    expect(features).toHaveLength(1);
    const geometry = features[0]!.geometry as Polygon;
    expect(geometry.type).toBe('Polygon');
    expect(geometry.coordinates).toHaveLength(1);
    expect(ringArea(geometry.coordinates[0]!)).toBeCloseTo(1, 6);
  });

  it('carries the documented properties', () => {
    const { features } = assembleRelations(squareFixture, { isoDay: '1936-01-01' });
    expect(features[0]!.properties).toEqual({
      ohmRelation: 1001,
      name: 'Quadratien',
      nameEn: 'Squareland',
      startDate: '1930',
      endDate: '1940-05-01',
      ambiguousDate: false,
    });
  });

  it('marks ambiguousDate when the start date is imprecise and touches the day', () => {
    const { features } = assembleRelations(squareFixture, { isoDay: '1930-06-15' });
    expect(features[0]!.properties?.['ambiguousDate']).toBe(true);
  });

  it('a relation made only of boundary-role lines with no closed ring goes to failed', () => {
    const lineOnly = relation(42, [
      line(1, 'boundary', [
        [28, 60],
        [29, 61],
      ]),
      line(2, 'boundary', [
        [29, 61],
        [30, 63],
      ]),
    ]);
    const { features, failed } = assembleRelations({ elements: [lineOnly] });
    expect(features).toEqual([]);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ id: 42, name: 'R42' });
    expect(failed[0]!.reason).toMatch(/outer/);
  });

  it('an outer ring that does not close goes to failed', () => {
    const open = relation(43, [
      line(1, 'outer', [
        [0, 0],
        [1, 0],
        [1, 1],
      ]),
      line(2, 'outer', [
        [1, 1],
        [0, 1],
        [0, 0.5],
      ]),
    ]);
    const { features, failed } = assembleRelations({ elements: [open] });
    expect(features).toEqual([]);
    expect(failed[0]).toMatchObject({ id: 43 });
    expect(failed[0]!.reason).toMatch(/unclosed/);
  });

  it('a member way without geometry goes to failed', () => {
    const missing = relation(44, [
      line(1, 'outer', [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ]),
      { type: 'way', ref: 2, role: 'outer' },
    ]);
    const { failed } = assembleRelations({ elements: [missing] });
    expect(failed[0]).toMatchObject({ id: 44 });
    expect(failed[0]!.reason).toMatch(/geometry/);
  });

  describe('keeps failed relations as raw linework (R24)', () => {
    it('an unclosed outer ring becomes a MultiLineString of its ways with assemblyFailed and the reason', () => {
      const open = relation(43, [
        line(1, 'outer', [
          [0, 0],
          [1, 0],
          [1, 1],
        ]),
        line(2, 'outer', [
          [1, 1],
          [0, 1],
          [0, 0.5],
        ]),
      ]);
      const { linework, failed } = assembleRelations({ elements: [open] }, { isoDay: '1936-01-01' });
      expect(linework).toHaveLength(1);
      expect(linework[0]!.geometry).toEqual({
        type: 'MultiLineString',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
          [
            [1, 1],
            [0, 1],
            [0, 0.5],
          ],
        ],
      });
      expect(linework[0]!.properties).toEqual({
        ohmRelation: 43,
        name: 'R43',
        nameEn: null,
        startDate: null,
        endDate: null,
        ambiguousDate: false,
        assemblyFailed: true,
        assemblyFailure: failed[0]!.reason,
      });
    });

    it('uses only ring-role ways with complete geometry, once each; with no ring-role ways, all ways', () => {
      const r = relation(45, [
        line(1, 'outer', [
          [0, 0],
          [1, 0],
        ]),
        line(1, 'outer', [
          [0, 0],
          [1, 0],
        ]),
        line(2, 'subarea', [
          [5, 5],
          [6, 6],
        ]),
        { type: 'way', ref: 3, role: 'outer' },
      ]);
      const boundaryOnly = relation(46, [
        line(4, 'boundary', [
          [28, 60],
          [29, 61],
        ]),
      ]);
      const { linework } = assembleRelations({ elements: [r, boundaryOnly] });
      expect(linework.map((f) => f.properties.ohmRelation)).toEqual([45, 46]);
      // The ways left out are recorded (review m5); the property is absent when none are.
      expect(linework[0]!.properties.omittedWays).toEqual([2, 3]);
      expect(linework[1]!.properties).not.toHaveProperty('omittedWays');
      expect(linework[0]!.geometry.coordinates).toEqual([
        [
          [0, 0],
          [1, 0],
        ],
      ]);
      expect(linework[1]!.geometry.coordinates).toEqual([
        [
          [28, 60],
          [29, 61],
        ],
      ]);
    });

    it('assembled relations produce no linework', () => {
      expect(assembleRelations(squareFixture).linework).toEqual([]);
    });
  });

  it('builds a MultiPolygon with a hole and sorts features by relation id', () => {
    const square = (x: number, y: number, s: number): [number, number][] => [
      [x, y],
      [x + s, y],
      [x + s, y + s],
      [x, y + s],
      [x, y],
    ];
    const multi = relation(50, [line(1, 'outer', square(0, 0, 4)), line(2, 'inner', square(1, 1, 1)), line(3, 'outer', square(10, 0, 1))]);
    const single = relation(7, [line(4, 'outer', square(20, 0, 1))]);
    const { features, failed } = assembleRelations({ elements: [multi, single] });
    expect(failed).toEqual([]);
    expect(features.map((f) => f.properties?.['ohmRelation'])).toEqual([7, 50]);
    const geom = features[1]!.geometry;
    expect(geom.type).toBe('MultiPolygon');
    if (geom.type !== 'MultiPolygon') return;
    const rings = geom.coordinates.map((p) => p.length).sort();
    expect(rings).toEqual([1, 2]);
  });

  describe('rings osmtogeojson would drop silently (review I-2)', () => {
    const sq: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0],
    ];

    it('a valid square plus a stray unclosed 2-node outer way fails', () => {
      const r = relation(60, [line(1, 'outer', sq), line(2, 'outer', [[10, 10], [11, 10]])]);
      const { features, failed } = assembleRelations({ elements: [r] });
      expect(features).toEqual([]);
      expect(failed).toEqual([{ id: 60, name: 'R60', reason: expect.stringMatching(/dangling|not used/) }]);
    });

    it('a valid square plus a stray unclosed 3-node outer way fails', () => {
      const r = relation(61, [line(1, 'outer', sq), line(2, 'outer', [[10, 10], [11, 10], [11, 11]])]);
      const { failed } = assembleRelations({ elements: [r] });
      expect(failed).toEqual([{ id: 61, name: 'R61', reason: expect.stringMatching(/dangling|not used/) }]);
    });

    it('a valid square plus an inner ring that lies outside it fails', () => {
      const r = relation(62, [line(1, 'outer', sq), line(2, 'inner', [[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]])]);
      const { failed } = assembleRelations({ elements: [r] });
      expect(failed).toEqual([{ id: 62, name: 'R62', reason: expect.stringMatching(/not used in any ring/) }]);
    });

    it('a closed 3-point outer ring (too short to be a polygon) fails', () => {
      const r = relation(63, [line(1, 'outer', sq), line(2, 'outer', [[10, 10], [11, 10], [10, 10]])]);
      const { failed } = assembleRelations({ elements: [r] });
      expect(failed).toEqual([{ id: 63, name: 'R63', reason: expect.stringMatching(/not used in any ring/) }]);
    });

    it('members with other roles are reported as warnings, not failures; label/admin_centre nodes are not', () => {
      const r = {
        ...relation(64, [line(1, 'outer', sq), line(2, 'subarea', [[1, 1], [2, 2]])]),
      };
      (r.members as unknown[]).push({ type: 'relation', ref: 99, role: 'outer' }, { type: 'node', ref: 5, role: 'admin_centre', lat: 1, lon: 1 });
      const { features, failed, warnings } = assembleRelations({ elements: [r] });
      expect(failed).toEqual([]);
      expect(features).toHaveLength(1);
      expect(warnings).toEqual([{ id: 64, name: 'R64', message: 'members ignored by assembly: relation:outer×1, way:subarea×1' }]);
    });

    it('an empty-role way is joined as outer, like osmtogeojson does', () => {
      const r = relation(65, [line(1, 'outer', sq.slice(0, 3)), line(2, '', sq.slice(2))]);
      const { features, failed } = assembleRelations({ elements: [r] });
      expect(failed).toEqual([]);
      expect(features).toHaveLength(1);
    });
  });

  it('does not mutate its input', () => {
    const input: unknown = JSON.parse(JSON.stringify(squareFixture));
    const before = JSON.stringify(input);
    assembleRelations(input);
    expect(JSON.stringify(input)).toBe(before);
  });

  it('throws on input that is not an Overpass JSON document', () => {
    expect(() => assembleRelations({ nope: true })).toThrow(/elements/);
  });
});
