// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../guardrails/root';
import {
  checkLicenseTags,
  LICENSE_POLICY,
  matchLicenseRule,
  normaliseLicense,
  parseLicensePolicy,
  planLicenses,
  type LicensePolicy,
} from '../../tools/map-pipeline/ohm/license';

describe('checkLicenseTags', () => {
  it('flags a CC-BY-SA way and accepts a missing tag and CC0-1.0', () => {
    const violations = checkLicenseTags([
      { type: 'way', id: 1, tags: { license: 'CC-BY-SA-2.0' } },
      { type: 'way', id: 2, tags: { highway: 'road' } },
      { type: 'way', id: 3 },
      { type: 'relation', id: 4, tags: { license: 'CC0-1.0' } },
    ]);
    expect(violations).toEqual([{ type: 'way', id: 1, license: 'CC-BY-SA-2.0' }]);
  });

  it('the CC0/PD values are case-insensitive and cover cc0, cc0-1.0, pd and public domain', () => {
    const ok = ['cc0', 'CC0', 'cc0-1.0', 'PD', 'pd', 'Public Domain', 'public domain', ' CC0 ', 'cc0_1.0'];
    expect(checkLicenseTags(ok.map((license, i) => ({ type: 'relation', id: i, tags: { license } })))).toEqual([]);
  });

  it('flags values no policy rule matches: CC-BY-SA, an unversioned CC-BY and an empty value', () => {
    expect(
      checkLicenseTags([
        { type: 'relation', id: 7, tags: { license: 'CC-BY-SA-4.0' } },
        { type: 'way', id: 8, tags: { license: 'CC-BY' } },
        { type: 'relation', id: 9, tags: { license: '' } },
      ]),
    ).toEqual([
      { type: 'relation', id: 7, license: 'CC-BY-SA-4.0' },
      { type: 'way', id: 8, license: 'CC-BY' },
      { type: 'relation', id: 9, license: '' },
    ]);
  });

  // Owner decision (2026-12-14): CC BY 4.0 member ways are accepted with attribution; one with no
  // source is kept but unverified. Before that decision this value was a violation.
  it('accepts a CC BY 4.0 value without a source (as unverified, see planLicenses)', () => {
    expect(checkLicenseTags([{ type: 'way', id: 1, tags: { license: 'CC-BY-4.0' } }])).toEqual([]);
  });

  it('ignores nodes and other element types', () => {
    expect(checkLicenseTags([{ type: 'node', id: 1, tags: { license: 'CC-BY-SA-2.0' } }])).toEqual([]);
  });
});

describe('normaliseLicense', () => {
  it('trims, lower-cases and collapses whitespace, hyphens and underscores', () => {
    expect(normaliseLicense('  CC-BY-4.0 ')).toBe('cc by 4.0');
    expect(normaliseLicense('CC BY  4.0')).toBe('cc by 4.0');
    expect(normaliseLicense('CC-BY 4.0')).toBe('cc by 4.0');
    expect(normaliseLicense('cc_by__4.0')).toBe('cc by 4.0');
    expect(normaliseLicense('CC0 / public domain')).toBe('cc0 / public domain');
  });
});

