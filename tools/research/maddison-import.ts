/**
 * Maddison Project Database 2023 → polity `population` and `gdpPerCapita` facts for one year, and a
 * `populationGrowth` fact derived from the 1930 and 1936 populations.
 *
 * `importMaddison` is pure: it reads rows already parsed from the MPD table (`countrycode`, `country`,
 * `year`, `gdppc`, `pop`) and maps them through `maddison-map.json` (polity id → MPD country code and a
 * note on how the MPD series may differ from the polity). It never interpolates: a missing row or a
 * missing value gives an `unknown` fact. The growth rate is
 * `annualPpm = round(((pop1936 / pop1930) ** (1/6) - 1) * 1e6)` (compound annual rate in parts per
 * million), computed here offline so the engine only ever sees the integer; it is `unknown` when either
 * year is missing.
 *
 * `npm run research:maddison` reads the "Full data" sheet of the pinned file
 * `data/raw/maddison/mpd2023.xlsx` (checked against its provenance.json first) and writes the 1936
 * facts into every polity file. Polities without an MPD series get `unknown` with a note.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import readXlsxFile from 'read-excel-file/node';
import type { Fact, PolityData, PolityId } from '../../src/content/schema';
import { verifyProvenance } from '../map-pipeline/provenance';

/** One row of the MPD 2023 "Full data" sheet. `pop` is in thousands of persons. */
export type MaddisonRow = { countrycode: string; country: string; year: number; gdppc: number | null; pop: number | null };

/** `extraSources` are sources the border note cites (e.g. a census used to show the series is not in 1936 borders). */
export type MaddisonMap = Record<PolityId, { code: string; borderNote: string; extraSources?: string[] }>;

/** The unit of `gdppc` as the MPD 2023 file's Notes sheet states it ("Real GDP per capita in 2011$"). */
export const MADDISON_GDPPC_UNIT = '2011$ (MPD 2023 real GDP per capita)';
export const MADDISON_SOURCE = 'maddison-2023';

/** The first year of the growth window; the last is the scenario year (1936). */
export const GROWTH_FROM_YEAR = 1930;
export type PopulationGrowth = { annualPpm: number; fromYear: 1930; toYear: 1936 };

export type MaddisonFacts = {
  population: Fact<number>;
  gdpPerCapita: Fact<{ amount: number; unit: string }>;
  populationGrowth: Fact<PopulationGrowth>;
};

const unknown = <T>(note: string): Fact<T> => ({ value: null, confidence: 'unknown', sources: [], note });

const popOf = (row: MaddisonRow | undefined): number | null => (row && typeof row.pop === 'number' && Number.isFinite(row.pop) ? row.pop : null);

/** The compound annual growth from `pop1930` to `pop1936` (any unit), in integer parts per million. */
export function annualGrowthPpm(pop1930: number, pop1936: number): number {
  return Math.round(((pop1936 / pop1930) ** (1 / 6) - 1) * 1e6);
}

function growthFact(code: string, from: MaddisonRow | undefined, to: MaddisonRow | undefined, year: 1936): Fact<PopulationGrowth> {
  const p0 = popOf(from);
  const p1 = popOf(to);
  if (p0 === null || p0 <= 0 || p1 === null) {
    const missingYears = [...(p0 === null || p0 <= 0 ? [GROWTH_FROM_YEAR] : []), ...(p1 === null ? [year] : [])];
    return unknown(`no usable MPD 2023 population for ${code} in ${missingYears.join(' and ')}; growth not computed, not interpolated`);
  }
  return {
    value: { annualPpm: annualGrowthPpm(p0, p1), fromYear: GROWTH_FROM_YEAR, toYear: year },
    confidence: 'estimated',
    sources: [MADDISON_SOURCE],
    note:
      `single source; not cross-checked; derived: annualPpm = round(((pop${year} / pop${GROWTH_FROM_YEAR}) ** (1/6) - 1) * 1e6) ` +
      `from the MPD 2023 series ${code} (${GROWTH_FROM_YEAR}: ${p0} thousand, ${year}: ${p1} thousand); ` +
      `border changes between ${GROWTH_FROM_YEAR} and ${year} inside the MPD series are not adjusted, and the series may ` +
      `differ from the polity's territory (see the population note); MPD annual values may themselves be interpolated by ` +
      `the MPD compilers`,
  };
}

export function importMaddison(rows: MaddisonRow[], map: MaddisonMap, year: 1936): Record<PolityId, MaddisonFacts> {
  const byCode = new Map<string, MaddisonRow>();
  const fromByCode = new Map<string, MaddisonRow>();
  for (const r of rows) {
    if (r.year === year) byCode.set(r.countrycode, r);
    if (r.year === GROWTH_FROM_YEAR) fromByCode.set(r.countrycode, r);
  }

  const out: Record<PolityId, MaddisonFacts> = {};
  for (const [polity, { code, borderNote, extraSources = [] }] of Object.entries(map)) {
    const row = byCode.get(code);
    const pop = popOf(row);
    const missing = `no MPD 2023 value for ${code} in ${year}; not interpolated`;
    const known = <T>(value: T): Fact<T> => ({ value, confidence: 'estimated', sources: [MADDISON_SOURCE, ...extraSources], note: borderNote });
    out[polity] = {
      population: pop !== null ? known(Math.round(pop * 1000)) : unknown(missing),
      gdpPerCapita:
        row && typeof row.gdppc === 'number' && Number.isFinite(row.gdppc) ? known({ amount: row.gdppc, unit: MADDISON_GDPPC_UNIT }) : unknown(missing),
      populationGrowth: growthFact(code, fromByCode.get(code), row, year),
    };
  }
  return out;
}

