// @vitest-environment node
/**
 * Natural Earth admin areas in rules (Task 6 fix round, rulings R34 and R35): `carve` by admin-0 as
 * well as admin-1, zones cut from one polity by an admin area, gap zones limited to an admin area,
 * and the optional `note` of splitParts and `sources` of subtract.
 */
import type { Feature } from 'geojson';
import { describe, expect, it } from 'vitest';
import { applyRules, type CuratedRegion } from '../../tools/map-pipeline/curate/applyRules';
import { areaKm2 } from '../../tools/map-pipeline/curate/area';
import type { Rule } from '../../tools/map-pipeline/rules/schema';
import { A, LAND, inside, multi, ohmFeature, planarArea, polygon, rectKm2, relDiff, square } from './fixtures/curation';

const S = ['test-source'];
const assign = (ohmRelation: number, polity: string): Rule => ({ op: 'assign', ohmRelation, polity, sources: S });
const region = (regions: CuratedRegion[], id: string): CuratedRegion => {
  const r = regions.find((x) => x.properties.id === id);
  if (!r) throw new Error(`no region ${id} in ${regions.map((x) => x.properties.id).join(', ')}`);
  return r;
};
const admin0 = (code: string, geometry: ReturnType<typeof polygon>): Feature => ({ type: 'Feature', properties: { ADM0_A3: code }, geometry });
const admin1 = (code: string, geometry: ReturnType<typeof polygon>): Feature => ({ type: 'Feature', properties: { adm1_code: code }, geometry });
const zone = (id: string, geometry: unknown): Rule => ({ op: 'zone', id, kind: 'undefined_zone', geometry, owner: null, controller: null, claims: ['AAA'], sources: ['zone-source'], note: 'zone note' }) as Rule;

describe('carve by admin-0', () => {
  it('carves the admin-0 area (options.admin0, matched on ADM0_A3) out of the polity; both regions become approximate', async () => {
    const { regions, log } = await applyRules(
      [ohmFeature(1, A)],
      [assign(1, 'AAA'), { op: 'carve', from: 'AAA', polity: 'DDD', admin0: ['XXX'], boundaryBasis: 'approximate', sources: ['carve-source'], note: 'mandate' }],
      LAND,
      [],
      undefined,
      { admin0: [admin0('XXX', polygon(square(0, 1, 2, 3)))] },
    );
    expect(planarArea(region(regions, 'R_DDD').geometry)).toBeCloseTo(2, 9);
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(2, 9);
    expect(region(regions, 'R_DDD').properties).toMatchObject({ boundaryBasis: 'approximate', owner: 'DDD', note: 'mandate', sources: ['carve-source', 'test-source'] });
    expect(region(regions, 'R_AAA').properties.boundaryBasis).toBe('approximate');
    expect(log.find((e) => e.op === 'carve')?.detail).toMatch(/carved DDD out of AAA \(admin-0 XXX\)/);
  });

  it('can combine admin-0 and admin-1 areas', async () => {
    const { regions, log } = await applyRules(
      [ohmFeature(1, A)],
      [assign(1, 'AAA'), { op: 'carve', from: 'AAA', polity: 'DDD', admin0: ['XXX'], admin1: ['XX-1'], boundaryBasis: 'approximate', sources: S, note: 'n' }],
      LAND,
      [],
      [admin1('XX-1', polygon(square(0, 0, 1, 1)))],
      { admin0: [admin0('XXX', polygon(square(0, 1, 2, 2)))] },
    );
    expect(planarArea(region(regions, 'R_DDD').geometry)).toBeCloseTo(3, 9);
    expect(log.find((e) => e.op === 'carve')?.detail).toMatch(/\(admin-0 XXX, admin-1 XX-1\)/);
  });

  it('throws for an unknown admin-0 code, a code that matches twice, or when no admin-0 features were given', async () => {
    const rule: Rule = { op: 'carve', from: 'AAA', polity: 'DDD', admin0: ['YYY'], boundaryBasis: 'approximate', sources: S, note: 'n' };
    const one = { admin0: [admin0('XXX', polygon(square(0, 1, 2, 3)))] };
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), rule], LAND, [], undefined, one)).rejects.toThrow(/rule 1 \(carve\): admin-0 YYY not found \(matched on ADM0_A3\)/);
    const twice = { admin0: [admin0('YYY', polygon(square(0, 1, 2, 3))), admin0('YYY', polygon(square(0, 1, 2, 3)))] };
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), rule], LAND, [], undefined, twice)).rejects.toThrow(/admin-0 YYY matches 2 features/);
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), rule], LAND, [])).rejects.toThrow(/rule 1 \(carve\): carve needs admin0 features \(options\.admin0\), but none were given/);
  });
});

