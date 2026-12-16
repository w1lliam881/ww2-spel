// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseWikidataResults } from '../../tools/research/wikidata-1936';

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
});
