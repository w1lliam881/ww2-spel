// @vitest-environment node
import type { Feature, MultiPolygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { applyRules, type CuratedRegion } from '../../tools/map-pipeline/curate/applyRules';
import { areaKm2 } from '../../tools/map-pipeline/curate/area';
import type { Rule } from '../../tools/map-pipeline/rules/schema';
import { A, B, LAND, failedFeature, inside, multi, ohmFeature, planarArea, polygon, rectKm2, relDiff, signedRingArea, square } from './fixtures/curation';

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
      [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, sources: S, note: 'OHM ring has a 0.33 km gap' }],
      LAND,
      [],
    );
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(1, 9);
    const entries = log.filter((e) => e.op === 'closeRings');
    const snaps = entries.filter((e) => /snapped/.test(e.detail));
    expect(snaps).toHaveLength(1);
    expect(snaps[0]!.rule).toBe(1);
    expect(snaps[0]!.detail).toMatch(/relation 7.*0\.334 km/);
    expect(entries.at(-1)!.detail).toMatch(/relation 7.*polygonised into 1 polygon/);
    expect(log.lastIndexOf(entries.at(-1)!)).toBeLessThan(log.findIndex((e) => e.op === 'assign'));
  });

  it('throws on a gap wider than maxGapKm, naming the relation and the gap size', async () => {
    await expect(
      applyRules([failedFeature(7, openSquare(0.02))], [assign(7, 'AAA'), { op: 'closeRings', ohmRelation: 7, maxGapKm: 1, sources: S, note: 'n' }], LAND, []),
    ).rejects.toThrow(/relation 7.*2\.22\d km.*maxGapKm 1/);
  });

  it('closeRings on a relation that did not fail, or is missing, throws', async () => {
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'closeRings', ohmRelation: 1, maxGapKm: 1, sources: S, note: 'n' }], LAND, [])).rejects.toThrow(
      /relation 1 did not fail assembly/,
    );
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), { op: 'closeRings', ohmRelation: 8, maxGapKm: 1, sources: S, note: 'n' }], LAND, [])).rejects.toThrow(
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

describe('applyRules: input validation', () => {
  const bad = (rule: unknown) => applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), rule as Rule], LAND, []);

  it('rejects a polity id that does not match the PolityId pattern', async () => {
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'aaa')], LAND, [])).rejects.toThrow(/invalid rules[\s\S]*rules\[0\]\.polity/);
  });

  it('rejects empty sources and empty notes', async () => {
    await expect(bad({ op: 'drop', ohmRelation: 1, reason: 'r', sources: [] })).rejects.toThrow(/rules\[1\]\.sources/);
    await expect(bad({ op: 'assignGap', near: [0, 0], polity: 'AAA', sources: S, note: '' })).rejects.toThrow(/rules\[1\]\.note/);
  });

  it('rejects maxGapKm above 1', async () => {
    await expect(bad({ op: 'closeRings', ohmRelation: 1, maxGapKm: 1.5, sources: S, note: 'n' })).rejects.toThrow(/rules\[1\]\.maxGapKm/);
  });
});