const ROOT = resolve(import.meta.dirname, '../..');
export const MADDISON_FILE = join(ROOT, 'data', 'raw', 'maddison', 'mpd2023.xlsx');
export const MADDISON_MAP_FILE = join(ROOT, 'tools', 'research', 'maddison-map.json');

const POLITY_DIR = join(ROOT, 'data', 'scenarios', '1936-01-01', 'polities');
const FULL_DATA_HEADER = ['countrycode', 'country', 'region', 'year', 'gdppc', 'pop'];
/** Growth rates beyond this many ppm a year are listed for owner review (docs/research/owner-review-stage1.md). */
const GROWTH_REVIEW_PPM = 30_000;
const NOT_MAPPED = 'no MPD 2023 series is mapped to this polity (tools/research/maddison-map.json)';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The rows of the "Full data" sheet; throws if the sheet or its header is not as expected. */
export async function readMaddisonFile(file: string): Promise<MaddisonRow[]> {
  const sheets = await readXlsxFile(file);
  const full = sheets.find((s) => s.sheet === 'Full data');
  if (!full) throw new Error(`${file}: no "Full data" sheet`);
  const [header, ...body] = full.data;
  if (JSON.stringify(header) !== JSON.stringify(FULL_DATA_HEADER)) throw new Error(`${file}: unexpected header ${JSON.stringify(header)}`);
  return body.map((r) => ({ countrycode: String(r[0]), country: String(r[1]), year: Number(r[3]), gdppc: num(r[4]), pop: num(r[5]) }));
}

async function main(): Promise<void> {
  if (!existsSync(MADDISON_FILE)) {
    console.error(`research:maddison: ${MADDISON_FILE} is not present; download it from https://dataverse.nl/api/access/datafile/421302 and record it in provenance.json.`);
    process.exit(1);
  }
  const mismatches = verifyProvenance(dirname(MADDISON_FILE));
  if (mismatches.length > 0) {
    console.error(`research:maddison: provenance mismatch: ${JSON.stringify(mismatches)}`);
    process.exit(1);
  }
  const map = JSON.parse(readFileSync(MADDISON_MAP_FILE, 'utf8')) as MaddisonMap;
  const rows = await readMaddisonFile(MADDISON_FILE);
  const codes = new Set(rows.map((r) => r.countrycode));
  const unknownCodes = Object.entries(map).filter(([, v]) => !codes.has(v.code));
  if (unknownCodes.length > 0) {
    console.error(`research:maddison: codes not in the file: ${unknownCodes.map(([p, v]) => `${p}=${v.code}`).join(', ')}`);
    process.exit(1);
  }
  const facts = importMaddison(rows, map, 1936);
  let known = 0;
  const growth: [PolityId, number][] = [];
  for (const name of readdirSync(POLITY_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const path = join(POLITY_DIR, name);
    const polity = JSON.parse(readFileSync(path, 'utf8')) as PolityData;
    const f: MaddisonFacts = facts[polity.id] ?? {
      population: unknown(NOT_MAPPED),
      gdpPerCapita: unknown(NOT_MAPPED),
      populationGrowth: unknown(NOT_MAPPED),
    };
    polity.population = f.population;
    polity.gdpPerCapita = f.gdpPerCapita;
    polity.populationGrowth = f.populationGrowth;
    known += (f.population.value === null ? 0 : 1) + (f.gdpPerCapita.value === null ? 0 : 1);
    if (f.populationGrowth.value !== null) growth.push([polity.id, f.populationGrowth.value.annualPpm]);
    writeFileSync(path, `${JSON.stringify(polity, null, 2)}\n`);
  }
  console.log(`research:maddison: ${Object.keys(map).length} mapped polities, ${known} known values for 1936`);
  const ppm = growth.map(([, v]) => v).sort((a, b) => a - b);
  console.log(
    `research:maddison: ${growth.length} polities with known growth ${GROWTH_FROM_YEAR}-1936; annualPpm min ${ppm[0]}, ` +
      `median ${ppm[Math.floor((ppm.length - 1) / 2)]}, max ${ppm[ppm.length - 1]}`,
  );
  const outliers = growth.filter(([, v]) => Math.abs(v) > GROWTH_REVIEW_PPM);
  console.log(`research:maddison: |annualPpm| > ${GROWTH_REVIEW_PPM} (owner review): ${outliers.map(([id, v]) => `${id} ${v}`).join(', ') || 'none'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
