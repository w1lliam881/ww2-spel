// @vitest-environment node
import type { Feature, MultiPolygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { applyRules, NOT_A_RULE, type CuratedRegion } from '../../tools/map-pipeline/curate/applyRules';
import { areaKm2 } from '../../tools/map-pipeline/curate/area';
import { findGaps, isSliver } from '../../tools/map-pipeline/curate/gaps';
import type { Rule } from '../../tools/map-pipeline/rules/schema';
import { A, B, LAND, failedFeature, inside, multi, ohmFeature, planarArea, polygon, rectKm2, relDiff, signedRingArea, square, type Ring } from './fixtures/curation';

const S = ['test-source'];
const assign = (ohmRelation: number, polity: string, extra: Partial<Rule> = {}): Rule => ({ op: 'assign', ohmRelation, polity, sources: S, ...extra }) as Rule;
const region = (regions: CuratedRegion[], id: string): CuratedRegion => {
  const r = regions.find((x) => x.properties.id === id);
  if (!r) throw new Error(`no region ${id} in ${regions.map((x) => x.properties.id).join(', ')}`);
  return r;
};

/** A(0..2) and B(2..4) side by side, with a 0.1° × 0.1° notch cut from both at the shared edge. */
const NOTCHED_A = polygon([
  [0, 0],
  [2, 0],
  [2, 0.95],
  [1.95, 0.95],
  [1.95, 1.05],
  [2, 1.05],
  [2, 2],
  [0, 2],
  [0, 0],
]);
const NOTCHED_B = polygon([
  [2, 0],
  [4, 0],
  [4, 2],
  [2, 2],
  [2, 1.05],
  [2.05, 1.05],
  [2.05, 0.95],
  [2, 0.95],
  [2, 0],
]);

describe('applyRules: brief cases (squares A(0..2,0..2), B(1..3,0..2), land covering everything)', () => {
  it('subtract B from A leaves A with the part outside B', async () => {
    const { regions, overlaps } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, B)],
      [assign(1, 'AAA'), assign(2, 'BBB'), { op: 'subtract', from: 'AAA', minus: ['BBB'], reason: 'B holds the strip' }],
      LAND,
      [],
    );
    // A − B = [0,1] × [0,2]. (The brief says "about 1 deg²"; for these squares it is 2 deg².)
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(2, 9);
    expect(relDiff(areaKm2(region(regions, 'R_AAA').geometry), rectKm2(0, 0, 1, 2))).toBeLessThan(1e-3);
    expect(planarArea(region(regions, 'R_BBB').geometry)).toBeCloseTo(4, 9);
    expect(overlaps).toEqual([]);
  });

  it('zone overlapOf [A,B] creates R_Z with claims [A,B] and removes the overlap from both', async () => {
    const { regions, overlaps } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, B)],
      [
        assign(1, 'AAA'),
        assign(2, 'BBB'),
        {
          op: 'zone',
          id: 'R_Z',
          kind: 'disputed_zone',
          geometry: { overlapOf: ['AAA', 'BBB'] },
          owner: null,
          controller: null,
          claims: ['AAA', 'BBB'],
          sources: S,
          note: 'claimed by both',
        },
      ],
      LAND,
      [],
    );
    expect(regions.map((r) => r.properties.id)).toEqual(['R_AAA', 'R_BBB', 'R_Z']);
    const z = region(regions, 'R_Z');
    expect(z.properties).toMatchObject({ id: 'R_Z', kind: 'disputed_zone', owner: null, controller: null, claims: ['AAA', 'BBB'], sources: S, note: 'claimed by both' });
    expect(planarArea(z.geometry)).toBeCloseTo(2, 9);
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(2, 9);
    expect(planarArea(region(regions, 'R_BBB').geometry)).toBeCloseTo(2, 9);
    expect(overlaps).toEqual([]);
  });

  it('splitParts moves only the part whose centroid is inside the bbox', async () => {
    const twoParts = multi([square(0, 0, 2, 2)], [square(5, 5, 5.5, 5.5)]);
    const { regions } = await applyRules(
      [ohmFeature(1, twoParts)],
      [assign(1, 'AAA'), { op: 'splitParts', polity: 'AAA', bbox: [4, 4, 6, 6], newPolity: 'CCC', sources: ['split-source'] }],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(4, 9);
    const c = region(regions, 'R_CCC');
    expect(planarArea(c.geometry)).toBeCloseTo(0.25, 9);
    expect(c.geometry.coordinates).toHaveLength(1);
    expect(c.properties).toMatchObject({ kind: 'territory', owner: 'CCC', controller: 'CCC', sources: ['split-source', 'test-source'] });
  });

  it('a 0.01 deg² hole touching only A is auto-merged into A', async () => {
    const holed = polygon(square(0, 0, 2, 2), square(0.5, 0.5, 0.6, 0.6));
    const { regions, gaps, log } = await applyRules([ohmFeature(1, holed)], [assign(1, 'AAA')], LAND, []);
    const r = region(regions, 'R_AAA');
    expect(planarArea(r.geometry)).toBeCloseTo(4, 9);
    expect(r.geometry.coordinates[0]).toHaveLength(1); // the hole is gone
    const hole = gaps.filter((g) => inside(g.near, 0.5, 0.5, 0.6, 0.6));
    expect(hole).toHaveLength(1);
    expect(hole[0]!.resolved).toBe('auto');
    expect(relDiff(hole[0]!.areaKm2, rectKm2(0.5, 0.5, 0.6, 0.6))).toBeLessThan(1e-3);
    expect(log.some((e) => e.op === 'autoGap' && /R_AAA/.test(e.detail))).toBe(true);
  });

  it('a gap touching A and B stays unresolved', async () => {
    const { regions, gaps } = await applyRules([ohmFeature(1, NOTCHED_A), ohmFeature(2, NOTCHED_B)], [assign(1, 'AAA'), assign(2, 'BBB')], LAND, []);
    const notch = gaps.filter((g) => inside(g.near, 1.95, 0.95, 2.05, 1.05));
    expect(notch).toHaveLength(1);
    expect(notch[0]!.resolved).toBe('unresolved');
    expect(relDiff(notch[0]!.areaKm2, rectKm2(1.95, 0.95, 2.05, 1.05))).toBeLessThan(1e-3);
    expect(notch[0]!.areaKm2).toBeLessThan(1000);
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(4 - 0.005, 9);
  });

  it('an assign to an unknown relation throws', async () => {
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), assign(999, 'BBB')], LAND, [])).rejects.toThrow(/relation 999 not found/);
  });

  it('overlaps reports A∩B when no rule resolves it', async () => {
    const { overlaps } = await applyRules([ohmFeature(1, A), ohmFeature(2, B)], [assign(1, 'AAA'), assign(2, 'BBB')], LAND, []);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]).toMatchObject({ a: 'R_AAA', b: 'R_BBB' });
    expect(relDiff(overlaps[0]!.areaKm2, rectKm2(1, 0, 2, 2))).toBeLessThan(1e-3);
  });

  it('every output region has a boundaryBasis: historical by default, approximate from carve', async () => {
    const plain = await applyRules([ohmFeature(1, A), ohmFeature(2, B)], [assign(1, 'AAA'), assign(2, 'BBB')], LAND, []);
    expect(plain.regions.map((r) => r.properties.boundaryBasis)).toEqual(['historical', 'historical']);

    const admin1: Feature[] = [{ type: 'Feature', properties: { adm1_code: 'XX-1', name: 'North' }, geometry: polygon(square(0, 1, 2, 2)) }];
    const carved = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, polygon(square(5, 5, 6, 6)))],
      [
        assign(1, 'AAA'),
        assign(2, 'BBB'),
        { op: 'carve', from: 'AAA', polity: 'DDD', admin1: ['XX-1'], boundaryBasis: 'approximate', sources: ['carve-source'], note: 'faction area' },
      ],
      LAND,
      [],
      admin1,
    );
    for (const r of carved.regions) expect(['historical', 'approximate', 'constructed']).toContain(r.properties.boundaryBasis);
    const d = region(carved.regions, 'R_DDD');
    // The carved piece keeps the sources of the region it came from, plus the carve rule's.
    expect(d.properties).toMatchObject({ boundaryBasis: 'approximate', owner: 'DDD', sources: ['carve-source', 'test-source'], note: 'faction area' });
    expect(planarArea(d.geometry)).toBeCloseTo(2, 9);
    // The carved-from region now has an approximate boundary too (the carve line).
    expect(region(carved.regions, 'R_AAA').properties.boundaryBasis).toBe('approximate');
    expect(planarArea(region(carved.regions, 'R_AAA').geometry)).toBeCloseTo(2, 9);
    expect(region(carved.regions, 'R_BBB').properties.boundaryBasis).toBe('historical');
  });
});

