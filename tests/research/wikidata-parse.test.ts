// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildQuery, parseWikidataResults } from '../../tools/research/wikidata-1936';

const WD = 'http://www.wikidata.org/entity/';
const lit = (value: string) => ({ type: 'literal', value });
const uri = (value: string) => ({ type: 'uri', value });

/** One SPARQL result row in the shape the research query returns. */
function row(role: string, item: string, label: string, start?: string, end?: string, ref?: string, extra: Record<string, unknown> = {}) {
  return {
    polity: uri(`${WD}Q7318`),
    role: lit(role),
    item: uri(`${WD}${item}`),
    itemLabel: lit(label),
    ...(start ? { start: lit(start) } : {}),
    ...(end ? { end: lit(end) } : {}),
    ...(ref ? { ref: uri(ref) } : {}),
    ...extra,
  };
}

const results = (bindings: unknown[]) => ({ head: { vars: [] }, results: { bindings } });

describe('parseWikidataResults', () => {
  it('keeps a head of state 1934-08-02 → 1945-04-30 and drops one that ended 1935-12-31', () => {
    const out = parseWikidataResults(
      results([
        row('hos', 'Q352', 'Adolf Hitler', '1934-08-02T00:00:00Z', '1945-04-30T00:00:00Z', 'https://example.org/a'),
        row('hos', 'Q1', 'Someone Earlier', '1930-01-01T00:00:00Z', '1935-12-31T00:00:00Z'),
      ]),
      '1936-01-01',
    );
    expect(out['Q7318']?.headsOfState.map((p) => p.qid)).toEqual(['Q352']);
    expect(out['Q7318']?.headsOfState[0]?.refs).toEqual(['https://example.org/a']);
  });

  it('treats a missing end date as open-ended and an end on the day itself as over', () => {
    const out = parseWikidataResults(
      results([row('hog', 'Q2', 'Open Ended', '1933-01-30T00:00:00Z'), row('hog', 'Q3', 'Ends That Day', '1930-01-01T00:00:00Z', '1936-01-01T00:00:00Z')]),
      '1936-01-01',
    );
    expect(out['Q7318']?.headsOfGovernment.map((p) => p.qid)).toEqual(['Q2']);
  });

  it('merges reference URLs of repeated rows and reads capital coordinates', () => {
    const coord = { coord: lit('Point(13.383333 52.516667)') };
    const out = parseWikidataResults(
      results([
        row('capital', 'Q64', 'Berlin', undefined, undefined, 'https://example.org/1', coord),
        row('capital', 'Q64', 'Berlin', undefined, undefined, 'https://example.org/2', coord),
      ]),
      '1936-01-01',
    );
    expect(out['Q7318']?.capitals).toEqual([
      { qid: 'Q64', label: 'Berlin', start: null, end: null, refs: ['https://example.org/1', 'https://example.org/2'], lon: 13.383333, lat: 52.516667 },
    ]);
  });

  it('reads a year-precision end as the end of that year (conservative, ruling R50)', () => {
    const year = { endPrecision: lit('9') };
    const out = parseWikidataResults(
      results([
        row('hos', 'Q10', 'Ends In 1936', '1930-01-01T00:00:00Z', '1936-01-01T00:00:00Z', undefined, year),
        row('hos', 'Q11', 'Ends In 1935', '1930-01-01T00:00:00Z', '1935-01-01T00:00:00Z', undefined, year),
      ]),
      '1936-01-01',
    );
    expect(out['Q7318']?.headsOfState).toEqual([{ qid: 'Q10', label: 'Ends In 1936', start: '1930-01-01', end: '1937-01-01', refs: [] }]);
  });

  it('reads a month-precision end as the end of that month', () => {
    const month = { endPrecision: lit('10') };
    const out = parseWikidataResults(
      results([
        row('hog', 'Q12', 'Ends Jan 1936', '1930-01-01T00:00:00Z', '1936-01-01T00:00:00Z', undefined, month),
        row('hog', 'Q13', 'Ends Dec 1935', '1930-01-01T00:00:00Z', '1935-12-01T00:00:00Z', undefined, month),
        row('hog', 'Q14', 'Ends Dec 1936', '1930-01-01T00:00:00Z', '1936-12-01T00:00:00Z', undefined, month),
      ]),
      '1936-01-01',
    );
    expect(out['Q7318']?.headsOfGovernment.map((p) => [p.qid, p.end])).toEqual([
      ['Q12', '1936-02-01'],
      ['Q14', '1937-01-01'],
    ]);
  });

  it('asks the query for the precision of every end date', () => {
    expect(buildQuery(['Q7318'])).toContain('wikibase:timePrecision ?endPrecision');
  });
});
