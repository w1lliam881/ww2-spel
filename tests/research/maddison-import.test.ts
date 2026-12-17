// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  importMaddison,
  MADDISON_FILE,
  MADDISON_GDPPC_UNIT,
  MADDISON_MAP_FILE,
  readMaddisonFile,
  type MaddisonMap,
  type MaddisonRow,
} from '../../tools/research/maddison-import';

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

  it('appends extraSources (cited in a border note) after the MPD source', () => {
    const withExtra: MaddisonMap = { GER: { code: 'DEU', borderNote: 'see census', extraSources: ['wp-census'] } };
    const out = importMaddison(rows, withExtra, 1936);
    expect(out['GER']?.population.sources).toEqual(['maddison-2023', 'wp-census']);
    expect(out['GER']?.gdpPerCapita.sources).toEqual(['maddison-2023', 'wp-census']);
  });

  it('every border note in the real map starts with "single source; not cross-checked"', () => {
    const real = JSON.parse(readFileSync(MADDISON_MAP_FILE, 'utf8')) as MaddisonMap;
    for (const [id, entry] of Object.entries(real)) expect(entry.borderNote, id).toMatch(/^single source; not cross-checked/);
  });
});

describe('the pinned MPD 2023 file', () => {
  it('has a 1936 row for Germany and every mapped code', async () => {
    const rows = await readMaddisonFile(MADDISON_FILE);
    expect(rows.find((r) => r.countrycode === 'DEU' && r.year === 1936)).toMatchObject({ gdppc: 7095, pop: 67349 });
    const codes = new Set(rows.map((r) => r.countrycode));
    const map = JSON.parse(readFileSync(MADDISON_MAP_FILE, 'utf8')) as MaddisonMap;
    expect(Object.values(map).filter((v) => !codes.has(v.code))).toEqual([]);
  }, 60_000);
});