describe('applyRules: determinism and output form', () => {
  const run = () =>
    applyRules(
      [ohmFeature(2, NOTCHED_B), ohmFeature(1, NOTCHED_A), ohmFeature(3, B)],
      [assign(1, 'AAA'), assign(2, 'BBB'), assign(3, 'CCC')],
      LAND,
      [{ type: 'Feature', properties: {}, geometry: polygon(square(0.2, 0.2, 0.4, 0.4)) }],
    );

  it('two runs on the fixtures give identical JSON', async () => {
    const a = await run();
    const b = await run();
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('the order of the input features does not change the output', async () => {
    const a = await run();
    const b = await applyRules(
      [ohmFeature(3, B), ohmFeature(1, NOTCHED_A), ohmFeature(2, NOTCHED_B)],
      [assign(1, 'AAA'), assign(2, 'BBB'), assign(3, 'CCC')],
      LAND,
      [{ type: 'Feature', properties: {}, geometry: polygon(square(0.2, 0.2, 0.4, 0.4)) }],
    );
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('regions are sorted by id, are MultiPolygon features with id and RegionData properties', async () => {
    const { regions } = await run();
    expect(regions.map((r) => r.id)).toEqual(['R_AAA', 'R_BBB', 'R_CCC']);
    for (const r of regions) {
      expect(r.type).toBe('Feature');
      expect(r.geometry.type).toBe('MultiPolygon');
      expect(Object.keys(r.properties)).toEqual(['id', 'kind', 'owner', 'controller', 'claims', 'boundaryBasis', 'sources']);
    }
    expect(region(regions, 'R_AAA').properties).toEqual({
      id: 'R_AAA',
      kind: 'territory',
      owner: 'AAA',
      controller: 'AAA',
      claims: [],
      boundaryBasis: 'historical',
      sources: ['test-source'],
    });
  });

  it('outer rings are clockwise and holes counter-clockwise (d3-geo / TopoJSON winding)', async () => {
    const { regions } = await run();
    const holed = region(regions, 'R_AAA').geometry; // the lake makes a hole
    expect(holed.coordinates[0]).toHaveLength(2);
    for (const r of regions) {
      for (const poly of r.geometry.coordinates) {
        poly.forEach((ring, i) => expect(Math.sign(signedRingArea(ring))).toBe(i === 0 ? -1 : 1));
      }
    }
  });

  it('rounds output coordinates to 6 decimals', async () => {
    const odd = polygon([
      [0.12345678912, 0],
      [2, 0],
      [2, 2],
      [0, 2.00000049],
      [0.12345678912, 0],
    ]);
    const { regions } = await applyRules([ohmFeature(1, odd)], [assign(1, 'AAA')], LAND, []);
    const coords = region(regions, 'R_AAA').geometry.coordinates.flat(2);
    for (const [x, y] of coords as [number, number][]) {
      expect(Math.round(x * 1e6) / 1e6).toBe(x);
      expect(Math.round(y * 1e6) / 1e6).toBe(y);
    }
    expect(coords).toContainEqual([0.123457, 0]);
    expect(coords).toContainEqual([0, 2]);
  });
});

describe('applyRules: assign and drop', () => {
  it('assign gives owner = controller = polity, no claims, the sources (sorted, unique) and the note', async () => {
    const { regions } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, polygon(square(5, 5, 6, 6)))],
      [assign(1, 'AAA', { sources: ['zeta', 'alpha'], note: 'mainland' } as Partial<Rule>), assign(2, 'AAA', { sources: ['alpha'] } as Partial<Rule>)],
      LAND,
      [],
    );
    expect(regions).toHaveLength(1);
    expect(region(regions, 'R_AAA').properties).toEqual({
      id: 'R_AAA',
      kind: 'territory',
      owner: 'AAA',
      controller: 'AAA',
      claims: [],
      boundaryBasis: 'historical',
      sources: ['alpha', 'zeta'],
      note: 'mainland',
    });
  });

  it('several relations assigned to one polity are merged into one region', async () => {
    const { regions, overlaps } = await applyRules([ohmFeature(1, A), ohmFeature(2, B)], [assign(1, 'AAA'), assign(2, 'AAA')], LAND, []);
    expect(regions).toHaveLength(1);
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(6, 9);
    expect(region(regions, 'R_AAA').geometry.coordinates).toHaveLength(1);
    expect(overlaps).toEqual([]);
  });

  it('drop removes a relation and logs the reason', async () => {
    const { regions, log } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, B)],
      [assign(1, 'AAA'), { op: 'drop', ohmRelation: 2, reason: 'administrative umbrella', sources: S }],
      LAND,
      [],
    );
    expect(regions.map((r) => r.id)).toEqual(['R_AAA']);
    expect(log).toContainEqual(expect.objectContaining({ rule: 1, op: 'drop', detail: expect.stringMatching(/relation 2.*administrative umbrella/) }));
  });

  it('two polities of two relations each keep their overlap, and it is reported (allow-overlaps)', async () => {
    const { regions, overlaps } = await applyRules(
      [ohmFeature(1, polygon(square(0, 0, 2, 1))), ohmFeature(2, polygon(square(0, 1, 2, 2))), ohmFeature(3, polygon(square(1, 0, 3, 1))), ohmFeature(4, polygon(square(1, 1, 3, 2)))],
      [assign(1, 'AAA'), assign(2, 'AAA'), assign(3, 'BBB'), assign(4, 'BBB')],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(4, 9);
    expect(planarArea(region(regions, 'R_BBB').geometry)).toBeCloseTo(4, 9);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.a).toBe('R_AAA');
    expect(overlaps[0]!.b).toBe('R_BBB');
    expect(relDiff(overlaps[0]!.areaKm2, rectKm2(1, 0, 2, 2))).toBeLessThan(1e-3);
  });

  it('a relation neither assigned nor dropped throws, listing every such relation', async () => {
    await expect(applyRules([ohmFeature(1, A), ohmFeature(2, B), ohmFeature(3, polygon(square(5, 5, 6, 6)))], [assign(1, 'AAA')], LAND, [])).rejects.toThrow(
      /2 relation\(s\) neither assigned nor dropped: 2 \(Relation 2\), 3 \(Relation 3\)/,
    );
  });

  it('a relation assigned twice, or assigned and dropped, throws', async () => {
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), assign(1, 'BBB')], LAND, [])).rejects.toThrow(/relation 1 .*more than once/);
    await expect(
      applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'drop', ohmRelation: 1, reason: 'x', sources: S }], LAND, []),
    ).rejects.toThrow(/relation 1 .*more than once/);
  });

  it('a drop of an unknown relation throws', async () => {
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'drop', ohmRelation: 5, reason: 'x', sources: S }], LAND, [])).rejects.toThrow(/relation 5 not found/);
  });

  it('duplicate relation ids in the input throw', async () => {
    await expect(applyRules([ohmFeature(1, A), ohmFeature(1, B)], [assign(1, 'AAA')], LAND, [])).rejects.toThrow(/relation 1 appears more than once/);
  });
});