describe('carve by a drawn area alone', () => {
  it('carves the area of extraFile when no admin codes are given (an island inside its parent\'s maritime polygon)', async () => {
    const { regions, log } = await applyRules(
      [ohmFeature(1, A)],
      [assign(1, 'AAA'), { op: 'carve', from: 'AAA', polity: 'DDD', extraFile: 'areas/island.geojson', boundaryBasis: 'approximate', sources: S, note: 'island' }],
      LAND,
      [],
      undefined,
      { loadFile: () => ({ type: 'Feature', properties: {}, geometry: polygon(square(1.5, 1.5, 2.5, 2.5)) }) },
    );
    expect(planarArea(region(regions, 'R_DDD').geometry)).toBeCloseTo(0.25, 9);
    expect(log.find((e) => e.op === 'carve')?.detail).toMatch(/carved DDD out of AAA \(areas\/island\.geojson\)/);
  });
});

describe('zone cut from one polity by an admin area', () => {
  it('takes the admin area out of that polity only, as an approximate zone', async () => {
    const { regions, log, overlaps } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, polygon(square(2, 0, 4, 2)))],
      [assign(1, 'AAA'), assign(2, 'BBB'), zone('R_Z', { from: 'AAA', admin1: ['XX-1'] })],
      LAND,
      [],
      [admin1('XX-1', polygon(square(1, 0, 3, 2)))],
    );
    // The zone is A ∩ XX-1 = [1,2] × [0,2]; BBB keeps its half of XX-1.
    expect(planarArea(region(regions, 'R_Z').geometry)).toBeCloseTo(2, 9);
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(2, 9);
    expect(planarArea(region(regions, 'R_BBB').geometry)).toBeCloseTo(4, 9);
    expect(region(regions, 'R_Z').properties).toMatchObject({ kind: 'undefined_zone', owner: null, claims: ['AAA'], boundaryBasis: 'approximate', note: 'zone note' });
    expect(region(regions, 'R_AAA').properties.boundaryBasis).toBe('approximate');
    expect(region(regions, 'R_BBB').properties.boundaryBasis).toBe('historical');
    expect(overlaps).toEqual([]);
    expect(log.filter((e) => e.op === 'zone').map((e) => e.detail)).toEqual(['R_Z: admin-1 XX-1 taken out of R_AAA']);
  });

  it('works with admin-0 areas', async () => {
    const { regions } = await applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), zone('R_Z', { from: 'AAA', admin0: ['XXX'] })], LAND, [], undefined, {
      admin0: [admin0('XXX', polygon(square(0, 0, 2, 0.5)))],
    });
    expect(planarArea(region(regions, 'R_Z').geometry)).toBeCloseTo(1, 9);
  });

  it('throws when the admin area misses the polity, or the polity has no geometry', async () => {
    const far = [admin1('XX-1', polygon(square(5, 5, 6, 6)))];
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), zone('R_Z', { from: 'AAA', admin1: ['XX-1'] })], LAND, [], far)).rejects.toThrow(
      /rule 1 \(zone\): the admin area does not intersect AAA/,
    );
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), zone('R_Z', { from: 'ZZZ', admin1: ['XX-1'] })], LAND, [], far)).rejects.toThrow(/rule 1 \(zone\): ZZZ has no geometry/);
    await expect(applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), zone('R_Z', { from: 'AAA', admin1: ['XX-1'] })], LAND, [])).rejects.toThrow(/rule 1 \(zone\): zone needs admin1 features/);
  });
});

