// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { importMaddison, MADDISON_GDPPC_UNIT, type MaddisonRow } from '../../tools/research/maddison-import';

const map = {
  GER: { code: 'DEU', borderNote: 'MPD series for Germany; borders as defined by MPD' },
  ATL: { code: 'XXX', borderNote: 'no MPD series' },
};

describe('importMaddison', () => {
  const rows: MaddisonRow[] = [
    { countrycode: 'DEU', country: 'Germany', year: 1936, gdppc: 5000, pop: 65000 },
    { countrycode: 'DEU', country: 'Germany', year: 1935, gdppc: 4800, pop: 64000 },
  ];

  it('turns pop 65000 (thousands) into 65 000 000 persons and copies the codebook unit', () => {
    const out = importMaddison(rows, map, 1936);
    expect(out['GER']?.population).toEqual({ value: 65_000_000, confidence: 'estimated', sources: ['maddison-2023'], note: map.GER.borderNote });
    expect(out['GER']?.gdpPerCapita).toEqual({
      value: { amount: 5000, unit: MADDISON_GDPPC_UNIT },
      confidence: 'estimated',
      sources: ['maddison-2023'],
      note: map.GER.borderNote,
    });
  });

  it('a missing 1936 row gives { value: null, confidence: "unknown" } and never interpolates', () => {
    const out = importMaddison(rows, map, 1936);
    expect(out['ATL']?.population).toMatchObject({ value: null, confidence: 'unknown' });
    expect(out['ATL']?.gdpPerCapita).toMatchObject({ value: null, confidence: 'unknown' });
    const gap = importMaddison([{ countrycode: 'DEU', country: 'Germany', year: 1936, gdppc: null, pop: 65000 }], map, 1936);
    expect(gap['GER']?.gdpPerCapita).toMatchObject({ value: null, confidence: 'unknown' });
    expect(gap['GER']?.population.value).toBe(65_000_000);
  });
});