describe('applyRules: closeRings (R24)', () => {
  /** A 1°×1° square ring split into two ways, with an open gap of `gap` degrees at (0, 0). */
  const openSquare = (gap: number) => [
    [
      [gap, 0],
      [1, 0],
      [1, 1],
    ],
    [
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ] as [number, number][][];

  it('a failed relation that no closeRings or drop handles throws', async () => {
    await expect(applyRules([failedFeature(7, openSquare(0.003))], [assign(7, 'AAA')], LAND, [])).rejects.toThrow(/relation 7 failed assembly; add closeRings or drop/);
    await expect(applyRules([ohmFeature(1, A), failedFeature(7, openSquare(0.003))], [assign(1, 'AAA')], LAND, [])).rejects.toThrow(
      /relation 7 failed assembly; add closeRings or drop/,
    );
  });

  it('a dropped failed relation is fine', async () => {
    const { regions } = await applyRules(
      [ohmFeature(1, A), failedFeature(7, openSquare(0.5))],
      [assign(1, 'AAA'), { op: 'drop', ohmRelation: 7, reason: 'border line, not a polity', sources: S }],
      LAND,
      [],
    );
    expect(regions.map((r) => r.id)).toEqual(['R_AAA']);
  });

  it('closes a gap no wider than maxGapKm, logs its size, and runs before assign', async () => {
    const { regions, log } = await applyRules(
      [failedFeature(7, openSquare(0.003))],
      [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'OHM ring has a 0.33 km gap' }],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(1, 9);
    const entries = log.filter((e) => e.op === 'closeRings');
    const snaps = entries.filter((e) => /snapped/.test(e.detail));
    expect(snaps).toHaveLength(1);
    expect(snaps[0]!.rule).toBe(1);
    expect(snaps[0]!.detail).toMatch(/relation 7.*0\.334 km/);
    expect(snaps[0]!.kind).toBe('gap');
    expect(entries[0]!.detail).toMatch(/relation 7 .*assembly failed: unclosed ring\(s\): 2 dangling way end\(s\)/);
    expect(entries.at(-1)!.detail).toMatch(/relation 7.*polygonised into 1 polygon/);
    expect(log.lastIndexOf(entries.at(-1)!)).toBeLessThan(log.findIndex((e) => e.op === 'assign'));
  });

  it('trims a dangling spur (R28): logged as its own kind, no spike, no gap', async () => {
    const KM = 180 / (Math.PI * 6371.0088);
    const ring = square(0, 0, 1, 1);
    const spur: [number, number][] = [
      [0, 0],
      [-0.3 * KM, 0],
    ];
    const { regions, log } = await applyRules(
      [failedFeature(7, [spur, ring.slice(0, 3), ring.slice(2)])],
      [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 0.1, maxSpurKm: 0.5, sources: S, note: 'OHM ring has a 0.3 km spur' }],
      LAND,
      [],
    );
    const g = region(regions, 'R_AAA').geometry;
    expect(g.coordinates).toHaveLength(1);
    expect(g.coordinates[0]![0]).toHaveLength(5);
    expect(planarArea(g)).toBeCloseTo(1, 9);
    const spurs = log.filter((e) => e.op === 'closeRings' && e.kind === 'spur');
    expect(spurs).toHaveLength(1);
    expect(spurs[0]!.detail).toMatch(/relation 7 .*removed dangling way of 0\.300 km from \[0, 0\] to \[-0\.0026\d+, 0\] \(way 0\)/);
    expect(log.filter((e) => e.kind === 'gap')).toEqual([]);
  });

  it('a spur longer than maxSpurKm throws a spur error naming the relation', async () => {
    const KM = 180 / (Math.PI * 6371.0088);
    const ring = square(0, 0, 1, 1);
    await expect(
      applyRules(
        [failedFeature(7, [[[0, 0], [-0.3 * KM, 0]], ring.slice(0, 3), ring.slice(2)])],
        [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 0.2, sources: S, note: 'n' }],
        LAND,
        [],
      ),
    ).rejects.toThrow(/rule 1 \(closeRings\): relation 7 .*dangling way of 0\.300 km .*exceeds maxSpurKm 0\.2/);
  });

  it('logs the ways assembly left out of the linework (m5)', async () => {
    const f = failedFeature(7, openSquare(0.003));
    f.properties!['omittedWays'] = [11, 12];
    const { log } = await applyRules([f], [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }], LAND, []);
    expect(log.find((e) => e.op === 'closeRings')!.detail).toBe(
      'relation 7 (Relation 7): assembly failed: unclosed ring(s): 2 dangling way end(s) among the outer/inner ways; 2 way(s) of linework; ways left out of the linework: 11, 12',
    );
  });

  it('refuses a relation whose ways lack geometry (m5): closeRings cannot repair missing ways', async () => {
    await expect(
      applyRules(
        [failedFeature(7, openSquare(0.003), 'member way(s) without complete geometry: 42')],
        [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }],
        LAND,
        [],
      ),
    ).rejects.toThrow(/rule 1 \(closeRings\): relation 7 .*member way\(s\) without complete geometry: 42.*drop it/);
  });

  it('two rings touching at a vertex throw, naming the relation, instead of losing one', async () => {
    const a = square(0, 0, 1, 1);
    const b: [number, number][] = [[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]];
    await expect(
      applyRules(
        [failedFeature(7, [a.slice(0, 3), b.slice(0, 3), a.slice(2), b.slice(2)])],
        [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }],
        LAND,
        [],
      ),
    ).rejects.toThrow(/relation 7 .*4 way ends meet at \[1, 1\]/);
  });

  it('throws on a gap wider than maxGapKm, naming the relation and the gap size', async () => {
    await expect(
      applyRules([failedFeature(7, openSquare(0.02))], [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }], LAND, []),
    ).rejects.toThrow(/relation 7.*2\.22\d km.*maxGapKm 1/);
  });

  it('closeRings on a relation that did not fail, or is missing, throws', async () => {
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'closeRings', ohmRelation: 1, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }], LAND, [])).rejects.toThrow(
      /relation 1 did not fail assembly/,
    );
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'closeRings', ohmRelation: 8, maxGapKm: 1, maxSpurKm: 1, sources: S, note: 'n' }], LAND, [])).rejects.toThrow(
      /relation 8 not found/,
    );
  });
});

