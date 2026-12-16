// @vitest-environment node
/**
 * Carve residue (ruling R39): after the clip to land, detached parts of a carve's parent that lie in or
 * near the carve's admin areas go to the carved polity, because Natural Earth admin areas are not the
 * OHM lines and lack some islands that Natural Earth land has.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Feature, MultiPolygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { applyRules, RESIDUE_MAX_KM, type CuratedRegion } from '../../tools/map-pipeline/curate/applyRules';
import { pointInPolygon, type Pt } from '../../tools/map-pipeline/curate/planar';
import type { Rule } from '../../tools/map-pipeline/rules/schema';
import { LAND, multi, ohmFeature, planarArea, polygon, square } from './fixtures/curation';

const S = ['test-source'];
const assign = (ohmRelation: number, polity: string): Rule => ({ op: 'assign', ohmRelation, polity, sources: S });
const carve = (polity: string, extra: Partial<Extract<Rule, { op: 'carve' }>>): Rule => ({ op: 'carve', from: 'AAA', polity, boundaryBasis: 'approximate', sources: S, note: `${polity} carved`, ...extra }) as Rule;
const admin0 = (code: string, geometry: Feature['geometry']): Feature => ({ type: 'Feature', properties: { ADM0_A3: code }, geometry });
const admin1 = (code: string, geometry: Feature['geometry']): Feature => ({ type: 'Feature', properties: { adm1_code: code }, geometry });
const region = (regions: CuratedRegion[], id: string): CuratedRegion => {
  const r = regions.find((x) => x.properties.id === id);
  if (!r) throw new Error(`no region ${id}`);
  return r;
};
const holder = (regions: CuratedRegion[], p: Pt): string[] => regions.filter((r) => r.geometry.coordinates.some((poly) => pointInPolygon(p, poly))).map((r) => r.properties.id);

describe('carve residue, real data (western Torres Strait)', () => {
  const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'ne-torres-strait-daru.json'), 'utf8')) as Record<'land' | 'ohmAustralia' | 'admin0PNG' | 'admin0AUS', MultiPolygon>;
  const land: Feature = { type: 'Feature', properties: {}, geometry: fx.land };
  const DARU: Pt = [143.2083, -9.0764];
  const SAIBAI: Pt = [142.62, -9.39];
  const BOIGU: Pt = [142.22, -9.26];

  it('gives Daru (on Natural Earth land, but in no Natural Earth admin area) to the carved polity, and keeps the Torres Strait islands nearer Australia', async () => {
    const { regions, log } = await applyRules(
      [ohmFeature(1, fx.ohmAustralia)],
      [assign(1, 'AAA'), carve('PAP', { admin0: ['PNG'], parentAdmin0: ['AUS'] })],
      land,
      [],
      undefined,
      { admin0: [admin0('PNG', fx.admin0PNG), admin0('AUS', fx.admin0AUS)] },
    );
    expect(holder(regions, DARU)).toEqual(['R_PAP']);
    expect(holder(regions, SAIBAI)).toEqual(['R_AAA']);
    expect(holder(regions, BOIGU)).toEqual(['R_AAA']);
    expect(log.some((e) => e.op === 'carveResidue' && /R_AAA: \d+ detached part\(s\) .* to R_PAP/.test(e.detail))).toBe(true);
  });

  it('without parentAdmin0, a detached island nearest the carve area goes too (Saibai is within the tolerance of Papua)', async () => {
    const { regions } = await applyRules([ohmFeature(1, fx.ohmAustralia)], [assign(1, 'AAA'), carve('PAP', { admin0: ['PNG'] })], land, [], undefined, {
      admin0: [admin0('PNG', fx.admin0PNG)],
    });
    expect(holder(regions, DARU)).toEqual(['R_PAP']);
    // Saibai is the largest part left to AAA, so it stays; Boigu is detached and within the tolerance.
    expect(holder(regions, SAIBAI)).toEqual(['R_AAA']);
    expect(holder(regions, BOIGU)).toEqual(['R_PAP']);
  });
});

describe('carve residue, synthetic', () => {
  // AAA = [0,4.02]×[0,4]; carving XXX = [3,4]×[-1,5] leaves the body [0,3]×[0,4] and a strip [4,4.02]×[0,4]
  // beyond XXX, the kind of strip the Namibia carve left along the Botswana border.
  const AAA = polygon(square(0, 0, 4.02, 4));
  const XXX = admin0('XXX', polygon(square(3, -1, 4, 5)));

  it('gives a strip that the carve cut off from the parent to the carved polity', async () => {
    const { regions } = await applyRules([ohmFeature(1, AAA)], [assign(1, 'AAA'), carve('DDD', { admin0: ['XXX'] })], LAND, [], undefined, { admin0: [XXX] });
    expect(planarArea(region(regions, 'R_AAA').geometry)).toBeCloseTo(12, 9);
    expect(planarArea(region(regions, 'R_DDD').geometry)).toBeCloseTo(4.08, 9);
    expect(region(regions, 'R_DDD').geometry.coordinates).toHaveLength(1);
  });

  it('leaves a detached part farther than the tolerance, and the parent\'s largest part, with the parent', async () => {
    const farX = 4 + (RESIDUE_MAX_KM + 20) / 111;
    const isl = square(farX, 1, farX + 0.1, 1.1);
    const { regions } = await applyRules([ohmFeature(1, multi([square(0, 0, 4, 4)], [isl]))], [assign(1, 'AAA'), carve('DDD', { admin0: ['XXX'] })], LAND, [], undefined, { admin0: [XXX] });
    expect(holder(regions, [farX + 0.05, 1.05])).toEqual(['R_AAA']);
    expect(holder(regions, [1, 1])).toEqual(['R_AAA']);
  });

  it('gives each island to the carve whose admin area is nearest; a tie goes to the earlier carve', async () => {
    // P-1 = [3,4]×[0,2], admin-0 XXX = [3,4]×[0,4] (holds P-1). Islands: a at x 4.1, y 1 (nearest P-1 and XXX
    // alike: tie, so the earlier carve P), b at x 4.1, y 3.5 (nearest XXX only).
    const a = square(4.1, 0.9, 4.15, 1.0);
    const b = square(4.1, 3.4, 4.15, 3.5);
    const { regions } = await applyRules(
      [ohmFeature(1, multi([square(0, 0, 4, 4)], [a], [b]))],
      [assign(1, 'AAA'), carve('PPP', { admin1: ['P-1'] }), carve('NNN', { admin0: ['XXX'] })],
      LAND,
      [],
      [admin1('P-1', polygon(square(3, 0, 4, 2)))],
      { admin0: [XXX] },
    );
    expect(holder(regions, [4.12, 0.95])).toEqual(['R_PPP']);
    expect(holder(regions, [4.12, 3.45])).toEqual(['R_NNN']);
  });

  it('does not apply to a carve by a drawn area alone (extraFile without admin codes)', async () => {
    const isl = square(4.1, 1, 4.15, 1.05);
    const { regions } = await applyRules(
      [ohmFeature(1, multi([square(0, 0, 4, 4)], [isl]))],
      [assign(1, 'AAA'), carve('DDD', { extraFile: 'f.geojson' })],
      LAND,
      [],
      undefined,
      { loadFile: () => ({ type: 'Feature', properties: {}, geometry: polygon(square(3, 0, 4, 4)) }) },
    );
    expect(holder(regions, [4.12, 1.02])).toEqual(['R_AAA']);
  });

  it('names the carve in the parent region\'s note', async () => {
    const { regions } = await applyRules([ohmFeature(1, AAA)], [assign(1, 'AAA'), carve('DDD', { admin0: ['XXX'] })], LAND, [], undefined, { admin0: [XXX] });
    expect(region(regions, 'R_AAA').properties.note).toMatch(/DDD carved out \(admin-0 XXX\); the line is approximate/);
  });
});
