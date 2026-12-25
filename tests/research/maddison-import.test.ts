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

describe('importMaddison populationGrowth (1930 -> 1936)', () => {
  const polMap: MaddisonMap = { POL: { code: 'POL', borderNote: 'single source; not cross-checked; MPD series for Poland' } };
  const pol = (year: number, pop: number | null): MaddisonRow => ({ countrycode: 'POL', country: 'Poland', year, gdppc: 2000, pop });

  it('derives annualPpm = round(((32000 / 30000) ** (1/6) - 1) * 1e6) = 10814', () => {
    // By hand: 1.010814^6 * 30000 = 31999.91 and 1.010815^6 * 30000 = 32000.10, so the rate is 10814.x ppm.
    const out = importMaddison([pol(1930, 30000), pol(1936, 32000)], polMap, 1936);
    const g = out['POL']?.populationGrowth;
    expect(g?.value).toEqual({ annualPpm: 10814, fromYear: 1930, toYear: 1936 });
    expect(g?.confidence).toBe('estimated');
    expect(g?.sources).toEqual(['maddison-2023']);
    expect(g?.note).toMatch(/^single source; not cross-checked; derived:/);
    expect(g?.note).toMatch(/border changes between 1930 and 1936 inside the MPD series are not adjusted/);
    expect(g?.note).toMatch(/MPD annual values may themselves be interpolated by the MPD compilers/);
  });

  it('a negative change gives a negative rate', () => {
    const out = importMaddison([pol(1930, 32000), pol(1936, 30000)], polMap, 1936);
    expect(out['POL']?.populationGrowth.value?.annualPpm).toBe(Math.round(((30000 / 32000) ** (1 / 6) - 1) * 1e6));
    expect(out['POL']?.populationGrowth.value?.annualPpm).toBeLessThan(0);
  });

  it('is unknown, never interpolated, when the 1930 row is missing', () => {
    const out = importMaddison([pol(1929, 29000), pol(1931, 31000), pol(1936, 32000)], polMap, 1936);
    expect(out['POL']?.populationGrowth).toMatchObject({ value: null, confidence: 'unknown', sources: [] });
    expect(out['POL']?.populationGrowth.note).toMatch(/1930.*not interpolated/);
    expect(out['POL']?.population.value).toBe(32_000_000);
  });

  it('names every missing year in the unknown note', () => {
    const note = (rows: MaddisonRow[]) => importMaddison(rows, polMap, 1936)['POL']?.populationGrowth.note;
    expect(note([pol(1936, 32000)])).toMatch(/for POL in 1930;/);
    expect(note([pol(1930, 30000)])).toMatch(/for POL in 1936;/);
    expect(note([pol(1929, 29000)])).toMatch(/for POL in 1930 and 1936;/);
  });

  it('is unknown when either population value is null or the 1936 row is missing', () => {
    expect(importMaddison([pol(1930, null), pol(1936, 32000)], polMap, 1936)['POL']?.populationGrowth.confidence).toBe('unknown');
    expect(importMaddison([pol(1930, 30000), pol(1936, null)], polMap, 1936)['POL']?.populationGrowth.confidence).toBe('unknown');
    const no1936 = importMaddison([pol(1930, 30000)], polMap, 1936)['POL']?.populationGrowth;
    expect(no1936).toMatchObject({ value: null, confidence: 'unknown' });
    expect(no1936?.note).toMatch(/1936.*not interpolated/);
  });
});

describe('the pinned MPD 2023 file', () => {
  it('has a 1936 row for Germany and every mapped code', async () => {
    const rows = await readMaddisonFile(MADDISON_FILE);
    expect(rows.find((r) => r.countrycode === 'DEU' && r.year === 1936)).toMatchObject({ gdppc: 7095, pop: 67349 });
    const codes = new Set(rows.map((r) => r.countrycode));
    const map = JSON.parse(readFileSync(MADDISON_MAP_FILE, 'utf8')) as MaddisonMap;
    expect(Object.values(map).filter((v) => !codes.has(v.code))).toEqual([]);
    expect(rows.find((r) => r.countrycode === 'DEU' && r.year === 1930)?.pop).toEqual(expect.any(Number));
  }, 60_000);
});