describe('applyRules: subtract, zone, carve and assignGap', () => {
  it('subtract, zone overlapOf and carve naming a polity with no geometry throw', async () => {
    const base = [ohmFeature(1, A)];
    await expect(applyRules(base, [assign(1, 'AAA'), { op: 'subtract', from: 'AAA', minus: ['ZZZ'], reason: 'r' }], LAND, [])).rejects.toThrow(/subtract.*ZZZ has no geometry/);
    await expect(applyRules(base, [assign(1, 'AAA'), { op: 'subtract', from: 'ZZZ', minus: ['AAA'], reason: 'r' }], LAND, [])).rejects.toThrow(/subtract.*ZZZ has no geometry/);
    await expect(
      applyRules(
        base,
        [
          assign(1, 'AAA'),
          { op: 'zone', id: 'R_Z', kind: 'disputed_zone', geometry: { overlapOf: ['AAA', 'ZZZ'] }, owner: null, controller: null, claims: [], sources: S, note: 'n' },
        ],
        LAND,
        [],
      ),
    ).rejects.toThrow(/zone.*ZZZ has no geometry/);
    await expect(
      applyRules(
        base,
        [assign(1, 'AAA'), { op: 'carve', from: 'ZZZ', polity: 'DDD', admin1: ['XX-1'], boundaryBasis: 'approximate', sources: S, note: 'n' }],
        LAND,
        [],
        [{ type: 'Feature', properties: { adm1_code: 'XX-1' }, geometry: A }],
      ),
    ).rejects.toThrow(/carve.*ZZZ has no geometry/);
  });

  it('carve with an unknown admin-1 code, or without admin-1 input, throws', async () => {
    const rules: Rule[] = [assign(1, 'AAA'), { op: 'carve', from: 'AAA', polity: 'DDD', admin1: ['XX-9'], boundaryBasis: 'approximate', sources: S, note: 'n' }];
    await expect(applyRules([ohmFeature(1, A)], rules, LAND, [], [{ type: 'Feature', properties: { adm1_code: 'XX-1' }, geometry: A }])).rejects.toThrow(/admin-1 XX-9 not found/);
    await expect(applyRules([ohmFeature(1, A)], rules, LAND, [])).rejects.toThrow(/carve needs admin1/);
  });

  it('carve adds the geometry of extraFile, loaded through options.loadFile', async () => {
    const admin1: Feature[] = [{ type: 'Feature', properties: { adm1_code: 'XX-1' }, geometry: polygon(square(0, 1.5, 2, 2)) }];
    const { regions } = await applyRules(
      [ohmFeature(1, A)],
      [assign(1, 'AAA'), { op: 'carve', from: 'AAA', polity: 'DDD', admin1: ['XX-1'], extraFile: 'extra/strip.geojson', boundaryBasis: 'approximate', sources: S, note: 'n' }],
      LAND,
      [],
      admin1,
      {
        loadFile: (f) => {
          if (f !== 'extra/strip.geojson') throw new Error(`unexpected file ${f}`);
          return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: polygon(square(0, 1, 2, 1.5)) }] };
        },
      },
    );
    expect(planarArea(region(regions, 'R_DDD').geometry)).toBeCloseTo(2, 9);
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(2, 9);
  });

  it('a file reference without options.loadFile throws', async () => {
    await expect(
      applyRules(
        [ohmFeature(1, A)],
        [assign(1, 'AAA'), { op: 'zone', id: 'R_F', kind: 'undefined_zone', geometry: { file: 'zones/f.geojson' }, owner: null, controller: null, claims: [], sources: S, note: 'n' }],
        LAND,
        [],
      ),
    ).rejects.toThrow(/zones\/f\.geojson.*loadFile/);
  });

  it('zone from a file takes its area out of every region it overlaps', async () => {
    const { regions, overlaps, log } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, polygon(square(2, 0, 4, 2)))],
      [
        assign(1, 'AAA'),
        assign(2, 'BBB'),
        { op: 'zone', id: 'R_F', kind: 'undefined_zone', geometry: { file: 'zones/f.geojson' }, owner: null, controller: 'BBB', claims: ['AAA'], sources: S, note: 'drawn zone' },
      ],
      LAND,
      [],
      undefined,
      { loadFile: () => ({ type: 'Feature', properties: {}, geometry: polygon(square(1.5, 0, 2.5, 2)) }) },
    );
    expect(planarArea(region(regions, 'R_F').geometry)).toBeCloseTo(2, 9);
    expect(region(regions, 'R_F').properties).toMatchObject({ kind: 'undefined_zone', owner: null, controller: 'BBB', claims: ['AAA'], boundaryBasis: 'approximate' });
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(3, 9);
    expect(planarArea(region(regions, 'R_BBB').geometry)).toBeCloseTo(3, 9);
    expect(overlaps).toEqual([]);
    expect(log.filter((e) => e.op === 'zone').map((e) => e.detail).join('\n')).toMatch(/R_AAA[\s\S]*R_BBB/);
  });

  it('zone gapNear turns the gap at that point into a zone', async () => {
    const { regions, gaps } = await applyRules(
      [ohmFeature(1, NOTCHED_A), ohmFeature(2, NOTCHED_B)],
      [
        assign(1, 'AAA'),
        assign(2, 'BBB'),
        { op: 'zone', id: 'R_NOTCH', kind: 'undefined_zone', geometry: { gapNear: [2, 1] }, owner: null, controller: null, claims: ['AAA', 'BBB'], sources: S, note: 'no man’s land' },
      ],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_NOTCH').geometry)).toBeCloseTo(0.01, 9);
    expect(region(regions, 'R_NOTCH').properties.boundaryBasis).toBe('historical');
    const notch = gaps.filter((g) => inside(g.near, 1.95, 0.95, 2.05, 1.05));
    expect(notch.map((g) => g.resolved)).toEqual(['rule']);
  });

  it('assignGap gives the gap at that point to a polity and records it as resolved by rule', async () => {
    const { regions, gaps } = await applyRules(
      [ohmFeature(1, NOTCHED_A), ohmFeature(2, NOTCHED_B)],
      [assign(1, 'AAA'), assign(2, 'BBB'), { op: 'assignGap', near: [2, 1], polity: 'AAA', sources: ['gap-source'], note: 'notch belongs to A' }],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(4.005, 9);
    expect(region(regions, 'R_AAA').properties.sources).toEqual(['gap-source', 'test-source']);
    expect(region(regions, 'R_AAA').properties.note).toBe('notch belongs to A');
    expect(gaps.filter((g) => inside(g.near, 1.95, 0.95, 2.05, 1.05)).map((g) => g.resolved)).toEqual(['rule']);
  });

  it('assignGap can create a new polity from a gap', async () => {
    const holed = polygon(square(0, 0, 2, 2), square(0.5, 0.5, 0.6, 0.6));
    const { regions } = await applyRules([ohmFeature(1, holed)], [assign(1, 'AAA'), { op: 'assignGap', near: [0.55, 0.55], polity: 'MTQ', sources: S, note: 'island colony' }], LAND, []);
    expect(planarArea(region(regions, 'R_MTQ').geometry)).toBeCloseTo(0.01, 9);
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(3.99, 9);
  });

  it('assignGap or zone gapNear at a point with no gap throws', async () => {
    await expect(
      applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'assignGap', near: [1, 1], polity: 'AAA', sources: S, note: 'n' }], LAND, []),
    ).rejects.toThrow(/no gap contains \[1, 1\]/);
  });

  it('clips every region to land and cuts out lakes', async () => {
    const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(-10, -10, 1.5, 10)) };
    const lake: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0.2, 0.2, 0.4, 0.4)) };
    const { regions, log } = await applyRules([ohmFeature(1, A)], [assign(1, 'AAA')], land, [lake]);
    const g: MultiPolygon = region(regions, 'R_AAA').geometry;
    expect(planarArea(g)).toBeCloseTo(3 - 0.04, 9);
    expect(log.some((e) => e.op === 'clip' && /R_AAA/.test(e.detail))).toBe(true);
  });

  it('a region with no land left after clipping throws', async () => {
    const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(5, 5, 6, 6)) };
    await expect(applyRules([ohmFeature(1, A), ohmFeature(2, polygon(square(5, 5, 6, 6)))], [assign(1, 'AAA'), assign(2, 'BBB')], land, [])).rejects.toThrow(
      /R_AAA has no land/,
    );
  });

  it('runs the ops in the fixed order whatever the order of the rule list', async () => {
    // The subtract is listed before the assigns, yet still applies after them.
    const { regions } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, B)],
      [{ op: 'subtract', from: 'AAA', minus: ['BBB'], reason: 'r' }, assign(2, 'BBB'), assign(1, 'AAA')],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(2, 9);
  });
});