describe('zone gapNear limited to an admin area', () => {
  // On land [0,4] × [0,2], AAA [0,1] × [0,2] and BBB [3,4] × [0,2] leave the gap [1,3] × [0,2].
  const features = [ohmFeature(1, polygon(square(0, 0, 1, 2))), ohmFeature(2, polygon(square(3, 0, 4, 2)))];
  const STRIP: Feature = { type: 'Feature', properties: {}, geometry: polygon(square(0, 0, 4, 2)) };

  it('takes only the part of the gap inside the admin area; the rest stays a gap for later rules', async () => {
    const { regions, gaps, overlaps } = await applyRules(
      features,
      [assign(1, 'AAA'), assign(2, 'BBB'), zone('R_Z', { gapNear: [1.5, 1], admin1: ['XX-1'] }), { op: 'assignGap', near: [2.5, 1], polity: 'CCC', sources: S, note: 'rest of the gap' }],
      STRIP,
      [],
      [admin1('XX-1', polygon(square(1, 0, 2, 2)))],
    );
    expect(planarArea(region(regions, 'R_Z').geometry)).toBeCloseTo(2, 9);
    expect(region(regions, 'R_Z').properties.boundaryBasis).toBe('approximate');
    expect(planarArea(region(regions, 'R_CCC').geometry)).toBeCloseTo(2, 9);
    expect(overlaps).toEqual([]);
    const byRule = gaps.filter((g) => g.resolved === 'rule' && inside(g.near, 1, 0, 3, 2));
    expect(byRule).toHaveLength(2);
    // The zone records only the area it took, not the whole gap.
    const zoneGap = byRule.find((g) => inside(g.near, 1, 0, 2, 2))!;
    expect(relDiff(zoneGap.areaKm2, rectKm2(1, 0, 2, 2))).toBeLessThan(1e-3);
  });

  it('without an admin area the whole gap becomes the zone, as before', async () => {
    const { regions } = await applyRules(features, [assign(1, 'AAA'), assign(2, 'BBB'), zone('R_Z', { gapNear: [1.5, 1] })], STRIP, []);
    expect(planarArea(region(regions, 'R_Z').geometry)).toBeCloseTo(4, 9);
    expect(region(regions, 'R_Z').properties.boundaryBasis).toBe('historical');
  });

  it('throws when the admin area misses the gap', async () => {
    await expect(
      applyRules(features, [assign(1, 'AAA'), assign(2, 'BBB'), zone('R_Z', { gapNear: [1.5, 1], admin1: ['XX-1'] })], STRIP, [], [admin1('XX-1', polygon(square(5, 5, 6, 6)))]),
    ).rejects.toThrow(/rule 2 \(zone\): the gap near \[1\.5, 1\] does not intersect admin-1 XX-1/);
  });
});

describe('splitParts note and subtract sources', () => {
  it('splitParts may carry a note, which goes to the receiving region', async () => {
    const { regions } = await applyRules(
      [ohmFeature(1, multi([square(0, 0, 2, 2)], [square(5, 0, 6, 1)]))],
      [assign(1, 'AAA'), { op: 'splitParts', polity: 'AAA', bbox: [4.5, -0.5, 6.5, 1.5], newPolity: 'DDD', sources: S, note: 'island administered by DDD' }],
      LAND,
      [],
    );
    expect(region(regions, 'R_DDD').properties.note).toBe('island administered by DDD');
  });

  it('subtract may cite sources, which are added to the region it cuts', async () => {
    const { regions } = await applyRules(
      [ohmFeature(1, A), ohmFeature(2, polygon(square(1, 0, 3, 2)))],
      [assign(1, 'AAA'), assign(2, 'BBB'), { op: 'subtract', from: 'AAA', minus: ['BBB'], reason: 'ceded to BBB', sources: ['cession-source'] }],
      LAND,
      [],
    );
    expect(region(regions, 'R_AAA').properties.sources).toEqual(['cession-source', 'test-source']);
    expect(areaKm2(region(regions, 'R_AAA').geometry)).toBeGreaterThan(0);
  });
});

describe('rules schema: admin areas', () => {
  const bad = (rule: unknown) => applyRules([ohmFeature(1, A)], [assign(1, 'AAA'), rule as Rule], LAND, []);
  const table: [string, unknown, RegExp][] = [
    ['carve with neither admin codes nor an extraFile', { op: 'carve', from: 'AAA', polity: 'DDD', boundaryBasis: 'approximate', sources: S, note: 'n' }, /rules\[1\]\.admin1: carve needs admin0 or admin1 codes, or an extraFile/],
    ['carve with an empty admin0 list', { op: 'carve', from: 'AAA', polity: 'DDD', admin0: [], boundaryBasis: 'approximate', sources: S, note: 'n' }, /rules\[1\]\.admin0/],
    ['a zone from a polity with no admin codes', { op: 'zone', id: 'R_Z', kind: 'undefined_zone', geometry: { from: 'AAA' }, owner: null, controller: null, claims: [], sources: S, note: 'n' }, /rules\[1\]\.geometry/],
    ['a gapNear zone with an empty admin1 list', { op: 'zone', id: 'R_Z', kind: 'undefined_zone', geometry: { gapNear: [0, 0], admin1: [] }, owner: null, controller: null, claims: [], sources: S, note: 'n' }, /rules\[1\]\.geometry/],
    ['subtract with an empty sources list', { op: 'subtract', from: 'AAA', minus: ['BBB'], reason: 'r', sources: [] }, /rules\[1\]\.sources/],
    ['splitParts with an empty note', { op: 'splitParts', polity: 'AAA', bbox: [0, 0, 1, 1], newPolity: 'DDD', sources: S, note: ' ' }, /rules\[1\]\.note/],
  ];
  it.each(table)('rejects %s', async (_name, rule, error) => {
    await expect(bad(rule)).rejects.toThrow(error);
  });
});
