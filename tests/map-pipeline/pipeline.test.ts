// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildOhmProvenance, selectValidRelations, singleTimestamp } from '../../tools/map-pipeline/ohm/pipeline';
import { SIMPLIFY_COMMAND } from '../../tools/map-pipeline/ohm/simplify';

const rel = (id: number, tags: Record<string, string>) => ({ type: 'relation', id, tags: { name: `R${id}`, ...tags } });

describe('selectValidRelations', () => {
  it('keeps relations valid on the day, sorted by id, and lists ambiguous and unparseable dates', () => {
    const r = selectValidRelations(
      [
        rel(3, { start_date: '1936' }),
        rel(1, { start_date: '1920-01-01' }),
        rel(2, { start_date: '1940-01-01' }),
        rel(4, { start_date: '1920', end_date: 'not a date' }),
        rel(5, { start_date: 'garbage', end_date: '1930-01-01' }),
        { type: 'way', id: 9, tags: { start_date: '1920' } },
      ],
      '1936-01-01',
    );
    expect(r.valid.map((e) => e.id)).toEqual([1, 3]);
    expect(r.ambiguousDates).toEqual([{ id: 3, name: 'R3', start_date: '1936', end_date: null }]);
    expect(r.unparseableDates).toEqual([
      { id: 4, name: 'R4', start_date: '1920', end_date: 'not a date', couldBeValid: true },
      { id: 5, name: 'R5', start_date: 'garbage', end_date: '1930-01-01', couldBeValid: false },
    ]);
  });
});

describe('selectValidRelations: couldBeValid reads short years leniently', () => {
  it('a BCE relation dated with 3-digit years is unparseable but clearly not valid in 1936', () => {
    const r = selectValidRelations([rel(7, { start_date: '-1095', end_date: '-771' }), rel(8, { start_date: '1900', end_date: 'about 1918' })], '1936-01-01');
    expect(r.valid).toEqual([]);
    expect(r.unparseableDates).toEqual([
      { id: 7, name: 'R7', start_date: '-1095', end_date: '-771', couldBeValid: false },
      { id: 8, name: 'R8', start_date: '1900', end_date: 'about 1918', couldBeValid: true },
    ]);
  });
});

describe('singleTimestamp', () => {
  it('returns the one timestamp shared by every response', () => {
    expect(singleTimestamp(['t1', 't1', 't1'])).toBe('t1');
  });

  it('throws when the data changed between queries, or a response has no timestamp', () => {
    expect(() => singleTimestamp(['t1', 't2'])).toThrow(/changed.*re-run/);
    expect(() => singleTimestamp(['t1', undefined])).toThrow(/timestamp/);
    expect(() => singleTimestamp([])).toThrow(/timestamp/);
  });
});

describe('buildOhmProvenance', () => {
  const input = {
    date: '1936-01-01',
    fetchedAt: '2026-12-14T00:00:00.000Z',
    overpassTimestamp: 't',
    queries: ['q1'],
    relationIds: [1, 2],
    ambiguousDates: [],
    unparseableDates: [],
    licensePolicy: { path: 'tools/map-pipeline/ohm/license-policy.json', sha256: 'abc' },
    licenseExclusions: [],
    attributions: [],
    unverifiedLicenses: [],
    assemblyFailures: [],
    assemblyWarnings: [],
    simplifier: 'mapshaper 0.8.23 applyCommands',
    assembler: 'osmtogeojson 3.0.0-beta.5',
    featureCount: 2,
    lineworkCount: 1,
    files: { 'snapshot.topo.json.gz': { sha256: 's', bytes: 1, contentSha256: 'c' } },
  };

  it('records the exact simplification command and keeps a fixed key order', () => {
    const p = buildOhmProvenance(input);
    expect(p['simplification']).toBe(SIMPLIFY_COMMAND);
    expect(Object.keys(p)).toEqual([
      'source',
      'date',
      'fetchedAt',
      'overpassTimestamp',
      'queries',
      'relationIds',
      'ambiguousDates',
      'unparseableDates',
      'licensePolicy',
      'licenseExclusions',
      'attributions',
      'unverifiedLicenses',
      'assemblyFailures',
      'assemblyWarnings',
      'simplification',
      'simplifier',
      'assembler',
      'featureCount',
      'lineworkCount',
      'files',
    ]);
  });

  it('is independent of the input key order', () => {
    const shuffled = Object.fromEntries(Object.entries(input).reverse()) as typeof input;
    expect(JSON.stringify(buildOhmProvenance(shuffled))).toBe(JSON.stringify(buildOhmProvenance(input)));
  });
});