describe('applyRules: the fixed order of operations (each adjacent pair, review I-3)', () => {
  // Each case gives a different result if its two ops ran the other way round; the rule lists put
  // the later op first to show that the list order does not matter.
  const carveRule = (from: string, polity: string): Rule => ({ op: 'carve', from, polity, admin1: ['XX-1'], boundaryBasis: 'approximate', sources: S, note: 'n' });
  const admin1 = (g: ReturnType<typeof polygon>): Feature[] => [{ type: 'Feature', properties: { adm1_code: 'XX-1' }, geometry: g }];

  it('splitParts runs before carve: the carve only sees the parts that stayed', async () => {
    // AAA = [0,2]×[0,2] + [5,6]×[0,1]; the carve mask [1,5.5]×[-1,3] covers some of both parts.
    const { regions } = await applyRules(
      [ohmFeature(1, multi([square(0, 0, 2, 2)], [square(5, 0, 6, 1)]))],
      [carveRule('AAA', 'CCC'), { op: 'splitParts', polity: 'AAA', bbox: [4, -1, 7, 2], newPolity: 'DDD', sources: S }, assign(1, 'AAA')],
      LAND,
      [],
      admin1(polygon(square(1, -1, 5.5, 3))),
    );
    expect(planarArea(region(regions, 'R_CCC').geometry)).toBeCloseTo(2, 9); // carve first: 2.5
    expect(planarArea(region(regions, 'R_DDD').geometry)).toBeCloseTo(1, 9); // carve first: 0.5
  });

  it('carve runs before subtract: the subtract acts on what the carve left', async () => {
    // A = [0,2]×[0,2], B = [1,3]×[0,2]; carve CCC = A ∩ [0.5,1.5]; then AAA minus BBB.
    const { regions } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, B)],
      [{ op: 'subtract', from: 'AAA', minus: ['BBB'], reason: 'r' }, carveRule('AAA', 'CCC'), assign(1, 'AAA'), assign(2, 'BBB')],
      LAND,
      [],
      admin1(polygon(square(0.5, -1, 1.5, 3))),
    );
    expect(planarArea(region(regions, 'R_CCC').geometry)).toBeCloseTo(2, 9); // subtract first: 1
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(1, 9);
  });

  it('subtract runs before zone: an overlapOf zone takes only the overlap the subtract left', async () => {
    // A = [0,2]², B = [1,3]×[0,2], C = [1.5,4]×[0,2]; AAA minus CCC leaves A ∩ B = [1,1.5]×[0,2].
    const { regions } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, B), ohmFeature(3, polygon(square(1.5, 0, 4, 2)))],
      [
        { op: 'zone', id: 'R_Z', kind: 'disputed_zone', geometry: { overlapOf: ['AAA', 'BBB'] }, owner: null, controller: null, claims: ['AAA', 'BBB'], sources: S, note: 'n' },
        { op: 'subtract', from: 'AAA', minus: ['CCC'], reason: 'r' },
        assign(1, 'AAA'),
        assign(2, 'BBB'),
        assign(3, 'CCC'),
      ],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_Z').geometry)).toBeCloseTo(1, 9); // zone first: 2
  });

  it('zone runs before the clip to land: a zone with no land throws there', async () => {
    const sea = polygon(square(20, 20, 21, 21));
    await expect(
      applyRules(
        [ohmFeature(1, A)],
        [{ op: 'zone', id: 'R_Z', kind: 'undefined_zone', geometry: { file: 'sea.geojson' }, owner: null, controller: null, claims: [], sources: S, note: 'n' }, assign(1, 'AAA')],
        { type: 'Feature', properties: {}, geometry: polygon(square(-10, -10, 10, 10)) },
        [],
        undefined,
        { loadFile: () => ({ type: 'Feature', properties: {}, geometry: sea }) },
      ),
    ).rejects.toThrow(/region R_Z has no land left after clipping/); // clip first: the sea zone survives
  });

  it('the clip to land runs before assignGap: a region at sea is not rescued by a gap given to it', async () => {
    const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0, 0, 3, 2)) };
    await expect(
      applyRules(
        [ohmFeature(1, A), ohmFeature(2, polygon(square(20, 20, 21, 21)))],
        [{ op: 'assignGap', near: [2.5, 1], polity: 'PPP', sources: S, note: 'n' }, assign(1, 'AAA'), assign(2, 'PPP')],
        land,
        [],
      ),
    ).rejects.toThrow(/region R_PPP has no land left after clipping/); // assignGap first: R_PPP keeps the gap
  });
});