describe('license policy file', () => {
  it('parses and has the rules in the documented order', () => {
    expect(LICENSE_POLICY.rules.map((r) => r.id)).toEqual([
      'cc0-pd',
      'cc-by-4.0-ign-es',
      'cc-by-4.0-kartverket',
      'cc-by-4.0-gurs-attribution',
      'cc-by-4.0-gurs-source',
      'cc-by-4.0-no-source',
      'cco-4.0-hdx-cod-ab-zaf',
      'cco-4.0-no-source',
      'cc0-public-domain-newberry',
    ]);
  });

  it('every verified rule has an evidence URL, a check date and a quote', () => {
    for (const r of LICENSE_POLICY.rules.filter((x) => x.decision.verified)) {
      expect(r.decision.evidence.url, r.id).toMatch(/^https:\/\//);
      expect(r.decision.evidence.checkedOn, r.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.decision.evidence.quote, r.id).toBeTruthy();
    }
  });

  it('rejects a rule whose license values are not normalised, duplicate ids, and a bad shape', () => {
    const raw = JSON.parse(readFileSync(join(ROOT, 'tools/map-pipeline/ohm/license-policy.json'), 'utf8')) as { rules: { id: string; match: { license: string[] } }[] };
    const notNormal = structuredClone(raw);
    notNormal.rules[0]!.match.license = ['CC0'];
    expect(() => parseLicensePolicy(notNormal)).toThrow(/normalised/);
    const dup = structuredClone(raw);
    dup.rules[1]!.id = dup.rules[0]!.id;
    expect(() => parseLicensePolicy(dup)).toThrow(/duplicate/);
    expect(() => parseLicensePolicy({ rules: [{ id: 'x' }] })).toThrow();
  });
});

describe('matchLicenseRule (first match wins)', () => {
  const id = (tags: Record<string, string>) => matchLicenseRule(tags)?.id ?? null;

  it('maps each real tag combination to its rule', () => {
    expect(id({ license: 'CC0-1.0', source: 'https://publications.newberry.org/ahcbp/downloads/united_states.html' })).toBe('cc0-pd');
    expect(id({ license: 'CC-BY-4.0', source: 'https://centrodedescargas.cnig.es/CentroDescargas/catalogo.do?Serie=LILIM' })).toBe('cc-by-4.0-ign-es');
    expect(id({ license: 'CC BY 4.0', source: 'Administrative units municipalities from Kartverket (Norwegian Mapping Authority)' })).toBe('cc-by-4.0-kartverket');
    expect(id({ license: 'CC BY 4.0', source: 'Kartverket Administrative enheter' })).toBe('cc-by-4.0-kartverket');
    expect(id({ license: 'CC-BY 4.0', source: 'https://ipi.eprostor.gov.si/jgp/data', attribution: 'Surveying and Mapping Authority of the Republic of Slovenia' })).toBe('cc-by-4.0-gurs-attribution');
    expect(id({ license: 'CC-BY 4.0', source: 'https://ipi.eprostor.gov.si/jgp/data' })).toBe('cc-by-4.0-gurs-source');
    expect(id({ license: 'Creative Commons BY 4.0 International' })).toBe('cc-by-4.0-no-source');
    expect(id({ license: 'Creative Commons Attribution 4.0 International license' })).toBe('cc-by-4.0-no-source');
    expect(id({ license: 'CCO 4.0', source: 'https://data.humdata.org/dataset/cod-ab-zaf' })).toBe('cco-4.0-hdx-cod-ab-zaf');
    expect(id({ license: 'CCO 4.0' })).toBe('cco-4.0-no-source');
    expect(id({ license: 'CC0 / public domain', source: 'https://publications.newberry.org/ahcbp/downloads/united_states.html' })).toBe('cc0-public-domain-newberry');
  });

  it('fails closed: a CC BY 4.0 value with an unknown source, or a known value with an unknown source, matches nothing', () => {
    expect(id({ license: 'CC BY 4.0', source: 'Some other national agency' })).toBeNull();
    expect(id({ license: 'CCO 4.0', source: 'somewhere else' })).toBeNull();
    expect(id({ license: 'CC0 / public domain' })).toBeNull();
  });

  it('source matching is case-insensitive', () => {
    expect(id({ license: 'CC BY 4.0', source: 'KARTVERKET' })).toBe('cc-by-4.0-kartverket');
  });

  it('the first matching rule wins when two rules match', () => {
    const decision = LICENSE_POLICY.rules[0]!.decision;
    const policy: LicensePolicy = {
      rules: [
        { id: 'specific', match: { license: ['cc by 4.0'], sourceContains: 'x' }, decision },
        { id: 'generic', match: { license: ['cc by 4.0'] }, decision },
      ],
    };
    expect(matchLicenseRule({ license: 'CC BY 4.0', source: 'x' }, policy)?.id).toBe('specific');
    expect(matchLicenseRule({ license: 'CC BY 4.0', source: 'y' }, policy)?.id).toBe('generic');
    expect(matchLicenseRule({ license: 'CC BY 4.0', source: 'x' }, { rules: [...policy.rules].reverse() })?.id).toBe('generic');
  });
});

describe('planLicenses', () => {
  const way = (id: number, tags?: Record<string, string>) => ({ type: 'way', id, ...(tags ? { tags } : {}) });
  const rel = (id: number, wayIds: number[], tags: Record<string, string> = {}) => ({
    id,
    tags: { name: `R${id}`, ...tags },
    members: [...wayIds.map((ref) => ({ type: 'way', ref, role: 'outer' })), { type: 'node', ref: 1, role: 'label' }],
  });
  const IGN = { license: 'CC-BY-4.0', source: 'https://centrodedescargas.cnig.es/x' };

  it('a shared unacceptable way excludes both relations; each offending element is listed as data', () => {
    const plan = planLicenses({
      relations: [rel(2, [10, 11]), rel(1, [11, 12]), rel(3, [13])],
      wayTags: [way(10), way(11, { license: 'CC-BY-SA-2.0' }), way(12), way(13)],
    });
    expect(plan.included).toEqual([3]);
    expect(plan.exclusions).toEqual([
      { relationId: 1, name: 'R1', element: { type: 'way', id: 11 }, license: 'CC-BY-SA-2.0' },
      { relationId: 2, name: 'R2', element: { type: 'way', id: 11 }, license: 'CC-BY-SA-2.0' },
    ]);
  });

  it('a relation-level unacceptable license excludes the relation', () => {
    const plan = planLicenses({ relations: [rel(5, [20], { license: 'ODbL' })], wayTags: [way(20)] });
    expect(plan.included).toEqual([]);
    expect(plan.exclusions).toEqual([{ relationId: 5, name: 'R5', element: { type: 'relation', id: 5 }, license: 'ODbL' }]);
  });

  it('throws when a member way is missing from the way-tags response (fails closed)', () => {
    expect(() => planLicenses({ relations: [rel(1, [10, 11, 12])], wayTags: [way(10)] })).toThrow(/missing.*11, 12/);
  });

  it('collects attributions (deduplicated, sorted, way counts, relation names) for included relations only', () => {
    const plan = planLicenses({
      relations: [rel(1, [10, 11], { name: 'España' }), rel(2, [11, 12], { name: 'Andorra' }), rel(3, [13, 14], { name: 'Excluded' })],
      wayTags: [way(10, IGN), way(11, IGN), way(12, { license: 'CC0' }), way(13, IGN), way(14, { license: 'nope' })],
    });
    expect(plan.included).toEqual([1, 2]);
    expect(plan.attributions).toEqual([
      {
        ruleId: 'cc-by-4.0-ign-es',
        licenseId: 'CC-BY-4.0',
        attributionText: 'Obra derivada de Líneas límite municipales (LILIM) CC-BY 4.0 ign.es',
        commercialUse: true,
        verified: true,
        displayOnMap: true,
        ways: 2,
        relations: ['Andorra', 'España'],
      },
    ]);
    expect(plan.unverifiedLicenses).toEqual([]);
  });

  it('accepts unverified licenses but lists them, with the raw tag values seen', () => {
    const plan = planLicenses({
      relations: [rel(1, [10, 11], { name: 'Polska' })],
      wayTags: [way(10, { license: 'Creative Commons BY 4.0 International' }), way(11, { license: 'CC BY 4.0' })],
    });
    expect(plan.included).toEqual([1]);
    expect(plan.unverifiedLicenses).toEqual([
      expect.objectContaining({ ruleId: 'cc-by-4.0-no-source', values: ['CC BY 4.0', 'Creative Commons BY 4.0 International'], ways: 2, relations: ['Polska'] }),
    ]);
    expect(plan.attributions[0]).toMatchObject({ ruleId: 'cc-by-4.0-no-source', verified: false, ways: 2 });
  });

  it('output is independent of input order', () => {
    const relations = [rel(2, [10, 11]), rel(1, [11, 12])];
    const wayTags = [way(10, IGN), way(11, { license: 'x' }), way(12)];
    const a = planLicenses({ relations, wayTags });
    const b = planLicenses({ relations: [...relations].reverse(), wayTags: [...wayTags].reverse() });
    expect(b).toEqual(a);
  });
});