describe('applyRules: rounding, gap reuse and review m-items', () => {
  it('computes gaps on geometry rounded to the output grid, so gaps recomputed from the output agree (m1)', async () => {
    // A 4e-7° (4.4 cm) wide, 4° long strip between A and B (about 0.02 km²) closes when rounded.
    // CCC has a hole holding DDD's half: the other half [3.75,4]×[0.5,1] is a gap touching CCC and DDD.
    // The land edge at the top is slanted, so clipping makes vertices off the output grid.
    const features = [
      ohmFeature(1, polygon(square(0, 0, 1, 4))),
      ohmFeature(2, polygon(square(1.0000004, 0, 2, 4))),
      ohmFeature(3, polygon(square(3, 0, 5, 2), square(3.5, 0.5, 4, 1))),
      ohmFeature(4, polygon(square(3.5, 0.5, 3.75, 1))),
    ];
    const coast = polygon([[-1, -1], [6, -1], [6, 3.123456789], [-1, 2.987654321], [-1, -1]]);
    const land: Feature = { type: 'Feature', properties: {}, geometry: coast };
    const out = await applyRules(features, [assign(1, 'AAA'), assign(2, 'BBB'), assign(3, 'CCC'), assign(4, 'DDD')], land, []);
    expect(out.gaps.filter((g) => g.near[0] > 1 && g.near[0] < 1.000001)).toEqual([]);
    const outRegions = out.regions.map((r) => ({ id: r.properties.id, geometry: r.geometry }));
    const recomputed = (await findGaps(outRegions, multi(coast.coordinates as Ring[]), [])).filter((p) => !isSliver(p));
    const unresolved = out.gaps.filter((g) => g.resolved === 'unresolved');
    expect(recomputed.map((p) => p.near)).toEqual(unresolved.map((g) => g.near));
    recomputed.forEach((p, k) => expect(relDiff(p.areaKm2, unresolved[k]!.areaKm2)).toBeLessThan(1e-9));
    expect(unresolved.length).toBeGreaterThan(0);
  });

  describe('slivers versus gaps (ruling R29)', () => {
    const M = 180 / (Math.PI * 6371008.8); // 1 m in degrees at the equator
    const H = 200 * M; // every strip here is 200 m long

    it('a genuine sub-metre seam between two regions is a sliver: logged with count, area and widest, not a gap', async () => {
      // A 0.2 m wide, 0.2° long seam: about 0.0045 km², far under 0.01 km².
      const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0, 0, 2, 0.2)) };
      const { gaps, log } = await applyRules([ohmFeature(1, polygon(square(0, 0, 1, 0.2))), ohmFeature(2, polygon(square(1 + 0.2 * M, 0, 2, 0.2)))], [assign(1, 'AAA'), assign(2, 'BBB')], land, []);
      expect(gaps).toEqual([]);
      const sliver = log.find((e) => /sliver/.test(e.detail))!;
      expect(sliver.detail).toMatch(/^1 sliver\(s\) left as they are \(under 0\.01 km², at most 1 m wide by 2·area\/perimeter, touching a region\); widest 0\.2\d m near \[1\.0000\d+, 0\.1\]$/);
      expect(sliver.areaKm2).toBeGreaterThan(0.004);
      expect(sliver.areaKm2).toBeLessThan(0.005);
    });

    it('a 40 m wide strip under 0.01 km² between two regions is an unresolved gap, not a sliver', async () => {
      const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0, 0, 1, H)) };
      const { gaps, log } = await applyRules([ohmFeature(1, polygon(square(0, 0, 0.5, H))), ohmFeature(2, polygon(square(0.5 + 40 * M, 0, 1, H)))], [assign(1, 'AAA'), assign(2, 'BBB')], land, []);
      expect(gaps).toHaveLength(1);
      expect(gaps[0]!.resolved).toBe('unresolved');
      expect(gaps[0]!.areaKm2).toBeLessThan(0.01);
      expect(log.some((e) => /sliver/.test(e.detail))).toBe(false);
    });

    it('a 40 m wide strip under 0.01 km² touching one region is auto-merged into it', async () => {
      const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0, 0, 0.5 + 40 * M, H)) };
      const { gaps, regions } = await applyRules([ohmFeature(1, polygon(square(0, 0, 0.5, H)))], [assign(1, 'AAA')], land, []);
      expect(gaps.map((g) => g.resolved)).toEqual(['auto']);
      // Equal up to the output grid (the land edge at 0.5° + 40 m is rounded to 1e-6°).
      expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(planarArea(land.geometry as ReturnType<typeof polygon>), 6);
    });

    it('an isolated small island that touches no region is an unresolved gap', async () => {
      const islet = square(5, 5, 5 + 50 * M, 5 + 50 * M); // 50 m × 50 m = 0.0025 km²
      const land: Feature = { type: 'Feature', properties: {}, geometry: multi([square(0, 0, 2, 2)], [islet]) };
      const { gaps } = await applyRules([ohmFeature(1, A)], [assign(1, 'AAA')], land, []);
      expect(gaps).toHaveLength(1);
      expect(gaps[0]!.resolved).toBe('unresolved');
      expect(gaps[0]!.areaKm2).toBeLessThan(0.01);
    });
  });

  it('assignGap of a gap whose bbox holds an island covered by another region writes a valid region (P-1)', async () => {
    // C-shaped land open to the east with an island in its mouth; R_III covers the island exactly.
    const C: Ring = [[0, 0], [10, 0], [10, 2], [2, 2], [2, 8], [10, 8], [10, 10], [0, 10], [0, 0]];
    const island = square(5, 4, 6, 5);
    const land: Feature = { type: 'Feature', properties: {}, geometry: multi([C], [island], [square(20, 0, 21, 1)]) };
    const lake = polygon(square(0.5, 0.5, 1, 1));
    const lakes: Feature[] = [{ type: 'Feature', properties: {}, geometry: lake }];
    const out = await applyRules([ohmFeature(1, polygon(island)), ohmFeature(2, polygon(square(19, -1, 20.5, 2)))], [assign(1, 'III'), assign(2, 'BBB'), { op: 'assignGap', near: [1, 5], polity: 'PPP', sources: S, note: 'n' }], land, lakes);
    const ppp = region(out.regions, 'R_PPP').geometry;
    expect(ppp.coordinates).toHaveLength(1);
    expect(ppp.coordinates[0]).toHaveLength(2); // the C and the lake hole, not the island
    expect(planarArea(ppp)).toBeCloseTo(52 - 0.25, 6);
    const recomputed = (await findGaps(out.regions.map((r) => ({ id: r.properties.id, geometry: r.geometry })), multi([C], [island], [square(20, 0, 21, 1)]), [multi([square(0.5, 0.5, 1, 1)])])).filter((p) => !isSliver(p));
    const unresolved = out.gaps.filter((g) => g.resolved === 'unresolved');
    expect(recomputed.map((p) => p.near)).toEqual(unresolved.map((g) => g.near));
    expect(unresolved).toHaveLength(1); // the part of the far island outside R_BBB
  });

  it('does not log a clip when mapshaper only inserts a vertex on an edge (m2)', async () => {
    // The land vertex (10, 10) lies on A's top edge; the clip adds it to A's ring and removes nothing.
    const land: Feature = { type: 'Feature', properties: {}, geometry: polygon([[-5, -5], [30, -5], [30, 10], [10, 10], [-5, 10], [-5, -5]]) };
    const { log, regions } = await applyRules([ohmFeature(1, polygon(square(0, 0, 20, 10)))], [assign(1, 'AAA')], land, []);
    expect(region(regions, 'R_AAA').geometry.coordinates[0]![0]).toContainEqual([10, 10]);
    expect(log.filter((e) => e.op === 'clip')).toEqual([]);
  });

  it('logs rings and polygons that collapse when rounded (m6)', async () => {
    const { log, regions } = await applyRules(
      [ohmFeature(1, polygon(square(0, 0, 2, 2), square(1, 1, 1 + 3e-7, 1 + 3e-7))), ohmFeature(2, multi([square(3, 0, 5, 2)], [square(6, 6, 6 + 3e-7, 6 + 3e-7)]))],
      [assign(1, 'AAA'), assign(2, 'BBB')],
      LAND,
      [],
    );
    const rounds = log.filter((e) => e.op === 'round');
    expect(rounds.map((e) => e.detail)).toEqual([
      'R_AAA: 0 polygon(s) and 1 hole(s) collapsed when rounded to 6 decimals and were dropped',
      'R_BBB: 1 polygon(s) and 0 hole(s) collapsed when rounded to 6 decimals and were dropped',
    ]);
    expect(rounds.every((e) => e.rule === NOT_A_RULE)).toBe(true);
    expect(region(regions, 'R_AAA').geometry.coordinates[0]).toHaveLength(1);
    expect(region(regions, 'R_BBB').geometry.coordinates).toHaveLength(1);
  });

  it('a gap taken by one rule is gone for the next (gaps are computed once and reused, m3)', async () => {
    const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0, 0, 4, 2)) };
    const base = [ohmFeature(1, polygon(square(0, 0, 2, 2)))];
    const out = await applyRules(
      base,
      [assign(1, 'AAA'), { op: 'assignGap', near: [3, 1], polity: 'PPP', sources: S, note: 'n' }],
      land,
      [],
    );
    expect(planarArea(region(out.regions, 'R_PPP').geometry)).toBeCloseTo(4, 9);
    await expect(
      applyRules(
        base,
        [assign(1, 'AAA'), { op: 'assignGap', near: [3, 1], polity: 'PPP', sources: S, note: 'n' }, { op: 'assignGap', near: [3.5, 1.5], polity: 'QQQ', sources: S, note: 'n' }],
        land,
        [],
      ),
    ).rejects.toThrow(/rule 2 \(assignGap\): no gap contains \[3\.5, 1\.5\]/);
  });

  it('a file zone changes the gaps: a later gapNear sees the gap it covered as gone (m3)', async () => {
    const land: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0, 0, 6, 2)) };
    const zone = (id: string, geometry: { gapNear: [number, number] } | { file: string }): Rule =>
      ({ op: 'zone', id, kind: 'undefined_zone', geometry, owner: null, controller: null, claims: [], sources: S, note: 'n' }) as Rule;
    // Gaps: [2,3]×[0,2] and [4,6]×[0,2], split by CCC at [3,4].
    const features = [ohmFeature(1, polygon(square(0, 0, 2, 2))), ohmFeature(2, polygon(square(3, 0, 4, 2)))];
    await expect(
      applyRules(features, [assign(1, 'AAA'), assign(2, 'CCC'), zone('R_Z1', { gapNear: [2.5, 1] }), zone('R_Z2', { file: 'f.geojson' }), zone('R_Z3', { gapNear: [5, 1] })], land, [], undefined, {
        loadFile: () => polygon(square(4, 0, 6, 2)),
      }),
    ).rejects.toThrow(/rule 4 \(zone\): no gap contains \[5, 1\]/);
  });

  it('a file zone is cut out of earlier zones too (m7)', async () => {
    const { regions, log } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, B)],
      [
        assign(1, 'AAA'),
        assign(2, 'BBB'),
        { op: 'zone', id: 'R_Z1', kind: 'disputed_zone', geometry: { overlapOf: ['AAA', 'BBB'] }, owner: null, controller: null, claims: ['AAA', 'BBB'], sources: S, note: 'n' },
        { op: 'zone', id: 'R_Z2', kind: 'undefined_zone', geometry: { file: 'f.geojson' }, owner: null, controller: null, claims: [], sources: S, note: 'n' },
      ],
      LAND,
      [],
      undefined,
      { loadFile: () => polygon(square(1.5, 0, 2.5, 2)) },
    );
    expect(planarArea(region(regions, 'R_Z1').geometry)).toBeCloseTo(1, 9);
    expect(log.some((e) => e.detail === 'R_Z2 taken out of R_Z1')).toBe(true);
  });

  it('splitParts moves a part whose centroid lies on the bbox edge, and the new region is historical (m7)', async () => {
    const { regions } = await applyRules(
      [ohmFeature(1, multi([square(0, 0, 2, 2)], [square(5, 0, 6, 1)]))],
      [assign(1, 'AAA'), { op: 'splitParts', polity: 'AAA', bbox: [5.5, 0.5, 7, 2], newPolity: 'DDD', sources: S }],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_DDD').geometry)).toBeCloseTo(1, 9);
    expect(region(regions, 'R_DDD').properties.boundaryBasis).toBe('historical');
  });
});

describe('applyRules: input validation', () => {
  const bad = (rule: unknown) => applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), rule as Rule], LAND, []);

  it('rejects a polity id that does not match the PolityId pattern', async () => {
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'aaa')], LAND, [])).rejects.toThrow(/invalid rules[\s\S]*rules\[0\]\.polity/);
  });

  it('rejects empty sources and empty notes', async () => {
    await expect(bad({ op: 'drop', ohmRelation: 1, reason: 'r', sources: [] })).rejects.toThrow(/rules\[1\]\.sources/);
    await expect(bad({ op: 'assignGap', near: [0, 0], polity: 'AAA', sources: S, note: '' })).rejects.toThrow(/rules\[1\]\.note/);
  });

  it('rejects maxGapKm or maxSpurKm above 1, below 0 or missing', async () => {
    await expect(bad({ op: 'closeRings', ohmRelation: 1, maxGapKm: 1.5, maxSpurKm: 1, sources: S, note: 'n' })).rejects.toThrow(/rules\[1\]\.maxGapKm/);
    await expect(bad({ op: 'closeRings', ohmRelation: 1, maxGapKm: 1, maxSpurKm: 1.5, sources: S, note: 'n' })).rejects.toThrow(/rules\[1\]\.maxSpurKm/);
    await expect(bad({ op: 'closeRings', ohmRelation: 1, maxGapKm: -0.1, maxSpurKm: 1, sources: S, note: 'n' })).rejects.toThrow(/rules\[1\]\.maxGapKm/);
    await expect(bad({ op: 'closeRings', ohmRelation: 1, maxGapKm: 1, sources: S, note: 'n' })).rejects.toThrow(/rules\[1\]\.maxSpurKm/);
  });
});
